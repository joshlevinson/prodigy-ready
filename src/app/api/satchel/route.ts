import { NextResponse } from "next/server";
import { consumeItem, getSatchel } from "@/server/repo/satchel";

export async function POST(req: Request) {
  const body = await req.json();
  const profileId = String(body?.profileId ?? "");
  const itemKey = String(body?.itemKey ?? "");
  if (!profileId) return NextResponse.json({ error: "profileId required" }, { status: 400 });

  // The count is the only thing stopping a satchel from being a way to never answer
  // another question, so spending is refused server-side rather than trusted from the page.
  if (!itemKey) return NextResponse.json({ satchel: await getSatchel(profileId) });

  const satchel = await consumeItem(profileId, itemKey);
  if (!satchel) return NextResponse.json({ error: "nothing to spend" }, { status: 409 });
  return NextResponse.json({ satchel });
}
