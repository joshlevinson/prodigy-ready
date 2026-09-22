import { describe, it, expect } from "vitest";

/**
 * NOTE ON WHAT THESE NUMBERS MEAN NOW.
 *
 * A single fight used to be the unit of difficulty, and this file asserted the struggling
 * reader won ~75% of them. Once runs were measured end to end that turned out to be
 * unsurvivable: six fights at 75% each, with damage carrying between them, finishes about
 * 5% of runs. Enemy damage came down hard (ENEMY_ATTACK_SCALE 0.42 -> 0.24) and the
 * challenge moved to attrition across a route.
 *
 * So a fight being near-unloseable on its own is now correct, and the real targets live in
 * simulate-run.test.ts. What these still guard is fight LENGTH and the Focus economy.
 */
import { runBatch } from "./simulate-battle";
import { SPECIES } from "../src/content/creatures";

/**
 * Balance regression guards.
 *
 * These encode product promises, not implementation details. The first build was assembled
 * from plausible-looking constants and was measured only after he called it boring; these
 * assertions mean a tuning change that breaks the feel fails the build instead.
 */

const commonFoes = SPECIES.filter((s) => s.kind === "wild" && s.rarity === 1).map((s) => s.key);
const rareFoes = SPECIES.filter((s) => s.kind === "wild" && s.rarity === 3).map((s) => s.key);

describe("battle balance", () => {
  it("runs a typical early fight in 6-12 questions", () => {
    // Short enough to finish in a sitting, long enough that the Focus decision matters.
    const r = runBatch({
      teamKeys: ["cinderpup"], enemyKeys: commonFoes, level: 1,
      accuracy: 0.77, policy: "naive", seed: 3,
    });
    expect(r.medianQuestions).toBeGreaterThanOrEqual(6);
    expect(r.medianQuestions).toBeLessThanOrEqual(12);
  });

  it("lets a STRUGGLING reader still win most fights", () => {
    // The load-bearing assertion in this file. He is four years behind and has already
    // concluded he is bad at reading. A game that makes him lose half the time confirms it.
    const r = runBatch({
      teamKeys: ["cinderpup"], enemyKeys: commonFoes, level: 1,
      accuracy: 0.6, policy: "naive", seed: 5,
    });
    expect(r.winRate).toBeGreaterThan(0.65);
  });

  it("still rewards reading well", () => {
    // ...but not so forgiving that accuracy stops mattering.
    const weak = runBatch({
      teamKeys: ["cinderpup"], enemyKeys: commonFoes, level: 1,
      accuracy: 0.55, policy: "naive", seed: 7,
    });
    const strong = runBatch({
      teamKeys: ["cinderpup"], enemyKeys: commonFoes, level: 1,
      accuracy: 0.92, policy: "naive", seed: 7,
    });
    expect(strong.winRate).toBeGreaterThan(weak.winRate);
    expect(strong.medianQuestions).toBeLessThan(weak.medianQuestions);
  });

  it("keeps rare mid-game encounters long but winnable", () => {
    const r = runBatch({
      teamKeys: ["cinderpup", "frostkit", "mireling"], enemyKeys: rareFoes, level: 10,
      accuracy: 0.77, policy: "naive", seed: 11,
    });
    expect(r.medianQuestions).toBeGreaterThanOrEqual(8);
    expect(r.winRate).toBeGreaterThan(0.7);
  });

  it("pays off banking Focus for a strong heavy hit against a single target", () => {
    // If saving up isn't better than spending every turn, the Focus economy is decoration.
    // Pinned to a solo enemy on purpose: against a pack, spreading steady damage is
    // legitimately competitive with one big hit, which is a strategic tradeoff rather
    // than a broken economy.
    const opts = {
      teamKeys: ["cinderpup", "frostkit", "mireling"], enemyKeys: rareFoes, level: 10,
      accuracy: 0.77, seed: 13, packSize: 1 as const,
    };
    const naive = runBatch({ ...opts, policy: "naive" });
    const banker = runBatch({ ...opts, policy: "banker" });
    expect(banker.medianQuestions).toBeLessThanOrEqual(naive.medianQuestions);
  });

  it("never strands the player with nothing worth casting", () => {
    for (const policy of ["naive", "banker"] as const) {
      const r = runBatch({
        teamKeys: ["cinderpup", "frostkit"], enemyKeys: commonFoes, level: 5,
        accuracy: 0.77, policy, seed: 17,
      });
      expect(r.strandedRate, `${policy} stranded`).toBeLessThan(0.05);
    }
  });
});
