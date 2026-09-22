import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/server/db";
import { createProfile, resetProgress, deleteProfile, profileFootprint } from "../profiles";
import { ensureStarter, getTeam } from "../progression";
import { grantItem, getSatchel } from "../satchel";
import { startRun } from "../runs";

/**
 * Resetting and deleting a character.
 *
 * The property that matters most is what a RESET keeps. `Attempt` and `SkillState` are the
 * measurement of how the child actually reads — the only reason the adaptive engine serves
 * anything sensible — and a parent clicking "start again" because the wrong creature was
 * picked must not silently throw weeks of that away.
 */

const NAME = "test-admin-child";
let profileId = "";

/** A character partway through: levelled, carrying things, mid-run, with a reading record. */
async function playedFor(): Promise<string> {
  const profile = await createProfile(NAME, "stormcall");
  await ensureStarter(profile.id, "frostkit");
  await grantItem(profile.id, "salve", 2);
  await startRun(profile.id, "foundations");
  await prisma.character.update({
    where: { profileId: profile.id },
    data: { level: 9, xp: 400, gold: 250, unlockedZones: "foundations,vocabulary" },
  });

  const skill = await prisma.skill.findFirst();
  const item = await prisma.item.findFirst({ where: { status: "approved", type: "mcq4" } });
  if (skill && item) {
    await prisma.skillState.create({
      data: { profileId: profile.id, skillId: skill.id, theta: 0.42, attemptCount: 30 },
    });
    await prisma.attempt.create({
      data: { profileId: profile.id, itemId: item.id, correct: true, choiceIndex: 0, msElapsed: 900 },
    });
  }
  return profile.id;
}

beforeEach(async () => {
  await prisma.profile.deleteMany({ where: { displayName: NAME } });
  profileId = await playedFor();
});
afterAll(async () => {
  await prisma.profile.deleteMany({ where: { displayName: NAME } });
});

describe("resetting progress", () => {
  it("puts the character back to the beginning", async () => {
    await resetProgress(profileId);
    const character = await prisma.character.findUnique({ where: { profileId } });
    expect(character!.level).toBe(1);
    expect(character!.gold).toBe(0);
    expect(character!.unlockedZones).toBe("foundations");
  });

  it("takes the creatures, the satchel and any run with it", async () => {
    await resetProgress(profileId);
    expect(await getTeam(profileId)).toHaveLength(0);
    expect(await getSatchel(profileId)).toEqual({});
    expect(await prisma.run.count({ where: { profileId } })).toBe(0);
  });

  it("KEEPS the reading record", async () => {
    // The whole point. Wiping theta would drop him to the band-4 default and make the game
    // re-learn what it already knew about how he reads.
    await resetProgress(profileId);
    expect(await prisma.attempt.count({ where: { profileId } })).toBe(1);
    const state = await prisma.skillState.findFirst({ where: { profileId } });
    expect(state!.theta).toBe(0.42);
    expect(state!.attemptCount).toBe(30);
  });

  it("keeps the character itself, name and mark", async () => {
    await resetProgress(profileId);
    const profile = await prisma.profile.findUnique({ where: { id: profileId } });
    expect(profile!.displayName).toBe(NAME);
    expect(profile!.avatarKey).toBe("stormcall");
  });

  it("can be done twice without complaining", async () => {
    await resetProgress(profileId);
    await expect(resetProgress(profileId)).resolves.not.toThrow();
  });

  it("refuses a character that does not exist", async () => {
    await expect(resetProgress("no-such-profile")).rejects.toThrow(/no profile/);
  });
});

describe("deleting a character", () => {
  it("removes the character", async () => {
    await deleteProfile(profileId);
    expect(await prisma.profile.findUnique({ where: { id: profileId } })).toBeNull();
  });

  it("takes the reading record with it, unlike a reset", async () => {
    await deleteProfile(profileId);
    expect(await prisma.attempt.count({ where: { profileId } })).toBe(0);
    expect(await prisma.skillState.count({ where: { profileId } })).toBe(0);
  });

  it("leaves nothing orphaned behind", async () => {
    await deleteProfile(profileId);
    for (const n of [
      await prisma.caughtCreature.count({ where: { profileId } }),
      await prisma.run.count({ where: { profileId } }),
      await prisma.satchelItem.count({ where: { profileId } }),
      await prisma.character.count({ where: { profileId } }),
    ]) {
      expect(n).toBe(0);
    }
  });
});

describe("saying what would be lost", () => {
  it("counts the record before anything is destroyed", async () => {
    const before = await profileFootprint(profileId);
    expect(before.attempts).toBe(1);
    expect(before.creatures).toBe(1);
    expect(before.runs).toBe(1);
    expect(before.since).not.toBeNull();
  });

  it("reflects a reset afterwards", async () => {
    await resetProgress(profileId);
    const after = await profileFootprint(profileId);
    expect(after.creatures).toBe(0);
    expect(after.attempts, "a reset must not shrink the reading record").toBe(1);
  });
});
