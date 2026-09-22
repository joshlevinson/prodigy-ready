/**
 * Serving a reading encounter, and paying out what it was worth.
 *
 * An encounter is an Item like any other — same bank, same adaptive engine, same spaced
 * repetition — but it is chosen, presented and resolved through here rather than through
 * `practice.ts`, because it has actions and outcomes instead of a key.
 *
 * It still records an Attempt. Reading a scene well IS reading comprehension, and if it
 * did not move the ability estimate the node would be a detour from the thing the game is
 * for rather than part of it.
 */

import { prisma } from "../db";
import {
  EncounterSchema, presentEncounter, type Encounter, type PresentedEncounter,
} from "@/content/itemSchema";
import { resolveEncounter, applyEncounterHealth, type EncounterResolution } from "../engine/encounter";
import { update } from "../engine/elo";
import { candidatesFor } from "./items";
import { selectNext } from "../engine/select";
import { SEED_THETA } from "../engine/bands";
import { getSkillStates } from "./profiles";
import { grantItem } from "./satchel";
import { activeRun } from "./runs";
import { speciesFor, statsAtLevel } from "@/content/creatures";

export interface ServedEncounter {
  presented: PresentedEncounter;
  skillId: string;
}

/** Pick an encounter the player has not just seen, steered by the same ability estimate. */
export async function nextEncounter(
  profileId: string,
  opts: { domains?: string[]; excludeItemIds?: string[] } = {},
): Promise<ServedEncounter | null> {
  const [candidates, { thetaBySkill, attemptsBySkill }] = await Promise.all([
    candidatesFor(profileId, { domains: opts.domains, type: "encounter" }),
    getSkillStates(profileId),
  ]);

  const ctx = { thetaBySkill, attemptsBySkill, now: new Date() };
  const picked =
    selectNext(candidates, { ...ctx, excludeItemIds: new Set(opts.excludeItemIds ?? []) }) ??
    // A route can offer more Signs than the bank has scenes; repeating one beats a node
    // that silently does nothing, which is what this whole feature is replacing.
    selectNext(candidates, ctx);
  if (!picked) return null;

  const row = await prisma.item.findUnique({
    where: { id: picked.candidate.itemId },
    select: { id: true, skillId: true, payload: true, skill: { select: { code: true } } },
  });
  if (!row) return null;

  const parsed = EncounterSchema.safeParse(JSON.parse(row.payload));
  if (!parsed.success) return null;

  return {
    presented: presentEncounter(row.id, row.skill.code, parsed.data),
    skillId: row.skillId,
  };
}

export interface EncounterOutcome extends EncounterResolution {
  /** Health after the outcome was applied, per creature id, for the run to carry. */
  teamHp: Record<string, number>;
  goldNow: number;
}

/**
 * Take the chosen action, pay out, and record what it says about the reader.
 *
 * The health change is written into the RUN rather than anywhere else, because that is
 * where damage lives between nodes — the same place a Camp writes to.
 */
export async function takeEncounterAction(
  profileId: string,
  itemId: string,
  actionIndex: number,
): Promise<EncounterOutcome> {
  const row = await prisma.item.findUnique({
    where: { id: itemId },
    select: { id: true, skillId: true, payload: true, type: true },
  });
  if (!row || row.type !== "encounter") throw new Error(`item ${itemId} is not an encounter`);

  const payload: Encounter = EncounterSchema.parse(JSON.parse(row.payload));
  const resolution = resolveEncounter(payload, actionIndex);

  const creatures = await prisma.caughtCreature.findMany({
    where: { profileId, teamSlot: { not: null } },
    orderBy: { teamSlot: "asc" },
  });
  const run = await activeRun(profileId);

  const team = creatures.map((c) => {
    const maxHp = statsAtLevel(speciesFor(c.speciesKey), c.level).maxHp;
    return { id: c.id, hp: run?.teamHp[c.id] ?? maxHp, maxHp };
  });
  const after = applyEncounterHealth(team, resolution.reward);
  const teamHp = Object.fromEntries(after.map((c) => [c.id, c.hp]));

  const character = await prisma.character.findUnique({ where: { profileId } });
  const goldNow = (character?.gold ?? 0) + resolution.reward.gold;

  await prisma.$transaction(async (tx) => {
    await tx.character.update({ where: { profileId }, data: { gold: goldNow } });

    if (run) {
      await tx.run.update({ where: { id: run.id }, data: { teamHp: JSON.stringify(teamHp) } });
    }

    // Reading a scene well is reading comprehension, so it moves the estimate like any
    // other answer would.
    const state = await tx.skillState.findUnique({
      where: { profileId_skillId: { profileId, skillId: row.skillId } },
    });
    const { theta } = update({
      theta: state?.theta ?? SEED_THETA,
      difficulty: 0,
      correct: resolution.correct,
      attemptCount: state?.attemptCount ?? 0,
    });
    await tx.skillState.upsert({
      where: { profileId_skillId: { profileId, skillId: row.skillId } },
      create: {
        profileId, skillId: row.skillId, theta,
        attemptCount: 1, lastSeenAt: new Date(),
      },
      update: {
        theta,
        attemptCount: { increment: 1 },
        lastSeenAt: new Date(),
      },
    });

    await tx.attempt.create({
      data: {
        profileId,
        itemId,
        correct: resolution.correct,
        choiceIndex: actionIndex,
        msElapsed: 0,
      },
    });
  });

  if (resolution.reward.itemKey) await grantItem(profileId, resolution.reward.itemKey);

  return { ...resolution, teamHp, goldNow };
}
