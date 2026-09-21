"use client";

/**
 * The route through a zone.
 *
 * Node types are shown ahead of time on purpose: the decision is which way to go, and a
 * decision you can't see the consequences of isn't one. Cleared nodes stay visible so the
 * run reads as a journey rather than a counter.
 */

import { NODE_META } from "@/content/nodes";
import type { RunMap, RunNode } from "@/server/engine/run";

const COLUMN_GAP = 132;
const ROW_GAP = 96;
const TOP = 40;

function position(node: RunNode, map: RunMap) {
  const inColumn = map.nodes.filter((n) => n.column === node.column);
  const spread = (inColumn.length - 1) * ROW_GAP;
  return {
    x: 60 + node.column * COLUMN_GAP,
    y: TOP + node.row * ROW_GAP - spread / 2 + 150,
  };
}

export function NodeMap({
  map, visited, available, onEnter, busy,
}: {
  map: RunMap;
  visited: string[];
  available: string[];
  onEnter: (nodeId: string) => void;
  busy: boolean;
}) {
  const width = 120 + (map.nodes[map.nodes.length - 1]?.column ?? 6) * COLUMN_GAP;
  const height = 380;

  return (
    <div className="overflow-x-auto rounded-xl border border-[var(--border)] bg-[var(--bg-panel)] p-2">
      <div className="relative" style={{ width, height }}>
        <svg width={width} height={height} className="absolute inset-0" aria-hidden>
          {map.nodes.flatMap((node) =>
            node.next.map((nextId) => {
              const next = map.nodes.find((n) => n.id === nextId);
              if (!next) return null;
              const a = position(node, map);
              const b = position(next, map);
              const walked = visited.includes(node.id) && visited.includes(nextId);
              const open = visited.includes(node.id) && available.includes(nextId);
              return (
                <line
                  key={`${node.id}-${nextId}`}
                  x1={a.x} y1={a.y} x2={b.x} y2={b.y}
                  stroke={walked ? "var(--accent)" : open ? "var(--text-dim)" : "var(--border)"}
                  strokeWidth={walked || open ? 2.5 : 1.5}
                  strokeDasharray={open && !walked ? "5 5" : undefined}
                  opacity={walked ? 0.9 : open ? 0.8 : 0.35}
                />
              );
            }),
          )}
        </svg>

        {map.nodes.map((node) => {
          const meta = NODE_META[node.kind];
          const pos = position(node, map);
          const cleared = visited.includes(node.id);
          const open = available.includes(node.id);
          const size = node.kind === "boss" ? 62 : 48;

          return (
            <button
              key={node.id}
              onClick={() => open && !busy && onEnter(node.id)}
              disabled={!open || busy}
              title={`${meta.label} — ${meta.blurb}`}
              className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 transition disabled:cursor-default"
              style={{
                left: pos.x, top: pos.y, width: size, height: size,
                borderColor: cleared ? "var(--accent)" : open ? meta.color : "var(--border)",
                background: cleared ? "rgba(245,158,11,0.18)" : "var(--bg-raised)",
                opacity: cleared ? 0.85 : open ? 1 : 0.4,
                boxShadow: open ? `0 0 16px ${meta.color}66` : undefined,
                transform: `translate(-50%, -50%) scale(${open ? 1.08 : 1})`,
              }}
            >
              <span className="text-xl" style={{ color: cleared ? "var(--accent)" : meta.color }}>
                {cleared ? "✓" : meta.glyph}
              </span>
              <span className="absolute left-1/2 top-full mt-1 -translate-x-1/2 whitespace-nowrap text-[10px] text-[var(--text-dim)]">
                {meta.label}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
