import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/server/db";
import { nextEncounter, takeEncounterAction } from "../encounters";
import { nextQuestion } from "../practice";
import { ENCOUNTER_REWARDS } from "@/server/engine/encounter";
import { getSatchel } from "../satchel";

/**
 * Serving a Sign, against the real database.
 *
 * Encounters share the item table with questions, which is the hazard worth a test: a
 * battle that drew one would hand an mcq4 renderer a scene with no options and throw.
 */

const PROFILE = "test-signs";

beforeEach(async () => {
  await prisma.profile.deleteMany({ where: { id: PROFILE } });
  await prisma.profile.create({
    data: {
      id: PROFILE,
      displayName: "Signs",
      character: { create: { level: 5, gold: 100 } },
      creatures: {
        create: [{ speciesKey: "cinderpup", nickname: "Ash", level: 10, teamSlot: 0 }],
      },
    },
  });
});
afterAll(async () => {
  await prisma.profile.deleteMany({ where: { id: PROFILE } });
});

describe("serving a Sign", () => {
  it("finds one", async () => {
    const served = await nextEncounter(PROFILE);
    expect(served, "no encounters in the bank — run content:fixtures").toBeTruthy();
    expect(served!.presented.type).toBe("encounter");
  });

  it("hands over the scene and the actions, and nothing else", async () => {
    const served = await nextEncounter(PROFILE);
    const presented = served!.presented as unknown as Record<string, unknown>;
    expect(presented.scene).toBeTruthy();
    expect(Array.isArray(presented.actions)).toBe(true);
    // The outcomes and the reveal are the answer. They stay server-side until he commits.
    expect(presented.reveal).toBeUndefined();
    expect(JSON.stringify(presented)).not.toContain("\"outcome\"");
  });

  it("never leaks into the question pool", async () => {
    // Battles draw from the same table. An encounter served to a battle would throw in
    // `present()`, because it has no stem and no options.
    for (let i = 0; i < 40; i++) {
      const q = await nextQuestion(PROFILE, {});
      if (!q) break;
      expect(q.presented.type).toBe("mcq4");
      expect(q.presented.options).toHaveLength(4);
    }
  });
});

describe("taking an action", () => {
  async function actWith(kind: "good" | "cost") {
    const served = await nextEncounter(PROFILE);
    const row = await prisma.item.findUnique({ where: { id: served!.presented.itemId } });
    const payload = JSON.parse(row!.payload) as {
      actions: { outcome: string }[];
    };
    const index = payload.actions.findIndex((a) => a.outcome === kind);
    return {
      itemId: served!.presented.itemId,
      index,
      outcome: index >= 0 ? await takeEncounterAction(PROFILE, served!.presented.itemId, index) : null,
    };
  }

  it("pays out when the scene was understood", async () => {
    const { outcome } = await actWith("good");
    expect(outcome!.correct).toBe(true);
    expect(outcome!.reward.gold).toBe(ENCOUNTER_REWARDS.good.gold);
  });

  it("puts an item in the satchel for a good read", async () => {
    await actWith("good");
    const satchel = await getSatchel(PROFILE);
    expect(Object.values(satchel).reduce((a, b) => a + b, 0)).toBeGreaterThan(0);
  });

  it("explains the scene even when the action was wrong", async () => {
    const { outcome } = await actWith("cost");
    if (!outcome) return; // not every fixture has a cost action
    expect(outcome.correct).toBe(false);
    expect(outcome.reveal.length).toBeGreaterThan(20);
  });

  it("records it as reading practice, not as a free stop", async () => {
    const served = await nextEncounter(PROFILE);
    await takeEncounterAction(PROFILE, served!.presented.itemId, 0);
    const attempts = await prisma.attempt.count({ where: { profileId: PROFILE } });
    expect(attempts, "a Sign has to move the ability estimate like anything else").toBe(1);
  });

  it("moves the skill estimate", async () => {
    const served = await nextEncounter(PROFILE);
    await takeEncounterAction(PROFILE, served!.presented.itemId, 0);
    const states = await prisma.skillState.findMany({ where: { profileId: PROFILE } });
    expect(states).toHaveLength(1);
    expect(states[0].attemptCount).toBe(1);
  });

  it("refuses an item that is not an encounter", async () => {
    const question = await prisma.item.findFirst({ where: { type: "mcq4" } });
    await expect(takeEncounterAction(PROFILE, question!.id, 0)).rejects.toThrow(/not an encounter/);
  });
});
