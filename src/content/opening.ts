/**
 * The opening.
 *
 * Creating a character dropped you straight onto the world map with no idea what the island
 * was, what the creatures were, or why you were walking into any of it.
 *
 * Three rules govern this text, and they are the same rules that govern every word in the
 * game he reads:
 *
 * 1. **It is not a tutorial.** Nothing here explains a button. It establishes a place worth
 *    walking into; the mechanics are learned by playing, where they belong.
 * 2. **It is not babyish.** He is thirteen. The ash, the things in the water and the
 *    Wardens are played straight — the reading level is controlled, the subject matter is
 *    not softened.
 * 3. **It is short.** Four beats. An opening nobody reads is worse than no opening, and the
 *    fastest way to teach a struggling reader to skip text is to give him a wall of it
 *    before he has done anything.
 *
 * Skippable from the first beat, and never shown again to a profile that has begun.
 */

export interface OpeningBeat {
  /** Two or three sentences. Short lines, concrete images, no exposition dumps. */
  text: string;
  /** Element tint for the beat, so the colour shifts as the story moves. */
  tone: "ash" | "ember" | "frost" | "storm";
}

export const OPENING: OpeningBeat[] = [
  {
    text:
      "The ash came first. It fell for eleven days, and when it stopped, the island was " +
      "quiet in a way nobody liked.",
    tone: "ash",
  },
  {
    text:
      "The animals that lived through it did not come back the same. Some carry fire now. " +
      "Some carry cold. All of them are still out there.",
    tone: "ember",
  },
  {
    text:
      "Five places hold what is left — the shallows, the thornwood, the bone yards, the " +
      "deepwood, and the water that swallowed the coast. Something big sits at the end of " +
      "each one.",
    tone: "frost",
  },
  {
    text:
      "People go in anyway. They come back with creatures that walk beside them, and with " +
      "stories about what is down there. You have decided to go and find out.",
    tone: "storm",
  },
];

export const TONE_COLOUR: Record<OpeningBeat["tone"], string> = {
  ash: "#9ca3af",
  ember: "#f87171",
  frost: "#38bdf8",
  storm: "#a78bfa",
};
