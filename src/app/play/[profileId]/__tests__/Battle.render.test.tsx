// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Battle } from "../Battle";
import { setBattleRng } from "@/server/engine/flow/battleMachine";
import type { Combatant } from "@/server/engine/battle";

/**
 * Render tests for the battle screen.
 *
 * These exist because of a crash that reached the player: catching the last creature
 * empties the pack, `target()` returned undefined, and the screen died reading `.element`
 * off it. Every engine test passed — the engine was right, the render was not.
 *
 * So the rule is that a UI scenario gets a render test, not a browser session.
 */

vi.mock("next/image", () => ({
  default: ({ alt = "" }: { alt?: string }) => <img alt={alt} />,
}));

const mob = (over: Partial<Combatant> = {}): Combatant => ({
  id: "p1", speciesKey: "cinderpup", name: "Cinderpup", element: "ember",
  spriteKey: "cinderpup1", level: 5, hp: 40, maxHp: 40, attack: 10, ...over,
});

const foe = (over: Partial<Combatant> = {}): Combatant => ({
  id: "e1", speciesKey: "raptor", name: "Raptor", element: "frost", spriteKey: "raptor",
  level: 5, hp: 60, maxHp: 60, attack: 5, rarity: 1, ...over,
});

const zone = {
  key: "vocabulary" as const,
  name: "Thornwood",
  domain: "vocab",
  backdrop: { blurPx: 3, brightness: 0.55, saturate: 0.8 },
};

function renderBattle(props: Partial<Parameters<typeof Battle>[0]> = {}) {
  return render(
    <Battle
      profileId="p"
      zone={zone}
      team={[mob()]}
      enemies={[foe()]}
      {...props}
    />,
  );
}

beforeEach(() => {
  // The screen loads a question on entering `loading`; keep it pending so these tests
  // observe the initial render rather than racing an async transition.
  vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
});

describe("the battle screen renders", () => {
  it("shows both sides and the move picker on entry", () => {
    renderBattle();
    expect(screen.getByText("Cinderpup")).toBeDefined();
    expect(screen.getByText("Raptor")).toBeDefined();
    expect(screen.getByText(/choose your move/i)).toBeDefined();
  });

  it("refuses to start with an empty pack rather than render a broken screen", () => {
    expect(() => renderBattle({ enemies: [] })).toThrow(/at least one enemy/);
  });

  it("survives a pack where every member is down", () => {
    expect(() =>
      renderBattle({ enemies: [foe({ hp: 0 }), foe({ id: "e2", hp: 0 })] }),
    ).not.toThrow();
  });

  it("renders a full pack of three", () => {
    renderBattle({
      enemies: [
        foe({ id: "a", name: "Raptor A" }),
        foe({ id: "b", name: "Raptor B", element: "storm" }),
        foe({ id: "c", name: "Raptor C", element: "ooze" }),
      ],
    });
    for (const name of ["Raptor A", "Raptor B", "Raptor C"]) {
      expect(screen.getByText(name)).toBeDefined();
    }
  });

  it("survives a team member being down", () => {
    expect(() =>
      renderBattle({ team: [mob({ hp: 0 }), mob({ id: "p2", name: "Frostkit" })] }),
    ).not.toThrow();
  });

  it("refuses to build a battle with no team, rather than rendering a broken one", () => {
    // Guarded at construction: `active()` has the same shape that crashed `target()`.
    expect(() => renderBattle({ team: [] })).toThrow(/at least one creature/);
  });
});

describe("catching the last creature", () => {
  /**
   * THE CRASH, reproduced the way it actually happens.
   *
   * The pack does not start empty — it EMPTIES mid-battle when the last creature is
   * caught, and the screen then re-renders over a field with nothing on it. That is what
   * threw "Cannot read properties of undefined (reading 'element')".
   */
  const QUESTION = {
    itemId: "q1",
    skillCode: "vocab.context-clues",
    type: "mcq4" as const,
    stem: "What does it mean?",
    options: ["right", "wrong a", "wrong b", "wrong c"],
    passage: null,
  };

  const GRADED = {
    correct: true, correctIndex: 0, teach: "Look again.",
    rationales: ["yes", "no", "no", "no"], hintEliminates: 3,
  };

  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => ({
      ok: true,
      json: async () => {
        if (String(url).includes("/api/question")) return { question: QUESTION };
        if (String(url).includes("/api/answer")) return { result: GRADED };
        return {
          result: {
            xp: 10, gold: 5, levelsGained: 0, newLevel: 5,
            evolved: [], caught: [{ id: "c1", name: "Raptor" }], unlockedZone: null,
          },
        };
      },
    })));
    // Make the catch land every time.
    //
    // NOT via vi.spyOn(Math, "random"): the machine captures Math.random into a
    // module-level reference at import time, so a later spy never applies. This test
    // was passing on luck — at 4/60 health the real catch chance is ~76%, so it went
    // green most runs and failed the rest. setBattleRng is the actual seam.
    setBattleRng(() => 0);
  });

  it("does not crash when the pack empties", async () => {
    // Weakened enough for Catch to be offered, with the Focus to pay for it.
    renderBattle({ enemies: [foe({ hp: 4, maxHp: 60 })] });

    fireEvent.click(await screen.findByRole("button", { name: /catch/i }));
    fireEvent.click(await screen.findByRole("button", { name: /right/i }));

    // Run out the turn animation; the catch sequence is several beats long.
    await act(async () => {
      vi.useFakeTimers();
      await vi.advanceTimersByTimeAsync(30_000);
      vi.useRealTimers();
    });

    // The pack is gone, the outcome screen is up, and nothing threw on the way.
    const shown = () => document.body.textContent ?? "";
    expect(shown()).toMatch(/caught/i);
    expect(shown()).toMatch(/XP/);
    // The creature's nameplate is gone with it — there is nothing left to aim at.
    expect(screen.queryByRole("button", { name: /target Raptor/i })).toBeNull();
  });
});
