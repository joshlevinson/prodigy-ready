import { describe, it, expect } from "vitest";
import { simulate } from "./simulate";
import { bandToLogit } from "../src/server/engine/bands";

/**
 * Regression guards on the adaptive loop as a whole.
 *
 * These numbers were not picked to match the implementation — they encode the product
 * promise: he sits in the productive-struggle band, and our estimate of where he is
 * actually tracks where he is. Both of these started out failing badly and caught two
 * genuine bugs (a bank floor that was too high, and skill starvation in selection).
 */

const SKILL_IDS = ["vocab", "comp", "gram"];

/** Half a grade band. Anything inside this is close enough to pick the right items. */
const TOLERANCE = 0.375;
const SEEDS = [3, 7, 11, 19, 23, 31, 47, 101];

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

/**
 * Selection and responses are stochastic, so a single seed makes a flaky test. Assert on
 * the distribution instead: the average run must be well inside tolerance, and no run may
 * be wildly outside it.
 */
function expectConverged(errors: number[], label: string) {
  expect(mean(errors), `${label}: mean error`).toBeLessThan(TOLERANCE);
  expect(Math.max(...errors), `${label}: worst-case error`).toBeLessThan(TOLERANCE * 2);
}

describe("adaptive loop convergence", () => {
  it("finds a below-grade-level student's ability within half a band", () => {
    const errors = SEEDS.map((seed) => {
      const r = simulate({
        skills: [{ skillId: "vocab", trueTheta: bandToLogit(4) }],
        turns: 300,
        seed,
      });
      return Math.abs(r.estimated.get("vocab")! - bandToLogit(4));
    });
    expectConverged(errors, "below grade level");
  });

  it("converges on every skill of an uneven profile, not just the weakest", () => {
    // The starvation bug lived here: need-weighting chased the weakest skill and left the
    // others parked at their cold-start seed.
    const trues = { vocab: bandToLogit(6), comp: bandToLogit(3), gram: bandToLogit(5) };

    for (const skillId of SKILL_IDS) {
      const truth = trues[skillId as keyof typeof trues];
      const errors = SEEDS.map((seed) => {
        const r = simulate({
          skills: SKILL_IDS.map((id) => ({ skillId: id, trueTheta: trues[id as keyof typeof trues] })),
          turns: 600,
          seed,
        });
        return Math.abs(r.estimated.get(skillId)! - truth);
      });
      expectConverged(errors, skillId);
    }
  });

  it("keeps him in the productive-struggle band almost all the time", () => {
    const rates = SEEDS.map(
      (seed) =>
        simulate({ skills: [{ skillId: "vocab", trueTheta: bandToLogit(4) }], turns: 300, seed })
          .inBandRate,
    );
    expect(Math.min(...rates)).toBeGreaterThan(0.9);
  });

  it("holds accuracy near the target, never punishing", () => {
    const accuracies = SEEDS.map(
      (seed) =>
        simulate({ skills: [{ skillId: "vocab", trueTheta: bandToLogit(4) }], turns: 300, seed })
          .accuracy,
    );
    // Below ~0.65 the game feels like failing; above ~0.9 it's teaching nothing.
    expect(Math.min(...accuracies)).toBeGreaterThan(0.68);
    expect(Math.max(...accuracies)).toBeLessThan(0.9);
  });

  it("tracks a student who is actually improving", () => {
    const r = simulate({
      skills: [{ skillId: "vocab", trueTheta: bandToLogit(4) }],
      turns: 400,
      growthPerTurn: 0.004,
      seed: 13,
    });
    const est = r.estimated.get("vocab")!;
    const start = bandToLogit(4);

    // It must move in the right direction and by a real amount, but it's allowed to lag —
    // trailing slightly keeps difficulty conservative, which is the safe way to be wrong.
    expect(est).toBeGreaterThan(start + 0.8);
    expect(est).toBeLessThan(r.actual.get("vocab")! + 0.2);
  });

  it("is deterministic for a given seed", () => {
    const opts = { skills: [{ skillId: "vocab", trueTheta: 0 }], turns: 100, seed: 42 };
    expect(simulate(opts).estimated.get("vocab")).toBe(simulate(opts).estimated.get("vocab"));
  });
});
