import { describe, it, expect } from "vitest";
import { newBattle, chooseSpell, resolveAnswer, type Combatant } from "../battle";
import { bookFor, spellbookFor, MEND } from "@/content/spells";
import { speciesFor, SUPPORT_KEYS } from "@/content/creatures";

/**
 * Mending.
 *
 * A support creature hits softly and restores the whole party, which is the first reason
 * to build a team around something other than raw damage.
 */

const mob = (id: string, over: Partial<Combatant> = {}): Combatant => ({
  id, speciesKey: "cinderpup", name: id, element: "ember", spriteKey: "cinderpup1",
  level: 10, hp: 40, maxHp: 100, attack: 10, ...over,
});

const healer = (id: string, over: Partial<Combatant> = {}): Combatant =>
  mob(id, { speciesKey: "newt", element: "ooze", spriteKey: "newt", ...over });

const foe = (id: string): Combatant => ({
  id, speciesKey: "raptor", name: id, element: "frost", spriteKey: "raptor",
  level: 10, hp: 200, maxHp: 200, attack: 4, rarity: 1,
});

describe("who can mend", () => {
  it("gives the move to a support creature", () => {
    expect(bookFor(healer("h")).map((s) => s.key)).toContain("mend");
  });

  it("withholds it from a fighter", () => {
    expect(bookFor(mob("a")).map((s) => s.key)).not.toContain("mend");
  });

  it("marks the support species as such", () => {
    for (const key of SUPPORT_KEYS) expect(speciesFor(key).role).toBe("support");
  });

  it("makes them hit softer than a comparable fighter", () => {
    // The trade has to be real, or a healer is simply better than everything else.
    expect(speciesFor("newt").baseAttack).toBeLessThan(speciesFor("raptor").baseAttack);
  });

  it("never gives it to a starter", () => {
    // A level-1 creature that cannot hit is a bad first impression of the whole game.
    for (const key of ["cinderpup", "frostkit", "mireling"]) {
      expect(speciesFor(key).role).toBe("attacker");
    }
  });

  it("offers it from level one, unlike the heavy attack", () => {
    const keys = spellbookFor({ element: "ooze", level: 1, role: "support" }).map((s) => s.key);
    expect(keys).toContain("mend");
    expect(keys).not.toContain("ooze-surge");
  });
});

describe("mending the party", () => {
  it("is priced against an attack, not against the heavy hit", () => {
    // It competes with casting a bolt this turn — that is the decision. Priced at 3 it was
    // unaffordable on the opening turn and measurably worse than simply attacking.
    expect(MEND.focusCost).toBe(2);
    expect(() =>
      chooseSpell(newBattle([healer("h", { hp: 10 })], [foe("e1")]), "mend"),
    ).not.toThrow();
  });

  /** Mend costs more Focus than a battle starts with, so it is earned before it is cast. */
  function ready(team: Combatant[]) {
    return { ...newBattle(team, [foe("e1")]), focus: 6 };
  }

  function mend(team: Combatant[]) {
    const state = chooseSpell(ready(team), "mend");
    return resolveAnswer(state, { correct: true, msElapsed: 1000, isPassageItem: false });
  }

  it("heals everyone on the team, not just whoever cast it", () => {
    const after = mend([healer("h"), mob("b"), mob("c")]);
    const healed = after.events.find((e) => e.type === "party-healed");
    expect(healed).toBeDefined();
    expect((healed as { amounts: unknown[] }).amounts).toHaveLength(3);
  });

  it("restores a share of each creature's own maximum", () => {
    // A flat number would be decisive at level 1 and a rounding error at level 20.
    const after = mend([healer("h", { hp: 10, maxHp: 100 }), mob("b", { hp: 10, maxHp: 200 })]);
    const amounts = (after.events.find((e) => e.type === "party-healed") as {
      amounts: Array<{ combatantId: string; amount: number }>;
    }).amounts;
    const forB = amounts.find((a) => a.combatantId === "b")!.amount;
    const forH = amounts.find((a) => a.combatantId === "h")!.amount;
    expect(forB).toBeGreaterThan(forH);
    expect(forH).toBeCloseTo(100 * MEND.heal!, 0);
  });

  it("never overheals past full", () => {
    // Asserted on the heal itself, not on health afterwards: the pack takes its turn after
    // the mend lands, so the creature is already being hit again by the time the turn ends.
    const after = mend([healer("h", { hp: 99, maxHp: 100 })]);
    const amounts = (after.events.find((e) => e.type === "party-healed") as {
      amounts: Array<{ amount: number }>;
    }).amounts;
    expect(amounts[0].amount, "healed past the maximum").toBe(1);
  });

  it("leaves a creature already at full alone", () => {
    const after = mend([healer("h", { hp: 100, maxHp: 100 }), mob("b", { hp: 10, maxHp: 100 })]);
    const amounts = (after.events.find((e) => e.type === "party-healed") as {
      amounts: Array<{ combatantId: string }>;
    }).amounts;
    expect(amounts.map((a) => a.combatantId)).toEqual(["b"]);
  });

  it("does not revive the fallen", () => {
    // Losing a creature has to cost something, or the field stops mattering.
    const after = mend([healer("h", { hp: 30 }), mob("b", { hp: 0 })]);
    expect(after.state.team.find((c) => c.id === "b")!.hp).toBe(0);
  });

  it("costs the turn — the pack still attacks", () => {
    const after = mend([healer("h", { hp: 50 }), mob("b", { hp: 50 })]);
    expect(after.events.some((e) => e.type === "enemy-hit")).toBe(true);
  });

  it("spends the focus it is priced at", () => {
    // Measured against a free move from the same position, because answering correctly
    // also GRANTS focus — the absolute number afterwards is not the cost.
    const from = ready([healer("h", { hp: 10 })]);
    const cast = (key: string) =>
      resolveAnswer(chooseSpell(from, key), {
        correct: true, msElapsed: 1000, isPassageItem: false,
      }).state.focus;

    expect(cast("strike") - cast("mend")).toBe(MEND.focusCost);
  });

  it("deals no damage", () => {
    const after = mend([healer("h", { hp: 10 })]);
    expect(after.events.some((e) => e.type === "player-hit")).toBe(false);
    expect(after.state.enemies[0].hp).toBe(after.state.enemies[0].maxHp);
  });
});
