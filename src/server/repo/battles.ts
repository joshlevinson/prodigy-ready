/**
 * A fight in progress, saved between turns.
 *
 * The battle lived entirely in the browser's statechart, so refreshing the page threw it
 * away — and the page then rolled a NEW encounter, which meant a refresh healed the enemy
 * to full, undid the damage the team had taken, and handed out a fresh random opponent. A
 * bad matchup could be rerolled until it was a good one.
 *
 * The `Battle` model has carried a `state` column for exactly this since the schema was
 * written; it had simply never been filled in.
 *
 * Saved at TURN boundaries rather than per frame: a turn is the unit the engine resolves,
 * and a half-animated turn is not a state worth restoring to.
 */

import { z } from "zod";
import { prisma } from "../db";
import type { BattleState } from "../engine/battle";

const CombatantSchema = z.object({
  id: z.string(),
  speciesKey: z.string(),
  name: z.string(),
  element: z.string(),
  spriteKey: z.string(),
  level: z.number(),
  hp: z.number(),
  maxHp: z.number(),
  attack: z.number(),
  rarity: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional(),
});

/** Parsed on read, per the portability contract — never JSON.parse'd raw into the engine. */
const BattleStateSchema = z.object({
  team: z.array(CombatantSchema),
  field: z.array(z.number()),
  activeIndex: z.number(),
  enemies: z.array(CombatantSchema),
  targetIndex: z.number(),
  focus: z.number(),
  streak: z.number(),
  phase: z.enum(["choosing", "question", "after-hint", "over"]),
  turns: z.number(),
  guarding: z.boolean(),
  pendingSpellKey: z.string().nullable(),
  caughtSpeciesKeys: z.array(z.string()),
  outcome: z.enum(["won", "lost", "caught"]).nullable(),
});

/** Which fight this is, so a saved battle can only be resumed where it was left. */
function keyFor(nodeId: string | null): string {
  return nodeId ?? "free";
}

export async function loadBattle(
  profileId: string,
  nodeId: string | null,
): Promise<BattleState | null> {
  const row = await prisma.battle.findFirst({
    where: { profileId, outcome: null, enemyKey: keyFor(nodeId) },
    orderBy: { startedAt: "desc" },
  });
  if (!row) return null;

  const parsed = BattleStateSchema.safeParse(JSON.parse(row.state || "null"));
  if (!parsed.success) return null;

  // A finished fight is not resumable; it is a fight that needs its rewards banked.
  if (parsed.data.outcome !== null) return null;

  return parsed.data as BattleState;
}

/** Write the fight as it stands. One open row per fight — resuming twice is not a thing. */
export async function saveBattle(
  profileId: string,
  nodeId: string | null,
  state: BattleState,
): Promise<void> {
  const enemyKey = keyFor(nodeId);
  const open = await prisma.battle.findFirst({
    where: { profileId, outcome: null, enemyKey },
    orderBy: { startedAt: "desc" },
  });

  const payload = JSON.stringify(state);
  if (open) {
    await prisma.battle.update({ where: { id: open.id }, data: { state: payload } });
    return;
  }
  await prisma.battle.create({ data: { profileId, enemyKey, state: payload } });
}

/**
 * Close every open fight for this player.
 *
 * Called when a battle ends and when a run is abandoned — an open row left behind would
 * resume a fight the player has already walked away from.
 */
export async function closeBattles(
  profileId: string,
  outcome: "won" | "lost" | "caught" | "left" = "left",
): Promise<void> {
  await prisma.battle.updateMany({
    where: { profileId, outcome: null },
    data: { outcome, endedAt: new Date() },
  });
}
