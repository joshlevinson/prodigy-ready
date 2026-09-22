// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { Opening, type StarterChoice } from "../Opening";
import { OPENING } from "@/content/opening";
import { AVATARS } from "@/content/avatars";

/**
 * Making a character.
 *
 * Reported: creating one "drops me into the map right away with no context", and it never
 * asked which creature to take — `ensureStarter` accepted a preferred starter and nothing
 * ever passed one, so everybody silently got the first in the list.
 */

vi.mock("next/image", () => ({
  default: ({ alt = "" }: { alt?: string }) => <img alt={alt} />,
}));

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh: vi.fn() }) }));

const starters: StarterChoice[] = [
  { key: "cinderpup", name: "Cinderpup", element: "ember", blurb: "Runs hot.",
    spriteKey: "cinderpup1", line: ["Cinderpup", "Emberhound"] },
  { key: "frostkit", name: "Frostkit", element: "frost", blurb: "Breathes fog.",
    spriteKey: "frostkit1", line: ["Frostkit", "Rimelynx"] },
  { key: "mireling", name: "Mireling", element: "ooze", blurb: "Mostly liquid.",
    spriteKey: "mireling1", line: ["Mireling", "Sludgeback"] },
];

let posted: Record<string, unknown> | null = null;

beforeEach(() => {
  push.mockClear();
  posted = null;
  vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: RequestInit) => {
    posted = init?.body ? JSON.parse(String(init.body)) : null;
    return { ok: true, json: async () => ({ profile: { id: "p1" } }) } as unknown as Response;
  }));
});

const show = () => render(<Opening starters={starters} />);
const click = (name: RegExp) => fireEvent.click(screen.getByRole("button", { name }));

/** Title -> story -> who -> companion, the fast way. */
function reachCompanion(named = "Rowan") {
  show();
  click(/^Begin$/);
  click(/Skip/);
  fireEvent.change(screen.getByPlaceholderText(/your name/i), { target: { value: named } });
  click(/^Next$/);
}

describe("the opening", () => {
  it("starts on the title rather than the map", () => {
    show();
    expect(screen.getByText("ASHFALL")).toBeDefined();
  });

  it("tells the story a beat at a time", () => {
    show();
    click(/^Begin$/);
    expect(screen.getByText(OPENING[0].text)).toBeDefined();
    click(/Go on/);
    expect(screen.getByText(OPENING[1].text)).toBeDefined();
  });

  it("can be skipped from the first beat", () => {
    // An opening you cannot skip is one he resents by the second character.
    show();
    click(/^Begin$/);
    click(/Skip/);
    expect(screen.getByText(/Who are you\?/)).toBeDefined();
  });
});

describe("who you are", () => {
  it("will not go on without a name", () => {
    show();
    click(/^Begin$/);
    click(/Skip/);
    expect((screen.getByRole("button", { name: /^Next$/ }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("offers a mark to choose, and marks the one taken", () => {
    show();
    click(/^Begin$/);
    click(/Skip/);
    const second = screen.getByRole("button", { name: new RegExp(AVATARS[1].name) });
    fireEvent.click(second);
    expect(second.getAttribute("aria-pressed")).toBe("true");
  });
});

describe("who comes with you", () => {
  it("asks — which it never used to", () => {
    reachCompanion();
    for (const s of starters) {
      expect(screen.getByRole("button", { name: new RegExp(s.name) })).toBeDefined();
    }
  });

  it("will not set out until one is chosen", () => {
    reachCompanion();
    expect((screen.getByRole("button", { name: /Set out/ }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("sends the name, the mark and the creature", () => {
    reachCompanion("Rowan");
    fireEvent.click(screen.getByRole("button", { name: /Frostkit/ }));
    click(/Set out/);

    expect(posted).toMatchObject({
      displayName: "Rowan",
      starterKey: "frostkit",
      avatarKey: AVATARS[0].key,
    });
  });

  it("shows what each one grows into", () => {
    // Most of the reason to pick one over another.
    reachCompanion();
    expect(screen.getByText(/Frostkit → Rimelynx/)).toBeDefined();
  });

  it("goes to the map once the character exists", async () => {
    reachCompanion();
    fireEvent.click(screen.getByRole("button", { name: /Cinderpup/ }));
    click(/Set out/);
    await vi.waitFor(() => expect(push).toHaveBeenCalledWith("/map/p1"));
  });
});
