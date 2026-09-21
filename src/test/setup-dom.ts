/**
 * Setup for component tests.
 *
 * These exist because a crash shipped that no engine test could have caught: once a catch
 * emptied the pack, `target()` returned undefined and the battle SCREEN blew up reading
 * `.element` off it. The engine was fine; the render was not. So the render needs a layer
 * that can be asserted headlessly too, rather than being checked by hand in a browser.
 */

import { afterEach, vi } from "vitest";

// This file is a setup for EVERY test, but only component tests run in a DOM. Bail out
// on the node path so the fast engine tests are not slowed or broken by browser shims.
const hasDom = typeof window !== "undefined";

if (hasDom) {
  const { cleanup } = await import("@testing-library/react");
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });
}

if (hasDom) setupBrowserShims();

function setupBrowserShims() {
// The battle scene positions sprites and effects from viewport size.
Object.defineProperty(window, "innerWidth", { writable: true, value: 1440 });
Object.defineProperty(window, "innerHeight", { writable: true, value: 900 });

/** Web Audio is synthesised at runtime and has no business running in a render test. */
class SilentAudioContext {
  state = "running";
  currentTime = 0;
  destination = {};
  private chain() {
    return { connect: () => this.chain() };
  }
  createOscillator() {
    return {
      type: "sine",
      frequency: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
      connect: () => this.chain(), start() {}, stop() {},
    };
  }
  createGain() {
    return {
      gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
      connect: () => this.chain(),
    };
  }
  createBuffer() {
    return { getChannelData: () => new Float32Array(8) };
  }
  createBufferSource() {
    return { buffer: null, connect: () => this.chain(), start() {} };
  }
  createBiquadFilter() {
    return { type: "lowpass", frequency: { setValueAtTime() {} }, connect: () => this.chain() };
  }
  resume() {}
}
Object.defineProperty(window, "AudioContext", { writable: true, value: SilentAudioContext });

if (!window.matchMedia) {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: (query: string) => ({
      matches: false, media: query, onchange: null,
      addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false,
    }),
  });
}
}
