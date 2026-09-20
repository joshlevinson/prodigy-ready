/**
 * The skill taxonomy — the spine of the system.
 *
 * Content generation targets these codes, the adaptive engine tracks a separate ability
 * estimate per code, and the parent dashboard reports per code. Adding a skill here and
 * re-running the generator is the whole process for expanding coverage.
 *
 * `targetBand` is the grade band a skill is normally *introduced* at, and seeds the
 * difficulty of items generated for it. It is never shown to the player.
 */

export type Domain = "vocab" | "comprehension" | "grammar" | "inference";

export interface SkillDef {
  code: string;
  domain: Domain;
  name: string;
  blurb: string;
  targetBand: number;
  /** Bands to generate items for. A skill is practiced well below and above where it's taught. */
  bands: number[];
}

export const DOMAIN_LABELS: Record<Domain, string> = {
  vocab: "Word Craft",
  comprehension: "Deep Reading",
  grammar: "Sentence Forge",
  inference: "Hidden Meaning",
};

export const SKILLS: SkillDef[] = [
  // ---- Vocabulary & morphology -------------------------------------------------
  {
    code: "vocab.context-clues",
    domain: "vocab",
    name: "Context Clues",
    blurb: "Work out an unfamiliar word from the sentence around it.",
    targetBand: 4,
    bands: [2, 3, 4, 5, 6, 7, 8],
  },
  {
    code: "vocab.prefixes",
    domain: "vocab",
    name: "Prefixes",
    blurb: "How a word's front end changes its meaning.",
    targetBand: 4,
    bands: [2, 3, 4, 5, 6, 7],
  },
  {
    code: "vocab.suffixes",
    domain: "vocab",
    name: "Suffixes",
    blurb: "How endings change a word's job in a sentence.",
    targetBand: 4,
    bands: [2, 3, 4, 5, 6, 7],
  },
  {
    code: "vocab.roots",
    domain: "vocab",
    name: "Greek & Latin Roots",
    blurb: "Decode whole families of words from a shared root.",
    targetBand: 5,
    bands: [4, 5, 6, 7, 8],
  },
  {
    code: "vocab.multiple-meaning",
    domain: "vocab",
    name: "Multiple Meanings",
    blurb: "Pick which meaning of a common word the sentence needs.",
    targetBand: 4,
    bands: [2, 3, 4, 5, 6, 7],
  },
  {
    code: "vocab.connotation",
    domain: "vocab",
    name: "Shades of Meaning",
    blurb: "Tell near-synonyms apart by the feeling they carry.",
    targetBand: 6,
    bands: [5, 6, 7, 8],
  },
  {
    code: "vocab.academic",
    domain: "vocab",
    name: "Academic Words",
    blurb: "The words that show up across every subject and textbook.",
    targetBand: 6,
    bands: [5, 6, 7, 8],
  },

  // ---- Reading comprehension (passage-linked) ----------------------------------
  {
    code: "comp.main-idea",
    domain: "comprehension",
    name: "Main Idea",
    blurb: "Name what a passage is actually about, not just what it mentions.",
    targetBand: 4,
    bands: [2, 3, 4, 5, 6, 7, 8],
  },
  {
    code: "comp.key-details",
    domain: "comprehension",
    name: "Key Details",
    blurb: "Find the line that answers the question.",
    targetBand: 3,
    bands: [2, 3, 4, 5, 6, 7],
  },
  {
    code: "comp.summarize",
    domain: "comprehension",
    name: "Summarizing",
    blurb: "Compress a passage without losing what mattered.",
    targetBand: 5,
    bands: [4, 5, 6, 7, 8],
  },
  {
    code: "comp.text-structure",
    domain: "comprehension",
    name: "Text Structure",
    blurb: "Spot how a writer organized the information.",
    targetBand: 6,
    bands: [5, 6, 7, 8],
  },
  {
    code: "comp.authors-purpose",
    domain: "comprehension",
    name: "Author's Purpose",
    blurb: "Work out why someone wrote this and who for.",
    targetBand: 5,
    bands: [4, 5, 6, 7, 8],
  },
  {
    code: "comp.cause-effect",
    domain: "comprehension",
    name: "Cause & Effect",
    blurb: "Trace what made what happen.",
    targetBand: 4,
    bands: [2, 3, 4, 5, 6, 7],
  },
  {
    code: "comp.compare-contrast",
    domain: "comprehension",
    name: "Compare & Contrast",
    blurb: "Hold two things side by side and see what differs.",
    targetBand: 5,
    bands: [4, 5, 6, 7, 8],
  },
  {
    code: "comp.cite-evidence",
    domain: "comprehension",
    name: "Citing Evidence",
    blurb: "Back a claim with the exact line that proves it.",
    targetBand: 6,
    bands: [5, 6, 7, 8],
  },

  // ---- Grammar & conventions ---------------------------------------------------
  {
    code: "gram.subject-verb",
    domain: "grammar",
    name: "Subject-Verb Agreement",
    blurb: "Make the verb match who's doing it.",
    targetBand: 4,
    bands: [2, 3, 4, 5, 6, 7],
  },
  {
    code: "gram.pronouns",
    domain: "grammar",
    name: "Pronoun Clarity",
    blurb: "Keep it obvious who 'they' and 'it' refer to.",
    targetBand: 5,
    bands: [4, 5, 6, 7, 8],
  },
  {
    code: "gram.tense",
    domain: "grammar",
    name: "Verb Tense",
    blurb: "Stay in one time unless you mean to move.",
    targetBand: 4,
    bands: [2, 3, 4, 5, 6, 7],
  },
  {
    code: "gram.fragments-runons",
    domain: "grammar",
    name: "Fragments & Run-ons",
    blurb: "Tell a whole sentence from half of one, or three jammed together.",
    targetBand: 5,
    bands: [4, 5, 6, 7, 8],
  },
  {
    code: "gram.commas",
    domain: "grammar",
    name: "Commas",
    blurb: "Where a reader needs to pause, and where they don't.",
    targetBand: 5,
    bands: [4, 5, 6, 7, 8],
  },
  {
    code: "gram.apostrophes",
    domain: "grammar",
    name: "Apostrophes",
    blurb: "Possession versus contraction, settled for good.",
    targetBand: 4,
    bands: [2, 3, 4, 5, 6, 7],
  },
  {
    code: "gram.confused-words",
    domain: "grammar",
    name: "Commonly Confused Words",
    blurb: "their/there/they're, affect/effect, and the rest of the traps.",
    targetBand: 4,
    bands: [2, 3, 4, 5, 6, 7, 8],
  },

  // ---- Inference & figurative language ------------------------------------------
  {
    code: "inf.conclusions",
    domain: "inference",
    name: "Drawing Conclusions",
    blurb: "Work out what the text implies but never says.",
    targetBand: 5,
    bands: [4, 5, 6, 7, 8],
  },
  {
    code: "inf.motivation",
    domain: "inference",
    name: "Character Motivation",
    blurb: "Figure out why someone did what they did.",
    targetBand: 5,
    bands: [4, 5, 6, 7, 8],
  },
  {
    code: "inf.tone-mood",
    domain: "inference",
    name: "Tone & Mood",
    blurb: "Hear the writer's attitude underneath the words.",
    targetBand: 6,
    bands: [5, 6, 7, 8],
  },
  {
    code: "inf.figurative",
    domain: "inference",
    name: "Figurative Language",
    blurb: "Similes, metaphors, personification — and what they're doing there.",
    targetBand: 5,
    bands: [4, 5, 6, 7, 8],
  },
  {
    code: "inf.idioms",
    domain: "inference",
    name: "Idioms",
    blurb: "Phrases that mean nothing like what they say.",
    targetBand: 4,
    bands: [2, 3, 4, 5, 6, 7],
  },
  {
    code: "inf.predict",
    domain: "inference",
    name: "Making Predictions",
    blurb: "Use what's on the page to call what happens next.",
    targetBand: 4,
    bands: [2, 3, 4, 5, 6, 7],
  },
];

export const SKILL_BY_CODE = new Map(SKILLS.map((s) => [s.code, s]));

/** Skills whose items must be attached to a passage (they're dungeon content). */
export const PASSAGE_DOMAINS: ReadonlySet<Domain> = new Set(["comprehension"]);

export function isPassageSkill(code: string): boolean {
  const s = SKILL_BY_CODE.get(code);
  return s ? PASSAGE_DOMAINS.has(s.domain) : false;
}
