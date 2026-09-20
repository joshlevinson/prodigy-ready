import { describe, it, expect } from "vitest";
import {
  checkItem, findDuplicates, jaccard, trigrams, rotateTo, balancePositions, positionHistogram,
} from "./checks";
import type { Mcq4 } from "../../src/content/itemSchema";

const base: Mcq4 = {
  type: "mcq4",
  stem: "In the sentence, what does 'reluctant' most likely mean?",
  options: ["unwilling", "excited", "confused", "exhausted"],
  correctIndex: 0,
  teach: "Look at what the character does right after this word.",
  rationales: ["Correct — she hesitates.", "She shows no eagerness.", "No confusion is shown.", "Tiredness is never mentioned."],
  hintEliminates: 3,
};

describe("checkItem", () => {
  it("passes a clean item", () => {
    expect(checkItem(base)).toEqual([]);
  });

  it("rejects negation stems", () => {
    const bad = { ...base, stem: "Which of these is NOT a synonym?" };
    expect(checkItem(bad).map((f) => f.code)).toContain("negation-stem");
  });

  it("rejects all-of-the-above options", () => {
    const bad = { ...base, options: ["unwilling", "excited", "confused", "All of the above"] };
    expect(checkItem(bad).map((f) => f.code)).toContain("all-of-the-above");
  });

  it("catches an answer guessable from its length", () => {
    const bad = {
      ...base,
      options: [
        "unwilling to act, hesitant, and holding back from the task despite being asked repeatedly",
        "excited", "confused", "tired",
      ],
    };
    expect(checkItem(bad).map((f) => f.code)).toContain("length-tell");
  });

  it("catches a teach line that gives away the answer", () => {
    const bad = { ...base, options: ["extremely unwilling", "excited", "confused", "exhausted"],
      teach: "The word means extremely unwilling." };
    expect(checkItem(bad).map((f) => f.code)).toContain("teach-gives-answer");
  });

  it("catches a rationale that just restates its option", () => {
    const bad = { ...base, rationales: ["unwilling", "b", "c", "d"] };
    expect(checkItem(bad).map((f) => f.code)).toContain("empty-rationale");
  });
});

describe("duplicate detection", () => {
  it("scores identical text as 1", () => {
    expect(jaccard(trigrams("hello world"), trigrams("hello world"))).toBe(1);
  });

  it("flags near-identical stems in the same skill", () => {
    const dupes = findDuplicates([
      { skillCode: "vocab.roots", stem: "What does the root 'aqua' most likely mean?" },
      { skillCode: "vocab.roots", stem: "What does the root 'aqua' most likely mean here?" },
    ]);
    expect(dupes.has(1)).toBe(true);
    expect(dupes.has(0)).toBe(false);
  });

  it("allows the same shape across different skills", () => {
    const dupes = findDuplicates([
      { skillCode: "vocab.roots", stem: "What does this word most likely mean?" },
      { skillCode: "vocab.prefixes", stem: "What does this word most likely mean?" },
    ]);
    expect(dupes.size).toBe(0);
  });

  it("keeps genuinely different questions", () => {
    const dupes = findDuplicates([
      { skillCode: "s", stem: "What does 'reluctant' mean in this sentence?" },
      { skillCode: "s", stem: "Why did the diver turn back before reaching the wreck?" },
    ]);
    expect(dupes.size).toBe(0);
  });
});

describe("answer position balancing", () => {
  it("moves the correct answer without breaking its rationale or hint", () => {
    const r = rotateTo(base, 2);
    expect(r.correctIndex).toBe(2);
    expect(r.options[2]).toBe("unwilling");
    expect(r.rationales[2]).toBe("Correct — she hesitates.");
    // The hint must still point at the same distractor it originally did.
    expect(r.options[r.hintEliminates]).toBe("exhausted");
    expect(r.hintEliminates).not.toBe(r.correctIndex);
  });

  it("is a no-op when already in position", () => {
    expect(rotateTo(base, 0)).toEqual(base);
  });

  it("evens out a bank that is all one answer", () => {
    const skewed = Array.from({ length: 40 }, () => ({ ...base }));
    expect(positionHistogram(skewed)).toEqual([40, 0, 0, 0]);
    expect(positionHistogram(balancePositions(skewed))).toEqual([10, 10, 10, 10]);
  });

  it("never lets the hint point at the answer after rotation", () => {
    for (let target = 0; target < 4; target++) {
      const r = rotateTo(base, target);
      expect(r.hintEliminates).not.toBe(r.correctIndex);
    }
  });
});
