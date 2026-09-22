/**
 * Run maps: a branching route through a zone.
 *
 * Pure and seeded, so a run is reproducible from (seed, zone, level) — which means map
 * generation is fully testable, and a run can be stored as a seed rather than a blob.
 *
 * The invariant that matters: EVERY node must be reachable from the entrance and must
 * lead to the boss. A generator that can strand the player on a dead-end branch is worse
 * than no branching at all, so it is asserted rather than assumed.
 */

import type { NodeKind } from "@/content/nodes";
import { NODE_META } from "@/content/nodes";

export interface RunNode {
  id: string;
  kind: NodeKind;
  /** 0-based depth from the entrance. */
  column: number;
  /** Position within the column, for layout. */
  row: number;
  /** Node ids reachable from here. */
  next: string[];
}

export interface RunMap {
  zoneKey: string;
  seed: number;
  nodes: RunNode[];
  /** Ids of the nodes you may start on. */
  entrances: string[];
  bossId: string;
}

// Shorter than it was (6-8). A column is roughly two nodes, and every node that is a
// fight is ~11 questions — see the budget note in content/nodes.ts.
const MIN_COLUMNS = 5;
const MAX_COLUMNS = 7;

/** Mulberry32, same as the other harnesses, so runs are reproducible. */
export function runRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pickKind(rng: () => number, exclude: NodeKind[] = []): NodeKind {
  const options = (Object.values(NODE_META) as Array<(typeof NODE_META)[NodeKind]>).filter(
    (m) => m.weight > 0 && !exclude.includes(m.kind),
  );
  const total = options.reduce((sum, m) => sum + m.weight, 0);
  let roll = rng() * total;
  for (const m of options) {
    roll -= m.weight;
    if (roll <= 0) return m.kind;
  }
  return "battle";
}

export function generateRun(zoneKey: string, seed: number): RunMap {
  const rng = runRng(seed);
  const columns = MIN_COLUMNS + Math.floor(rng() * (MAX_COLUMNS - MIN_COLUMNS + 1));
  const nodes: RunNode[] = [];
  const byColumn: RunNode[][] = [];

  for (let column = 0; column < columns; column++) {
    // First and last columns are single so the run has one mouth and one boss.
    const width = column === 0 ? 1 : Math.min(3, 1 + Math.floor(rng() * 3));
    const row: RunNode[] = [];

    for (let r = 0; r < width; r++) {
      const kind =
        column === 0
          ? "battle" // always open on something familiar
          : pickKind(rng, column === 1 ? ["elite", "rest"] : []);

      const node: RunNode = { id: `n${column}-${r}`, kind, column, row: r, next: [] };
      row.push(node);
      nodes.push(node);
    }
    byColumn.push(row);
  }

  // The boss sits alone at the end.
  const boss: RunNode = { id: "boss", kind: "boss", column: columns, row: 0, next: [] };
  nodes.push(boss);
  byColumn.push([boss]);

  // Connect each column forward. Every node gets at least one exit, and every node in
  // the next column gets at least one entrance — that pair of rules is what guarantees
  // no orphans and no dead ends.
  for (let column = 0; column < byColumn.length - 1; column++) {
    const here = byColumn[column];
    const ahead = byColumn[column + 1];

    here.forEach((node, i) => {
      // Connect roughly straight across, so the map reads as paths rather than a mesh.
      const aim = Math.min(ahead.length - 1, Math.round((i / Math.max(1, here.length - 1)) * (ahead.length - 1)));
      node.next.push(ahead[aim].id);
      if (rng() < 0.45) {
        const alt = ahead[Math.min(ahead.length - 1, Math.max(0, aim + (rng() < 0.5 ? -1 : 1)))];
        if (alt && !node.next.includes(alt.id)) node.next.push(alt.id);
      }
    });

    // Anything in the next column nobody points at gets an entrance.
    for (const target of ahead) {
      if (here.some((n) => n.next.includes(target.id))) continue;
      const nearest = here.reduce((best, n) => (Math.abs(n.row - target.row) < Math.abs(best.row - target.row) ? n : best));
      nearest.next.push(target.id);
    }
  }

  return { zoneKey, seed, nodes, entrances: byColumn[0].map((n) => n.id), bossId: boss.id };
}

// ---- queries --------------------------------------------------------------------------

export function nodeById(map: RunMap, id: string): RunNode | undefined {
  return map.nodes.find((n) => n.id === id);
}

/** Nodes reachable from the entrance, by walking forward. */
export function reachableFrom(map: RunMap, startIds: string[]): Set<string> {
  const seen = new Set<string>();
  const queue = [...startIds];
  while (queue.length > 0) {
    const id = queue.shift()!;
    if (seen.has(id)) continue;
    seen.add(id);
    const node = nodeById(map, id);
    if (node) queue.push(...node.next);
  }
  return seen;
}

/** True when every node can be reached AND can still reach the boss. */
export function isWellFormed(map: RunMap): boolean {
  const forward = reachableFrom(map, map.entrances);
  if (forward.size !== map.nodes.length) return false;

  // Reverse-walk from the boss.
  const incoming = new Map<string, string[]>();
  for (const n of map.nodes) {
    for (const next of n.next) {
      incoming.set(next, [...(incoming.get(next) ?? []), n.id]);
    }
  }

  const canReachBoss = new Set<string>([map.bossId]);
  const queue = [map.bossId];
  while (queue.length > 0) {
    const id = queue.shift()!;
    for (const prev of incoming.get(id) ?? []) {
      if (canReachBoss.has(prev)) continue;
      canReachBoss.add(prev);
      queue.push(prev);
    }
  }

  return canReachBoss.size === map.nodes.length;
}

/** Longest path length, i.e. the most nodes a run can make you play. */
export function longestPath(map: RunMap): number {
  const memo = new Map<string, number>();
  const walk = (id: string): number => {
    if (memo.has(id)) return memo.get(id)!;
    const node = nodeById(map, id);
    const depth = node && node.next.length > 0 ? 1 + Math.max(...node.next.map(walk)) : 1;
    memo.set(id, depth);
    return depth;
  };
  return Math.max(...map.entrances.map(walk));
}

export function countKinds(map: RunMap): Record<NodeKind, number> {
  const counts = { battle: 0, elite: 0, rest: 0, cache: 0, encounter: 0, boss: 0 };
  for (const n of map.nodes) counts[n.kind]++;
  return counts;
}
