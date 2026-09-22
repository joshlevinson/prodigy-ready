import { NextResponse } from "next/server";
import { deleteProfile, getProfile, resetProgress } from "@/server/repo/profiles";

/**
 * Resetting and deleting a character.
 *
 * Deleting demands the character's name back, typed exactly. This is the one action in the
 * app that destroys a child's reading record, and a misplaced click should not be able to
 * do it — so the check is server-side and not merely a dialog the page could skip.
 */
export async function POST(req: Request) {
  const body = await req.json();
  const profileId = String(body?.profileId ?? "");
  const action = String(body?.action ?? "");

  const profile = await getProfile(profileId);
  if (!profile) return NextResponse.json({ error: "no such character" }, { status: 404 });

  if (action === "reset") {
    await resetProgress(profileId);
    return NextResponse.json({ ok: true });
  }

  if (action === "delete") {
    const typed = String(body?.confirmName ?? "").trim();
    if (typed.toLowerCase() !== profile.displayName.trim().toLowerCase()) {
      return NextResponse.json(
        { error: "Type the character's name exactly to delete." },
        { status: 400 },
      );
    }
    await deleteProfile(profileId);
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "unknown action" }, { status: 400 });
}
