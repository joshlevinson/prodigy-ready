import { describe, it, expect } from "vitest";
import {
  newBattle, chooseSpell, resolveAnswer, availableSpells, streakMultiplier, speedMultiplier,
  catchChance, canSnare, isOver, active, CATCH_HP_THRESHOLD, STREAK_CAP_MULTIPLIER,
  AFTER_HINT_WEIGHT, type Combatant, type BattleState,
} from "../battle";
import { spellbookFor, FOCUS_START, STRIKE } from "@/content/spells";
import type { Element } from "@/content/elements";

const mob = (over: Partial<Combatant> = {}): Combatant => ({
  id: "c1", speciesKey: "cinderpup", name: "Cinderpup", element: "ember",
  spriteKey: "cinderpup1", level: 1, hp: 40, maxHp: 40, attack: 10, ...over,
});

const foe = (element: Element, over: Partial<Combatant> = {}): Combatant =>
  mob({ id: "e1", speciesKey: "raptor", name: "Raptor", element, spriteKey: "raptor",
        hp: 200, maxHp: 200, attack: 8, rarity: 1, ...over });

/** Start a battle, pick a spell, answer it. */
function play(
  state: BattleState,
  spellKey: string,
  over: { correct?: boolean; msElapsed?: number; isPassageItem?: boolean; rng?: () => number } = {},
) {
  return resolveAnswer(chooseSpell(state, spellKey), {
    correct: over.correct ?? true,
    msElapsed: over.msElapsed ?? 10_000,
    isPassageItem: over.isPassageItem ?? false,
    rng: over.rng,
  });
}

// ---- the contract that must never change --------------------------------------------------

describe("a wrong answer is content, not punishment", () => {
  it("takes no damage on the first miss — only the streak", () => {
    const s = newBattle([mob()], foe("frost"));
    const r = play({ ...s, streak: 4 }, "strike", { correct: false });

    expect(active(r.state).hp).toBe(40);
    expect(r.state.phase).toBe("after-hint");
    expect(r.state.streak).toBe(0);
    expect(r.events).toEqual([{ type: "hint-offered" }]);
  });

  it("only lets the enemy swing after a second consecutive miss", () => {
    const s = newBattle([mob()], foe("frost"));
    const first = play(s, "strike", { correct: false });
    const second = resolveAnswer(first.state, {
      correct: false, msElapsed: 5000, isPassageItem: false,
    });

    expect(active(second.state).hp).toBe(32);
    expect(second.events.some((e) => e.type === "spell-fizzled")).toBe(true);
    expect(second.events.some((e) => e.type === "enemy-hit")).toBe(true);
  });

  it("halves damage and credit when the hint was needed", () => {
    const s = newBattle([mob()], foe("frost"));
    const missed = play(s, "strike", { correct: false });
    const recovered = resolveAnswer(missed.state, {
      correct: true, msElapsed: 10_000, isPassageItem: false,
    });

    expect(recovered.creditWeight).toBe(AFTER_HINT_WEIGHT);
    expect(recovered.state.streak).toBe(0);

    const clean = play(s, "strike");
    const cleanDamage = 200 - clean.state.enemy.hp;
    const hintedDamage = 200 - recovered.state.enemy.hp;
    expect(hintedDamage).toBeLessThan(cleanDamage);
  });

  it("never drops hp below zero", () => {
    let s = newBattle([mob({ hp: 3 })], foe("frost"));
    s = play(s, "strike", { correct: false }).state;
    const r = resolveAnswer(s, { correct: false, msElapsed: 1000, isPassageItem: false });

    expect(active(r.state).hp).toBe(0);
    expect(r.events.some((e) => e.type === "player-defeated")).toBe(true);
    expect(r.state.outcome).toBe("lost");
  });
});

// ---- the new decision layer -----------------------------------------------------------------

describe("elements make the choice matter", () => {
  it("doubles damage against the element it beats and halves it against the one it loses to", () => {
    // isPassageItem removes the speed bonus, so the only variable left is the element
    // multiplier and the 4x relationship lands exactly instead of through rounding.
    const s = newBattle([mob()], foe("frost")); // ember beats frost
    const strong = play(s, "ember-bolt", { isPassageItem: true });

    const vsStorm = newBattle([mob()], foe("storm")); // storm beats ember
    const weak = play(vsStorm, "ember-bolt", { isPassageItem: true });

    const strongDamage = 200 - strong.state.enemy.hp;
    const weakDamage = 200 - weak.state.enemy.hp;

    expect(strongDamage).toBe(weakDamage * 4);
    expect(strong.events[0]).toMatchObject({ type: "player-hit", effectiveness: "strong" });
    expect(weak.events[0]).toMatchObject({ type: "player-hit", effectiveness: "weak" });
  });

  it("makes a correct answer with the wrong element worse than a plain strike", () => {
    // The whole point: reading well is necessary, not sufficient.
    const vsStorm = newBattle([mob()], foe("storm"));
    const badChoice = play(vsStorm, "ember-bolt");
    const plain = play(vsStorm, "strike");

    expect(200 - badChoice.state.enemy.hp).toBeLessThan(200 - plain.state.enemy.hp);
  });

  it("treats untyped strikes as neutral against every element", () => {
    const damages = (["ember", "frost", "ooze", "bone", "storm"] as Element[]).map(
      (el) => 200 - play(newBattle([mob()], foe(el)), "strike").state.enemy.hp,
    );
    expect(new Set(damages).size).toBe(1);
  });
});

describe("focus economy", () => {
  it("always leaves a legal move — Strike costs nothing", () => {
    const book = spellbookFor(["ember"]);
    const broke = { ...newBattle([mob()], foe("frost")), focus: 0 };
    const options = availableSpells(broke, book);

    expect(options.length).toBeGreaterThan(0);
    expect(options.map((s) => s.key)).toContain(STRIKE.key);
  });

  it("banks focus on a clean answer and less after a hint", () => {
    const s = newBattle([mob()], foe("frost"));
    const clean = play(s, "strike");
    expect(clean.state.focus).toBe(FOCUS_START + 2);

    const missed = play(s, "strike", { correct: false });
    const recovered = resolveAnswer(missed.state, {
      correct: true, msElapsed: 9000, isPassageItem: false,
    });
    expect(recovered.state.focus).toBe(FOCUS_START + 1);
  });

  it("banks nothing on a miss", () => {
    const s = newBattle([mob()], foe("frost"));
    const missed = play(s, "strike", { correct: false });
    const again = resolveAnswer(missed.state, {
      correct: false, msElapsed: 9000, isPassageItem: false,
    });
    expect(again.state.focus).toBe(FOCUS_START);
  });

  it("spends the cost and never goes negative", () => {
    const s = { ...newBattle([mob()], foe("frost")), focus: 5 };
    const r = play(s, "ember-surge"); // costs 5
    expect(r.state.focus).toBe(5 + 2 - 5);
    expect(r.state.focus).toBeGreaterThanOrEqual(0);
  });

  it("refuses a spell that cannot be paid for", () => {
    const s = { ...newBattle([mob()], foe("frost")), focus: 1 };
    expect(() => chooseSpell(s, "ember-surge")).toThrow(/afford/);
  });

  it("makes the expensive spell worth banking for", () => {
    const s = { ...newBattle([mob()], foe("frost")), focus: 5 };
    const surge = play(s, "ember-surge");
    const bolt = play({ ...s }, "ember-bolt");
    expect(200 - surge.state.enemy.hp).toBeGreaterThan(200 - bolt.state.enemy.hp);
  });
});

describe("guard", () => {
  it("halves the next hit, then wears off", () => {
    const s = newBattle([mob()], foe("frost", { attack: 10 }));
    const guarded = play(s, "guard");
    expect(guarded.state.guarding).toBe(true);

    // Miss twice so the enemy connects against the guard.
    const m1 = play(guarded.state, "strike", { correct: false });
    const m2 = resolveAnswer(m1.state, { correct: false, msElapsed: 1000, isPassageItem: false });

    expect(m2.events.find((e) => e.type === "enemy-hit")).toMatchObject({ damage: 5, blocked: true });
    expect(m2.state.guarding).toBe(false);
  });
});

describe("catching", () => {
  it("is unavailable until the target is weakened", () => {
    const healthy = newBattle([mob()], foe("frost", { hp: 200, maxHp: 200 }));
    expect(canSnare(healthy)).toBe(false);

    const hurt = newBattle([mob()], foe("frost", { hp: 40, maxHp: 200 }));
    expect(canSnare(hurt)).toBe(true);
    expect(40 / 200).toBeLessThanOrEqual(CATCH_HP_THRESHOLD);
  });

  it("gets likelier as the target weakens and the streak grows", () => {
    const weak = foe("frost", { hp: 10, maxHp: 200 });
    const stronger = foe("frost", { hp: 55, maxHp: 200 });
    expect(catchChance(weak, 0)).toBeGreaterThan(catchChance(stronger, 0));
    expect(catchChance(weak, 4)).toBeGreaterThan(catchChance(weak, 0));
  });

  it("is harder for rarer creatures", () => {
    const common = foe("frost", { hp: 20, maxHp: 200, rarity: 1 });
    const rare = foe("frost", { hp: 20, maxHp: 200, rarity: 3 });
    expect(catchChance(rare, 0)).toBeLessThan(catchChance(common, 0));
  });

  it("stays inside sane probability bounds for every state", () => {
    for (const rarity of [1, 2, 3] as const) {
      for (let hp = 0; hp <= 200; hp += 10) {
        for (const streak of [0, 4, 50]) {
          const c = catchChance(foe("frost", { hp, maxHp: 200, rarity }), streak);
          expect(c).toBeGreaterThan(0);
          expect(c).toBeLessThan(1);
        }
      }
    }
  });

  it("ends the battle on a successful catch", () => {
    const s = { ...newBattle([mob()], foe("frost", { hp: 20, maxHp: 200 })), focus: 3 };
    const r = play(s, "snare", { rng: () => 0 });

    expect(r.state.caught).toBe(true);
    expect(r.state.outcome).toBe("caught");
    expect(isOver(r.state)).toBe(true);
  });

  it("lets the enemy retaliate on a failed catch", () => {
    const s = { ...newBattle([mob()], foe("frost", { hp: 20, maxHp: 200 })), focus: 3 };
    const r = play(s, "snare", { rng: () => 0.999 });

    expect(r.state.caught).toBe(false);
    expect(r.events.some((e) => e.type === "enemy-hit")).toBe(true);
  });

  it("actually offers Snare through the real spellbook once the window opens", () => {
    // Regression: SNARE was missing from spellbookFor, so availableSpells never surfaced
    // it and the button never rendered. Unit tests passed anyway because they bypassed
    // the spellbook and called chooseSpell("snare") directly. Always reach for the thing
    // the UI actually reaches for.
    const book = spellbookFor(["ember"]);
    expect(book.map((s) => s.key)).toContain("snare");

    const healthy = { ...newBattle([mob()], foe("frost", { hp: 200, maxHp: 200 })), focus: 9 };
    expect(availableSpells(healthy, book).map((s) => s.key)).not.toContain("snare");

    const weakened = { ...newBattle([mob()], foe("frost", { hp: 30, maxHp: 200 })), focus: 9 };
    expect(availableSpells(weakened, book).map((s) => s.key)).toContain("snare");
  });

  it("refuses a snare on a healthy target", () => {
    const s = { ...newBattle([mob()], foe("frost")), focus: 9 };
    expect(() => chooseSpell(s, "snare")).toThrow(/weak enough/);
  });
});

describe("team", () => {
  it("swaps in the next creature when the active one faints", () => {
    const s = newBattle(
      [mob({ id: "a", hp: 4 }), mob({ id: "b", name: "Frostkit", element: "frost" })],
      foe("frost", { attack: 20 }),
    );
    const m1 = play(s, "strike", { correct: false });
    const m2 = resolveAnswer(m1.state, { correct: false, msElapsed: 1000, isPassageItem: false });

    expect(m2.events.some((e) => e.type === "creature-fainted")).toBe(true);
    expect(active(m2.state).id).toBe("b");
    expect(m2.state.outcome).toBeNull();
  });

  it("only loses when the whole team is down", () => {
    const s = newBattle([mob({ id: "a", hp: 2 }), mob({ id: "b", hp: 2 })], foe("frost", { attack: 30 }));
    let cur = s;
    for (let i = 0; i < 2; i++) {
      const m1 = play(cur, "strike", { correct: false });
      cur = resolveAnswer(m1.state, { correct: false, msElapsed: 1000, isPassageItem: false }).state;
    }
    expect(cur.outcome).toBe("lost");
  });

  it("builds a spellbook from the team's elements", () => {
    const book = spellbookFor(["ember", "storm"]);
    const keys = book.map((s) => s.key);
    expect(keys).toContain("ember-bolt");
    expect(keys).toContain("storm-surge");
    expect(keys).not.toContain("frost-bolt");
  });
});

describe("multipliers", () => {
  it("caps the streak bonus", () => {
    expect(streakMultiplier(0)).toBe(1);
    expect(streakMultiplier(1000)).toBe(STREAK_CAP_MULTIPLIER);
  });

  it("gives no speed bonus on passage items", () => {
    expect(speedMultiplier(500, true)).toBe(1);
    expect(speedMultiplier(500, false)).toBeGreaterThan(1);
  });
});
