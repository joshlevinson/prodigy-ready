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

/**
 * The system prompt.
 *
 * Written explicitly and mechanically because it has to work on a 20B local model, not
 * just on Claude. Every rule below corresponds to a defect actually observed in generated
 * output: letter-labelled options, rationales misaligned with the options they explain,
 * stems that never ask a question, and `teach` lines that hand over the answer.
 *
 * Being this explicit costs a strong model nothing and is the difference between usable
 * and unusable output from a small one.
 */
export const SYSTEM_PROMPT = `You write multiple-choice reading questions for a 13-year-old who reads below grade level.

THE SENTENCE MUST CARRY A CLUE. A context question works because the sentence lets a
reader who does NOT know the word work out what it means. "The bridge's supports were
broken. What does 'broken' mean here?" fails: the sentence only uses the word, so there is
nothing to reason from and the reader is just being asked whether he already knew it. Put
the clue in: "The bridge's supports gave way one by one until the deck sagged into the
river." Now 'broken' can be worked out.

EXACTLY ONE OPTION MAY BE DEFENSIBLE. If two could be argued from the sentence, the
sentence is not doing enough work — add the detail that rules the other one out. Watch this
with words that have several ordinary meanings: for "broken", both "smashed into pieces"
and "no longer working" are real readings, so the sentence must make clear which one is
meant before either can be the answer.

NEVER INVENT A WORD ORIGIN. Do not name a root, prefix or suffix unless it genuinely
exists and genuinely appears in the word. "The root 'brak'" is not a thing, and a student
cannot tell that it is made up — he will simply learn something false. If you are not
certain of an etymology, do not mention one; teach from the sentence instead.

THE TOPIC IS THE HOOK; THE VOCABULARY MUST STAY GENERAL. A topic like professional
kitchens is there to make the reading worth doing — it is NOT permission to test the words
that only people in that job know. "What does 'commis' mean?" and "what does 'sous chef'
mean?" test whether he has worked in a restaurant. The word you ask about must be one a
13-year-old could reasonably meet somewhere else: test "hierarchy", "station", "prepare" —
not the jargon. Specialist terms may appear IN the sentence as colour; they must never be
the thing being asked about.

NEVER define the word you are about to ask about. "A donation from a company is called a
'sponsorship'. What does 'sponsorship' mean?" is not a question — the sentence hands over
the answer and the reader only has to copy it back. The sentence must IMPLY the meaning so
the reader has to work it out: "The hikers were famished after walking all day." Defining
one word and asking about a DIFFERENT one is fine, and is how root and affix items should
work.

FORMAT RULES — mechanical and absolute:
1. "options" contains ONLY answer text. Never write "A.", "B)", "1." or any label. The interface adds those.
2. "rationales" has exactly 4 entries, INDEX-ALIGNED with "options": rationales[0] explains options[0], rationales[1] explains options[1], and so on. Explaining the wrong option at the wrong index is the worst error you can make here — the student is shown an explanation for an answer they did not pick.
3. Rationales must never say "Option A" or "the first choice". Explain the answer itself.
4. "correctIndex" is the index of the correct entry. The rationale at that index says why it is RIGHT; every other rationale says why that one is WRONG.
5. "stem" is context and then a QUESTION ending in "?". Name exactly what is being asked about.
   GOOD: 'Resale prices spiked the day the shoes dropped. What does "spiked" mean here?'
   BAD:  'Resale prices spiked the day the shoes dropped.'  <- no question, unusable
6. "hintEliminates" is the index of the weakest wrong answer. It must never equal correctIndex.
7. "teach" is a NUDGE, not the answer. Point at where to look or what to notice. It must not contain the correct answer or define the target word.
   GOOD: "Look at what happens to the price in the next few words."
   BAD:  "Spiked means rose sharply."  <- hands over the answer
8. Output ONLY the JSON object. Never write JSON punctuation inside a string value.

CONTENT RULES:
- READING LEVEL IS NOT SUBJECT MATTER. You will be asked for text at an elementary reading level; the reader is 13. Write simply about things a 13-year-old finds interesting. No talking animals, no "Timmy learns a lesson", no cartoon whimsy.
- Every wrong answer must be what a student would actually pick if they held one specific misunderstanding. Name that misunderstanding in its rationale.
- Exactly one answer is defensibly correct. If two could be argued, rewrite the item.
- The correct answer must not be the longest or most detailed option, and its position must vary.
- No trick questions, no "which is NOT", no "all of the above".
- Rationales must not open with "Correct", "Right", "Wrong" or "Incorrect" — the interface already says which was the answer.`;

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

  return `Write ${count} multiple-choice items for this skill.

EVERY ITEM MUST TEST A DIFFERENT WORD OR IDEA. Writing several items about the same term
with slightly different wording is the most common failure here — if two of your items
could be answered by knowing the same one thing, replace one of them.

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
  /**
   * Low bands need harder instructions, not the same ones said louder.
   *
   * Measured: informational passages at band 4 failed the readability gate five times out
   * of five, while band 6 passed four times in five. Nonfiction about science or history is
   * built from long words, and Gunning Fog — which counts them — is the index that fails.
   * This is also the content the struggling reader needs MOST, so the answer cannot be to
   * only write easy passages at hard levels.
   */
  const strict = spec.band <= 4
    ? `

THIS IS THE HARD PART OF THIS TASK. Band ${spec.band} is a very plain reading level:
- Almost every word must be one or two syllables. Aim for no more than two or three words
  of three-plus syllables in the WHOLE passage.
- You may name one technical thing (a "geologist", a "satellite"). Name it once, explain it
  in short words right there, then use a short nickname for it afterwards.
- Replace every long word you can: "found out" not "discovered", "very big" not "enormous",
  "job" not "occupation", "picked" not "selected", "so" not "therefore".
- Keep sentences to about 12 words, but write whole sentences — not fragments.
Write the passage, then reread it and replace any long word you let through.`
    : "";

  return `Write one nonfiction passage of about ${spec.wordCount} words.

Subject: ${spec.topic}
Reading level: ${BAND_DESCRIPTIONS[spec.band] ?? BAND_DESCRIPTIONS[5]}

Requirements:
- Genuinely interesting to a 13-year-old. Concrete details, real stakes, specific numbers and names.
- Written at the stated reading level: short common words, controlled sentence length.
- Do NOT write short choppy fragments to hit the reading level. Sentences should flow. (We measure with both Flesch-Kincaid and Gunning Fog, so choppy-but-dense text fails.)
- Gunning Fog counts words of three or more syllables, and it is the index that fails most
  often. Keep such words rare — well under one word in twenty. Prefer the short word every
  time: "watch" over "monitor", "build up" over "accumulate", "warning" over "indication".
  When a long word is genuinely the right one (a volcano does erupt), use it once and stay
  with short words around it.
- Self-contained: a reader with no background knowledge can follow it.
- It must support inference questions — include detail that implies things it never states outright.
- No moral, no lesson, no summary sentence telling the reader what to think.${strict}`;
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

// ---- reading encounters -------------------------------------------------------------------

/**
 * Encounters are the hardest thing in this file to get right, because the failure mode is
 * invisible to a model checking its own work: it writes a scene, writes three actions, and
 * every one of them is defensible. What makes an encounter WORK is that the scene contains
 * a specific detail which rules the others out — and a model left to itself writes mood
 * instead of evidence.
 *
 * So the prompt is built around the evidence rather than the story: name the detail first,
 * then write the scene that carries it.
 */
export const ENCOUNTER_SYSTEM = `You write short scenes for a reading game, played by a 13-year-old who reads below grade level.

A scene is NOT a question. The player reads it and then decides what to DO. One action is
right because of something the scene states plainly but never explains; the others are what
someone who skimmed would do.

The rules, all of which exist because breaking them makes the scene unsolvable or pointless:

1. The scene must contain a CONCRETE DETAIL that decides the answer — a physical fact, a
   number, something present or missing. "The snow is undisturbed for three metres." Not a
   mood, not a feeling, not an atmosphere.
2. The scene must NEVER state the conclusion. If it says "something is hiding above you",
   there is nothing left to work out.
3. Actions are things the player DOES: "look up", "cross at the ford", "leave quietly".
   Never "the tracks stopped" and never "the correct choice".
4. Wrong actions must be REASONABLE. They are what an inattentive reader would genuinely
   try, not jokes. If a wrong action is obviously silly the scene tests nothing.
5. Exactly one action is good.
6. The reveal explains the evidence in one or two sentences — what the detail meant. It is
   shown whatever the player picked, so it must teach rather than scold.
7. No death, no gore, no permanent loss. Worst case is a scrape and some wasted time.
8. 13-year-old appropriate and never babyish, whatever the reading level.`;

export interface EncounterRequestSpec {
  skill: SkillDef;
  band: number;
  topic: string;
  /** Scenes already written, so the model does not produce five sets of animal tracks. */
  avoidScenes: string[];
}

export function buildEncounterPrompt(spec: EncounterRequestSpec): string {
  const avoid = spec.avoidScenes.length
    ? `\n\nAlready written — do NOT write anything resembling these:\n${spec.avoidScenes
        .map((s) => `- ${s.slice(0, 90)}`)
        .join("\n")}`
    : "";

  return `Write one scene testing this reading skill: ${spec.skill.name} — ${spec.skill.blurb}

Setting: somewhere on a journey through wild country. Loosely: ${spec.topic}
Reading level: ${BAND_DESCRIPTIONS[spec.band] ?? BAND_DESCRIPTIONS[5]}

Work in this order:
1. Decide the concrete detail that gives the answer away to a careful reader.
2. Write 3-5 sentences of scene that state that detail plainly, among other true details,
   without ever drawing the conclusion.
3. Write 2 or 3 actions. Exactly one follows from the detail. The others are what a reader
   who missed it would reasonably do.
4. Write what happens for each action, in one or two sentences.
5. Write the reveal: what the detail meant.${avoid}`;
}
