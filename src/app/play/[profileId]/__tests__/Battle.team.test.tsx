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

describe("the bench", () => {
  const team = () => [mob("Ash"), mob("Bram"), mob("Cinder")];

  // Against one enemy only one creature is fielded; the other two wait on the bench.
  // The field shows who is fighting, the bench shows who is waiting, and nobody appears
  // in both — which is what stopped a swapped-out creature from being swapped back in.
  const benched = (name: string) =>
    screen.getByRole("button", { name: new RegExp(`^${name},`) });

  it("lists the creatures that are not out", () => {
    show(team(), [foe("e1")]);
    expect(benched("Bram")).toBeDefined();
    expect(benched("Cinder")).toBeDefined();
  });

  it("does not also list the creature that is fighting", () => {
    show(team(), [foe("e1")]);
    expect(screen.queryByRole("button", { name: /^Ash,/ })).toBeNull();
    expect(screen.getByLabelText("Ash is acting")).toBeDefined();
  });

  it("brings a benched creature on when picked", () => {
    show(team(), [foe("e1")]);
    fireEvent.click(benched("Cinder"));

    expect(screen.getByLabelText("Cinder is acting"), "Cinder never took the field").toBeDefined();
  });

  it("puts the creature that came off onto the bench", () => {
    // The reported bug: after swapping, the one that left could not be recalled.
    show(team(), [foe("e1")]);
    fireEvent.click(benched("Cinder"));

    expect(benched("Ash"), "Ash could not be recalled").toBeDefined();
    fireEvent.click(benched("Ash"));
    expect(screen.getByLabelText("Ash is acting")).toBeDefined();
  });

  it("will not send out a creature that has fainted", () => {
    show([mob("Ash"), mob("Bram", { hp: 0 })], [foe("e1")]);
    const bram = benched("Bram");
    expect((bram as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(bram);
    expect(screen.getByLabelText("Ash is acting")).toBeDefined();
  });

  it("disappears when the whole team is on the field", () => {
    show(team(), [foe("e1"), foe("e2"), foe("e3")]);
    expect(screen.queryByText("Bench"), "a full field has no bench").toBeNull();
  });

  it("disappears for a team of one", () => {
    show([mob("Ash")], [foe("e1")]);
    expect(screen.queryByText("Bench")).toBeNull();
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
