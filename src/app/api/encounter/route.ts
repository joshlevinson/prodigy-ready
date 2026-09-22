import { NextResponse } from "next/server";
import { nextEncounter, takeEncounterAction } from "@/server/repo/encounters";
import { zoneFor } from "@/content/zones";

export async function POST(req: Request) {
  const body = await req.json();
  const profileId = String(body?.profileId ?? "");
  if (!profileId) return NextResponse.json({ error: "profileId required" }, { status: 400 });

  // Taking an action: the outcome is decided server-side. The client is never told which
  // action was the good one until after it has committed to one.
  if (body?.itemId !== undefined && body?.actionIndex !== undefined) {
    try {
      const outcome = await takeEncounterAction(
        profileId,
        String(body.itemId),
        Number(body.actionIndex),
      );
      return NextResponse.json({ outcome });
    } catch (err) {
      return NextResponse.json(
        { error: err instanceof Error ? err.message : "encounter error" },
        { status: 400 },
      );
    }
  }

  const zoneKey = body?.zoneKey ? String(body.zoneKey) : null;
  const domains = zoneKey ? [zoneFor(zoneKey).domain] : undefined;
  const served = await nextEncounter(profileId, {
    domains,
    excludeItemIds: Array.isArray(body?.excludeItemIds) ? body.excludeItemIds : [],
  });

  return NextResponse.json({ encounter: served?.presented ?? null });
}
