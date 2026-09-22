/**
 * Spells and the Focus economy.
 *
 * Focus is what turns "answer the question" back into a decision. Every correct answer
 * banks Focus; spells spend it. Cheap now versus strong later is a real choice that has to
 * be made BEFORE the question appears — which is also what keeps the question screen quiet.
 *
 * Strike costs 0 and is always available, so there is no state where nothing is castable.
 * That matters more than it sounds: a softlock in a learning game reads to a struggling
 * reader as "I broke it", which is the exact feeling this whole project exists to avoid.
 */

import { ELEMENT_META, type Element } from "./elements";
import { speciesFor } from "./creatures";

export const FOCUS_START = 2;
export const FOCUS_MAX = 10;
/** Banked for a clean answer, a hinted one, and a miss. */
export const FOCUS_ON_CORRECT = 2;
export const FOCUS_ON_HINTED = 1;
export const FOCUS_ON_MISS = 0;

export type SpellKind = "strike" | "elemental" | "heavy" | "snare" | "guard" | "heal";

export interface Spell {
  key: string;
  name: string;
  /** null = untyped, always neutral effectiveness. */
  element: Element | null;
  kind: SpellKind;
  focusCost: number;
  /** Multiplier on the caster's attack stat. */
  power: number;
  /** For healing moves: the share of each creature's maximum health restored. */
  heal?: number;
  blurb: string;
}

/** Always available, always affordable. The floor of the action list. */
export const STRIKE: Spell = {
  key: "strike",
  name: "Strike",
  element: null,
  kind: "strike",
  focusCost: 0,
  power: 1,
  blurb: "A plain hit. Costs nothing.",
};

/**
 * Catching costs Focus, so collecting competes with damage rather than being free.
 *
 * Priced at 2, not 3: at 3 the catch window opened while the player was always mid-spend
 * and the Snare was never actually affordable. The real tension is meant to be "I might
 * kill the thing I want", not "I can never afford to try".
 */
export const SNARE: Spell = {
  key: "snare",
  // Named "Snare" originally, which was thematic at the cost of being understood — he
  // had to guess what the button did. The key stays `snare` so saved data and tests
  // don't churn; only the label he reads changes.
  name: "Catch",
  element: null,
  kind: "snare",
  focusCost: 2,
  power: 0,
  blurb: "Try to catch this weakened creature.",
};

/**
 * Braces for the CURRENT turn, not the next one.
 *
 * The pack takes its turn after every action, including this one, so the hit Guard
 * halves is the one that immediately follows it. "Halve the next hit" was the old
 * single-enemy phrasing and described behaviour the game no longer has.
 */
export const GUARD: Spell = {
  key: "guard",
  name: "Brace",
  element: null,
  kind: "guard",
  focusCost: 1,
  power: 0,
  blurb: "Take half damage from this turn's attacks.",
};

/**
 * Mending, which is what a support creature is for.
 *
 * It restores a share of each creature's MAXIMUM health, so it stays useful as the team
 * grows instead of becoming a rounding error by level 20. It reaches the whole party
 * rather than one creature, because a heal that saves one creature while two others are
 * bleeding is a worse move than attacking, and a move nobody takes is not a mechanic.
 *
 * It does not revive. Bringing the fallen back is a bigger promise than a turn should buy,
 * and it would make losing a creature cost nothing.
 */
export const MEND: Spell = {
  key: "mend",
  name: "Mend",
  element: null,
  kind: "heal",
  focusCost: 2,
  power: 0,
  heal: 0.38,
  blurb: "Restores health to everyone on your side.",
};

/**
 * Each element gets a cheap attack and an expensive one. The expensive one is the reason to
 * ever hold Focus back instead of spending every turn.
 */
function elementalSpells(element: Element): Spell[] {
  const meta = ELEMENT_META[element];
  return [
    {
      key: `${element}-bolt`,
      name: `${meta.name} Bolt`,
      element,
      kind: "elemental",
      focusCost: 2,
      power: 1.6,
      blurb: `A quick ${meta.name.toLowerCase()} hit.`,
    },
    {
      key: `${element}-surge`,
      name: `${meta.verb}`,
      element,
      kind: "heavy",
      focusCost: 5,
      power: 3.2,
      blurb: `Costly. Devastating against the right target.`,
    },
  ];
}

export const SPELLS: Spell[] = [
  STRIKE,
  GUARD,
  SNARE,
  MEND,
  ...(["ember", "frost", "ooze", "bone", "storm"] as Element[]).flatMap(elementalSpells),
];

export const SPELL_BY_KEY = new Map(SPELLS.map((s) => [s.key, s]));

export function spellFor(key: string): Spell {
  const s = SPELL_BY_KEY.get(key);
  if (!s) throw new Error(`unknown spell: ${key}`);
  return s;
}

/**
 * The spellbook for a team: universal actions plus the elemental spells each creature
 * brings. This is what makes team composition matter — your elemental coverage IS your
 * roster, which is what makes catching things mechanically meaningful.
 */
/**
 * When a creature learns each move.
 *
 * The heavy attack arrives late, because holding Focus back for it is a decision and a
 * decision needs something to weigh against.
 *
 * Brace is NOT gated, though the tidier design would gate it — a level-1 kit of three
 * moves is the right size for a first fight. Measured, gating it to level 3 dropped the
 * 60%-accuracy reader from 76% to 72% wins at level 1, because taking away the defensive
 * option hits hardest exactly when he is most fragile. Tidiness lost.
 */
export const MOVE_UNLOCKS = { bolt: 1, guard: 1, surge: 8, mend: 1 } as const;

/**
 * What ONE creature can do — its element, and how far it has come.
 *
 * This used to take the whole team's elements at once, so a team of three offered every
 * element's moves no matter which creature was fighting; an ember creature could cast
 * Ooze Bolt because something on the bench was ooze. That made the elemental matchup
 * unloseable and the team itself irrelevant to what you could do.
 *
 * Reading it off the creature that is acting is what gives switching a point: you send in
 * the frost one BECAUSE the enemy burns.
 */
export function spellbookFor(creature: {
  element: Element;
  level: number;
  role?: "attacker" | "support";
}): Spell[] {
  const elemental = SPELLS.filter((s) => s.element === creature.element).sort(
    (a, b) => a.focusCost - b.focusCost,
  );
  const bolt = elemental.find((s) => s.kind === "elemental");
  const surge = elemental.find((s) => s.kind === "heavy");

  const book: Spell[] = [STRIKE];
  if (bolt && creature.level >= MOVE_UNLOCKS.bolt) book.push(bolt);
  if (surge && creature.level >= MOVE_UNLOCKS.surge) book.push(surge);
  if (creature.level >= MOVE_UNLOCKS.guard) book.push(GUARD);
  if (creature.role === "support" && creature.level >= MOVE_UNLOCKS.mend) book.push(MEND);

  // SNARE must be here, and is never gated by level. It is gated at the battle layer by
  // enemy health (availableSpells hides it until the target is weak enough); leaving it out
  // of the book entirely made the Catch button unrenderable and the whole collection loop
  // dead — with every unit test still green, because they called chooseSpell("snare")
  // directly.
  book.push(SNARE);
  return book;
}

export function canAfford(spell: Spell, focus: number): boolean {
  return focus >= spell.focusCost;
}

export function focusGain(correct: boolean, afterHint: boolean): number {
  if (!correct) return FOCUS_ON_MISS;
  return afterHint ? FOCUS_ON_HINTED : FOCUS_ON_CORRECT;
}

/** The book for a creature in a battle, whose role lives on its species. */
export function bookFor(combatant: {
  speciesKey: string;
  element: Element;
  level: number;
}): Spell[] {
  return spellbookFor({
    element: combatant.element,
    level: combatant.level,
    role: speciesFor(combatant.speciesKey).role,
  });
}
