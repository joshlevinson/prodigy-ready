import { NextResponse } from "next/server";
import { claimBounty } from "@/server/repo/bounties";

export async function POST(req: Request) {
  const body = await req.json();
  const profileId = String(body?.profileId ?? "");
  const bountyId = String(body?.bountyId ?? "");

  if (!profileId || !bountyId) {
    return NextResponse.json({ error: "bad request" }, { status: 400 });
  }

  try {
    return NextResponse.json({ reward: await claimBounty(profileId, bountyId) });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "could not claim" },
      { status: 400 },
    );
  }
}
