/**
 * Battle balance harness.
 *
 * "It's boring" was the last verdict, and the version before it was never measured — it was
 * assembled from plausible-looking constants. Fight length and win rate are the two numbers
 * that decide whether combat feels like a game or a chore, so they get measured.
 *
 * Targets:
 *   - a typical fight runs 6-12 questions (short enough to finish, long enough to be a fight)
 *   - a reader answering at ~77% wins ~80% of even-level fights
 *   - Focus is never stranded: there is always something worth casting
 *
 * Run:  npx tsx scripts/simulate-battle.ts
 */

import {
  active,
  newBattle, chooseSpell, resolveAnswer, availableSpells, canSnare, setTarget,
  livingEnemies, requireTarget, ENEMY_HP_SCALE, ENEMY_ATTACK_SCALE, PACK_HP_SCALE,
  PACK_ATTACK_SCALE, rollPackSize, switchTo,
  type BattleState, type Combatant,
} from "../src/server/engine/battle";
import { bookFor, type Spell } from "../src/content/spells";
import { effectiveness, type Element } from "../src/content/elements";
import { SPECIES, speciesFor, statsAtLevel } from "../src/content/creatures";
import { makeRng } from "./simulate";

export type Policy = "naive" | "banker";

/** How hurt the side must be before a simulated player spends a turn mending. */
const HEAL_THRESHOLD = 0.55;

/** Naive spends everything immediately; banker saves for an elementally-strong heavy hit. */
function pickSpell(state: BattleState, book: Spell[], policy: Policy): Spell {
  const options = availableSpells(state, book).filter((s) => s.kind !== "snare");
  const enemyEl = requireTarget(state).element;

  const score = (s: Spell) => {
    const mult = s.element ? effectiveness(s.element, enemyEl) : 1;
    return s.power * mult;
  };

  const attacks = options.filter((s) => s.kind !== "guard" && s.kind !== "heal");

  // Mend when the side is hurt enough to be worth a turn. Without this the simulator would
  // measure a game in which the healer never heals, which is the wrong game.
  const heal = options.find((s) => s.kind === "heal");
  if (heal) {
    const hurt = state.team.filter((c) => c.hp > 0);
    const health =
      hurt.reduce((sum, c) => sum + c.hp, 0) / Math.max(1, hurt.reduce((s2, c) => s2 + c.maxHp, 0));
    if (health < HEAL_THRESHOLD) return heal;
  }

  if (policy === "banker") {
    // Hold for a strong heavy hit if one exists in the book and is nearly affordable.
    const strongHeavy = book.find(
      (s) => s.kind === "heavy" && s.element && effectiveness(s.element, enemyEl) > 1,
    );
    if (strongHeavy) {
      if (state.focus >= strongHeavy.focusCost) return strongHeavy;
      // Not there yet: use a free strike rather than spending the bank.
      return attacks.find((s) => s.focusCost === 0)!;
    }
  }

  return attacks.sort((a, b) => score(b) - score(a))[0];
}

function makeTeam(keys: string[], level: number): Combatant[] {
  return keys.map((key, i) => {
    const sp = speciesFor(key);
    const stats = statsAtLevel(sp, level);
    return {
      id: `p${i}`, speciesKey: key, name: sp.stages[0].name, element: sp.element,
      spriteKey: sp.stages[0].spriteKey, level, hp: stats.maxHp, maxHp: stats.maxHp,
      attack: stats.attack,
    };
  });
}

function makeEnemy(key: string, level: number, packSize: 1 | 2 | 3 = 1, slot = 0): Combatant {
  const sp = speciesFor(key);
  const stats = statsAtLevel(sp, level);
  const maxHp = Math.max(1, Math.round(stats.maxHp * ENEMY_HP_SCALE * PACK_HP_SCALE[packSize]));
  return {
    id: `e${slot}`, speciesKey: key, name: sp.stages[0].name, element: sp.element,
    spriteKey: sp.stages[0].spriteKey, level, hp: maxHp, maxHp,
    attack: stats.attack * ENEMY_ATTACK_SCALE * PACK_ATTACK_SCALE[packSize],
    rarity: sp.rarity,
  };
}

export interface FightResult {
  questions: number;
  won: boolean;
  /** Turns where the only affordable attack was a free Strike. */
  strandedTurns: number;
  packSize: number;
}

export function simulateFight(opts: {
  teamKeys: string[];
  enemyKey: string;
  level: number;
  accuracy: number;
  policy: Policy;
  rng: () => number;
  /** Fixed pack size, or rolled from the real distribution when omitted. */
  packSize?: 1 | 2 | 3;
}): FightResult {
  const { teamKeys, enemyKey, level, accuracy, policy, rng } = opts;

  const team = makeTeam(teamKeys, level);

  const packSize = opts.packSize ?? rollPackSize(level, rng);
  const pack = Array.from({ length: packSize }, (_, slot) =>
    makeEnemy(enemyKey, level, packSize, slot),
  );
  let state = newBattle(team, pack);

  let questions = 0;
  let strandedTurns = 0;
  const HARD_CAP = 60;

  while (!state.outcome && questions < HARD_CAP) {
    // Focus fire the weakest living target — what a competent player does, and it keeps
    // the sim from spreading damage and inflating fight length.
    const weakest = state.enemies
      .map((e, i) => ({ e, i }))
      .filter(({ e }) => e.hp > 0)
      .sort((a, b) => a.e.hp - b.e.hp)[0];
    if (weakest) state = setTarget(state, weakest.i);

    // Hand the turn to whoever answers this target best. Every creature now brings only
    // its OWN element's moves, so who acts decides what can be cast — modelling a player
    // who never switches would measure a game nobody plays.
    const quarry = requireTarget(state);
    const best = state.field
      .filter((i) => (state.team[i]?.hp ?? 0) > 0)
      .sort(
        (a, b) =>
          effectiveness(state.team[b].element as Element, quarry.element as Element) -
          effectiveness(state.team[a].element as Element, quarry.element as Element),
      )[0];
    if (best !== undefined && best !== state.activeIndex) state = switchTo(state, best);

    // Each creature brings its own moves, so the book is read off whoever is acting.
    const book = bookFor(active(state));
    const spell = pickSpell(state, book, policy);
    const attacks = availableSpells(state, book).filter(
      (s) => s.kind !== "guard" && s.kind !== "snare",
    );
    if (attacks.length === 1 && attacks[0].focusCost === 0 && state.focus >= 2) strandedTurns++;

    state = chooseSpell(state, spell.key);

    // First attempt.
    questions++;
    let r = resolveAnswer(state, {
      correct: rng() < accuracy, msElapsed: 9000, isPassageItem: false, rng,
    });

    // A miss hands control back for a second go at the same question.
    if (r.state.phase === "after-hint") {
      r = resolveAnswer(r.state, {
        correct: rng() < accuracy, msElapsed: 6000, isPassageItem: false, rng,
      });
    }
    state = r.state;
  }

  return { questions, won: state.outcome === "won", strandedTurns, packSize };
}

export function runBatch(opts: {
  teamKeys: string[];
  enemyKeys: string[];
  level: number;
  accuracy: number;
  policy: Policy;
  trials?: number;
  seed?: number;
  /** Force the pack size, so a matched field can be tuned one size at a time. */
  packSize?: 1 | 2 | 3;
}) {
  const { trials = 300, seed = 1 } = opts;
  const rng = makeRng(seed);
  const results: FightResult[] = [];

  for (let i = 0; i < trials; i++) {
    const enemyKey = opts.enemyKeys[i % opts.enemyKeys.length];
    results.push(simulateFight({ ...opts, enemyKey, rng }));
  }

  const questions = results.map((r) => r.questions).sort((a, b) => a - b);
  const byPack = (n: number) => results.filter((r) => r.packSize === n);
  const winRateFor = (n: number) => {
    const g = byPack(n);
    return g.length ? g.filter((r) => r.won).length / g.length : null;
  };

  return {
    soloWinRate: winRateFor(1),
    trioWinRate: winRateFor(3),
    medianQuestions: questions[Math.floor(questions.length / 2)],
    p10Questions: questions[Math.floor(questions.length * 0.1)],
    p90Questions: questions[Math.floor(questions.length * 0.9)],
    winRate: results.filter((r) => r.won).length / results.length,
    strandedRate:
      results.reduce((s, r) => s + r.strandedTurns, 0) /
      results.reduce((s, r) => s + r.questions, 0),
  };
}

// ---- report -----------------------------------------------------------------------------

if (process.argv[1]?.endsWith("simulate-battle.ts")) {
  const commonFoes = SPECIES.filter((s) => s.kind === "wild" && s.rarity === 1).map((s) => s.key);
  const midFoes = SPECIES.filter((s) => s.kind === "wild" && s.rarity === 2).map((s) => s.key);
  const toughFoes = SPECIES.filter((s) => s.kind === "wild" && s.rarity === 3).map((s) => s.key);

  const scenarios: Array<[string, Parameters<typeof runBatch>[0]]> = [
    // Matched fields, one pack size at a time. A trio is now three-against-three rather
    // than three-against-one, so the handicap the pack scaling used to carry has to come
    // off — and by how much is a question only these rows answer.
    ["matched 1v1, struggling (60%)", {
      teamKeys: ["cinderpup", "toad", "crab"], enemyKeys: midFoes, level: 10,
      accuracy: 0.6, policy: "naive", packSize: 1,
    }],
    ["matched 2v2, struggling (60%)", {
      teamKeys: ["cinderpup", "toad", "crab"], enemyKeys: midFoes, level: 10,
      accuracy: 0.6, policy: "naive", packSize: 2,
    }],
    ["matched 3v3, struggling (60%)", {
      teamKeys: ["cinderpup", "toad", "crab"], enemyKeys: midFoes, level: 10,
      accuracy: 0.6, policy: "naive", packSize: 3,
    }],
    ["matched 3v3, typical (77%)", {
      teamKeys: ["cinderpup", "toad", "crab"], enemyKeys: midFoes, level: 10,
      accuracy: 0.77, policy: "naive", packSize: 3,
    }],
    // A healer on the team. Mending is the strongest balance lever in the game — it adds
    // effective health without adding damage — so it gets measured, not assumed.
    //
    // CAVEAT worth keeping in mind when reading these two rows: a single battle understates
    // a healer. Across one fight you rarely die, you just need to out-damage; mending is
    // meant to earn its place over a RUN, where damage carries from node to node. Until
    // there is a run simulator, treat "not a trap" as the bar here rather than "wins".
    ["matched 3v3 WITH a healer, struggling (60%)", {
      teamKeys: ["cinderpup", "newt", "toad"], enemyKeys: midFoes, level: 10,
      accuracy: 0.6, policy: "naive", packSize: 3,
    }],
    ["matched 3v3 WITH a healer, typical (77%)", {
      teamKeys: ["cinderpup", "newt", "toad"], enemyKeys: midFoes, level: 10,
      accuracy: 0.77, policy: "naive", packSize: 3,
    }],
    ["level 1, one starter, common foes, 77% accuracy", {
      teamKeys: ["cinderpup"], enemyKeys: commonFoes, level: 1, accuracy: 0.77, policy: "naive",
    }],
    ["level 1, struggling (60% accuracy)", {
      teamKeys: ["cinderpup"], enemyKeys: commonFoes, level: 1, accuracy: 0.6, policy: "naive",
    }],
    ["level 1, strong reader (90%)", {
      teamKeys: ["cinderpup"], enemyKeys: commonFoes, level: 1, accuracy: 0.9, policy: "naive",
    }],
    ["level 10, full team of 3 vs mid-tier foes", {
      teamKeys: ["cinderpup", "frostkit", "mireling"], enemyKeys: midFoes, level: 10,
      accuracy: 0.77, policy: "naive",
    }],
    ["level 10, full team vs RARE foes (the real mid-game)", {
      teamKeys: ["cinderpup", "frostkit", "mireling"], enemyKeys: toughFoes, level: 10,
      accuracy: 0.77, policy: "naive",
    }],
    ["level 10, banker policy (saves for heavy hits)", {
      teamKeys: ["cinderpup", "frostkit", "mireling"], enemyKeys: commonFoes, level: 10,
      accuracy: 0.77, policy: "banker",
    }],
  ];

  console.log(
    `${"scenario".padEnd(46)}${"questions".padStart(18)}${"win".padStart(8)}${"stranded".padStart(10)}`,
  );
  console.log("-".repeat(82));

  for (const [label, opts] of scenarios) {
    const r = runBatch(opts);
    console.log(
      label.padEnd(46) +
        `${r.medianQuestions} (${r.p10Questions}-${r.p90Questions})`.padStart(18) +
        `${(r.winRate * 100).toFixed(0)}%`.padStart(8) +
        `${(r.strandedRate * 100).toFixed(0)}%`.padStart(10),
    );
  }
  console.log(
    "\ntargets: median 6-12 questions; stranded ~0%; a fight is mostly WINNABLE (>=90%)." +
      "\n  Difficulty lives in the run, not the fight — health carries between nodes, so a" +
      "\n  route is lost to attrition rather than to any single battle. See sim:run, which" +
      "\n  is where the 55%/75% completion targets are asserted.",
  );
}
