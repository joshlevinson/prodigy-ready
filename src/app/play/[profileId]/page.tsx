import { notFound, redirect } from "next/navigation";
import { getProfile } from "@/server/repo/profiles";
import { getSatchel } from "@/server/repo/satchel";
import { loadBattle } from "@/server/repo/battles";
import { ensureStarter, getTeam, rollZoneEncounter } from "@/server/repo/progression";
import { activeRun } from "@/server/repo/runs";
import { nodeById } from "@/server/engine/run";
import { zoneFor, ZONES } from "@/content/zones";
import { Battle } from "./Battle";

export const dynamic = "force-dynamic";

export default async function PlayPage({
  params,
  searchParams,
}: {
  params: Promise<{ profileId: string }>;
  searchParams: Promise<{ zone?: string; node?: string }>;
}) {
  const { profileId } = await params;
  const { zone: zoneParam, node: nodeParam } = await searchParams;

  const profile = await getProfile(profileId);
  if (!profile) notFound();

  const level = profile.character?.level ?? 1;
  const zone = zoneFor(zoneParam && ZONES.some((z) => z.key === zoneParam) ? zoneParam : "foundations");

  // Don't let a bookmarked URL drop him into a zone he hasn't reached.
  if (level < zone.requiredLevel) redirect(`/map/${profileId}`);

  await ensureStarter(profileId);
  const [team, run, satchel] = await Promise.all([
    getTeam(profileId),
    activeRun(profileId),
    getSatchel(profileId),
  ]);

  // The node has to be known BEFORE the encounter is rolled — a Warden is a different
  // creature, not the same roll with a multiplier on it.
  const node = run && nodeParam ? nodeById(run.map, nodeParam) : undefined;
  const kind = node?.kind === "boss" ? "boss" : node?.kind === "elite" ? "elite" : "battle";

  // A fight already underway is resumed exactly as it stood. Rolling a fresh encounter here
  // is what let a refresh heal the enemy, undo the team's damage, and reroll a bad matchup.
  const saved = await loadBattle(profileId, nodeParam ?? null);
  const enemies = saved?.enemies ?? (await rollZoneEncounter(profileId, zone.key, Math.random, kind));

  // Inside a run, health carries between nodes — that is what makes Camp stops and the
  // "push on or turn back" question mean anything.
  const carried = saved
    ? saved.team
    : run
      ? team.map((c) => ({ ...c, hp: Math.max(1, Math.min(c.maxHp, run.teamHp[c.id] ?? c.maxHp)) }))
      : team;

  // An elite is the same creature with more behind it: tougher, and worth more. A Warden
  // already comes levelled and alone, so it is not stacked on top of that.
  const scaled = saved ? enemies : kind === "elite"
    ? enemies.map((e) => ({
        ...e,
        maxHp: Math.round(e.maxHp * 1.5),
        hp: Math.round(e.maxHp * 1.5),
        attack: e.attack * 1.2,
      }))
    : enemies;

  return (
    <Battle
      profileId={profileId}
      zone={{ key: zone.key, name: zone.name, domain: zone.domain, backdrop: zone.backdrop }}
      team={carried}
      enemies={scaled}
      runNodeId={nodeParam ?? null}
      boss={node?.kind === "boss"}
      satchel={satchel}
      resumed={saved ?? undefined}
      lure={run?.lure ?? false}
    />
  );
}
