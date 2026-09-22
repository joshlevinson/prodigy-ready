/**
 * Item reads. Everything crossing this boundary is Zod-parsed — the `payload` column is a
 * JSON string (portability contract), so this is the only place that's allowed to know it.
 */

import { prisma } from "../db";
import { parsePayload, type ItemPayload } from "@/content/itemSchema";
import type { Candidate } from "../engine/select";

export interface LoadedItem {
  id: string;
  skillId: string;
  skillCode: string;
  difficulty: number;
  payload: ItemPayload;
  passage: { id: string; title: string; body: string } | null;
}

/**
 * Candidate pool for selection. Deliberately loads only the columns selection scores on —
 * the payload is fetched once, after the pick is made.
 */
export async function candidatesFor(
  profileId: string,
  opts: { passageId?: string | null; domains?: string[]; type?: string } = {},
): Promise<Candidate[]> {
  const rows = await prisma.item.findMany({
    where: {
      status: "approved",
      // Encounters live in the same table but are not questions — they have actions and
      // outcomes, not a key. Serving one to a battle would throw in `present()`.
      type: opts.type ?? "mcq4",
      // A dungeon fight draws only from its passage; an overworld fight draws only from
      // short items, never a passage question ripped out of its context.
      passageId: opts.passageId ?? null,
      ...(opts.domains?.length ? { skill: { domain: { in: opts.domains } } } : {}),
    },
    select: {
      id: true,
      skillId: true,
      difficulty: true,
      itemStates: {
        where: { profileId },
        select: { timesSeen: true, nextDueAt: true },
      },
    },
  });

  return rows.map((r) => ({
    itemId: r.id,
    skillId: r.skillId,
    difficulty: r.difficulty,
    timesSeen: r.itemStates[0]?.timesSeen ?? 0,
    nextDueAt: r.itemStates[0]?.nextDueAt ?? null,
  }));
}

export async function loadItem(itemId: string): Promise<LoadedItem | null> {
  const row = await prisma.item.findUnique({
    where: { id: itemId },
    include: { skill: true, passage: true },
  });
  if (!row) return null;

  return {
    id: row.id,
    skillId: row.skillId,
    skillCode: row.skill.code,
    difficulty: row.difficulty,
    payload: parsePayload(row.payload),
    passage: row.passage
      ? { id: row.passage.id, title: row.passage.title, body: row.passage.body }
      : null,
  };
}

export async function updateItemDifficulty(itemId: string, difficulty: number) {
  await prisma.item.update({ where: { id: itemId }, data: { difficulty } });
}

/** Coverage grid: how many approved items exist per skill per band. Shows the holes. */
export async function coverageReport() {
  const rows = await prisma.item.groupBy({
    by: ["skillId", "seedBand", "status"],
    _count: { _all: true },
  });

  const skills = await prisma.skill.findMany({ select: { id: true, code: true } });
  const codeById = new Map(skills.map((s) => [s.id, s.code]));

  return rows.map((r) => ({
    skillCode: codeById.get(r.skillId) ?? r.skillId,
    band: r.seedBand,
    status: r.status,
    count: r._count._all,
  }));
}
