/**
 * Imports the hand-authored starter bank, so the game is playable before spending anything
 * on generation. Idempotent: clears prior fixture-sourced items, leaves generated ones.
 *
 *   npm run content:fixtures
 */

import { PrismaClient } from "../../src/generated/prisma";
import { STARTER_ITEMS } from "../../content/fixtures/starter";
import { ENCOUNTER_FIXTURES } from "../../content/fixtures/encounters";
import { bandToLogit } from "../../src/server/engine/bands";
import { balancePositions } from "./checks";

const prisma = new PrismaClient();

async function main() {
  const skills = await prisma.skill.findMany({ select: { id: true, code: true } });
  const idByCode = new Map(skills.map((s) => [s.code, s.id]));

  if (idByCode.size === 0) {
    console.error("No skills in the database. Run `npm run db:seed` first.");
    process.exit(1);
  }

  // Deleting items cascades to Attempt rows, which silently wipes answer history while
  // leaving SkillState behind — the dashboard then shows ability with no attempts to
  // back it. Fine while iterating on the bank, destructive once anyone is really playing.
  const attemptsAtRisk = await prisma.attempt.count({
    where: { item: { source: "fixture" } },
  });

  if (attemptsAtRisk > 0 && process.argv.includes("--force") === false) {
    console.error(
      `${attemptsAtRisk} recorded answers reference the current fixture items.\n` +
        "Re-importing deletes them and leaves skill estimates without evidence.\n" +
        "Re-run with --force if that's what you want.",
    );
    process.exit(1);
  }

  const removed = await prisma.item.deleteMany({ where: { source: "fixture" } });

  // Authored with the answer first for readability; never shipped that way.
  const balanced = balancePositions(STARTER_ITEMS.map((f) => f.item));

  let imported = 0;
  const missing = new Set<string>();

  for (const [i, f] of STARTER_ITEMS.entries()) {
    const skillId = idByCode.get(f.skillCode);
    if (!skillId) {
      missing.add(f.skillCode);
      continue;
    }

    await prisma.item.create({
      data: {
        skillId,
        type: "mcq4",
        payload: JSON.stringify(balanced[i]),
        difficulty: bandToLogit(f.band),
        seedBand: f.band,
        status: "approved",
        source: "fixture",
      },
    });
    imported++;
  }

  // Reading encounters. Same bank, different shape: a scene and actions rather than a
  // question, so they are never position-balanced and never presented as an mcq4.
  let encounters = 0;
  for (const f of ENCOUNTER_FIXTURES) {
    const skillId = idByCode.get(f.skillCode);
    if (!skillId) {
      missing.add(f.skillCode);
      continue;
    }
    await prisma.item.create({
      data: {
        skillId,
        type: "encounter",
        payload: JSON.stringify(f.item),
        difficulty: bandToLogit(f.band),
        seedBand: f.band,
        status: "approved",
        source: "fixture",
      },
    });
    encounters++;
  }

  console.log(`replaced ${removed.count} fixture items with ${imported} questions and ${encounters} encounters`);
  if (missing.size > 0) console.warn(`unknown skills: ${[...missing].join(", ")}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
