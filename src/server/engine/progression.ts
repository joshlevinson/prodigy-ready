/**
 * Levels, XP, and rewards.
 *
 * The first build calculated all of this, displayed it, and threw it away — nothing
 * survived a battle, so there was nothing to come back for. That was arguably the single
 * biggest reason it felt pointless. These are the pure functions; repo/progression.ts does
 * the writing.
 */

import { nextStage, type Species } from "@/content/creatures";
import type { Combatant } from "./battle";

/** Rises gently — this is a reading game, not a grind. */
export function xpToNextLevel(level: number): number {
  return 50 + (level - 1) * 30;
}

export interface LevelProgress {
  level: number;
  xp: number;
  levelsGained: number;
}

export function applyXp(level: number, xp: number, gained: number): LevelProgress {
  let newLevel = level;
  let pool = xp + Math.max(0, gained);
  let levelsGained = 0;

  // Loop rather than close-form: a big reward should be able to carry more than one level,
  // and the curve is cheap to walk.
  while (pool >= xpToNextLevel(newLevel)) {
    pool -= xpToNextLevel(newLevel);
    newLevel++;
    levelsGained++;
  }

  return { level: newLevel, xp: pool, levelsGained };
}

export interface Rewards {
  xp: number;
  gold: number;
}

/**
 * Rewards scale with the enemy and shrink when you farm things far below you — enough to
 * discourage grinding the easiest zone forever, not enough to punish revisiting one.
 */
export function rewardsFor(enemy: Combatant, playerLevel: number): Rewards {
  const rarity = enemy.rarity ?? 1;
  const base = 12 + enemy.level * 4 + (rarity - 1) * 10;
  const gap = playerLevel - enemy.level;
  const falloff = gap > 4 ? Math.max(0.25, 1 - (gap - 4) * 0.15) : 1;

  return {
    xp: Math.max(1, Math.round(base * falloff)),
    gold: Math.max(1, Math.round(base * 0.6 * falloff)),
  };
}

/** Catching teaches you something too — less than winning, but never nothing. */
export function catchRewards(enemy: Combatant, playerLevel: number): Rewards {
  const won = rewardsFor(enemy, playerLevel);
  return { xp: Math.round(won.xp * 0.6), gold: Math.round(won.gold * 0.4) };
}

/** Losing still banks a fraction. Practice happened; the game shouldn't pretend it didn't. */
export function consolationRewards(enemy: Combatant, playerLevel: number): Rewards {
  const won = rewardsFor(enemy, playerLevel);
  return { xp: Math.round(won.xp * 0.25), gold: 0 };
}

/**
 * The stage a creature should be at now, given a level it just reached. Returns null when
 * nothing changed — callers use a non-null result as "play the evolution moment".
 */
export function evolutionAt(species: Species, previousLevel: number, newLevel: number) {
  if (newLevel <= previousLevel) return null;
  const upcoming = nextStage(species, previousLevel);
  if (!upcoming || newLevel < upcoming.minLevel) return null;

  // A multi-level jump can cross more than one threshold; report the highest reached.
  let reached = upcoming;
  for (const s of species.stages) {
    if (s.minLevel > previousLevel && s.minLevel <= newLevel && s.stage > reached.stage) {
      reached = s;
    }
  }
  return reached;
}

/**
 * What a creature that stayed on the bench still earns, as a share of a fighter's cut.
 *
 * Not zero. A benched creature that earns nothing falls behind, becomes too weak to field,
 * and is then benched forever — a trap the player walks into by making a reasonable choice
 * early, and one he cannot see closing. Forty percent keeps the bench usable while making
 * it clearly worse than fighting.
 */
export const BENCH_XP_SHARE = 0.4;

/**
 * Split a battle's XP across the team by who actually fought.
 *
 * The total is preserved: what the bench gives up, the fighters take. Benching two of
 * three does not shrink the pot, it concentrates it.
 */
export function xpSplit(
  teamIds: readonly string[],
  fought: readonly string[],
  totalXp: number,
): Record<string, number> {
  if (teamIds.length === 0) return {};

  const participated = new Set(fought);
  const weight = (id: string) => (participated.has(id) ? 1 : BENCH_XP_SHARE);
  const sum = teamIds.reduce((acc, id) => acc + weight(id), 0);

  return Object.fromEntries(
    teamIds.map((id) => [id, Math.max(1, Math.round((totalXp * weight(id)) / sum))]),
  );
}
