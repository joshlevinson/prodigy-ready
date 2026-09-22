import { describe, it, expect } from "vitest";
import { createActor } from "xstate";
import { newBattle, active, canSwitchTo, switchTo, type Combatant } from "../battle";
import { battleMachine } from "../flow/battleMachine";

/**
 * Bringing a team and being able to use it.
 *
 * The engine has carried a team and an `activeIndex` since packs landed, but only ever
 * moved it on its own, when the creature in front fainted. The route screen showed three
 * creatures and the battle deployed one, with no way to change who was out.
 */

const mob = (id: string, over: Partial<Combatant> = {}): Combatant => ({
  id, speciesKey: "cinderpup", name: id, element: "ember", spriteKey: "cinderpup1",
  level: 5, hp: 40, maxHp: 40, attack: 10, ...over,
});

const foe = (): Combatant => ({
  id: "e1", speciesKey: "raptor", name: "Raptor", element: "frost", spriteKey: "raptor",
  level: 5, hp: 60, maxHp: 60, attack: 5, rarity: 1,
});

const team = () => [mob("a"), mob("b"), mob("c", { hp: 0 })];

describe("sending out a different creature", () => {
  it("starts with the first of the team out", () => {
    expect(active(newBattle(team(), [foe()])).id).toBe("a");
  });

  it("switches to another living creature", () => {
    const after = switchTo(newBattle(team(), [foe()]), 1);
    expect(active(after).id).toBe("b");
  });

  it("refuses a creature that has fainted", () => {
    const state = newBattle(team(), [foe()]);
    expect(canSwitchTo(state, 2)).toBe(false);
    expect(active(switchTo(state, 2)).id, "a fainted creature was sent out").toBe("a");
  });

  it("refuses the one already out, which is not a move", () => {
    expect(canSwitchTo(newBattle(team(), [foe()]), 0)).toBe(false);
  });

  it("refuses a slot that is not on the team", () => {
    const state = newBattle(team(), [foe()]);
    expect(canSwitchTo(state, 9)).toBe(false);
    expect(() => switchTo(state, 9)).not.toThrow();
  });

  it("leaves the rest of the battle alone", () => {
    const before = newBattle(team(), [foe()]);
    const after = switchTo(before, 1);
    expect(after.focus).toBe(before.focus);
    expect(after.enemies).toEqual(before.enemies);
    expect(after.team.map((c) => c.hp), "switching must not heal or hurt anyone").toEqual(
      before.team.map((c) => c.hp),
    );
  });

  it("does not mutate the state handed to it", () => {
    const before = newBattle(team(), [foe()]);
    switchTo(before, 1);
    expect(before.activeIndex).toBe(0);
  });
});

describe("switching through the machine", () => {
  function started() {
    const actor = createActor(battleMachine, {
      input: { battle: newBattle(team(), [foe()]) },
    });
    actor.start();
    return actor;
  }

  it("is allowed while choosing a move", () => {
    const actor = started();
    actor.send({ type: "SWITCH_TO", index: 1 });
    expect(active(actor.getSnapshot().context.battle).id).toBe("b");
  });

  it("is free — it does not spend the turn or the focus", () => {
    const actor = started();
    const before = actor.getSnapshot().context.battle.focus;
    actor.send({ type: "SWITCH_TO", index: 1 });
    const snap = actor.getSnapshot();
    expect(snap.value, "switching cost the turn").toBe("choosing");
    expect(snap.context.battle.focus).toBe(before);
  });

  it("is reversible", () => {
    const actor = started();
    actor.send({ type: "SWITCH_TO", index: 1 });
    actor.send({ type: "SWITCH_TO", index: 0 });
    expect(active(actor.getSnapshot().context.battle).id).toBe("a");
  });

  it("ignores a switch to someone who has fainted", () => {
    const actor = started();
    actor.send({ type: "SWITCH_TO", index: 2 });
    expect(active(actor.getSnapshot().context.battle).id).toBe("a");
  });

  it("is not accepted once the question is up", () => {
    const actor = started();
    actor.send({ type: "CHOOSE_SPELL", spellKey: "strike" });
    expect(actor.getSnapshot().value).toBe("loading");
    actor.send({ type: "SWITCH_TO", index: 1 });
    expect(
      active(actor.getSnapshot().context.battle).id,
      "the team changed after the move was committed",
    ).toBe("a");
  });
});
