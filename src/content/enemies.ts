/**
 * Enemy catalog.
 *
 * Tuned so a fight is 4-8 questions: long enough to feel like a fight, short enough that a
 * bad run is over quickly. Nothing here scales with the player's *ability* — only with
 * level. Difficulty adaptation belongs in question selection, not in enemy HP; making
 * monsters tougher because he's reading better would punish the improvement.
 */

import type { EnemyDef } from "@/server/engine/battle";

export interface EnemyArt {
  /** Placeholder glyph until the Kenney sprite sheets land in Phase 3. */
  glyph: string;
  accent: string;
}

export const ENEMIES: Array<EnemyDef & { art: EnemyArt; minLevel: number }> = [
  {
    key: "ash-wretch", name: "Ash Wretch", maxHp: 24, attack: 5,
    goldReward: 10, xpReward: 18, minLevel: 1,
    art: { glyph: "☠", accent: "#b45309" },
  },
  {
    key: "cinder-hound", name: "Cinder Hound", maxHp: 32, attack: 6,
    goldReward: 14, xpReward: 24, minLevel: 1,
    art: { glyph: "🜂", accent: "#dc2626" },
  },
  {
    key: "hollow-sentry", name: "Hollow Sentry", maxHp: 40, attack: 7,
    goldReward: 18, xpReward: 30, minLevel: 3,
    art: { glyph: "⛨", accent: "#64748b" },
  },
  {
    key: "mire-stalker", name: "Mire Stalker", maxHp: 46, attack: 8,
    goldReward: 22, xpReward: 38, minLevel: 5,
    art: { glyph: "◈", accent: "#15803d" },
  },
  {
    key: "glass-revenant", name: "Glass Revenant", maxHp: 58, attack: 10,
    goldReward: 30, xpReward: 50, minLevel: 8,
    art: { glyph: "✦", accent: "#7c3aed" },
  },
];

export const ENEMY_BY_KEY = new Map(ENEMIES.map((e) => [e.key, e]));

export function enemiesForLevel(level: number) {
  const eligible = ENEMIES.filter((e) => e.minLevel <= level);
  return eligible.length > 0 ? eligible : [ENEMIES[0]];
}

export function randomEnemy(level: number, rng: () => number = Math.random) {
  const pool = enemiesForLevel(level);
  return pool[Math.floor(rng() * pool.length)];
}

/** Player attack power by level. Kept linear and readable — it's flavor, not balance. */
export function playerAttack(level: number): number {
  return 5 + (level - 1) * 2;
}

export function xpForLevel(level: number): number {
  return 60 + (level - 1) * 40;
}
