import { NextResponse } from "next/server";
import { recordAnswer } from "@/server/repo/practice";

export async function POST(req: Request) {
  const body = await req.json();

  const profileId = String(body?.profileId ?? "");
  const itemId = String(body?.itemId ?? "");
  const choiceIndex = Number(body?.choiceIndex);
  const msElapsed = Number(body?.msElapsed ?? 0);
  const afterHint = Boolean(body?.afterHint);

  if (!profileId || !itemId || !Number.isInteger(choiceIndex) || choiceIndex < 0 || choiceIndex > 3) {
    return NextResponse.json({ error: "bad request" }, { status: 400 });
  }

  const result = await recordAnswer({
    profileId,
    itemId,
    choiceIndex,
    msElapsed: Number.isFinite(msElapsed) ? Math.max(0, msElapsed) : 0,
    afterHint,
  });

  return NextResponse.json({ result });
}
