import { describe, it, expect } from "vitest";
import { newBattle, useItem, type Combatant } from "../battle";
import { consumableFor, rollConsumable, CONSUMABLES, countOf, hasAny } from "@/content/consumables";
import { cacheReward } from "@/content/nodes";

/**
 * Carrying something and using it.
 *
 * Using one costs the turn but asks no question — when a run has gone badly and the reading
 * with it, this is the way forward that does not require another right answer. Scarcity is
 * what stops that being a way to never read again.
 */

const mob = (id: string, over: Partial<Combatant> = {}): Combatant => ({
  id, speciesKey: "cinderpup", name: id, element: "ember", spriteKey: "cinderpup1",
  level: 10, hp: 40, maxHp: 100, attack: 10, ...over,
});

const foe = (): Combatant => ({
  id: "e1", speciesKey: "raptor", name: "Raptor", element: "frost", spriteKey: "raptor",
  level: 10, hp: 300, maxHp: 300, attack: 4, rarity: 1,
});

const use = (team: Combatant[], key: string, targetId?: string) =>
  useItem(newBattle(team, [foe()]), consumableFor(key), targetId);

describe("the items themselves", () => {
  it("heals a share of the maximum, so they keep their value as levels rise", () => {
    for (const c of CONSUMABLES) {
      expect(c.heal).toBeGreaterThan(0);
      expect(c.heal).toBeLessThanOrEqual(1);
    }
  });

  it("makes the single-target one the stronger heal", () => {
    // Otherwise the party item is strictly better and the other is never worth carrying.
    expect(consumableFor("salve").heal).toBeGreaterThan(consumableFor("tonic").heal);
  });

  it("always rolls something real", () => {
    for (let i = 0; i < 50; i++) {
      expect(CONSUMABLES).toContain(rollConsumable(() => i / 50));
    }
  });

  it("refuses a key nobody defined", () => {
    expect(() => consumableFor("elixir-of-nope")).toThrow(/unknown consumable/);
  });
});

describe("what a Cache carries", () => {
  it("usually holds something to use", () => {
    let found = 0;
    for (let i = 0; i < 200; i++) {
      const rng = makeRng(i);
      if (cacheReward(10, rng).itemKey) found++;
    }
    expect(found / 200).toBeGreaterThan(0.5);
    expect(found / 200).toBeLessThan(0.95);
  });

  it("still pays gold", () => {
    expect(cacheReward(10, () => 0.5).gold).toBeGreaterThan(0);
  });
});

describe("spending one in a battle", () => {
  it("heals the whole side with a party item", () => {
    const after = use([mob("a", { hp: 10 }), mob("b", { hp: 20 })], "tonic");
    const used = after.events.find((e) => e.type === "item-used") as {
      amounts: unknown[];
    };
    expect(used.amounts).toHaveLength(2);
  });

  it("heals only one with a single-target item", () => {
    const after = use([mob("a", { hp: 10 }), mob("b", { hp: 20 })], "salve");
    const used = after.events.find((e) => e.type === "item-used") as {
      amounts: Array<{ combatantId: string }>;
    };
    expect(used.amounts).toHaveLength(1);
  });

  it("goes to whoever needs it most when nobody is named", () => {
    const after = use([mob("a", { hp: 90 }), mob("b", { hp: 5 })], "salve");
    const used = after.events.find((e) => e.type === "item-used") as {
      amounts: Array<{ combatantId: string }>;
    };
    expect(used.amounts[0].combatantId).toBe("b");
  });

  it("goes where it is aimed when one is named", () => {
    const after = use([mob("a", { hp: 90 }), mob("b", { hp: 5 })], "salve", "a");
    const used = after.events.find((e) => e.type === "item-used") as {
      amounts: Array<{ combatantId: string }>;
    };
    expect(used.amounts[0].combatantId).toBe("a");
  });

  it("is never wasted on a creature already at full health", () => {
    const after = use([mob("a"), mob("b", { hp: 100 })], "tonic");
    const used = after.events.find((e) => e.type === "item-used") as {
      amounts: Array<{ combatantId: string }>;
    };
    expect(used.amounts.map((x) => x.combatantId)).toEqual(["a"]);
  });

  it("does not revive the fallen", () => {
    const after = use([mob("a", { hp: 30 }), mob("b", { hp: 0 })], "tonic");
    expect(after.state.team.find((c) => c.id === "b")!.hp).toBe(0);
  });

  it("costs the turn — the pack still swings", () => {
    const after = use([mob("a", { hp: 30 })], "salve");
    expect(after.events.some((e) => e.type === "enemy-hit")).toBe(true);
  });

  it("earns no credit toward reading ability, having asked nothing", () => {
    expect(use([mob("a", { hp: 30 })], "salve").creditWeight).toBe(0);
  });

  it("spends no Focus", () => {
    const before = newBattle([mob("a", { hp: 30 })], [foe()]);
    expect(useItem(before, consumableFor("salve")).state.focus).toBe(before.focus);
  });
});

describe("reading the satchel", () => {
  it("counts what is there", () => {
    expect(countOf({ salve: 2 }, "salve")).toBe(2);
    expect(countOf({}, "salve")).toBe(0);
    expect(countOf({ salve: -3 }, "salve")).toBe(0);
  });

  it("knows when there is nothing worth opening it for", () => {
    expect(hasAny({})).toBe(false);
    expect(hasAny({ salve: 0 })).toBe(false);
    expect(hasAny({ salve: 1 })).toBe(true);
  });
});

/** Tiny deterministic generator, so the Cache rates above are reproducible. */
function makeRng(seed: number) {
  let s = seed + 1;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}
