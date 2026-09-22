import { describe, it, expect } from "vitest";
import { turnTimeline } from "../turnTimeline";
import { newBattle, type Combatant } from "../battle";
import { spellFor } from "@/content/spells";

/**
 * The player's projectile.
 *
 * Reported twice: "my creature doesn't show visible projectiles". The enemy's is emitted
 * unconditionally; the player's is emitted only when the spell carries an element, so this
 * walks the chain the projectile depends on — spell key, element, frame — rather than
 * guessing which link is broken.
 */

const you = (over: Partial<Combatant> = {}): Combatant => ({
  id: "p1", speciesKey: "cinderpup", name: "Cinderpup", element: "ember",
  spriteKey: "cinderpup1", level: 5, hp: 40, maxHp: 40, attack: 12, ...over,
});

const foe = (over: Partial<Combatant> = {}): Combatant => ({
  id: "e1", speciesKey: "raptor", name: "Raptor", element: "frost", spriteKey: "raptor",
  level: 5, hp: 60, maxHp: 60, attack: 5, rarity: 1, ...over,
});

describe("the spell a projectile is drawn from", () => {
  it("gives an elemental bolt an element", () => {
    const bolt = spellFor("ember-bolt");
    expect(bolt).toBeTruthy();
    expect(bolt.element, "no element means no projectile is ever emitted").toBe("ember");
  });

  it("leaves the non-elemental moves without one", () => {
    expect(spellFor("strike").element).toBeNull();
    expect(spellFor("guard").element).toBeNull();
  });
});

describe("the player's projectile frame", () => {
  const state = newBattle([you()], [foe()]);

  function framesFor(spellKey: string) {
    const after = {
      ...state,
      enemies: [{ ...state.enemies[0], hp: 45 }],
    };
    return turnTimeline(
      state,
      after,
      [{ type: "player-hit", targetId: "e1", damage: 15, effectiveness: "neutral" }] as never,
      spellFor(spellKey),
    );
  }

  it("is emitted for an elemental spell", () => {
    const shots = framesFor("ember-bolt").filter((f) => f.projectile);
    expect(shots, "the player casts nothing visible").toHaveLength(1);
  });

  it("flies from the player to the enemy, not the other way", () => {
    const shot = framesFor("ember-bolt").find((f) => f.projectile)!.projectile!;
    expect(shot.fromId).toBe("p1");
    expect(shot.toId).toBe("e1");
    expect(shot.element).toBe("ember");
  });

  it("has two different endpoints", () => {
    // A projectile whose start and end are the same id travels zero distance and is
    // invisible however correctly it is drawn.
    const shot = framesFor("ember-bolt").find((f) => f.projectile)!.projectile!;
    expect(shot.fromId).not.toBe(shot.toId);
  });

  it("is skipped for a move that throws nothing", () => {
    expect(framesFor("strike").filter((f) => f.projectile)).toHaveLength(0);
  });
});
