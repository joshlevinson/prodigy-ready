/**
 * Is the judge trustworthy?
 *
 * The blind judge is the only thing standing between a generated item and him, so a judge
 * that rejects good work is not a safe conservative default — it silently throws away most
 * of the bank and hides real defects in the noise.
 *
 * We have ground truth: `content/fixtures/starter.ts` is hand-authored and known correct.
 * A judge that rejects THOSE is miscalibrated, and its false-reject rate is measurable.
 *
 *   npx tsx scripts/generate/calibrate-judge.ts
 *   npx tsx scripts/generate/calibrate-judge.ts --models qwen3:4b,gemma4:latest
 */

import { z } from "zod";
import { STARTER_ITEMS } from "../../content/fixtures/starter";
import { OLLAMA_HOST } from "./providers";
import { parseArgs } from "./args";

const JUDGE_SYSTEM = `You are reviewing draft reading questions. You are NOT told which answer is intended to be correct — that is the point. Answer each one as a careful student would, then judge it.

Return:
- \`answer\`: the index (0-3) of the option you believe is correct
- \`ambiguity\`: 1-5. 1 = exactly one defensible answer. 5 = several are equally arguable
- \`rationalesAligned\`: true only if EVERY explanation matches the option at its own index.
  The explanations are given in the same order as the options.
- \`note\`: one short sentence, only when something is wrong

Judge the item exactly as written.`;

const SCHEMA = {
  type: "object",
  required: ["answer", "ambiguity", "rationalesAligned"],
  properties: {
    answer: { type: "integer", minimum: 0, maximum: 3 },
    ambiguity: { type: "integer", minimum: 1, maximum: 5 },
    rationalesAligned: { type: "boolean" },
    note: { type: "string" },
  },
} as const;

const JudgeSchema = z.object({
  answer: z.number().int().min(0).max(3),
  ambiguity: z.number().int().min(1).max(5),
  rationalesAligned: z.boolean(),
  note: z.string().optional(),
});

function prompt(item: (typeof STARTER_ITEMS)[number]["item"]) {
  return `QUESTION
${item.stem}

ANSWERS, in order:
${item.options.map((o, i) => `${i}. ${o}`).join("\n")}

EXPLANATIONS, given in the same order as the answers above:
${item.rationales.map((r, i) => `${i}. ${r}`).join("\n")}`;
}

async function judge(model: string, item: (typeof STARTER_ITEMS)[number]["item"]) {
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
  const models = (args.models ?? "qwen3:4b,gemma4:latest,gpt-oss:20b").split(",");
  const sample = STARTER_ITEMS.slice(0, Number(args.n ?? 20));

  console.log(`judging ${sample.length} KNOWN-GOOD hand-authored items\n`);
  console.log(
    `${"model".padEnd(20)}${"answered".padStart(10)}${"key ok".padStart(9)}` +
      `${"aligned".padStart(9)}${"would keep".padStart(12)}${"sec".padStart(7)}`,
  );
  console.log("-".repeat(70));

  for (const model of models) {
    const started = Date.now();
    let answered = 0, keyRight = 0, saidAligned = 0, kept = 0;

    for (const fixture of sample) {
      const v = await judge(model.trim(), fixture.item);
      if (!v) continue;
      answered++;
      const keyOk = v.answer === fixture.item.correctIndex;
      if (keyOk) keyRight++;
      if (v.rationalesAligned) saidAligned++;
      // The validator keeps an item only if all three hold.
      if (keyOk && v.rationalesAligned && v.ambiguity < 3) kept++;
    }

    const secs = (Date.now() - started) / 1000;
    console.log(
      model.padEnd(20) +
        `${answered}/${sample.length}`.padStart(10) +
        `${keyRight}`.padStart(9) +
        `${saidAligned}`.padStart(9) +
        `${kept} (${Math.round((kept / sample.length) * 100)}%)`.padStart(12) +
        secs.toFixed(0).padStart(7),
    );
  }

  console.log(
    "\nEvery item here is known good, so 'would keep' IS the judge's accuracy." +
      "\nA judge below ~85% is throwing away good work and cannot be trusted as a gate.",
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
