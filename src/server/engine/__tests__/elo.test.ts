import { describe, it, expect } from "vitest";
import { pCorrect, studentK, update, K_ITEM } from "../elo";
import { bandToLogit, logitToBand, SEED_THETA } from "../bands";

describe("pCorrect", () => {
  it("is 0.5 when ability matches difficulty", () => {
    expect(pCorrect(0, 0)).toBeCloseTo(0.5);
    expect(pCorrect(1.5, 1.5)).toBeCloseTo(0.5);
  });

  it("rises with ability and falls with difficulty", () => {
    expect(pCorrect(1, 0)).toBeGreaterThan(0.5);
    expect(pCorrect(-1, 0)).toBeLessThan(0.5);
  });

  it("puts the productive-struggle band about 1.2 logits above difficulty", () => {
    // This is the gap selection is aiming for; if it drifts, selection is mistuned.
    expect(pCorrect(1.24, 0)).toBeGreaterThan(0.7);
    expect(pCorrect(1.24, 0)).toBeLessThan(0.85);
  });
});

describe("studentK", () => {
  it("starts fast and decays toward the floor", () => {
    expect(studentK(0)).toBeCloseTo(0.4, 2);
    expect(studentK(50)).toBeLessThan(0.15);
    expect(studentK(500)).toBeGreaterThanOrEqual(0.1);
  });

  it("is monotonically decreasing", () => {
    for (let n = 0; n < 100; n++) {
      expect(studentK(n)).toBeGreaterThanOrEqual(studentK(n + 1));
    }
  });
});

describe("update", () => {
  it("raises ability on a correct answer and lowers it on a miss", () => {
    const base = { theta: 0, difficulty: 0, attemptCount: 0 };
    expect(update({ ...base, correct: true }).theta).toBeGreaterThan(0);
    expect(update({ ...base, correct: false }).theta).toBeLessThan(0);
  });

  it("moves item difficulty opposite to the student", () => {
    const r = update({ theta: 0, difficulty: 0, correct: true, attemptCount: 0 });
    expect(r.difficulty).toBeLessThan(0);
    expect(r.difficulty).toBeCloseTo(-K_ITEM * 0.5, 5);
  });

  it("barely moves ability when the outcome was expected", () => {
    // Getting an easy item right tells us almost nothing.
    const surprising = update({ theta: -2, difficulty: 2, correct: true, attemptCount: 0 });
    const expected = update({ theta: 2, difficulty: -2, correct: true, attemptCount: 0 });
    expect(surprising.theta - -2).toBeGreaterThan(expected.theta - 2);
  });

  it("gives a hinted answer half the credit", () => {
    const full = update({ theta: 0, difficulty: 0, correct: true, attemptCount: 0 });
    const hinted = update({ theta: 0, difficulty: 0, correct: true, attemptCount: 0, weight: 0.5 });
    expect(hinted.theta).toBeCloseTo(full.theta / 2, 6);
  });
});

describe("bands", () => {
  it("maps the documented band anchors", () => {
    expect(bandToLogit(3)).toBeCloseTo(-1.5);
    expect(bandToLogit(4)).toBeCloseTo(-0.75);
    expect(bandToLogit(5)).toBeCloseTo(0);
    expect(bandToLogit(8)).toBeCloseTo(2.25);
  });

  it("round-trips", () => {
    for (const b of [3, 4, 5, 6, 7, 8]) {
      expect(logitToBand(bandToLogit(b))).toBeCloseTo(b, 6);
    }
  });

  it("clamps absurd estimates to a displayable range", () => {
    expect(logitToBand(-99)).toBeGreaterThanOrEqual(1);
    expect(logitToBand(99)).toBeLessThanOrEqual(12);
  });

  it("seeds a new profile around grade 4", () => {
    expect(logitToBand(SEED_THETA)).toBeCloseTo(4, 6);
  });
});
