// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, render } from "@testing-library/react";
import { Projectile } from "../Effects";

/**
 * A shot leaving its caster.
 *
 * Tested here rather than through a battle because the origin is on screen for exactly one
 * paint: the component renders at `from`, waits two animation frames so the browser can
 * actually paint it, then moves to `to` and lets the CSS transition carry it. Sampling for
 * that single frame from inside a running fight is a race, and it lost about one run in
 * four — the property is real, the place it was being asserted was wrong.
 *
 * A single requestAnimationFrame is NOT enough: it runs before paint, so React would commit
 * the destination in the same frame and the transition would have nothing to animate from.
 * The shot then appears at the target, which looks exactly like never being drawn.
 */

vi.mock("next/image", () => ({
  default: ({ alt = "", src = "", style = {} }: { alt?: string; src?: string; style?: object }) => (
    <img alt={alt} src={typeof src === "string" ? src : ""} style={style} />
  ),
}));

const from = { x: 26, y: 64 };
const to = { x: 74, y: 42 };

const positionOf = (c: HTMLElement) => {
  const img = c.querySelector<HTMLImageElement>("img")!;
  return { left: img.style.left, top: img.style.top };
};

beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }));
afterEach(() => vi.useRealTimers());

describe("a projectile", () => {
  it("is drawn at its origin before it moves", () => {
    const { container } = render(<Projectile element="ember" from={from} to={to} />);
    expect(positionOf(container)).toEqual({ left: "26%", top: "64%" });
  });

  it("moves to its target", async () => {
    const { container } = render(<Projectile element="ember" from={from} to={to} />);
    await act(async () => { await vi.advanceTimersByTimeAsync(100); });
    expect(positionOf(container)).toEqual({ left: "74%", top: "42%" });
  });

  it("positions in shares of the arena, not viewport pixels", () => {
    // The sprites are placed with percentages; pixels put the shot somewhere else entirely.
    const { container } = render(<Projectile element="frost" from={from} to={to} />);
    const at = positionOf(container);
    expect(at.left).toMatch(/%$/);
    expect(at.top).toMatch(/%$/);
  });

  it("faces the way it is travelling", () => {
    const right = render(<Projectile element="ember" from={from} to={to} />);
    const left = render(<Projectile element="ember" from={to} to={from} />);
    const facing = (c: HTMLElement) =>
      c.querySelector<HTMLImageElement>("img")!.style.transform.includes("scaleX(-1)");
    expect(facing(right.container)).toBe(false);
    expect(facing(left.container), "a shot travelling left is not mirrored").toBe(true);
  });

  it("carries a transition, or it teleports", () => {
    const { container } = render(<Projectile element="ember" from={from} to={to} />);
    expect(container.querySelector<HTMLImageElement>("img")!.style.transition).toContain("left");
  });
});
