/**
 * Prompt construction for content generation.
 *
 * Two things here matter more than the wording:
 *
 * 1. Diversity pressure. Left alone, a model asked for "10 context-clue items" fifty times
 *    produces fifty variations of the same question. Every request gets a topic seed and a
 *    list of stems already in the bank to avoid.
 * 2. Distractor quality. Bad distractors are the single most common flaw in generated
 *    items — obviously-wrong options mean he can score well without reading. So the prompt
 *    demands each distractor encode a *specific plausible misunderstanding*, and the
 *    rationale has to name it.
 */

import type { SkillDef } from "../../src/content/skills";

const BAND_DESCRIPTIONS: Record<number, string> = {
  2: "a reader just starting to decode independently — very common words, short simple sentences",
  3: "an early-elementary reader — everyday vocabulary, one idea per sentence",
  4: "a mid-elementary reader — familiar vocabulary, occasional compound sentences",
  5: "an upper-elementary reader — some academic vocabulary, multi-clause sentences",
  6: "a middle-school reader — academic vocabulary, moderate sentence complexity",
  7: "a confident middle-school reader — abstract vocabulary, varied sentence structure",
  8: "a strong middle-school reader — dense academic prose, nuanced distinctions",
};

export const SYSTEM_PROMPT = `You write assessment items for a reading game played by middle-school students who read below grade level.

Two rules govern everything you write:

1. READING LEVEL IS NOT SUBJECT MATTER. You will be asked for text at an elementary reading level. The reader is 13 years old. Write simply about things a 13-year-old finds interesting — never about things a 9-year-old finds interesting. No talking animals, no "Timmy learns a lesson," no cartoon whimsy. Simple words, real subjects.

2. DISTRACTORS ARE THE ASSESSMENT. A wrong option that nobody would pick teaches nothing and lets a student score well by elimination. Every distractor must be what a student would actually choose if they held one specific misunderstanding. State that misunderstanding in the rationale.

Additional requirements:
- Exactly one option is defensibly correct. If two could be argued, rewrite the item.
- The correct answer must not be the longest or most detailed option. Vary its position.
- \`teach\` is a nudge toward the thinking, never the answer itself. One sentence.
- \`hintEliminates\` names the weakest distractor — the one safe to remove without giving it away.
- No trick questions, no negation puzzles ("which is NOT..."), no "all of the above".
- Rationales must not open with "Correct", "Right", "Wrong" or "Incorrect". The interface already labels which option was the answer, so restating it reads as a stutter. Go straight to the reasoning.`;

export interface ItemRequestSpec {
  skill: SkillDef;
  band: number;
  count: number;
  topic: string;
  avoidStems: string[];
}

export function buildItemPrompt(spec: ItemRequestSpec): string {
  const { skill, band, count, topic, avoidStems } = spec;

  const avoid =
    avoidStems.length > 0
      ? `\n\nThe bank already contains these stems. Write items that are genuinely different in structure and content, not paraphrases:\n${avoidStems.map((s) => `- ${s}`).join("\n")}`
      : "";

  return `Write ${count} multiple-choice items for this skill:

Skill: ${skill.name} (${skill.code})
What it tests: ${skill.blurb}
Reading level: ${BAND_DESCRIPTIONS[band] ?? BAND_DESCRIPTIONS[5]}
Subject matter to draw on: ${topic}

Each item must be answerable from the item itself — no outside knowledge about ${topic} required. The topic supplies the flavor and the sentences, not the difficulty.${avoid}`;
}

export interface PassageRequestSpec {
  band: number;
  topic: string;
  wordCount: number;
}

export function buildPassagePrompt(spec: PassageRequestSpec): string {
  return `Write one nonfiction passage of about ${spec.wordCount} words.

Subject: ${spec.topic}
Reading level: ${BAND_DESCRIPTIONS[spec.band] ?? BAND_DESCRIPTIONS[5]}

Requirements:
- Genuinely interesting to a 13-year-old. Concrete details, real stakes, specific numbers and names.
- Written at the stated reading level: short common words, controlled sentence length.
- Do NOT write short choppy fragments to hit the reading level. Sentences should flow. (We measure with both Flesch-Kincaid and Gunning Fog, so choppy-but-dense text fails.)
- Self-contained: a reader with no background knowledge can follow it.
- It must support inference questions — include detail that implies things it never states outright.
- No moral, no lesson, no summary sentence telling the reader what to think.`;
}

export const PASSAGE_QUESTION_SYSTEM = `${SYSTEM_PROMPT}

You are now writing items about a specific passage. Additional rules:
- Every answer must be derivable from the passage alone. No outside knowledge.
- Do not quote so much of the passage in the stem that reading it becomes unnecessary.
- Spread the items across the passage, not all from the first paragraph.`;

export function buildPassageQuestionPrompt(
  passage: string,
  title: string,
  skills: SkillDef[],
  band: number,
  count: number,
): string {
  return `Write ${count} multiple-choice items about the passage below.

Distribute them across these skills, roughly evenly:
${skills.map((s) => `- ${s.code}: ${s.name} — ${s.blurb}`).join("\n")}

Reading level for the QUESTIONS (the passage is fixed): ${BAND_DESCRIPTIONS[band] ?? BAND_DESCRIPTIONS[5]}

Set each item's \`skillCode\` to the skill it tests.

PASSAGE — "${title}"
"""
${passage}
"""`;
}
