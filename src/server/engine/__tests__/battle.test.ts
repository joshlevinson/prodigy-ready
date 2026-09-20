import { describe, it, expect } from "vitest";
import {
  newBattle, resolveTurn, streakMultiplier, speedMultiplier, isOver,
  STREAK_CAP_MULTIPLIER, AFTER_HINT_WEIGHT, type EnemyDef, type TurnInput,
} from "../battle";

const enemy: EnemyDef = {
  key: "ash-wretch", name: "Ash Wretch", maxHp: 30, attack: 7, goldReward: 12, xpReward: 20,
};

const turn = (over: Partial<TurnInput> = {}): TurnInput => ({
  correct: true, msElapsed: 10_000, isPassageItem: false, enemy, playerAttack: 6, ...over,
});

describe("streakMultiplier", () => {
  it("starts at 1 and caps", () => {
    expect(streakMultiplier(0)).toBe(1);
    expect(streakMultiplier(100)).toBe(STREAK_CAP_MULTIPLIER);
  });
});

describe("speedMultiplier", () => {
  it("rewards fast answers on short items", () => {
    expect(speedMultiplier(1000, false)).toBeGreaterThan(1);
  });

  it("gives no speed bonus on passage items", () => {
    // Rewarding speed on a reading question rewards skimming — exactly the habit
    // we're trying to break.
    expect(speedMultiplier(500, true)).toBe(1);
    expect(speedMultiplier(60_000, true)).toBe(1);
  });

  it("decays smoothly to neutral", () => {
    expect(speedMultiplier(20_000, false)).toBe(1);
    expect(speedMultiplier(10_000, false)).toBeGreaterThan(1);
    expect(speedMultiplier(10_000, false)).toBeLessThan(speedMultiplier(6000, false));
  });
});

describe("resolveTurn", () => {
  it("damages the enemy and builds a streak on a correct answer", () => {
    const s = newBattle(enemy, 40, 40);
    const r = resolveTurn(s, turn());
    expect(r.state.enemyHp).toBeLessThan(30);
    expect(r.state.streak).toBe(1);
    expect(r.events[0].type).toBe("player-hit");
    expect(r.creditWeight).toBe(1);
  });

  it("offers a hint on the first miss and deals NO damage to the player", () => {
    const s = newBattle(enemy, 40, 40);
    const r = resolveTurn(s, turn({ correct: false }));
    expect(r.state.playerHp).toBe(40);
    expect(r.state.phase).toBe("after-hint");
    expect(r.events).toEqual([{ type: "hint-offered" }]);
  });

  it("only lets the enemy swing after a second consecutive miss", () => {
    const s = newBattle(enemy, 40, 40);
    const first = resolveTurn(s, turn({ correct: false }));
    const second = resolveTurn(first.state, turn({ correct: false }));
    expect(second.state.playerHp).toBe(33);
    expect(second.state.phase).toBe("first-try");
    expect(second.events[0]).toEqual({ type: "enemy-hit", damage: 7 });
  });

  it("halves damage and credit for an answer that needed the hint", () => {
    const s = newBattle(enemy, 40, 40);
    const hinted = resolveTurn(s, turn({ correct: false }));
    const recovered = resolveTurn(hinted.state, turn({ correct: true }));

    expect(recovered.creditWeight).toBe(AFTER_HINT_WEIGHT);
    expect(recovered.state.streak).toBe(0);

    const clean = resolveTurn(newBattle(enemy, 40, 40), turn());
    const cleanDamage = 30 - clean.state.enemyHp;
    const hintedDamage = 30 - recovered.state.enemyHp;
    expect(hintedDamage).toBeLessThan(cleanDamage);
  });

  it("emits a defeat event with rewards when the enemy drops", () => {
    let s = newBattle({ ...enemy, maxHp: 5 }, 40, 40);
    const r = resolveTurn(s, turn());
    expect(r.state.enemyHp).toBe(0);
    expect(r.events).toContainEqual({ type: "enemy-defeated", gold: 12, xp: 20 });
    expect(isOver(r.state)).toBe(true);
  });

  it("never drops hp below zero", () => {
    let s = newBattle(enemy, 3, 40);
    s = resolveTurn(s, turn({ correct: false })).state;
    const r = resolveTurn(s, turn({ correct: false }));
    expect(r.state.playerHp).toBe(0);
    expect(r.events).toContainEqual({ type: "player-defeated" });
  });

  it("always deals at least 1 damage, however weak the hit", () => {
    const r = resolveTurn(newBattle(enemy, 40, 40), turn({ playerAttack: 0 }));
    expect(30 - r.state.enemyHp).toBeGreaterThanOrEqual(1);
  });
});
