/**
 * Things you carry and use up.
 *
 * Found in Caches along a run, spent in a battle. Using one costs the turn — the pack still
 * takes its swing — but asks no question, which is the whole point of carrying them: when a
 * run has gone badly and reading is going badly with it, a satchel is a way out that does
 * not require getting one more answer right.
 *
 * That is also why they are scarce. A bottomless supply would be a way to stop reading.
 */

export type ConsumableTarget = "one" | "party";

export interface Consumable {
  key: string;
  name: string;
  /** Share of the target's MAXIMUM health restored, so it keeps its value as levels rise. */
  heal: number;
  target: ConsumableTarget;
  blurb: string;
  /** Relative chance of being the item a Cache yields. */
  weight: number;
}

export const CONSUMABLES: Consumable[] = [
  {
    key: "salve",
    name: "Salve",
    heal: 0.45,
    target: "one",
    blurb: "Patches up a single creature, and does it properly.",
    weight: 6,
  },
  {
    key: "tonic",
    name: "Tonic",
    heal: 0.3,
    target: "party",
    blurb: "A mouthful each. Everyone stands up a little straighter.",
    weight: 3,
  },
];

export const CONSUMABLE_BY_KEY = new Map(CONSUMABLES.map((c) => [c.key, c]));

export function consumableFor(key: string): Consumable {
  const c = CONSUMABLE_BY_KEY.get(key);
  if (!c) throw new Error(`unknown consumable: ${key}`);
  return c;
}

/** What a Cache hands over, weighted so the single-target salve is the common find. */
export function rollConsumable(rng: () => number = Math.random): Consumable {
  const total = CONSUMABLES.reduce((sum, c) => sum + c.weight, 0);
  let roll = rng() * total;
  for (const c of CONSUMABLES) {
    roll -= c.weight;
    if (roll <= 0) return c;
  }
  return CONSUMABLES[CONSUMABLES.length - 1];
}

/** What the player is carrying: item key -> how many. */
export type Satchel = Record<string, number>;

export function countOf(satchel: Satchel, key: string): number {
  return Math.max(0, satchel[key] ?? 0);
}

export function hasAny(satchel: Satchel): boolean {
  return CONSUMABLES.some((c) => countOf(satchel, c.key) > 0);
}
