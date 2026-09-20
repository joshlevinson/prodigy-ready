/**
 * Battle outcomes that actually stick.
 *
 * In the first build rewards were computed, shown, and discarded. Everything here is one
 * transaction: a partial write would leave a creature levelled but not evolved, or gold
 * banked for a battle that never resolved.
 */

import { prisma } from "../db";
import {
  applyXp, catchRewards, consolationRewards, evolutionAt, rewardsFor,
} from "../engine/progression";
import { ENEMY_ATTACK_SCALE, ENEMY_HP_SCALE, type Combatant } from "../engine/battle";
import { speciesFor, stageAtLevel, statsAtLevel, STARTER_KEYS } from "@/content/creatures";
import { unlockedZones, zoneFor, rollEncounter } from "@/content/zones";
import { advanceBounties, recordStreak } from "./bounties";

/** Turn an owned creature row into a battle combatant. */
export function toCombatant(row: {
  id: string;
  speciesKey: string;
  nickname: string;
  level: number;
}): Combatant {
  const species = speciesFor(row.speciesKey);
  const stage = stageAtLevel(species, row.level);
  const stats = statsAtLevel(species, row.level);

  return {
    id: row.id,
    speciesKey: row.speciesKey,
    name: row.nickname || stage.name,
    element: species.element,
    spriteKey: stage.spriteKey,
    level: row.level,
    hp: stats.maxHp,
    maxHp: stats.maxHp,
    attack: stats.attack,
  };
}

/** Build a wild opponent. Species base stats are collectible power, not encounter difficulty. */
export function toEnemy(speciesKey: string, level: number): Combatant {
  const species = speciesFor(speciesKey);
  const stage = stageAtLevel(species, level);
  const stats = statsAtLevel(species, level);
  const maxHp = Math.round(stats.maxHp * ENEMY_HP_SCALE);

  return {
    id: `wild-${speciesKey}`,
    speciesKey,
    name: stage.name,
    element: species.element,
    spriteKey: stage.spriteKey,
    level,
    hp: maxHp,
    maxHp,
    attack: Math.max(1, Math.round(stats.attack * ENEMY_ATTACK_SCALE)),
    rarity: species.rarity,
  };
}

/** Every new profile gets one starter, so there is never an empty team. */
export async function ensureStarter(profileId: string, preferred?: string) {
  const existing = await prisma.caughtCreature.count({ where: { profileId } });
  if (existing > 0) return;

  const key = preferred && STARTER_KEYS.includes(preferred) ? preferred : STARTER_KEYS[0];
  const species = speciesFor(key);

  await prisma.caughtCreature.create({
    data: {
      profileId,
      speciesKey: key,
      nickname: species.stages[0].name,
      level: 1,
      stage: 1,
      teamSlot: 0,
    },
  });
}

export async function getTeam(profileId: string) {
  const rows = await prisma.caughtCreature.findMany({
    where: { profileId, teamSlot: { not: null } },
    orderBy: { teamSlot: "asc" },
  });
  return rows.map(toCombatant);
}

export async function getCollection(profileId: string) {
  return prisma.caughtCreature.findMany({
    where: { profileId },
    orderBy: [{ teamSlot: "asc" }, { caughtAt: "asc" }],
  });
}

/** Pick an opponent for a zone, levelled near the player so fights stay in the tuned band. */
export async function rollZoneEncounter(profileId: string, zoneKey: string) {
  const zone = zoneFor(zoneKey);
  const character = await prisma.character.findUnique({ where: { profileId } });
  const playerLevel = character?.level ?? 1;

  const speciesKey = rollEncounter(zone, (k) => speciesFor(k).rarity);
  const level = Math.max(1, playerLevel + (Math.random() < 0.3 ? 1 : 0));
  return toEnemy(speciesKey, level);
}

export interface BattleOutcomeInput {
  profileId: string;
  outcome: "won" | "lost" | "caught";
  enemy: Combatant;
  /** Remaining HP per team creature id, so damage carries out of the fight. */
  teamHp: Record<string, number>;
  zoneKey: string;
  /** Best streak reached this fight, for the streak bounty. */
  bestStreak?: number;
}

export interface BattleOutcomeResult {
  xp: number;
  gold: number;
  levelsGained: number;
  evolved: Array<{ creatureId: string; name: string; stage: number }>;
  caught: { id: string; name: string; speciesKey: string } | null;
  unlockedZone: string | null;
  newLevel: number;
}

export async function applyBattleOutcome(
  input: BattleOutcomeInput,
): Promise<BattleOutcomeResult> {
  const { profileId, outcome, enemy } = input;
  let result: BattleOutcomeResult;

  result = await prisma.$transaction(async (tx) => {
    const character = await tx.character.findUnique({ where: { profileId } });
    if (!character) throw new Error(`no character for profile ${profileId}`);

    const reward =
      outcome === "won"
        ? rewardsFor(enemy, character.level)
        : outcome === "caught"
          ? catchRewards(enemy, character.level)
          : consolationRewards(enemy, character.level);

    const before = character.level;
    const progress = applyXp(character.level, character.xp, reward.xp);

    // Zone unlocks are derived from level, so this needs no separate bookkeeping.
    const zonesNow = unlockedZones(progress.level).map((z) => z.key);
    const zonesBefore = unlockedZones(before).map((z) => z.key);
    const unlockedZone = zonesNow.find((z) => !zonesBefore.includes(z)) ?? null;

    await tx.character.update({
      where: { id: character.id },
      data: {
        level: progress.level,
        xp: progress.xp,
        gold: character.gold + reward.gold,
        // A full heal after every fight. Forcing a 13-year-old to manage a healing
        // resource between reading sessions adds friction to the one thing we want
        // frictionless: starting the next fight.
        hp: character.maxHp,
        unlockedZones: zonesNow.join(","),
      },
    });

    // --- team creatures: xp, levels, evolutions -----------------------------------------
    const team = await tx.caughtCreature.findMany({
      where: { profileId, teamSlot: { not: null } },
    });

    const evolved: BattleOutcomeResult["evolved"] = [];
    const perCreatureXp = Math.max(1, Math.round(reward.xp / Math.max(1, team.length)));

    for (const c of team) {
      const cp = applyXp(c.level, c.xp, perCreatureXp);
      const species = speciesFor(c.speciesKey);
      const evolution = evolutionAt(species, c.level, cp.level);

      await tx.caughtCreature.update({
        where: { id: c.id },
        data: {
          level: cp.level,
          xp: cp.xp,
          stage: evolution?.stage ?? c.stage,
          nickname: evolution ? evolution.name : c.nickname,
        },
      });

      if (evolution) {
        evolved.push({ creatureId: c.id, name: evolution.name, stage: evolution.stage });
      }
    }

    // --- the catch --------------------------------------------------------------------
    let caught: BattleOutcomeResult["caught"] = null;

    if (outcome === "caught") {
      const species = speciesFor(enemy.speciesKey);
      const onTeam = await tx.caughtCreature.count({
        where: { profileId, teamSlot: { not: null } },
      });
      // Auto-bench when the team is full rather than making him manage a roster
      // mid-battle. The team screen is where that decision belongs.
      const slot = onTeam < 3 ? onTeam : null;

      const row = await tx.caughtCreature.create({
        data: {
          profileId,
          speciesKey: enemy.speciesKey,
          nickname: species.stages[0].name,
          level: enemy.level,
          stage: 1,
          teamSlot: slot,
        },
      });
      caught = { id: row.id, name: row.nickname, speciesKey: row.speciesKey };
    }

    result = {
      xp: reward.xp,
      gold: reward.gold,
      levelsGained: progress.levelsGained,
      evolved,
      caught,
      unlockedZone,
      newLevel: progress.level,
    };

    return result;
  });

  // Bounty progress sits outside the battle transaction on purpose: a failure to credit a
  // daily should never roll back the XP and creatures he actually earned.
  try {
    if (outcome === "won") await advanceBounties(profileId, "win", 1, input.zoneKey);
    if (outcome === "caught") {
      await advanceBounties(profileId, "catch", 1);
      await advanceBounties(profileId, "win", 1, input.zoneKey);
    }
    if (input.bestStreak) await recordStreak(profileId, input.bestStreak);
  } catch {
    // Non-fatal by design.
  }

  return result;
}
