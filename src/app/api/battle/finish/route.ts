import { NextResponse } from "next/server";
import { applyBattleOutcome } from "@/server/repo/progression";
import type { Combatant } from "@/server/engine/battle";

export async function POST(req: Request) {
  const body = await req.json();

  const profileId = String(body?.profileId ?? "");
  const outcome = String(body?.outcome ?? "");
  const zoneKey = String(body?.zoneKey ?? "foundations");
  const enemy = body?.enemy as Combatant | undefined;

  if (!profileId || !enemy || !["won", "lost", "caught"].includes(outcome)) {
    return NextResponse.json({ error: "bad request" }, { status: 400 });
  }

  const result = await applyBattleOutcome({
    profileId,
    outcome: outcome as "won" | "lost" | "caught",
    enemy,
    teamHp: (body?.teamHp ?? {}) as Record<string, number>,
    zoneKey,
    bestStreak: Number(body?.bestStreak ?? 0),
  });

  return NextResponse.json({ result });
}
