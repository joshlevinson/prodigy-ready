/**
 * Synthetic-student simulation.
 *
 * Unit tests prove each function does what it says; they cannot prove the *loop* works.
 * This does: drop a student with a known true ability into a synthetic bank, run the real
 * selection and update code, and check the estimate finds them.
 *
 * It catches the failure that matters most and is otherwise invisible — a selection or
 * update bug that quietly parks him on items that are too hard, which is exactly how a kid
 * who is already behind decides he's stupid and stops playing.
 *
 * Run directly for a readable report:  npx tsx scripts/simulate.ts
 */

import { pCorrect, update } from "../src/server/engine/elo";
import { selectNext, type Candidate } from "../src/server/engine/select";
import { bandToLogit, SEED_THETA } from "../src/server/engine/bands";
import { scheduleNext, type ReviewState } from "../src/server/engine/review";

/** Deterministic PRNG (mulberry32) so simulations are reproducible. */
export function makeRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface SimSkill {
  skillId: string;
  trueTheta: number;
}

export interface SimOptions {
  skills: SimSkill[];
  itemsPerSkillPerBand?: number;
  bands?: number[];
  turns: number;
  seed?: number;
  /** Logits of true ability gained per turn, to model a student actually learning. */
  growthPerTurn?: number;
}

export interface SimResult {
  /** Final estimate per skill. */
  estimated: Map<string, number>;
  /** True ability per skill at the end of the run. */
  actual: Map<string, number>;
  /** Share of questions answered correctly — should land near the target band. */
  accuracy: number;
  /** Share of questions whose expected probability fell in the productive-struggle band. */
  inBandRate: number;
  turnsAnswered: number;
}

export function simulate(opts: SimOptions): SimResult {
  const {
    skills,
    itemsPerSkillPerBand = 12,
    bands = [2, 3, 4, 5, 6, 7, 8],
    turns,
    seed = 1,
    growthPerTurn = 0,
  } = opts;

  const rng = makeRng(seed);

  // Build a synthetic bank. Estimated difficulty starts at the band anchor (what import.ts
  // assigns); true difficulty is the anchor plus noise, because generated items are never
  // exactly the difficulty they were asked for.
  const estDifficulty = new Map<string, number>();
  const trueDifficulty = new Map<string, number>();
  const candidates: Candidate[] = [];

  for (const { skillId } of skills) {
    for (const band of bands) {
      for (let i = 0; i < itemsPerSkillPerBand; i++) {
        const itemId = `${skillId}:${band}:${i}`;
        const anchor = bandToLogit(band);
        estDifficulty.set(itemId, anchor);
        trueDifficulty.set(itemId, anchor + (rng() - 0.5) * 0.8);
        candidates.push({ itemId, skillId, difficulty: anchor, timesSeen: 0, nextDueAt: null });
      }
    }
  }

  const byId = new Map(candidates.map((c) => [c.itemId, c]));
  const theta = new Map(skills.map((s) => [s.skillId, SEED_THETA]));
  const trueTheta = new Map(skills.map((s) => [s.skillId, s.trueTheta]));
  const attempts = new Map(skills.map((s) => [s.skillId, 0]));
  const review = new Map<string, ReviewState>();

  let correctCount = 0;
  let inBandCount = 0;
  let answered = 0;
  const now = new Date("2026-01-01T00:00:00Z");

  for (let t = 0; t < turns; t++) {
    const picked = selectNext(candidates, {
      thetaBySkill: theta,
      attemptsBySkill: attempts,
      now,
      rng,
    });
    if (!picked) break;

    const c = picked.candidate;
    const skillId = c.skillId;

    // Simulate the real response from TRUE ability against TRUE difficulty.
    const pTrue = pCorrect(trueTheta.get(skillId)!, trueDifficulty.get(c.itemId)!);
    const correct = rng() < pTrue;

    if (picked.expected >= 0.7 && picked.expected <= 0.85) inBandCount++;
    if (correct) correctCount++;
    answered++;

    // Update using the ESTIMATED values, as production does.
    const n = attempts.get(skillId)!;
    const r = update({
      theta: theta.get(skillId)!,
      difficulty: estDifficulty.get(c.itemId)!,
      correct,
      attemptCount: n,
    });

    theta.set(skillId, r.theta);
    estDifficulty.set(c.itemId, r.difficulty);
    attempts.set(skillId, n + 1);

    const live = byId.get(c.itemId)!;
    live.difficulty = r.difficulty;
    live.timesSeen += 1;

    const prev = review.get(c.itemId) ?? { inReview: false, consecutiveCorrect: 0, nextDueAt: null };
    const next = scheduleNext(prev, correct, now);
    review.set(c.itemId, next);
    live.nextDueAt = next.nextDueAt;

    if (growthPerTurn) {
      trueTheta.set(skillId, trueTheta.get(skillId)! + growthPerTurn);
    }
  }

  return {
    estimated: theta,
    actual: trueTheta,
    accuracy: answered ? correctCount / answered : 0,
    inBandRate: answered ? inBandCount / answered : 0,
    turnsAnswered: answered,
  };
}

// ---- CLI report ---------------------------------------------------------------------
if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split("/").pop()!)) {
  const scenarios: Array<[string, SimOptions]> = [
    ["below grade level (true ~grade 4)", {
      skills: [{ skillId: "vocab", trueTheta: bandToLogit(4) }], turns: 300,
    }],
    ["uneven profile", {
      skills: [
        { skillId: "vocab", trueTheta: bandToLogit(6) },
        { skillId: "comp", trueTheta: bandToLogit(3) },
        { skillId: "gram", trueTheta: bandToLogit(5) },
      ],
      turns: 600,
    }],
    ["student improving over time", {
      skills: [{ skillId: "vocab", trueTheta: bandToLogit(4) }],
      turns: 400, growthPerTurn: 0.004,
    }],
  ];

  for (const [label, opts] of scenarios) {
    const r = simulate(opts);
    console.log(`\n${label}  (${r.turnsAnswered} turns)`);
    console.log(`  accuracy ${(r.accuracy * 100).toFixed(1)}%   in-band ${(r.inBandRate * 100).toFixed(1)}%`);
    for (const [skillId, est] of r.estimated) {
      const act = r.actual.get(skillId)!;
      console.log(
        `  ${skillId.padEnd(6)} est ${est.toFixed(2)}  true ${act.toFixed(2)}  err ${Math.abs(est - act).toFixed(2)}`,
      );
    }
  }
}
