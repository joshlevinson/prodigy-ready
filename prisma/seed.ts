/**
 * Seeds the skill taxonomy and the world map.
 *
 * Idempotent — re-run it after editing src/content/skills.ts to pick up new skills without
 * disturbing existing progress.
 */

import { PrismaClient } from "../src/generated/prisma";
import { SKILLS } from "../src/content/skills";
import { ZONES } from "../src/content/zones";

const prisma = new PrismaClient();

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
    const row = {
      key: z.key,
      name: z.name,
      blurb: z.blurb,
      domain: z.domain,
      element: z.element,
      requiredLevel: z.requiredLevel,
      ordinal: z.ordinal,
    };
    await prisma.zone.upsert({ where: { key: z.key }, create: row, update: row });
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
