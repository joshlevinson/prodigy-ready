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

/**
 * The beat durations, in one place so the rhythm of a turn can be read and tuned without
 * hunting through the component. These are pre-scaling.
 */
export const BEAT = {
  /** The answer lands. Nothing moves — he reads whether he got it. */
  answerSettles: 550,
  /** "Emberhound uses Ember Bolt" */
  announce: 600,
  /** Projectile flies, impact lands, number floats, bar drains. */
  strike: 750,
  /** Silence, so the hit has somewhere to land. */
  hold: 400,
  /** "Super effective" — only on a strong hit. */
  callout: 450,
  /** "Jelly lashes back" */
  announceEnemy: 500,
  /** The enemy's hit resolving. */
  enemyStrike: 600,
  /** Silence before control returns. */
  holdShort: 350,
} as const;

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
