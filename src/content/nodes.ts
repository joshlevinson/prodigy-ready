/**
 * Node types on a zone run.
 *
 * A zone used to be a door to a fight. Now it is a branching route of ~10 nodes you can
 * see ahead of you, so choosing where to go is a decision made before any question
 * appears — the same principle as picking a spell before the question loads.
 */

export type NodeKind = "battle" | "elite" | "rest" | "cache" | "encounter" | "boss";

export interface NodeMeta {
  kind: NodeKind;
  label: string;
  glyph: string;
  blurb: string;
  color: string;
  /** Relative frequency when filling a column. Boss is placed explicitly. */
  weight: number;
}

export const NODE_META: Record<NodeKind, NodeMeta> = {
  battle: {
    kind: "battle", label: "Encounter", glyph: "⚔", weight: 42,
    blurb: "Something is in the way.", color: "#94a3b8",
  },
  elite: {
    kind: "elite", label: "Elite", glyph: "☠", weight: 8,
    blurb: "Something big. Better rewards, better catch odds.", color: "#f87171",
  },
  rest: {
    kind: "rest", label: "Camp", glyph: "✦", weight: 12,
    blurb: "Patch up, or train one creature.", color: "#4ade80",
  },
  cache: {
    kind: "cache", label: "Cache", glyph: "◆", weight: 15,
    blurb: "Somebody left something behind.", color: "#fbbf24",
  },
  encounter: {
    kind: "encounter", label: "Sign", glyph: "❖", weight: 15,
    blurb: "Read it carefully.", color: "#a78bfa",
  },
  boss: {
    kind: "boss", label: "Warden", glyph: "✹", weight: 0,
    blurb: "The thing this place is built around.", color: "#f59e0b",
  },
};

/** How much a Camp heals, as a share of each creature's maximum. */
export const REST_HEAL_FRACTION = 0.6;

/** XP poured into one creature instead of healing. */
export function restTrainXp(playerLevel: number): number {
  return 30 + playerLevel * 6;
}

export interface CacheReward {
  gold: number;
  /** Raises the catch chance of the next battle in this run. */
  lure: boolean;
}

export function cacheReward(playerLevel: number, rng: () => number = Math.random): CacheReward {
  const gold = Math.round((18 + playerLevel * 4) * (0.7 + rng() * 0.6));
  return { gold, lure: rng() < 0.3 };
}

/** A lure makes the next catch meaningfully likelier, but never a certainty. */
export const LURE_CATCH_BONUS = 0.18;
