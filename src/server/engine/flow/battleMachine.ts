/**
 * The battle flow, as an XState v5 statechart.
 *
 * Why a statechart rather than the hand-rolled reducer it replaces:
 *
 *  1. `@xstate/graph` can walk every reachable state and transition, so "is there a state
 *     this machine can enter and never leave?" becomes a proof instead of forty random
 *     seeds and a hope. The catch soft-lock that shipped would have been found by graph
 *     exploration without anyone playing a fight.
 *  2. Runs nest four levels deep — run > node > battle > turn — and hierarchical states
 *     are the tool for that. Hand-rolling that nesting gets ugly fast.
 *  3. `after` gives the animation beats declaratively, with a swappable clock, so turn
 *     pacing is testable without waiting in real time.
 *
 * DESIGN NOTE: the async boundary (loading a question, grading, persisting) is modelled
 * as EVENTS, not invoked actors. That keeps the machine wholly event-driven and therefore
 * exhaustively explorable, which is the reason we adopted XState in the first place.
 * React performs the I/O and sends the result back in.
 *
 * The pure engine — Elo, selection, damage, the turn timeline — deliberately stays out of
 * here. Those are functions and data transforms, not states.
 */

import { assign, setup, type ActorRefFrom } from "xstate";
import {
  canSwitchTo, chooseSpell, resolveAnswer, setTarget, switchTo, useItem, type BattleState,
} from "../battle";
import { turnTimeline, type TurnFrame } from "../turnTimeline";
import { spellFor } from "@/content/spells";
import type { PresentedItem } from "@/content/itemSchema";
import type { GradedAnswer, Rewards } from "./types";

export interface BattleContext {
  battle: BattleState;
  /**
   * The pack as it was at the start. Catching removes creatures from `battle.enemies`,
   * so by the end of a fully-caught pack there is nothing left to compute rewards from.
   */
  packFaced: BattleState["enemies"];
  seenItemIds: string[];
  bestStreak: number;

  /** The move awaiting a question. */
  spellKey: string | null;
  question: PresentedItem | null;
  askedAt: number;
  /** Distractor removed after the first miss; also marks "this is a retry". */
  eliminated: number | null;
  teach: string | null;

  chosenIndex: number | null;
  result: GradedAnswer | null;

  frames: TurnFrame[];
  cursor: number;
  /** The engine's authoritative post-turn state, applied when the animation ends. */
  resolved: BattleState | null;

  outcome: NonNullable<BattleState["outcome"]> | null;
  rewards: Rewards | null;
  speedScale: number;
}

export type BattleMachineEvent =
  | { type: "CHOOSE_SPELL"; spellKey: string }
  | { type: "SET_TARGET"; index: number }
  | { type: "SWITCH_TO"; index: number }
  | {
      type: "USE_ITEM";
      item: { key: string; name: string; heal: number; target: "one" | "party" };
      targetCreatureId?: string;
    }
  | { type: "QUESTION_LOADED"; question: PresentedItem | null; now: number }
  | { type: "ANSWER"; choiceIndex: number; now: number }
  | { type: "ANSWER_GRADED"; result: GradedAnswer }
  | { type: "SKIP" }
  | { type: "CONTINUE" }
  | { type: "OUTCOME_PERSISTED"; rewards: Rewards };

export interface BattleInput {
  battle: BattleState;
  /** Injected so catch outcomes are deterministic in tests. */
  rng?: () => number;
  /**
   * Multiplier on every animation beat. Carried in context rather than read from a
   * client-side setting so the machine stays pure and its pacing stays assertable.
   */
  speedScale?: number;
}

let injectedRng: () => number = Math.random;

/** Swap the RNG the machine resolves catches with. Tests use a seeded one. */
export function setBattleRng(rng: () => number) {
  injectedRng = rng;
}

const currentFrame = (ctx: BattleContext): TurnFrame | undefined => ctx.frames[ctx.cursor];

export const battleMachine = setup({
  types: {
    context: {} as BattleContext,
    events: {} as BattleMachineEvent,
    input: {} as BattleInput,
  },

  guards: {
    /** The zone had nothing left to ask. */
    noQuestion: (_, params: { question: PresentedItem | null }) => params.question === null,
    /** First miss — the engine asks for a retry rather than resolving the turn. */
    needsRetry: ({ context }) => context.battle.phase === "after-hint",
    hasFramesLeft: ({ context }) => context.cursor + 1 < context.frames.length,
    battleOver: ({ context }) => context.resolved?.outcome != null,
    /** Guards against a stale click on an option that was struck through. */
    notEliminated: ({ context }, params: { choiceIndex: number }) =>
      params.choiceIndex !== context.eliminated,
    affordable: ({ context }, params: { spellKey: string }) => {
      try {
        chooseSpell(context.battle, params.spellKey);
        return true;
      } catch {
        return false;
      }
    },
  },

  delays: {
    /** Each animation frame holds for its own duration, scaled by the speed setting. */
    frameHold: ({ context }) =>
      Math.round((currentFrame(context)?.holdMs ?? 0) * context.speedScale),
  },
}).createMachine({
  id: "battle",
  initial: "choosing",

  context: ({ input }): BattleContext => {
    if (input.rng) injectedRng = input.rng;
    return {
      battle: input.battle,
      packFaced: input.battle.enemies,
      seenItemIds: [],
      bestStreak: 0,
      spellKey: null,
      question: null,
      askedAt: 0,
      eliminated: null,
      teach: null,
      chosenIndex: null,
      result: null,
      frames: [],
      cursor: 0,
      resolved: null,
      outcome: null,
      rewards: null,
      speedScale: input.speedScale ?? 1,
    };
  },

  states: {
    // ---- pick a move; this is the decision, and it happens before any question --------
    choosing: {
      entry: assign({
        question: null,
        result: null,
        chosenIndex: null,
        eliminated: null,
        teach: null,
        frames: [],
        cursor: 0,
      }),
      on: {
        // Aiming is free and reversible — it is a decision, not a commitment, so it
        // must not cost a turn or lock anything in.
        SET_TARGET: {
          actions: assign({
            battle: ({ context, event }) => setTarget(context.battle, event.index),
          }),
        },
        // Same reasoning as aiming: free, reversible, and only before the question.
        SWITCH_TO: {
          guard: ({ context, event }) => canSwitchTo(context.battle, event.index),
          actions: assign({
            battle: ({ context, event }) => switchTo(context.battle, event.index),
          }),
        },
        /**
         * Using an item resolves a whole turn on its own — no question is asked, which is
         * the point of carrying one. It still costs the turn: the pack swings afterwards.
         */
        USE_ITEM: {
          target: "animating",
          actions: assign(({ context, event }) => {
            const before = context.battle;
            const turn = useItem(before, event.item, event.targetCreatureId);
            const frames = turnTimeline(before, turn.state, turn.events, null, event.item.name);
            return {
              spellKey: null,
              frames,
              cursor: 0,
              resolved: turn.state,
              battle: frames[0]?.state ?? turn.state,
            };
          }),
        },
        CHOOSE_SPELL: {
          guard: { type: "affordable", params: ({ event }) => ({ spellKey: event.spellKey }) },
          target: "loading",
          actions: assign({
            spellKey: ({ event }) => event.spellKey,
            battle: ({ context, event }) => chooseSpell(context.battle, event.spellKey),
          }),
        },
      },
    },

    loading: {
      on: {
        QUESTION_LOADED: [
          {
            guard: { type: "noQuestion", params: ({ event }) => ({ question: event.question }) },
            target: "exhausted",
          },
          {
            target: "asking",
            actions: assign({
              question: ({ event }) => event.question,
              askedAt: ({ event }) => event.now,
            }),
          },
        ],
      },
    },

    // ---- the question. Nothing animates while this is up. ----------------------------
    asking: {
      on: {
        ANSWER: {
          guard: { type: "notEliminated", params: ({ event }) => ({ choiceIndex: event.choiceIndex }) },
          target: "grading",
          actions: assign({ chosenIndex: ({ event }) => event.choiceIndex }),
        },
      },
    },

    grading: {
      on: {
        ANSWER_GRADED: [
          // A first miss costs the streak and nothing else: reteach, remove a
          // distractor, hand control straight back. The no-punishment-spiral contract.
          {
            target: "asking",
            actions: assign(({ context, event }) => {
              const turn = resolveAnswer(context.battle, {
                correct: event.result.correct,
                msElapsed: 0,
                isPassageItem: context.question?.passage != null,
                rng: injectedRng,
              });
              return {
                battle: turn.state,
                result: event.result,
                // Strike out what he ACTUALLY picked, not the distractor the item's author
                // nominated. Using the authored `hintEliminates` left the answer he had
                // just been told was wrong sitting on screen looking as good as the rest —
                // and, because only the struck option is refused, he could pick it a second
                // time and spend the retry on a choice already known to be wrong.
                eliminated: context.chosenIndex ?? event.result.hintEliminates,
                teach: event.result.teach,
                // No speed bonus on a retry.
                askedAt: Number.MAX_SAFE_INTEGER,
              };
            }),
            guard: ({ context, event }) =>
              resolveAnswer(context.battle, {
                correct: event.result.correct,
                msElapsed: 0,
                isPassageItem: context.question?.passage != null,
                rng: () => 1,
              }).state.phase === "after-hint",
          },
          {
            target: "animating",
            actions: assign(({ context, event }) => {
              const before = context.battle;
              const turn = resolveAnswer(before, {
                correct: event.result.correct,
                msElapsed: 0,
                isPassageItem: context.question?.passage != null,
                rng: injectedRng,
              });
              const frames = turnTimeline(
                before, turn.state, turn.events, spellFor(context.spellKey!),
              );
              return {
                result: event.result,
                frames,
                cursor: 0,
                resolved: turn.state,
                battle: frames[0]?.state ?? turn.state,
                seenItemIds: [...context.seenItemIds, context.question!.itemId],
                bestStreak: Math.max(context.bestStreak, turn.state.streak),
              };
            }),
          },
        ],
      },
    },

    // ---- play the turn out, one beat at a time ---------------------------------------
    animating: {
      always: [{ guard: ({ context }) => context.frames.length === 0, target: "settling" }],
      after: {
        frameHold: [
          {
            guard: "hasFramesLeft",
            target: "animating",
            reenter: true,
            actions: assign({
              cursor: ({ context }) => context.cursor + 1,
              battle: ({ context }) => context.frames[context.cursor + 1]?.state ?? context.battle,
            }),
          },
          { target: "settling" },
        ],
      },
      on: {
        // Skipping jumps to the end of the turn rather than abandoning it, so state can
        // never be left half-applied.
        SKIP: { target: "settling" },
      },
    },

    /** A transient state that applies the engine's result and routes on the outcome. */
    settling: {
      entry: assign({
        battle: ({ context }) => context.resolved ?? context.battle,
        outcome: ({ context }) => context.resolved?.outcome ?? null,
      }),
      always: [
        { guard: "battleOver", target: "persisting" },
        { target: "reviewing" },
      ],
    },

    reviewing: {
      on: { CONTINUE: { target: "choosing" } },
    },

    persisting: {
      on: {
        OUTCOME_PERSISTED: {
          target: "finished",
          actions: assign({ rewards: ({ event }) => event.rewards }),
        },
      },
    },

    finished: { type: "final" },
    exhausted: { type: "final" },
  },
});

export type BattleActor = ActorRefFrom<typeof battleMachine>;
