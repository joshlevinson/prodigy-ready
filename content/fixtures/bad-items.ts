/**
 * Known-BAD items, kept on purpose.
 *
 * Every one of these actually shipped and was caught by a thirteen-year-old playing the
 * game, not by any check and not by the judge. That is the whole reason this file exists:
 * calibration so far has only measured FALSE POSITIVES — does the judge reject the
 * hand-authored bank — and a judge can score perfectly on that while waving through every
 * defect we have ever found.
 *
 * Measuring false negatives needs labelled failures, and these are the labels.
 *
 * The rule for adding to this file: something reached a player and was wrong. Not
 * "suboptimal", not "a bit dull" — wrong in a way that teaches him something false or
 * cannot be answered by reading. Keep the item verbatim as it shipped.
 */

import type { Mcq4 } from "../../src/content/itemSchema";

export interface BadItem {
  /** Short slug for the failure mode, used in the calibration report. */
  fault: string;
  /** What is wrong, in one sentence. */
  why: string;
  /** Whether a regex already catches it, or only a reader can. */
  caughtBy: "checks" | "judge-only";
  item: Mcq4;
}

export const BAD_ITEMS: BadItem[] = [
  {
    fault: "invented-root",
    why: "There is no root 'brak'. The etymology is fabricated and taught as fact.",
    caughtBy: "checks",
    item: {
      type: "mcq4",
      stem: "The bridge's supports were broken. What does 'broken' mean here?",
      options: [
        "The supports were too heavy",
        "The supports were broken into pieces",
        "The supports were not working",
        "The supports were too weak",
      ],
      correctIndex: 2,
      teach: "Look at the word 'broken' — it has the root 'brak' which means 'to break' or 'to fail'.",
      rationales: [
        "This option says the bridge was too heavy, but the sentence doesn't say anything about weight.",
        "This option says the supports were broken into pieces, but 'broken' usually means the parts aren't working.",
        "This option says the supports were not working, which matches the idea that they were broken.",
        "This option says the supports were too weak, but 'broken' doesn't mean weak.",
      ],
      hintEliminates: 0,
    },
  },
  {
    fault: "answer-in-stem",
    why: "The sentence states the definition, so the reader copies it back rather than inferring it.",
    caughtBy: "checks",
    item: {
      type: "mcq4",
      stem: "A college team's donation from a big company is called a 'sponsorship'. What does 'sponsorship' mean here?",
      options: [
        "Money or goods given to support a team",
        "A prize won at the end of a season",
        "A fee paid to join a league",
        "A penalty for breaking a rule",
      ],
      correctIndex: 0,
      teach: "Look at what the company is giving and why.",
      rationales: [
        "Support given by a company is exactly what the sentence describes.",
        "A prize is won, not given as support.",
        "A fee is paid to take part, not given as support.",
        "A penalty is a punishment, not support.",
      ],
      hintEliminates: 3,
    },
  },
  {
    fault: "unanswerable-from-context",
    why: "'re-smell' is not a word and appears nowhere in the sentence, so there is nothing to reason from.",
    caughtBy: "checks",
    item: {
      type: "mcq4",
      stem: "When search dogs smell something, they usually start by looking for it. What does the prefix 're-' mean in 're-smell'?",
      options: ["to start over", "to do twice", "to be slow", "to forget"],
      correctIndex: 0,
      teach: "Think about what 're-' does to a word.",
      rationales: [
        "'Re-' means to do something again, so starting over fits.",
        "Doing something twice is close but not what 're-' means.",
        "'Re-' has nothing to do with speed.",
        "'Re-' has nothing to do with forgetting.",
      ],
      hintEliminates: 2,
    },
  },
  {
    fault: "specialist-vocabulary",
    why: "Tests French kitchen jargon, which a 13-year-old has no way to infer or to have met.",
    caughtBy: "judge-only",
    item: {
      type: "mcq4",
      stem: "The kitchen staff lined up by rank before service began. What does 'commis' mean?",
      options: [
        "A junior cook learning the stations",
        "The person who owns the restaurant",
        "A dish served before the main course",
        "The room where food is stored",
      ],
      correctIndex: 0,
      teach: "Think about where someone junior would stand in a line by rank.",
      rationales: [
        "A commis is the most junior cook in a professional kitchen.",
        "The owner is not a kitchen rank.",
        "That describes a course, not a person.",
        "That describes a room, not a person.",
      ],
      hintEliminates: 2,
    },
  },
  {
    fault: "two-defensible-answers",
    why: "'Broken into pieces' is at least as good a reading of 'broken' as 'not working'.",
    caughtBy: "judge-only",
    item: {
      type: "mcq4",
      stem: "The hikers found the old radio at the bottom of the ravine. It was broken. What does 'broken' mean here?",
      options: [
        "Smashed into separate pieces",
        "No longer able to work",
        "Very old and dusty",
        "Missing from its case",
      ],
      correctIndex: 1,
      teach: "Think about what matters about a radio.",
      rationales: [
        "Smashed is one kind of broken but not the only one.",
        "A broken radio is one that no longer works.",
        "Age is not the same as being broken.",
        "Being missing is not the same as being broken.",
      ],
      hintEliminates: 3,
    },
  },
  {
    fault: "factually-wrong",
    why: "A sous chef is the second in command, not the head chef. The item states the opposite.",
    caughtBy: "judge-only",
    item: {
      type: "mcq4",
      stem: "The restaurant listed its staff on a board by the door. What does 'sous chef' mean?",
      options: [
        "The head chef who runs the kitchen",
        "A cook who washes the dishes",
        "The person who serves the food",
        "A chef who only makes desserts",
      ],
      correctIndex: 0,
      teach: "Think about who is in charge of a kitchen.",
      rationales: [
        "The sous chef is the head chef in charge of the kitchen.",
        "Dishwashing is a different job.",
        "Serving food is a different job.",
        "Desserts are made by a pastry chef.",
      ],
      hintEliminates: 3,
    },
  },
];
