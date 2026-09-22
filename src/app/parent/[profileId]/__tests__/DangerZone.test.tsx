// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { DangerZone } from "../DangerZone";

/**
 * The only control in the app that can destroy a child's reading record.
 *
 * So the guard is tested as carefully as the action: the button stays dead until the name
 * is typed back, and the confirmation is enforced server-side too (see the route) rather
 * than living only in this component.
 */

const push = vi.fn();
const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh }) }));

const footprint = { attempts: 1240, creatures: 6, runs: 9, since: "2026-01-04T10:00:00.000Z" };
let posted: Record<string, unknown> | null = null;

beforeEach(() => {
  push.mockClear();
  refresh.mockClear();
  posted = null;
  vi.stubGlobal("fetch", vi.fn(async (_u: string, init?: RequestInit) => {
    posted = init?.body ? JSON.parse(String(init.body)) : null;
    return { ok: true, json: async () => ({ ok: true }) } as unknown as Response;
  }));
});

function open(name = "Rowan") {
  render(<DangerZone profileId="p1" displayName={name} footprint={footprint} />);
  fireEvent.click(screen.getByRole("button", { name: /Reset or delete/ }));
}

describe("the danger zone", () => {
  it("stays collapsed until asked for", () => {
    render(<DangerZone profileId="p1" displayName="Rowan" footprint={footprint} />);
    expect(screen.queryByRole("button", { name: /Delete permanently/ })).toBeNull();
  });

  it("says what is at stake before asking anything", () => {
    open();
    expect(screen.getByText(/1,240 questions answered/)).toBeDefined();
  });

  it("tells the parent a reset keeps the reading record", () => {
    // The distinction between the two buttons is the whole point of the screen.
    open();
    expect(screen.getByText(/Keeps every question answered/)).toBeDefined();
  });
});

describe("resetting", () => {
  it("does not need the name typed", () => {
    open();
    fireEvent.click(screen.getByRole("button", { name: /Reset progress/ }));
    expect(posted).toMatchObject({ profileId: "p1", action: "reset" });
  });

  it("stays on the page and says what happened", async () => {
    open();
    fireEvent.click(screen.getByRole("button", { name: /Reset progress/ }));
    await vi.waitFor(() => expect(screen.getByText(/reading record was kept/i)).toBeDefined());
    expect(push).not.toHaveBeenCalled();
  });
});

describe("deleting", () => {
  it("refuses until the name is typed back", () => {
    open("Rowan");
    expect(
      (screen.getByRole("button", { name: /Delete permanently/ }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it("still refuses on a near miss", () => {
    open("Rowan");
    fireEvent.change(screen.getByPlaceholderText("Rowan"), { target: { value: "Rowa" } });
    expect(
      (screen.getByRole("button", { name: /Delete permanently/ }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it("accepts the name whatever the casing", () => {
    open("Rowan");
    fireEvent.change(screen.getByPlaceholderText("Rowan"), { target: { value: "  rowan " } });
    expect(
      (screen.getByRole("button", { name: /Delete permanently/ }) as HTMLButtonElement).disabled,
    ).toBe(false);
  });

  it("sends the typed name so the server can check it too", () => {
    open("Rowan");
    fireEvent.change(screen.getByPlaceholderText("Rowan"), { target: { value: "Rowan" } });
    fireEvent.click(screen.getByRole("button", { name: /Delete permanently/ }));
    expect(posted).toMatchObject({ action: "delete", confirmName: "Rowan" });
  });

  it("leaves the dashboard once the character is gone", async () => {
    open("Rowan");
    fireEvent.change(screen.getByPlaceholderText("Rowan"), { target: { value: "Rowan" } });
    fireEvent.click(screen.getByRole("button", { name: /Delete permanently/ }));
    await vi.waitFor(() => expect(push).toHaveBeenCalledWith("/parent"));
  });
});
