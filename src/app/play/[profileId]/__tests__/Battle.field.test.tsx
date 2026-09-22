// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { Battle } from "../Battle";
import type { Combatant } from "@/server/engine/battle";

/**
 * The matched field, on screen.
 *
 * "I didn't mean only sending one creature out at a time... maybe we should match? e.g. if
 * two enemies, two creatures? for bosses, allow all three creatures?"
 */

vi.mock("next/image", () => ({
  default: ({ alt = "" }: { alt?: string }) => <img alt={alt} />,
}));

const mob = (id: string, over: Partial<Combatant> = {}): Combatant => ({
  id, speciesKey: "cinderpup", name: id, element: "ember", spriteKey: "cinderpup1",
  level: 5, hp: 40, maxHp: 40, attack: 10, ...over,
});

const foe = (id: string): Combatant => ({
  id, speciesKey: "raptor", name: id, element: "frost", spriteKey: "raptor",
  level: 5, hp: 60, maxHp: 60, attack: 5, rarity: 1,
});

const zone = {
  key: "vocabulary" as const, name: "Thornwood", domain: "vocab",
  backdrop: { blurPx: 3, brightness: 0.55, saturate: 0.8 },
};

const team = () => [mob("Ash"), mob("Bram"), mob("Cinder")];

function show(enemies: Combatant[], boss = false) {
  return render(
    <Battle profileId="p" zone={zone} team={team()} enemies={enemies} boss={boss} />,
  );
}

/** Creatures standing on the field, whatever they are doing. */
const onField = () =>
  screen.queryAllByRole("button", { name: /is acting|is down|Give the turn to/ });

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
});

describe("the field matches the pack", () => {
  it("sends one against one", () => {
    show([foe("Alpha")]);
    expect(onField()).toHaveLength(1);
  });

  it("sends two against two", () => {
    show([foe("Alpha"), foe("Beta")]);
    expect(onField()).toHaveLength(2);
  });

  it("sends three against three", () => {
    show([foe("Alpha"), foe("Beta"), foe("Gamma")]);
    expect(onField()).toHaveLength(3);
  });

  it("sends the whole team at a boss, however small the pack", () => {
    show([foe("Alpha")], true);
    expect(onField(), "a boss should face the whole team").toHaveLength(3);
  });
});

describe("whose turn it is on the field", () => {
  it("marks exactly one creature as acting", () => {
    show([foe("Alpha"), foe("Beta"), foe("Gamma")]);
    expect(screen.getAllByRole("button", { name: /is acting/ })).toHaveLength(1);
  });

  it("hands the turn to another creature that is already out", () => {
    show([foe("Alpha"), foe("Beta"), foe("Gamma")]);
    expect(screen.getByLabelText("Ash is acting")).toBeDefined();

    fireEvent.click(screen.getByLabelText("Give the turn to Cinder"));

    expect(screen.getByLabelText("Cinder is acting")).toBeDefined();
    expect(screen.getByLabelText("Give the turn to Ash")).toBeDefined();
  });

  it("shows a health bar for each creature out, once there is more than one", () => {
    show([foe("Alpha"), foe("Beta")]);
    // Two on the field plus the two named in the team bar.
    expect(screen.getAllByText(/^40\/40$/).length).toBeGreaterThanOrEqual(2);
  });
});
