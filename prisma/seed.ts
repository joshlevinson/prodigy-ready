/**
 * Seeds the skill taxonomy and the world map.
 *
 * Idempotent — re-run it after editing src/content/skills.ts to pick up new skills without
 * disturbing existing progress.
 */

import { PrismaClient } from "../src/generated/prisma";
import { SKILLS } from "../src/content/skills";

const prisma = new PrismaClient();

/**
 * Zone names are flavor, never grade labels. A 13-year-old reading four years behind will
 * notice "Grade 4 Zone" instantly and stop playing — see the dignity constraint in the plan.
 */
const ZONES = [
  {
    key: "emberwood",
    name: "Emberwood Verge",
    requiredLevel: 1,
    domains: "vocab,grammar",
    tilemapKey: "forest",
  },
  {
    key: "ashfall",
    name: "Ashfall Reach",
    requiredLevel: 4,
    domains: "vocab,inference",
    tilemapKey: "wastes",
  },
  {
    key: "tideworks",
    name: "The Tideworks",
    requiredLevel: 8,
    domains: "grammar,inference",
    tilemapKey: "coast",
  },
  {
    key: "archive",
    name: "The Drowned Archive",
    requiredLevel: 12,
    domains: "comprehension,inference",
    tilemapKey: "ruins",
  },
];

async function main() {
  for (const s of SKILLS) {
    await prisma.skill.upsert({
      where: { code: s.code },
      create: {
        code: s.code,
        domain: s.domain,
        name: s.name,
        blurb: s.blurb,
        targetBand: s.targetBand,
      },
      update: { domain: s.domain, name: s.name, blurb: s.blurb, targetBand: s.targetBand },
    });
  }

  for (const z of ZONES) {
    await prisma.zone.upsert({ where: { key: z.key }, create: z, update: z });
  }

  const skillCount = await prisma.skill.count();
  const zoneCount = await prisma.zone.count();
  console.log(`seeded ${skillCount} skills, ${zoneCount} zones`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
