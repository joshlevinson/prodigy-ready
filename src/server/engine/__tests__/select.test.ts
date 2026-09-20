import { describe, it, expect } from "vitest";
import {
  selectNext, scoreCandidate, difficultyFit,
  TARGET_P, TARGET_P_MIN, TARGET_P_MAX, type Candidate, type SelectContext,
} from "../select";
import { bandToLogit } from "../bands";

const NOW = new Date("2026-01-01T00:00:00Z");

const item = (id: string, skillId: string, difficulty: number, over: Partial<Candidate> = {}): Candidate => ({
  itemId: id, skillId, difficulty, timesSeen: 0, nextDueAt: null, ...over,
});

/** Deterministic rng so selection tests aren't flaky. */
const fixedRng = (v: number) => () => v;

const ctx = (thetas: Record<string, number>, over: Partial<SelectContext> = {}): SelectContext => ({
  thetaBySkill: new Map(Object.entries(thetas)),
  now: NOW,
  rng: fixedRng(0.99), // never takes the review slot, always picks the last of top-k
  ...over,
});

describe("difficultyFit", () => {
  it("peaks at the target probability", () => {
    expect(difficultyFit(TARGET_P)).toBeCloseTo(1);
    expect(difficultyFit(0.5)).toBeLessThan(difficultyFit(0.75));
    expect(difficultyFit(0.99)).toBeLessThan(difficultyFit(0.85));
  });

  it("scores the band edges well below the center", () => {
    expect(difficultyFit(TARGET_P_MIN)).toBeLessThan(0.6);
    expect(difficultyFit(TARGET_P_MAX)).toBeLessThan(0.6);
  });
});

describe("selectNext", () => {
  it("returns null when there is nothing to pick", () => {
    expect(selectNext([], ctx({ s1: 0 }))).toBeNull();
  });

  it("picks the item closest to the productive-struggle band", () => {
    const theta = 0;
    const candidates = [
      item("way-too-easy", "s1", -4),
      item("just-right", "s1", theta - 1.24),
      item("way-too-hard", "s1", 4),
    ];
    const picked = selectNext(candidates, ctx({ s1: theta }, { rng: fixedRng(0) }));
    expect(picked?.candidate.itemId).toBe("just-right");
    expect(picked!.expected).toBeGreaterThan(TARGET_P_MIN);
    expect(picked!.expected).toBeLessThan(TARGET_P_MAX);
  });

  it("never returns an excluded item", () => {
    const candidates = [item("a", "s1", -1.24), item("b", "s1", -1.24)];
    for (let i = 0; i < 20; i++) {
      const picked = selectNext(candidates, ctx({ s1: 0 }, {
        excludeItemIds: new Set(["a"]), rng: () => Math.random(),
      }));
      expect(picked?.candidate.itemId).toBe("b");
    }
  });

  it("favors the weaker skill when difficulty fit is equal", () => {
    // Same expected probability in both skills, so only skill need can break the tie.
    const candidates = [
      item("strong-skill", "strong", bandToLogit(6) - 1.24),
      item("weak-skill", "weak", bandToLogit(3) - 1.24),
    ];
    const picked = selectNext(candidates, ctx(
      { strong: bandToLogit(6), weak: bandToLogit(3) },
      { rng: fixedRng(0) },
    ));
    expect(picked?.candidate.itemId).toBe("weak-skill");
  });

  it("prefers unseen items over ones already practiced", () => {
    const candidates = [
      item("seen", "s1", -1.24, { timesSeen: 8 }),
      item("unseen", "s1", -1.24, { timesSeen: 0 }),
    ];
    const picked = selectNext(candidates, ctx({ s1: 0 }, { rng: fixedRng(0) }));
    expect(picked?.candidate.itemId).toBe("unseen");
  });

  it("takes a due review item when the review slot comes up", () => {
    const candidates = [
      item("fresh", "s1", -1.24),
      item("due", "s1", -1.24, { nextDueAt: new Date(NOW.getTime() - 1000) }),
    ];
    // rng() < REVIEW_SLOT_RATE selects the review pool.
    const picked = selectNext(candidates, ctx({ s1: 0 }, { rng: fixedRng(0.01) }));
    expect(picked?.candidate.itemId).toBe("due");
  });

  it("falls back to fresh items when nothing is due", () => {
    const candidates = [item("fresh", "s1", -1.24)];
    const picked = selectNext(candidates, ctx({ s1: 0 }, { rng: fixedRng(0.01) }));
    expect(picked?.candidate.itemId).toBe("fresh");
  });

  it("uses the cold-start seed for a skill it has never seen", () => {
    const picked = selectNext([item("a", "brand-new", -2)], ctx({}));
    expect(picked).not.toBeNull();
    expect(Number.isFinite(picked!.expected)).toBe(true);
  });
});
