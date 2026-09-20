import { NextResponse } from "next/server";
import { nextQuestion } from "@/server/repo/practice";
import { zoneFor } from "@/content/zones";

export async function POST(req: Request) {
  const body = await req.json();
  const profileId = String(body?.profileId ?? "");
  if (!profileId) return NextResponse.json({ error: "profileId required" }, { status: 400 });

  const exclude: string[] = Array.isArray(body?.excludeItemIds) ? body.excludeItemIds : [];

  // A zone IS a reading strand, so the zone the player chose decides which domain the
  // questions come from. The adaptive engine then steers difficulty within it.
  const zoneKey = body?.zoneKey ? String(body.zoneKey) : null;
  const domains = zoneKey ? [zoneFor(zoneKey).domain] : undefined;

  const q = await nextQuestion(profileId, { excludeItemIds: exclude, domains });

  if (!q) {
    // Ran out of unseen items this session. Not an error — the bank is just small.
    return NextResponse.json({ question: null });
  }

  // `expected` stays server-side; it's tuning data, and showing a kid "we thought you'd
  // get this right 74% of the time" is not something this game should ever do.
  return NextResponse.json({ question: q.presented });
}
