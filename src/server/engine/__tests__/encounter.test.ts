import { describe, it, expect } from "vitest";
import { EncounterSchema } from "@/content/itemSchema";
import {
  resolveEncounter, applyEncounterHealth, ENCOUNTER_REWARDS,
} from "../encounter";
import { ENCOUNTER_FIXTURES } from "../../../../content/fixtures/encounters";

/**
 * Reading encounters.
 *
 * The node exists to answer one question — why walk onto a Sign instead of a Camp — so the
 * tests here are mostly about the ECONOMY of the answer, not the plumbing.
 */

const creature = (hp: number) => ({ id: "a", hp, maxHp: 100 });

describe("the hand-authored encounters", () => {
  it("all parse", () => {
    for (const f of ENCOUNTER_FIXTURES) {
      const parsed = EncounterSchema.safeParse(f.item);
      expect(parsed.success, `${f.skillCode}: ${JSON.stringify(parsed.error?.issues)}`).toBe(true);
    }
  });

  it("each has exactly one good action", () => {
    // More than one and careful reading buys nothing; none and it is a trap.
    for (const f of ENCOUNTER_FIXTURES) {
      expect(f.item.actions.filter((a) => a.outcome === "good")).toHaveLength(1);
    }
  });

  it("explains itself whichever action was taken", () => {
    for (const f of ENCOUNTER_FIXTURES) expect(f.item.reveal.length).toBeGreaterThan(20);
  });

  it("offers a real choice, never a single option", () => {
    for (const f of ENCOUNTER_FIXTURES) expect(f.item.actions.length).toBeGreaterThanOrEqual(2);
  });

  it("never labels an action with its own verdict", () => {
    // "the correct path" would make the whole thing readable without reading the scene.
    for (const f of ENCOUNTER_FIXTURES) {
      for (const a of f.item.actions) {
        expect(a.label.toLowerCase()).not.toMatch(/correct|right answer|wrong|best/);
      }
    }
  });
});

describe("what an encounter pays", () => {
  const good = ENCOUNTER_FIXTURES[0].item.actions.findIndex((a) => a.outcome === "good");

  it("rewards the reader who understood the scene", () => {
    const r = resolveEncounter(ENCOUNTER_FIXTURES[0].item, good);
    expect(r.kind).toBe("good");
    expect(r.correct).toBe(true);
    expect(r.reward.heal).toBeGreaterThan(0);
    expect(r.reward.itemKey).toBeTruthy();
  });

  it("pays enough to compete with a Camp, or nobody takes the node", () => {
    // This is the whole design problem: the Sign sits at a fork against a free heal.
    expect(ENCOUNTER_REWARDS.good.heal).toBeGreaterThan(0.25);
  });

  it("makes reading well strictly better than reading badly", () => {
    const { good: g, neutral: n, cost: c } = ENCOUNTER_REWARDS;
    expect(g.heal).toBeGreaterThan(n.heal);
    expect(n.heal).toBeGreaterThan(c.heal - 0.001);
    expect(g.gold).toBeGreaterThan(c.gold);
  });

  it("costs little when it costs anything at all", () => {
    // A wrong answer is content, not punishment — that does not stop applying here.
    expect(ENCOUNTER_REWARDS.cost.harm).toBeLessThan(0.15);
    expect(ENCOUNTER_REWARDS.neutral.harm).toBe(0);
  });

  it("tells the player what the scene implied even when they got it wrong", () => {
    const bad = ENCOUNTER_FIXTURES[0].item.actions.findIndex((a) => a.outcome === "cost");
    const r = resolveEncounter(ENCOUNTER_FIXTURES[0].item, bad);
    expect(r.correct).toBe(false);
    expect(r.reveal).toBe(ENCOUNTER_FIXTURES[0].item.reveal);
  });

  it("refuses an action that does not exist", () => {
    expect(() => resolveEncounter(ENCOUNTER_FIXTURES[0].item, 9)).toThrow(/no action/);
  });
});

describe("what it does to the team", () => {
  it("heals on a good read", () => {
    const [after] = applyEncounterHealth([creature(50)], ENCOUNTER_REWARDS.good);
    expect(after.hp).toBe(80);
  });

  it("never heals past full", () => {
    const [after] = applyEncounterHealth([creature(95)], ENCOUNTER_REWARDS.good);
    expect(after.hp).toBe(100);
  });

  it("never drops a creature", () => {
    // Reading a scene must never be riskier than fighting.
    const [after] = applyEncounterHealth([creature(2)], ENCOUNTER_REWARDS.cost);
    expect(after.hp).toBeGreaterThan(0);
  });

  it("leaves the fallen where they are", () => {
    const [after] = applyEncounterHealth([creature(0)], ENCOUNTER_REWARDS.good);
    expect(after.hp).toBe(0);
  });
});
