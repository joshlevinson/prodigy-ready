import { NextResponse } from "next/server";
import { applyBattleOutcome } from "@/server/repo/progression";
import { closeBattles } from "@/server/repo/battles";
import type { Combatant } from "@/server/engine/battle";

export async function POST(req: Request) {
  const body = await req.json();

  const profileId = String(body?.profileId ?? "");
  const outcome = String(body?.outcome ?? "");
  const zoneKey = String(body?.zoneKey ?? "foundations");
  const enemies = (body?.enemies ?? []) as Combatant[];
  const caughtSpeciesKeys = (body?.caughtSpeciesKeys ?? []) as string[];

  if (!profileId || enemies.length === 0 || !["won", "lost", "caught"].includes(outcome)) {
    return NextResponse.json({ error: "bad request" }, { status: 400 });
  }

  const result = await applyBattleOutcome({
    profileId,
    outcome: outcome as "won" | "lost" | "caught",
    enemies,
    caughtSpeciesKeys,
    teamHp: (body?.teamHp ?? {}) as Record<string, number>,
    zoneKey,
    bestStreak: Number(body?.bestStreak ?? 0),
    fought: Array.isArray(body?.fought) ? (body.fought as string[]) : undefined,
  });

  // A finished fight must never be resumable — otherwise a refresh after winning would
  // drop the player back into the battle they just banked the rewards for.
  await closeBattles(profileId, outcome as "won" | "lost" | "caught");

  return NextResponse.json({ result });
}
