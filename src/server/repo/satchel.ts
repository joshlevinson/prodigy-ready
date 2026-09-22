/**
 * What the player is carrying.
 *
 * One row per (profile, item) holding a count, rather than a Json blob — see the
 * portability contract at the top of the schema.
 */

import { prisma } from "../db";
import { CONSUMABLE_BY_KEY, type Satchel } from "@/content/consumables";

export async function getSatchel(profileId: string): Promise<Satchel> {
  const rows = await prisma.satchelItem.findMany({
    where: { profileId, count: { gt: 0 } },
  });
  return Object.fromEntries(rows.map((r) => [r.itemKey, r.count]));
}

/** Put something in the satchel. Unknown keys are refused rather than stored. */
export async function grantItem(
  profileId: string,
  itemKey: string,
  amount = 1,
): Promise<Satchel> {
  if (!CONSUMABLE_BY_KEY.has(itemKey)) throw new Error(`unknown consumable: ${itemKey}`);

  await prisma.satchelItem.upsert({
    where: { profileId_itemKey: { profileId, itemKey } },
    create: { profileId, itemKey, count: Math.max(0, amount) },
    update: { count: { increment: Math.max(0, amount) } },
  });
  return getSatchel(profileId);
}

/**
 * Spend one. Returns null when there was nothing to spend, so the caller can refuse the
 * action rather than heal for free — the count is the only thing stopping a satchel from
 * being a way to never answer another question.
 */
export async function consumeItem(
  profileId: string,
  itemKey: string,
): Promise<Satchel | null> {
  const row = await prisma.satchelItem.findUnique({
    where: { profileId_itemKey: { profileId, itemKey } },
  });
  if (!row || row.count <= 0) return null;

  await prisma.satchelItem.update({
    where: { id: row.id },
    data: { count: row.count - 1 },
  });
  return getSatchel(profileId);
}
