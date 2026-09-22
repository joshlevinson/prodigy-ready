"use client";

/**
 * Falling ash.
 *
 * Three layers at different sizes and speeds, drawn as CSS gradients rather than loaded as
 * images — it is the first thing a new player sees, so it has to be on screen before any
 * asset finishes downloading.
 *
 * The parallax is the whole trick: one layer falling alone reads as a repeating texture,
 * three at different rates read as depth.
 */

const LAYERS = [
  { size: 3, count: "180px 180px", duration: 34, opacity: 0.5 },
  { size: 2, count: "120px 120px", duration: 22, opacity: 0.38 },
  { size: 1.4, count: "90px 90px", duration: 14, opacity: 0.26 },
];

export function Ashfall({ tint = "#d6d3d1" }: { tint?: string }) {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      {LAYERS.map((layer, i) => (
        <div
          key={i}
          className="ashfall-layer"
          style={{
            backgroundImage: `radial-gradient(${layer.size}px ${layer.size}px at ${
              20 + i * 17
            }px ${30 + i * 11}px, ${tint}, transparent)`,
            backgroundSize: layer.count,
            opacity: layer.opacity,
            animation: `ashfall ${layer.duration}s linear infinite`,
            animationDelay: `${-i * 5}s`,
          }}
        />
      ))}
    </div>
  );
}
