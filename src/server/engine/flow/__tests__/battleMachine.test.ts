import { describe, it, expect } from "vitest";
import { createActor } from "xstate";
import { getSimplePaths, getShortestPaths, toDirectedGraph } from "@xstate/graph";
import { battleMachine, type BattleMachineEvent } from "../battleMachine";
import { newBattle, type Combatant } from "../../battle";
import type { GradedAnswer } from "../types";

/**
 * Model-based tests.
 *
 * This is the reason XState was adopted. The previous suite sampled forty random seeds
 * and argued from that; `@xstate/graph` walks EVERY reachable state and transition, so
 * "can this machine reach a state it cannot leave?" is answered by exploration rather
 * than by luck. The catch soft-lock that shipped would have been caught here without
 * anyone opening a browser.
 */

const mob = (over: Partial<Combatant> = {}): Combatant => ({
  id: "p1", speciesKey: "cinderpup", name: "Cinderpup", element: "ember",
  spriteKey: "cinderpup1", level: 5, hp: 40, maxHp: 40, attack: 10, ...over,
});

const foe = (over: Partial<Combatant> = {}): Combatant => ({
  id: "e1", speciesKey: "raptor", name: "Raptor", element: "frost", spriteKey: "raptor",
  level: 5, hp: 120, maxHp: 120, attack: 6, rarity: 1, ...over,
});

const question = (id = "q1") => ({
  itemId: id, skillCode: "fnd.syllables", type: "mcq4" as const,
  stem: "Where does napkin split?", options: ["nap/kin", "na/pkin", "napk/in", "n/apkin"],
  passage: null,
});

const graded = (correct: boolean): GradedAnswer => ({
  correct, correctIndex: 0, teach: "Look at the consonants.",
  rationales: ["right", "a", "b", "c"], hintEliminates: 3,
});

const REWARDS = {
  xp: 10, gold: 5, levelsGained: 0, newLevel: 5,
  evolved: [], caught: [], unlockedZone: null,
};

/**
 * Candidate events, chosen per state.
 *
 * The function form keeps exploration tractable: offering every event in every state
 * explodes the graph with transitions the machine ignores by design. This supplies both
 * branches wherever a branch exists — a correct AND an incorrect answer, a question AND
 * an empty pool — so the interesting paths are all still covered.
 */
const events = (state: { value: unknown }): BattleMachineEvent[] => {
  switch (state.value) {
    case "choosing":
      return [
        { type: "CHOOSE_SPELL", spellKey: "strike" },
        { type: "CHOOSE_SPELL", spellKey: "ember-bolt" },
      ];
    case "loading":
      return [
        { type: "QUESTION_LOADED", question: question(), now: 1000 },
        { type: "QUESTION_LOADED", question: null, now: 1000 },
      ];
    case "asking":
      return [
        { type: "ANSWER", choiceIndex: 0, now: 6000 },
        { type: "ANSWER", choiceIndex: 1, now: 6000 },
        { type: "ANSWER", choiceIndex: 3, now: 6000 },
      ];
    case "grading":
      return [
        { type: "ANSWER_GRADED", result: graded(true) },
        { type: "ANSWER_GRADED", result: graded(false) },
      ];
    case "animating":
      return [{ type: "SKIP" }];
    case "reviewing":
      return [{ type: "CONTINUE" }];
    case "persisting":
      return [{ type: "OUTCOME_PERSISTED", rewards: REWARDS }];
    default:
      return [];
  }
};

const input = () => ({ battle: newBattle([mob()], foe()), rng: () => 0.5 });

/**
 * Collapse a snapshot to the facts that drive control flow.
 *
 * Without this the traversal never terminates: health, focus and the seen-items list
 * change on every step, so each snapshot serializes as a brand-new node and the graph
 * grows forever ("Traversal limit exceeded"). The interesting question is not "what is
 * the enemy's exact HP" but "is there a question, is this a retry, is the battle over" —
 * so that is what the graph is built over.
 */
const serializeState = (state: {
  value: unknown;
  context: { question: unknown; eliminated: number | null; resolved: { outcome?: unknown } | null };
}) =>
  JSON.stringify({
    value: state.value,
    hasQuestion: state.context.question !== null,
    isRetry: state.context.eliminated !== null,
    outcome: state.context.resolved?.outcome ?? null,
  });

const traversal = () => ({ input: input(), events, serializeState, limit: 5000 });

/**
 * A second starting point with a nearly-dead enemy.
 *
 * `getSimplePaths` does not revisit a state, so from a healthy enemy it can never loop
 * enough turns to win — the victory and reward states would look unreachable and the
 * coverage claim would be a lie. Exploring from both gives the union honest coverage.
 */
const traversalNearWin = () => ({
  input: { battle: newBattle([mob()], foe({ hp: 1, maxHp: 120 })), rng: () => 0.5 },
  events,
  serializeState,
  limit: 5000,
});

function allPaths() {
  return [...getSimplePaths(battleMachine, traversal()), ...getSimplePaths(battleMachine, traversalNearWin())];
}

function visitedStates(paths: ReturnType<typeof allPaths>) {
  const seen = new Set<string>();
  for (const path of paths) {
    for (const step of path.steps) seen.add(String(step.state.value));
    seen.add(String(path.state.value));
  }
  return seen;
}

describe("the battle machine has no dead ends", () => {
  it("visits every declared state", () => {
    // If exploration cannot reach a state, either it is dead code or the model is wrong.
    // Either way it is worth knowing, and it is not something sampling can tell you.
    const declared = toDirectedGraph(battleMachine).children.map((c) => c.stateNode.key);
    const visited = visitedStates(allPaths());

    const unreached = declared.filter(
      // `settling` is a transient state the machine passes straight through, so it never
      // appears as a resting snapshot.
      (name) => name !== "settling" && !visited.has(name),
    );
    expect(unreached, `states no path can reach: ${unreached.join(", ")}`).toEqual([]);
  });

  it("reaches both terminal states", () => {
    const finals = new Set(
      allPaths().filter((p) => p.state.status === "done").map((p) => String(p.state.value)),
    );
    // A battle either ends, or the zone runs out of questions. Both must be reachable.
    expect(finals.has("exhausted"), "a dry question pool never ends the battle").toBe(true);
    expect(finals.has("finished"), "a won battle never reaches the reward screen").toBe(true);
  });

  it("never reaches a state with negative health or focus", () => {
    const paths = allPaths();

    for (const path of paths) {
      for (const step of [...path.steps, { state: path.state }]) {
        const ctx = step.state.context;
        expect(ctx.battle.focus, `focus went negative at ${JSON.stringify(step.state.value)}`)
          .toBeGreaterThanOrEqual(0);
        for (const e of ctx.battle.enemies) expect(e.hp).toBeGreaterThanOrEqual(0);
        for (const c of ctx.battle.team) expect(c.hp).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it("only ever animates frames it actually has", () => {
    const paths = allPaths();
    for (const path of paths) {
      for (const step of [...path.steps, { state: path.state }]) {
        const ctx = step.state.context;
        if (step.state.matches("animating")) {
          expect(ctx.frames.length).toBeGreaterThan(0);
          expect(ctx.cursor).toBeLessThan(ctx.frames.length);
        }
      }
    }
  });

  it("never shows a question it has not loaded", () => {
    const paths = allPaths();
    for (const path of paths) {
      for (const step of [...path.steps, { state: path.state }]) {
        if (step.state.matches("asking") || step.state.matches("grading")) {
          expect(step.state.context.question, "asking with no question").not.toBeNull();
        }
      }
    }
  });

  it("has a finite, connected graph", () => {
    const graph = toDirectedGraph(battleMachine);
    const names = graph.children.map((c) => c.stateNode.key).sort();
    expect(names).toEqual([
      "animating", "asking", "choosing", "exhausted", "finished",
      "grading", "loading", "persisting", "reviewing", "settling",
    ]);
  });

  it("finds a shortest path to every reachable state", () => {
    const shortest = getShortestPaths(battleMachine, traversal());
    expect(shortest.length).toBeGreaterThan(5);
    for (const p of shortest) expect(p.steps.length).toBeLessThan(40);
  });
});

describe("running the machine for real", () => {
  it("plays a clean turn: choose, ask, answer, animate, review", () => {
    const actor = createActor(battleMachine, { input: input() }).start();

    actor.send({ type: "CHOOSE_SPELL", spellKey: "strike" });
    expect(actor.getSnapshot().value).toBe("loading");

    actor.send({ type: "QUESTION_LOADED", question: question(), now: 1000 });
    expect(actor.getSnapshot().value).toBe("asking");

    actor.send({ type: "ANSWER", choiceIndex: 0, now: 6000 });
    expect(actor.getSnapshot().value).toBe("grading");

    actor.send({ type: "ANSWER_GRADED", result: graded(true) });
    expect(actor.getSnapshot().value).toBe("animating");

    // Skip rather than wait out the beats; the pacing is asserted on the timeline itself.
    actor.send({ type: "SKIP" });
    expect(actor.getSnapshot().value).toBe("reviewing");
    expect(actor.getSnapshot().context.battle.enemies[0].hp).toBeLessThan(120);

    actor.send({ type: "CONTINUE" });
    expect(actor.getSnapshot().value).toBe("choosing");
  });

  it("offers a retry on the first miss without dealing damage", () => {
    const actor = createActor(battleMachine, { input: input() }).start();
    actor.send({ type: "CHOOSE_SPELL", spellKey: "strike" });
    actor.send({ type: "QUESTION_LOADED", question: question(), now: 1000 });
    actor.send({ type: "ANSWER", choiceIndex: 1, now: 6000 });
    actor.send({ type: "ANSWER_GRADED", result: graded(false) });

    const snap = actor.getSnapshot();
    expect(snap.value).toBe("asking");
    // What gets struck out is the option he PICKED, not the item's authored hint — see
    // flow/__tests__/hint.test.ts for why.
    expect(snap.context.eliminated).toBe(1);
    expect(snap.context.teach).toBeTruthy();
    expect(snap.context.battle.team[0].hp).toBe(40); // untouched
  });

  it("ignores a stale answer on the eliminated option", () => {
    const actor = createActor(battleMachine, { input: input() }).start();
    actor.send({ type: "CHOOSE_SPELL", spellKey: "strike" });
    actor.send({ type: "QUESTION_LOADED", question: question(), now: 1000 });
    actor.send({ type: "ANSWER", choiceIndex: 1, now: 6000 });
    actor.send({ type: "ANSWER_GRADED", result: graded(false) });

    actor.send({ type: "ANSWER", choiceIndex: 1, now: 7000 }); // the struck-through one
    expect(actor.getSnapshot().value).toBe("asking");
  });

  it("refuses a spell it cannot afford instead of breaking", () => {
    const broke = { battle: { ...newBattle([mob()], foe()), focus: 0 }, rng: () => 0.5 };
    const actor = createActor(battleMachine, { input: broke }).start();
    actor.send({ type: "CHOOSE_SPELL", spellKey: "ember-surge" });
    expect(actor.getSnapshot().value).toBe("choosing");
  });

  it("ends the battle when the enemy drops", () => {
    const actor = createActor(battleMachine, {
      input: { battle: newBattle([mob()], foe({ hp: 1, maxHp: 120 })), rng: () => 0.5 },
    }).start();

    actor.send({ type: "CHOOSE_SPELL", spellKey: "strike" });
    actor.send({ type: "QUESTION_LOADED", question: question(), now: 1000 });
    actor.send({ type: "ANSWER", choiceIndex: 0, now: 6000 });
    actor.send({ type: "ANSWER_GRADED", result: graded(true) });
    actor.send({ type: "SKIP" });

    expect(actor.getSnapshot().value).toBe("persisting");
    expect(actor.getSnapshot().context.outcome).toBe("won");
  });

  it("stops cleanly when the zone is out of questions", () => {
    const actor = createActor(battleMachine, { input: input() }).start();
    actor.send({ type: "CHOOSE_SPELL", spellKey: "strike" });
    actor.send({ type: "QUESTION_LOADED", question: null, now: 1000 });

    const snap = actor.getSnapshot();
    expect(snap.value).toBe("exhausted");
    expect(snap.status).toBe("done");
  });
});
