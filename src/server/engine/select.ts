/**
 * Next-item selection: the single most important function in the app.
 *
 * Goal is the productive-struggle band — hard enough to be worth doing, easy enough to
 * keep going. Too easy is boring and teaches nothing; too hard is where a kid who is
 * already four years behind quits. We aim at ~77.5% expected correct.
 *
 * Pure function: the repo layer supplies candidates, this decides. That's what makes
 * scripts/generate/simulate.ts able to prove the loop converges.
 */

import { pCorrect } from "./elo";
import { SEED_THETA } from "./bands";
import { isDue } from "./review";

export const TARGET_P = 0.775;
export const TARGET_P_MIN = 0.7;
export const TARGET_P_MAX = 0.85;

/** Share of turns reserved for items due under spaced review, when any are due. */
export const REVIEW_SLOT_RATE = 0.2;

/** Width of the difficulty-fit curve. At the band edges this scores ~0.5. */
const FIT_SIGMA = 0.09;

/** How much a weak skill gets favored over a strong one, at most. */
const SKILL_NEED_WEIGHT = 0.3;
/**
 * How much an under-sampled skill gets favored, at most.
 *
 * Without this, selection starves the skills it knows least about: need-weighting chases
 * whichever skill currently *looks* weakest, that skill gets all the turns, and the others
 * keep their cold-start estimate forever. The simulation caught this as an 0.89-logit
 * error on a skill that had barely been sampled.
 */
const SKILL_EXPLORE_WEIGHT = 0.3;
/** Attempts before a skill's estimate is considered settled enough to stop prioritizing. */
const CONFIDENCE_ATTEMPTS = 20;
/** How much repetition is penalized. */
const NOVELTY_WEIGHT = 0.3;
/** Pick randomly among this many top-scoring candidates so it doesn't feel scripted. */
const TOP_K = 5;

export interface Candidate {
  itemId: string;
  skillId: string;
  difficulty: number;
  timesSeen: number;
  nextDueAt: Date | null;
}

export interface SelectContext {
  /** Ability per skill id. Missing entries fall back to the cold-start seed. */
  thetaBySkill: ReadonlyMap<string, number>;
  /** Attempts per skill id, so under-sampled skills can be prioritized. */
  attemptsBySkill?: ReadonlyMap<string, number>;
  now: Date;
  /** Items already answered this session — hard exclusion, never repeat within a sitting. */
  excludeItemIds?: ReadonlySet<string>;
  rng?: () => number;
}

export interface Scored {
  candidate: Candidate;
  score: number;
  expected: number;
}

function thetaFor(ctx: SelectContext, skillId: string): number {
  return ctx.thetaBySkill.get(skillId) ?? SEED_THETA;
}

/** Gaussian around the target probability. Peaks at TARGET_P, falls off smoothly. */
export function difficultyFit(expected: number): number {
  const z = (expected - TARGET_P) / FIT_SIGMA;
  return Math.exp(-z * z);
}

/**
 * Favor the skills he's weakest at — but only relative to his own spread, so a profile
 * with uniformly low ability doesn't get stuck hammering one skill forever.
 */
function skillNeed(ctx: SelectContext, skillId: string): number {
  const thetas = [...ctx.thetaBySkill.values()];
  if (thetas.length < 2) return 1;

  const max = Math.max(...thetas);
  const min = Math.min(...thetas);
  const spread = max - min;
  if (spread < 1e-6) return 1;

  // 1 for the weakest skill, 0 for the strongest.
  return (max - thetaFor(ctx, skillId)) / spread;
}

function novelty(timesSeen: number): number {
  return 1 / (1 + timesSeen);
}

/** 1 for a skill we've never sampled, 0 once its estimate has settled. */
function explorationNeed(ctx: SelectContext, skillId: string): number {
  const attempts = ctx.attemptsBySkill?.get(skillId) ?? 0;
  return 1 - Math.min(1, attempts / CONFIDENCE_ATTEMPTS);
}

export function scoreCandidate(ctx: SelectContext, c: Candidate): Scored {
  const expected = pCorrect(thetaFor(ctx, c.skillId), c.difficulty);
  // Skill priority blends a fixed base, "he's weak at this", and "we don't know yet".
  const base = 1 - SKILL_NEED_WEIGHT - SKILL_EXPLORE_WEIGHT;
  const skillPriority =
    base +
    SKILL_NEED_WEIGHT * skillNeed(ctx, c.skillId) +
    SKILL_EXPLORE_WEIGHT * explorationNeed(ctx, c.skillId);

  const score =
    difficultyFit(expected) *
    skillPriority *
    (1 - NOVELTY_WEIGHT + NOVELTY_WEIGHT * novelty(c.timesSeen));

  return { candidate: c, score, expected };
}

export function selectNext(
  candidates: readonly Candidate[],
  ctx: SelectContext,
): Scored | null {
  const rng = ctx.rng ?? Math.random;
  const exclude = ctx.excludeItemIds ?? new Set<string>();

  const eligible = candidates.filter((c) => !exclude.has(c.itemId));
  if (eligible.length === 0) return null;

  const due = eligible.filter((c) => isDue(c, ctx.now));

  // Reserve a share of turns for review. Falls through to the fresh pool when nothing's due.
  const pool = due.length > 0 && rng() < REVIEW_SLOT_RATE ? due : eligible;

  const scored = pool.map((c) => scoreCandidate(ctx, c)).sort((a, b) => b.score - a.score);

  const top = scored.slice(0, Math.min(TOP_K, scored.length));
  return top[Math.floor(rng() * top.length)] ?? null;
}
