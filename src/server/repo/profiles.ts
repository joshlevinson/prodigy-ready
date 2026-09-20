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
