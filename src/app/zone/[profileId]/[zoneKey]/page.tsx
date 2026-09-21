import { notFound, redirect } from "next/navigation";
import { getProfile } from "@/server/repo/profiles";
import { arriveAtZone } from "@/server/repo/runs";
import { getTeam } from "@/server/repo/progression";
import { zoneFor, ZONES } from "@/content/zones";
import { zoneRouteArt } from "@/content/assets";
import { RunScreen } from "./RunScreen";
import { ZoneGate } from "./ZoneGate";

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

  // Reads only. Setting out is something the player does on purpose — see ZoneGate.
  const arrival = await arriveAtZone(profileId, zoneKey);
  const view = { key: zone.key, name: zone.name, blurb: zone.blurb };

  if (arrival.kind !== "active") {
    const elsewhereName =
      arrival.kind === "elsewhere" ? zoneFor(arrival.zoneKey).name : undefined;
    return (
      <ZoneGate profileId={profileId} zone={view} arrival={arrival} elsewhereName={elsewhereName} />
    );
  }

  const team = await getTeam(profileId);
  const art = zone.route
    ? { src: zoneRouteArt(zone.key), ...zone.route }
    : undefined;

  return (
    <RunScreen
      profileId={profileId}
      zone={view}
      art={art}
      run={arrival.run}
      team={team.map((c) => ({ id: c.id, name: c.name, maxHp: c.maxHp }))}
    />
  );
}
