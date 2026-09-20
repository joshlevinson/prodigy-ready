"use client";

/**
 * The line that says what is happening.
 *
 * Its absence was the main reason a turn was unreadable: three things resolved in 1.36
 * seconds and nothing named any of them. Pokémon has said "X used Y!" for thirty years
 * for exactly this reason — the text is what turns a flash of animation into an event
 * you can follow.
 */

import { ELEMENT_META, type Element } from "@/content/elements";

export type BannerTone = "player" | "enemy" | "callout";

export function TurnBanner({
  text, tone, element,
}: {
  text: string;
  tone: BannerTone;
  element?: Element | null;
}) {
  const accent =
    tone === "callout"
      ? "var(--accent)"
      : element
        ? ELEMENT_META[element].color
        : tone === "enemy"
          ? "var(--bad)"
          : "var(--text)";

  return (
    <div
      className="pop-in pointer-events-none absolute left-1/2 top-1/2 z-40 -translate-x-1/2 -translate-y-1/2"
      role="status"
      aria-live="polite"
    >
      <div
        className="rounded-lg border-2 px-5 py-2.5 backdrop-blur-sm"
        style={{
          borderColor: accent,
          background: "rgba(6,8,12,0.88)",
          boxShadow: `0 0 28px ${accent}44`,
        }}
      >
        <span
          className={`font-bold ${tone === "callout" ? "text-2xl" : "text-lg"}`}
          style={{ color: accent }}
        >
          {text}
        </span>
      </div>
    </div>
  );
}
