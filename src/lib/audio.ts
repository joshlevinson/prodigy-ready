"use client";

/**
 * Procedural sound effects.
 *
 * Synthesised with Web Audio rather than shipped as files: no asset pipeline, no licensing
 * question, a few hundred bytes instead of a few hundred kilobytes, and every sound is
 * tunable by changing a number. Sound is a large fraction of what makes an action feel
 * like it landed, and the first build had none at all.
 *
 * Browsers refuse to start audio before a user gesture, so the context is created lazily
 * on the first play and every call is wrapped — audio must never be able to break a turn.
 */

import type { Element } from "@/content/elements";

let ctx: AudioContext | null = null;
let muted = false;

const STORAGE_KEY = "ashfall.muted";

export function initAudio() {
  if (typeof window === "undefined") return;
  try {
    muted = localStorage.getItem(STORAGE_KEY) === "1";
  } catch {
    // Private browsing can throw on localStorage. Default to unmuted.
  }
}

export function isMuted() {
  return muted;
}

export function setMuted(next: boolean) {
  muted = next;
  try {
    localStorage.setItem(STORAGE_KEY, next ? "1" : "0");
  } catch {
    // Non-fatal: the preference just won't survive a reload.
  }
}

function audio(): AudioContext | null {
  if (muted || typeof window === "undefined") return null;
  try {
    ctx ??= new (window.AudioContext ?? (window as never as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
    if (ctx.state === "suspended") void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

interface ToneOpts {
  freq: number;
  to?: number;
  dur: number;
  type?: OscillatorType;
  gain?: number;
  delay?: number;
}

function tone({ freq, to, dur, type = "sine", gain = 0.18, delay = 0 }: ToneOpts) {
  const ac = audio();
  if (!ac) return;

  const t = ac.currentTime + delay;
  const osc = ac.createOscillator();
  const vol = ac.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (to !== undefined) osc.frequency.exponentialRampToValueAtTime(Math.max(1, to), t + dur);

  vol.gain.setValueAtTime(0.0001, t);
  vol.gain.exponentialRampToValueAtTime(gain, t + 0.012);
  vol.gain.exponentialRampToValueAtTime(0.0001, t + dur);

  osc.connect(vol).connect(ac.destination);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

function noise(dur: number, gain = 0.2, filterHz = 1200, delay = 0) {
  const ac = audio();
  if (!ac) return;

  const t = ac.currentTime + delay;
  const frames = Math.floor(ac.sampleRate * dur);
  const buf = ac.createBuffer(1, frames, ac.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < frames; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / frames);

  const src = ac.createBufferSource();
  src.buffer = buf;

  const filter = ac.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.setValueAtTime(filterHz, t);

  const vol = ac.createGain();
  vol.gain.setValueAtTime(gain, t);
  vol.gain.exponentialRampToValueAtTime(0.0001, t + dur);

  src.connect(filter).connect(vol).connect(ac.destination);
  src.start(t);
}

/** Each element casts with its own voice, so you hear which spell you picked. */
const CAST: Record<Element, () => void> = {
  ember: () => { noise(0.3, 0.16, 2600); tone({ freq: 180, to: 520, dur: 0.26, type: "sawtooth", gain: 0.1 }); },
  frost: () => { tone({ freq: 1400, to: 620, dur: 0.3, type: "triangle", gain: 0.12 });
                 tone({ freq: 2100, to: 900, dur: 0.24, type: "sine", gain: 0.07, delay: 0.04 }); },
  ooze:  () => { tone({ freq: 420, to: 90, dur: 0.32, type: "sine", gain: 0.16 }); noise(0.18, 0.08, 500); },
  bone:  () => { noise(0.14, 0.22, 3800); tone({ freq: 900, to: 300, dur: 0.16, type: "square", gain: 0.07 }); },
  storm: () => { noise(0.1, 0.24, 6000); tone({ freq: 2400, to: 1500, dur: 0.12, type: "square", gain: 0.08 });
                 noise(0.2, 0.12, 4000, 0.07); },
};

export const sfx = {
  cast(element: Element | null) {
    if (element) CAST[element]();
    else tone({ freq: 300, to: 170, dur: 0.14, type: "square", gain: 0.12 });
  },

  impact(strength: "strong" | "neutral" | "weak") {
    const g = strength === "strong" ? 0.32 : strength === "weak" ? 0.12 : 0.22;
    noise(strength === "strong" ? 0.34 : 0.2, g, strength === "strong" ? 900 : 1500);
    tone({ freq: strength === "strong" ? 90 : 130, to: 45, dur: 0.22, type: "sine", gain: g * 0.7 });
  },

  /** Deliberately warm and short — not a fanfare, he'll hear it hundreds of times. */
  correct() {
    tone({ freq: 660, dur: 0.1, type: "sine", gain: 0.12 });
    tone({ freq: 990, dur: 0.14, type: "sine", gain: 0.1, delay: 0.07 });
  },

  /**
   * A soft low note, NOT a buzzer. A harsh failure sound hundreds of times a session
   * teaches a kid who already thinks he's bad at reading exactly the wrong thing.
   */
  wrong() {
    tone({ freq: 300, to: 200, dur: 0.22, type: "sine", gain: 0.1 });
  },

  hurt() {
    noise(0.16, 0.18, 700);
    tone({ freq: 150, to: 70, dur: 0.18, type: "triangle", gain: 0.12 });
  },

  levelUp() {
    [523, 659, 784, 1047].forEach((f, i) =>
      tone({ freq: f, dur: 0.24, type: "triangle", gain: 0.13, delay: i * 0.09 }),
    );
  },

  evolve() {
    tone({ freq: 400, to: 1600, dur: 0.7, type: "triangle", gain: 0.14 });
    [784, 1047, 1319].forEach((f, i) =>
      tone({ freq: f, dur: 0.3, type: "sine", gain: 0.1, delay: 0.5 + i * 0.1 }),
    );
  },

  snare() {
    tone({ freq: 800, to: 300, dur: 0.3, type: "square", gain: 0.1 });
    noise(0.12, 0.1, 2000, 0.28);
  },

  caught() {
    [659, 784, 1047, 1319].forEach((f, i) =>
      tone({ freq: f, dur: 0.22, type: "sine", gain: 0.14, delay: i * 0.08 }),
    );
  },

  escaped() {
    tone({ freq: 500, to: 180, dur: 0.35, type: "triangle", gain: 0.12 });
  },

  victory() {
    [523, 659, 784].forEach((f, i) =>
      tone({ freq: f, dur: 0.3, type: "triangle", gain: 0.12, delay: i * 0.1 }),
    );
  },

  defeat() {
    [392, 330, 262].forEach((f, i) =>
      tone({ freq: f, dur: 0.34, type: "sine", gain: 0.1, delay: i * 0.13 }),
    );
  },

  select() {
    tone({ freq: 620, dur: 0.05, type: "square", gain: 0.05 });
  },
};
