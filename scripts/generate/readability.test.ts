import { describe, it, expect } from "vitest";
import { countSyllables, score, fleschKincaid, gunningFog } from "./readability";

describe("countSyllables", () => {
  it("handles short words", () => {
    expect(countSyllables("cat")).toBe(1);
    expect(countSyllables("a")).toBe(1);
  });

  it("handles silent e", () => {
    expect(countSyllables("make")).toBe(1);
    expect(countSyllables("table")).toBe(2);
  });

  it("handles multisyllabic words", () => {
    expect(countSyllables("computer")).toBe(3);
    expect(countSyllables("interesting")).toBeGreaterThanOrEqual(3);
  });
});

describe("readability", () => {
  const easy = "The dog ran fast. It saw a cat. The cat ran too. They both went home.";
  const hard =
    "The epistemological ramifications of quantum indeterminacy fundamentally destabilize " +
    "conventional deterministic frameworks, necessitating a comprehensive reconceptualization " +
    "of causality itself.";

  it("scores simple text low and dense text high", () => {
    expect(score(easy).grade).toBeLessThan(5);
    expect(score(hard).grade).toBeGreaterThan(12);
  });

  it("catches choppy-but-dense text that fools Flesch-Kincaid alone", () => {
    // Short sentences, polysyllabic vocabulary. FK says "easy", Fog does not — which is
    // exactly why we take the harsher of the two.
    const choppy = "Photosynthesis occurs. Chlorophyll absorbs radiation. Respiration follows.";
    expect(gunningFog(choppy)).toBeGreaterThan(fleschKincaid(choppy));
    expect(score(choppy).grade).toBe(score(choppy).fog);
  });

  it("counts words", () => {
    expect(score(easy).words).toBe(16);
  });
});
