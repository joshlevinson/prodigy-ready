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
import { checkOllama, providerFor, OLLAMA_MODEL, type GenerateRequest } from "./providers";
import { parseArgs } from "./args";
import { sanitizeItem } from "./checks";
import { PrismaClient } from "../../src/generated/prisma";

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

/** Existing approved stems per skill code, so generation can avoid repeating them. */
async function loadExistingStems(): Promise<Map<string, string[]>> {
  const prisma = new PrismaClient();
  const byCode = new Map<string, string[]>();

  try {
    const rows = await prisma.item.findMany({
      where: { status: "approved" },
      select: { payload: true, skill: { select: { code: true } } },
    });

    for (const row of rows) {
      try {
        const { stem } = JSON.parse(row.payload) as { stem: string };
        const code = row.skill.code;
        byCode.set(code, [...(byCode.get(code) ?? []), stem]);
      } catch {
        // A malformed payload shouldn't stop a generation run.
      }
    }
  } catch {
    // No database yet is fine — there is simply nothing to avoid.
  } finally {
    await prisma.$disconnect();
  }

  return byCode;
}

async function main() {
  const args = parseArgs();

  const provider = providerFor(args.provider ?? "ollama");
  if (provider.name === "ollama") await checkOllama(OLLAMA_MODEL);
  console.log(`generating with ${provider.describe()}\n`);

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

  // What the bank already holds, so requests can ask for something new. This was passed
  // empty before, and 17% of a real run came back as near-duplicates of existing items.
  const existingStems = await loadExistingStems();

  const requests: GenerateRequest[] = [];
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
          customId,
          system: SYSTEM_PROMPT,
          schema: OUTPUT_SCHEMA,
          prompt: buildItemPrompt({
            skill,
            band,
            count: ITEMS_PER_REQUEST,
            topic,
            // A sample rather than everything: a long list eats context and the model
            // reads the first few most carefully anyway.
            avoidStems: (existingStems.get(skill.code) ?? []).slice(0, 12),
          }),
        });
      }
    }
  }

  console.log(
    `Generating ~${requests.length * ITEMS_PER_REQUEST} items across ${targets.length} skills`,
  );

  const outcomes = await provider.run(requests, "items");

  const records: GeneratedRecord[] = [];
  let failed = 0;

  for (const o of outcomes) {
    if (!o.text) {
      failed++;
      continue;
    }
    const spec = specs.get(o.customId);
    if (!spec) continue;

    try {
      const parsed = ResponseSchema.parse(JSON.parse(o.text));
      for (const item of parsed.items) {
        // Sanitize before anything else touches it: small models leak the JSON
        // structure's own punctuation into string values.
        records.push({
          skillCode: spec.skill.code, band: spec.band, topic: spec.topic,
          item: sanitizeItem(item),
        });
      }
    } catch {
      failed++;
    }
  }

  if (failed > 0) console.warn(`\n${failed}/${outcomes.length} requests produced nothing usable`);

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
