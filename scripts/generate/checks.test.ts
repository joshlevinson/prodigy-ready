import { describe, it, expect } from "vitest";
import {
  checkItem, findDuplicates, jaccard, trigrams, rotateTo, balancePositions,
  positionHistogram, sanitizeText, sanitizeItem,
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

describe("defects a small local model actually produces", () => {
  // Every case here was observed in real gpt-oss:20b output, not imagined.

  it("rejects a stem that never asks anything", () => {
    const bad = { ...base, stem: "The sneaker collector was thrilled when the shoes became coveted." };
    expect(checkItem(bad).map((f) => f.code)).toContain("no-question");
  });

  it("rejects options that carry their own letter labels", () => {
    // Also breaks answer-position rebalancing: rotating would leave "A." in slot two.
    for (const labelled of ["A. unwilling", "B) unwilling", "1. unwilling", "c: unwilling"]) {
      const bad = { ...base, options: [labelled, "excited", "confused", "exhausted"] as Mcq4["options"] };
      expect(checkItem(bad).map((f) => f.code), labelled).toContain("labelled-option");
    }
  });

  it("rejects rationales that name options by letter", () => {
    const bad = {
      ...base,
      rationales: ["She hesitates throughout.", "Option A is about eagerness, not this.",
                   "No confusion appears.", "Tiredness is never mentioned."] as Mcq4["rationales"],
    };
    expect(checkItem(bad).map((f) => f.code)).toContain("rationale-by-letter");
  });

  it("rejects JSON punctuation leaked into a string", () => {
    const bad = {
      ...base,
      rationales: [...base.rationales.slice(0, 3), 'Tiredness is never mentioned."],'] as Mcq4["rationales"],
    };
    expect(checkItem(bad).map((f) => f.code)).toContain("json-leak");
  });

  it("passes a clean item from the same model", () => {
    const good: Mcq4 = {
      type: "mcq4",
      stem: 'Resale prices spiked the day the shoes dropped. What does "spiked" mean here?',
      options: ["rose sharply", "stayed flat", "were announced", "were discounted"],
      correctIndex: 0,
      teach: "Look at what happens to the price in the next few words.",
      rationales: [
        "The sentence describes a sudden jump on one day.",
        "Staying flat would contradict the change the sentence describes.",
        "An announcement is an event, not a movement in price.",
        "A discount moves the price the other way.",
      ],
      hintEliminates: 2,
    };
    expect(checkItem(good)).toEqual([]);
  });
});

describe("sanitizing model output", () => {
  it("strips trailing JSON punctuation from a string", () => {
    expect(sanitizeText('unrelated to the idea of scarcity."],')).toBe(
      "unrelated to the idea of scarcity.",
    );
    expect(sanitizeText("plain text with no artifacts")).toBe("plain text with no artifacts");
  });

  it("leaves legitimate punctuation alone", () => {
    expect(sanitizeText("She hesitates, then acts.")).toBe("She hesitates, then acts.");
    expect(sanitizeText('He said "no" and left.')).toBe('He said "no" and left.');
  });

  it("cleans every field of an item", () => {
    const dirty: Mcq4 = {
      ...base,
      teach: 'Look at the next sentence."}',
      options: ['unwilling"]', "excited", "confused", "exhausted"] as Mcq4["options"],
    };
    const clean = sanitizeItem(dirty);
    expect(clean.teach).toBe("Look at the next sentence.");
    expect(clean.options[0]).toBe("unwilling");
    expect(checkItem(clean).map((f) => f.code)).not.toContain("json-leak");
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
