/**
 * Bulk item generation.
 *
 * Writes raw generated items to content/generated/items-<timestamp>.jsonl. Nothing reaches
 * the database from here — validate.ts is the gate, import.ts is the door.
 *
 *   npm run content:generate -- --per-band 10 --skills vocab.roots,gram.commas
 *   npm run content:generate -- --domains vocab,grammar --per-band 5
 */

import { mkdirSync, writeFileSync } from "node:fs";
import { z } from "zod";
import { PASSAGE_DOMAINS, SKILLS, type SkillDef } from "../../src/content/skills";
import { Mcq4Schema } from "../../src/content/itemSchema";
import { buildItemPrompt, SYSTEM_PROMPT } from "./prompts";
import { topicFor } from "./topics";
import { client, MODEL, runBatch, requireApiKey, type BatchRequest } from "./client";
import { parseArgs } from "./args";

/** Items per request. Small enough that one bad generation loses little. */
const ITEMS_PER_REQUEST = 5;

const ResponseSchema = z.object({ items: z.array(Mcq4Schema) });

/** JSON schema handed to the model, so every response parses without repair. */
const OUTPUT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["items"],
  properties: {
    items: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["type", "stem", "options", "correctIndex", "teach", "rationales", "hintEliminates"],
        properties: {
          type: { type: "string", enum: ["mcq4"] },
          stem: { type: "string" },
          options: { type: "array", items: { type: "string" }, minItems: 4, maxItems: 4 },
          correctIndex: { type: "integer", minimum: 0, maximum: 3 },
          teach: { type: "string" },
          rationales: { type: "array", items: { type: "string" }, minItems: 4, maxItems: 4 },
          hintEliminates: { type: "integer", minimum: 0, maximum: 3 },
        },
      },
    },
  },
} as const;

export interface GeneratedRecord {
  skillCode: string;
  band: number;
  topic: string;
  item: z.infer<typeof Mcq4Schema>;
}

async function main() {
  requireApiKey();
  const args = parseArgs();

  const perBand = Number(args["per-band"] ?? 10);
  const onlySkills = args.skills?.split(",").map((s) => s.trim());
  const onlyDomains = args.domains?.split(",").map((s) => s.trim());

  const targets = SKILLS.filter(
    (s) =>
      (!onlySkills || onlySkills.includes(s.code)) &&
      (!onlyDomains || onlyDomains.includes(s.domain)) &&
      // Passage-linked domains are generated against a passage by generate-passages.ts,
      // never standalone.
      !PASSAGE_DOMAINS.has(s.domain),
  );

  if (targets.length === 0) {
    console.error("No skills matched. Check --skills / --domains.");
    process.exit(1);
  }

  const requests: BatchRequest[] = [];
  const specs = new Map<string, { skill: SkillDef; band: number; topic: string }>();
  let seed = Date.now() % 1000;

  for (const skill of targets) {
    for (const band of skill.bands) {
      const requestCount = Math.ceil(perBand / ITEMS_PER_REQUEST);

      for (let i = 0; i < requestCount; i++) {
        const topic = topicFor(seed++);
        const customId = `${skill.code}::${band}::${i}`;
        specs.set(customId, { skill, band, topic });

        requests.push({
          custom_id: customId,
          params: {
            model: MODEL,
            max_tokens: 16000,
            system: SYSTEM_PROMPT,
            thinking: { type: "adaptive" },
            output_config: { format: { type: "json_schema", schema: OUTPUT_SCHEMA } },
            messages: [
              {
                role: "user",
                content: buildItemPrompt({
                  skill,
                  band,
                  count: ITEMS_PER_REQUEST,
                  topic,
                  avoidStems: [],
                }),
              },
            ],
          } as never,
        });
      }
    }
  }

  console.log(
    `Generating ~${requests.length * ITEMS_PER_REQUEST} items across ${targets.length} skills`,
  );

  const outcomes = await runBatch(
    requests,
    (text) => ResponseSchema.parse(JSON.parse(text)),
    { label: "items" },
  );

  const records: GeneratedRecord[] = [];
  for (const o of outcomes) {
    if (!o.value) {
      console.warn(`  ${o.customId}: ${o.error}`);
      continue;
    }
    const spec = specs.get(o.customId)!;
    for (const item of o.value.items) {
      records.push({ skillCode: spec.skill.code, band: spec.band, topic: spec.topic, item });
    }
  }

  mkdirSync("content/generated", { recursive: true });
  const path = `content/generated/items-${Date.now()}.jsonl`;
  writeFileSync(path, records.map((r) => JSON.stringify(r)).join("\n") + "\n");

  console.log(`\nWrote ${records.length} items to ${path}`);
  console.log(`Next: npm run content:validate -- ${path}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
