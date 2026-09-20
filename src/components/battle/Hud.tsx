"use client";

/** Combatant nameplates, health, the Focus meter, and the player figure slot. */

import Image from "next/image";
import { elementIcon, playerSprite, PLAYER_ART_READY, type PlayerPose } from "@/content/assets";
import { ELEMENT_META, effectivenessLabel, type Element } from "@/content/elements";
import { FOCUS_MAX } from "@/content/spells";

export function ElementBadge({ element, size = 22 }: { element: Element; size?: number }) {
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold"
      style={{
        background: `${ELEMENT_META[element].color}22`,
        color: ELEMENT_META[element].color,
        border: `1px solid ${ELEMENT_META[element].color}55`,
      }}
    >
      <Image src={elementIcon(element)} alt="" width={size} height={size} aria-hidden
             className="rounded-full" />
      {ELEMENT_META[element].name}
    </span>
  );
}

export function HealthBar({
  hp, maxHp, color, alignRight = false,
}: {
  hp: number; maxHp: number; color: string; alignRight?: boolean;
}) {
  const pct = Math.max(0, (hp / maxHp) * 100);
  // Colour shifts as it empties — readable at a glance without reading the number.
  const fill = pct > 50 ? color : pct > 22 ? "#fbbf24" : "var(--bad)";

  return (
    <div className={`w-full ${alignRight ? "flex flex-col items-end" : ""}`}>
      <div className="h-2.5 w-full overflow-hidden rounded-full border border-black/40 bg-black/50">
        <div className="hp-fill h-full rounded-full" style={{ width: `${pct}%`, background: fill }} />
      </div>
      <span className="mt-0.5 text-[11px] tabular-nums text-[var(--text-dim)]">
        {hp}/{maxHp}
      </span>
    </div>
  );
}

export function Nameplate({
  name, level, element, hp, maxHp, alignRight = false, versus,
}: {
  name: string; level: number; element: Element; hp: number; maxHp: number;
  alignRight?: boolean;
  /** When set, shows how this combatant's element fares against it. */
  versus?: Element;
}) {
  const matchup = versus ? effectivenessLabel(element, versus) : null;

  return (
    <div
      className={`w-52 rounded-lg border border-[var(--border)] bg-black/55 px-3 py-2 backdrop-blur-sm ${
        alignRight ? "text-right" : ""
      }`}
    >
      <div className={`flex items-center gap-2 ${alignRight ? "flex-row-reverse" : ""}`}>
        <span className="truncate font-semibold">{name}</span>
        <span className="text-xs text-[var(--text-dim)]">Lv {level}</span>
      </div>
      <div className={`mt-1 flex items-center gap-2 ${alignRight ? "flex-row-reverse" : ""}`}>
        <ElementBadge element={element} size={14} />
        {matchup === "strong" && (
          <span className="text-[11px] font-bold text-[var(--good)]">strong</span>
        )}
        {matchup === "weak" && (
          <span className="text-[11px] font-bold text-[var(--bad)]">weak</span>
        )}
      </div>
      <div className="mt-1.5">
        <HealthBar hp={hp} maxHp={maxHp} color="var(--good)" alignRight={alignRight} />
      </div>
    </div>
  );
}

/**
 * Focus meter. The reason spell choice is a decision rather than a menu — this is the
 * resource that makes "cheap hit now or bank for the big one" a live question.
 */
export function FocusMeter({ focus, pending = 0 }: { focus: number; pending?: number }) {
  return (
    <div className="flex items-center gap-2">
      <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-dim)]">
        Focus
      </span>
      <div className="flex gap-1">
        {Array.from({ length: FOCUS_MAX }, (_, i) => {
          const filled = i < focus;
          const spending = i >= focus - pending && i < focus;
          return (
            <span
              key={i}
              className="h-3.5 w-3.5 rounded-sm border transition-colors"
              style={{
                background: filled ? (spending ? "var(--bad)" : "var(--accent)") : "transparent",
                borderColor: filled ? "transparent" : "var(--border)",
              }}
            />
          );
        })}
      </div>
      <span className="text-sm font-bold tabular-nums">{focus}</span>
    </div>
  );
}

/**
 * The player's own figure.
 *
 * Art is being made. Until it exists this reserves the footprint and renders nothing, so
 * the scene is composed around the slot from the start — retrofitting a figure into a
 * finished layout would mean redoing every position and every VFX origin.
 */
export function PlayerFigure({ pose = "idle", size = 150 }: { pose?: PlayerPose; size?: number }) {
  const src = playerSprite(pose);

  if (!PLAYER_ART_READY || !src) {
    return <div aria-hidden style={{ width: size, height: size }} />;
  }

  return (
    <div className="relative idle-bob-slow" style={{ width: size, height: size }}>
      <Image src={src} alt="You" width={size} height={size} draggable={false}
             style={{ filter: "drop-shadow(0 12px 10px rgba(0,0,0,0.55))", objectFit: "contain" }} />
    </div>
  );
}
