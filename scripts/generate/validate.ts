/**
 * The approval gate.
 *
 * You chose auto-validate over a review UI, which is right for getting playable fast — but
 * it means nothing stands between a generated item and your son except this file. The
 * dangerous failure is not a typo, it's a confidently wrong answer key: he reasons
 * correctly, gets marked wrong, and learns that his reasoning can't be trusted. That is
 * worse than no practice at all.
 *
 * So the last stage is a blind judge: a second model answers the item WITHOUT being shown
 * which option is keyed correct. If it disagrees with the key, the item is wrong or
 * genuinely ambiguous — either way it doesn't ship.
 *
 *   npm run content:validate -- content/generated/items-123.jsonl
 *   npm run content:validate -- content/generated/items-123.jsonl --no-judge   (checks only)
 */

import { readFileSync, writeFileSync } from "node:fs";
import { z } from "zod";
import { Mcq4Schema, type Mcq4 } from "../../src/content/itemSchema";
import {
  checkItem, findDuplicates, balancePositions, positionHistogram, sanitizeItem,
} from "./checks";
import {
  checkOllama, providerFor, OLLAMA_JUDGE_MODEL, type GenerateRequest,
} from "./providers";
import { parseArgs } from "./args";

const RecordSchema = z.object({
  skillCode: z.string(),
  band: z.number(),
  topic: z.string().optional(),
  item: Mcq4Schema,
  passageId: z.string().optional(),
  passageText: z.string().optional(),
});

type Record_ = z.infer<typeof RecordSchema>;

/** Ambiguity at or above this means two answers are defensible. */
const AMBIGUITY_LIMIT = 3;

const JUDGE_SYSTEM = `You are reviewing draft reading questions. You are NOT told which answer is intended to be correct — that is the point. Answer each one as a careful student would, then judge it.

Return:
- \`answer\`: the index (0-3) of the option you believe is correct
- \`ambiguity\`: 1-5. 1 = exactly one defensible answer. 5 = several are equally arguable
- \`rationalesAligned\`: true only if EVERY explanation matches the option at its own index.
  The explanations are given to you in the same order as the options. If the explanation
  listed third is describing the second answer, this is false. This misalignment is common
  and severe: it shows a student the reasoning for an answer they did not choose.
- \`note\`: one short sentence, only when something is wrong

Judge the item exactly as written.`;

const JUDGE_SCHEMA = {
  type: "object",
  required: ["answer", "ambiguity", "rationalesAligned"],
  properties: {
    answer: { type: "integer", minimum: 0, maximum: 3 },
    ambiguity: { type: "integer", minimum: 1, maximum: 5 },
    rationalesAligned: { type: "boolean" },
    note: { type: "string" },
    groundedInPassage: { type: "boolean" },
  },
} as const;

const JudgeSchema = z.object({
  answer: z.number().int().min(0).max(3),
  ambiguity: z.number().int().min(1).max(5),
  rationalesAligned: z.boolean(),
  note: z.string().optional(),
  groundedInPassage: z.boolean().optional(),
});

function judgePrompt(rec: Record_): string {
  const passage = rec.passageText
    ? `\nPASSAGE\n"""\n${rec.passageText}\n"""\n\nAlso set \`groundedInPassage\`: true only if the answer is derivable from the passage alone.\n`
    : "";

  // The explanations go in WITHOUT saying which answer is keyed correct, so the judge
  // has to work out both the answer and whether the explanations line up.
  return `${passage}
QUESTION
${rec.item.stem}

ANSWERS, in order:
0. ${rec.item.options[0]}
1. ${rec.item.options[1]}
2. ${rec.item.options[2]}
3. ${rec.item.options[3]}

EXPLANATIONS, given in the same order as the answers above:
0. ${rec.item.rationales[0]}
1. ${rec.item.rationales[1]}
2. ${rec.item.rationales[2]}
3. ${rec.item.rationales[3]}`;
}

interface Verdict {
  record: Record_;
  rejections: string[];
}

async function main() {
  const args = parseArgs();
  const path = args._;
  if (!path) {
    console.error("Usage: npm run content:validate -- <path/to/items.jsonl> [--no-judge]");
    process.exit(1);
  }

  const useJudge = args["no-judge"] !== "true";
  const provider = providerFor(args.provider ?? "ollama", "judge");
  if (useJudge && provider.name === "ollama") await checkOllama(OLLAMA_JUDGE_MODEL);
  if (useJudge) console.log(`judging with ${provider.describe()}\n`);

  const raw = readFileSync(path, "utf8").trim().split("\n").filter(Boolean);
  const records: Record_[] = raw.map((line) => RecordSchema.parse(JSON.parse(line)));
  console.log(`Loaded ${records.length} items from ${path}\n`);

  // Clean model artifacts before judging, so an item is not rejected for punctuation
  // that the sanitizer would have removed anyway.
  const verdicts: Verdict[] = records.map((record) => ({
    record: { ...record, item: sanitizeItem(record.item) },
    rejections: [],
  }));

  // --- Stage 1: mechanical checks ----------------------------------------------------
  for (const v of verdicts) {
    for (const f of checkItem(v.record.item)) {
      v.rejections.push(`${f.code}: ${f.detail}`);
    }
  }

  // --- Stage 2: near-duplicates ------------------------------------------------------
  const dupes = findDuplicates(
    records.map((r) => ({ skillCode: r.skillCode, stem: r.item.stem })),
  );
  for (const i of dupes) verdicts[i].rejections.push("duplicate: near-identical stem already in batch");

  // --- Stage 3: blind judge ----------------------------------------------------------
  const survivors = verdicts.filter((v) => v.rejections.length === 0);
  console.log(`Stage 1-2: ${survivors.length}/${verdicts.length} passed mechanical checks`);

  if (useJudge && survivors.length > 0) {
    const requests: GenerateRequest[] = survivors.map((v, i) => ({
      customId: `judge-${i}`,
      system: JUDGE_SYSTEM,
      schema: JUDGE_SCHEMA,
      prompt: judgePrompt(v.record),
      maxTokens: 4000,
    }));

    const outcomes = await provider.run(requests, "judge");
    const byId = new Map(
      outcomes.map((o) => {
        try {
          return [o.customId, { value: o.text ? JudgeSchema.parse(JSON.parse(o.text)) : null, error: o.error }] as const;
        } catch (err) {
          return [o.customId, { value: null, error: `unparseable: ${String(err).slice(0, 80)}` }] as const;
        }
      }),
    );

    survivors.forEach((v, i) => {
      const outcome = byId.get(`judge-${i}`);

      if (!outcome?.value) {
        // Couldn't be judged — don't ship what we couldn't check.
        v.rejections.push(`judge-failed: ${outcome?.error ?? "no result"}`);
        return;
      }

      const j = outcome.value;

      if (j.answer !== v.record.item.correctIndex) {
        v.rejections.push(
          `key-disputed: judge chose ${j.answer}, key says ${v.record.item.correctIndex}` +
            (j.note ? ` — ${j.note}` : ""),
        );
      }

      if (j.ambiguity >= AMBIGUITY_LIMIT) {
        v.rejections.push(`ambiguous: rated ${j.ambiguity}/5${j.note ? ` — ${j.note}` : ""}`);
      }

      if (!j.rationalesAligned) {
        // Observed repeatedly from a 20B model: schema-valid, reads fine, and shows the
        // student the reasoning for an answer they did not pick.
        v.rejections.push(`rationales-misaligned${j.note ? `: ${j.note}` : ""}`);
      }

      if (v.record.passageText && j.groundedInPassage === false) {
        v.rejections.push("not-grounded: answer not derivable from the passage alone");
      }
    });
  }

  // --- Stage 4: rebalance answer positions across what survived ----------------------
  const approved = verdicts.filter((v) => v.rejections.length === 0);
  const rejected = verdicts.filter((v) => v.rejections.length > 0);

  const before = positionHistogram(approved.map((v) => v.record.item));
  const balanced = balancePositions(approved.map((v) => v.record.item));
  approved.forEach((v, i) => {
    v.record.item = balanced[i] as Mcq4;
  });

  // --- Report -------------------------------------------------------------------------
  const outPath = path.replace(/\.jsonl$/, "") + ".approved.jsonl";
  writeFileSync(outPath, approved.map((v) => JSON.stringify(v.record)).join("\n") + "\n");

  const reasons = new Map<string, number>();
  for (const v of rejected) {
    for (const r of v.rejections) {
      const code = r.split(":")[0];
      reasons.set(code, (reasons.get(code) ?? 0) + 1);
    }
  }

  console.log(`\n${"=".repeat(56)}`);
  console.log(`approved  ${approved.length}/${records.length} (${((approved.length / records.length) * 100).toFixed(0)}%)`);
  console.log(`rejected  ${rejected.length}`);
  if (reasons.size > 0) {
    console.log("\nrejections by cause:");
    for (const [code, n] of [...reasons].sort((a, b) => b[1] - a[1])) {
      console.log(`  ${String(n).padStart(4)}  ${code}`);
    }
  }
  console.log(`\nanswer positions: ${before.join("/")} -> ${positionHistogram(balanced).join("/")}`);
  console.log(`\nwrote ${outPath}`);
  console.log(`next: npm run content:import -- ${outPath}`);

  if (rejected.length > 0) {
    const sample = rejected.slice(0, 5);
    console.log(`\nsample rejections:`);
    for (const v of sample) {
      console.log(`  "${v.record.item.stem.slice(0, 70)}..."`);
      console.log(`     ${v.rejections[0]}`);
    }
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
