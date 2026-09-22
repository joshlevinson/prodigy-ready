"use client";

/**
 * The team, and who is out.
 *
 * The route screen showed three creatures and the battle deployed one, with no way to
 * change it — so the team was decoration. The engine has always carried an `activeIndex`;
 * this is the part that lets the player move it.
 *
 * Switching is free and only offered before the question, the same as aiming. Charging a
 * turn for it would land the cost of bringing the wrong creature on the reader, and the
 * point of a team is that he chooses who takes the hit.
 */

import { Sprite } from "@/components/Sprite";
import { HealthBar } from "./Hud";
import { ELEMENT_META, type Element } from "@/content/elements";
import type { Combatant } from "@/server/engine/battle";

export function TeamBar({
  team, activeIndex, canSwitch, onSwitch,
}: {
  team: Combatant[];
  activeIndex: number;
  /** False once the move is committed — the question is not the moment to rearrange. */
  canSwitch: boolean;
  onSwitch: (index: number) => void;
}) {
  // A team of one is not a decision, so it does not need a switcher.
  if (team.length < 2) return null;

  return (
    <div className="flex items-stretch gap-1.5">
      {team.map((creature, index) => {
        const out = index === activeIndex;
        const down = creature.hp <= 0;
        const pickable = canSwitch && !out && !down;
        const meta = ELEMENT_META[creature.element as Element];

        return (
          <button
            key={creature.id}
            onClick={() => pickable && onSwitch(index)}
            disabled={!pickable}
            aria-label={
              `${creature.name}, ${creature.hp} of ${creature.maxHp} health` +
              (out ? ", out" : down ? ", fainted" : pickable ? ", tap to send out" : "")
            }
            aria-pressed={out}
            className={[
              "relative flex w-[104px] flex-col items-center gap-0.5 rounded-lg border px-1.5 pb-1 pt-0.5",
              "transition",
              pickable ? "cursor-pointer hover:border-[var(--accent)] hover:bg-white/5" : "cursor-default",
            ].join(" ")}
            style={{
              borderColor: out ? meta.color : "var(--border)",
              background: out ? `${meta.color}1a` : "rgba(0,0,0,0.42)",
              opacity: down ? 0.4 : out ? 1 : 0.82,
              filter: down ? "grayscale(1)" : undefined,
            }}
          >
            <div className="pointer-events-none h-9 w-9 overflow-hidden">
              <Sprite
                speciesKey={creature.speciesKey}
                spriteKey={creature.spriteKey}
                facing="right"
                size={36}
                alt=""
              />
            </div>

            <span className="w-full truncate text-[10px] font-semibold leading-tight">
              {creature.name}
            </span>

            <div className="w-full">
              <HealthBar hp={creature.hp} maxHp={creature.maxHp} color={meta.color} />
            </div>

            {out && (
              <span
                className="absolute -top-1.5 right-1 rounded-full px-1 text-[8px] font-black uppercase tracking-wide text-black"
                style={{ background: meta.color }}
              >
                out
              </span>
            )}
            {down && (
              <span className="absolute inset-x-0 top-1/2 text-[9px] font-black uppercase text-[var(--bad)]">
                down
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
