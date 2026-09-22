import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/server/db";
import { createProfile } from "../profiles";
import { ensureStarter, getTeam } from "../progression";
import { avatarFor, AVATARS } from "@/content/avatars";

/**
 * Starting out.
 *
 * `ensureStarter` has always accepted a preferred creature and nothing ever passed one, so
 * every player was quietly given the first starter in the list and never asked. These pin
 * the choice actually reaching the database.
 */

const NAMES = ["test-onboard-a", "test-onboard-b", "test-onboard-c"];

beforeEach(async () => {
  await prisma.profile.deleteMany({ where: { displayName: { in: NAMES } } });
});
afterAll(async () => {
  await prisma.profile.deleteMany({ where: { displayName: { in: NAMES } } });
});

describe("choosing a companion", () => {
  it("gives you the creature you picked", async () => {
    const profile = await createProfile(NAMES[0]);
    await ensureStarter(profile.id, "frostkit");

    const team = await getTeam(profile.id);
    expect(team).toHaveLength(1);
    expect(team[0].speciesKey).toBe("frostkit");
  });

  it("honours each of the three", async () => {
    for (const [i, key] of ["cinderpup", "frostkit", "mireling"].entries()) {
      const profile = await createProfile(NAMES[i]);
      await ensureStarter(profile.id, key);
      expect((await getTeam(profile.id))[0].speciesKey).toBe(key);
    }
  });

  it("puts it on the team rather than the bench", async () => {
    const profile = await createProfile(NAMES[0]);
    await ensureStarter(profile.id, "mireling");
    const row = await prisma.caughtCreature.findFirst({ where: { profileId: profile.id } });
    expect(row!.teamSlot).toBe(0);
    expect(row!.level).toBe(1);
  });

  it("ignores a creature that is not a starter", async () => {
    // A tampered request must not hand out a Megalodon on day one.
    const profile = await createProfile(NAMES[0]);
    await ensureStarter(profile.id, "megalodon");
    expect((await getTeam(profile.id))[0].speciesKey).not.toBe("megalodon");
  });

  it("never gives a second starter to an existing character", async () => {
    const profile = await createProfile(NAMES[0]);
    await ensureStarter(profile.id, "frostkit");
    await ensureStarter(profile.id, "cinderpup");
    expect(await getTeam(profile.id)).toHaveLength(1);
  });
});

describe("the mark you chose", () => {
  it("is saved with the character", async () => {
    const profile = await createProfile(NAMES[0], "stormcall");
    const row = await prisma.profile.findUnique({ where: { id: profile.id } });
    expect(row!.avatarKey).toBe("stormcall");
  });

  it("resolves every mark on offer", () => {
    for (const a of AVATARS) expect(avatarFor(a.key).key).toBe(a.key);
  });

  it("falls back rather than breaking on an unknown one", () => {
    // An old save should never fail to load because a mark was renamed.
    expect(avatarFor("no-such-mark").key).toBe(AVATARS[0].key);
    expect(avatarFor(null).key).toBe(AVATARS[0].key);
  });
});
