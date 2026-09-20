"use client";

/**
 * Turn pacing.
 *
 * The first build ran a whole exchange — your cast, the impact, and the enemy's
 * counterattack — in 1.36 seconds with no pause between any of it. It was fast and
 * completely illegible: he could not tell that answering correctly had attacked anything.
 *
 * A turn is now a sequence of BEATS with holds between them. Two rules keep that from
 * becoming tedious on the hundredth fight:
 *
 *   - every beat is skippable (space or click jumps to the end of the current one)
 *   - a Fast setting scales every duration, persisted like the mute preference
 */

const STORAGE_KEY = "ashfall.speed";

export type Speed = "normal" | "fast";

let speed: Speed = "normal";

const SCALE: Record<Speed, number> = { normal: 1, fast: 0.55 };

export function initPacing() {
  if (typeof window === "undefined") return;
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored === "fast" || stored === "normal") speed = stored;
  } catch {
    // Private browsing can throw. Normal is a fine default.
  }
}

export function getSpeed(): Speed {
  return speed;
}

export function setSpeed(next: Speed) {
  speed = next;
  try {
    localStorage.setItem(STORAGE_KEY, next);
  } catch {
    // Preference just won't survive a reload.
  }
}

export function scale(ms: number): number {
  return Math.round(ms * SCALE[speed]);
}

// Beat durations now live with the timeline that uses them, in
// src/server/engine/turnTimeline.ts — they are part of the turn's data, not of the clock.

/**
 * A skippable wait.
 *
 * Returns `wait` and `skip`. Calling `skip` resolves whatever beat is in flight
 * immediately, so a player who already knows what happened is never held hostage by the
 * animation — which is the thing that makes a slower turn acceptable at all.
 */
export function createBeats() {
  let resolveCurrent: (() => void) | null = null;

  function wait(ms: number): Promise<void> {
    return new Promise<void>((resolve) => {
      const done = () => {
        resolveCurrent = null;
        resolve();
      };
      const timer = setTimeout(done, scale(ms));
      resolveCurrent = () => {
        clearTimeout(timer);
        done();
      };
    });
  }

  function skip() {
    resolveCurrent?.();
  }

  function isWaiting() {
    return resolveCurrent !== null;
  }

  return { wait, skip, isWaiting };
}
