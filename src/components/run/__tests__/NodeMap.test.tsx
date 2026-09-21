// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { NodeMap } from "../NodeMap";
import { generateRun } from "@/server/engine/run";
import { zoneRouteArt } from "@/content/assets";
import { ZONES } from "@/content/zones";

/**
 * The map's layout is computed — scattered positions, curved paths, a height derived from
 * the nodes. That is exactly the kind of thing that silently breaks, so it gets assertions
 * rather than a look in the browser.
 */

const map = generateRun("foundations", 12345);
const entrance = map.entrances[0];

const ART = { src: zoneRouteArt("foundations"), far: 0.58, near: 0.93 };

function draw(over: {
  visited?: string[]; available?: string[]; busy?: boolean; art?: typeof ART | undefined;
} = {}) {
  const onEnter = vi.fn();
  const { container } = render(
    <NodeMap
      map={map}
      visited={over.visited ?? []}
      available={over.available ?? map.entrances}
      onEnter={onEnter}
      busy={over.busy ?? false}
      art={"art" in over ? over.art : ART}
    />,
  );
  return { container, onEnter };
}

describe("the route map", () => {
  it("draws every node and every path", () => {
    const { container } = draw();
    expect(container.querySelectorAll("button")).toHaveLength(map.nodes.length);

    const edges = map.nodes.reduce((n, node) => n + node.next.length, 0);
    // One drawn path per edge, plus the worn ground beneath each. Scoped to the route
    // layer, because the stop icons are drawn paths too.
    const routeLayer = container.querySelector("svg.absolute")!;
    expect(routeLayer.querySelectorAll("path")).toHaveLength(edges * 2);
  });

  it("lays out the same run identically every time", () => {
    const a = draw().container.innerHTML;
    const b = draw().container.innerHTML;
    expect(a, "the map must not wander between renders").toBe(b);
  });

  function stops(container: HTMLElement) {
    const frame = container.querySelector<HTMLElement>("div.relative")!;
    const width = Number.parseFloat(frame.style.width);
    const height = Number.parseFloat(frame.style.height);
    // A stop is a positioned wrapper holding a button; the scrim is positioned too.
    const placed = [...container.querySelectorAll<HTMLElement>("div.absolute")]
      .filter((el) => el.querySelector("button") !== null)
      .map((el) => ({
        x: Number.parseFloat(el.style.left),
        y: Number.parseFloat(el.style.top),
        size: Number.parseFloat(el.querySelector<HTMLElement>("button")!.style.width),
      }));
    return { width, height, placed };
  }

  it("keeps every stop on the ground, never in the sky", () => {
    // The art is an eye-level scene. Anything above the horizon is floating in mid-air.
    const { container } = draw();
    const { width, height, placed } = stops(container);
    expect(placed).toHaveLength(map.nodes.length);

    for (const p of placed) {
      expect(Number.isFinite(p.x) && Number.isFinite(p.y)).toBe(true);
      expect(p.x).toBeGreaterThanOrEqual(0);
      expect(p.x).toBeLessThanOrEqual(width);
      expect(p.y, "a stop floated above the horizon").toBeGreaterThanOrEqual(height * ART.far);
      expect(p.y, "a stop fell through the bottom of the map").toBeLessThanOrEqual(height * ART.near);
    }
  });

  it("matches the canvas to the painting's shape", () => {
    const { width, height } = stops(draw().container);
    expect(width / height).toBeCloseTo(2816 / 1536, 1);
  });

  it("draws distant stops smaller than near ones", () => {
    const { placed } = stops(draw().container);
    const sorted = [...placed].sort((a, b) => a.y - b.y);
    const far = sorted[0];
    const near = sorted[sorted.length - 1];
    expect(near.size, "perspective is not being applied").toBeGreaterThan(far.size);
  });

  it("gives every stop a contact shadow so it sits on the ground", () => {
    const { container } = draw();
    const shadows = container.querySelectorAll('span[aria-hidden="true"].rounded-\\[50\\%\\]');
    expect(shadows).toHaveLength(map.nodes.length);
  });

  it("falls back to a painted panel for a zone with no art yet", () => {
    const { container } = draw({ art: undefined });
    const frame = container.querySelector<HTMLElement>("div.relative")!;
    expect(frame.style.backgroundImage).toContain("gradient");
    expect(container.querySelectorAll("button")).toHaveLength(map.nodes.length);
  });

  it("only lets you walk to a stop that is open", () => {
    const { onEnter } = draw();
    const buttons = screen.getAllByRole("button");
    const open = buttons.filter((b) => !(b as HTMLButtonElement).disabled);
    expect(open).toHaveLength(map.entrances.length);

    fireEvent.click(open[0]);
    expect(onEnter).toHaveBeenCalledWith(entrance);
  });

  it("goes inert while a move is resolving", () => {
    const { onEnter } = draw({ busy: true });
    for (const b of screen.getAllByRole("button")) fireEvent.click(b);
    expect(onEnter).not.toHaveBeenCalled();
  });

  it("says where the player is standing and what is behind them", () => {
    const next = map.nodes.find((n) => n.id === entrance)!.next[0];
    draw({ visited: [entrance], available: [next] });

    expect(screen.getByText("you")).toBeDefined();
    expect(screen.getAllByLabelText(/cleared/)).toHaveLength(1);
  });

  it("marks unreachable stops as such for a screen reader", () => {
    draw();
    const locked = screen.getAllByLabelText(/not yet reachable/);
    expect(locked).toHaveLength(map.nodes.length - map.entrances.length);
  });
});

describe("the stop icons", () => {
  it("draws one for every kind of stop, with no unicode left over", () => {
    // These were unicode glyphs, and two of them rendered as something else entirely.
    const { container } = draw({ visited: [entrance] });
    const icons = container.querySelectorAll("button svg");
    expect(icons).toHaveLength(map.nodes.length);
    for (const icon of icons) {
      expect(icon.querySelectorAll("path, circle").length).toBeGreaterThan(0);
    }
  });

  it("keeps a stop you cannot reach yet legible", () => {
    // The route decision is made FROM this information, so a locked stop still has to be
    // readable — it just must not look walkable.
    const { container } = draw();
    const locked = [...container.querySelectorAll<HTMLElement>("button")].filter(
      (b) => (b as HTMLButtonElement).disabled,
    );
    expect(locked.length).toBeGreaterThan(0);
    for (const b of locked) {
      expect(Number.parseFloat(b.style.opacity)).toBeGreaterThanOrEqual(0.7);
    }
  });
});

describe("every zone's ground", () => {
  /**
   * Each painting puts its horizon somewhere different, and the later zones leave barely a
   * fifth of the frame walkable against a third for the first two. Stops size themselves
   * to that, so this is the property worth holding: whatever the art does, no two stops
   * ever end up on top of each other.
   */
  const painted = ZONES.filter((z) => z.route);

  it.each(painted.map((z) => z.key))("keeps the stops apart in %s", (key) => {
    const zone = ZONES.find((z) => z.key === key)!;
    const art = { src: zoneRouteArt(zone.key), ...zone.route! };
    let worstGap = Infinity;

    for (let seed = 0; seed < 40; seed++) {
      const runMap = generateRun(zone.key, seed);
      const { container, unmount } = render(
        <NodeMap
          map={runMap}
          visited={[]}
          available={runMap.entrances}
          onEnter={() => {}}
          busy={false}
          art={art}
        />,
      );
      const placed = [...container.querySelectorAll<HTMLElement>("div.absolute")]
        .filter((el) => el.querySelector("button") !== null)
        .map((el) => ({
          x: Number.parseFloat(el.style.left),
          y: Number.parseFloat(el.style.top),
          r: Number.parseFloat(el.querySelector<HTMLElement>("button")!.style.width) / 2,
        }));

      for (let i = 0; i < placed.length; i++) {
        for (let j = i + 1; j < placed.length; j++) {
          const a = placed[i];
          const b = placed[j];
          worstGap = Math.min(worstGap, Math.hypot(a.x - b.x, a.y - b.y) - (a.r + b.r));
        }
      }
      unmount();
    }

    expect(worstGap, `stops collide in ${key}`).toBeGreaterThan(0);
  });

  it("shrinks the stops when the ground is tight, rather than letting them collide", () => {
    const wide = ZONES.find((z) => z.key === "foundations")!;
    const tight = ZONES.find((z) => z.key === "conventions")!;
    expect(tight.route!.near - tight.route!.far).toBeLessThan(
      wide.route!.near - wide.route!.far,
    );

    // Needs a map deep enough to have rows competing for the band; a shallow one leaves
    // room to spare in every zone and both sides clamp to the same maximum.
    let deep = generateRun("foundations", 0);
    for (let seed = 0; seed < 200; seed++) {
      const m = generateRun("foundations", seed);
      if (Math.max(...m.nodes.map((n) => n.row)) >= 2) { deep = m; break; }
    }
    expect(Math.max(...deep.nodes.map((n) => n.row)), "no deep map found").toBeGreaterThan(1);

    const sizeIn = (zone: typeof wide) => {
      const runMap = deep;
      const { container, unmount } = render(
        <NodeMap
          map={runMap} visited={[]} available={runMap.entrances}
          onEnter={() => {}} busy={false}
          art={{ src: zoneRouteArt(zone.key), ...zone.route! }}
        />,
      );
      const sizes = [...container.querySelectorAll<HTMLElement>("button")]
        .map((b) => Number.parseFloat(b.style.width));
      unmount();
      return Math.max(...sizes);
    };

    expect(sizeIn(tight)).toBeLessThan(sizeIn(wide));
  });
});
