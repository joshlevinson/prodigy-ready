/**
 * Passages, and the comprehension items that hang off them.
 *
 * `package.json` has pointed at this file since the pipeline was built; it was never
 * written. That is why two of the five zones — The Deepwood and The Drowned Reach — have
 * no content at all: their skills are comprehension and inference, which need a text to
 * read, and `generate-items.ts` deliberately skips those domains for exactly that reason.
 *
 * The passage is the part that must be right. A question can be rejected cheaply; a
 * passage that reads two grades high poisons every item written about it, so readability
 * is a GATE here rather than a note in a report: a passage that misses its band is
 * regenerated, and if it keeps missing it is thrown away.
 *
 * Flow — passages go straight to the database (they are the thing items point at), the
 * items go to JSONL for the existing validate → import path, same as every other item.
 *
 *   npm run content:passages -- --count 12 --band 5
 *   npm run content:passages -- --count 4 --domains literature
 */

import { mkdirSync, writeFileSync } from "node:fs";
import { z } from "zod";
import { PASSAGE_DOMAINS, SKILLS, type SkillDef } from "../../src/content/skills";
import { Mcq4Schema } from "../../src/content/itemSchema";
import {
  buildPassagePrompt, buildPassageQuestionPrompt, PASSAGE_QUESTION_SYSTEM,
} from "./prompts";
import { topicFor } from "./topics";
import { checkOllama, providerFor, type GenerateRequest } from "./providers";
import { score, withinTarget, GRADE_TOLERANCE } from "./readability";
import { parseArgs } from "./args";
import { sanitizeItem } from "./checks";
import { PrismaClient } from "../../src/generated/prisma";

const prisma = new PrismaClient();

/** Long enough to ask real inference questions, short enough not to be a wall of text. */
const WORDS_FOR_BAND: Record<number, number> = {
  2: 120, 3: 150, 4: 180, 5: 220, 6: 260, 7: 300, 8: 340,
};

/** Items written against one passage. A passage nobody revisits is wasted effort. */
const ITEMS_PER_PASSAGE = 6;
/** How many times a passage may miss its reading band before it is abandoned. */
const READABILITY_ATTEMPTS = 3;
/**
 * The shortest a passage may be, as a share of the words asked for.
 *
 * Length is gated because otherwise the model discovers the cheapest way to hit a reading
 * level: write less. Early runs produced 102-word passages against a 220-word target, which
 * pass every index and are far too thin to ask six comprehension questions about.
 */
const MIN_LENGTH_SHARE = 0.75;

const PassageSchema = z.object({
  title: z.string().min(3),
  body: z.string().min(200),
});

const PASSAGE_OUTPUT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["title", "body"],
  properties: {
    title: { type: "string" },
    body: { type: "string" },
  },
} as const;

/** The items carry a skillCode, because one passage serves several skills at once. */
const QuestionSchema = Mcq4Schema.extend({ skillCode: z.string() });
const QuestionsResponseSchema = z.object({ items: z.array(QuestionSchema) });

const QUESTIONS_OUTPUT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["items"],
  properties: {
    items: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: [
          "type", "skillCode", "stem", "options", "correctIndex",
          "teach", "rationales", "hintEliminates",
        ],
        properties: {
          type: { type: "string", enum: ["mcq4"] },
          skillCode: { type: "string" },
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

export interface PassageItemRecord {
  skillCode: string;
  band: number;
  topic: string;
  passageId: string;
  item: z.infer<typeof Mcq4Schema>;
}

function parseFirst<T>(schema: z.ZodType<T>, text: string | null): T | null {
  if (!text) return null;
  try {
    return schema.parse(JSON.parse(text));
  } catch {
    return null;
  }
}

/**
 * Write one passage at a target band, rejecting anything that misses it.
 *
 * Both indices have to agree. Flesch-Kincaid alone is gameable by chopping sentences into
 * fragments, which reads *worse* while scoring better; Gunning Fog catches that.
 */
async function writePassage(
  provider: ReturnType<typeof providerFor>,
  band: number,
  topic: string,
): Promise<{ title: string; body: string; fk: number; fog: number; grade: number } | null> {
  const words = WORDS_FOR_BAND[band] ?? 220;

  for (let attempt = 0; attempt < READABILITY_ATTEMPTS; attempt++) {
    const request: GenerateRequest = {
      customId: `passage-${band}-${attempt}`,
      system: PASSAGE_QUESTION_SYSTEM,
      prompt: buildPassagePrompt({ band, topic, wordCount: words }),
      schema: PASSAGE_OUTPUT_SCHEMA,
      maxTokens: 2000,
    };

    const [outcome] = await provider.run([request], `passage ${topic}`);
    const parsed = parseFirst(PassageSchema, outcome?.text ?? null);
    if (!parsed) continue;

    const reading = score(parsed.body);
    if (reading.words < words * MIN_LENGTH_SHARE) {
      console.log(
        `    ${reading.words} words against ${words} asked for — too thin, rewriting`,
      );
      continue;
    }
    if (withinTarget(parsed.body, band)) {
      return { ...parsed, fk: reading.fk, fog: reading.fog, grade: reading.grade };
    }
    console.log(
      `    reads at grade ${reading.grade.toFixed(1)} ` +
        `(FK ${reading.fk.toFixed(1)} / Fog ${reading.fog.toFixed(1)}) ` +
        `against band ${band} (+${GRADE_TOLERANCE}) — rewriting`,
    );
  }
  return null;
}

async function main() {
  const args = parseArgs();
  const band = Number(args.band ?? 5);
  const count = Number(args.count ?? 8);
  const onlyDomains = args.domains?.split(",").map((s) => s.trim());

  const skills = SKILLS.filter(
    (s) => PASSAGE_DOMAINS.has(s.domain) && (!onlyDomains || onlyDomains.includes(s.domain)),
  );
  if (skills.length === 0) {
    console.error("No passage-linked skills matched. Check --domains.");
    process.exit(1);
  }

  const provider = providerFor(args.provider ?? "ollama");
  if (provider.name === "ollama") await checkOllama();

  console.log(`${provider.describe()}`);
  console.log(`${count} passages at band ${band}, ${skills.length} skills, ` +
    `${ITEMS_PER_PASSAGE} items each\n`);

  const records: PassageItemRecord[] = [];
  let abandoned = 0;

  for (let i = 0; i < count; i++) {
    const topic = topicFor(Date.now() + i * 7919);
    process.stdout.write(`[${i + 1}/${count}] ${topic}\n`);

    const passage = await writePassage(provider, band, topic);
    if (!passage) {
      abandoned++;
      console.log("    abandoned — could not hit the reading band\n");
      continue;
    }

    const row = await prisma.passage.create({
      data: {
        title: passage.title,
        topic,
        body: passage.body,
        targetBand: band,
        wordCount: passage.body.trim().split(/\s+/).length,
        readabilityFk: passage.fk,
        readabilityFog: passage.fog,
        status: "approved",
        source: "ollama",
      },
    });

    // The skills this passage will be questioned on. Spread across the strand rather than
    // hammering one, so a run's worth of comprehension questions is not all main-idea.
    const forThis = skills.slice(i % skills.length).concat(skills.slice(0, i % skills.length));
    const chosen = forThis.slice(0, Math.min(3, forThis.length));

    const [outcome] = await provider.run(
      [{
        customId: `questions-${row.id}`,
        system: PASSAGE_QUESTION_SYSTEM,
        prompt: buildPassageQuestionPrompt(
          passage.body, passage.title, chosen, band, ITEMS_PER_PASSAGE,
        ),
        schema: QUESTIONS_OUTPUT_SCHEMA,
        maxTokens: 4000,
      }],
      `questions for ${passage.title}`,
    );

    const parsed = parseFirst(QuestionsResponseSchema, outcome?.text ?? null);
    const known = new Set(skills.map((s) => s.code));
    let kept = 0;

    for (const raw of parsed?.items ?? []) {
      const { skillCode, ...item } = raw;
      // A model-chosen skill code that does not exist is dropped rather than guessed at.
      if (!known.has(skillCode)) continue;
      const cleaned = sanitizeItem(item);
      if (!cleaned) continue;
      records.push({ skillCode, band, topic, passageId: row.id, item: cleaned });
      kept++;
    }

    console.log(
      `    "${passage.title}" — grade ${passage.grade.toFixed(1)}, ${row.wordCount} words, ` +
        `${kept}/${ITEMS_PER_PASSAGE} items\n`,
    );
  }

  mkdirSync("content/generated", { recursive: true });
  const out = `content/generated/passage-items-${Date.now()}.jsonl`;
  writeFileSync(out, records.map((r) => JSON.stringify(r)).join("\n"));

  console.log(`\n${records.length} items from ${count - abandoned} passages`);
  if (abandoned > 0) console.log(`${abandoned} passages abandoned on readability`);
  console.log(`\nWrote ${out}`);
  console.log(`Next: npm run content:validate -- ${out}`);

  await prisma.$disconnect();
}

void main();
