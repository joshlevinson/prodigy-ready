import { describe, it, expect } from "vitest";
import { createActor } from "xstate";
import { battleMachine } from "../battleMachine";
import { newBattle, type Combatant } from "../../battle";
import type { GradedAnswer } from "../types";

/**
 * What gets struck out after a first miss.
 *
 * Reported: "I incorrectly picked 'a show that is watched', but the second answer got
 * crossed out." The item carries an authored `hintEliminates`, and the machine used that
 * regardless of what the player actually chose — so the answer he had just been told was
 * wrong stayed on screen looking every bit as plausible as the rest, and he could pick it
 * again and spend the retry on a choice already known to be wrong.
 */

const mob = (): Combatant => ({
  id: "p1", speciesKey: "cinderpup", name: "Cinderpup", element: "ember",
  spriteKey: "cinderpup1", level: 5, hp: 40, maxHp: 40, attack: 10,
});

const foe = (): Combatant => ({
  id: "e1", speciesKey: "raptor", name: "Raptor", element: "frost", spriteKey: "raptor",
  level: 5, hp: 200, maxHp: 200, attack: 2, rarity: 1,
});

const question = {
  itemId: "i1",
  skillCode: "vocab.context",
  type: "mcq4" as const,
  stem: "What does 'view' mean here?",
  options: [
    "a show that is watched",
    "a person who watches",
    "a time when people watch",
    "a single act of watching",
  ],
  passage: null,
};

/** The authored hint points at option 1; the player is going to pick option 0. */
const graded: GradedAnswer = {
  correct: false,
  correctIndex: 3,
  teach: "Look at what is being counted.",
  rationales: ["r0", "r1", "r2", "r3"],
  hintEliminates: 1,
};

function missWith(choiceIndex: number) {
  const actor = createActor(battleMachine, { input: { battle: newBattle([mob()], [foe()]) } });
  actor.start();
  actor.send({ type: "CHOOSE_SPELL", spellKey: "strike" });
  actor.send({ type: "QUESTION_LOADED", question, now: 0 });
  actor.send({ type: "ANSWER", choiceIndex, now: 1000 });
  actor.send({ type: "ANSWER_GRADED", result: graded });
  return actor.getSnapshot();
}

describe("the first miss", () => {
  it("strikes out the answer the player actually chose", () => {
    const snap = missWith(0);
    expect(snap.context.eliminated, "struck an option the player never picked").toBe(0);
  });

  it("follows the player's choice rather than the item's authored hint", () => {
    // Whichever distractor he picks is the one that gets crossed out.
    expect(missWith(0).context.eliminated).toBe(0);
    expect(missWith(2).context.eliminated).toBe(2);
  });

  it("never strikes the correct answer", () => {
    for (const pick of [0, 1, 2]) {
      expect(missWith(pick).context.eliminated).not.toBe(graded.correctIndex);
    }
  });

  it("hands control back rather than resolving the turn", () => {
    const snap = missWith(0);
    expect(snap.value).toBe("asking");
    expect(snap.context.teach).toBe(graded.teach);
  });

  it("costs no health — a first miss is content, not punishment", () => {
    const snap = missWith(0);
    expect(snap.context.battle.team[0].hp).toBe(40);
  });

  it("refuses the struck answer if it is picked again", () => {
    const actor = createActor(battleMachine, { input: { battle: newBattle([mob()], [foe()]) } });
    actor.start();
    actor.send({ type: "CHOOSE_SPELL", spellKey: "strike" });
    actor.send({ type: "QUESTION_LOADED", question, now: 0 });
    actor.send({ type: "ANSWER", choiceIndex: 0, now: 1000 });
    actor.send({ type: "ANSWER_GRADED", result: graded });

    actor.send({ type: "ANSWER", choiceIndex: 0, now: 2000 });
    expect(
      actor.getSnapshot().value,
      "the retry was spent on an answer already known to be wrong",
    ).toBe("asking");
  });
});
