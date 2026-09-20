/**
 * Loads approved items into the database.
 *
 * Seed difficulty comes from the band the item was generated for — the engine takes over
 * from there and drifts it toward what it actually turns out to be.
 *
 *   npm run content:import -- content/generated/items-123.approved.jsonl
 */

import { readFileSync } from "node:fs";
import { z } from "zod";
import { PrismaClient } from "../../src/generated/prisma";
import { Mcq4Schema } from "../../src/content/itemSchema";
import { bandToLogit } from "../../src/server/engine/bands";
import { parseArgs } from "./args";

const prisma = new PrismaClient();

const RecordSchema = z.object({
  skillCode: z.string(),
  band: z.number(),
  item: Mcq4Schema,
  passageId: z.string().optional(),
});

async function main() {
  const args = parseArgs();
  const path = args._;
  if (!path) {
    console.error("Usage: npm run content:import -- <path/to/items.approved.jsonl>");
    process.exit(1);
  }

  const lines = readFileSync(path, "utf8").trim().split("\n").filter(Boolean);
  const records = lines.map((l) => RecordSchema.parse(JSON.parse(l)));

  const skills = await prisma.skill.findMany({ select: { id: true, code: true } });
  const idByCode = new Map(skills.map((s) => [s.code, s.id]));

  let imported = 0;
  const missing = new Set<string>();

  for (const r of records) {
    const skillId = idByCode.get(r.skillCode);
    if (!skillId) {
      missing.add(r.skillCode);
      continue;
    }

    await prisma.item.create({
      data: {
        skillId,
        passageId: r.passageId ?? null,
        type: r.item.type,
        payload: JSON.stringify(r.item),
        difficulty: bandToLogit(r.band),
        seedBand: r.band,
        status: "approved",
        source: "claude",
      },
    });
    imported++;
  }

  console.log(`imported ${imported}/${records.length} items`);
  if (missing.size > 0) {
    console.warn(`unknown skill codes (run npm run db:seed?): ${[...missing].join(", ")}`);
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
