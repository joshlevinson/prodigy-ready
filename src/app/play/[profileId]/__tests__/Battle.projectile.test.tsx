// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { Battle } from "../Battle";
import { setBattleRng } from "@/server/engine/flow/battleMachine";
import type { Combatant } from "@/server/engine/battle";
import { allySpot } from "@/components/battle/AllyRow";
import { PACK_LAYOUT_FOR_TEST } from "../Battle";

/**
 * Seeing the shot.
 *
 * Reported twice: "I can't see my creature's projectiles". The engine emits the frame with
 * the right endpoints — that is covered in engine/__tests__/projectile.test.ts — so this
 * asks the only remaining question: does the screen actually draw it, and where.
 */

// Unlike the other render tests, this one needs the src, since that is what identifies a
// projectile in the DOM.
vi.mock("next/image", () => ({
  default: ({ alt = "", src = "", style = {} }: { alt?: string; src?: string; style?: object }) => (
    <img alt={alt} src={typeof src === "string" ? src : ""} style={style} />
  ),
}));

const you = (over: Partial<Combatant> = {}): Combatant => ({
  id: "p1", speciesKey: "cinderpup", name: "Cinderpup", element: "ember",
  spriteKey: "cinderpup1", level: 5, hp: 40, maxHp: 40, attack: 12, ...over,
});

const foe = (over: Partial<Combatant> = {}): Combatant => ({
  id: "e1", speciesKey: "raptor", name: "Raptor", element: "frost", spriteKey: "raptor",
  level: 5, hp: 400, maxHp: 400, attack: 0, rarity: 1, ...over,
});

const zone = {
  key: "vocabulary" as const, name: "Thornwood", domain: "vocab",
  backdrop: { blurPx: 3, brightness: 0.55, saturate: 0.8 },
};

const question = {
  itemId: "i1", skillKey: "vocab.context", stem: "Pick one.",
  options: ["a", "b", "c", "d"], teach: "because.",
};

function stubFetch(correct: boolean) {
  vi.stubGlobal("fetch", vi.fn(async (url: string) => ({
    ok: true,
    json: async () =>
      url === "/api/question" ? { question }
      : url === "/api/answer"
        ? { result: { correct, correctIndex: 0, teach: "t", rationales: ["a","b","c","d"], hintEliminates: 1 } }
      : url === "/api/battle/finish"
        ? { result: { xp: 1, gold: 1, levelsGained: 0, evolved: [], caught: [] } }
        : { run: {} },
  } as unknown as Response)));
}

/** Every projectile the screen showed during a turn, with where it was drawn. */
function watchTurn() {
  const seen: { src: string; left: string; top: string }[] = [];
  return {
    seen,
    sample() {
      for (const img of document.querySelectorAll<HTMLImageElement>("img")) {
        if (!img.getAttribute("src")?.includes("_shot")) continue;
        seen.push({
          src: img.getAttribute("src") ?? "",
          left: img.style.left,
          top: img.style.top,
        });
      }
    },
  };
}

beforeEach(() => {
  setBattleRng(() => 0.99);
  vi.useFakeTimers({ shouldAdvanceTime: true });
});
afterEach(() => {
  vi.useRealTimers();
  setBattleRng(Math.random);
});

async function castEmberBolt(correct: boolean) {
  stubFetch(correct);
  render(<Battle profileId="p" zone={zone} team={[you()]} enemies={[foe()]} />);
  await screen.findByText(/choose your move/i);
  fireEvent.click(screen.getByRole("button", { name: /ember bolt/i }));
  fireEvent.click(await screen.findByRole("button", { name: /1\s*a/i }));

  const watch = watchTurn();
  for (let t = 0; t < 5000; t += 8) {
    await act(async () => { await vi.advanceTimersByTimeAsync(8); });
    watch.sample();
  }
  return watch.seen;
}

describe("the player's shot", () => {
  it("is drawn at all", async () => {
    const shots = await castEmberBolt(true);
    expect(shots.length, "no projectile was ever rendered").toBeGreaterThan(0);
  });

  it("is the element of the spell that was cast", async () => {
    const shots = await castEmberBolt(true);
    expect(shots[0].src).toContain("ember_shot");
  });

  it("is positioned in the same units as the creatures", async () => {
    // The whole bug: the sprites are placed with percentages of the arena while the shot
    // was placed with viewport pixels, so it flew between two points that had nothing to
    // do with where either creature was drawn.
    const shots = await castEmberBolt(true);
    for (const s of shots) {
      expect(s.left, `left was "${s.left}" — pixels, not a share of the arena`).toMatch(/%$/);
      expect(s.top, `top was "${s.top}" — pixels, not a share of the arena`).toMatch(/%$/);
    }
  });

  it("leaves from the caster and arrives at the target", async () => {
    // Both sides throw things, so the player's is picked out by its element: the team is
    // ember, the enemy is frost.
    const mine = (await castEmberBolt(true)).filter((s) => s.src.includes("ember_shot"));
    const last = mine[mine.length - 1];

    // Read off the layouts the sprites themselves use, so moving a creature on screen
    // cannot silently leave the projectiles behind.
    const me = allySpot(1, 0);
    const them = PACK_LAYOUT_FOR_TEST[1][0];

    // Asserted as "was drawn there", not "was drawn there FIRST": the origin frame lasts
    // one paint, and pinning the sampler to catch that exact frame made this fail whenever
    // the suite ran slowly enough to shift the microtask ordering.
    expect(
      mine.some((s) => s.left === `${me.x}%` && s.top === `${me.y}%`),
      "the shot was never drawn at the player",
    ).toBe(true);
    expect(last.left, "the shot did not arrive at the enemy").toBe(`${them.x}%`);
    expect(last.top).toBe(`${them.y}%`);
  });

  it("sends the enemy's shot back the other way", async () => {
    const theirs = (await castEmberBolt(true)).filter((s) => s.src.includes("frost_shot"));
    expect(theirs.length, "the enemy never threw anything").toBeGreaterThan(0);
    expect(
      theirs.some((s) => s.left === `${PACK_LAYOUT_FOR_TEST[1][0].x}%`),
      "the enemy's shot was never drawn at the enemy",
    ).toBe(true);
    expect(theirs[theirs.length - 1].left, "it did not reach the player").toBe(
      `${allySpot(1, 0).x}%`,
    );
  });

  it("actually travels — it does not sit at one point", async () => {
    const shots = await castEmberBolt(true);
    const places = new Set(shots.map((s) => `${s.left},${s.top}`));
    expect(places.size, "the shot never moved from its origin").toBeGreaterThan(1);
  });
});
