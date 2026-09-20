/**
 * Daily bounties — the habit layer.
 *
 * Three a day, rolled deterministically from the profile id and the date so the set is
 * stable across reloads with no scheduler and no cron. Prodigy's Bounty Board is exactly
 * this, and it is the mechanic that turns "a game he played once" into "a thing he opens".
 *
 * Targets are deliberately small. A bounty he can finish in one sitting is a reason to
 * start; one that needs an hour is a reason not to bother.
 */

import { ZONES, type ZoneDef } from "./zones";

export type BountyKind = "win" | "catch" | "clean" | "streak";

export interface BountyDef {
  kind: BountyKind;
  zoneKey: string;
  target: number;
  goldReward: number;
  xpReward: number;
}

export interface BountyView extends BountyDef {
  id: string;
  progress: number;
  claimed: boolean;
  title: string;
  done: boolean;
}

/** Stable hash so the same profile gets the same bounties all day. */
function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function dayKey(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export function describeBounty(b: Pick<BountyDef, "kind" | "zoneKey" | "target">): string {
  const zone = ZONES.find((z) => z.key === b.zoneKey);
  switch (b.kind) {
    case "win":
      return zone ? `Win ${b.target} battles in ${zone.name}` : `Win ${b.target} battles`;
    case "catch":
      return `Catch ${b.target} creature${b.target > 1 ? "s" : ""}`;
    case "clean":
      return `Answer ${b.target} questions with no hint`;
    case "streak":
      return `Reach a ${b.target}× streak in one battle`;
  }
}

/**
 * Roll today's three. Always one from each of three different kinds so the day never
 * degenerates into "win 3 battles" three times.
 */
export function rollDailyBounties(
  profileId: string,
  level: number,
  unlocked: ZoneDef[],
  day = dayKey(),
): BountyDef[] {
  const seed = hash(`${profileId}:${day}`);
  const pick = <T,>(arr: T[], salt: number): T => arr[(seed >>> salt) % arr.length];

  const zone = pick(unlocked.length > 0 ? unlocked : ZONES, 3);
  const scale = 1 + Math.floor(level / 10);

  return [
    {
      kind: "win",
      zoneKey: zone.key,
      target: 2 + (seed % 2),
      goldReward: 30 * scale,
      xpReward: 25 * scale,
    },
    {
      kind: "clean",
      zoneKey: "",
      target: 8 + ((seed >>> 7) % 5),
      goldReward: 25 * scale,
      xpReward: 30 * scale,
    },
    // Catching needs creatures around; below level 3 ask for a streak instead so the
    // board is never showing something he has no realistic route to.
    level >= 3
      ? {
          kind: "catch" as const,
          zoneKey: "",
          target: 1,
          goldReward: 40 * scale,
          xpReward: 35 * scale,
        }
      : {
          kind: "streak" as const,
          zoneKey: "",
          target: 3,
          goldReward: 20,
          xpReward: 20,
        },
  ];
}
