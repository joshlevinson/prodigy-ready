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
  enemy: Combatant;
  focus: number;
  streak: number;
  phase: BattlePhase;
  turns: number;
  /** Guard halves the next incoming hit. */
  guarding: boolean;
  /** The spell chosen this turn, awaiting the answer that powers it. */
  pendingSpellKey: string | null;
  caught: boolean;
  outcome: "won" | "lost" | "caught" | null;
}

export type TurnEvent =
  | { type: "player-hit"; damage: number; multiplier: number; effectiveness: "strong" | "neutral" | "weak"; spellKey: string }
  | { type: "spell-fizzled"; spellKey: string }
  | { type: "hint-offered" }
  | { type: "guard-raised" }
  | { type: "enemy-hit"; damage: number; blocked: boolean }
  | { type: "creature-fainted"; combatantId: string }
  | { type: "swapped-in"; combatantId: string }
  | { type: "catch-attempt"; chance: number; success: boolean }
  | { type: "enemy-defeated" }
  | { type: "player-defeated" };

export interface TurnResult {
  state: BattleState;
  events: TurnEvent[];
  /** Weight for the Elo update — a hinted answer moves ability half as much. */
  creditWeight: number;
}

// ---- setup -------------------------------------------------------------------------------

export function newBattle(team: Combatant[], enemy: Combatant): BattleState {
  return {
    team,
    activeIndex: 0,
    enemy,
    focus: FOCUS_START,
    streak: 0,
    phase: "choosing",
    turns: 0,
    guarding: false,
    pendingSpellKey: null,
    caught: false,
    outcome: null,
  };
}

export function active(state: BattleState): Combatant {
  return state.team[state.activeIndex];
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
  return state.enemy.hp > 0 && state.enemy.hp / state.enemy.maxHp <= CATCH_HP_THRESHOLD;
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
  const next: BattleState = { ...state, team: [...state.team], enemy: { ...state.enemy } };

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

  // --- second miss: the spell fizzles and the enemy connects ------------------------------
  if (!input.correct) {
    next.focus = Math.min(FOCUS_MAX, state.focus); // no gain, but the cost was already paid
    next.streak = 0;
    events.push({ type: "spell-fizzled", spellKey: spell.key });
    applyEnemyAttack(next, events);
    finish(next, events);
    return { state: next, events, creditWeight: 1 };
  }

  // --- correct: the chosen action happens ---------------------------------------------------
  next.focus = Math.max(0, next.focus - spell.focusCost);
  next.streak = afterHint ? 0 : state.streak + 1;

  if (spell.kind === "guard") {
    next.guarding = true;
    events.push({ type: "guard-raised" });
    finish(next, events);
    return { state: next, events, creditWeight: afterHint ? AFTER_HINT_WEIGHT : 1 };
  }

  if (spell.kind === "snare") {
    const chance = catchChance(next.enemy, state.streak);
    const success = rng() < chance;
    events.push({ type: "catch-attempt", chance, success });

    if (success) {
      next.caught = true;
      next.outcome = "caught";
      next.phase = "over";
    } else {
      applyEnemyAttack(next, events);
      finish(next, events);
    }
    return { state: next, events, creditWeight: afterHint ? AFTER_HINT_WEIGHT : 1 };
  }

  const attacker = active(next);
  const element = spell.element ?? attacker.element;
  const elementMult = spell.element ? effectiveness(spell.element, next.enemy.element) : 1;

  const multiplier =
    spell.power *
    elementMult *
    streakMultiplier(state.streak) *
    speedMultiplier(input.msElapsed, input.isPassageItem) *
    (afterHint ? AFTER_HINT_DAMAGE : 1);

  const damage = Math.max(1, Math.round(attacker.attack * multiplier));
  next.enemy.hp = Math.max(0, next.enemy.hp - damage);

  events.push({
    type: "player-hit",
    damage,
    multiplier,
    effectiveness: elementMult > 1 ? "strong" : elementMult < 1 ? "weak" : "neutral",
    spellKey: spell.key,
  });

  if (next.enemy.hp > 0) applyEnemyAttack(next, events);
  finish(next, events);

  return { state: next, events, creditWeight: afterHint ? AFTER_HINT_WEIGHT : 1 };
}

function applyEnemyAttack(state: BattleState, events: TurnEvent[]) {
  if (state.enemy.hp === 0) return;

  const blocked = state.guarding;
  const raw = state.enemy.attack;
  const damage = Math.max(1, Math.round(blocked ? raw / 2 : raw));
  state.guarding = false;

  const target = { ...state.team[state.activeIndex] };
  target.hp = Math.max(0, target.hp - damage);
  state.team[state.activeIndex] = target;

  events.push({ type: "enemy-hit", damage, blocked });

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
  if (state.enemy.hp === 0) {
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
