import { NextResponse } from "next/server";
import { prisma } from "@/server/db";

/** Set the active team: up to 3 creature ids, in slot order. */
export async function POST(req: Request) {
  const body = await req.json();
  const profileId = String(body?.profileId ?? "");
  const ids: string[] = Array.isArray(body?.creatureIds) ? body.creatureIds.map(String) : [];

  if (!profileId) return NextResponse.json({ error: "profileId required" }, { status: 400 });
  if (ids.length === 0) {
    // An empty team would drop him into a battle with nothing to fight with.
    return NextResponse.json({ error: "team needs at least one creature" }, { status: 400 });
  }
  if (ids.length > 3) return NextResponse.json({ error: "team holds three" }, { status: 400 });

  const owned = await prisma.caughtCreature.findMany({
    where: { profileId, id: { in: ids } },
    select: { id: true },
  });
  if (owned.length !== ids.length) {
    return NextResponse.json({ error: "unknown creature" }, { status: 400 });
  }

  await prisma.$transaction(async (tx) => {
    await tx.caughtCreature.updateMany({ where: { profileId }, data: { teamSlot: null } });
    for (const [slot, id] of ids.entries()) {
      await tx.caughtCreature.update({ where: { id }, data: { teamSlot: slot } });
    }
  });

  return NextResponse.json({ ok: true });
}
