/**
 * Whole runs, not single fights.
 *
 * `simulate-battle.ts` answers "is this fight fair". It cannot answer the questions that
 * actually decide whether a run is worth playing, because every one of them is about what
 * carries BETWEEN nodes:
 *
 *   - Is healing worth a turn? In one fight you rarely die, you only need to out-damage —
 *     so a single battle systematically understates a healer and a satchel. Across a route
 *     where damage persists, mending is the difference between reaching the boss and not.
 *   - Do Camp stops matter? If a route that skips them fails no more often, the choice of
 *     where to go is decoration.
 *   - Is a run one sitting? The plan says 40-60 questions. Nothing has ever measured it.
 *
 * A run is played node by node with health carrying, Camps healing, Caches handing over
 * items, and a wipe ending the whole thing.
 *
 *   npm run sim:run
 */

import {
  newBattle, chooseSpell, resolveAnswer, useItem, requireTarget, switchTo, active,
  availableSpells, ENEMY_HP_SCALE, ENEMY_ATTACK_SCALE, PACK_HP_SCALE, PACK_ATTACK_SCALE,
  rollPackSize, type BattleState, type Combatant,
} from "../src/server/engine/battle";
import { bookFor, type Spell } from "../src/content/spells";
import { effectiveness, type Element } from "../src/content/elements";
import { SPECIES, speciesFor, statsAtLevel } from "../src/content/creatures";
import { generateRun, nodeById, type RunMap } from "../src/server/engine/run";
import { REST_HEAL_FRACTION, cacheReward } from "../src/content/nodes";
import { zoneFor } from "../src/content/zones";
import {
  BOSS_ATTACK_MULTIPLIER, BOSS_HP_MULTIPLIER, BOSS_LEVELS_ABOVE,
} from "../src/server/repo/progression";
import { consumableFor, rollConsumable, type Satchel } from "../src/content/consumables";
import { ENCOUNTER_REWARDS, applyEncounterHealth } from "../src/server/engine/encounter";
import { makeRng } from "./simulate";

/** How hurt the side must be before a turn is spent mending. */
const HEAL_THRESHOLD = 0.55;
/** How hurt before an item is spent. Lower than mending: items are scarce. */
const ITEM_THRESHOLD = 0.35;
/** A run that needs more than this many questions has stopped being one sitting. */
const QUESTION_CAP = 120;

export type RestPolicy = "camps" | "skip-camps";

function makeCreature(key: string, level: number, slot: number): Combatant {
  const sp = speciesFor(key);
  const stats = statsAtLevel(sp, level);
  return {
    id: `p${slot}`,
    speciesKey: key,
    name: sp.stages[0].name,
    element: sp.element,
    spriteKey: sp.stages[0].spriteKey,
    level,
    hp: stats.maxHp,
    maxHp: stats.maxHp,
    attack: stats.attack,
  };
}

function makeEnemy(
  key: string, level: number, packSize: 1 | 2 | 3, slot: number, elite: boolean, boss = false,
) {
  const sp = speciesFor(key);
  const stats = statsAtLevel(sp, level);
  const boost = boss ? BOSS_HP_MULTIPLIER : elite ? 1.35 : 1;
  const bite = boss ? BOSS_ATTACK_MULTIPLIER : boost;
  return {
    id: `e${slot}`,
    speciesKey: key,
    name: sp.stages[0].name,
    element: sp.element,
    spriteKey: sp.stages[0].spriteKey,
    level,
    hp: Math.max(1, Math.round(stats.maxHp * ENEMY_HP_SCALE * PACK_HP_SCALE[packSize] * boost)),
    maxHp: Math.max(1, Math.round(stats.maxHp * ENEMY_HP_SCALE * PACK_HP_SCALE[packSize] * boost)),
    attack: stats.attack * ENEMY_ATTACK_SCALE * PACK_ATTACK_SCALE[packSize] * bite,
    rarity: sp.rarity,
  } satisfies Combatant;
}

/**
 * How hurt the worst-off creature on the FIELD is.
 *
 * Measuring the whole team was wrong: benched creatures sit at full health, so a team of
 * three with one out could be at 80% on paper while the creature actually being hit was
 * nearly dead. The healer almost never triggered, and mending looked worthless when it had
 * simply never been cast.
 */
function health(state: BattleState): number {
  const standing = state.field
    .map((i) => state.team[i])
    .filter((c): c is Combatant => c !== undefined && c.hp > 0);
  if (standing.length === 0) return 0;
  return Math.min(...standing.map((c) => c.hp / c.maxHp));
}

function pickMove(state: BattleState, book: Spell[], justHealed: boolean): Spell {
  const options = availableSpells(state, book).filter((s) => s.kind !== "snare");
  const enemyEl = requireTarget(state).element;

  // Mend when hurt, but never twice running. Damage carries between nodes, so a party can
  // sit below the threshold for a whole route — a policy that heals whenever it is allowed
  // to simply stops attacking and the fight never ends. That is a real trap for a player
  // too, not just for this simulation.
  const heal = options.find((s) => s.kind === "heal");
  if (heal && !justHealed && health(state) < HEAL_THRESHOLD) return heal;

  const attacks = options.filter((s) => s.kind !== "guard" && s.kind !== "heal");
  return attacks.sort((a, b) => {
    const score = (s: Spell) => s.power * (s.element ? effectiveness(s.element, enemyEl) : 1);
    return score(b) - score(a);
  })[0];
}

/** One fight inside a run. Health goes in as it stands and comes out as it ends. */
function fightNode(opts: {
  team: Combatant[];
  enemyKeys: string[];
  level: number;
  accuracy: number;
  elite: boolean;
  boss: boolean;
  satchel: Satchel;
  rng: () => number;
}) {
  const { rng, accuracy } = opts;
  const packSize = opts.boss ? 1 : rollPackSize(opts.level, rng);
  // The Warden is the zone's own creature, faced alone and levelled above the team.
  const key = opts.boss
    ? zoneFor("vocabulary").bossKey
    : opts.enemyKeys[Math.floor(rng() * opts.enemyKeys.length)];
  const pack = Array.from({ length: packSize }, (_, slot) =>
    makeEnemy(
      key, opts.level + (opts.boss ? BOSS_LEVELS_ABOVE : 0), packSize, slot,
      opts.elite, opts.boss,
    ),
  );

  let state = newBattle(opts.team, pack, { boss: opts.boss });
  const satchel = { ...opts.satchel };
  let questions = 0;
  let justHealed = false;

  while (!state.outcome && questions < QUESTION_CAP) {
    // Send in whoever answers this target best — the same thing a player does once each
    // creature only carries its own element's moves.
    const quarry = requireTarget(state);
    const best = state.field
      .filter((i) => (state.team[i]?.hp ?? 0) > 0)
      .sort(
        (a, b) =>
          effectiveness(state.team[b].element as Element, quarry.element as Element) -
          effectiveness(state.team[a].element as Element, quarry.element as Element),
      )[0];
    if (best !== undefined && best !== state.activeIndex) state = switchTo(state, best);

    // Badly hurt and carrying something? Spend it. It costs the turn but asks nothing,
    // which is exactly what it is for.
    const itemKey = Object.keys(satchel).find((k) => (satchel[k] ?? 0) > 0);
    if (itemKey && health(state) < ITEM_THRESHOLD) {
      satchel[itemKey] = (satchel[itemKey] ?? 0) - 1;
      state = useItem(state, consumableFor(itemKey)).state;
      continue;
    }

    const spell = pickMove(state, bookFor(active(state)), justHealed);
    justHealed = spell.kind === "heal";
    state = chooseSpell(state, spell.key);

    questions++;
    let turn = resolveAnswer(state, {
      correct: rng() < accuracy, msElapsed: 9000, isPassageItem: false, rng,
    });
    // A first miss hands control back with a hint rather than resolving the turn.
    if (turn.state.phase === "after-hint") {
      questions++;
      turn = resolveAnswer(turn.state, {
        correct: rng() < accuracy, msElapsed: 6000, isPassageItem: false, rng,
      });
    }
    state = turn.state;
  }

  return { state, questions, satchel, won: state.outcome !== "lost" && state.outcome !== null };
}

/** Walk one route from the entrance to the boss, or until the team falls. */
export function simulateRun(opts: {
  teamKeys: string[];
  enemyKeys: string[];
  level: number;
  accuracy: number;
  rest: RestPolicy;
  seed: number;
}) {
  const rng = makeRng(opts.seed);
  const map: RunMap = generateRun("vocabulary", Math.floor(rng() * 1e9));

  let team = opts.teamKeys.map((k, i) => makeCreature(k, opts.level, i));
  let satchel: Satchel = {};
  const teamMax = team.reduce((sum, c) => sum + c.maxHp, 0);
  let questions = 0;
  let cleared = 0;
  let campsTaken = 0;
  // The health budget of a whole run, which is what actually decides whether it is
  // finishable: how much a fight costs against how much a route hands back.
  let lostToFights = 0;
  let healedAtCamps = 0;
  let fights = 0;

  let at = map.entrances[0];
  for (let step = 0; step < 24; step++) {
    const node = nodeById(map, at);
    if (!node) break;

    if (node.kind === "rest") {
      // The whole point of a Camp: it is a node you spend instead of fighting.
      if (opts.rest === "camps") {
        campsTaken++;
        // Matches resolveRest: a Camp heals the fallen too. Without that a run is a death
        // spiral — lose a creature at node two and it is gone for the rest of the route.
        const before = team.reduce((sum, c) => sum + c.hp, 0);
        team = team.map((c) => ({
          ...c,
          hp: Math.min(c.maxHp, c.hp + Math.round(c.maxHp * REST_HEAL_FRACTION)),
        }));
        healedAtCamps += team.reduce((sum, c) => sum + c.hp, 0) - before;
      }
    } else if (node.kind === "cache") {
      const reward = cacheReward(opts.level, rng);
      const key = reward.itemKey ?? rollConsumable(rng).key;
      satchel = { ...satchel, [key]: (satchel[key] ?? 0) + 1 };
    } else if (node.kind === "encounter") {
      // A Sign is read, not fought. It costs a question's worth of reading and pays in the
      // currency a run is actually short of — but ONLY if the scene was understood, which
      // is the whole reason the node is worth walking onto.
      questions++;
      const understood = rng() < opts.accuracy;
      const reward = understood ? ENCOUNTER_REWARDS.good : ENCOUNTER_REWARDS.neutral;
      const before = team.reduce((sum, c) => sum + c.hp, 0);
      team = applyEncounterHealth(team, reward);
      healedAtCamps += team.reduce((sum, c) => sum + c.hp, 0) - before;
      if (understood && reward.itemKey) {
        satchel = { ...satchel, [reward.itemKey]: (satchel[reward.itemKey] ?? 0) + 1 };
      }
    } else {
      const hpBefore = team.reduce((sum, c) => sum + c.hp, 0);
      fights++;
      const result = fightNode({
        team,
        enemyKeys: opts.enemyKeys,
        level: opts.level,
        accuracy: opts.accuracy,
        elite: node.kind === "elite",
        boss: node.kind === "boss",
        satchel,
        rng,
      });
      questions += result.questions;
      satchel = result.satchel;
      team = result.state.team;
      lostToFights += hpBefore - team.reduce((sum, c) => sum + c.hp, 0);

      if (!result.won) {
        return {
          won: false, questions, cleared, campsTaken, reachedBoss: node.kind === "boss",
          lostToFights, healedAtCamps, fights, teamMax,
        };
      }
    }

    cleared++;
    if (node.id === map.bossId) {
      return {
        won: true, questions, cleared, campsTaken, reachedBoss: true,
        lostToFights, healedAtCamps, fights, teamMax,
      };
    }

    // Walk on. Prefer a Camp when hurt, otherwise take the first way forward.
    const onward = node.next.filter(Boolean);
    if (onward.length === 0) break;
    const hurt = team.reduce((s, c) => s + c.hp, 0) / team.reduce((s, c) => s + c.maxHp, 0);
    // Route TOWARD a Camp whenever there is anything worth healing. Waiting until badly
    // hurt meant most Camps were never reached at all, which is why raising how much they
    // heal did nothing to the run at all — the constraint was reaching one, not its size.
    const camp = onward.find((id) => nodeById(map, id)?.kind === "rest");
    at = camp && hurt < 0.85 && opts.rest === "camps" ? camp : onward[0];
  }

  return {
    won: false, questions, cleared, campsTaken, reachedBoss: false,
    lostToFights, healedAtCamps, fights, teamMax,
  };
}

export function runBatch(opts: {
  teamKeys: string[];
  enemyKeys: string[];
  level: number;
  accuracy: number;
  rest: RestPolicy;
  trials?: number;
}) {
  const trials = opts.trials ?? 240;
  const results = Array.from({ length: trials }, (_, i) =>
    simulateRun({ ...opts, seed: i + 1 }),
  );
  const questions = results.map((r) => r.questions).sort((a, b) => a - b);

  return {
    completion: results.filter((r) => r.won).length / trials,
    medianQuestions: questions[Math.floor(trials / 2)],
    p10Questions: questions[Math.floor(trials * 0.1)],
    p90Questions: questions[Math.floor(trials * 0.9)],
    medianCleared:
      [...results.map((r) => r.cleared)].sort((a, b) => a - b)[Math.floor(trials / 2)],
    /** Share of the team's full health a single fight costs. */
    costPerFight:
      results.reduce((s, r) => s + r.lostToFights / Math.max(1, r.fights) / r.teamMax, 0) / trials,
    /** Team-healths handed back over a whole route. */
    healPerRun: results.reduce((s, r) => s + r.healedAtCamps / r.teamMax, 0) / trials,
  };
}

// ---- report -----------------------------------------------------------------------------

if (process.argv[1]?.endsWith("simulate-run.ts")) {
  const midFoes = SPECIES.filter((s) => s.kind === "wild" && s.rarity === 2).map((s) => s.key);

  const attackers = ["cinderpup", "toad", "crab"];
  const withHealer = ["cinderpup", "toad", "newt"];

  const scenarios: Array<[string, Parameters<typeof runBatch>[0]]> = [
    ["struggling (60%), attackers, takes Camps", {
      teamKeys: attackers, enemyKeys: midFoes, level: 10, accuracy: 0.6, rest: "camps",
    }],
    ["struggling (60%), WITH a healer, takes Camps", {
      teamKeys: withHealer, enemyKeys: midFoes, level: 10, accuracy: 0.6, rest: "camps",
    }],
    ["struggling (60%), attackers, SKIPS Camps", {
      teamKeys: attackers, enemyKeys: midFoes, level: 10, accuracy: 0.6, rest: "skip-camps",
    }],
    ["typical (77%), attackers, takes Camps", {
      teamKeys: attackers, enemyKeys: midFoes, level: 10, accuracy: 0.77, rest: "camps",
    }],
    ["typical (77%), WITH a healer, takes Camps", {
      teamKeys: withHealer, enemyKeys: midFoes, level: 10, accuracy: 0.77, rest: "camps",
    }],
    ["strong (90%), attackers, takes Camps", {
      teamKeys: attackers, enemyKeys: midFoes, level: 10, accuracy: 0.9, rest: "camps",
    }],
  ];

  console.log(
    "\nscenario".padEnd(50) + "questions".padStart(12) + "complete".padStart(10) +
      "stops".padStart(8) + "cost/fight".padStart(10) + "heal/run".padStart(9),
  );
  console.log("-".repeat(99));

  for (const [name, opts] of scenarios) {
    const r = runBatch(opts);
    console.log(
      name.padEnd(50) +
        `${r.medianQuestions} (${r.p10Questions}-${r.p90Questions})`.padStart(12) +
        `${Math.round(r.completion * 100)}%`.padStart(10) +
        `${r.medianCleared}`.padStart(8) +
        `${r.costPerFight.toFixed(2)}`.padStart(10) +
        `${r.healPerRun.toFixed(2)}`.padStart(9),
    );
  }

  console.log(
    "\ntargets: a 60%-accuracy reader completes >=55% of runs, a 77% reader >=75%;" +
      "\n  median 40-60 questions, which is one sitting;" +
      "\n  and skipping Camps must measurably hurt, or the route choice is decoration.",
  );
}
