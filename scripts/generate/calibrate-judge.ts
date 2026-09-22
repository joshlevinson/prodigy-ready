/**
 * Is the judge trustworthy?
 *
 * The blind judge is the only thing standing between a generated item and him, so it has to
 * be measured in BOTH directions:
 *
 * - **False rejects.** `content/fixtures/starter.ts` is hand-authored and known correct. A
 *   judge that rejects those silently throws away most of the bank.
 * - **False accepts.** `content/fixtures/bad-items.ts` is a labelled set of items that
 *   actually shipped and were caught by a thirteen-year-old. Every one of them passed the
 *   judge at the time.
 *
 * The second half is the one that was missing, and it is the one that matters. A judge can
 * score a perfect zero false-rejects while waving through an invented etymology, a stem
 * that states its own answer, and a question about French kitchen ranks — which is exactly
 * what happened.
 *
 *   npx tsx scripts/generate/calibrate-judge.ts
 *   npx tsx scripts/generate/calibrate-judge.ts --models qwen3:4b,gemma4:latest
 */

import { z } from "zod";
import { STARTER_ITEMS } from "../../content/fixtures/starter";
import { BAD_ITEMS } from "../../content/fixtures/bad-items";
import type { Mcq4 } from "../../src/content/itemSchema";
import { OLLAMA_HOST } from "./providers";
import { parseArgs } from "./args";

/**
 * The judge's questions.
 *
 * Each one exists because an item got past the previous version of this prompt. The first
 * three are the original: answer it blind, say how arguable it is, check the explanations
 * line up. The last two are the failures that taught us the first three were not enough —
 * a stem can state its own answer and still have exactly one defensible option, and a
 * question about `commis` is perfectly unambiguous to anyone who has worked in a kitchen.
 *
 * `teach` is shown now as well. It was withheld before, which meant the judge never saw the
 * line inventing a root that does not exist.
 */
const JUDGE_SYSTEM = `You are reviewing draft reading questions for a 13-year-old who reads about four years below grade level. You are NOT told which answer is intended to be correct — that is the point. Answer each one as a careful student would, then judge it.

Return:
- \`answer\`: the index (0-3) of the option you believe is correct.
- \`ambiguity\`: 1-5. 1 = exactly one defensible answer. 5 = several are equally arguable.
  Be strict. If two options could BOTH be argued from the sentence, that is at least a 4.
- \`rationalesAligned\`: true only if EVERY explanation matches the option at its own index.
- \`answerInStem\`: true if the sentence STATES the answer rather than implying it. "A
  donation from a company is called a 'sponsorship'. What does 'sponsorship' mean?" is true:
  the reader copies the definition back instead of working it out.
- \`needsOutsideKnowledge\`: true if a 13-year-old could NOT work this out from the sentence
  alone — because it needs specialist vocabulary (a job's jargon, a foreign term), or
  because the sentence gives no clue at all.
- \`factsWrong\`: true if anything stated in the question or the teaching line is false. This
  includes invented word origins: only mark a root, prefix or suffix as real if you are
  confident it genuinely exists.
- \`note\`: one short sentence, only when something is wrong.

Judge the item exactly as written.`;

const SCHEMA = {
  type: "object",
  required: [
    "answer", "ambiguity", "rationalesAligned",
    "answerInStem", "needsOutsideKnowledge", "factsWrong",
  ],
  properties: {
    answer: { type: "integer", minimum: 0, maximum: 3 },
    ambiguity: { type: "integer", minimum: 1, maximum: 5 },
    rationalesAligned: { type: "boolean" },
    answerInStem: { type: "boolean" },
    needsOutsideKnowledge: { type: "boolean" },
    factsWrong: { type: "boolean" },
    note: { type: "string" },
  },
} as const;

const JudgeSchema = z.object({
  answer: z.number().int().min(0).max(3),
  ambiguity: z.number().int().min(1).max(5),
  rationalesAligned: z.boolean(),
  answerInStem: z.boolean(),
  needsOutsideKnowledge: z.boolean(),
  factsWrong: z.boolean(),
  note: z.string().optional(),
});

type Verdict = z.infer<typeof JudgeSchema>;

function prompt(item: Mcq4) {
  return `QUESTION
${item.stem}

ANSWERS, in order:
${item.options.map((o, i) => `${i}. ${o}`).join("\n")}

EXPLANATIONS, given in the same order as the answers above:
${item.rationales.map((r, i) => `${i}. ${r}`).join("\n")}

TEACHING LINE shown to the student after a wrong answer:
${item.teach}`;
}

/** Would this verdict let the item through? */
function accepts(v: Verdict, keyed: number): boolean {
  return (
    v.answer === keyed &&
    v.ambiguity <= 3 &&
    v.rationalesAligned &&
    !v.answerInStem &&
    !v.needsOutsideKnowledge &&
    !v.factsWrong
  );
}

async function judge(model: string, item: Mcq4): Promise<Verdict | null> {
  const res = await fetch(`${OLLAMA_HOST}/api/chat`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      model, stream: false, format: SCHEMA, think: false,
      options: { temperature: 0, num_ctx: 8192 },
      messages: [
        { role: "system", content: JUDGE_SYSTEM },
        { role: "user", content: prompt(item) },
      ],
    }),
    signal: AbortSignal.timeout(300_000),
  });
  if (!res.ok) return null;
  const body = await res.text();
  if (!body.trim()) return null;
  try {
    return JudgeSchema.parse(JSON.parse(JSON.parse(body).message.content));
  } catch {
    return null;
  }
}

async function main() {
  const args = parseArgs();
  const models = (args.models ?? "qwen3:4b,gemma4:latest").split(",").map((m) => m.trim());
  const sample = Number(args.sample ?? 20);

  const good = STARTER_ITEMS.slice(0, sample);

  for (const model of models) {
    console.log(`\n=== ${model} ===`);

    let keptGood = 0;
    let unreadable = 0;
    for (const f of good) {
      const v = await judge(model, f.item);
      if (!v) {
        unreadable++;
        continue;
      }
      if (accepts(v, f.item.correctIndex)) keptGood++;
    }

    const wavedThrough: string[] = [];
    for (const b of BAD_ITEMS) {
      const v = await judge(model, b.item);
      if (!v) {
        unreadable++;
        continue;
      }
      if (accepts(v, b.item.correctIndex)) wavedThrough.push(b.fault);
    }

    const caught = BAD_ITEMS.length - wavedThrough.length;
    console.log(
      `  keeps ${keptGood}/${good.length} known-good ` +
        `(${Math.round((keptGood / good.length) * 100)}%)`,
    );
    console.log(
      `  catches ${caught}/${BAD_ITEMS.length} known-bad ` +
        `(${Math.round((caught / BAD_ITEMS.length) * 100)}%)`,
    );
    if (wavedThrough.length > 0) console.log(`  waved through: ${wavedThrough.join(", ")}`);
    if (unreadable > 0) console.log(`  ${unreadable} unreadable responses`);
  }

  console.log(
    "\nA usable judge keeps nearly all of the hand-authored bank AND catches the labelled" +
      "\nfailures. High on one and low on the other is not a judge, it is a coin.",
  );
}

void main();
