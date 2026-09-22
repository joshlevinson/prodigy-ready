import { describe, it, expect } from "vitest";
import {
  generateRun, isWellFormed, reachableFrom, longestPath, countKinds, nodeById,
} from "../run";
import { ZONES } from "@/content/zones";

/**
 * Run map generation.
 *
 * The load-bearing property is structural, not aesthetic: every node must be reachable
 * from the entrance AND still able to reach the boss. A generator that can strand him on
 * a dead-end branch is worse than no branching at all — and since maps are seeded, it is
 * cheap to prove it over hundreds of them rather than eyeball one.
 */

const SEEDS = Array.from({ length: 300 }, (_, i) => i + 1);

describe("every generated map is traversable", () => {
  it("has no orphans and no dead ends, across 300 seeds", () => {
    const broken = SEEDS.filter((seed) => !isWellFormed(generateRun("foundations", seed)));
    expect(broken, `seeds producing an unplayable map: ${broken.slice(0, 10).join(", ")}`).toEqual([]);
  });

  it("can always reach the boss from the entrance", () => {
    for (const seed of SEEDS.slice(0, 80)) {
      const map = generateRun("literature", seed);
      expect(reachableFrom(map, map.entrances).has(map.bossId), `seed ${seed}`).toBe(true);
    }
  });

  it("starts from a single mouth and ends on a single boss", () => {
    for (const seed of SEEDS.slice(0, 60)) {
      const map = generateRun("vocabulary", seed);
      expect(map.entrances).toHaveLength(1);
      expect(map.nodes.filter((n) => n.kind === "boss")).toHaveLength(1);
      expect(nodeById(map, map.bossId)?.next).toEqual([]);
    }
  });

  it("is deterministic for a seed, and different across seeds", () => {
    const a = generateRun("foundations", 42);
    const b = generateRun("foundations", 42);
    const c = generateRun("foundations", 43);

    expect(a.nodes.map((n) => `${n.id}:${n.kind}`)).toEqual(b.nodes.map((n) => `${n.id}:${n.kind}`));
    expect(a.nodes.map((n) => n.kind).join()).not.toBe(c.nodes.map((n) => n.kind).join());
  });

  it("generates the same shape for every zone", () => {
    for (const zone of ZONES) {
      const map = generateRun(zone.key, 7);
      expect(isWellFormed(map), zone.key).toBe(true);
    }
  });
});

describe("a run is the right length", () => {
  it("takes 6-8 nodes to walk, so it fits a sitting", () => {
    // Shortened from 7-9 once runs were measured end to end. A route held 8.8 fights at
    // ~11 questions each — about 96 questions, against a one-sitting target of 40-60 — and
    // the health arithmetic did not close either. See scripts/simulate-run.test.ts, which
    // asserts the outcome this length exists to produce.
    for (const seed of SEEDS.slice(0, 100)) {
      const depth = longestPath(generateRun("foundations", seed));
      expect(depth, `seed ${seed}`).toBeGreaterThanOrEqual(6);
      expect(depth, `seed ${seed}`).toBeLessThanOrEqual(8);
    }
  });

  it("offers a real choice most of the time", () => {
    // If every column were one node wide, the "map" would be a corridor and picking a
    // route would be theatre.
    const branching = SEEDS.slice(0, 100).filter((seed) => {
      const map = generateRun("foundations", seed);
      return map.nodes.some((n) => n.next.length > 1);
    });
    expect(branching.length).toBeGreaterThan(90);
  });
});

describe("node mix", () => {
  it("makes fighting the common case without making it the only case", () => {
    const totals = { battle: 0, elite: 0, rest: 0, cache: 0, encounter: 0, boss: 0 };
    for (const seed of SEEDS) {
      const counts = countKinds(generateRun("foundations", seed));
      for (const k of Object.keys(totals) as Array<keyof typeof totals>) totals[k] += counts[k];
    }
    const nonBoss = totals.battle + totals.elite + totals.rest + totals.cache + totals.encounter;

    expect(totals.battle / nonBoss).toBeGreaterThan(0.3);
    expect(totals.battle / nonBoss).toBeLessThan(0.6);
    // Every other kind has to actually show up, or it is dead content.
    for (const kind of ["elite", "rest", "cache", "encounter"] as const) {
      expect(totals[kind], `${kind} never generated`).toBeGreaterThan(0);
    }
  });

  it("opens on a plain fight rather than something strange", () => {
    for (const seed of SEEDS.slice(0, 60)) {
      const map = generateRun("foundations", seed);
      const first = nodeById(map, map.entrances[0]);
      expect(first?.kind).toBe("battle");
    }
  });

  it("never puts an elite or a camp in the second column", () => {
    // An elite on node two is a wall before he has any resources; a camp there is wasted.
    for (const seed of SEEDS.slice(0, 100)) {
      const map = generateRun("foundations", seed);
      for (const n of map.nodes.filter((x) => x.column === 1)) {
        expect(["elite", "rest"]).not.toContain(n.kind);
      }
    }
  });
});
