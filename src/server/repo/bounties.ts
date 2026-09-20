/** Bounty persistence: roll today's set, record progress, pay out. */

import { prisma } from "../db";
import {
  dayKey, describeBounty, rollDailyBounties, type BountyKind, type BountyView,
} from "@/content/bounties";
import { unlockedZones } from "@/content/zones";

/** Idempotent: safe to call on every page load. */
export async function ensureTodaysBounties(profileId: string): Promise<BountyView[]> {
  const day = dayKey();
  const character = await prisma.character.findUnique({ where: { profileId } });
  const level = character?.level ?? 1;

  const defs = rollDailyBounties(profileId, level, unlockedZones(level), day);

  for (const d of defs) {
    await prisma.bounty.upsert({
      where: {
        profileId_dayKey_kind_zoneKey: {
          profileId, dayKey: day, kind: d.kind, zoneKey: d.zoneKey,
        },
      },
      create: {
        profileId, dayKey: day, kind: d.kind, zoneKey: d.zoneKey,
        target: d.target, goldReward: d.goldReward, xpReward: d.xpReward,
      },
      // Never touch progress on a re-roll of the same day.
      update: {},
    });
  }

  return listTodaysBounties(profileId);
}

export async function listTodaysBounties(profileId: string): Promise<BountyView[]> {
  const rows = await prisma.bounty.findMany({
    where: { profileId, dayKey: dayKey() },
    orderBy: { createdAt: "asc" },
  });

  return rows.map((r) => ({
    id: r.id,
    kind: r.kind as BountyKind,
    zoneKey: r.zoneKey,
    target: r.target,
    progress: r.progress,
    goldReward: r.goldReward,
    xpReward: r.xpReward,
    claimed: r.claimedAt !== null,
    done: r.progress >= r.target,
    title: describeBounty({ kind: r.kind as BountyKind, zoneKey: r.zoneKey, target: r.target }),
  }));
}

/**
 * Add progress to matching bounties. Zone-scoped bounties only count in their zone;
 * progress is capped at the target so a big session can't bank credit toward tomorrow.
 */
export async function advanceBounties(
  profileId: string,
  kind: BountyKind,
  amount = 1,
  zoneKey?: string,
) {
  if (amount <= 0) return;

  const rows = await prisma.bounty.findMany({
    where: { profileId, dayKey: dayKey(), kind, claimedAt: null },
  });

  for (const r of rows) {
    if (r.zoneKey && r.zoneKey !== zoneKey) continue;
    if (r.progress >= r.target) continue;

    await prisma.bounty.update({
      where: { id: r.id },
      data: { progress: Math.min(r.target, r.progress + amount) },
    });
  }
}

/** For "reach a streak of N" — a high-water mark, not an accumulation. */
export async function recordStreak(profileId: string, streak: number) {
  const rows = await prisma.bounty.findMany({
    where: { profileId, dayKey: dayKey(), kind: "streak", claimedAt: null },
  });

  for (const r of rows) {
    if (streak > r.progress) {
      await prisma.bounty.update({
        where: { id: r.id },
        data: { progress: Math.min(r.target, streak) },
      });
    }
  }
}

export async function claimBounty(profileId: string, bountyId: string) {
  return prisma.$transaction(async (tx) => {
    const bounty = await tx.bounty.findUnique({ where: { id: bountyId } });
    if (!bounty || bounty.profileId !== profileId) throw new Error("unknown bounty");
    if (bounty.claimedAt) throw new Error("already claimed");
    if (bounty.progress < bounty.target) throw new Error("not finished");

    const character = await tx.character.findUnique({ where: { profileId } });
    if (!character) throw new Error("no character");

    await tx.bounty.update({ where: { id: bountyId }, data: { claimedAt: new Date() } });
    await tx.character.update({
      where: { id: character.id },
      data: { gold: character.gold + bounty.goldReward, xp: character.xp + bounty.xpReward },
    });

    return { gold: bounty.goldReward, xp: bounty.xpReward };
  });
}
