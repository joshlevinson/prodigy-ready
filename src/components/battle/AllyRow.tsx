"use client";

/**
 * Your side of the field.
 *
 * The team used to be one creature and two spectators. Now the field is matched to the
 * pack — one enemy, one of yours; three, or a boss, and everyone goes out — so this mirrors
 * `EnemyRow`: everybody who is out is drawn, at their own spot, with their own health.
 *
 * The creature whose turn it is carries a ring. Tapping another one hands it the turn,
 * which is free and only offered before the question.
 */

import { Sprite, ContactShadow } from "@/components/Sprite";
import { HealthBar } from "./Hud";
import { ELEMENT_META, type Element } from "@/content/elements";
import type { Combatant } from "@/server/engine/battle";
import type { TurnFrame } from "@/server/engine/turnTimeline";

/**
 * Where each creature stands, as a share of the arena — the mirror of the pack's layout,
 * shifted lower because the player's side sits nearer the viewer.
 */
export const ALLY_LAYOUT: Record<number, Array<{ x: number; y: number; size: number }>> = {
  1: [{ x: 26, y: 64, size: 180 }],
  2: [
    { x: 24, y: 58, size: 150 },
    { x: 43, y: 70, size: 162 },
  ],
  3: [
    { x: 22, y: 52, size: 124 },
    { x: 35, y: 63, size: 138 },
    { x: 50, y: 74, size: 150 },
  ],
};

export function allySpot(count: number, index: number) {
  const layout = ALLY_LAYOUT[Math.min(3, Math.max(1, count))] ?? ALLY_LAYOUT[1];
  return layout[index] ?? layout[layout.length - 1];
}

export function AllyRow({
  field, activeId, frame, quiet, selectable, onTakeTurn,
}: {
  /** The creatures on the field, in the order they stand. */
  field: Combatant[];
  /** Whose turn it is. */
  activeId: string;
  frame: TurnFrame | null;
  quiet: boolean;
  selectable: boolean;
  onTakeTurn: (index: number) => void;
}) {
  return (
    <>
      {field.map((ally, i) => {
        const spot = allySpot(field.length, i);
        const down = ally.hp === 0;
        const acting = ally.id === activeId && !down;
        const meta = ELEMENT_META[ally.element as Element];

        const struck = frame?.flinch?.combatantId === ally.id;
        // Your creatures stand on the left, so they lunge rightward at the pack.
        const lunge = frame?.lunge?.combatantId === ally.id ? frame.lunge.phase : null;
        const pickable = selectable && !acting && !down;

        return (
          <div
            key={ally.id}
            className="absolute z-10 -translate-x-1/2 -translate-y-1/2"
            style={{ left: `${spot.x}%`, top: `${spot.y}%` }}
          >
            {/* Only one creature is drawn when the field is one, so it needs no plate. */}
            {field.length > 1 && (
              <div
                className="absolute -top-1 left-1/2 w-[112px] -translate-x-1/2 -translate-y-full
                           rounded-lg border px-2 py-1"
                style={{
                  borderColor: acting ? meta.color : "var(--border)",
                  background: "rgba(8,10,14,0.82)",
                  opacity: down ? 0.45 : 1,
                }}
              >
                <p className="truncate text-[11px] font-bold leading-tight">{ally.name}</p>
                <HealthBar hp={ally.hp} maxHp={ally.maxHp} color={meta.color} />
              </div>
            )}

            <button
              onClick={() => pickable && onTakeTurn(i)}
              disabled={!pickable}
              // Deliberately unlike the team bar's labels: that one manages who is on the
              // field, this one hands the turn to someone already standing on it.
              aria-label={
                acting ? `${ally.name} is acting`
                  : down ? `${ally.name} is down`
                    : `Give the turn to ${ally.name}`
              }
              aria-pressed={acting}
              className={pickable ? "cursor-pointer" : "cursor-default"}
            >
              <div
                className={`relative ${spriteClass(struck, quiet, down, lunge)}`}
                style={down ? { filter: "grayscale(1) brightness(0.45)" } : undefined}
              >
                <Sprite
                  speciesKey={ally.speciesKey}
                  spriteKey={ally.spriteKey}
                  facing="right"
                  size={spot.size}
                  eager
                  alt={ally.name}
                />
                <ContactShadow width={spot.size * 0.7} />
              </div>
            </button>

            {acting && field.length > 1 && (
              <div
                aria-hidden
                className="pointer-events-none absolute left-1/2 -translate-x-1/2 text-xl"
                style={{ bottom: -6, color: meta.color }}
              >
                ▲
              </div>
            )}
          </div>
        );
      })}
    </>
  );
}

function spriteClass(
  struck: boolean,
  quiet: boolean,
  down: boolean,
  lunge: "windup" | "strike" | null,
): string {
  if (lunge === "windup") return "windup-right";
  if (lunge === "strike") return "lunge-right";
  if (struck) return "hit-flinch";
  if (down) return "";
  return quiet ? "" : "idle-bob";
}
