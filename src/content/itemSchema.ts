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

export const ItemPayloadSchema = z.discriminatedUnion("type", [Mcq4Schema]);

export type Mcq4 = z.infer<typeof Mcq4Schema>;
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

export function present(
  itemId: string,
  skillCode: string,
  payload: ItemPayload,
  passage: PresentedItem["passage"] = null,
): PresentedItem {
  return {
    itemId,
    skillCode,
    type: payload.type,
    stem: payload.stem,
    options: payload.options,
    passage,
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
