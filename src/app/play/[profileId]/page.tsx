import { notFound, redirect } from "next/navigation";
import { getProfile } from "@/server/repo/profiles";
import { ensureStarter, getTeam, rollZoneEncounter } from "@/server/repo/progression";
import { zoneFor, ZONES } from "@/content/zones";
import { Battle } from "./Battle";

export const dynamic = "force-dynamic";

export default async function PlayPage({
  params,
  searchParams,
}: {
  params: Promise<{ profileId: string }>;
  searchParams: Promise<{ zone?: string }>;
}) {
  const { profileId } = await params;
  const { zone: zoneParam } = await searchParams;

  const profile = await getProfile(profileId);
  if (!profile) notFound();

  const level = profile.character?.level ?? 1;
  const zone = zoneFor(zoneParam && ZONES.some((z) => z.key === zoneParam) ? zoneParam : "foundations");

  // Don't let a bookmarked URL drop him into a zone he hasn't reached.
  if (level < zone.requiredLevel) redirect(`/map/${profileId}`);

  await ensureStarter(profileId);
  const [team, enemy] = await Promise.all([
    getTeam(profileId),
    rollZoneEncounter(profileId, zone.key),
  ]);

  return (
    <Battle
      profileId={profileId}
      zone={{ key: zone.key, name: zone.name, domain: zone.domain, backdrop: zone.backdrop }}
      team={team}
      enemy={enemy}
    />
  );
}
