/**
 * Node types on a zone run.
 *
 * A zone used to be a door to a fight. Now it is a branching route of ~10 nodes you can
 * see ahead of you, so choosing where to go is a decision made before any question
 * appears — the same principle as picking a spell before the question loads.
 *
 * THE WEIGHTS ARE A BUDGET, not a flavour dial. Measured with `npm run sim:run`: at the
 * original weights a route held 8.8 fights and 1.2 Camps, which is ~96 questions — nearly
 * twice the one-sitting target of 40-60 — and nowhere near enough healing to survive damage
 * carrying between nodes. A struggling reader finished 5% of runs. Fights came down and
 * Camps went up until a route was a sitting rather than an expedition.
 *
 * Signs were briefly pushed to 24 during that rebalance, which was a mistake worth naming:
 * at the time a Sign did nothing at all, so a quarter of every route was dead space and
 * runs were survivable partly because they were padded. Now that reading one pays — see
 * engine/encounter.ts — the share is back near where it started, and the measured effect of
 * moving it between 15 and 24 is about three points of completion either way.
 */

import { rollConsumable } from "./consumables";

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
    kind: "battle", label: "Encounter", glyph: "⚔", weight: 30,
    blurb: "Something is in the way.", color: "#94a3b8",
  },
  elite: {
    kind: "elite", label: "Elite", glyph: "☠", weight: 6,
    blurb: "Something big. Better rewards, better catch odds.", color: "#f87171",
  },
  rest: {
    kind: "rest", label: "Camp", glyph: "✦", weight: 26,
    blurb: "Patch up, or train one creature.", color: "#4ade80",
  },
  cache: {
    kind: "cache", label: "Cache", glyph: "◆", weight: 18,
    blurb: "Somebody left something behind.", color: "#fbbf24",
  },
  encounter: {
    kind: "encounter", label: "Sign", glyph: "❖", weight: 18,
    blurb: "Read it carefully.", color: "#a78bfa",
  },
  boss: {
    kind: "boss", label: "Warden", glyph: "✹", weight: 0,
    blurb: "The thing this place is built around.", color: "#f59e0b",
  },
};

/**
 * How much a Camp heals, as a share of each creature's maximum. Revives the fallen too.
 *
 * Raised from 0.6 once runs were measured: a route handed back only 0.28 team-healths
 * against roughly six fights costing 0.46 each, so it could not be finished. Note that
 * raising this alone did almost nothing — the binding constraint was REACHING a Camp, not
 * its size, which is why the weight above went up as well.
 */
export const REST_HEAL_FRACTION = 0.85;

/** XP poured into one creature instead of healing. */
export function restTrainXp(playerLevel: number): number {
  return 30 + playerLevel * 6;
}

export interface CacheReward {
  gold: number;
  /** Raises the catch chance of the next battle in this run. */
  lure: boolean;
  /** Something for the satchel, most of the time. */
  itemKey: string | null;
}

export function cacheReward(playerLevel: number, rng: () => number = Math.random): CacheReward {
  const gold = Math.round((18 + playerLevel * 4) * (0.7 + rng() * 0.6));
  // Most Caches carry something to use. A Cache that is only ever gold is a node you stop
  // reading the name of, and the route decision goes with it.
  const itemKey = rng() < 0.7 ? rollConsumable(rng).key : null;
  return { gold, lure: rng() < 0.3, itemKey };
}

/** A lure makes the next catch meaningfully likelier, but never a certainty. */
export const LURE_CATCH_BONUS = 0.18;
