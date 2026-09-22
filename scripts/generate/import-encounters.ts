/**
 * Loads generated scenes into the bank.
 *
 * Separate from import.ts because an encounter is not a question: no key, no rationales,
 * no position balancing. Same gate though — the schema and the mechanical checks run again
 * here, so a file edited by hand between generation and import cannot slip anything in.
 *
 *   npm run content:import-encounters -- content/generated/encounters-123.jsonl
 */

import { readFileSync } from "node:fs";
import { z } from "zod";
import { PrismaClient } from "../../src/generated/prisma";
import { EncounterSchema } from "../../src/content/itemSchema";
import { bandToLogit } from "../../src/server/engine/bands";
import { checkEncounter } from "./checks";
import { parseArgs } from "./args";

const prisma = new PrismaClient();

const RecordSchema = z.object({
  skillCode: z.string(),
  band: z.number(),
  item: EncounterSchema,
});

async function main() {
  const args = parseArgs();
  const file = args._ ?? process.argv[2];
  if (!file) {
    console.error("Usage: npm run content:import-encounters -- <file.jsonl>");
    process.exit(1);
  }

  const skills = await prisma.skill.findMany({ select: { id: true, code: true } });
  const idByCode = new Map(skills.map((s) => [s.code, s.id]));

  const lines = readFileSync(file, "utf8").trim().split("\n").filter(Boolean);
  let imported = 0;
  const skipped = new Map<string, number>();
  const note = (code: string) => skipped.set(code, (skipped.get(code) ?? 0) + 1);

  for (const line of lines) {
    const parsed = RecordSchema.safeParse(JSON.parse(line));
    if (!parsed.success) {
      note("schema");
      continue;
    }
    const { skillCode, band, item } = parsed.data;

    const skillId = idByCode.get(skillCode);
    if (!skillId) {
      note(`unknown skill ${skillCode}`);
      continue;
    }
    const faults = checkEncounter(item);
    if (faults.length > 0) {
      note(faults[0].code);
      continue;
    }

    await prisma.item.create({
      data: {
        skillId,
        type: "encounter",
        payload: JSON.stringify(item),
        difficulty: bandToLogit(band),
        seedBand: band,
        status: "approved",
        source: "ollama",
      },
    });
    imported++;
  }

  console.log(`imported ${imported}/${lines.length} scenes`);
  for (const [code, n] of [...skipped].sort((a, b) => b[1] - a[1])) {
    console.log(`  skipped ${n}: ${code}`);
  }

  await prisma.$disconnect();
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
