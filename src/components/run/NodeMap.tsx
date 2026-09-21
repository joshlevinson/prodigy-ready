"use client";

/**
 * The route through a zone.
 *
 * Node types are shown ahead of time on purpose: the decision is which way to go, and a
 * decision you can't see the consequences of isn't one. Cleared nodes stay visible so the
 * run reads as a journey rather than a counter.
 *
 * The layout obeys the painting. The route art is an eye-level scene with a horizon, so a
 * top-down scatter of circles would float in its sky. Instead the stops stand on the
 * ground plane: `column` walks left to right, and `row` becomes DEPTH — far stops sit
 * higher, smaller, and drawn first; near stops sit lower, larger, and overlap them. Each
 * one gets a contact shadow, which is what actually reads as standing on ground rather
 * than hovering over a picture of it.
 *
 * Every bit of the scatter is derived from the node id, so a run always draws the same map.
 */

import { NODE_META } from "@/content/nodes";
import { ClearedIcon, NodeIcon } from "./NodeIcon";
import type { RunMap, RunNode } from "@/server/engine/run";

const COLUMN_GAP = 150;
const PAD_X = 74;
/** Route art is painted at this ratio; the canvas matches it so the horizon lands right. */
const ART_ASPECT = 2816 / 1536;
/** Ground band used when a zone has no art yet. */
const BARE_GROUND = { far: 0.3, near: 0.88 };
const BASE_SIZE = 50;
/** The Warden is drawn larger than an ordinary stop by this much. */
const BOSS_RATIO = 1.32;
/** How much smaller the most distant stop is drawn. */
const FAR_SCALE = 0.68;
/** Vertical room a stop's label needs under it. */
const LABEL_BAND = 15;
/** Below this a stop stops being readable, however tight the ground is. */
const MIN_SIZE = 26;

/** Stable per-node scatter: the same id always lands in the same spot. */
function jitter(id: string, salt: number) {
  let h = 2166136261 ^ salt;
  for (let i = 0; i < id.length; i++) {
    h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  }
  return ((h >>> 0) % 1000) / 1000 - 0.5; // -0.5 .. 0.5
}

export interface RouteArt {
  src: string;
  /** Fractions of height bounding the ground plane. */
  far: number;
  near: number;
}

interface Placed {
  node: RunNode;
  x: number;
  y: number;
  /** 0 at the horizon, 1 in the foreground. */
  depth: number;
  size: number;
}

function place(map: RunMap, width: number, height: number, ground: RouteArt | typeof BARE_GROUND) {
  const rows = Math.max(...map.nodes.map((n) => n.row)) + 1;
  const top = height * ground.far;
  const band = height * (ground.near - ground.far);

  // Stops size themselves to the ground they are given. Every painting puts its horizon
  // somewhere different — the first two zones leave a third of the frame walkable, the
  // later three barely a fifth — and a fixed size that reads well on one of them has the
  // stops touching on another. Each row gets its share of the band, minus room for a
  // label, and the stop is drawn to fit.
  const rowGap = rows > 1 ? band / (rows - 1) : band;
  const baseSize = Math.max(MIN_SIZE, Math.min(BASE_SIZE, rowGap - LABEL_BAND));

  return map.nodes.map<Placed>((node) => {
    // Rows run back to front, so row 0 is the far side of the ground.
    const t = rows === 1 ? 0.5 : node.row / (rows - 1);
    const depth = t + jitter(node.id, 2) * (0.7 / Math.max(rows, 2));
    const y = top + Math.min(1, Math.max(0, depth)) * band;

    // Distance also pulls things toward the centre of view, the way a receding plane does.
    const rawX = PAD_X + node.column * COLUMN_GAP + jitter(node.id, 1) * 24;
    const x = rawX + (width / 2 - rawX) * (1 - depth) * 0.1;

    const scale = FAR_SCALE + (1 - FAR_SCALE) * depth;
    const size = baseSize * (node.kind === "boss" ? BOSS_RATIO : 1) * scale;
    return { node, x, y, depth, size };
  });
}

/** A path that bends, so the route reads as ground rather than wiring. */
function trail(a: Placed, b: Placed) {
  const dx = (b.x - a.x) * 0.5;
  const bow = jitter(a.node.id + b.node.id, 3) * 22;
  return `M ${a.x} ${a.y} C ${a.x + dx} ${a.y + bow}, ${b.x - dx} ${b.y - bow}, ${b.x} ${b.y}`;
}

export function NodeMap({
  map, visited, available, onEnter, busy, art,
}: {
  map: RunMap;
  visited: string[];
  available: string[];
  onEnter: (nodeId: string) => void;
  busy: boolean;
  art?: RouteArt;
}) {
  const lastColumn = Math.max(...map.nodes.map((n) => n.column));
  const width = PAD_X * 2 + lastColumn * COLUMN_GAP;
  const height = Math.round(width / ART_ASPECT);

  const placed = place(map, width, height, art ?? BARE_GROUND);
  const byId = new Map(placed.map((p) => [p.node.id, p] as const));
  // Painter's algorithm: the far side of the ground is laid down first.
  const backToFront = [...placed].sort((a, b) => a.depth - b.depth);

  const standingOn = visited.length > 0 ? visited[visited.length - 1] : null;

  const edges = map.nodes.flatMap((node) =>
    node.next.flatMap((nextId) => {
      const a = byId.get(node.id);
      const b = byId.get(nextId);
      if (!a || !b) return [];
      const walked = visited.includes(node.id) && visited.includes(nextId);
      const open = visited.includes(node.id) && available.includes(nextId);
      const depth = (a.depth + b.depth) / 2;
      return [{ key: `${node.id}-${nextId}`, d: trail(a, b), walked, open, depth }];
    }),
  );

  return (
    <div className="overflow-x-auto rounded-2xl border border-[var(--border)] bg-[var(--bg-panel)]">
      <div
        className="relative bg-cover bg-center"
        style={{
          width,
          height,
          backgroundImage: art
            ? `url(${art.src})`
            : "radial-gradient(120% 80% at 18% 50%, rgba(245,158,11,0.09), transparent 58%)," +
              "radial-gradient(90% 70% at 96% 50%, rgba(139,92,246,0.10), transparent 60%)," +
              "radial-gradient(150% 120% at 50% 50%, transparent 55%, rgba(0,0,0,0.45))",
        }}
      >
        {/* Just enough shade over the ground for glyphs to read on busy foreground. */}
        {art && (
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                `linear-gradient(to bottom, transparent ${art.far * 100 - 6}%,` +
                ` rgba(10,12,16,0.30) ${art.near * 100}%, rgba(10,12,16,0.42) 100%)`,
            }}
          />
        )}

        <svg width={width} height={height} className="absolute inset-0" aria-hidden>
          <defs>
            <filter id="trail-soften" x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="3" />
            </filter>
          </defs>

          {/* The ground the path is worn into. Distance thins it, as distance does. */}
          {edges.map((e) => (
            <path
              key={`bed-${e.key}`}
              d={e.d}
              fill="none"
              stroke="rgba(0,0,0,0.38)"
              strokeWidth={(e.walked || e.open ? 13 : 9) * (0.6 + 0.4 * e.depth)}
              strokeLinecap="round"
              filter="url(#trail-soften)"
            />
          ))}

          {edges.map((e) => (
            <path
              key={e.key}
              d={e.d}
              fill="none"
              stroke={e.walked ? "var(--accent)" : e.open ? "#e8e4dc" : "#cfc9be"}
              strokeWidth={(e.walked ? 3 : e.open ? 2.5 : 1.5) * (0.65 + 0.35 * e.depth)}
              strokeLinecap="round"
              strokeDasharray={e.open && !e.walked ? "2 9" : undefined}
              opacity={(e.walked ? 0.95 : e.open ? 0.85 : 0.35) * (0.6 + 0.4 * e.depth)}
            />
          ))}
        </svg>

        {backToFront.map(({ node, x, y, depth, size }) => {
          const meta = NODE_META[node.kind];
          const cleared = visited.includes(node.id);
          const open = available.includes(node.id);
          const here = standingOn === node.id;

          return (
            <div
              key={node.id}
              className="absolute"
              style={{ left: x, top: y, width: 0, height: 0 }}
            >
              {/* What makes it stand on the ground instead of floating over the picture. */}
              <span
                aria-hidden
                className="pointer-events-none absolute rounded-[50%]"
                style={{
                  width: size * 0.92,
                  height: size * 0.26,
                  left: -size * 0.46,
                  top: size * 0.3,
                  background: "radial-gradient(50% 50%, rgba(0,0,0,0.5), transparent 70%)",
                  opacity: 0.55 + 0.25 * depth,
                }}
              />

              <button
                onClick={() => open && !busy && onEnter(node.id)}
                disabled={!open || busy}
                aria-label={`${meta.label}${cleared ? ", cleared" : open ? ", open" : ", not yet reachable"}`}
                title={`${meta.label} — ${meta.blurb}`}
                className={[
                  "absolute grid place-items-center rounded-full border-2 transition-transform duration-200",
                  "disabled:cursor-default",
                  open ? "cursor-pointer hover:scale-110" : "",
                  open && !busy ? "node-open" : "",
                ].join(" ")}
                style={{
                  width: size,
                  height: size,
                  left: -size / 2,
                  top: -size / 2,
                  borderColor: cleared ? "var(--accent)" : open ? meta.color : "rgba(255,255,255,0.35)",
                  background: cleared
                    ? "radial-gradient(circle at 50% 35%, rgba(245,158,11,0.32), rgba(20,16,10,0.85))"
                    : open
                      ? `radial-gradient(circle at 50% 30%, ${meta.color}44, rgba(12,14,18,0.88) 72%)`
                      : "rgba(12,14,18,0.75)",
                  opacity: cleared ? 0.92 : open ? 1 : 0.78,
                  filter: open || cleared ? undefined : "saturate(0.45)",
                  boxShadow: open
                    ? `0 0 0 ${Math.round(5 * depth + 2)}px ${meta.color}1f, 0 ${Math.round(6 * depth)}px 18px rgba(0,0,0,0.55)`
                    : "0 3px 10px rgba(0,0,0,0.5)",
                }}
              >
                <span
                  style={{
                    color: cleared ? "var(--accent)" : meta.color,
                    // Lifts the icon off the fill so it reads on a busy painting.
                    filter: "drop-shadow(0 1px 2px rgba(0,0,0,0.85))",
                  }}
                >
                  {cleared ? (
                    <ClearedIcon size={Math.round(size * 0.5)} />
                  ) : (
                    <NodeIcon kind={node.kind} size={Math.round(size * (node.kind === "boss" ? 0.62 : 0.56))} />
                  )}
                </span>
              </button>

              <span
                className="pointer-events-none absolute -translate-x-1/2 whitespace-nowrap
                           font-medium tracking-wide text-white"
                style={{
                  top: size / 2 + 6,
                  fontSize: Math.max(9, Math.round(11 * (0.8 + 0.2 * depth))),
                  opacity: open || cleared ? 0.95 : 0.75,
                  textShadow: "0 1px 3px rgba(0,0,0,0.9), 0 0 8px rgba(0,0,0,0.7)",
                }}
              >
                {meta.label}
              </span>

              {here && (
                <span
                  className="pointer-events-none absolute -translate-x-1/2 rounded-full
                             bg-[var(--accent)] px-1.5 py-px text-[9px] font-bold text-black"
                  style={{ top: -size / 2 - 14 }}
                >
                  you
                </span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
