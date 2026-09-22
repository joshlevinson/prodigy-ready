"use client";

/**
 * The catch, as a pure renderer.
 *
 * It owns NO timers and NO effects. The stage it draws comes from the turn timeline, the
 * same array of frames the tests walk — which is what makes "does the catch always
 * finish?" an assertion rather than a thing you find out by playing.
 *
 * It previously ran its own schedule and reported completion through a callback. Two
 * catches in a row with the same outcome reused the component instance, its effect deps
 * were unchanged, the timers never restarted, the callback never fired, and the battle
 * soft-locked with the creature invisible and the sigil spinning forever. A component
 * that cannot start a clock cannot fail to stop one.
 *
 * Drawn with SVG and CSS — no new art needed.
 */

import type { CatchStage } from "@/server/engine/turnTimeline";

const SHAKING: ReadonlySet<CatchStage> = new Set(["shake1", "shake2", "shake3"]);

const SHAKE_INDEX: Partial<Record<CatchStage, number>> = {
  shake1: 1,
  shake2: 2,
  shake3: 3,
};

export function CatchSequence({
  stage, targetName, at,
}: {
  stage: CatchStage;
  targetName: string;
  at: { x: number; y: number };
}) {
  const sealed = stage !== "drawing";
  const resolved = stage === "caught" || stage === "escaped";
  const shaking = SHAKING.has(stage);

  // Once a shake has happened it stays lit, so the counter reads as progress through
  // three attempts rather than a single blinking dot.
  const shakesSoFar =
    SHAKE_INDEX[stage] ?? (stage === "held" ? undefined : resolved ? 3 : 0);

  return (
    <div className="pointer-events-none absolute inset-0 z-50" aria-hidden>
      <svg
        width="210" height="210" viewBox="0 0 100 100"
        // Nothing here is allowed to be clipped by the box it is drawn in.
        overflow="visible"
        className={stage === "drawing" ? "sigil-open" : ""}
        style={{ position: "absolute", left: `${at.x}%`, top: `${at.y + 5}%`, transform: "translate(-50%, -50%)" }}
      >
        {/*
          Percentages, not user units. `transformOrigin` is resolved in CSS pixels, and the
          svg renders at 210px while the viewBox is 100 wide — so "50px" pivoted about a
          quarter of the way in rather than the centre. The sigil orbited off-axis and swung
          outside its own viewport, which is what cut the catch animation in half.
        */}
        <g className="sigil-spin" style={{ transformOrigin: "50% 50%" }}>
          <circle cx="50" cy="50" r="40" fill="none" stroke="var(--accent)" strokeWidth="1.5" opacity="0.85" />
          <circle cx="50" cy="50" r="31" fill="none" stroke="var(--accent)" strokeWidth="0.8"
                  strokeDasharray="5 7" opacity="0.7" />
          {[0, 60, 120, 180, 240, 300].map((deg) => (
            <line key={deg} x1="50" y1="12" x2="50" y2="20"
                  stroke="var(--accent)" strokeWidth="2.5" opacity="0.9"
                  transform={`rotate(${deg} 50 50)`} />
          ))}
        </g>
      </svg>

      {sealed && (
        <div
          // Keyed by stage so each shake replays the animation from the start rather
          // than the browser coalescing three identical shakes into one.
          key={stage}
          className={
            shaking ? "seal-shake" : stage === "caught" ? "seal-burst"
              : stage === "escaped" ? "seal-crack" : ""
          }
          style={{ position: "absolute", left: `${at.x}%`, top: `${at.y + 2}%`, transform: "translate(-50%, -50%)" }}
        >
          <div
            className="flex h-24 w-24 items-center justify-center rounded-full border-4"
            style={{
              borderColor: "var(--accent)",
              background: "radial-gradient(circle at 38% 32%, #fcd34d55, #78350f 72%)",
              boxShadow: "0 0 34px var(--accent), inset 0 0 22px #fcd34d88",
            }}
          >
            <span className="text-3xl">◉</span>
          </div>
        </div>
      )}

      {shakesSoFar !== undefined && !resolved && (
        <div className="absolute flex gap-1.5"
             style={{ left: `${at.x}%`, top: `${at.y + 9}%`, transform: "translateX(-50%)" }}>
          {[1, 2, 3].map((n) => (
            <span key={n} className="h-2.5 w-2.5 rounded-full transition-colors"
                  style={{ background: n <= shakesSoFar ? "var(--accent)" : "rgba(255,255,255,0.2)" }} />
          ))}
        </div>
      )}

      {resolved && (
        <div className="pop-in absolute whitespace-nowrap"
             style={{ left: `${at.x}%`, top: `${at.y - 4}%`, transform: "translateX(-50%)" }}>
          <span className="text-3xl font-black"
                style={{
                  color: stage === "caught" ? "var(--good)" : "var(--bad)",
                  textShadow: "0 3px 14px rgba(0,0,0,0.95)",
                }}>
            {stage === "caught" ? `${targetName} caught!` : "It broke free!"}
          </span>
        </div>
      )}
    </div>
  );
}
