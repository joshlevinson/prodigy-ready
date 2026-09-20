import { describe, it, expect } from "vitest";
import {
  xpToNextLevel, applyXp, rewardsFor, catchRewards, consolationRewards, evolutionAt,
} from "../progression";
import { speciesFor } from "@/content/creatures";
import type { Combatant } from "../battle";

const enemy = (over: Partial<Combatant> = {}): Combatant => ({
  id: "e", speciesKey: "raptor", name: "Raptor", element: "ember", spriteKey: "raptor",
  level: 5, hp: 0, maxHp: 60, attack: 5, rarity: 1, ...over,
});

describe("xp and levelling", () => {
  it("needs progressively more xp per level", () => {
    for (let l = 1; l < 30; l++) {
      expect(xpToNextLevel(l + 1)).toBeGreaterThan(xpToNextLevel(l));
    }
  });

  it("levels up and carries the remainder", () => {
    const need = xpToNextLevel(1);
    const r = applyXp(1, 0, need + 7);
    expect(r.level).toBe(2);
    expect(r.xp).toBe(7);
    expect(r.levelsGained).toBe(1);
  });

  it("can gain several levels from one big reward", () => {
    const r = applyXp(1, 0, 10_000);
    expect(r.levelsGained).toBeGreaterThan(1);
    expect(r.xp).toBeLessThan(xpToNextLevel(r.level));
  });

  it("never loses or invents xp", () => {
    const r = applyXp(3, 10, 0);
    expect(r).toEqual({ level: 3, xp: 10, levelsGained: 0 });
    expect(applyXp(3, 10, -50).xp).toBe(10);
  });
});

describe("rewards", () => {
  it("pays more for tougher and rarer enemies", () => {
    expect(rewardsFor(enemy({ level: 10 }), 10).xp).toBeGreaterThan(
      rewardsFor(enemy({ level: 2 }), 10).xp,
    );
    expect(rewardsFor(enemy({ rarity: 3 }), 5).xp).toBeGreaterThan(
      rewardsFor(enemy({ rarity: 1 }), 5).xp,
    );
  });

  it("tapers for farming enemies far below you, without going to zero", () => {
    const fair = rewardsFor(enemy({ level: 10 }), 10).xp;
    const farmed = rewardsFor(enemy({ level: 1 }), 30).xp;
    expect(farmed).toBeLessThan(fair);
    expect(farmed).toBeGreaterThan(0);
  });

  it("still pays something for losing", () => {
    // He practised. The game should not pretend that didn't happen — this is the whole
    // no-punishment-spiral principle, carried through to the reward screen.
    const lost = consolationRewards(enemy(), 5);
    expect(lost.xp).toBeGreaterThan(0);
  });

  it("pays less for catching than for winning", () => {
    expect(catchRewards(enemy(), 5).xp).toBeLessThan(rewardsFor(enemy(), 5).xp);
    expect(catchRewards(enemy(), 5).xp).toBeGreaterThan(0);
  });
});

describe("evolution", () => {
  const cinderpup = speciesFor("cinderpup");

  it("fires exactly on the threshold level", () => {
    expect(evolutionAt(cinderpup, 7, 8)?.stage).toBe(2);
    expect(evolutionAt(cinderpup, 6, 7)).toBeNull();
  });

  it("reports the highest stage reached on a multi-level jump", () => {
    expect(evolutionAt(cinderpup, 1, 20)?.stage).toBe(3);
  });

  it("returns null once fully evolved", () => {
    expect(evolutionAt(cinderpup, 30, 40)).toBeNull();
  });

  it("returns null for species with only one stage — for now", () => {
    // Wild species declare one stage today. When their evolution art lands this starts
    // returning results with no code change here, which is the point.
    expect(evolutionAt(speciesFor("trex"), 1, 50)).toBeNull();
  });
});
