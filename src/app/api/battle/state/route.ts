import { NextResponse } from "next/server";
import { saveBattle } from "@/server/repo/battles";

/**
 * Save a fight between turns, so a refresh resumes it rather than rerolling it.
 *
 * Trusting the client with the state is a deliberate limit: this is a single-player game
 * on a kid's own machine, and the alternative is running the whole engine server-side for
 * every turn. Worth revisiting if the game ever has a leaderboard.
 */
export async function POST(req: Request) {
  const body = await req.json();
  const profileId = String(body?.profileId ?? "");
  if (!profileId || !body?.state) {
    return NextResponse.json({ error: "profileId and state required" }, { status: 400 });
  }

  await saveBattle(profileId, body?.nodeId ? String(body.nodeId) : null, body.state);
  return NextResponse.json({ ok: true });
}
