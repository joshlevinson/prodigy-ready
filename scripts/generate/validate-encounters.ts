/**
 * Judging scenes.
 *
 * The mechanical checks catch shape — a scene that draws its own conclusion, an "action"
 * that is really a statement, the prompt's own scaffolding narrated back. What they cannot
 * catch is the failure that actually matters, and it is the one the first batch was full of:
 *
 *   "...a single, brightly colored piece of rope was snagged on a low branch."
 *   REVEAL: "...which was attached to a carabiner clip."
 *
 * There is no carabiner in the scene. The reveal invents the evidence it claims to explain,
 * so a reader who read carefully and correctly is told they missed something that was never
 * there. That is worse than a merely dull scene: it teaches him that reading closely does
 * not pay.
 *
 * An obvious mechanical proxy was tried and thrown out — how much vocabulary the reveal
 * shares with the scene does not separate good from bad, because the hand-authored fixtures
 * range from 0.18 to 0.60 and the generated batch has a median of 0.27. Grounding is a
 * reading judgement, so it goes to a reader.
 *
 * The judge is shown the scene and the actions but NOT which action was marked good, so it
 * has to work that out for itself. Agreeing with the key is the signal.
 *
 *   npm run content:validate-encounters -- content/generated/encounters-123.jsonl
 */

import { readFileSync, writeFileSync } from "node:fs";
import { z } from "zod";
import { EncounterSchema } from "../../src/content/itemSchema";
import { checkEncounter } from "./checks";
import { checkOllama, providerFor, type GenerateRequest } from "./providers";
import { parseArgs } from "./args";

const RecordSchema = z.object({
  skillCode: z.string(),
  band: z.number(),
  topic: z.string().optional(),
  item: EncounterSchema,
});
type Record_ = z.infer<typeof RecordSchema>;

const VerdictSchema = z.object({
  /** Which action the judge thinks the scene points to. */
  best: z.number().int().min(0).max(2),
  /** Is every fact the reveal relies on actually stated in the scene? */
  revealGrounded: z.boolean(),
  /** Could a careful reader pick the best action FROM the scene, without guessing? */
  decidable: z.boolean(),
  note: z.string().optional(),
});

const VERDICT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["best", "revealGrounded", "decidable"],
  properties: {
    best: { type: "integer", minimum: 0, maximum: 2 },
    revealGrounded: { type: "boolean" },
    decidable: { type: "boolean" },
    note: { type: "string" },
  },
} as const;

const JUDGE_SYSTEM = `You are checking scenes for a reading game. Be strict and literal.

You will see a scene, a list of actions, and an explanation that is shown to the player
afterwards. You do NOT know which action the author considered correct.

Decide three things:
- best: which action the scene actually points to. Read only what the scene STATES.
- revealGrounded: is every fact the explanation relies on stated in the scene? If the
  explanation mentions an object, person or detail that is not in the scene, this is false.
- decidable: could a careful reader choose that action from the scene alone, without
  guessing or outside knowledge? If two actions are equally reasonable, this is false.`;

function judgePrompt(rec: Record_): string {
  return `SCENE
"""
${rec.item.scene}
"""

ACTIONS, in order:
${rec.item.actions.map((a, i) => `${i}. ${a.label}`).join("\n")}

EXPLANATION SHOWN AFTERWARDS:
${rec.item.reveal}`;
}

async function main() {
  const args = parseArgs();
  const file = args._ ?? process.argv[2];
  if (!file) {
    console.error("Usage: npm run content:validate-encounters -- <file.jsonl>");
    process.exit(1);
  }

  const records: Record_[] = readFileSync(file, "utf8")
    .trim()
    .split("\n")
    .filter(Boolean)
    .map((l) => RecordSchema.parse(JSON.parse(l)));

  const provider = providerFor(args.provider ?? "ollama", "judge");
  if (provider.name === "ollama") await checkOllama();
  console.log(`${provider.describe()}\njudging ${records.length} scenes\n`);

  const requests: GenerateRequest[] = records.map((rec, i) => ({
    customId: String(i),
    system: JUDGE_SYSTEM,
    prompt: judgePrompt(rec),
    schema: VERDICT_SCHEMA,
    maxTokens: 700,
  }));

  const outcomes = await provider.run(requests, "judging scenes");
  const verdicts = new Map<string, z.infer<typeof VerdictSchema> | null>();
  for (const o of outcomes) {
    try {
      verdicts.set(o.customId, o.text ? VerdictSchema.parse(JSON.parse(o.text)) : null);
    } catch {
      verdicts.set(o.customId, null);
    }
  }

  const approved: Record_[] = [];
  const rejected = new Map<string, number>();
  const samples: string[] = [];
  const note = (code: string, why?: string) => {
    rejected.set(code, (rejected.get(code) ?? 0) + 1);
    if (why && samples.length < 6) samples.push(`  [${code}] ${why}`);
  };

  records.forEach((rec, i) => {
    const faults = checkEncounter(rec.item);
    if (faults.length > 0) {
      note(faults[0].code, rec.item.scene.slice(0, 80));
      return;
    }

    const verdict = verdicts.get(String(i));
    if (!verdict) {
      note("no-verdict");
      return;
    }
    if (!verdict.revealGrounded) {
      note("reveal-invents-evidence", verdict.note?.slice(0, 90) ?? rec.item.reveal.slice(0, 80));
      return;
    }
    if (!verdict.decidable) {
      note("not-decidable", verdict.note?.slice(0, 90) ?? rec.item.scene.slice(0, 80));
      return;
    }

    const keyed = rec.item.actions.findIndex((a) => a.outcome === "good");
    if (verdict.best !== keyed) {
      note(
        "judge-disagrees",
        `judge chose ${verdict.best}, key says ${keyed} — ${verdict.note?.slice(0, 70) ?? ""}`,
      );
      return;
    }

    approved.push(rec);
  });

  const out = file.replace(/\.jsonl$/, ".approved.jsonl");
  writeFileSync(out, approved.map((r) => JSON.stringify(r)).join("\n"));

  console.log(`${approved.length}/${records.length} approved\n`);
  for (const [code, n] of [...rejected].sort((a, b) => b[1] - a[1])) {
    console.log(`  ${String(n).padStart(4)}  ${code}`);
  }
  if (samples.length > 0) {
    console.log("\nsample rejections:");
    for (const s of samples) console.log(s);
  }
  console.log(`\nwrote ${out}`);
  console.log(`next: npm run content:import-encounters -- ${out}`);
}

void main();
