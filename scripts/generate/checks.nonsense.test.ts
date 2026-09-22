import { describe, it, expect } from "vitest";
import { checkItem } from "./checks";
import type { Mcq4 } from "../../src/content/itemSchema";

const base: Mcq4 = {
  type: "mcq4",
  stem: "placeholder?",
  options: ["alpha", "beta", "gamma", "delta"],
  correctIndex: 0,
  teach: "Think about the sentence you were given.",
  rationales: ["because a", "because b", "because c", "because d"],
  hintEliminates: 1,
};

const codes = (stem: string) => checkItem({ ...base, stem }).map((f) => f.code);

describe("the word an item asks about", () => {
  it("rejects a target that never appears in the sentence", () => {
    // The item that shipped and was caught by a thirteen-year-old.
    expect(
      codes(
        "When search dogs smell something, they usually start by looking for it. " +
          "What does the prefix 're-' mean in 're-smell'?",
      ),
    ).toContain("target-not-in-context");
  });

  it("accepts a target that is there", () => {
    expect(
      codes("Search dogs use their sense of smell to find people. What does 'smell' mean here?"),
    ).not.toContain("target-not-in-context");
  });

  it("matches across an affix hyphen", () => {
    expect(
      codes("The rope was unbroken after the storm. What does 'un-' mean in 'unbroken'?"),
    ).not.toContain("target-not-in-context");
  });

  it("ignores an affix too short to look up", () => {
    // "re-" alone is two letters; it is the compound that has to be present.
    expect(
      codes("She had to redo the whole page. What does 're' mean in 'redo'?"),
    ).not.toContain("target-not-in-context");
  });

  it("leaves alone a context that defines the rule and asks you to apply it", () => {
    // From the hand-authored bank, which is the quality bar — an early version of this
    // check rejected it. The sentence supplies the root, so a new word is the POINT.
    expect(
      codes('"Spect" means to look. Using that, what does a "circumspect" person most likely do?'),
    ).not.toContain("target-not-in-context");
  });

  it("still rejects a narrative sentence that neither contains nor explains the word", () => {
    expect(
      codes(
        "Search dogs help people find lost pets. What does the prefix 're-' mean in 're-locate'?",
      ),
    ).toContain("target-not-in-context");
  });

  it("says nothing about an item with no example sentence", () => {
    expect(codes("What does the prefix 'pre-' usually mean?")).not.toContain(
      "target-not-in-context",
    );
  });
});

describe("a sentence that hands over the answer", () => {
  it("rejects defining the word and then asking what it means", () => {
    // Shipped, and not something any check caught: the sentence STATES the definition, so
    // the question is a copying exercise rather than an inference.
    expect(
      codes(
        "A college team's donation from a big company is called a 'sponsorship'. " +
          "What does 'sponsorship' mean here?",
      ),
    ).toContain("definition-in-stem");
  });

  it("accepts a sentence that implies the meaning instead of stating it", () => {
    // This is what a context item is supposed to look like — the reader infers.
    expect(
      codes("The hikers were famished after walking all day. What does 'famished' mean here?"),
    ).not.toContain("definition-in-stem");
  });

  it("accepts defining one word and asking about another", () => {
    // The good version: supply a rule, ask the reader to apply it to something new.
    expect(
      codes('"Spect" means to look. Using that, what does a "circumspect" person most likely do?'),
    ).not.toContain("definition-in-stem");
  });

  it("catches the other phrasings of the same trick", () => {
    expect(
      codes("A long dry spell is known as a 'drought'. What does 'drought' mean here?"),
    ).toContain("definition-in-stem");
    expect(
      codes("'Arid' means very dry. What does 'arid' mean in this sentence?"),
    ).toContain("definition-in-stem");
  });
});

describe("circular examples", () => {
  it("rejects a root offered as an example of itself", () => {
    expect(
      codes('The root "gust" appears in "gustatory" and "gust". What does it most likely mean?'),
    ).toContain("circular-example");
  });

  it("accepts genuine examples", () => {
    expect(
      codes('The root "port" appears in "transport" and "portable". What does it mean?'),
    ).not.toContain("circular-example");
  });

  it("does not mistake the ordinary shape of a vocabulary item for circularity", () => {
    // Naming the word in the sentence and asking about it again is the whole format.
    // Flagging this rejected sixty perfectly good items on the first pass.
    expect(
      codes(
        "A college team's donation from a big company is called a 'sponsorship'. " +
          "What does 'sponsorship' mean here?",
      ),
    ).not.toContain("circular-example");
  });
});

describe("contrast items", () => {
  it("leaves alone a question comparing several spellings", () => {
    // "how does X differ from Y" is comparing forms, not reading one in context, so none
    // of them need to appear in the sentence.
    expect(
      codes(
        "The team plays better at home. How does 'they're' differ from 'their' and 'there'?",
      ),
    ).not.toContain("target-not-in-context");
  });
});
