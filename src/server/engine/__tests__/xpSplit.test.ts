import { describe, it, expect } from "vitest";
import { xpSplit, BENCH_XP_SHARE } from "../progression";

/**
 * Who earns what.
 *
 * Reported: "I noticed tick and toad are lvl 12 like Emberhound, even though I never
 * fought with them actually deployed." They were — XP was split evenly across the whole
 * team, because until the field existed there was nothing to weight by.
 */

const team = ["a", "b", "c"];

describe("splitting a battle's xp", () => {
  it("gives everyone an equal cut when the whole team fought", () => {
    const split = xpSplit(team, team, 300);
    expect(split).toEqual({ a: 100, b: 100, c: 100 });
  });

  it("pays a creature that fought more than one that sat out", () => {
    const split = xpSplit(team, ["a"], 300);
    expect(split.a).toBeGreaterThan(split.b);
    expect(split.b).toBe(split.c);
  });

  it("still pays the bench something", () => {
    // A creature earning nothing falls behind, becomes unfieldable, and is benched
    // forever — a trap the player cannot see closing.
    const split = xpSplit(team, ["a"], 300);
    expect(split.b).toBeGreaterThan(0);
    expect(split.b / split.a).toBeCloseTo(BENCH_XP_SHARE, 1);
  });

  it("keeps the total intact — the bench's share goes to the fighters", () => {
    const total = Object.values(xpSplit(team, ["a"], 300)).reduce((s, n) => s + n, 0);
    expect(total).toBeCloseTo(300, -1);
  });

  it("concentrates the pot rather than shrinking it", () => {
    const even = xpSplit(team, team, 300);
    const narrow = xpSplit(team, ["a"], 300);
    expect(narrow.a, "fighting alone should be worth more, not less").toBeGreaterThan(even.a);
  });

  it("never rounds anyone down to nothing", () => {
    for (const xp of Object.values(xpSplit(team, ["a"], 3))) {
      expect(xp).toBeGreaterThanOrEqual(1);
    }
  });

  it("treats an unknown participant list as everyone having fought", () => {
    expect(xpSplit(team, team, 90)).toEqual({ a: 30, b: 30, c: 30 });
  });

  it("copes with an empty team", () => {
    expect(xpSplit([], [], 100)).toEqual({});
  });
});
