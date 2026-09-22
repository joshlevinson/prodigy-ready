import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/server/db";
import { getSatchel, grantItem, consumeItem } from "../satchel";

/**
 * The satchel, against the real database.
 *
 * This exists because the first version of it crashed on the play page — the Prisma client
 * had not been regenerated after the migration, so `prisma.satchelItem` was undefined and
 * nothing in the test suite touched it to notice.
 */

const PROFILE = "test-satchel";

beforeEach(async () => {
  await prisma.profile.deleteMany({ where: { id: PROFILE } });
  await prisma.profile.create({ data: { id: PROFILE, displayName: "Satchel" } });
});
afterAll(async () => {
  await prisma.profile.deleteMany({ where: { id: PROFILE } });
});

describe("carrying things", () => {
  it("starts empty", async () => {
    expect(await getSatchel(PROFILE)).toEqual({});
  });

  it("takes something in", async () => {
    expect(await grantItem(PROFILE, "salve")).toEqual({ salve: 1 });
  });

  it("stacks more of the same", async () => {
    await grantItem(PROFILE, "salve");
    expect(await grantItem(PROFILE, "salve", 2)).toEqual({ salve: 3 });
  });

  it("keeps different items apart", async () => {
    await grantItem(PROFILE, "salve");
    await grantItem(PROFILE, "tonic");
    expect(await getSatchel(PROFILE)).toEqual({ salve: 1, tonic: 1 });
  });

  it("refuses something nobody defined", async () => {
    await expect(grantItem(PROFILE, "elixir-of-nope")).rejects.toThrow(/unknown consumable/);
  });

  it("spends one", async () => {
    await grantItem(PROFILE, "salve", 2);
    expect(await consumeItem(PROFILE, "salve")).toEqual({ salve: 1 });
  });

  it("stops offering an item once the last one is gone", async () => {
    await grantItem(PROFILE, "salve");
    await consumeItem(PROFILE, "salve");
    expect(await getSatchel(PROFILE)).toEqual({});
  });

  it("refuses to spend what is not there", async () => {
    // The count is the only thing stopping a satchel from being a way to never answer
    // another question, so this has to fail rather than heal for free.
    expect(await consumeItem(PROFILE, "salve")).toBeNull();
  });

  it("refuses to spend past empty", async () => {
    await grantItem(PROFILE, "salve");
    await consumeItem(PROFILE, "salve");
    expect(await consumeItem(PROFILE, "salve")).toBeNull();
  });
});
