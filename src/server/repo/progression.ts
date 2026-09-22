/**
 * Battle outcomes that actually stick.
 *
 * In the first build rewards were computed, shown, and discarded. Everything here is one
 * transaction: a partial write would leave a creature levelled but not evolved, or gold
 * banked for a battle that never resolved.
 */

import { prisma } from "../db";
import {
  applyXp, catchRewards, consolationRewards, evolutionAt, rewardsFor, xpSplit,
} from "../engine/progression";
import {
  ENEMY_ATTACK_SCALE, ENEMY_HP_SCALE, PACK_ATTACK_SCALE, PACK_HP_SCALE, rollPackSize,
  type Combatant,
} from "../engine/battle";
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

/** How far above the team a Warden stands. It should feel like the end of something. */
export const BOSS_LEVELS_ABOVE = 3;

/**
 * What makes one creature a match for a whole team.
 *
 * A Warden is faced alone while the player fields everyone, so it takes three health bars
 * and only threatens one of them per turn — measured, an unmodified Warden was won 100% of
 * the time in a 17-question slog, which is the worst kind of boss: no danger and no end.
 *
 * The dial is violently steep, because the player's advantage is structural rather than
 * numeric: x1 wins 100%, x2.4 wins 16%, x3 wins none. It is set low on purpose, since the
 * number that actually decides the fight is how much health is left on ARRIVAL — the same
 * Warden is won 91% of the time from full and 20% at three-fifths health.
 *
 * So these were chosen through `npm run sim:run`, never in isolation. At x1.5 a real Warden
 * cost ten points of run completion and pushed both readers under target; at x1.18 runs
 * land at 67% for a struggling reader and 80% for a typical one. What makes it a Warden is
 * mostly the three levels and the arrival condition, not the multiplier — it punishes a
 * badly-walked route rather than standing as a wall.
 */
export const BOSS_ATTACK_MULTIPLIER = 1.18;
export const BOSS_HP_MULTIPLIER = 1.1;

/** Build a wild opponent. Species base stats are collectible power, not encounter difficulty. */
export function toEnemy(
  speciesKey: string,
  level: number,
  opts: { packSize?: 1 | 2 | 3; slot?: number } = {},
): Combatant {
  const species = speciesFor(speciesKey);
  const stage = stageAtLevel(species, level);
  const stats = statsAtLevel(species, level);
  const size = opts.packSize ?? 1;
  const maxHp = Math.max(1, Math.round(stats.maxHp * ENEMY_HP_SCALE * PACK_HP_SCALE[size]));

  return {
    id: `wild-${speciesKey}-${opts.slot ?? 0}`,
    speciesKey,
    name: stage.name,
    element: species.element,
    spriteKey: stage.spriteKey,
    level,
    hp: maxHp,
    maxHp,
    // Deliberately NOT rounded. Rounding here floors a pack member's attack at 1, which
    // at low levels makes every pack-scale value collapse to the same integer — the
    // scaling silently stops working and win rates move in cliffs. Damage is rounded
    // once, at the point it is dealt.
    attack: stats.attack * ENEMY_ATTACK_SCALE * PACK_ATTACK_SCALE[size],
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

/**
 * Roll an encounter for a zone: one to three creatures, levelled near the player.
 *
 * Pack members are rolled independently from the zone table, so a pack usually mixes
 * elements — which is the whole reason a three-creature team has something to think
 * about beyond "which element did I bring".
 */
/**
 * How strong an encounter should be, read off the creatures that will fight it.
 *
 * NOT the character's level. Those two numbers drift a long way apart — a character at
 * level 5 was fielding creatures at level 12 — and the creatures are what actually deal and
 * take the damage. Scaling to the character meant every fight was pitched at less than half
 * the player's real strength, which is most of why battles stopped being losable.
 */
async function encounterLevel(profileId: string): Promise<number> {
  const team = await prisma.caughtCreature.findMany({
    where: { profileId, teamSlot: { not: null } },
    select: { level: true },
  });
  if (team.length === 0) {
    const character = await prisma.character.findUnique({ where: { profileId } });
    return character?.level ?? 1;
  }
  const levels = team.map((c) => c.level).sort((a, b) => a - b);
  return Math.max(1, levels[Math.floor(levels.length / 2)]);
}

export async function rollZoneEncounter(
  profileId: string,
  zoneKey: string,
  rng: () => number = Math.random,
  kind: "battle" | "elite" | "boss" = "battle",
): Promise<Combatant[]> {
  const zone = zoneFor(zoneKey);
  const level = await encounterLevel(profileId);

  // The Warden is one named creature, faced alone — the thing the zone is built around,
  // not two ordinary spawns with a multiplier on them.
  if (kind === "boss") {
    const warden = toEnemy(zone.bossKey, level + BOSS_LEVELS_ABOVE, { packSize: 1, slot: 0 });
    const maxHp = Math.round(warden.maxHp * BOSS_HP_MULTIPLIER);
    return [{ ...warden, hp: maxHp, maxHp, attack: warden.attack * BOSS_ATTACK_MULTIPLIER }];
  }

  const packSize = rollPackSize(level, rng);
  return Array.from({ length: packSize }, (_, slot) => {
    const speciesKey = rollEncounter(zone, (k) => speciesFor(k).rarity, rng);
    const at = Math.max(1, level + (rng() < 0.3 ? 1 : 0) + (kind === "elite" ? 1 : 0));
    return toEnemy(speciesKey, at, { packSize, slot });
  });
}

export interface BattleOutcomeInput {
  profileId: string;
  outcome: "won" | "lost" | "caught";
  /** The whole pack faced. Rewards are summed over it. */
  enemies: Combatant[];
  /** Species caught this battle — a pack can yield more than one. */
  caughtSpeciesKeys?: string[];
  /** Remaining HP per team creature id, so damage carries out of the fight. */
  teamHp: Record<string, number>;
  zoneKey: string;
  /** Best streak reached this fight, for the streak bounty. */
  bestStreak?: number;
  /**
   * Ids of the creatures that actually took the field. Omitted means "everyone", which
   * keeps older callers — and any battle started before the field existed — behaving as
   * they did.
   */
  fought?: string[];
}

export interface BattleOutcomeResult {
  xp: number;
  gold: number;
  levelsGained: number;
  evolved: Array<{ creatureId: string; name: string; stage: number }>;
  caught: Array<{ id: string; name: string; speciesKey: string }>;
  unlockedZone: string | null;
  newLevel: number;
}

export async function applyBattleOutcome(
  input: BattleOutcomeInput,
): Promise<BattleOutcomeResult> {
  const { profileId, outcome, enemies, fought } = input;
  const caughtKeys = input.caughtSpeciesKeys ?? [];
  let result: BattleOutcomeResult;

  result = await prisma.$transaction(async (tx) => {
    const character = await tx.character.findUnique({ where: { profileId } });
    if (!character) throw new Error(`no character for profile ${profileId}`);

    // Rewards are summed across the pack, so a trio is worth roughly a trio.
    const per = (e: Combatant) =>
      outcome === "lost"
        ? consolationRewards(e, character.level)
        : caughtKeys.includes(e.speciesKey)
          ? catchRewards(e, character.level)
          : rewardsFor(e, character.level);

    const reward = enemies.reduce(
      (sum, e) => {
        const r = per(e);
        return { xp: sum.xp + r.xp, gold: sum.gold + r.gold };
      },
      { xp: 0, gold: 0 },
    );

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
    // Who was on the field earns more. Everyone still earns something — see BENCH_XP_SHARE.
    const share = xpSplit(team.map((c) => c.id), fought ?? team.map((c) => c.id), reward.xp);

    for (const c of team) {
      const cp = applyXp(c.level, c.xp, share[c.id] ?? 1);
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

    // --- the catches ------------------------------------------------------------------
    const caught: BattleOutcomeResult["caught"] = [];

    for (const speciesKey of caughtKeys) {
      const species = speciesFor(speciesKey);
      const source = enemies.find((e) => e.speciesKey === speciesKey);
      const onTeam = await tx.caughtCreature.count({
        where: { profileId, teamSlot: { not: null } },
      });
      // Auto-bench when the team is full rather than making him manage a roster
      // mid-battle. The team screen is where that decision belongs.
      const slot = onTeam < 3 ? onTeam : null;

      const row = await tx.caughtCreature.create({
        data: {
          profileId,
          speciesKey,
          nickname: species.stages[0].name,
          level: source?.level ?? character.level,
          stage: 1,
          teamSlot: slot,
        },
      });
      caught.push({ id: row.id, name: row.nickname, speciesKey: row.speciesKey });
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
    if (caughtKeys.length > 0) {
      await advanceBounties(profileId, "catch", caughtKeys.length);
    }
    if (outcome === "caught") await advanceBounties(profileId, "win", 1, input.zoneKey);
    if (input.bestStreak) await recordStreak(profileId, input.bestStreak);
  } catch {
    // Non-fatal by design.
  }

  return result;
}
