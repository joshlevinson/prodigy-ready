/** Profile + character reads and writes. All DB access for players lives here. */

import { prisma } from "../db";
import { SEED_THETA } from "../engine/bands";

export interface ProfileSummary {
  id: string;
  displayName: string;
  avatarKey: string;
  level: number;
  xp: number;
  gold: number;
  hp: number;
  maxHp: number;
}

export async function listProfiles(): Promise<ProfileSummary[]> {
  const rows = await prisma.profile.findMany({
    include: { character: true },
    orderBy: { createdAt: "asc" },
  });

  return rows.map((p) => ({
    id: p.id,
    displayName: p.displayName,
    avatarKey: p.avatarKey,
    level: p.character?.level ?? 1,
    xp: p.character?.xp ?? 0,
    gold: p.character?.gold ?? 0,
    hp: p.character?.hp ?? 40,
    maxHp: p.character?.maxHp ?? 40,
  }));
}

export async function createProfile(displayName: string, avatarKey = "wanderer") {
  return prisma.profile.create({
    data: {
      displayName: displayName.trim(),
      avatarKey,
      character: { create: {} },
    },
    include: { character: true },
  });
}

export async function getProfile(profileId: string) {
  return prisma.profile.findUnique({
    where: { id: profileId },
    include: { character: true },
  });
}

/** Ability estimates per skill code, for selection and the dashboard. */
export async function getSkillStates(profileId: string) {
  const rows = await prisma.skillState.findMany({
    where: { profileId },
    include: { skill: true },
  });

  const thetaBySkill = new Map<string, number>();
  const attemptsBySkill = new Map<string, number>();
  const byCode = new Map<string, { theta: number; attempts: number; name: string; domain: string }>();

  for (const r of rows) {
    thetaBySkill.set(r.skillId, r.theta);
    attemptsBySkill.set(r.skillId, r.attemptCount);
    byCode.set(r.skill.code, {
      theta: r.theta,
      attempts: r.attemptCount,
      name: r.skill.name,
      domain: r.skill.domain,
    });
  }

  return { thetaBySkill, attemptsBySkill, byCode };
}

/** Read-modify-write of one skill estimate. Creates the row on first contact. */
export async function upsertSkillState(profileId: string, skillId: string, theta: number) {
  const existing = await prisma.skillState.findUnique({
    where: { profileId_skillId: { profileId, skillId } },
  });

  if (!existing) {
    return prisma.skillState.create({
      data: { profileId, skillId, theta, attemptCount: 1, lastSeenAt: new Date() },
    });
  }

  return prisma.skillState.update({
    where: { id: existing.id },
    data: { theta, attemptCount: existing.attemptCount + 1, lastSeenAt: new Date() },
  });
}

export async function currentTheta(profileId: string, skillId: string): Promise<number> {
  const row = await prisma.skillState.findUnique({
    where: { profileId_skillId: { profileId, skillId } },
  });
  return row?.theta ?? SEED_THETA;
}

// ---- destructive operations ---------------------------------------------------------------

/**
 * What a reset does NOT throw away: the reading record.
 *
 * `Attempt`, `SkillState` and `ItemState` are the measurement of how he actually reads —
 * weeks of it, and the only reason the adaptive engine serves him anything sensible. A
 * parent resetting almost always means "start the adventure again", not "forget what we
 * learned about my child", and wiping theta would drop him back to the band-4 default and
 * quietly re-teach the game everything it already knew.
 *
 * Deleting the profile outright is the operation for "forget all of it", and it says so.
 */
export async function resetProgress(profileId: string): Promise<void> {
  const profile = await prisma.profile.findUnique({ where: { id: profileId } });
  if (!profile) throw new Error(`no profile ${profileId}`);

  await prisma.$transaction([
    prisma.caughtCreature.deleteMany({ where: { profileId } }),
    prisma.run.deleteMany({ where: { profileId } }),
    prisma.battle.deleteMany({ where: { profileId } }),
    prisma.satchelItem.deleteMany({ where: { profileId } }),
    prisma.bounty.deleteMany({ where: { profileId } }),
    prisma.character.updateMany({
      where: { profileId },
      data: {
        level: 1,
        xp: 0,
        gold: 0,
        hp: 40,
        maxHp: 40,
        equipped: "",
        unlockedZones: "foundations",
        currentZoneId: null,
      },
    }),
  ]);
}

/** Everything, including the reading record. There is no undo. */
export async function deleteProfile(profileId: string): Promise<void> {
  // Every child table cascades from Profile, so this is one statement and no orphans.
  await prisma.profile.delete({ where: { id: profileId } });
}

/** How much would be lost, so the dashboard can say it before asking. */
export async function profileFootprint(profileId: string) {
  const [attempts, creatures, runs, firstAttempt] = await Promise.all([
    prisma.attempt.count({ where: { profileId } }),
    prisma.caughtCreature.count({ where: { profileId } }),
    prisma.run.count({ where: { profileId } }),
    prisma.attempt.findFirst({ where: { profileId }, orderBy: { createdAt: "asc" } }),
  ]);
  return { attempts, creatures, runs, since: firstAttempt?.createdAt ?? null };
}
