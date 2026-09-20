/**
 * Coverage grid: approved items per skill per band.
 *
 * The number that matters is not the total — it's whether there are items at the bands he
 * is actually working in. A bank of 3,000 items with a hole at band 3 is a bank that can't
 * serve him.
 */

import { PrismaClient } from "../../src/generated/prisma";
import { SKILLS } from "../../src/content/skills";
import { BAND_MIN, BAND_MAX } from "../../src/server/engine/bands";

const prisma = new PrismaClient();

/** Items per skill/band below which selection starts repeating itself. */
const THIN = 6;

async function main() {
  const rows = await prisma.item.groupBy({
    by: ["skillId", "seedBand"],
    where: { status: "approved" },
    _count: { _all: true },
  });

  const skills = await prisma.skill.findMany({ select: { id: true, code: true } });
  const codeById = new Map(skills.map((s) => [s.id, s.code]));

  const grid = new Map<string, Map<number, number>>();
  for (const r of rows) {
    const code = codeById.get(r.skillId) ?? r.skillId;
    if (!grid.has(code)) grid.set(code, new Map());
    grid.get(code)!.set(r.seedBand, r._count._all);
  }

  const bands: number[] = [];
  for (let b = BAND_MIN; b <= BAND_MAX; b++) bands.push(b);

  console.log("\napproved items per skill per band\n");
  console.log(`${"skill".padEnd(26)}${bands.map((b) => String(b).padStart(5)).join("")}${"total".padStart(8)}`);
  console.log("-".repeat(26 + bands.length * 5 + 8));

  let total = 0;
  const holes: string[] = [];

  for (const skill of SKILLS) {
    const row = grid.get(skill.code) ?? new Map();
    let rowTotal = 0;
    const cells: string[] = [];

    for (const b of bands) {
      const wanted = skill.bands.includes(b);
      const n = row.get(b) ?? 0;
      rowTotal += n;

      if (!wanted) cells.push("    ·");
      else {
        cells.push(String(n).padStart(5));
        if (n < THIN) holes.push(`${skill.code} band ${b} (${n})`);
      }
    }

    total += rowTotal;
    console.log(`${skill.code.padEnd(26)}${cells.join("")}${String(rowTotal).padStart(8)}`);
  }

  console.log("-".repeat(26 + bands.length * 5 + 8));
  console.log(`${"total".padEnd(26)}${" ".repeat(bands.length * 5)}${String(total).padStart(8)}`);

  const passages = await prisma.passage.count({ where: { status: "approved" } });
  console.log(`\npassages: ${passages}`);

  if (holes.length > 0) {
    console.log(`\n${holes.length} thin cells (< ${THIN} items) — selection will repeat here:`);
    for (const h of holes.slice(0, 20)) console.log(`  ${h}`);
    if (holes.length > 20) console.log(`  ... and ${holes.length - 20} more`);
  } else if (total > 0) {
    console.log("\ncoverage looks healthy");
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
