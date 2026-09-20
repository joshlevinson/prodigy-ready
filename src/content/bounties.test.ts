import { describe, it, expect } from "vitest";
import { rollDailyBounties, describeBounty, dayKey } from "./bounties";
import { ZONES, unlockedZones } from "./zones";

const PROFILE = "abc123";

describe("daily bounties", () => {
  it("gives the same three all day, so the board doesn't shuffle on reload", () => {
    const a = rollDailyBounties(PROFILE, 5, unlockedZones(5), "2026-09-20");
    const b = rollDailyBounties(PROFILE, 5, unlockedZones(5), "2026-09-20");
    expect(a).toEqual(b);
  });

  it("changes from one day to the next", () => {
    const mon = rollDailyBounties(PROFILE, 5, unlockedZones(5), "2026-09-20");
    const tue = rollDailyBounties(PROFILE, 5, unlockedZones(5), "2026-09-21");
    expect(mon).not.toEqual(tue);
  });

  it("differs between profiles on the same day", () => {
    const one = rollDailyBounties("kid-a", 5, unlockedZones(5), "2026-09-20");
    const two = rollDailyBounties("kid-b", 5, unlockedZones(5), "2026-09-20");
    expect(one).not.toEqual(two);
  });

  it("never repeats a kind, so the day isn't three of the same task", () => {
    for (let lvl = 1; lvl <= 30; lvl++) {
      const kinds = rollDailyBounties(PROFILE, lvl, unlockedZones(lvl), "2026-09-20")
        .map((b) => b.kind);
      expect(new Set(kinds).size, `level ${lvl}`).toBe(kinds.length);
    }
  });

  it("only ever targets a zone the player has unlocked", () => {
    for (let lvl = 1; lvl <= 20; lvl++) {
      const open = unlockedZones(lvl).map((z) => z.key);
      for (const b of rollDailyBounties(PROFILE, lvl, unlockedZones(lvl), "2026-09-20")) {
        if (b.zoneKey) expect(open, `level ${lvl}`).toContain(b.zoneKey);
      }
    }
  });

  it("does not ask a level-1 player to catch anything", () => {
    // Catching needs a weakened enemy and spare Focus. Putting it on the board before
    // that's realistic just teaches him the board lies.
    const kinds = rollDailyBounties(PROFILE, 1, unlockedZones(1), "2026-09-20").map((b) => b.kind);
    expect(kinds).not.toContain("catch");
    expect(kinds).toContain("streak");
  });

  it("keeps targets small enough to finish in one sitting", () => {
    for (let lvl = 1; lvl <= 30; lvl++) {
      for (const b of rollDailyBounties(PROFILE, lvl, unlockedZones(lvl), "2026-09-20")) {
        expect(b.target, `${b.kind} at level ${lvl}`).toBeLessThanOrEqual(15);
        expect(b.target).toBeGreaterThan(0);
      }
    }
  });

  it("scales rewards with level", () => {
    const low = rollDailyBounties(PROFILE, 1, unlockedZones(1), "2026-09-20");
    const high = rollDailyBounties(PROFILE, 25, unlockedZones(25), "2026-09-20");
    expect(high[0].goldReward).toBeGreaterThan(low[0].goldReward);
  });

  it("describes every kind in plain language", () => {
    for (const kind of ["win", "catch", "clean", "streak"] as const) {
      const text = describeBounty({ kind, zoneKey: ZONES[0].key, target: 3 });
      expect(text.length).toBeGreaterThan(8);
      expect(text).not.toContain("undefined");
    }
  });

  it("produces an ISO date key", () => {
    expect(dayKey(new Date("2026-09-20T23:00:00Z"))).toBe("2026-09-20");
  });
});
