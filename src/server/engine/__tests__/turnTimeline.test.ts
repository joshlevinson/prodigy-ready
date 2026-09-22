import { describe, it, expect } from "vitest";
import { turnTimeline, timelineDuration, type TurnFrame } from "../turnTimeline";
import {
  newBattle, chooseSpell, resolveAnswer, target, type Combatant, type BattleState,
} from "../battle";
import { spellFor, spellbookFor } from "@/content/spells";
import type { Element } from "@/content/elements";

/**
 * Every assertion in this file corresponds to a bug that actually shipped and was found
 * by hand in a browser, at roughly fifteen round trips apiece. They now run in under a
 * millisecond with no clock and no DOM.
 */

const mob = (over: Partial<Combatant> = {}): Combatant => ({
  id: "p1", speciesKey: "cinderpup", name: "Cinderpup", element: "ember",
  spriteKey: "cinderpup1", level: 5, hp: 40, maxHp: 40, attack: 10, ...over,
});

const foe = (element: Element, over: Partial<Combatant> = {}): Combatant => ({
  id: "e1", speciesKey: "raptor", name: "Raptor", element, spriteKey: "raptor",
  level: 5, hp: 200, maxHp: 200, attack: 8, rarity: 1, ...over,
});

/** Resolve a real turn through the engine, then expand it into frames. */
function playTurn(
  state: BattleState,
  spellKey: string,
  opts: { correct?: boolean; rng?: () => number } = {},
) {
  const chosen = chooseSpell(state, spellKey);
  const turn = resolveAnswer(chosen, {
    correct: opts.correct ?? true,
    msElapsed: 9000,
    isPassageItem: true, // removes the speed bonus so damage is deterministic
    rng: opts.rng,
  });
  return {
    turn,
    frames: turnTimeline(chosen, turn.state, turn.events, spellFor(spellKey)),
  };
}

const enemyHp = (f: TurnFrame) => f.state.enemies[0]?.hp ?? 0;
const playerHp = (f: TurnFrame) => f.state.team[f.state.activeIndex].hp;

describe("a turn is legible", () => {
  it("never moves both health bars in the same frame", () => {
    // THE BUG: the fully-resolved state was applied at the first impact, so the player's
    // health dropped from the enemy's counterattack before the enemy had visibly acted.
    const { frames } = playTurn(newBattle([mob()], foe("frost")), "ember-bolt");

    for (let i = 1; i < frames.length; i++) {
      const enemyMoved = enemyHp(frames[i]) !== enemyHp(frames[i - 1]);
      const playerMoved = playerHp(frames[i]) !== playerHp(frames[i - 1]);
      expect(
        enemyMoved && playerMoved,
        `frame "${frames[i].label}" moved both health bars at once`,
      ).toBe(false);
    }
  });

  it("damages the enemy strictly before the player is hit back", () => {
    const { frames } = playTurn(newBattle([mob()], foe("frost")), "ember-bolt");
    const hitEnemy = frames.findIndex((f) => f.spawns.some((s) => s.side === "enemy"));
    const hitPlayer = frames.findIndex((f) => f.spawns.some((s) => s.side === "player"));

    expect(hitEnemy).toBeGreaterThanOrEqual(0);
    expect(hitPlayer).toBeGreaterThan(hitEnemy);
  });

  it("gives each damage number its own frame, so none is overwritten", () => {
    // THE BUG: one `damage` state slot, written twice per turn. The player's number was
    // destroyed ~200ms in and never finished its float.
    const { frames } = playTurn(newBattle([mob()], foe("frost")), "ember-bolt");
    const spawnFrames = frames.filter((f) => f.spawns.length > 0);

    expect(spawnFrames.length).toBeGreaterThanOrEqual(2);
    for (const f of spawnFrames) {
      expect(f.spawns.length, `frame "${f.label}" spawns several numbers at once`).toBe(1);
    }
  });

  it("announces every hit before it happens", () => {
    const { frames } = playTurn(newBattle([mob()], foe("frost")), "ember-bolt");

    for (const side of ["enemy", "player"] as const) {
      const hit = frames.findIndex((f) => f.spawns.some((s) => s.side === side));
      const announced = frames
        .slice(0, hit)
        .some((f) => f.banner?.tone === (side === "enemy" ? "player" : "enemy"));
      expect(announced, `the hit on ${side} was never announced`).toBe(true);
    }
  });

  it("names the actual spell in the banner", () => {
    const rich = { ...newBattle([mob()], foe("frost")), focus: 6 };
    const { frames } = playTurn(rich, "ember-surge");
    const banner = frames.find((f) => f.banner?.tone === "player")?.banner;
    expect(banner?.text).toContain(spellFor("ember-surge").name);
    expect(banner?.text).toContain("Cinderpup");
  });

  it("calls out effectiveness only when it mattered", () => {
    const strong = playTurn(newBattle([mob()], foe("frost")), "ember-bolt").frames;
    const neutral = playTurn(newBattle([mob()], foe("bone")), "ember-bolt").frames;

    expect(strong.some((f) => f.banner?.text === "Super effective!")).toBe(true);
    expect(neutral.some((f) => f.banner?.tone === "callout")).toBe(false);
  });

  it("leaves silence after a hit rather than running events together", () => {
    const { frames } = playTurn(newBattle([mob()], foe("frost")), "ember-bolt");
    const strike = frames.findIndex((f) => f.label === "player-strike");
    const after = frames[strike + 1];

    expect(after.label).toBe("hold");
    expect(after.banner).toBeNull();
    expect(after.spawns).toEqual([]);
    expect(after.holdMs).toBeGreaterThan(250);
  });

  it("runs an exchange long enough to follow but short enough to repeat", () => {
    const { frames } = playTurn(newBattle([mob()], foe("frost")), "ember-bolt");
    const total = timelineDuration(frames);
    // The old build ran a whole exchange in 1360ms, which was unreadable.
    expect(total).toBeGreaterThan(2500);
    expect(total).toBeLessThan(6000);
  });
});

describe("an enemy attack is animated, not just a wiggle", () => {
  /**
   * The complaint that prompted this: "there's no animated attack when an enemy attacks
   * my creature, only my creature shakes a little bit." An enemy hit used to emit one
   * frame — a small shake on the defender — so you could see that something happened but
   * not that anything had attacked you. It now uses the same beats as a player attack.
   */
  function enemyTurn() {
    // Miss twice so the spell fizzles and the pack gets a clean swing at us.
    const start = newBattle([mob()], foe("frost", { attack: 12 }));
    const missed = playTurn(start, "strike", { correct: false });
    const turn = resolveAnswer(missed.turn.state, {
      correct: false, msElapsed: 5000, isPassageItem: true,
    });
    return turnTimeline(missed.turn.state, turn.state, turn.events, spellFor("strike"));
  }

  it("telegraphs before it commits", () => {
    const frames = enemyTurn();
    const windup = frames.find((f) => f.lunge?.phase === "windup");
    const strike = frames.findIndex((f) => f.lunge?.phase === "strike");

    expect(windup, "no wind-up: the hit arrives with no warning").toBeDefined();
    expect(frames.indexOf(windup!)).toBeLessThan(strike);
    expect(windup!.holdMs).toBeGreaterThan(150);
  });

  it("makes the ATTACKER move, not only the defender", () => {
    // The whole complaint: only the victim animated.
    const frames = enemyTurn();
    const lunging = frames.filter((f) => f.lunge !== null).map((f) => f.lunge!.combatantId);
    expect(new Set(lunging)).toEqual(new Set(["e1"]));
  });

  it("sends a projectile from the attacker to the defender", () => {
    const frames = enemyTurn();
    const shot = frames.find((f) => f.projectile !== null)?.projectile;

    expect(shot, "no projectile on an enemy attack").toBeDefined();
    expect(shot!.fromId).toBe("e1");
    expect(shot!.toId).toBe("p1");
    expect(shot!.element).toBe("frost"); // the attacker's element, not ours
  });

  it("lands an impact burst on the defender", () => {
    const frames = enemyTurn();
    const impact = frames.find((f) => f.impact?.side === "player")?.impact;
    expect(impact, "the hit never visibly lands").toBeDefined();
    expect(impact!.combatantId).toBe("p1");
    expect(impact!.element).toBe("frost");
  });

  it("shakes harder for a bigger bite", () => {
    const light = newBattle([mob({ maxHp: 400, hp: 400 })], foe("frost", { attack: 6 }));
    const heavy = newBattle([mob({ maxHp: 40, hp: 40 })], foe("frost", { attack: 30 }));

    const shakeFor = (start: BattleState) => {
      const missed = playTurn(start, "strike", { correct: false });
      const turn = resolveAnswer(missed.turn.state, {
        correct: false, msElapsed: 5000, isPassageItem: true,
      });
      const frames = turnTimeline(missed.turn.state, turn.state, turn.events, spellFor("strike"));
      return frames.find((f) => f.label === "enemy-strike")?.shake;
    };

    expect(shakeFor(light)).toBe("shake-sm");
    expect(shakeFor(heavy)).toBe("shake-lg");
  });

  it("gives an enemy attack about as many beats as one of ours", () => {
    // Symmetry is the point — if their turn is half the length it reads as an afterthought.
    const enemy = enemyTurn().filter((f) => f.label.startsWith("enemy-"));
    const ours = playTurn(newBattle([mob()], foe("frost")), "ember-bolt").frames
      .filter((f) => f.label.includes("player") || f.label === "projectile");

    expect(enemy.length).toBeGreaterThanOrEqual(ours.length - 1);
  });
});

describe("the catch sequence", () => {
  const weakened = () => ({
    ...newBattle([mob()], foe("frost", { hp: 20, maxHp: 200 })),
    focus: 6,
  });

  it("always terminates", () => {
    // THE BUG: the catch ran on its own component timers and could fail to report
    // completion, soft-locking the battle with the creature invisible. As frames, a
    // timeline that does not end is not representable.
    for (const success of [true, false]) {
      const { frames } = playTurn(weakened(), "snare", { rng: () => (success ? 0 : 0.999) });
      const last = frames.filter((f) => f.catchStage !== null).at(-1);
      expect(last?.catchStage, `success=${success}`).toBe(success ? "caught" : "escaped");
    }
  });

  it("shakes three times, with a rest between each", () => {
    const { frames } = playTurn(weakened(), "snare", { rng: () => 0 });
    const stages = frames.filter((f) => f.catchStage).map((f) => f.catchStage);

    expect(stages).toEqual([
      "drawing", "shake1", "held", "shake2", "held", "shake3", "held", "caught",
    ]);
  });

  it("keeps real silence between the shakes", () => {
    // Without the gaps it reads as a single wobble and the suspense evaporates.
    const { frames } = playTurn(weakened(), "snare", { rng: () => 0 });
    const rests = frames.filter((f) => f.label.startsWith("catch-rest-"));
    expect(rests.length).toBe(3);
    for (const r of rests) expect(r.holdMs).toBeGreaterThan(300);
  });

  it("puts the creature back, then lets the enemy retaliate", () => {
    const { frames } = playTurn(weakened(), "snare", { rng: () => 0.999 });

    const lastCatch = frames.findIndex((f) => f.catchStage === "escaped");
    expect(lastCatch).toBeGreaterThanOrEqual(0);

    // A failed catch costs you the turn — the counterattack comes after the creature is
    // back on screen, not while it is still inside the seal.
    const retaliation = frames.findIndex((f) => f.spawns.some((sp) => sp.side === "player"));
    expect(retaliation).toBeGreaterThan(lastCatch);
  });
});

describe("timeline integrity", () => {
  it("ends on the health the engine actually produced", () => {
    const { turn, frames } = playTurn(newBattle([mob()], foe("frost")), "ember-bolt");
    const last = frames.at(-1)!;
    expect(last.state.enemies[0].hp).toBe(turn.state.enemies[0].hp);
    expect(playerHp(last)).toBe(turn.state.team[turn.state.activeIndex].hp);
  });

  it("never shows negative health", () => {
    const { frames } = playTurn(
      { ...newBattle([mob({ hp: 2 })], foe("frost", { hp: 3, maxHp: 200, attack: 99 })), focus: 5 },
      "ember-surge",
    );
    for (const f of frames) {
      expect(enemyHp(f)).toBeGreaterThanOrEqual(0);
      expect(playerHp(f)).toBeGreaterThanOrEqual(0);
    }
  });

  it("produces frames for every spell in a real spellbook", () => {
    // Cheap guard against a new spell kind falling through the switch unpresented.
    for (const spell of spellbookFor({ element: "ember", level: 20 })) {
      if (spell.kind === "snare") continue;
      const { frames } = playTurn({ ...newBattle([mob()], foe("frost")), focus: 9 }, spell.key);
      expect(frames.length, `${spell.key} produced no frames`).toBeGreaterThan(1);
      expect(timelineDuration(frames)).toBeGreaterThan(0);
    }
  });

  it("is deterministic", () => {
    const a = playTurn(newBattle([mob()], foe("frost")), "ember-bolt").frames;
    const b = playTurn(newBattle([mob()], foe("frost")), "ember-bolt").frames;
    expect(a.map((f) => f.label)).toEqual(b.map((f) => f.label));
  });
});
