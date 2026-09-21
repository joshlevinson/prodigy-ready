import { NextResponse } from "next/server";
import {
  activeRun, completeNode, endRun, enterNode, resolveCache, resolveRest, startRun,
} from "@/server/repo/runs";

export async function POST(req: Request) {
  const body = await req.json();
  const profileId = String(body?.profileId ?? "");
  const action = String(body?.action ?? "");
  if (!profileId) return NextResponse.json({ error: "profileId required" }, { status: 400 });

  try {
    switch (action) {
      case "start":
        return NextResponse.json({ run: await startRun(profileId, String(body.zoneKey)) });
      case "enter":
        return NextResponse.json({ run: await enterNode(profileId, String(body.nodeId)) });
      case "complete":
        return NextResponse.json({ run: await completeNode(profileId, { teamHp: body.teamHp }) });
      case "rest":
        return NextResponse.json({ outcome: await resolveRest(profileId, body.choice) });
      case "cache":
        return NextResponse.json({ reward: await resolveCache(profileId) });
      case "leave":
        await endRun(profileId, "left");
        return NextResponse.json({ ok: true });
      default:
        return NextResponse.json({ run: await activeRun(profileId) });
    }
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "run error" },
      { status: 400 },
    );
  }
}
