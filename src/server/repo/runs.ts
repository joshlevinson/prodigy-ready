/**
 * Runs: a trip into a zone, node by node.
 *
 * The map is regenerated from (zoneKey, seed) rather than stored, so saved progress can
 * never drift from a map we can rebuild.
 *
 * The rule that governs every write here: **nothing he earned is ever taken away.** A run
 * that ends badly costs the completion bonus and nothing else — the XP, the gold and the
 * creatures caught along the way are already banked by the time the run ends.
 */

import { z } from "zod";
import { prisma } from "../db";
import { generateRun, nodeById, type RunMap, type RunNode } from "../engine/run";
import { REST_HEAL_FRACTION, cacheReward, restTrainXp } from "@/content/nodes";
import { grantItem } from "./satchel";
import { closeBattles } from "./battles";
import { speciesFor, statsAtLevel } from "@/content/creatures";
import { applyXp } from "../engine/progression";

const TeamHpSchema = z.record(z.string(), z.number());

export interface RunView {
  id: string;
  zoneKey: string;
  map: RunMap;
  visited: string[];
  currentNodeId: string | null;
  teamHp: Record<string, number>;
  status: "active" | "won" | "lost" | "left";
  lure: boolean;
  /** Nodes he may move to right now. */
  available: string[];
}

function parseTeamHp(raw: string): Record<string, number> {
  try {
    return TeamHpSchema.parse(JSON.parse(raw || "{}"));
  } catch {
    return {};
  }
}

function availableFrom(map: RunMap, visited: string[]): string[] {
  if (visited.length === 0) return map.entrances;
  const last = visited[visited.length - 1];
  const node = nodeById(map, last);
  return (node?.next ?? []).filter((id) => !visited.includes(id));
}

function toView(row: {
  id: string; zoneKey: string; seed: number; visited: string; currentNodeId: string | null;
  teamHp: string; status: string; lure: boolean;
}): RunView {
  const map = generateRun(row.zoneKey, row.seed);
  const visited = row.visited ? row.visited.split(",").filter(Boolean) : [];
  return {
    id: row.id,
    zoneKey: row.zoneKey,
    map,
    visited,
    currentNodeId: row.currentNodeId,
    teamHp: parseTeamHp(row.teamHp),
    status: row.status as RunView["status"],
    lure: row.lure,
    available: availableFrom(map, visited),
  };
}

export async function activeRun(profileId: string): Promise<RunView | null> {
  const row = await prisma.run.findFirst({
    where: { profileId, status: "active" },
    orderBy: { startedAt: "desc" },
  });
  return row ? toView(row) : null;
}

/**
 * What the player finds when they walk into a zone.
 *
 * This deliberately *reads only*. The screen used to resume-or-start in one expression,
 * which meant every arrival without an active run in this zone quietly created one. Lose
 * a fight and walk back and you got a brand-new empty map with no word that the last run
 * had ended — which reads exactly like "I battled a creature but it wouldn't let me
 * advance". Starting a run is now something the player does on purpose.
 */
export type ZoneArrival =
  | { kind: "active"; run: RunView }
  | { kind: "ended"; status: "won" | "lost" | "left"; cleared: number; total: number }
  | { kind: "elsewhere"; zoneKey: string; cleared: number; total: number }
  | { kind: "none" };

export async function arriveAtZone(profileId: string, zoneKey: string): Promise<ZoneArrival> {
  const open = await activeRun(profileId);
  if (open) {
    if (open.zoneKey === zoneKey) return { kind: "active", run: open };
    return {
      kind: "elsewhere",
      zoneKey: open.zoneKey,
      cleared: open.visited.length,
      total: open.map.nodes.length,
    };
  }

  const last = await prisma.run.findFirst({
    where: { profileId, zoneKey },
    orderBy: { startedAt: "desc" },
  });
  if (!last) return { kind: "none" };

  const view = toView(last);
  return {
    kind: "ended",
    status: view.status as "won" | "lost" | "left",
    cleared: view.visited.length,
    total: view.map.nodes.length,
  };
}

/** Start a run, abandoning any other that was still open. */
export async function startRun(profileId: string, zoneKey: string): Promise<RunView> {
  // A fight left open on the abandoned run must not follow the player into the new one.
  await closeBattles(profileId);
  await prisma.run.updateMany({
    where: { profileId, status: "active" },
    data: { status: "left", endedAt: new Date() },
  });

  const team = await prisma.caughtCreature.findMany({
    where: { profileId, teamSlot: { not: null } },
  });

  // Everyone starts a run at full health; damage carries between nodes, not between runs.
  const teamHp = Object.fromEntries(
    team.map((c) => [c.id, statsAtLevel(speciesFor(c.speciesKey), c.level).maxHp]),
  );

  const row = await prisma.run.create({
    data: {
      profileId,
      zoneKey,
      seed: Math.floor(Math.random() * 2_000_000_000),
      teamHp: JSON.stringify(teamHp),
    },
  });
  return toView(row);
}

/** Move onto a node. Only legal moves are accepted. */
export async function enterNode(profileId: string, nodeId: string): Promise<RunView> {
  const run = await activeRun(profileId);
  if (!run) throw new Error("no active run");
  if (!run.available.includes(nodeId)) throw new Error(`cannot move to ${nodeId}`);

  const row = await prisma.run.update({
    where: { id: run.id },
    data: { currentNodeId: nodeId },
  });
  return toView(row);
}

/** Mark the current node cleared and hand back the new set of choices. */
export async function completeNode(
  profileId: string,
  opts: { teamHp?: Record<string, number>; consumeLure?: boolean } = {},
): Promise<RunView> {
  const run = await activeRun(profileId);
  if (!run || !run.currentNodeId) throw new Error("no node in progress");

  const visited = [...run.visited, run.currentNodeId];
  const finishedBoss = run.currentNodeId === run.map.bossId;

  const row = await prisma.run.update({
    where: { id: run.id },
    data: {
      visited: visited.join(","),
      currentNodeId: null,
      teamHp: JSON.stringify({ ...run.teamHp, ...(opts.teamHp ?? {}) }),
      lure: opts.consumeLure ? false : run.lure,
      status: finishedBoss ? "won" : "active",
      endedAt: finishedBoss ? new Date() : null,
    },
  });
  return toView(row);
}

/**
 * End a run.
 *
 * `lost` and `left` are the same as far as the player's belongings go — everything
 * earned during the run was already written as it happened. Only the completion bonus
 * for reaching the boss is forfeited.
 */
export async function endRun(profileId: string, status: "lost" | "left"): Promise<void> {
  await closeBattles(profileId);
  await prisma.run.updateMany({
    where: { profileId, status: "active" },
    data: { status, endedAt: new Date() },
  });
}

// ---- node resolution ------------------------------------------------------------------

export interface RestOutcome {
  kind: "heal" | "train";
  healed: Array<{ id: string; name: string; hp: number; maxHp: number }>;
  trained: { id: string; name: string; level: number; levelsGained: number } | null;
}

export async function resolveRest(
  profileId: string,
  choice: { kind: "heal" } | { kind: "train"; creatureId: string },
): Promise<RestOutcome> {
  const run = await activeRun(profileId);
  if (!run) throw new Error("no active run");

  const team = await prisma.caughtCreature.findMany({
    where: { profileId, teamSlot: { not: null } },
  });

  if (choice.kind === "heal") {
    const healed = team.map((c) => {
      const maxHp = statsAtLevel(speciesFor(c.speciesKey), c.level).maxHp;
      const current = run.teamHp[c.id] ?? maxHp;
      const hp = Math.min(maxHp, current + Math.round(maxHp * REST_HEAL_FRACTION));
      return { id: c.id, name: c.nickname, hp, maxHp };
    });

    await prisma.run.update({
      where: { id: run.id },
      data: { teamHp: JSON.stringify(Object.fromEntries(healed.map((h) => [h.id, h.hp]))) },
    });
    return { kind: "heal", healed, trained: null };
  }

  const creature = team.find((c) => c.id === choice.creatureId);
  if (!creature) throw new Error("not on the team");

  const character = await prisma.character.findUnique({ where: { profileId } });
  const gained = restTrainXp(character?.level ?? 1);
  const progress = applyXp(creature.level, creature.xp, gained);

  await prisma.caughtCreature.update({
    where: { id: creature.id },
    data: { level: progress.level, xp: progress.xp },
  });

  return {
    kind: "train",
    healed: [],
    trained: {
      id: creature.id, name: creature.nickname,
      level: progress.level, levelsGained: progress.levelsGained,
    },
  };
}

export async function resolveCache(profileId: string) {
  const run = await activeRun(profileId);
  if (!run) throw new Error("no active run");

  const character = await prisma.character.findUnique({ where: { profileId } });
  const reward = cacheReward(character?.level ?? 1);

  await prisma.$transaction([
    prisma.character.update({
      where: { profileId },
      data: { gold: (character?.gold ?? 0) + reward.gold },
    }),
    prisma.run.update({
      where: { id: run.id },
      data: { lure: run.lure || reward.lure },
    }),
  ]);

  if (reward.itemKey) await grantItem(profileId, reward.itemKey);

  return reward;
}

export function nodeAt(run: RunView, nodeId: string): RunNode | undefined {
  return nodeById(run.map, nodeId);
}
