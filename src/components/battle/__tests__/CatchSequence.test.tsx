// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import { CatchSequence } from "../CatchSequence";

/**
 * The catch sigil.
 *
 * Reported as a "cut off caught animation". The cause was not the arena clipping it: the
 * spinning group pivoted on `transformOrigin: 50px 50px`, which is resolved in CSS pixels
 * while the svg renders at 210px against a 100-unit viewBox. The sigil orbited about a
 * quarter of the way in and swung outside its own viewport.
 */

const at = { x: 74, y: 42 };

describe("the catch sigil", () => {
  it("spins about its own centre", () => {
    const { container } = render(<CatchSequence stage="drawing" targetName="Raven" at={at} />);
    const spinner = container.querySelector<SVGGElement>("g.sigil-spin")!;
    expect(
      spinner.style.transformOrigin,
      "a pixel origin pivots off-centre, because the svg is scaled",
    ).toMatch(/%/);
  });

  it("is not clipped by the box it is drawn in", () => {
    const { container } = render(<CatchSequence stage="drawing" targetName="Raven" at={at} />);
    expect(container.querySelector("svg")!.getAttribute("overflow")).toBe("visible");
  });

  it("stays on the creature it is catching, in arena units", () => {
    const { container } = render(<CatchSequence stage="shake1" targetName="Raven" at={at} />);
    const placed = [...container.querySelectorAll<HTMLElement>("*")].filter((el) => el.style?.left);
    expect(placed.length).toBeGreaterThan(0);
    for (const el of placed) {
      expect(el.style.left, `left was "${el.style.left}"`).toMatch(/%$/);
      expect(el.style.top, `top was "${el.style.top}"`).toMatch(/%$/);
    }
  });

  it("says what happened at the end", () => {
    const caught = render(<CatchSequence stage="caught" targetName="Raven" at={at} />);
    expect(caught.getByText(/Raven caught!/)).toBeDefined();
    const gone = render(<CatchSequence stage="escaped" targetName="Raven" at={at} />);
    expect(gone.getByText(/broke free/)).toBeDefined();
  });
});
