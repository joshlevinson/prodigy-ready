import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/server/db";
import { loadBattle, saveBattle, closeBattles } from "../battles";
import { newBattle, type Combatant } from "@/server/engine/battle";

/**
 * Resuming a fight.
 *
 * Reported: "if I refresh the page, the enemy is back to full health, and my creatures are
 * back to the health they had when they started the fight." The battle lived only in the
 * browser's statechart, and the page rolled a FRESH encounter on every load — so a refresh
 * healed the enemy, undid the team's damage, and handed out a new random opponent. A bad
 * matchup could be rerolled until it was a good one.
 */

const PROFILE = "test-battles";

const mob = (hp: number): Combatant => ({
  id: "p1", speciesKey: "cinderpup", name: "Ash", element: "ember",
  spriteKey: "cinderpup1", level: 10, hp, maxHp: 60, attack: 10,
});

const foe = (hp: number): Combatant => ({
  id: "e1", speciesKey: "raptor", name: "Raptor", element: "frost",
  spriteKey: "raptor", level: 10, hp, maxHp: 90, attack: 5, rarity: 1,
});

const hurt = () => {
  const s = newBattle([mob(23)], [foe(41)]);
  return { ...s, focus: 5, streak: 3, turns: 4 };
};

beforeEach(async () => {
  await prisma.profile.deleteMany({ where: { id: PROFILE } });
  await prisma.profile.create({ data: { id: PROFILE, displayName: "Battles" } });
});
afterAll(async () => {
  await prisma.profile.deleteMany({ where: { id: PROFILE } });
});

describe("a fight in progress", () => {
  it("is nothing to resume before one starts", async () => {
    expect(await loadBattle(PROFILE, "n0-0")).toBeNull();
  });

  it("comes back with both sides' health intact", async () => {
    await saveBattle(PROFILE, "n0-0", hurt());
    const back = await loadBattle(PROFILE, "n0-0");
    expect(back!.team[0].hp, "the team was healed by refreshing").toBe(23);
    expect(back!.enemies[0].hp, "the enemy was healed by refreshing").toBe(41);
  });

  it("comes back as the same enemy, not a new roll", async () => {
    await saveBattle(PROFILE, "n0-0", hurt());
    const back = await loadBattle(PROFILE, "n0-0");
    expect(back!.enemies[0].id).toBe("e1");
    expect(back!.enemies[0].speciesKey).toBe("raptor");
  });

  it("keeps the rest of the turn state", async () => {
    await saveBattle(PROFILE, "n0-0", hurt());
    const back = await loadBattle(PROFILE, "n0-0");
    expect(back!.focus).toBe(5);
    expect(back!.streak).toBe(3);
    expect(back!.turns).toBe(4);
  });

  it("keeps one row per fight however often it is saved", async () => {
    for (let i = 0; i < 5; i++) await saveBattle(PROFILE, "n0-0", hurt());
    expect(await prisma.battle.count({ where: { profileId: PROFILE } })).toBe(1);
  });

  it("does not resume on a different node", async () => {
    await saveBattle(PROFILE, "n0-0", hurt());
    expect(await loadBattle(PROFILE, "n1-0")).toBeNull();
  });

  it("is not resumable once it has ended", async () => {
    // Otherwise a refresh after winning drops him back into the fight he just banked.
    await saveBattle(PROFILE, "n0-0", hurt());
    await closeBattles(PROFILE, "won");
    expect(await loadBattle(PROFILE, "n0-0")).toBeNull();
  });

  it("refuses to resume a state that has already resolved", async () => {
    await saveBattle(PROFILE, "n0-0", { ...hurt(), outcome: "won" });
    expect(await loadBattle(PROFILE, "n0-0")).toBeNull();
  });

  it("ignores a state that does not parse", async () => {
    await prisma.battle.create({
      data: { profileId: PROFILE, enemyKey: "n0-0", state: "{\"nonsense\":true}" },
    });
    expect(await loadBattle(PROFILE, "n0-0")).toBeNull();
  });
});
