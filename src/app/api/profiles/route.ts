import { NextResponse } from "next/server";
import { listProfiles, createProfile } from "@/server/repo/profiles";

export async function GET() {
  return NextResponse.json({ profiles: await listProfiles() });
}

export async function POST(req: Request) {
  const body = await req.json();
  const name = String(body?.displayName ?? "").trim();

  if (name.length < 1 || name.length > 24) {
    return NextResponse.json({ error: "Name must be 1-24 characters." }, { status: 400 });
  }

  const profile = await createProfile(name);
  return NextResponse.json({ profile: { id: profile.id, displayName: profile.displayName } });
}
