"use client";

/**
 * Combat VFX: the projectile that travels, the impact that lands, and the number that
 * floats off. This is the layer that separates "a quiz with an HP bar" from a game, and
 * it is deliberately the cheapest thing in the project to build.
 *
 * All of it fires AFTER the answer resolves — never while a question is on screen.
 */

import Image from "next/image";
import { useEffect, useState } from "react";
import { elementImpactFrames, elementProjectile, IMPACT_FRAME_COUNT } from "@/content/assets";
import { ELEMENT_META, type Element } from "@/content/elements";

/**
 * A point in the arena, as a percentage of its width and height.
 *
 * Everything here used to take viewport pixels while the creatures were positioned with
 * percentages of the arena — two coordinate systems for the same scene, reconciled by a
 * magic 0.0046 in the caller. The effects landed nowhere near the creatures that threw
 * them. Percentages are what the sprites use, so percentages are what these use.
 */
export interface ArenaPoint {
  x: number;
  y: number;
}


/**
 * A projectile crossing the screen from caster to target.
 *
 * The effect depends on PRIMITIVE coordinates, not on the point objects.
 * `from`/`to` are rebuilt on every render by the parent, and the previous version listed
 * `[to, onArrive]` as dependencies with `onArrive` an inline arrow — so the effect re-ran
 * every render, re-set state with a fresh object, and re-rendered again. The shot never
 * settled into its CSS transition and simply did not appear.
 */
export function Projectile({
  element,
  from,
  to,
}: {
  element: Element;
  from: ArenaPoint;
  to: ArenaPoint;
}) {
  const [at, setAt] = useState(from);
  const toX = to.x;
  const toY = to.y;

  useEffect(() => {
    // TWO frames, not one. A single requestAnimationFrame runs BEFORE the browser paints,
    // so the origin never reaches the screen: React commits the destination in the same
    // paint and the transition has nothing to animate from. The shot simply appears at the
    // target, which is indistinguishable from not being drawn at all. The outer frame lets
    // the origin paint; the inner one then moves it.
    let inner = 0;
    const outer = requestAnimationFrame(() => {
      inner = requestAnimationFrame(() => setAt({ x: toX, y: toY }));
    });
    return () => {
      cancelAnimationFrame(outer);
      cancelAnimationFrame(inner);
    };
  }, [toX, toY]);

  const travellingLeft = toX < from.x;

  return (
    <Image
      src={elementProjectile(element)}
      alt=""
      width={150}
      height={36}
      aria-hidden
      className="pointer-events-none absolute z-30"
      style={{
        left: `${at.x}%`,
        top: `${at.y}%`,
        transform: `translate(-50%, -50%) scaleX(${travellingLeft ? -1 : 1})`,
        transition: "left 340ms cubic-bezier(0.4, 0, 0.9, 0.6), top 340ms ease-in",
        filter: `drop-shadow(0 0 12px ${ELEMENT_META[element].color})`,
      }}
    />
  );
}

/** The impact animation, played as three frames on the struck target. */
export function ImpactBurst({
  element,
  at,
  size = 190,
  onDone,
}: {
  element: Element;
  at: ArenaPoint;
  size?: number;
  onDone?: () => void;
}) {
  const [frame, setFrame] = useState(0);
  const frames = elementImpactFrames(element);

  useEffect(() => {
    const timers = [
      setTimeout(() => setFrame(1), 90),
      setTimeout(() => setFrame(2), 180),
      setTimeout(() => onDone?.(), 450),
    ];
    return () => timers.forEach(clearTimeout);
  }, [onDone]);

  return (
    <Image
      key={frame}
      src={frames[Math.min(frame, IMPACT_FRAME_COUNT - 1)]}
      alt=""
      width={size}
      height={size}
      aria-hidden
      className="impact-burst pointer-events-none absolute z-40"
      style={{ left: `${at.x}%`, top: `${at.y}%` }}
    />
  );
}

export interface FloatingDamage {
  /** Unique per instance so React keeps each float mounted for its full animation. */
  id: number;
  amount: number;
  at: ArenaPoint;
  effectiveness: "strong" | "neutral" | "weak" | "heal";
}

/**
 * Several damage numbers at once.
 *
 * This was a single state slot, written for the player's hit and then overwritten ~200ms
 * later by the enemy's. The player's number was destroyed mid-float and never finished —
 * which is a large part of why he could not tell his correct answer had attacked anything.
 */
export function DamageLayer({ floats }: { floats: FloatingDamage[] }) {
  return (
    <>
      {floats.map((f) => (
        <DamageNumber key={f.id} amount={f.amount} at={f.at} effectiveness={f.effectiveness} />
      ))}
    </>
  );
}

/** Floating damage number. Crits are bigger and gold; weak hits are small and grey. */
export function DamageNumber({
  amount,
  at,
  effectiveness,
}: {
  amount: number;
  at: ArenaPoint;
  effectiveness: "strong" | "neutral" | "weak" | "heal";
}) {
  const style = {
    strong: { color: "#fbbf24", size: "2.6rem", label: "Super effective" },
    neutral: { color: "#f8fafc", size: "2rem", label: "" },
    weak: { color: "#94a3b8", size: "1.6rem", label: "Not very effective" },
    // Green and prefixed, so a heal never reads as a hit at a glance.
    heal: { color: "var(--good)", size: "2rem", label: "" },
  }[effectiveness];

  return (
    <div
      className="damage-float pointer-events-none absolute z-50 flex flex-col items-center"
      style={{ left: `${at.x}%`, top: `${at.y}%` }}
    >
      <span
        className="font-black tabular-nums"
        style={{
          color: style.color,
          fontSize: style.size,
          textShadow: "0 3px 10px rgba(0,0,0,0.9), 0 0 3px rgba(0,0,0,0.9)",
        }}
      >
        {effectiveness === "heal" ? `+${amount}` : amount}
      </span>
      {style.label && (
        <span
          className="text-xs font-bold uppercase tracking-wider"
          style={{ color: style.color, textShadow: "0 2px 6px rgba(0,0,0,0.9)" }}
        >
          {style.label}
        </span>
      )}
    </div>
  );
}

/** Element-coloured wash across the screen edge at the moment of casting. */
export function CastFlare({ element }: { element: Element }) {
  return (
    <div
      aria-hidden
      className="cast-flare pointer-events-none absolute inset-0 z-20"
      style={{
        boxShadow: `inset 0 0 130px 24px ${ELEMENT_META[element].color}`,
        opacity: 0,
      }}
    />
  );
}
