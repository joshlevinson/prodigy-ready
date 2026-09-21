/**
 * Icons for the stops on a route.
 *
 * These were unicode glyphs, and at the size a distant stop is drawn that failed in three
 * separate ways: `⚔` came through as a bare x, `☠` resolved to a colour emoji that ignored
 * every style around it, and the rest were too thin to read at all. Drawn paths render the
 * same everywhere, take the stop's colour, and hold their silhouette down to about 16px.
 *
 * Silhouettes are deliberately unalike — a cross, a dome, a triangle, a box, a post, a
 * jagged crown — so a route can be read at a glance without stopping to name each icon.
 */

import type { NodeKind } from "@/content/nodes";

const PATHS: Record<NodeKind, React.ReactNode> = {
  // Crossed blades.
  battle: (
    <>
      <path d="M18.5 5.5 8 16" />
      <path d="M5.5 5.5 16 16" />
      <path d="M6.5 14.5 9.5 17.5" />
      <path d="M17.5 14.5 14.5 17.5" />
    </>
  ),
  // A skull: the one stop that should look like a warning.
  elite: (
    <>
      <path
        d="M12 3.3c-4 0-6.9 2.9-6.9 6.5 0 2.1.9 3.7 2.2 4.6v2.2c0 .8.6 1.4 1.4 1.4h6.6c.8 0
           1.4-.6 1.4-1.4v-2.2c1.3-.9 2.2-2.5 2.2-4.6 0-3.6-2.9-6.5-6.9-6.5z"
      />
      <circle cx="9.3" cy="10.1" r="1.5" fill="currentColor" stroke="none" />
      <circle cx="14.7" cy="10.1" r="1.5" fill="currentColor" stroke="none" />
      <path d="M9.6 18v-2.1M12 18v-2.1M14.4 18v-2.1" />
    </>
  ),
  // A tent.
  rest: (
    <>
      <path d="M12 4.3 20.6 19H3.4z" />
      <path d="M12 10.6 15.9 19H8.1z" />
    </>
  ),
  // A chest.
  cache: (
    <>
      <path d="M3.6 10.6a8.4 8.4 0 0 1 16.8 0" />
      <path d="M3.6 10.6h16.8v7.1a1.3 1.3 0 0 1-1.3 1.3H4.9a1.3 1.3 0 0 1-1.3-1.3z" />
      <path d="M3.6 14h16.8" />
      <path d="M10.7 12.2h2.6v3.6h-2.6z" fill="currentColor" stroke="none" />
    </>
  ),
  // A signpost — the stop you stand and read.
  encounter: (
    <>
      <path d="M12 20.6V3.8" />
      <path d="M12 5.4h6.6L21 8l-2.4 2.6H12z" />
      <path d="M12 12.6H5.4L3 15.2l2.4 2.6H12z" />
    </>
  ),
  // A crown.
  boss: (
    <>
      <path d="M4.2 18.8h15.6" />
      <path d="M4.4 16.2 3 6.6l5.3 3.9L12 3.9l3.7 6.6L21 6.6l-1.4 9.6z" />
    </>
  ),
};

export function NodeIcon({ kind, size }: { kind: NodeKind; size: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      // Distant stops are drawn small, so the line has to thicken as the icon shrinks or
      // it vanishes into the painting.
      strokeWidth={size < 20 ? 2.1 : 1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      focusable="false"
    >
      {PATHS[kind]}
    </svg>
  );
}

/** A tick, for a stop already behind you. */
export function ClearedIcon({ size }: { size: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      focusable="false"
    >
      <path d="M5 12.5 10 17.5 19 7" />
    </svg>
  );
}
