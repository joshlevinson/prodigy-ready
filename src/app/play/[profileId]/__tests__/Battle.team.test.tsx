// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { Battle } from "../Battle";
import type { Combatant } from "@/server/engine/battle";

/**
 * Using the team, and picking what to hit.
 *
 * Reported: "a team shown on the route screen but only one creature deployed in the
 * battle... need to be able to choose my attacking creature, and choose which enemy to
 * attack per turn."
 */

vi.mock("next/image", () => ({
  default: ({ alt = "" }: { alt?: string }) => <img alt={alt} />,
}));

const mob = (id: string, over: Partial<Combatant> = {}): Combatant => ({
  id, speciesKey: "cinderpup", name: id, element: "ember", spriteKey: "cinderpup1",
  level: 5, hp: 40, maxHp: 40, attack: 10, ...over,
});

const foe = (id: string, over: Partial<Combatant> = {}): Combatant => ({
  id, speciesKey: "raptor", name: id, element: "frost", spriteKey: "raptor",
  level: 5, hp: 60, maxHp: 60, attack: 5, rarity: 1, ...over,
});

const zone = {
  key: "vocabulary" as const, name: "Thornwood", domain: "vocab",
  backdrop: { blurPx: 3, brightness: 0.55, saturate: 0.8 },
};

function show(team: Combatant[], enemies: Combatant[]) {
  return render(<Battle profileId="p" zone={zone} team={team} enemies={enemies} />);
}

beforeEach(() => {
  // Hold the question pending so the screen stays in `choosing`, where both decisions live.
  vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
});

const switcher = (name: string) => screen.getByRole("button", { name: new RegExp(`^${name},`) });

describe("choosing who fights", () => {
  const team = () => [mob("Ash"), mob("Bram"), mob("Cinder")];

  // Against one enemy only one creature is fielded, so the other two are on the bench and
  // the team bar is how they come on. See Battle.field.test.tsx for the matched field.

  it("shows the whole team, not just the one deployed", () => {
    show(team(), [foe("e1")]);
    for (const name of ["Ash", "Bram", "Cinder"]) {
      expect(switcher(name), `${name} is missing from the battle screen`).toBeDefined();
    }
  });

  it("marks who is out", () => {
    show(team(), [foe("e1")]);
    expect(switcher("Ash").getAttribute("aria-pressed")).toBe("true");
    expect(switcher("Bram").getAttribute("aria-pressed")).toBe("false");
  });

  it("sends out a different creature when picked", () => {
    show(team(), [foe("e1")]);
    fireEvent.click(switcher("Bram"));

    expect(switcher("Bram").getAttribute("aria-pressed")).toBe("true");
    expect(switcher("Ash").getAttribute("aria-pressed")).toBe("false");
  });

  it("puts the newly sent creature in the arena", () => {
    show(team(), [foe("e1")]);
    fireEvent.click(switcher("Bram"));
    expect(screen.getByLabelText("Bram is acting"), "Bram never took the field").toBeDefined();
  });

  it("will not send out a creature that has fainted", () => {
    show([mob("Ash"), mob("Bram", { hp: 0 })], [foe("e1")]);
    const bram = switcher("Bram");
    expect((bram as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(bram);
    expect(switcher("Ash").getAttribute("aria-pressed")).toBe("true");
  });

  it("does not offer a switcher for a team of one", () => {
    show([mob("Ash")], [foe("e1")]);
    expect(screen.queryByRole("button", { name: /^Ash,/ })).toBeNull();
  });
});

describe("choosing what to hit", () => {
  it("lets a pack member be picked as the target", () => {
    show([mob("Ash")], [foe("Alpha"), foe("Beta"), foe("Gamma")]);

    const enemies = screen.getAllByRole("button", { name: /Alpha|Beta|Gamma/ });
    expect(enemies.length, "the pack is not selectable").toBeGreaterThanOrEqual(3);

    // Aiming at the third and then the second must both take effect — it is reversible.
    fireEvent.click(enemies[2]);
    expect(enemies[2].getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(enemies[1]);
    expect(enemies[1].getAttribute("aria-pressed")).toBe("true");
    expect(enemies[2].getAttribute("aria-pressed")).toBe("false");
  });
});
