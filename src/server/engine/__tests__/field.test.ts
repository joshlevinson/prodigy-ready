import { describe, it, expect } from "vitest";
import {
  newBattle, deploymentFor, fieldOf, benchOf, livingField, advanceLead, switchTo,
  active, resolveAnswer, chooseSpell, type Combatant,
} from "../battle";

/**
 * Sending out a matched field.
 *
 * One creature against three was not a fight, it was a mugging — the pack scaling existed
 * only to make being outnumbered survivable. Now the field matches the pack, the damage
 * lands across several health bars instead of one, and the turn rotates so every creature
 * on the field gets its own action.
 */

const mob = (id: string, over: Partial<Combatant> = {}): Combatant => ({
  id, speciesKey: "cinderpup", name: id, element: "ember", spriteKey: "cinderpup1",
  level: 5, hp: 40, maxHp: 40, attack: 10, ...over,
});

const foe = (id: string, over: Partial<Combatant> = {}): Combatant => ({
  id, speciesKey: "raptor", name: id, element: "frost", spriteKey: "raptor",
  level: 5, hp: 60, maxHp: 60, attack: 6, rarity: 1, ...over,
});

const three = () => [mob("a"), mob("b"), mob("c")];

describe("how many go out", () => {
  it("matches the pack", () => {
    expect(deploymentFor(1, 3)).toBe(1);
    expect(deploymentFor(2, 3)).toBe(2);
    expect(deploymentFor(3, 3)).toBe(3);
  });

  it("sends the whole team at a boss", () => {
    expect(deploymentFor(1, 3, true)).toBe(3);
  });

  it("never sends more than you have", () => {
    expect(deploymentFor(3, 1)).toBe(1);
    expect(deploymentFor(3, 2)).toBe(2);
  });

  it("always sends someone", () => {
    expect(deploymentFor(0, 3)).toBe(1);
  });

  it("puts that many on the field at the start of a battle", () => {
    expect(fieldOf(newBattle(three(), [foe("e1")])).map((c) => c.id)).toEqual(["a"]);
    expect(fieldOf(newBattle(three(), [foe("e1"), foe("e2")])).map((c) => c.id)).toEqual(["a", "b"]);
    expect(benchOf(newBattle(three(), [foe("e1")])).map((c) => c.id)).toEqual(["b", "c"]);
  });

  it("fields everyone against a boss whatever the pack", () => {
    const state = newBattle(three(), [foe("e1")], { boss: true });
    expect(fieldOf(state)).toHaveLength(3);
    expect(benchOf(state)).toHaveLength(0);
  });
});

describe("whose turn it is", () => {
  it("passes to the next creature on the field", () => {
    const state = newBattle(three(), [foe("e1"), foe("e2"), foe("e3")]);
    expect(active(state).id).toBe("a");
    expect(active(advanceLead(state)).id).toBe("b");
    expect(active(advanceLead(advanceLead(state))).id).toBe("c");
  });

  it("comes back round to the first", () => {
    let state = newBattle(three(), [foe("e1"), foe("e2"), foe("e3")]);
    for (let i = 0; i < 3; i++) state = advanceLead(state);
    expect(active(state).id).toBe("a");
  });

  it("skips a creature that has fainted", () => {
    const state = newBattle(
      [mob("a"), mob("b", { hp: 0 }), mob("c")],
      [foe("e1"), foe("e2"), foe("e3")],
    );
    expect(active(advanceLead(state)).id, "the turn went to a fainted creature").toBe("c");
  });

  it("stays put when only one creature is out", () => {
    const state = newBattle(three(), [foe("e1")]);
    expect(active(advanceLead(state)).id).toBe("a");
  });
});

describe("the pack spreads its attacks", () => {
  function fought() {
    const state = chooseSpell(newBattle(three(), [foe("e1"), foe("e2"), foe("e3")]), "strike");
    return resolveAnswer(state, { correct: true, msElapsed: 1000, isPassageItem: false });
  }

  it("hits a different creature with each enemy", () => {
    const hits = fought().events.filter((e) => e.type === "enemy-hit");
    expect(hits.length).toBeGreaterThan(1);
    const struck = new Set(hits.map((e) => (e as { targetId: string }).targetId));
    expect(struck.size, "the whole pack piled onto one creature").toBe(hits.length);
  });

  it("spreads the damage across the team rather than deleting one", () => {
    const hurt = fought().state.team.filter((c) => c.hp < c.maxHp);
    expect(hurt.length).toBeGreaterThan(1);
  });

  it("still concentrates on whoever is standing when the field thins out", () => {
    const state = chooseSpell(
      newBattle([mob("a"), mob("b", { hp: 0 }), mob("c", { hp: 0 })],
        [foe("e1"), foe("e2"), foe("e3")]),
      "strike",
    );
    const after = resolveAnswer(state, { correct: true, msElapsed: 1000, isPassageItem: false });
    const hits = after.events.filter((e) => e.type === "enemy-hit");
    expect(new Set(hits.map((e) => (e as { targetId: string }).targetId))).toEqual(new Set(["a"]));
  });
});

describe("bringing someone in", () => {
  it("swaps a benched creature onto the field for the one acting", () => {
    const state = newBattle(three(), [foe("e1")]);
    const after = switchTo(state, 2);
    expect(active(after).id).toBe("c");
    expect(fieldOf(after).map((c) => c.id), "the bench creature did not take the field").toEqual(["c"]);
  });

  it("just hands over the turn when both are already out", () => {
    const state = newBattle(three(), [foe("e1"), foe("e2")]);
    const after = switchTo(state, 1);
    expect(active(after).id).toBe("b");
    expect(fieldOf(after).map((c) => c.id)).toEqual(["a", "b"]);
  });

  it("sends in a reserve when a fielded creature falls", () => {
    const state = chooseSpell(
      newBattle([mob("a", { hp: 1 }), mob("b"), mob("c")], [foe("e1", { attack: 99 })]),
      "strike",
    );
    const after = resolveAnswer(state, { correct: true, msElapsed: 1000, isPassageItem: false });
    expect(after.events.some((e) => e.type === "creature-fainted")).toBe(true);
    expect(livingField(after.state).length, "nobody replaced the fallen creature").toBe(1);
    expect(active(after.state).hp).toBeGreaterThan(0);
  });
});
