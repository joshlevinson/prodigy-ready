/**
 * Mechanical item checks — everything detectable without calling a model.
 *
 * These run first because they're free and they catch the flaws that make a question
 * answerable without reading it. The expensive blind-judge pass only sees what survives.
 */

import type { Mcq4 } from "../../src/content/itemSchema";

export interface CheckFailure {
  code: string;
  detail: string;
}

const BANNED_STEM_PATTERNS: Array<[RegExp, string]> = [
  [/\ball of the above\b/i, "all-of-the-above"],
  [/\bnone of the above\b/i, "none-of-the-above"],
  [/\bNOT\b/, "negation-stem"],
  [/\bEXCEPT\b/, "negation-stem"],
];

/** Correct answer noticeably longer than every distractor = answerable by length alone. */
const LENGTH_TELL_RATIO = 1.6;

/**
 * Strip artifacts a model leaked into a string value.
 *
 * Small models constrained to a JSON schema sometimes emit the closing punctuation of the
 * structure INTO the last string — output arrived ending `...idea of scarcity."],`. It
 * parses fine and would have been shown to him verbatim.
 */
export function sanitizeText(text: string): string {
  return text
    .replace(/["\u201d\u2019]?\s*[\]\}],?\s*$/u, "")
    .replace(/\\n/g, " ")
    .trim();
}

export function sanitizeItem(item: Mcq4): Mcq4 {
  return {
    ...item,
    stem: sanitizeText(item.stem),
    teach: sanitizeText(item.teach),
    options: item.options.map(sanitizeText) as Mcq4["options"],
    rationales: item.rationales.map(sanitizeText) as Mcq4["rationales"],
  };
}

/** "A. answer" / "B) answer" / "1. answer" — the interface supplies the label. */
const OPTION_LABEL = /^\s*(?:[A-Da-d]\s*[.)\]:]|\d\s*[.)\]:])\s+/;

export function checkItem(item: Mcq4): CheckFailure[] {
  const failures: CheckFailure[] = [];

  // --- defects seen from a small local model -------------------------------------------
  if (!item.stem.trim().endsWith("?")) {
    failures.push({
      code: "no-question",
      detail: "stem never actually asks anything, so there is nothing to answer",
    });
  }

  item.options.forEach((opt, i) => {
    if (OPTION_LABEL.test(opt)) {
      failures.push({ code: "labelled-option", detail: `option ${i} carries its own letter label` });
    }
  });

  for (const [label, text] of [
    ["stem", item.stem],
    ["teach", item.teach],
    ...item.options.map((o, i) => [`option ${i}`, o] as const),
    ...item.rationales.map((r, i) => [`rationale ${i}`, r] as const),
  ] as Array<[string, string]>) {
    if (/["\u201d]\s*[\]\}]/u.test(text)) {
      failures.push({ code: "json-leak", detail: `${label} contains JSON punctuation` });
    }
  }

  item.rationales.forEach((r, i) => {
    if (/\b(option|choice)\s+[A-D1-4]\b/i.test(r)) {
      failures.push({
        code: "rationale-by-letter",
        detail: `rationale ${i} refers to an option by letter, which breaks once positions are rebalanced`,
      });
    }
  });

  for (const [pattern, code] of BANNED_STEM_PATTERNS) {
    if (pattern.test(item.stem)) {
      failures.push({ code, detail: `stem matches ${pattern}` });
    }
  }

  for (const [, code] of BANNED_STEM_PATTERNS) {
    if (item.options.some((o) => /\b(all|none) of the above\b/i.test(o))) {
      failures.push({ code, detail: "option is all/none of the above" });
      break;
    }
  }

  const correct = item.options[item.correctIndex];
  const distractors = item.options.filter((_, i) => i !== item.correctIndex);
  const longestDistractor = Math.max(...distractors.map((d) => d.length));

  if (correct.length > longestDistractor * LENGTH_TELL_RATIO) {
    failures.push({
      code: "length-tell",
      detail: `correct option is ${correct.length} chars vs longest distractor ${longestDistractor}`,
    });
  }

  // A rationale that just restates the option teaches nothing.
  item.rationales.forEach((r, i) => {
    if (r.trim().toLowerCase() === item.options[i].trim().toLowerCase()) {
      failures.push({ code: "empty-rationale", detail: `rationale ${i} restates the option` });
    }
  });

  if (item.teach.toLowerCase().includes(correct.toLowerCase()) && correct.length > 12) {
    failures.push({ code: "teach-gives-answer", detail: "teach line contains the correct option" });
  }

  return failures;
}

// ---- Near-duplicate detection --------------------------------------------------------

function normalize(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
}

export function trigrams(s: string): Set<string> {
  const n = normalize(s);
  const out = new Set<string>();
  for (let i = 0; i + 3 <= n.length; i++) out.add(n.slice(i, i + 3));
  return out;
}

export function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 && b.size === 0) return 1;
  let intersection = 0;
  for (const x of a) if (b.has(x)) intersection++;
  return intersection / (a.size + b.size - intersection);
}

/** Above this, two stems are the same question wearing a different hat. */
export const DUPLICATE_THRESHOLD = 0.75;

/**
 * Returns the indices of items that duplicate an earlier one. Keeps the first occurrence.
 * Compared within a skill only — "what does the prefix mean" is *supposed* to recur across
 * different skills.
 */
export function findDuplicates(items: Array<{ skillCode: string; stem: string }>): Set<number> {
  const dupes = new Set<number>();
  const seen = new Map<string, Array<{ index: number; grams: Set<string> }>>();

  items.forEach((item, index) => {
    const grams = trigrams(item.stem);
    const bucket = seen.get(item.skillCode) ?? [];

    for (const prior of bucket) {
      if (jaccard(grams, prior.grams) >= DUPLICATE_THRESHOLD) {
        dupes.add(index);
        return;
      }
    }

    bucket.push({ index, grams });
    seen.set(item.skillCode, bucket);
  });

  return dupes;
}

// ---- Answer-position balance ---------------------------------------------------------

/**
 * Rotate an item's options so the correct answer lands at `target`, carrying the rationales
 * and the hint index with it.
 *
 * Generated banks skew hard toward one or two answer positions, and a kid will find that
 * pattern long before he finds the reading strategy. Cheaper to rebalance than to reject.
 */
export function rotateTo(item: Mcq4, target: number): Mcq4 {
  const order = [0, 1, 2, 3];
  const shift = (target - item.correctIndex + 4) % 4;
  const rotated = order.map((i) => order[(i - shift + 4) % 4]);

  return {
    ...item,
    options: rotated.map((i) => item.options[i]),
    rationales: rotated.map((i) => item.rationales[i]),
    correctIndex: target,
    hintEliminates: rotated.indexOf(item.hintEliminates),
  };
}

/** Even out the answer-key distribution across a set of items, deterministically. */
export function balancePositions(items: Mcq4[]): Mcq4[] {
  return items.map((item, i) => rotateTo(item, i % 4));
}

export function positionHistogram(items: Mcq4[]): number[] {
  const counts = [0, 0, 0, 0];
  for (const it of items) counts[it.correctIndex]++;
  return counts;
}
