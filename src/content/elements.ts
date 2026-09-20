/**
 * The five elements and the type chart.
 *
 * This is the layer that turns the quiz back into a game. Answering correctly is necessary
 * but no longer sufficient: a correct answer cast with the wrong element does a quarter of
 * the damage of one cast with the right element. The reading gets you the shot; the choice
 * decides whether it lands hard.
 *
 * The cycle is deliberately a simple ring — every element beats exactly one and loses to
 * exactly one. A 13-year-old should be able to hold the whole chart in his head after two
 * fights, because this is meant to be a decision, not a memory test. Enemy elements are
 * always visible on screen for the same reason.
 */

export const ELEMENTS = ["ember", "frost", "ooze", "bone", "storm"] as const;
export type Element = (typeof ELEMENTS)[number];

/** Each element beats the next one in the ring. ember → frost → ooze → bone → storm → ember */
const BEATS: Record<Element, Element> = {
  ember: "frost", // fire melts ice
  frost: "ooze", // cold freezes slime solid
  ooze: "bone", // acid dissolves bone
  bone: "storm", // earth and bone ground the lightning
  storm: "ember", // rain puts the fire out
};

export const STRONG_MULTIPLIER = 2;
export const NEUTRAL_MULTIPLIER = 1;
export const WEAK_MULTIPLIER = 0.5;

export interface ElementMeta {
  key: Element;
  name: string;
  /** Used for spell-name flavor and UI copy. */
  verb: string;
  color: string;
  /** Deeper shade for gradients and the cast-time screen edge. */
  deep: string;
}

export const ELEMENT_META: Record<Element, ElementMeta> = {
  ember: { key: "ember", name: "Ember", verb: "Scorch", color: "#f97316", deep: "#7c2d12" },
  frost: { key: "frost", name: "Frost", verb: "Freeze", color: "#38bdf8", deep: "#0c4a6e" },
  ooze: { key: "ooze", name: "Ooze", verb: "Corrode", color: "#84cc16", deep: "#3f6212" },
  bone: { key: "bone", name: "Bone", verb: "Splinter", color: "#e7e5e4", deep: "#57534e" },
  storm: { key: "storm", name: "Storm", verb: "Shock", color: "#a78bfa", deep: "#4c1d95" },
};

export function beats(attacker: Element, defender: Element): boolean {
  return BEATS[attacker] === defender;
}

/** Damage multiplier for attacking `defender` with `attacker`. */
export function effectiveness(attacker: Element, defender: Element): number {
  if (BEATS[attacker] === defender) return STRONG_MULTIPLIER;
  if (BEATS[defender] === attacker) return WEAK_MULTIPLIER;
  return NEUTRAL_MULTIPLIER;
}

export type Effectiveness = "strong" | "neutral" | "weak";

export function effectivenessLabel(attacker: Element, defender: Element): Effectiveness {
  const m = effectiveness(attacker, defender);
  if (m > NEUTRAL_MULTIPLIER) return "strong";
  if (m < NEUTRAL_MULTIPLIER) return "weak";
  return "neutral";
}

/** What this element is strong against — for the team-coverage display. */
export function strongAgainst(element: Element): Element {
  return BEATS[element];
}

export function weakAgainst(element: Element): Element {
  return ELEMENTS.find((e) => BEATS[e] === element)!;
}
