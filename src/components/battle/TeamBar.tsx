"use client";

/**
 * The bench: who is NOT out, and how to bring them on.
 *
 * It used to list the whole team, which put every creature on screen twice — once here and
 * once standing on the field — with the sprites drawn over the cards. Tapping a card hit
 * the sprite instead, so a creature that had been swapped out could not be swapped back in.
 *
 * Showing only the bench fixes the overlap and the question at the same time: the field
 * shows who is fighting, this shows who is waiting, and there is exactly one place to tap
 * to change that. When the field is full — matched against a trio, or a boss — there is no
 * bench and nothing here.
 *
 * Bringing someone on is free and only offered before the question, the same as aiming.
 */

import { Sprite } from "@/components/Sprite";
import { HealthBar } from "./Hud";
import { ELEMENT_META, type Element } from "@/content/elements";
import type { Combatant } from "@/server/engine/battle";

export function TeamBar({
  team, field, canSwitch, onSwitch,
}: {
  team: Combatant[];
  /** Indices into `team` that are on the field; everyone else is on the bench. */
  field: number[];
  /** False once the move is committed — the question is not the moment to rearrange. */
  canSwitch: boolean;
  onSwitch: (index: number) => void;
}) {
  const bench = team
    .map((creature, index) => ({ creature, index }))
    .filter(({ index }) => !field.includes(index));

  if (bench.length === 0) return null;

  return (
    <div className="flex flex-col items-start gap-1">
      <span className="text-[10px] font-bold uppercase tracking-widest text-[var(--text-dim)]">
        Bench
      </span>
      <div className="flex items-stretch gap-1.5">
        {bench.map(({ creature, index }) => {
        const down = creature.hp <= 0;
        const pickable = canSwitch && !down;
        const meta = ELEMENT_META[creature.element as Element];

        return (
          <button
            key={creature.id}
            onClick={() => pickable && onSwitch(index)}
            disabled={!pickable}
            aria-label={
              `${creature.name}, ${creature.hp} of ${creature.maxHp} health` +
              (down ? ", fainted" : pickable ? ", tap to send out" : "")
            }
            className={[
              "relative flex w-[104px] flex-col items-center gap-0.5 rounded-lg border px-1.5 pb-1 pt-0.5",
              "transition",
              pickable ? "cursor-pointer hover:border-[var(--accent)] hover:bg-white/5" : "cursor-default",
            ].join(" ")}
            style={{
              borderColor: "var(--border)",
              background: "rgba(0,0,0,0.55)",
              opacity: down ? 0.4 : 0.9,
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

            {down && (
              <span className="absolute inset-x-0 top-1/2 text-[9px] font-black uppercase text-[var(--bad)]">
                down
              </span>
            )}
          </button>
        );
        })}
      </div>
    </div>
  );
}
