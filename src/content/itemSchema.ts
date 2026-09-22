/**
 * The contract for a generated question.
 *
 * This single schema is the interface between three things: the Claude generation prompt
 * (which is handed this as a JSON schema, so output always parses), the validator, and the
 * battle UI. Change it here and all three follow.
 *
 * Note what's mandatory: `teach` and `rationales`. An item without them is not allowed in
 * the bank, because a wrong answer with no explanation teaches nothing — and wrong answers
 * are where the learning actually happens.
 */

import { z } from "zod";

export const Mcq4Schema = z
  .object({
    type: z.literal("mcq4"),
    stem: z.string().min(8).max(600),
    options: z.array(z.string().min(1).max(240)).length(4),
    correctIndex: z.number().int().min(0).max(3),
    /** One sentence shown on the first miss: the nudge, not the answer. */
    teach: z.string().min(10).max(300),
    /** Why each option is right or wrong, indexed alongside `options`. */
    rationales: z.array(z.string().min(5).max(400)).length(4),
    /** Which distractor to remove when offering the hint. Never the correct answer. */
    hintEliminates: z.number().int().min(0).max(3),
  })
  .refine((v) => v.hintEliminates !== v.correctIndex, {
    message: "hintEliminates must point at a distractor, not the answer",
    path: ["hintEliminates"],
  })
  .refine((v) => new Set(v.options.map((o) => o.trim().toLowerCase())).size === 4, {
    message: "options must be distinct",
    path: ["options"],
  });

/**
 * A reading encounter: a scene, and two or three ACTIONS rather than answer choices.
 *
 * This is the one place in the game where comprehension pays off directly instead of
 * unlocking an attack. The scene implies something it never states; reading it well means
 * picking the action that follows from the implication. Getting it wrong costs a little or
 * nothing at all — never a creature, never the run — and afterwards the `reveal` says what
 * the text actually implied, so a miss still teaches.
 *
 * Deliberately NOT modelled as an mcq4 with different labels. An action is a thing you do,
 * and the outcome is a thing that happens to your run; making it a question with a red X
 * would be the same lesson wearing a costume.
 */
export const EncounterActionSchema = z.object({
  /** What the player does, phrased as an action: "look up", not "the tracks stopped". */
  label: z.string().min(2).max(80),
  /** How good this action is, given what the scene implies. */
  outcome: z.enum(["good", "neutral", "cost"]),
  /** What happens, in the world. Shown after the choice. */
  result: z.string().min(10).max(400),
});

export const EncounterSchema = z
  .object({
    type: z.literal("encounter"),
    /** The scene. Short enough to read in one go, rich enough to imply something. */
    scene: z.string().min(80).max(1200),
    prompt: z.string().min(4).max(160),
    actions: z.array(EncounterActionSchema).min(2).max(3),
    /** What the scene implied, said plainly. Shown after ANY choice, right or wrong. */
    reveal: z.string().min(10).max(400),
  })
  .refine((v) => v.actions.filter((a) => a.outcome === "good").length === 1, {
    message: "an encounter needs exactly one good action, or reading it carefully buys nothing",
    path: ["actions"],
  })
  .refine((v) => new Set(v.actions.map((a) => a.label.trim().toLowerCase())).size === v.actions.length, {
    message: "actions must be distinct",
    path: ["actions"],
  });

export const ItemPayloadSchema = z.discriminatedUnion("type", [Mcq4Schema, EncounterSchema]);

export type Mcq4 = z.infer<typeof Mcq4Schema>;
export type EncounterAction = z.infer<typeof EncounterActionSchema>;
export type Encounter = z.infer<typeof EncounterSchema>;
export type ItemPayload = z.infer<typeof ItemPayloadSchema>;

/** What the player is allowed to see. Never leak the key or the rationales up front. */
export interface PresentedItem {
  itemId: string;
  skillCode: string;
  type: "mcq4";
  stem: string;
  options: string[];
  passage: { id: string; title: string; body: string } | null;
}

/** An encounter as the player meets it: no outcomes, no reveal, until a choice is made. */
export interface PresentedEncounter {
  itemId: string;
  skillCode: string;
  type: "encounter";
  scene: string;
  prompt: string;
  actions: string[];
}

export function present(
  itemId: string,
  skillCode: string,
  payload: ItemPayload,
  passage: PresentedItem["passage"] = null,
): PresentedItem {
  if (payload.type !== "mcq4") {
    throw new Error(`present() is for questions; ${payload.type} has its own shape`);
  }
  return {
    itemId,
    skillCode,
    type: payload.type,
    stem: payload.stem,
    options: payload.options,
    passage,
  };
}

export function presentEncounter(
  itemId: string,
  skillCode: string,
  payload: Encounter,
): PresentedEncounter {
  return {
    itemId,
    skillCode,
    type: "encounter",
    scene: payload.scene,
    prompt: payload.prompt,
    // Outcomes stay server-side. A label carrying its own verdict would give it away.
    actions: payload.actions.map((a) => a.label),
  };
}

export function parsePayload(raw: string): ItemPayload {
  return ItemPayloadSchema.parse(JSON.parse(raw));
}

export function safeParsePayload(raw: string) {
  try {
    return ItemPayloadSchema.safeParse(JSON.parse(raw));
  } catch (err) {
    return { success: false as const, error: err };
  }
}
