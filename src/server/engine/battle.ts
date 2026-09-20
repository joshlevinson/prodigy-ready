/**
 * Turn resolution.
 *
 * Design rule from the plan: a wrong answer is content, not punishment. The first miss
 * costs nothing but the streak — he gets a reteach line, one distractor removed, and
 * another go. Only a second miss lets the enemy swing. Losing is survivable by design.
 */

export const STREAK_CAP_MULTIPLIER = 3;
const STREAK_STEP = 0.2;

const FAST_MS = 6000;
const SLOW_MS = 15000;
const MAX_SPEED_BONUS = 0.25;

/** Credit weight for an answer that landed only after the hint. */
export const AFTER_HINT_WEIGHT = 0.5;

export type TurnPhase = "first-try" | "after-hint";

export interface BattleState {
  playerHp: number;
  playerMaxHp: number;
  enemyHp: number;
  enemyMaxHp: number;
  streak: number;
  phase: TurnPhase;
  /** Questions answered in this battle, for pacing and rewards. */
  turns: number;
}

export interface EnemyDef {
  key: string;
  name: string;
  maxHp: number;
  attack: number;
  goldReward: number;
  xpReward: number;
}

export interface TurnInput {
  correct: boolean;
  msElapsed: number;
  /**
   * Passage-linked items get no speed bonus. Rewarding a fast answer on a reading
   * comprehension question rewards skimming, which is the opposite of the goal.
   */
  isPassageItem: boolean;
  enemy: EnemyDef;
  playerAttack: number;
}

export type TurnEvent =
  | { type: "player-hit"; damage: number; multiplier: number }
  | { type: "hint-offered" }
  | { type: "enemy-hit"; damage: number }
  | { type: "enemy-defeated"; gold: number; xp: number }
  | { type: "player-defeated" };

export interface TurnResult {
  state: BattleState;
  events: TurnEvent[];
  /** Weight to pass to the Elo update for this answer. */
  creditWeight: number;
}

export function streakMultiplier(streak: number): number {
  return Math.min(1 + STREAK_STEP * streak, STREAK_CAP_MULTIPLIER);
}

export function speedMultiplier(msElapsed: number, isPassageItem: boolean): number {
  if (isPassageItem) return 1;
  if (msElapsed <= FAST_MS) return 1 + MAX_SPEED_BONUS;
  if (msElapsed >= SLOW_MS) return 1;

  const t = (msElapsed - FAST_MS) / (SLOW_MS - FAST_MS);
  return 1 + MAX_SPEED_BONUS * (1 - t);
}

export function newBattle(enemy: EnemyDef, playerHp: number, playerMaxHp: number): BattleState {
  return {
    playerHp,
    playerMaxHp,
    enemyHp: enemy.maxHp,
    enemyMaxHp: enemy.maxHp,
    streak: 0,
    phase: "first-try",
    turns: 0,
  };
}

export function resolveTurn(state: BattleState, input: TurnInput): TurnResult {
  const events: TurnEvent[] = [];
  const next: BattleState = { ...state, turns: state.turns + 1 };

  if (input.correct) {
    const afterHint = state.phase === "after-hint";
    const multiplier =
      streakMultiplier(state.streak) *
      speedMultiplier(input.msElapsed, input.isPassageItem) *
      (afterHint ? 0.5 : 1);

    const damage = Math.max(1, Math.round(input.playerAttack * multiplier));
    next.enemyHp = Math.max(0, state.enemyHp - damage);
    // A hinted answer keeps you moving but doesn't build a streak.
    next.streak = afterHint ? 0 : state.streak + 1;
    next.phase = "first-try";
    events.push({ type: "player-hit", damage, multiplier });

    if (next.enemyHp === 0) {
      events.push({
        type: "enemy-defeated",
        gold: input.enemy.goldReward,
        xp: input.enemy.xpReward,
      });
    }

    return { state: next, events, creditWeight: afterHint ? AFTER_HINT_WEIGHT : 1 };
  }

  // First miss: reteach and retry, no damage taken. This is the whole point.
  if (state.phase === "first-try") {
    next.phase = "after-hint";
    next.streak = 0;
    events.push({ type: "hint-offered" });
    return { state: next, events, creditWeight: 1 };
  }

  // Second miss: the enemy connects, and the full rationale is shown before moving on.
  const damage = input.enemy.attack;
  next.playerHp = Math.max(0, state.playerHp - damage);
  next.streak = 0;
  next.phase = "first-try";
  events.push({ type: "enemy-hit", damage });

  if (next.playerHp === 0) {
    events.push({ type: "player-defeated" });
  }

  return { state: next, events, creditWeight: 1 };
}

export function isOver(state: BattleState): boolean {
  return state.playerHp === 0 || state.enemyHp === 0;
}
