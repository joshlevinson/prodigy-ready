/**
 * Readability scoring for generated passages.
 *
 * The whole hi-lo premise depends on measuring this, not trusting it: asking a model for
 * "4th grade reading level" gets you something in the neighborhood, not on the number.
 * Every passage is scored and anything more than a band off target is rejected.
 *
 * Two independent formulas, because each is gameable on its own. Flesch-Kincaid rewards
 * short sentences, so a wall of choppy fragments scores "easy" while being harder to read.
 * Gunning Fog counts polysyllabic words, which catches exactly that. A passage has to
 * satisfy both.
 */

const VOWEL_GROUP = /[aeiouy]+/g;

export function countSyllables(word: string): number {
  const w = word.toLowerCase().replace(/[^a-z]/g, "");
  if (w.length === 0) return 0;
  if (w.length <= 3) return 1;

  // Silent trailing 'e' ("make" = 1, not 2), but keep "-le" endings ("table" = 2).
  const trimmed = w.replace(/(?:[^l]e)$/, (m) => m[0]).replace(/ed$/, "");
  const groups = trimmed.match(VOWEL_GROUP);
  return Math.max(1, groups?.length ?? 1);
}

export interface TextStats {
  words: number;
  sentences: number;
  syllables: number;
  complexWords: number;
}

export function analyze(text: string): TextStats {
  const sentences = Math.max(1, (text.match(/[.!?]+(?:\s|$)/g) ?? []).length);
  const words = text.split(/\s+/).filter((w) => /[a-zA-Z]/.test(w));

  let syllables = 0;
  let complexWords = 0;

  for (const raw of words) {
    const s = countSyllables(raw);
    syllables += s;
    // Gunning Fog's "complex word": 3+ syllables, excluding easy inflected forms.
    if (s >= 3 && !/(?:es|ed|ing)$/i.test(raw)) complexWords++;
  }

  return { words: words.length, sentences, syllables, complexWords };
}

/** Flesch-Kincaid grade level. */
export function fleschKincaid(text: string): number {
  const { words, sentences, syllables } = analyze(text);
  if (words === 0) return 0;
  return 0.39 * (words / sentences) + 11.8 * (syllables / words) - 15.59;
}

/** Gunning Fog index, roughly a US grade level. */
export function gunningFog(text: string): number {
  const { words, sentences, complexWords } = analyze(text);
  if (words === 0) return 0;
  return 0.4 * (words / sentences + 100 * (complexWords / words));
}

export interface Readability {
  fk: number;
  fog: number;
  /** The number we judge against: the harsher of the two, rounded to one decimal. */
  grade: number;
  words: number;
}

export function score(text: string): Readability {
  const fk = fleschKincaid(text);
  const fog = gunningFog(text);
  return {
    fk: Math.round(fk * 10) / 10,
    fog: Math.round(fog * 10) / 10,
    // Take the harsher reading. Erring toward "this is too hard" is the safe direction
    // when the reader is already four years behind.
    grade: Math.round(Math.max(fk, fog) * 10) / 10,
    words: analyze(text).words,
  };
}

/** A passage may sit at most this far above the band it was generated for. */
export const GRADE_TOLERANCE = 1.0;

export function withinTarget(text: string, targetBand: number): boolean {
  const { grade } = score(text);
  return grade <= targetBand + GRADE_TOLERANCE && grade >= targetBand - 2;
}
