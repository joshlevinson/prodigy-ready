import { notFound, redirect } from "next/navigation";
import { getProfile } from "@/server/repo/profiles";
import { activeRun, startRun } from "@/server/repo/runs";
import { getTeam } from "@/server/repo/progression";
import { zoneFor, ZONES } from "@/content/zones";
import { RunScreen } from "./RunScreen";

export const dynamic = "force-dynamic";

export default async function ZonePage({
  params,
}: {
  params: Promise<{ profileId: string; zoneKey: string }>;
}) {
  const { profileId, zoneKey } = await params;
  const profile = await getProfile(profileId);
  if (!profile || !ZONES.some((z) => z.key === zoneKey)) notFound();

  const zone = zoneFor(zoneKey);
  if ((profile.character?.level ?? 1) < zone.requiredLevel) redirect(`/map/${profileId}`);

  // Resume a run in this zone; otherwise begin one.
  const existing = await activeRun(profileId);
  const run = existing && existing.zoneKey === zoneKey ? existing : await startRun(profileId, zoneKey);
  const team = await getTeam(profileId);

  return (
    <RunScreen
      profileId={profileId}
      zone={{ key: zone.key, name: zone.name, blurb: zone.blurb }}
      run={run}
      team={team.map((c) => ({ id: c.id, name: c.name, maxHp: c.maxHp }))}
    />
  );
}
