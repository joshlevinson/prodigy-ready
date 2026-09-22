import { describe, it, expect } from "vitest";
import {
  newBattle, chooseSpell, resolveAnswer, availableSpells, streakMultiplier, speedMultiplier,
  catchChance, canSnare, isOver, active, requireTarget, setTarget, livingEnemies, rollPackSize,
  packWeightsFor, CATCH_HP_THRESHOLD, STREAK_CAP_MULTIPLIER, AFTER_HINT_WEIGHT,
  type Combatant, type BattleState,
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
    const cleanDamage = 200 - requireTarget(clean.state).hp;
    const hintedDamage = 200 - requireTarget(recovered.state).hp;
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

    const strongDamage = 200 - requireTarget(strong.state).hp;
    const weakDamage = 200 - requireTarget(weak.state).hp;

    expect(strongDamage).toBe(weakDamage * 4);
    expect(strong.events[0]).toMatchObject({ type: "player-hit", effectiveness: "strong" });
    expect(weak.events[0]).toMatchObject({ type: "player-hit", effectiveness: "weak" });
  });

  it("makes a correct answer with the wrong element worse than a plain strike", () => {
    // The whole point: reading well is necessary, not sufficient.
    const vsStorm = newBattle([mob()], foe("storm"));
    const badChoice = play(vsStorm, "ember-bolt");
    const plain = play(vsStorm, "strike");

    expect(200 - requireTarget(badChoice.state).hp).toBeLessThan(200 - requireTarget(plain.state).hp);
  });

  it("treats untyped strikes as neutral against every element", () => {
    const damages = (["ember", "frost", "ooze", "bone", "storm"] as Element[]).map(
      (el) => 200 - play(newBattle([mob()], foe(el)), "strike").state.enemies[0].hp,
    );
    expect(new Set(damages).size).toBe(1);
  });
});

describe("focus economy", () => {
  it("always leaves a legal move — Strike costs nothing", () => {
    const book = spellbookFor({ element: "ember", level: 20 });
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
    expect(200 - requireTarget(surge.state).hp).toBeGreaterThan(200 - requireTarget(bolt.state).hp);
  });
});

describe("brace", () => {
  it("halves the damage taken on the turn it is cast", () => {
    // The pack attacks after every action, so the hit Brace blunts is this turn's.
    const s = newBattle([mob()], foe("frost", { attack: 10 }));
    const braced = play(s, "guard");

    expect(braced.events.find((e) => e.type === "enemy-hit")).toMatchObject({
      damage: 5, blocked: true,
    });
    expect(braced.state.guarding, "brace should not carry into the next turn").toBe(false);
  });

  it("halves only one attack, so it cannot blunt a whole pack", () => {
    const pack = [foe("frost", { attack: 10 }), foe("frost", { attack: 10, id: "e2" })];
    const braced = play(newBattle([mob()], pack), "guard");
    const hits = braced.events.filter((e) => e.type === "enemy-hit");

    expect(hits).toHaveLength(2);
    expect(hits[0]).toMatchObject({ blocked: true, damage: 5 });
    expect(hits[1]).toMatchObject({ blocked: false, damage: 10 });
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

    expect(r.state.caughtSpeciesKeys.length).toBe(1);
    expect(r.state.outcome).toBe("caught");
    expect(isOver(r.state)).toBe(true);
  });

  it("lets the enemy retaliate on a failed catch", () => {
    const s = { ...newBattle([mob()], foe("frost", { hp: 20, maxHp: 200 })), focus: 3 };
    const r = play(s, "snare", { rng: () => 0.999 });

    expect(r.state.caughtSpeciesKeys.length).toBe(0);
    expect(r.events.some((e) => e.type === "enemy-hit")).toBe(true);
  });

  it("actually offers Snare through the real spellbook once the window opens", () => {
    // Regression: SNARE was missing from spellbookFor, so availableSpells never surfaced
    // it and the button never rendered. Unit tests passed anyway because they bypassed
    // the spellbook and called chooseSpell("snare") directly. Always reach for the thing
    // the UI actually reaches for.
    const book = spellbookFor({ element: "ember", level: 20 });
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

  it("builds a spellbook from the acting creature alone", () => {
    // Was "from the team's elements", which let an ember creature cast Ooze Bolt because
    // something on the BENCH was ooze. That made the elemental matchup unloseable.
    const keys = spellbookFor({ element: "ember", level: 20 }).map((s) => s.key);
    expect(keys).toContain("ember-bolt");
    expect(keys).toContain("ember-surge");
    expect(keys).not.toContain("frost-bolt");
    expect(keys).not.toContain("storm-surge");
  });

  it("hands out moves as a creature grows", () => {
    const at = (level: number) =>
      spellbookFor({ element: "ember", level }).map((s) => s.key);

    // Three things to do in a first fight; the rest arrive as fights get long enough
    // to need them.
    expect(at(1)).toEqual(["strike", "ember-bolt", "guard", "snare"]);
    expect(at(1), "the heavy hit is the thing worth growing into").not.toContain("ember-surge");
    expect(at(8)).toContain("ember-surge");
  });

  it("never gates catching behind a level", () => {
    // The collection loop is the whole game; a level-1 creature must be able to try.
    expect(spellbookFor({ element: "ooze", level: 1 }).map((s) => s.key)).toContain("snare");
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
