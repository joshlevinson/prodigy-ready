"use client";

/**
 * The opposing pack.
 *
 * Choosing a target is the second decision a pack adds, on top of choosing an element —
 * kill the dangerous one first, or grind down the one you actually want to catch. So the
 * target has to be unmistakable at a glance, and each member has to show its own element
 * and matchup without the player doing arithmetic.
 */

import { effectivenessLabel, ELEMENT_META, type Element } from "@/content/elements";
import type { Combatant } from "@/server/engine/battle";
import type { TurnFrame } from "@/server/engine/turnTimeline";
import { Sprite, ContactShadow } from "@/components/Sprite";
import { HealthBar } from "./Hud";

/** Positions for a pack of 1-3, as percentages of the arena. */
const LAYOUT: Record<number, Array<{ x: number; y: number; size: number }>> = {
  1: [{ x: 74, y: 42, size: 200 }],
  2: [
    { x: 83, y: 36, size: 166 },
    { x: 60, y: 50, size: 178 },
  ],
  3: [
    { x: 87, y: 32, size: 142 },
    { x: 70, y: 43, size: 156 },
    { x: 52, y: 54, size: 166 },
  ],
};

export function EnemyRow({
  enemies, targetIndex, playerElement, frame, quiet, selectable, onTarget,
}: {
  enemies: Combatant[];
  targetIndex: number;
  /** The active creature's element, for the matchup hint. */
  playerElement: Element;
  frame: TurnFrame | null;
  quiet: boolean;
  selectable: boolean;
  onTarget: (index: number) => void;
}) {
  const layout = LAYOUT[Math.min(3, enemies.length)] ?? LAYOUT[1];

  return (
    <>
      {enemies.map((enemy, i) => {
        const spot = layout[i] ?? layout[layout.length - 1];
        const down = enemy.hp === 0;
        const isTarget = i === targetIndex && !down;
        const matchup = effectivenessLabel(playerElement, enemy.element);

        const caught = frame?.catchTargetId === enemy.id ? frame.catchStage : null;
        const struck = frame?.flinch?.combatantId === enemy.id;
        // Enemies stand on the right, so they lunge leftward at the player.
        const lunge = frame?.lunge?.combatantId === enemy.id ? frame.lunge.phase : null;

        return (
          <div key={enemy.id} className="absolute z-10 -translate-x-1/2 -translate-y-1/2"
               style={{ left: `${spot.x}%`, top: `${spot.y}%` }}>
            <button
              onClick={() => selectable && !down && onTarget(i)}
              disabled={!selectable || down}
              className="group flex flex-col items-center disabled:cursor-default"
              aria-label={`Target ${enemy.name}`}
              aria-pressed={isTarget}
            >
              {/* Nameplate rides with the creature so a pack stays readable. */}
              <div
                className="mb-1 w-36 rounded-md border bg-black/70 px-2 py-1 backdrop-blur-sm transition"
                style={{
                  borderColor: isTarget ? "var(--accent)" : "var(--border)",
                  opacity: down ? 0.35 : 1,
                  boxShadow: isTarget ? "0 0 14px var(--accent)" : undefined,
                }}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="truncate text-[11px] font-semibold">{enemy.name}</span>
                  <span className="text-[10px] text-[var(--text-dim)]">L{enemy.level}</span>
                </div>
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[10px] font-bold"
                        style={{ color: ELEMENT_META[enemy.element].color }}>
                    {ELEMENT_META[enemy.element].name}
                  </span>
                  {!down && matchup !== "neutral" && (
                    <span className="text-[10px] font-black"
                          style={{ color: matchup === "strong" ? "var(--good)" : "var(--bad)" }}>
                      {matchup === "strong" ? "2×" : "½×"}
                    </span>
                  )}
                </div>
                <div className="mt-0.5">
                  <HealthBar hp={enemy.hp} maxHp={enemy.maxHp} color="var(--good)" />
                </div>
              </div>

              <div
                className={`relative ${spriteClass(caught, struck, quiet, down, lunge)}`}
                style={down ? { filter: "grayscale(1) brightness(0.4)" } : undefined}
              >
                <Sprite speciesKey={enemy.speciesKey} spriteKey={enemy.spriteKey}
                        facing="left" size={spot.size} eager alt={enemy.name} />
                <ContactShadow width={spot.size * 0.7} />

                {isTarget && (
                  <div aria-hidden
                       className="pointer-events-none absolute left-1/2 -translate-x-1/2 text-xl"
                       style={{ bottom: -6, color: "var(--accent)" }}>
                    ▲
                  </div>
                )}
              </div>
            </button>
          </div>
        );
      })}
    </>
  );
}

function spriteClass(
  catchStage: string | null,
  struck: boolean,
  quiet: boolean,
  down: boolean,
  lunge: "windup" | "strike" | null,
): string {
  if (catchStage === "drawing") return "drawn-in";
  if (catchStage === "escaped") return "snap-back";
  if (catchStage) return "opacity-0";
  if (lunge === "windup") return "windup-left";
  if (lunge === "strike") return "lunge-left";
  if (struck) return "hit-flinch";
  if (down) return "";
  return quiet ? "" : "idle-bob";
}
