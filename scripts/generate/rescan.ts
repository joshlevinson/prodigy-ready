/**
 * Re-check the items already in the bank against the current rules.
 *
 * New checks are usually written because something bad reached the player, which means the
 * bank already contains more of it. Generation-time checking cannot help with what is
 * already imported, so this re-runs the rules over approved items and retires the failures.
 *
 *   npm run content:rescan            report only
 *   npm run content:rescan -- --fix   retire the failures
 */

import { PrismaClient } from "../../src/generated/prisma";
import { Mcq4Schema } from "../../src/content/itemSchema";
import { checkItem } from "./checks";

const prisma = new PrismaClient();

async function main() {
  const fix = process.argv.includes("--fix");
  const rows = await prisma.item.findMany({
    where: { status: "approved", type: "mcq4" },
    select: { id: true, payload: true, skill: { select: { code: true } } },
  });

  const failures: { id: string; code: string; stem: string; skill: string }[] = [];

  for (const row of rows) {
    const parsed = Mcq4Schema.safeParse(JSON.parse(row.payload));
    if (!parsed.success) {
      failures.push({ id: row.id, code: "unparseable", stem: "", skill: row.skill.code });
      continue;
    }
    const found = checkItem(parsed.data);
    if (found.length > 0) {
      failures.push({
        id: row.id,
        code: found[0].code,
        stem: parsed.data.stem,
        skill: row.skill.code,
      });
    }
  }

  const byCode = new Map<string, number>();
  for (const f of failures) byCode.set(f.code, (byCode.get(f.code) ?? 0) + 1);

  console.log(`${rows.length} approved items checked, ${failures.length} failing\n`);
  for (const [code, n] of [...byCode].sort((a, b) => b[1] - a[1])) {
    console.log(`  ${String(n).padStart(4)}  ${code}`);
  }

  if (!fix) {
    console.log("\nsample:");
    for (const f of failures.slice(0, 5)) console.log(`  [${f.code}] ${f.stem.slice(0, 100)}`);
    console.log("\nRe-run with --fix to retire these.");
    return;
  }

  for (const f of failures) {
    await prisma.item.update({
      where: { id: f.id },
      data: { status: "rejected", rejectCode: f.code },
    });
  }
  console.log(`\nretired ${failures.length} items`);

  // Retiring content can strand a skill, which strands the zone that draws on it.
  const left = await prisma.item.groupBy({ by: ["skillId"], where: { status: "approved" }, _count: true });
  const skills = await prisma.skill.findMany({ select: { id: true, code: true } });
  const have = new Map(left.map((r) => [r.skillId, r._count]));
  const thin = skills.filter((s) => (have.get(s.id) ?? 0) < 5);
  if (thin.length > 0) {
    console.log(`\nthin after retiring (fewer than 5 items): ${thin.map((s) => s.code).join(", ")}`);
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
