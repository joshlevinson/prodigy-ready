/**
 * Turn resolution.
 *
 * Two contracts govern this file, and neither is negotiable:
 *
 * 1. A WRONG ANSWER IS CONTENT, NOT PUNISHMENT. The first miss costs the streak and
 *    nothing else — reteach line, one distractor removed, control straight back, no damage
 *    taken. Only a second miss lets the enemy swing.
 *
 * 2. THE DECISION HAPPENS BEFORE THE QUESTION. The player picks a spell, then the question
 *    appears clean, then the spell resolves. Strategy and reading never compete for the
 *    same attention — which is what keeps the game layer from becoming a seductive detail
 *    that crowds out the learning.
 *
 * Pure functions, no I/O, so scripts/simulate.ts can play thousands of battles and prove
 * the balance instead of us guessing at it.
 */

import { effectiveness, type Element } from "@/content/elements";
import {
  FOCUS_MAX, FOCUS_START, canAfford, focusGain, spellFor, type Spell,
} from "@/content/spells";

// ---- tuning ---------------------------------------------------------------------------

/** Streak caps low because spell power and elements now carry the damage range. */
export const STREAK_CAP_MULTIPLIER = 1.5;
const STREAK_STEP = 0.1;

const FAST_MS = 6000;
const SLOW_MS = 15000;
const MAX_SPEED_BONUS = 0.15;

/** Credit weight for an answer that only landed after the hint. */
export const AFTER_HINT_WEIGHT = 0.5;
/** Damage scaling for the same. */
const AFTER_HINT_DAMAGE = 0.5;

/**
 * Wild creatures are only catchable below this share of their health.
 *
 * Was 0.3, which measured as unreachable: anyone strong enough to fight in a zone kills
 * from above 30% in a single hit, so the Snare button essentially never appeared and the
 * whole collection loop — the Pokemon hook this redesign rests on — was dead on arrival.
 * At 0.5 there is a real window, and the squared curve below keeps a half-health catch a
 * genuine gamble while a sliver-of-health one is likely.
 */
export const CATCH_HP_THRESHOLD = 0.5;
const CATCH_BASE = 0.05;
const CATCH_HP_WEIGHT = 0.75;
const CATCH_STREAK_BONUS = 0.05;
const CATCH_RARITY_PENALTY = 0.12;
const CATCH_MIN = 0.05;
const CATCH_MAX = 0.9;

/**
 * Enemy stats are scaled from the species base numbers, which were written as *collectible
 * power* (how cool is a megalodon) rather than as balanced encounter difficulty. Used raw
 * they make every fight a coin flip the player loses — measured at 53% win rate for a
 * reader answering 77% correctly, which is precisely the wrong message for this kid.
 *
 * These two numbers set the race: the player should need ~8 turns to win, the enemy ~1.5x
 * that to win, which lands fights in the 6-12 question band.
 *
 * ATTACK_SCALE IS TUNED AGAINST THE STRUGGLING READER, NOT THE AVERAGE ONE. A sweep showed
 * 0.48 gives a nicer-looking 83% win rate at 77% accuracy — but drops a 60%-accuracy reader
 * to 58%, meaning he loses nearly half his fights. He is the player this exists for, and he
 * already believes he is bad at reading; a game that confirms it is worse than no game.
 * At 0.42 a struggling reader still wins ~73% and a typical one ~90%.
 *
 * Verified by scripts/simulate-battle.ts — change these and re-run it.
 */
export const ENEMY_HP_SCALE = 2.8;
export const ENEMY_ATTACK_SCALE = 0.42;

/**
 * Pack sizes, and what being in a pack costs each member.
 *
 * A trio at full strength would be three times the incoming damage and three times the
 * health — a wall, not a fight. Members are scaled so a trio is a bit under twice a lone
 * enemy in total threat: more targets and more decisions, not a brick.
 * Verified in scripts/simulate-battle.ts; change these and re-run it.
 */
/**
 * Pack sizes, gated by level.
 *
 * Packs are a mid-game idea, for two reasons. Design: introducing "pick a target" on top
 * of "pick an element" at level 1 is too much at once. Arithmetic: damage floors at 1 per
 * attacker, so at level 1 a trio deals at least 3 a turn against 34 health no matter how
 * the scaling is set — the tuning dial simply stops responding, and measured win rate sits
 * pinned around 63% whatever you do. By level 10 the numbers have the resolution to tune.
 */
const PACK_TABLE: ReadonlyArray<{
  minLevel: number;
  weights: ReadonlyArray<{ size: 1 | 2 | 3; weight: number }>;
}> = [
  { minLevel: 10, weights: [{ size: 1, weight: 62 }, { size: 2, weight: 27 }, { size: 3, weight: 11 }] },
  { minLevel: 5, weights: [{ size: 1, weight: 78 }, { size: 2, weight: 22 }] },
  { minLevel: 1, weights: [{ size: 1, weight: 100 }] },
];

/**
 * HP and attack are scaled SEPARATELY, and that matters more than it looks.
 *
 * Scaling both together compounds: a trio at 0.58 each is ~1.7x the health (so ~1.7x the
 * turns) AND ~1.7x the damage per turn, which is ~3x the total damage taken over a fight.
 * Measured: it dropped a 60%-accuracy reader from 73% to 62% wins.
 *
 * The numbers are chosen as PACK TOTALS, then divided, because totals are what the
 * player experiences: total damage per turn ~1.0 / 1.15 / 1.25, total health
 * ~1.0 / 1.45 / 1.8. Bigger packs last longer and hit a little harder, monotonically.
 *
 * Tuning these per-member instead produced a pack of two that was HARDER than a pack of
 * three, which is the sort of thing only a simulator tells you.
 */
export const PACK_HP_SCALE: Record<1 | 2 | 3, number> = { 1: 1, 2: 0.725, 3: 0.6 };
export const PACK_ATTACK_SCALE: Record<1 | 2 | 3, number> = { 1: 1, 2: 0.5, 3: 0.36 };

export function packWeightsFor(level: number) {
  return (PACK_TABLE.find((row) => level >= row.minLevel) ?? PACK_TABLE[PACK_TABLE.length - 1])
    .weights;
}

export function rollPackSize(level: number, rng: () => number = Math.random): 1 | 2 | 3 {
  const weights = packWeightsFor(level);
  const total = weights.reduce((sum, p) => sum + p.weight, 0);
  let roll = rng() * total;
  for (const { size, weight } of weights) {
    roll -= weight;
    if (roll <= 0) return size;
  }
  return 1;
}

// ---- state ------------------------------------------------------------------------------

export interface Combatant {
  id: string;
  speciesKey: string;
  name: string;
  element: Element;
  spriteKey: string;
  level: number;
  hp: number;
  maxHp: number;
  attack: number;
  /** Only set for wild enemies; drives catch difficulty. */
  rarity?: 1 | 2 | 3;
}

export type BattlePhase = "choosing" | "question" | "after-hint" | "over";

export interface BattleState {
  team: Combatant[];
  activeIndex: number;
  /**
   * The opposing pack, 1-3 strong. Defeated members stay in the array at 0 hp so the
   * scene keeps its layout and the UI can show them falling rather than popping out.
   * Caught ones are removed outright — they are yours now.
   */
  enemies: Combatant[];
  /** Which pack member the player's next move is aimed at. */
  targetIndex: number;
  focus: number;
  streak: number;
  phase: BattlePhase;
  turns: number;
  /** Guard halves the next incoming hit. */
  guarding: boolean;
  /** The spell chosen this turn, awaiting the answer that powers it. */
  pendingSpellKey: string | null;
  /** Species caught this battle. A pack can yield more than one. */
  caughtSpeciesKeys: string[];
  outcome: "won" | "lost" | "caught" | null;
}

export type TurnEvent =
  | {
      type: "player-hit";
      damage: number;
      multiplier: number;
      effectiveness: "strong" | "neutral" | "weak";
      spellKey: string;
      targetId: string;
    }
  | { type: "spell-fizzled"; spellKey: string }
  | { type: "hint-offered" }
  | { type: "guard-raised" }
  | { type: "enemy-hit"; damage: number; blocked: boolean; sourceId: string }
  | { type: "creature-fainted"; combatantId: string }
  | { type: "swapped-in"; combatantId: string }
  | { type: "catch-attempt"; chance: number; success: boolean; targetId: string }
  | { type: "enemy-down"; combatantId: string }
  | { type: "enemy-defeated" }
  | { type: "player-defeated" };

export interface TurnResult {
  state: BattleState;
  events: TurnEvent[];
  /** Weight for the Elo update — a hinted answer moves ability half as much. */
  creditWeight: number;
}

// ---- setup -------------------------------------------------------------------------------

export function newBattle(team: Combatant[], enemies: Combatant | Combatant[]): BattleState {
  const pack = Array.isArray(enemies) ? enemies : [enemies];

  // Fail at construction rather than produce a battle that cannot be rendered. `active()`
  // reads team[activeIndex] and has the same shape that made `target()` crash the screen
  // when a pack emptied; the difference is that the team is never filtered, so guarding
  // the entry point is enough to keep it honest.
  if (team.length === 0) throw new Error("a battle needs at least one creature on the team");
  if (pack.length === 0) throw new Error("a battle needs at least one enemy");

  return {
    team,
    activeIndex: 0,
    enemies: pack,
    targetIndex: 0,
    focus: FOCUS_START,
    streak: 0,
    phase: "choosing",
    turns: 0,
    guarding: false,
    pendingSpellKey: null,
    caughtSpeciesKeys: [],
    outcome: null,
  };
}

export function active(state: BattleState): Combatant {
  return state.team[state.activeIndex];
}

/**
 * The pack member currently aimed at, or undefined when there is nothing left to aim at.
 *
 * THE UNDEFINED IS REAL AND THE TYPE MUST SAY SO. Catching the last creature removes it
 * from the pack, leaving `enemies` empty — and this used to be declared as returning
 * `Combatant`, so `target(battle).element` compiled cleanly and crashed the battle screen
 * the moment a catch succeeded. TypeScript could not see it because `noUncheckedIndexedAccess`
 * is off, which types `enemies[0]` as Combatant even for an empty array.
 *
 * Callers that genuinely cannot have an empty pack should use `requireTarget`.
 */
export function target(state: BattleState): Combatant | undefined {
  return (
    state.enemies[state.targetIndex] ??
    state.enemies.find((e) => e.hp > 0) ??
    state.enemies[0]
  );
}

/**
 * The target, when the caller is mid-turn and a pack is guaranteed to exist.
 * Throws rather than returning a bad value, so a mistake surfaces here and not three
 * frames later as a render crash.
 */
export function requireTarget(state: BattleState): Combatant {
  const t = target(state);
  if (!t) throw new Error("no target: the pack is empty");
  return t;
}

export function livingEnemies(state: BattleState): Combatant[] {
  return state.enemies.filter((e) => e.hp > 0);
}

/**
 * Aim at a different pack member.
 *
 * Choosing a target is the second decision a pack adds — kill the dangerous one, or
 * weaken the one you actually want to catch.
 */
export function setTarget(state: BattleState, index: number): BattleState {
  const picked = state.enemies[index];
  if (!picked || picked.hp === 0) return state;
  return { ...state, targetIndex: index };
}

/** After a kill or a catch, aim at something that is still standing. */
function retarget(state: BattleState): number {
  if (state.enemies[state.targetIndex]?.hp > 0) return state.targetIndex;
  const next = state.enemies.findIndex((e) => e.hp > 0);
  return next >= 0 ? next : 0;
}

// ---- multipliers ---------------------------------------------------------------------------

export function streakMultiplier(streak: number): number {
  return Math.min(1 + STREAK_STEP * streak, STREAK_CAP_MULTIPLIER);
}

export function speedMultiplier(msElapsed: number, isPassageItem: boolean): number {
  // No speed bonus on passage questions. Rewarding a fast answer on a reading comprehension
  // item rewards skimming, which is the exact habit this is trying to break.
  if (isPassageItem) return 1;
  if (msElapsed <= FAST_MS) return 1 + MAX_SPEED_BONUS;
  if (msElapsed >= SLOW_MS) return 1;
  return 1 + MAX_SPEED_BONUS * (1 - (msElapsed - FAST_MS) / (SLOW_MS - FAST_MS));
}

export function catchChance(enemy: Combatant, streak: number): number {
  const hpFactor = 1 - enemy.hp / enemy.maxHp;
  const raw =
    CATCH_BASE +
    // Squared: the reward for grinding it down to a sliver should be steep, so that
    // "one more careful turn" beats "throw and hope".
    CATCH_HP_WEIGHT * hpFactor * hpFactor +
    CATCH_STREAK_BONUS * Math.min(streak, 4) -
    CATCH_RARITY_PENALTY * ((enemy.rarity ?? 1) - 1);
  return Math.min(CATCH_MAX, Math.max(CATCH_MIN, raw));
}

export function canSnare(state: BattleState): boolean {
  const t = target(state);
  return t !== undefined && t.hp > 0 && t.hp / t.maxHp <= CATCH_HP_THRESHOLD;
}

// ---- choosing ------------------------------------------------------------------------------

/** Actions the player can legally take right now. Strike is always in here. */
export function availableSpells(state: BattleState, spellbook: Spell[]): Spell[] {
  return spellbook.filter((s) => {
    if (!canAfford(s, state.focus)) return false;
    if (s.kind === "snare") return canSnare(state);
    return true;
  });
}

export function chooseSpell(state: BattleState, spellKey: string): BattleState {
  const spell = spellFor(spellKey);
  if (!canAfford(spell, state.focus)) {
    throw new Error(`cannot afford ${spellKey}: ${state.focus} focus`);
  }
  if (spell.kind === "snare" && !canSnare(state)) {
    throw new Error("target is not weak enough to snare");
  }
  return { ...state, pendingSpellKey: spellKey, phase: "question" };
}

// ---- resolution -----------------------------------------------------------------------------

export interface AnswerInput {
  correct: boolean;
  msElapsed: number;
  isPassageItem: boolean;
  rng?: () => number;
}

export function resolveAnswer(state: BattleState, input: AnswerInput): TurnResult {
  if (state.pendingSpellKey === null) throw new Error("no spell chosen");

  const rng = input.rng ?? Math.random;
  const spell = spellFor(state.pendingSpellKey);
  const events: TurnEvent[] = [];
  const next: BattleState = {
    ...state,
    team: [...state.team],
    enemies: state.enemies.map((e) => ({ ...e })),
  };

  // --- first miss: reteach and retry, nothing lost but the streak -------------------------
  if (!input.correct && state.phase === "question") {
    next.phase = "after-hint";
    next.streak = 0;
    events.push({ type: "hint-offered" });
    return { state: next, events, creditWeight: 1 };
  }

  next.turns = state.turns + 1;
  const afterHint = state.phase === "after-hint";
  next.focus = Math.min(FOCUS_MAX, state.focus + focusGain(input.correct, afterHint));
  next.pendingSpellKey = null;
  next.phase = "choosing";

  // --- second miss: the spell fizzles and the pack closes in -------------------------------
  if (!input.correct) {
    next.focus = Math.min(FOCUS_MAX, state.focus);
    next.streak = 0;
    events.push({ type: "spell-fizzled", spellKey: spell.key });
    packAttacks(next, events);
    finish(next, events);
    return { state: next, events, creditWeight: 1 };
  }

  // --- correct: the chosen action happens ----------------------------------------------------
  next.focus = Math.max(0, next.focus - spell.focusCost);
  next.streak = afterHint ? 0 : state.streak + 1;

  if (spell.kind === "guard") {
    next.guarding = true;
    events.push({ type: "guard-raised" });
    packAttacks(next, events);
    finish(next, events);
    return { state: next, events, creditWeight: afterHint ? AFTER_HINT_WEIGHT : 1 };
  }

  if (spell.kind === "snare") {
    const quarry = next.enemies[next.targetIndex];
    const chance = catchChance(quarry, state.streak);
    const success = rng() < chance;
    events.push({ type: "catch-attempt", chance, success, targetId: quarry.id });

    if (success) {
      next.caughtSpeciesKeys = [...next.caughtSpeciesKeys, quarry.speciesKey];
      // Caught creatures leave the field entirely — unlike a defeated one, which stays
      // at 0 hp so the scene keeps its shape.
      next.enemies = next.enemies.filter((_, i) => i !== next.targetIndex);
      next.targetIndex = retarget(next);

      if (livingEnemies(next).length === 0) {
        next.outcome = "caught";
        next.phase = "over";
        return { state: next, events, creditWeight: afterHint ? AFTER_HINT_WEIGHT : 1 };
      }
    }

    // Whether it worked or not, the rest of the pack gets its turn.
    packAttacks(next, events);
    finish(next, events);
    return { state: next, events, creditWeight: afterHint ? AFTER_HINT_WEIGHT : 1 };
  }

  const attacker = active(next);
  const quarry = next.enemies[next.targetIndex];
  const elementMult = spell.element ? effectiveness(spell.element, quarry.element) : 1;

  const multiplier =
    spell.power *
    elementMult *
    streakMultiplier(state.streak) *
    speedMultiplier(input.msElapsed, input.isPassageItem) *
    (afterHint ? AFTER_HINT_DAMAGE : 1);

  const damage = Math.max(1, Math.round(attacker.attack * multiplier));
  quarry.hp = Math.max(0, quarry.hp - damage);

  events.push({
    type: "player-hit",
    damage,
    multiplier,
    effectiveness: elementMult > 1 ? "strong" : elementMult < 1 ? "weak" : "neutral",
    spellKey: spell.key,
    targetId: quarry.id,
  });

  if (quarry.hp === 0) {
    events.push({ type: "enemy-down", combatantId: quarry.id });
    next.targetIndex = retarget(next);
  }

  packAttacks(next, events);
  finish(next, events);

  return { state: next, events, creditWeight: afterHint ? AFTER_HINT_WEIGHT : 1 };
}

/**
 * Every living pack member takes its turn.
 *
 * Guard halves only the FIRST hit of the round, not each one — otherwise a single point
 * of Focus would blunt a whole trio and the pack would stop mattering.
 */
function packAttacks(state: BattleState, events: TurnEvent[]) {
  for (const enemy of state.enemies) {
    if (enemy.hp === 0) continue;
    if (state.team.every((c) => c.hp === 0)) return;
    applyEnemyAttack(state, events, enemy);
  }
}

function applyEnemyAttack(state: BattleState, events: TurnEvent[], enemy: Combatant) {
  if (enemy.hp === 0) return;

  const blocked = state.guarding;
  // enemy.attack is fractional on purpose (see toEnemy); this is the single rounding.
  const raw = blocked ? enemy.attack / 2 : enemy.attack;
  const damage = Math.max(1, Math.round(raw));
  state.guarding = false;

  const target = { ...state.team[state.activeIndex] };
  target.hp = Math.max(0, target.hp - damage);
  state.team[state.activeIndex] = target;

  events.push({ type: "enemy-hit", damage, blocked, sourceId: enemy.id });

  if (target.hp === 0) {
    events.push({ type: "creature-fainted", combatantId: target.id });
    const nextUp = state.team.findIndex((c) => c.hp > 0);
    if (nextUp >= 0) {
      state.activeIndex = nextUp;
      events.push({ type: "swapped-in", combatantId: state.team[nextUp].id });
    }
  }
}

function finish(state: BattleState, events: TurnEvent[]) {
  if (livingEnemies(state).length === 0) {
    state.outcome = "won";
    state.phase = "over";
    events.push({ type: "enemy-defeated" });
    return;
  }
  if (state.team.every((c) => c.hp === 0)) {
    state.outcome = "lost";
    state.phase = "over";
    events.push({ type: "player-defeated" });
  }
}

export function isOver(state: BattleState): boolean {
  return state.phase === "over";
}
