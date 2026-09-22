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
 * THEN RUNS WERE MEASURED END TO END AND 0.42 TURNED OUT TO BE UNSURVIVABLE. A route is
 * about six fights with damage carrying between them, so a 73% fight compounds to a 5%
 * run — and the health arithmetic never closed regardless of skill: a fight cost 0.46 of
 * the team's health while a whole route handed back 0.28. Attack came down to 0.24, which
 * makes a single fight mostly winnable (>=96%) and moves the difficulty to attrition across
 * the route, where the plan always said it should live.
 *
 * So the number to read these against is no longer a fight's win rate. It is
 * `npm run sim:run`: 58% of runs completed at 60% accuracy, 76% at 77%.
 *
 * Verified by scripts/simulate-battle.ts AND scripts/simulate-run.ts — change these and
 * re-run both.
 */
export const ENEMY_HP_SCALE = 2.65;
export const ENEMY_ATTACK_SCALE = 0.24;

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
 *
 * RETUNED when the field became matched — a trio is now three-against-three, not
 * three-against-one, and the handicap these carried had to come off. The surprise was the
 * direction: matched 3v3 got HARDER, not easier, because the lead still throws one attack
 * a turn while the pack carried 1.8x total health. Fights stretched to 19 questions and
 * the struggling reader's win rate fell to 70%. Health came down and threat went up, which
 * shortens the fight without softening it:
 *
 *   matched     questions   60% reader   77% reader
 *   1v1              11         91%          --
 *   2v2              12         84%          --
 *   3v3              13         75%         89%
 *
 * Monotonic by pack size, and the reader we tune against still takes a trio three times in
 * four. Do not change these without a `npm run sim:battle` run that says why.
 *
 * Re-measured again when moves became per-creature and level-gated: the heavy attack
 * leaving a level-1 book cost the struggling reader four points (76% -> 72%), which
 * ENEMY_HP_SCALE coming down to 2.65 pays back. Gating a nuke behind level 8 is right;
 * making him fight the same enemies without it is not.
 */
export const PACK_HP_SCALE: Record<1 | 2 | 3, number> = { 1: 1, 2: 0.58, 3: 0.44 };
export const PACK_ATTACK_SCALE: Record<1 | 2 | 3, number> = { 1: 1, 2: 0.66, 3: 0.52 };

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
  /**
   * Indices into `team` that are on the field, matched to the size of the pack faced.
   * Facing one creature you send one; facing three, or a boss, you send everyone you
   * have. Fainted members stay in the field so the scene keeps its layout, exactly as
   * defeated enemies stay in `enemies`.
   */
  field: number[];
  /**
   * Which fielded creature is acting this turn — an index into `team`, always one of
   * `field`. It ROTATES: a turn belongs to one creature, and the next turn belongs to the
   * next one, so every creature on the field gets its own action rather than two of them
   * standing behind the one in front.
   */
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
  | { type: "party-healed"; amounts: Array<{ combatantId: string; amount: number }> }
  | {
      type: "item-used";
      itemKey: string;
      amounts: Array<{ combatantId: string; amount: number }>;
    }
  | { type: "enemy-hit"; damage: number; blocked: boolean; sourceId: string; targetId: string }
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

/**
 * How many creatures go out against a given pack.
 *
 * Matched, so a lone creature is never surrounded: one enemy, one of yours; three enemies,
 * three of yours. A boss is the exception and always faces the whole team, because that is
 * the fight the run has been building toward.
 */
export function deploymentFor(packSize: number, teamSize: number, boss = false): number {
  if (teamSize <= 0) return 0;
  return boss ? teamSize : Math.max(1, Math.min(packSize, teamSize));
}

export function newBattle(
  team: Combatant[],
  enemies: Combatant | Combatant[],
  options: { boss?: boolean } = {},
): BattleState {
  const pack = Array.isArray(enemies) ? enemies : [enemies];

  // Fail at construction rather than produce a battle that cannot be rendered. `active()`
  // reads team[activeIndex] and has the same shape that made `target()` crash the screen
  // when a pack emptied; the difference is that the team is never filtered, so guarding
  // the entry point is enough to keep it honest.
  if (team.length === 0) throw new Error("a battle needs at least one creature on the team");
  if (pack.length === 0) throw new Error("a battle needs at least one enemy");

  const deployed = deploymentFor(pack.length, team.length, options.boss);

  return {
    team,
    field: Array.from({ length: deployed }, (_, i) => i),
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

/** The creatures on the field, in the order they stand. */
export function fieldOf(state: BattleState): Combatant[] {
  return state.field.map((i) => state.team[i]).filter((c): c is Combatant => c !== undefined);
}

export function livingField(state: BattleState): Combatant[] {
  return fieldOf(state).filter((c) => c.hp > 0);
}

/** Team members not on the field, who may be sent in to replace someone. */
export function benchOf(state: BattleState): Combatant[] {
  return state.team.filter((_, i) => !state.field.includes(i));
}

/**
 * Hand the turn to the next creature on the field.
 *
 * This is what makes a team a team: an action belongs to one creature, and the next action
 * belongs to the next one. Fainted creatures are skipped, and with one creature out it is
 * simply always that creature's turn.
 */
export function advanceLead(state: BattleState): BattleState {
  const living = state.field.filter((i) => (state.team[i]?.hp ?? 0) > 0);
  if (living.length === 0) return state;

  const at = living.indexOf(state.activeIndex);
  const next = living[(at + 1) % living.length];
  return next === state.activeIndex ? state : { ...state, activeIndex: next };
}

/**
 * Whether the player may hand this creature the turn.
 *
 * A fainted creature cannot act or be sent in, and re-picking whoever is already acting is
 * not a move. Everything else is allowed: bringing a team means being able to use it.
 */
export function canSwitchTo(state: BattleState, index: number): boolean {
  const next = state.team[index];
  return next !== undefined && next.hp > 0 && index !== state.activeIndex;
}

/**
 * Give the turn to another creature.
 *
 * Two things in one, because from the player's side they are the same gesture — "this one
 * goes now". A creature already on the field simply takes the turn; one on the bench comes
 * on in place of whoever was about to act.
 *
 * Free, and only offered before the question: like aiming, it is a decision rather than a
 * commitment. Charging a turn for it would land the cost of bringing the wrong creature on
 * the reader, and the point of a team is that he chooses who acts and who takes the hit.
 */
export function switchTo(state: BattleState, index: number): BattleState {
  if (!canSwitchTo(state, index)) return state;
  if (state.field.includes(index)) return { ...state, activeIndex: index };

  return {
    ...state,
    field: state.field.map((i) => (i === state.activeIndex ? index : i)),
    activeIndex: index,
  };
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

  if (spell.kind === "heal") {
    // Everyone still standing. Mending deliberately does NOT revive: bringing the fallen
    // back is a bigger promise than one turn should buy, and it would make losing a
    // creature cost nothing at all.
    const share = spell.heal ?? 0;
    const amounts: Array<{ combatantId: string; amount: number }> = [];

    next.team = next.team.map((c) => {
      if (c.hp <= 0 || c.hp >= c.maxHp) return c;
      const amount = Math.min(c.maxHp - c.hp, Math.max(1, Math.round(c.maxHp * share)));
      amounts.push({ combatantId: c.id, amount });
      return { ...c, hp: c.hp + amount };
    });

    events.push({ type: "party-healed", amounts });
    packAttacks(next, events);
    finish(next, events);

    const rotatedHeal = next.outcome === null ? advanceLead(next) : next;
    return {
      state: rotatedHeal,
      events,
      creditWeight: afterHint ? AFTER_HINT_WEIGHT : 1,
    };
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

  // The action belonged to one creature; the next one belongs to the creature beside it.
  const rotated = next.outcome === null ? advanceLead(next) : next;

  return { state: rotated, events, creditWeight: afterHint ? AFTER_HINT_WEIGHT : 1 };
}

/**
 * Every living pack member takes its turn.
 *
 * Each one picks a different defender, so three enemies hit three of your creatures rather
 * than all piling onto whoever happens to be in front. That is the whole reason the field
 * is matched to the pack: the damage is the same, but it lands across three health bars,
 * and no single creature gets deleted while the other two watch.
 *
 * Guard halves only the FIRST hit of the round, not each one — otherwise a single point
 * of Focus would blunt a whole trio and the pack would stop mattering.
 */
function packAttacks(state: BattleState, events: TurnEvent[]) {
  let spread = 0;
  for (const enemy of state.enemies) {
    if (enemy.hp === 0) continue;
    const defenders = state.field.filter((i) => (state.team[i]?.hp ?? 0) > 0);
    if (defenders.length === 0) return;
    applyEnemyAttack(state, events, enemy, defenders[spread % defenders.length]);
    spread++;
  }
}

function applyEnemyAttack(
  state: BattleState,
  events: TurnEvent[],
  enemy: Combatant,
  defenderIndex: number,
) {
  if (enemy.hp === 0) return;

  const blocked = state.guarding;
  // enemy.attack is fractional on purpose (see toEnemy); this is the single rounding.
  const raw = blocked ? enemy.attack / 2 : enemy.attack;
  const damage = Math.max(1, Math.round(raw));
  state.guarding = false;

  const target = { ...state.team[defenderIndex] };
  target.hp = Math.max(0, target.hp - damage);
  state.team[defenderIndex] = target;

  events.push({ type: "enemy-hit", damage, blocked, sourceId: enemy.id, targetId: target.id });

  if (target.hp === 0) {
    events.push({ type: "creature-fainted", combatantId: target.id });

    // Someone on the bench takes the empty place on the field.
    const reserve = state.team.findIndex((c, i) => c.hp > 0 && !state.field.includes(i));
    if (reserve >= 0) {
      state.field = state.field.map((i) => (i === defenderIndex ? reserve : i));
      events.push({ type: "swapped-in", combatantId: state.team[reserve].id });
    }

    // If the creature whose turn it was has fallen, the turn passes to someone standing.
    if (state.activeIndex === defenderIndex) {
      const standing = state.field.filter((i) => (state.team[i]?.hp ?? 0) > 0);
      if (standing.length > 0) state.activeIndex = standing[0];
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

// ---- satchel -------------------------------------------------------------------------------

/**
 * Spend an item.
 *
 * A turn, not a free action: the pack still swings afterwards. It asks no question, which
 * is deliberate — when a run has gone badly and the reading has gone badly with it, this is
 * the one way forward that does not require getting another answer right. Scarcity is what
 * keeps that from being a way to stop reading altogether.
 *
 * Like mending, it does not revive; a fallen creature stays down.
 */
export function useItem(
  state: BattleState,
  item: { key: string; heal: number; target: "one" | "party" },
  targetCreatureId?: string,
): TurnResult {
  const next: BattleState = {
    ...state,
    team: [...state.team],
    enemies: state.enemies.map((e) => ({ ...e })),
  };
  const events: TurnEvent[] = [];

  // A single-target item goes to whoever is named, else to the creature that needs it most
  // — never to someone already at full health, which would waste the turn silently.
  const eligible = next.team.filter((c) => c.hp > 0 && c.hp < c.maxHp);
  const chosen =
    item.target === "party"
      ? eligible
      : eligible
          .filter((c) => (targetCreatureId ? c.id === targetCreatureId : true))
          .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)
          .slice(0, 1);

  const amounts: Array<{ combatantId: string; amount: number }> = [];
  const healing = new Map(chosen.map((c) => [c.id, true]));

  next.team = next.team.map((c) => {
    if (!healing.has(c.id)) return c;
    const amount = Math.min(c.maxHp - c.hp, Math.max(1, Math.round(c.maxHp * item.heal)));
    amounts.push({ combatantId: c.id, amount });
    return { ...c, hp: c.hp + amount };
  });

  events.push({ type: "item-used", itemKey: item.key, amounts });

  packAttacks(next, events);
  finish(next, events);

  const rotated = next.outcome === null ? advanceLead(next) : next;
  return { state: rotated, events, creditWeight: 0 };
}
