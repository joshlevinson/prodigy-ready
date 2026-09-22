import { notFound, redirect } from "next/navigation";
import { getProfile } from "@/server/repo/profiles";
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
  const [team, enemies, run] = await Promise.all([
    getTeam(profileId),
    rollZoneEncounter(profileId, zone.key),
    activeRun(profileId),
  ]);

  // Inside a run, health carries between nodes — that is what makes Camp stops and the
  // "push on or turn back" question mean anything.
  const carried = run
    ? team.map((c) => ({ ...c, hp: Math.max(1, Math.min(c.maxHp, run.teamHp[c.id] ?? c.maxHp)) }))
    : team;

  const node = run && nodeParam ? nodeById(run.map, nodeParam) : undefined;
  const elite = node?.kind === "elite" || node?.kind === "boss";

  // An elite is the same creature with more behind it: tougher, and worth more.
  const scaled = elite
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
      lure={run?.lure ?? false}
    />
  );
}
