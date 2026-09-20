"use client";

/**
 * A creature sprite.
 *
 * Everything resolves through the asset manifest — no component ever names a file. Wild
 * creatures ship left-facing only, so fighting on your side means mirroring; that's a
 * render concern handled here rather than a data problem.
 *
 * next/image note: `priority` is deprecated in Next 16, so eagerness is expressed with
 * loading/fetchPriority instead.
 */

import Image from "next/image";
import { creatureSprite, type Facing } from "@/content/assets";
import { speciesFor } from "@/content/creatures";

export function Sprite({
  speciesKey,
  spriteKey,
  facing,
  size,
  className = "",
  eager = false,
  alt,
}: {
  speciesKey: string;
  spriteKey: string;
  facing: Facing;
  size: number;
  className?: string;
  eager?: boolean;
  alt?: string;
}) {
  const species = speciesFor(speciesKey);
  const ref = creatureSprite(species, spriteKey, facing);

  return (
    <div className={`relative ${className}`} style={{ width: size, height: size }}>
      <Image
        src={ref.src}
        alt={alt ?? species.stages[0].name}
        width={size}
        height={size}
        loading={eager ? "eager" : "lazy"}
        fetchPriority={eager ? "high" : "auto"}
        draggable={false}
        style={{
          transform: ref.mirrored ? "scaleX(-1)" : undefined,
          // Grounds the sprite against the backdrop. Without this they read as stickers.
          filter: "drop-shadow(0 12px 10px rgba(0,0,0,0.55))",
          objectFit: "contain",
        }}
      />
    </div>
  );
}

/** The soft contact shadow that sits under a sprite so it looks like it has weight. */
export function ContactShadow({ width }: { width: number }) {
  return (
    <div
      aria-hidden
      className="absolute left-1/2 -translate-x-1/2 rounded-[50%]"
      style={{
        bottom: 4,
        width,
        height: width * 0.16,
        background: "radial-gradient(ellipse at center, rgba(0,0,0,0.55) 0%, rgba(0,0,0,0) 70%)",
      }}
    />
  );
}
