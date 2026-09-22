/**
 * What reading a Sign carefully is worth.
 *
 * A Sign used to be a node you walked over — "the path is quiet here" — which made a
 * quarter of every route dead space. The question it has to answer is why anyone would
 * choose it at a fork, and the answer cannot be XP: levelling a creature at 12 takes ~380
 * XP and a whole run yields ~500 split three ways, so XP is a between-runs currency and
 * loses to a Camp every time you are standing there hurt.
 *
 * What is scarce in a run is measured: a fight costs ~0.31 of the team's health and the
 * whole route hands back ~0.32. So a Sign pays in the currency that is actually short —
 * health and satchel items — and it pays ONLY if the scene was understood. That makes it
 * the one node whose reward is contingent on reading, rather than a gate in front of one.
 *
 * The floor matters as much as the ceiling: a misread costs a little, never a creature and
 * never the run, and the reveal explains what the text implied either way. A wrong answer
 * is content, not punishment — that rule does not stop applying because this node has a map
 * pin instead of a health bar.
 */

import type { Encounter } from "@/content/itemSchema";

export type EncounterOutcomeKind = "good" | "neutral" | "cost";

export interface EncounterReward {
  /** Share of each creature's maximum health restored. */
  heal: number;
  /** Share of each creature's maximum health lost. Never enough to drop anyone. */
  harm: number;
  gold: number;
  /** A satchel item, when the read was good enough to earn one. */
  itemKey: string | null;
}

/**
 * Reading well is worth about a Camp; reading badly is worth a scratch.
 *
 * The good outcome is deliberately close to a Camp's value, because that is what it is
 * competing with at a fork. If it were worth less, the Sign would stay the node nobody
 * takes, and the passage content would stay unread.
 */
export const ENCOUNTER_REWARDS: Record<EncounterOutcomeKind, EncounterReward> = {
  good: { heal: 0.3, harm: 0, gold: 20, itemKey: "salve" },
  neutral: { heal: 0.08, harm: 0, gold: 8, itemKey: null },
  cost: { heal: 0, harm: 0.08, gold: 4, itemKey: null },
};

export interface EncounterResolution {
  kind: EncounterOutcomeKind;
  /** What happened, in the world. */
  result: string;
  /** What the scene implied, said plainly — shown whichever action was taken. */
  reveal: string;
  reward: EncounterReward;
  /** Feeds the adaptive engine: a good read is a correct read. */
  correct: boolean;
}

export function resolveEncounter(payload: Encounter, actionIndex: number): EncounterResolution {
  const action = payload.actions[actionIndex];
  if (!action) throw new Error(`no action ${actionIndex} on this encounter`);

  return {
    kind: action.outcome,
    result: action.result,
    reveal: payload.reveal,
    reward: ENCOUNTER_REWARDS[action.outcome],
    correct: action.outcome === "good",
  };
}

/**
 * Apply an outcome to the team's health.
 *
 * Harm can never drop a creature: a Sign that knocks someone out would make reading a
 * scene riskier than fighting, which is precisely backwards.
 */
export function applyEncounterHealth<T extends { id: string; hp: number; maxHp: number }>(
  team: readonly T[],
  reward: EncounterReward,
): T[] {
  return team.map((c) => {
    if (c.hp <= 0) return c;
    if (reward.heal > 0) {
      return { ...c, hp: Math.min(c.maxHp, c.hp + Math.round(c.maxHp * reward.heal)) };
    }
    if (reward.harm > 0) {
      return { ...c, hp: Math.max(1, c.hp - Math.round(c.maxHp * reward.harm)) };
    }
    return c;
  });
}
