/**
 * The shapes the battle flow is built from.
 *
 * Nothing here imports React, Prisma, or anything that touches the world. The flow is a
 * pure function of (state, event) -> (state, effects); effects are *descriptions* of I/O
 * that somebody else performs. React performs them against the real API; tests perform
 * them against fakes, instantly and deterministically.
 */

import type { PresentedItem } from "@/content/itemSchema";
import type { BattleState } from "../battle";
import type { TurnFrame } from "../turnTimeline";

/** What grading an answer tells us. Mirrors the API response, minus the transport. */
export interface GradedAnswer {
  correct: boolean;
  correctIndex: number;
  teach: string;
  rationales: string[];
  hintEliminates: number;
}

export interface Rewards {
  xp: number;
  gold: number;
  levelsGained: number;
  newLevel: number;
  evolved: Array<{ creatureId: string; name: string; stage: number }>;
  /** A pack can yield more than one catch in a single battle. */
  caught: Array<{ id: string; name: string; speciesKey: string }>;
  unlockedZone: string | null;
}

/**
 * Where the battle screen is. Every branch carries exactly the data that phase needs, so
 * the component cannot render a question it does not have or animate frames that don't
 * exist — states that were previously reachable by setting the wrong `screen` string.
 */
export type BattlePhase =
  | { kind: "choosing" }
  | { kind: "loading"; spellKey: string }
  | {
      kind: "asking";
      spellKey: string;
      question: PresentedItem;
      askedAt: number;
      /** Set once the first miss has removed a distractor. */
      eliminated: number | null;
      /** The reteach line, shown alongside the eliminated option. */
      teach: string | null;
    }
  | { kind: "grading"; spellKey: string; question: PresentedItem; choiceIndex: number; afterHint: boolean }
  | {
      kind: "animating";
      frames: TurnFrame[];
      cursor: number;
      question: PresentedItem;
      result: GradedAnswer;
      chosenIndex: number;
      resolved: BattleState;
    }
  | {
      kind: "reviewing";
      question: PresentedItem;
      result: GradedAnswer;
      chosenIndex: number;
    }
  | { kind: "persisting"; outcome: NonNullable<BattleState["outcome"]> }
  | { kind: "finished"; outcome: NonNullable<BattleState["outcome"]>; rewards: Rewards | null }
  /** The zone has no questions left that this battle hasn't used. */
  | { kind: "exhausted" };

export interface BattleFlow {
  battle: BattleState;
  phase: BattlePhase;
  /** Items used this battle. A preference, not a constraint — see nextQuestion. */
  seenItemIds: string[];
  bestStreak: number;
}

export type BattleEvent =
  | { type: "choose-spell"; spellKey: string }
  | { type: "question-loaded"; question: PresentedItem | null; now: number }
  | { type: "answer"; choiceIndex: number; now: number }
  | { type: "answer-graded"; result: GradedAnswer }
  | { type: "frame-advance" }
  | { type: "skip-animation" }
  | { type: "continue" }
  | { type: "outcome-persisted"; rewards: Rewards };

export type Effect =
  | { type: "load-question"; exclude: string[] }
  | {
      type: "grade";
      itemId: string;
      choiceIndex: number;
      msElapsed: number;
      afterHint: boolean;
    }
  | {
      type: "persist-outcome";
      outcome: NonNullable<BattleState["outcome"]>;
      teamHp: Record<string, number>;
      bestStreak: number;
    }
  /** Hold for this frame's duration, then send `frame-advance`. */
  | { type: "hold"; ms: number; frame: TurnFrame };

export interface Step {
  flow: BattleFlow;
  effects: Effect[];
}
