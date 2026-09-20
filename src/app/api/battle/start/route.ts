import { NextResponse } from "next/server";
import { ensureStarter, getTeam, rollZoneEncounter } from "@/server/repo/progression";
import { getProfile } from "@/server/repo/profiles";
import { zoneFor } from "@/content/zones";

export async function POST(req: Request) {
  const body = await req.json();
  const profileId = String(body?.profileId ?? "");
  const zoneKey = String(body?.zoneKey ?? "foundations");

  if (!profileId) return NextResponse.json({ error: "profileId required" }, { status: 400 });

  const profile = await getProfile(profileId);
  if (!profile) return NextResponse.json({ error: "unknown profile" }, { status: 404 });

  const zone = zoneFor(zoneKey);
  if ((profile.character?.level ?? 1) < zone.requiredLevel) {
    return NextResponse.json({ error: "zone locked" }, { status: 403 });
  }

  // A profile should never reach a battle with an empty team.
  await ensureStarter(profileId);

  const [team, enemy] = await Promise.all([
    getTeam(profileId),
    rollZoneEncounter(profileId, zoneKey),
  ]);

  return NextResponse.json({
    team,
    enemy,
    zone: { key: zone.key, name: zone.name, domain: zone.domain, backdrop: zone.backdrop },
  });
}
