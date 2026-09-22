// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { Battle } from "../Battle";
import type { Combatant } from "@/server/engine/battle";

/**
 * Spending an item in a battle.
 *
 * It costs the turn and asks no question, so the count is the only thing keeping it from
 * being a way to never read again — which is why the spend goes through the server and the
 * page does not get to decide it still has one.
 */

vi.mock("next/image", () => ({
  default: ({ alt = "" }: { alt?: string }) => <img alt={alt} />,
}));

const mob = (id: string, over: Partial<Combatant> = {}): Combatant => ({
  id, speciesKey: "cinderpup", name: id, element: "ember", spriteKey: "cinderpup1",
  level: 10, hp: 30, maxHp: 100, attack: 10, ...over,
});

const foe = (): Combatant => ({
  id: "e1", speciesKey: "raptor", name: "Raptor", element: "frost", spriteKey: "raptor",
  level: 10, hp: 300, maxHp: 300, attack: 2, rarity: 1,
});

const zone = {
  key: "vocabulary" as const, name: "Thornwood", domain: "vocab",
  backdrop: { blurPx: 3, brightness: 0.55, saturate: 0.8 },
};

let calls: { url: string; body: Record<string, unknown> }[] = [];

function stubFetch(spendOk = true) {
  calls = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const body = init?.body ? JSON.parse(String(init.body)) : {};
    calls.push({ url, body });
    if (url === "/api/satchel") {
      return spendOk
        ? ({ ok: true, json: async () => ({ satchel: { salve: 0 } }) } as unknown as Response)
        : ({ ok: false, status: 409, json: async () => ({ error: "nothing to spend" }) } as unknown as Response);
    }
    return { ok: true, json: async () => ({}) } as unknown as Response;
  }));
}

function show(satchel: Record<string, number>) {
  return render(
    <Battle
      profileId="p" zone={zone} team={[mob("Ash"), mob("Bram")]}
      enemies={[foe()]} satchel={satchel}
    />,
  );
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
});
afterEach(() => vi.useRealTimers());

describe("the satchel in a battle", () => {
  it("shows what is carried, with counts", () => {
    stubFetch();
    show({ salve: 2 });
    expect(screen.getByLabelText(/Use Salve, 2 left/)).toBeDefined();
  });

  it("stays out of the way when the satchel is empty", () => {
    stubFetch();
    show({});
    expect(screen.queryByText(/Satchel/)).toBeNull();
  });

  it("does not offer an item there are none of", () => {
    stubFetch();
    show({ salve: 1, tonic: 0 });
    expect(screen.getByLabelText(/Use Salve/)).toBeDefined();
    expect(screen.queryByLabelText(/Use Tonic/)).toBeNull();
  });

  it("spends it on the server before anything happens on screen", async () => {
    stubFetch();
    show({ salve: 1 });
    fireEvent.click(screen.getByLabelText(/Use Salve/));
    await act(async () => { await vi.advanceTimersByTimeAsync(50); });

    const spend = calls.find((c) => c.url === "/api/satchel");
    expect(spend, "the item was used without being spent").toBeDefined();
    expect(spend!.body).toMatchObject({ profileId: "p", itemKey: "salve" });
  });

  it("heals the side and plays the turn out", async () => {
    stubFetch();
    show({ salve: 1 });
    fireEvent.click(screen.getByLabelText(/Use Salve/));
    // The announce beat runs first; the number lands on the one after it.
    await act(async () => { await vi.advanceTimersByTimeAsync(1400); });

    // A green, prefixed number over the creature that was mended.
    expect(screen.getByText(/^\+\d+$/)).toBeDefined();
  });

  it("changes nothing when the server says there is none left", async () => {
    stubFetch(false);
    show({ salve: 1 });
    fireEvent.click(screen.getByLabelText(/Use Salve/));
    await act(async () => { await vi.advanceTimersByTimeAsync(400); });

    // Still choosing a move — the turn was not consumed.
    expect(screen.getByText(/choose your move/i)).toBeDefined();
  });

  it("puts the satchel away once the move is committed", async () => {
    stubFetch();
    show({ salve: 1 });
    fireEvent.click(screen.getByLabelText(/Use Salve/));
    await act(async () => { await vi.advanceTimersByTimeAsync(300); });
    expect(screen.queryByLabelText(/Use Salve/), "usable mid-turn").toBeNull();
  });
});
