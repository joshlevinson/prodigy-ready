import { NextResponse } from "next/server";
import { listProfiles, createProfile } from "@/server/repo/profiles";
import { ensureStarter } from "@/server/repo/progression";
import { AVATAR_BY_KEY } from "@/content/avatars";
import { STARTER_KEYS } from "@/content/creatures";

export async function GET() {
  return NextResponse.json({ profiles: await listProfiles() });
}

export async function POST(req: Request) {
  const body = await req.json();
  const name = String(body?.displayName ?? "").trim();

  if (name.length < 1 || name.length > 24) {
    return NextResponse.json({ error: "Name must be 1-24 characters." }, { status: 400 });
  }

  const avatarKey = String(body?.avatarKey ?? "wanderer");
  const starterKey = String(body?.starterKey ?? "");

  const profile = await createProfile(
    name,
    AVATAR_BY_KEY.has(avatarKey) ? avatarKey : "wanderer",
  );

  // `ensureStarter` has always taken a preferred starter and nothing ever passed one, so
  // every player silently got the first one in the list and was never asked.
  await ensureStarter(profile.id, STARTER_KEYS.includes(starterKey) ? starterKey : undefined);

  return NextResponse.json({ profile: { id: profile.id, displayName: profile.displayName } });
}
