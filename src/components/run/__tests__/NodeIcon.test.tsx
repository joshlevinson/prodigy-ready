// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import { NodeIcon } from "../NodeIcon";
import { NODE_META, type NodeKind } from "@/content/nodes";

/**
 * A missing icon would render an empty circle and nothing would fail, so the set is
 * checked against the node registry rather than against whatever a seeded map happened
 * to contain.
 */
describe("stop icons", () => {
  const kinds = Object.keys(NODE_META) as NodeKind[];

  it.each(kinds)("draws something for %s", (kind) => {
    const { container } = render(<NodeIcon kind={kind} size={24} />);
    const svg = container.querySelector("svg")!;
    expect(svg.querySelectorAll("path, circle").length).toBeGreaterThan(0);
  });

  it("gives each kind its own silhouette", () => {
    const shapes = kinds.map((kind) => {
      const { container } = render(<NodeIcon kind={kind} size={24} />);
      return container.querySelector("svg")!.innerHTML;
    });
    expect(new Set(shapes).size, "two stops look identical").toBe(kinds.length);
  });

  it("thickens the line when drawn small, so distant stops still read", () => {
    const small = render(<NodeIcon kind="battle" size={16} />).container.querySelector("svg")!;
    const large = render(<NodeIcon kind="battle" size={30} />).container.querySelector("svg")!;
    expect(Number(small.getAttribute("stroke-width"))).toBeGreaterThan(
      Number(large.getAttribute("stroke-width")),
    );
  });

  it("takes its colour from the stop, never its own", () => {
    const { container } = render(<NodeIcon kind="elite" size={24} />);
    expect(container.querySelector("svg")!.getAttribute("stroke")).toBe("currentColor");
  });
});
