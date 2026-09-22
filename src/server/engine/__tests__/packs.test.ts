import { describe, it, expect } from "vitest";
import {
  newBattle, chooseSpell, resolveAnswer, setTarget, target, requireTarget, livingEnemies,
  rollPackSize, packWeightsFor, PACK_HP_SCALE, PACK_ATTACK_SCALE,
  type Combatant, type BattleState,
} from "../battle";
import { makeRng } from "../../../../scripts/simulate";

const mob = (over: Partial<Combatant> = {}): Combatant => ({
  id: "p1", speciesKey: "cinderpup", name: "Cinderpup", element: "ember",
  spriteKey: "cinderpup1", level: 10, hp: 60, maxHp: 60, attack: 14, ...over,
});

const foe = (id: string, over: Partial<Combatant> = {}): Combatant => ({
  id, speciesKey: "raptor", name: `Raptor ${id}`, element: "frost", spriteKey: "raptor",
  level: 10, hp: 60, maxHp: 60, attack: 4, rarity: 1, ...over,
});

const play = (s: BattleState, key: string, over: Partial<Parameters<typeof resolveAnswer>[1]> = {}) =>
  resolveAnswer(chooseSpell(s, key), {
    correct: true, msElapsed: 9000, isPassageItem: true, ...over,
  });

describe("pack composition", () => {
  it("never puts a pack in front of a low-level player", () => {
    // Two reasons, both load-bearing: target selection on top of element choice is too
    // much at once, and damage floors at 1 per attacker so low-level pack maths is
    // untunable. See the PACK_TABLE comment.
    const rng = makeRng(1);
    for (let i = 0; i < 200; i++) expect(rollPackSize(1, rng)).toBe(1);
    for (let i = 0; i < 200; i++) expect(rollPackSize(4, rng)).toBe(1);
  });

  it("introduces pairs, then trios, as the player levels", () => {
    const sizes = (level: number) => packWeightsFor(level).map((w) => w.size);
    expect(sizes(1)).toEqual([1]);
    expect(sizes(5)).toEqual([1, 2]);
    expect(sizes(10)).toEqual([1, 2, 3]);
  });

  it("keeps solo encounters the common case even at high level", () => {
    const rng = makeRng(9);
    const counts = { 1: 0, 2: 0, 3: 0 };
    for (let i = 0; i < 3000; i++) counts[rollPackSize(20, rng)]++;
    expect(counts[1]).toBeGreaterThan(counts[2]);
    expect(counts[2]).toBeGreaterThan(counts[3]);
  });

  it("weakens pack members so a trio is not simply three enemies", () => {
    expect(PACK_HP_SCALE[3]).toBeLessThan(PACK_HP_SCALE[2]);
    expect(PACK_ATTACK_SCALE[3]).toBeLessThan(PACK_ATTACK_SCALE[2]);
  });

  it("makes bigger packs longer rather than spikier", () => {
    // The design that measured well: total damage per turn rises only gently, so a pack
    // never bursts you down — but total health rises, so the fight lasts and there is more
    // to decide. Scaling damage up with size instead produced a trio that killed a
    // struggling reader more than half the time.
    //
    // The bound on total damage USED to be 1.5x a lone enemy, because a pack's whole output
    // landed on the single creature you had out. The field is matched now, so what a
    // creature actually absorbs is the per-defender figure below, and the total is allowed
    // to climb past that old ceiling.
    const dmg = (n: 1 | 2 | 3) => n * PACK_ATTACK_SCALE[n];
    const perDefender = (n: 1 | 2 | 3) => PACK_ATTACK_SCALE[n];
    const hp = (n: 1 | 2 | 3) => n * PACK_HP_SCALE[n];

    expect(dmg(2)).toBeGreaterThanOrEqual(dmg(1));
    expect(dmg(3)).toBeGreaterThanOrEqual(dmg(2));
    expect(dmg(3)).toBeLessThan(2); // still nowhere near three times a lone enemy

    // What any one of your creatures has to survive never goes UP with the pack size —
    // this is the property that makes being outnumbered fair rather than merely survivable.
    expect(perDefender(2)).toBeLessThanOrEqual(perDefender(1));
    expect(perDefender(3)).toBeLessThanOrEqual(perDefender(2));

    expect(hp(2)).toBeGreaterThan(hp(1));
    expect(hp(3)).toBeGreaterThan(hp(2));
  });
});

describe("a battle cannot be built in an unrenderable state", () => {
  it("refuses an empty team", () => {
    expect(() => newBattle([], [foe("a")])).toThrow(/at least one creature/);
  });

  it("refuses an empty pack", () => {
    expect(() => newBattle([mob()], [])).toThrow(/at least one enemy/);
  });
});

describe("targeting", () => {
  const pack = () => newBattle([mob()], [foe("a"), foe("b"), foe("c")]);

  it("aims at the first member by default", () => {
    expect(requireTarget(pack()).id).toBe("a");
  });

  it("can be pointed at another member", () => {
    expect(requireTarget(setTarget(pack(), 2)).id).toBe("c");
  });

  it("refuses to aim at something already down", () => {
    const s = { ...pack() };
    s.enemies = s.enemies.map((e, i) => (i === 1 ? { ...e, hp: 0 } : e));
    expect(requireTarget(setTarget(s, 1)).id).toBe("a");
  });

  it("only damages the member being aimed at", () => {
    const r = play(setTarget(pack(), 1), "ember-bolt");
    expect(r.state.enemies[0].hp).toBe(60);
    expect(r.state.enemies[1].hp).toBeLessThan(60);
    expect(r.state.enemies[2].hp).toBe(60);
  });

  it("re-aims automatically when the target falls", () => {
    const s = pack();
    s.enemies[0].hp = 1;
    const r = play(s, "ember-bolt");

    expect(r.state.enemies[0].hp).toBe(0);
    expect(r.events.some((e) => e.type === "enemy-down")).toBe(true);
    expect(requireTarget(r.state).hp).toBeGreaterThan(0);
  });
});

describe("a pack acts as a group", () => {
  it("lets every living member attack each turn", () => {
    const r = play(newBattle([mob()], [foe("a"), foe("b"), foe("c")]), "strike");
    expect(r.events.filter((e) => e.type === "enemy-hit")).toHaveLength(3);
  });

  it("stops attacking once a member is down", () => {
    const s = newBattle([mob()], [foe("a", { hp: 1 }), foe("b")]);
    const r = play(s, "ember-bolt"); // kills a
    expect(r.events.filter((e) => e.type === "enemy-hit")).toHaveLength(1);
  });

  it("only wins when the whole pack is down", () => {
    const s = newBattle([mob()], [foe("a", { hp: 1 }), foe("b")]);
    const r = play(s, "ember-bolt");
    expect(r.state.outcome).toBeNull();
    expect(livingEnemies(r.state)).toHaveLength(1);
  });

  it("mixes elements, so one move cannot be right for everything", () => {
    const mixed = newBattle([mob()], [foe("a", { element: "frost" }), foe("b", { element: "storm" })]);
    const vsFrost = play(mixed, "ember-bolt"); // ember beats frost
    const vsStorm = play(setTarget(mixed, 1), "ember-bolt"); // storm beats ember

    expect(60 - vsFrost.state.enemies[0].hp).toBeGreaterThan(60 - vsStorm.state.enemies[1].hp);
  });
});

describe("catching from a pack", () => {
  const weakened = () => {
    const s = newBattle([mob()], [foe("a", { hp: 10 }), foe("b")]);
    return { ...s, focus: 6 };
  };

  it("removes the caught creature and lets the fight continue", () => {
    // Ending the battle on a catch would mean catching costs you the rest of the pack.
    const r = play(weakened(), "snare", { rng: () => 0 });

    expect(r.state.caughtSpeciesKeys).toHaveLength(1);
    expect(r.state.enemies.map((e) => e.id)).toEqual(["b"]);
    expect(r.state.outcome).toBeNull();
  });

  it("ends the battle only when the last one is caught", () => {
    const solo = { ...newBattle([mob()], [foe("a", { hp: 10 })]), focus: 6 };
    const r = play(solo, "snare", { rng: () => 0 });
    expect(r.state.outcome).toBe("caught");
  });

  it("can catch more than one from the same pack", () => {
    let s: BattleState = { ...newBattle([mob()], [foe("a", { hp: 5 }), foe("b", { hp: 5 })]), focus: 9 };
    s = play(s, "snare", { rng: () => 0 }).state;
    s = play({ ...s, focus: 9 }, "snare", { rng: () => 0 }).state;

    expect(s.caughtSpeciesKeys).toHaveLength(2);
    expect(s.outcome).toBe("caught");
  });

  it("leaves nothing to aim at once the last one is caught", () => {
    // THE CRASH: catching the last creature empties the pack, and `target` was declared
    // as returning Combatant while actually returning undefined. `target(battle).element`
    // compiled fine and took down the battle screen on every successful solo catch.
    const solo = { ...newBattle([mob()], [foe("a", { hp: 5 })]), focus: 6 };
    const r = play(solo, "snare", { rng: () => 0 });

    expect(r.state.enemies).toHaveLength(0);
    expect(target(r.state)).toBeUndefined();
    expect(() => requireTarget(r.state)).toThrow(/empty/);

    // The battle is over, so the screen renders the outcome — but it renders over a
    // field with nothing on it, and must survive that.
    expect(r.state.outcome).toBe("caught");
  });

  it("still knows what was caught after the pack is emptied", () => {
    // The outcome screen needs a name, and it cannot read it off `enemies` any more.
    const solo = { ...newBattle([mob()], [foe("a", { hp: 5 })]), focus: 6 };
    const r = play(solo, "snare", { rng: () => 0 });
    expect(r.state.caughtSpeciesKeys).toEqual(["raptor"]);
  });

  it("keeps a valid aim while any of the pack is still standing", () => {
    const s = { ...newBattle([mob()], [foe("a", { hp: 5 }), foe("b")]), focus: 6 };
    const r = play(s, "snare", { rng: () => 0 });

    expect(r.state.enemies).toHaveLength(1);
    expect(target(r.state)?.id).toBe("b");
    expect(() => requireTarget(r.state)).not.toThrow();
  });

  it("leaves the survivors free to retaliate on a failed catch", () => {
    const r = play(weakened(), "snare", { rng: () => 0.999 });
    expect(r.state.caughtSpeciesKeys).toHaveLength(0);
    expect(r.events.filter((e) => e.type === "enemy-hit")).toHaveLength(2);
  });
});
