// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Battle } from "../Battle";
import { setBattleRng } from "@/server/engine/flow/battleMachine";
import type { Combatant } from "@/server/engine/battle";

/**
 * Finishing a fight that is a node on a run.
 *
 * Reported: "I battled a creature in one but it didn't let me then advance to another
 * path node." The repo layer walks a run correctly and `/api/run` dispatches `complete`,
 * so the question these tests answer is whether the battle screen ever *asks* it to.
 */

vi.mock("next/image", () => ({
  default: ({ alt = "" }: { alt?: string }) => <img alt={alt} />,
}));

const mob = (over: Partial<Combatant> = {}): Combatant => ({
  id: "p1", speciesKey: "cinderpup", name: "Cinderpup", element: "ember",
  spriteKey: "cinderpup1", level: 5, hp: 40, maxHp: 40, attack: 999, ...over,
});

const foe = (over: Partial<Combatant> = {}): Combatant => ({
  id: "e1", speciesKey: "raptor", name: "Raptor", element: "frost", spriteKey: "raptor",
  level: 5, hp: 1, maxHp: 1, attack: 0, rarity: 1, ...over,
});

const zone = {
  key: "vocabulary" as const,
  name: "Thornwood",
  domain: "vocab",
  backdrop: { blurPx: 3, brightness: 0.55, saturate: 0.8 },
};

const question = {
  itemId: "i1", skillKey: "vocab.context", stem: "Pick one.",
  options: ["a", "b", "c", "d"], teach: "because.",
};

/** Every request the screen makes, in order. */
let calls: { url: string; body: Record<string, unknown> }[] = [];

function stubFetch() {
  calls = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const body = init?.body ? JSON.parse(String(init.body)) : {};
    calls.push({ url, body });
    const json =
      url === "/api/question" ? { question }
      : url === "/api/answer"
        ? { result: { correct: true, correctIndex: 0, teach: "", rationales: ["a1", "b1", "c1", "d1"], hintEliminates: 1 } }
      : url === "/api/battle/finish"
        ? { result: { xp: 10, gold: 5, levelsGained: 0, evolved: [], caught: [] } }
        : { run: {} };
    return { ok: true, json: async () => json } as unknown as Response;
  }));
}

const sent = (action: string) =>
  calls.filter((c) => c.url === "/api/run" && c.body.action === action);

beforeEach(() => {
  stubFetch();
  setBattleRng(() => 0.99); // never let a catch fire
  vi.useFakeTimers({ shouldAdvanceTime: true });
});
afterEach(() => {
  vi.useRealTimers();
  setBattleRng(Math.random);
});

/** Answer once, then run out every animation beat. */
async function fightOnce(correct = true) {
  if (!correct) {
    (globalThis.fetch as ReturnType<typeof vi.fn>).mockImplementation(
      async (url: string, init?: RequestInit) => {
        const body = init?.body ? JSON.parse(String(init.body)) : {};
        calls.push({ url, body });
        const json =
          url === "/api/question" ? { question }
          : url === "/api/answer"
            ? { result: { correct: false, correctIndex: 0, teach: "t", rationales: ["a1", "b1", "c1", "d1"], hintEliminates: 1 } }
          : url === "/api/battle/finish"
            ? { result: { xp: 0, gold: 0, levelsGained: 0, evolved: [], caught: [] } }
            : { run: {} };
        return { ok: true, json: async () => json } as unknown as Response;
      },
    );
  }
  await screen.findByText(/choose your move/i);
  fireEvent.click(screen.getByRole("button", { name: /ember/i }));
  const opt = await screen.findByRole("button", { name: /1\s*a/i });
  fireEvent.click(opt);
  await act(async () => { await vi.advanceTimersByTimeAsync(12_000); });
}

const winTheFight = () => fightOnce(true);

describe("a battle that is a node on a run", () => {
  it("marks the node cleared when it is won", async () => {
    render(
      <Battle profileId="p" zone={zone} team={[mob()]} enemies={[foe()]} runNodeId="n0-0" />,
    );
    await winTheFight();

    await waitFor(() => expect(sent("complete")).toHaveLength(1));
    expect(sent("complete")[0].body).toMatchObject({ profileId: "p" });
    expect(sent("leave"), "a win must not end the run").toHaveLength(0);
  });

  it("carries the team's remaining health back into the run", async () => {
    render(
      <Battle
        profileId="p" zone={zone} runNodeId="n0-0"
        team={[mob({ hp: 27 })]} enemies={[foe()]}
      />,
    );
    await winTheFight();

    await waitFor(() => expect(sent("complete")).toHaveLength(1));
    expect(sent("complete")[0].body.teamHp).toMatchObject({ p1: 27 });
  });

  it("asks exactly once, however many times the screen re-renders", async () => {
    render(
      <Battle profileId="p" zone={zone} team={[mob()]} enemies={[foe()]} runNodeId="n0-0" />,
    );
    await winTheFight();
    await act(async () => { await vi.advanceTimersByTimeAsync(5_000); });

    expect(sent("complete")).toHaveLength(1);
  });

  it("touches no run at all outside one", async () => {
    render(<Battle profileId="p" zone={zone} team={[mob()]} enemies={[foe()]} />);
    await winTheFight();
    await waitFor(() => expect(calls.some((c) => c.url === "/api/battle/finish")).toBe(true));

    expect(calls.filter((c) => c.url === "/api/run")).toHaveLength(0);
  });
});

describe("answering the same question twice", () => {
  it("does not hang when the retry comes straight after a miss", async () => {
    // A first miss hands control back with the SAME question still on screen, and the
    // retry used to freeze the battle: the in-flight guard keyed on (state, item, choice)
    // and could not tell a retry apart from the attempt it had already sent. The fight
    // never ended, so the run node was never cleared.
    //
    // The retry picks a DIFFERENT option now, because the one he missed with is struck out
    // and refused — which is the behaviour hint.test.ts pins down.
    render(
      <Battle profileId="p" zone={zone} team={[mob()]} enemies={[foe({ hp: 500 })]} runNodeId="n0-0" />,
    );
    await fightOnce(false);

    const graded = () => calls.filter((c) => c.url === "/api/answer").length;
    expect(graded()).toBe(1);

    fireEvent.click(await screen.findByRole("button", { name: /2\s*b/i }));
    await act(async () => { await vi.advanceTimersByTimeAsync(12_000); });

    expect(graded(), "the retry was never sent — the battle is stuck").toBe(2);
  });

  it("keeps the battle alive after a miss", async () => {
    render(
      <Battle profileId="p" zone={zone} team={[mob()]} enemies={[foe({ hp: 500 })]} runNodeId="n0-0" />,
    );
    await fightOnce(false);
    fireEvent.click(await screen.findByRole("button", { name: /2\s*b/i }));
    await act(async () => { await vi.advanceTimersByTimeAsync(12_000); });

    // Something must be on screen to act on: another question, or the end of the fight.
    const alive =
      screen.queryByRole("button", { name: /1\s*a/i }) !== null ||
      screen.queryByText(/choose your move/i) !== null ||
      screen.queryByText(/driven back|defeated|caught/i) !== null;
    expect(alive, "the screen went quiet with nothing to do").toBe(true);
  });
});
