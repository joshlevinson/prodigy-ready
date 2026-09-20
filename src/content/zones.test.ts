import { describe, it, expect } from "vitest";
import { ZONES, ZONE_BY_KEY, rollEncounter, unlockedZones } from "./zones";
import { SPECIES_BY_KEY, speciesFor } from "./creatures";
import { SKILLS } from "./skills";
import { ZONE_KEYS } from "./assets";

describe("zones", () => {
  it("covers every zone the assets provide, exactly once", () => {
    expect(ZONES.map((z) => z.key).sort()).toEqual([...ZONE_KEYS].sort());
    expect(ZONE_BY_KEY.size).toBe(ZONES.length);
  });

  it("gives every zone a domain that has skills behind it", () => {
    for (const z of ZONES) {
      const skills = SKILLS.filter((s) => s.domain === z.domain);
      expect(skills.length, `${z.key} has no skills`).toBeGreaterThan(0);
    }
  });

  it("maps each reading domain to exactly one zone", () => {
    const domains = ZONES.map((z) => z.domain);
    expect(new Set(domains).size).toBe(ZONES.length);
  });

  it("only spawns creatures that exist", () => {
    for (const z of ZONES) {
      for (const key of z.encounters) {
        expect(SPECIES_BY_KEY.has(key), `${z.key} spawns unknown ${key}`).toBe(true);
      }
    }
  });

  it("never spawns a starter in the wild", () => {
    for (const z of ZONES) {
      for (const key of z.encounters) {
        expect(speciesFor(key).kind, `${key} in ${z.key}`).toBe("wild");
      }
    }
  });

  it("puts every wild creature somewhere catchable", () => {
    // An uncatchable creature is art we paid for and hid. It would also leave holes in the
    // Bestiary that no amount of play could fill, which is worse than not shipping it.
    const placed = new Set(ZONES.flatMap((z) => z.encounters));
    const orphans = [...SPECIES_BY_KEY.values()]
      .filter((s) => s.kind === "wild" && !placed.has(s.key))
      .map((s) => s.key);
    expect(orphans, `wild creatures in no zone:\n${orphans.join(", ")}`).toEqual([]);
  });

  it("unlocks progressively, starting with exactly one zone", () => {
    expect(unlockedZones(1).map((z) => z.key)).toEqual(["foundations"]);
    expect(unlockedZones(100).length).toBe(ZONES.length);
    for (let lvl = 1; lvl < 20; lvl++) {
      expect(unlockedZones(lvl).length).toBeLessThanOrEqual(unlockedZones(lvl + 1).length);
    }
  });

  it("gives every zone a mix of elements, so the type chart matters everywhere", () => {
    // If a zone spawned one element only, the right move would never change and the
    // decision layer would collapse back into "answer the question".
    for (const z of ZONES) {
      const elements = new Set(z.encounters.map((k) => speciesFor(k).element));
      expect(elements.size, `${z.name} only spawns ${[...elements]}`).toBeGreaterThanOrEqual(3);
    }
  });

  it("favours common creatures in encounters", () => {
    const zone = ZONE_BY_KEY.get("informational")!;
    const rarityOf = (k: string) => speciesFor(k).rarity;
    const counts = new Map<string, number>();

    let seed = 1;
    const rng = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    for (let i = 0; i < 4000; i++) {
      const k = rollEncounter(zone, rarityOf, rng);
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }

    const commonHits = [...counts].filter(([k]) => rarityOf(k) === 1).reduce((s, [, n]) => s + n, 0);
    const rareHits = [...counts].filter(([k]) => rarityOf(k) === 3).reduce((s, [, n]) => s + n, 0);
    expect(commonHits).toBeGreaterThan(rareHits);
    expect(counts.size).toBe(zone.encounters.length); // everything is reachable
  });
});
