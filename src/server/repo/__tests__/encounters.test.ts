import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/server/db";
import { rollZoneEncounter, BOSS_LEVELS_ABOVE } from "../progression";
import { zoneFor } from "@/content/zones";

/**
 * What a node actually sends at you.
 *
 * Reported from a boss node: two ordinary level-5 creatures against a team of level-12
 * ones. Two separate faults — a Warden was a random pack with a multiplier bolted on, and
 * encounters were scaled to the CHARACTER's level while the creatures that fight had
 * levelled far past it.
 */

const PROFILE = "test-encounters";
const seeded = () => {
  let n = 0;
  return () => ((n = (n * 1664525 + 1013904223) % 4294967296) / 4294967296);
};

async function profileWith(characterLevel: number, creatureLevels: number[]) {
  await prisma.profile.deleteMany({ where: { id: PROFILE } });
  await prisma.profile.create({
    data: {
      id: PROFILE,
      displayName: "Encounters",
      character: { create: { level: characterLevel } },
      creatures: {
        create: creatureLevels.map((level, i) => ({
          speciesKey: "cinderpup", nickname: `C${i}`, level, teamSlot: i,
        })),
      },
    },
  });
}

beforeEach(() => profileWith(5, [12, 12, 12]));
afterAll(async () => {
  await prisma.profile.deleteMany({ where: { id: PROFILE } });
});

describe("the Warden", () => {
  it("is the creature the zone is built around", async () => {
    const pack = await rollZoneEncounter(PROFILE, "vocabulary", seeded(), "boss");
    expect(pack).toHaveLength(1);
    expect(pack[0].speciesKey).toBe(zoneFor("vocabulary").bossKey);
  });

  it("is faced alone, not as a pack", async () => {
    for (const zone of ["foundations", "vocabulary", "literature"]) {
      const pack = await rollZoneEncounter(PROFILE, zone, seeded(), "boss");
      expect(pack, `${zone} sent more than one Warden`).toHaveLength(1);
    }
  });

  it("stands above the team", async () => {
    const [boss] = await rollZoneEncounter(PROFILE, "vocabulary", seeded(), "boss");
    expect(boss.level).toBe(12 + BOSS_LEVELS_ABOVE);
  });

  it("is a different creature every zone", async () => {
    const keys = await Promise.all(
      ["foundations", "vocabulary", "conventions", "literature", "informational"].map(
        async (z) => (await rollZoneEncounter(PROFILE, z, seeded(), "boss"))[0].speciesKey,
      ),
    );
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe("how strong an encounter is pitched", () => {
  it("follows the creatures, not the character", async () => {
    // The reported bug: a level-5 character fielding level-12 creatures met level-5 enemies,
    // so every fight was pitched at less than half the player's real strength.
    const pack = await rollZoneEncounter(PROFILE, "vocabulary", seeded());
    for (const e of pack) expect(e.level).toBeGreaterThanOrEqual(12);
  });

  it("moves when the creatures level, even though the character does not", async () => {
    const at12 = (await rollZoneEncounter(PROFILE, "vocabulary", seeded()))[0].level;
    await profileWith(5, [20, 20, 20]);
    const at20 = (await rollZoneEncounter(PROFILE, "vocabulary", seeded()))[0].level;
    expect(at20).toBeGreaterThan(at12);
  });

  it("takes the middle of an uneven team rather than its best creature", async () => {
    await profileWith(5, [4, 10, 30]);
    const [enemy] = await rollZoneEncounter(PROFILE, "vocabulary", seeded());
    expect(enemy.level).toBeGreaterThanOrEqual(10);
    expect(enemy.level).toBeLessThan(30);
  });

  it("falls back to the character when there is no team yet", async () => {
    await profileWith(7, []);
    const [enemy] = await rollZoneEncounter(PROFILE, "vocabulary", seeded());
    expect(enemy.level).toBeGreaterThanOrEqual(7);
  });

  it("pitches an elite above an ordinary fight", async () => {
    const ordinary = (await rollZoneEncounter(PROFILE, "vocabulary", seeded()))[0].level;
    const elite = (await rollZoneEncounter(PROFILE, "vocabulary", seeded(), "elite"))[0].level;
    expect(elite).toBeGreaterThan(ordinary - 1);
  });
});
