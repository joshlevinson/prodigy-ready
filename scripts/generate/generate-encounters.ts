/**
 * Bulk generation of reading encounters.
 *
 * Signs run on five hand-authored scenes against roughly two Signs a route, so he meets a
 * repeat inside two runs. This is the generator that fixes that.
 *
 * The scene is the hard part and the failure is quiet: a model will happily write three
 * defensible actions and no evidence to choose between them. The prompt therefore asks for
 * the deciding DETAIL first and the story second, and the mechanical checks catch the
 * tells — a scene that draws its own conclusion, an "action" that is really a statement,
 * a reveal that just repeats the scene.
 *
 * Whether the good action genuinely follows from the scene is not mechanically checkable
 * (see the note in checks.ts) and is left to the judge in validate.ts.
 *
 *   npm run content:encounters -- --per-skill 3 --band 5
 *   npm run content:encounters -- --per-skill 2 --skills inf.predict,inf.tone-mood
 */

import { mkdirSync, writeFileSync } from "node:fs";
import { z } from "zod";
import { PASSAGE_DOMAINS, SKILLS, type SkillDef } from "../../src/content/skills";
import { EncounterSchema } from "../../src/content/itemSchema";
import { ENCOUNTER_SYSTEM, buildEncounterPrompt } from "./prompts";
import { topicFor } from "./topics";
import { checkOllama, providerFor, type GenerateRequest } from "./providers";
import { checkEncounter } from "./checks";
import { parseArgs } from "./args";
import { PrismaClient } from "../../src/generated/prisma";

const prisma = new PrismaClient();

/**
 * The skills a SCENE can actually test.
 *
 * Learned by reading all 58 of the first batch. Generating across every comprehension and
 * inference skill produced a lot of items that were fine as scenes and wrong as content:
 * `comp.text-structure` is about how a TEXT is organised and a scene is not a text, and
 * `inf.idioms` produced sound little mysteries that contained no idiom at all. Those would
 * have been served under the wrong skill and moved the wrong ability estimate.
 *
 * What remains is the set where "work it out from the evidence in front of you" IS the
 * skill. Idioms and figurative language belong in a passage, not a scene.
 */
const SCENE_SKILLS = new Set([
  "inf.conclusions",
  "inf.motivation",
  "inf.predict",
  "comp.cause-effect",
  "comp.key-details",
  "comp.cite-evidence",
  "comp.compare-contrast",
]);

const OUTPUT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["scene", "prompt", "actions", "reveal"],
  properties: {
    scene: { type: "string" },
    prompt: { type: "string" },
    actions: {
      type: "array",
      minItems: 2,
      maxItems: 3,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["label", "outcome", "result"],
        properties: {
          label: { type: "string" },
          outcome: { type: "string", enum: ["good", "neutral", "cost"] },
          result: { type: "string" },
        },
      },
    },
    reveal: { type: "string" },
  },
} as const;

export interface EncounterRecord {
  skillCode: string;
  band: number;
  topic: string;
  item: z.infer<typeof EncounterSchema>;
}

/** Scenes already in the bank, so a run does not rewrite the ones that exist. */
async function existingScenes(): Promise<string[]> {
  const rows = await prisma.item.findMany({
    where: { type: "encounter" },
    select: { payload: true },
  });
  return rows
    .map((r) => {
      const parsed = EncounterSchema.safeParse(JSON.parse(r.payload));
      return parsed.success ? parsed.data.scene : null;
    })
    .filter((s): s is string => s !== null);
}

async function main() {
  const args = parseArgs();
  const band = Number(args.band ?? 5);
  const perSkill = Number(args["per-skill"] ?? 3);
  const only = args.skills?.split(",").map((s) => s.trim());

  const skills: SkillDef[] = SKILLS.filter(
    (s) => SCENE_SKILLS.has(s.code) && (!only || only.includes(s.code)),
  );
  if (skills.length === 0) {
    console.error("No inference or comprehension skills matched. Check --skills.");
    process.exit(1);
  }

  // Scenes go to the scene model — see OLLAMA_SCENE_MODEL for the comparison.
  const provider = providerFor(args.provider ?? "ollama", "scene");
  if (provider.name === "ollama") await checkOllama();

  console.log(provider.describe());
  console.log(`${perSkill} scenes each for ${skills.length} skills at band ${band}\n`);

  const avoid = await existingScenes();
  const records: EncounterRecord[] = [];
  const rejected = new Map<string, number>();

  for (const skill of skills) {
    let kept = 0;
    for (let i = 0; i < perSkill; i++) {
      const topic = topicFor(Date.now() + i * 7919 + skill.code.length);
      const request: GenerateRequest = {
        customId: `${skill.code}-${i}`,
        system: ENCOUNTER_SYSTEM,
        prompt: buildEncounterPrompt({ skill, band, topic, avoidScenes: avoid.slice(-12) }),
        schema: OUTPUT_SCHEMA,
        maxTokens: 2500,
      };

      const [outcome] = await provider.run([request], `${skill.code} ${i + 1}/${perSkill}`);
      if (!outcome?.text) {
        rejected.set("no-response", (rejected.get("no-response") ?? 0) + 1);
        continue;
      }

      let raw: unknown;
      try {
        raw = { ...(JSON.parse(outcome.text) as object), type: "encounter" };
      } catch {
        rejected.set("unparseable", (rejected.get("unparseable") ?? 0) + 1);
        continue;
      }

      const parsed = EncounterSchema.safeParse(raw);
      if (!parsed.success) {
        // The commonest is "exactly one good action" — a model that marks two as good, or
        // none, has not understood that the choice is supposed to be decidable.
        const code = parsed.error.issues[0]?.message.slice(0, 40) ?? "schema";
        rejected.set(code, (rejected.get(code) ?? 0) + 1);
        continue;
      }

      const faults = checkEncounter(parsed.data);
      if (faults.length > 0) {
        for (const f of faults) rejected.set(f.code, (rejected.get(f.code) ?? 0) + 1);
        continue;
      }

      records.push({ skillCode: skill.code, band, topic, item: parsed.data });
      avoid.push(parsed.data.scene);
      kept++;
    }
    console.log(`  ${skill.code.padEnd(24)} ${kept}/${perSkill}`);
  }

  mkdirSync("content/generated", { recursive: true });
  const out = `content/generated/encounters-${Date.now()}.jsonl`;
  writeFileSync(out, records.map((r) => JSON.stringify(r)).join("\n"));

  console.log(`\n${records.length} scenes kept`);
  if (rejected.size > 0) {
    console.log("\nrejected:");
    for (const [code, n] of [...rejected].sort((a, b) => b[1] - a[1])) {
      console.log(`  ${String(n).padStart(4)}  ${code}`);
    }
  }
  console.log(`\nWrote ${out}`);
  console.log(`Next: npm run content:import-encounters -- ${out}`);

  await prisma.$disconnect();
}

void main();
