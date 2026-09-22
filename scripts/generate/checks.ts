/**
 * Mechanical item checks — everything detectable without calling a model.
 *
 * These run first because they're free and they catch the flaws that make a question
 * answerable without reading it. The expensive blind-judge pass only sees what survives.
 *
 * WHAT BELONGS HERE, AND WHAT DOES NOT. Every check in this file decides a question of
 * FACT: is the claimed root actually inside the word, does the target appear in the
 * sentence, does the stem state the definition it then asks for, did the model narrate the
 * prompt back. Those are provable, and a regex proves them.
 *
 * Questions of QUALITY do not belong here, and several attempts to force them in were
 * measured and thrown out:
 *
 *   - "does the good action follow from the scene" (vocabulary overlap) rejected four of
 *     the five hand-authored scenes
 *   - "is the reveal grounded" (same idea) put the best fixture at 0.18 and the average
 *     generated one at 0.27
 *   - "is the context rich enough to infer from" (word count) could not be cut anywhere:
 *     hand-authored contexts run 4-30 words and generated ones 4-61
 *
 * The pattern is consistent. Whether an item is any GOOD is a reading judgement, and the
 * leverage for that is in the prompt and the judge, not in another regex here. Adding a
 * check that throws away known-good content is worse than having no check.
 */

import type { Encounter, Mcq4 } from "../../src/content/itemSchema";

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

/**
 * The word an item asks about, and the sentence it gives you to work it out from.
 *
 * Nearly every vocabulary and decoding item has the same shape: a sentence, then a question
 * quoting one word from it. That structure is the whole method — you work out the word from
 * the context you were given — so it is also mechanically checkable.
 */
function contextAndTarget(stem: string): { context: string; targets: string[] } {
  const trimmed = stem.trim();
  // The question is the last sentence; everything before it is the context to reason from.
  const split = trimmed.lastIndexOf(". ");
  const context = split > 0 ? trimmed.slice(0, split + 1) : "";
  const question = split > 0 ? trimmed.slice(split + 1) : trimmed;

  // Quoted tokens in the QUESTION are what it is asking about.
  const targets = [...question.matchAll(/['"‘’“”]([^'"‘’“”]{2,40})['"‘’“”]/g)]
    .map((m) => m[1].trim())
    .filter(Boolean);

  return { context, targets };
}

/** Strip affix punctuation so "re-" matches "re" and "'they'" matches "they". */
const bare = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "");

export function checkItem(item: Mcq4): CheckFailure[] {
  const failures: CheckFailure[] = [];

  // --- the word asked about has to be in the sentence you were given -------------------
  //
  // Shipped item, caught by a thirteen-year-old and not by any of this:
  //
  //   "When search dogs smell something, they usually start by looking for it.
  //    What does the prefix 're-' mean in 're-smell'?"
  //
  // `re-smell` is not a word, and — the part that is mechanically provable — it appears
  // nowhere in the sentence. There is nothing in the context to reason from, so the item
  // is unanswerable by the method it claims to be teaching. The judge read it as coherent
  // because, sentence by sentence, it is.
  {
    const { context, targets } = contextAndTarget(item.stem);
    if (context.length > 0) {
      const haystack = bare(context);
      // An affix of one or two letters is too short to look up honestly; the compound it is
      // quoted in is what has to be present.
      const lookups = targets.map(bare).filter((t) => t.length >= 3);

      // A context that DEFINES something is doing its job even when the word asked about
      // is new: `"Spect" means to look. Using that, what does "circumspect" mean?` supplies
      // the rule and asks you to apply it. That is a good item, and an early version of
      // this check rejected it.
      //
      // What makes the shipped `re-smell` item bad is that its sentence does neither — it
      // does not contain the word and it does not explain the affix, so the context is
      // decoration and there is nothing to reason from.
      const defines = /\b(means?|meaning|comes from|refers to|stands for)\b/i.test(context);

      // Only when the question asks about ONE word. Several quoted forms is a contrast
      // item — "how does 'they're' differ from 'their'?" — which is comparing spellings
      // rather than reading a word in context, and none of them need to be in the sentence.
      if (!defines && lookups.length === 1 && !haystack.includes(lookups[0])) {
        failures.push({
          code: "target-not-in-context",
          detail: `asks about "${targets[0]}", which never appears in the sentence it gives`,
        });
      }
    }
  }

  // --- a claimed root has to be IN the word ----------------------------------------------
  //
  // Shipped, and caught by a thirteen-year-old:
  //
  //   "Look at the word 'broken' — it has the root 'brak' which means 'to break'."
  //
  // There is no root "brak". The model invented an etymology and taught it as fact, which
  // is the worst kind of bad item: he cannot tell it is wrong, and the thing he takes away
  // is false. Whether a root is REAL needs a lexicon we do not have — but whether it is
  // even present in the word does not, and an invented root usually is not. "circum-" is in
  // "circumference" and "spect" is in "circumspect"; "brak" is nowhere in "broken".
  {
    const text = `${item.stem} ${item.options.join(" ")} ${item.teach}`;
    const claims = [
      ...text.matchAll(
        /\b(?:root|prefix|suffix|word part)\s+['"\u2018\u2019\u201c\u201d]([a-zA-Z-]{2,20})['"\u2018\u2019\u201c\u201d]/gi,
      ),
    ].map((m) => m[1]);

    const QUOTE = "['\"\u2018\u2019\u201c\u201d]";

    for (const claim of claims) {
      const bareClaim = claim.toLowerCase().replace(/[^a-z]/g, "");
      if (bareClaim.length < 3) continue;

      // Strip only THIS claim's own quoted occurrences before looking for it. Stripping
      // every quoted token instead removes the target word too — "-less" really is inside
      // "harmless", and an early version rejected that hand-authored item for it. Leaving
      // them in is just as wrong: an invented root always finds itself in the sentence that
      // invented it, which is how the first version passed the item it was written for.
      const own = new RegExp(`${QUOTE}\\s*-?${claim}-?\\s*${QUOTE}`, "gi");
      const haystack = text.replace(own, " ").toLowerCase().replace(/[^a-z]/g, "");

      if (!haystack.includes(bareClaim)) {
        failures.push({
          code: "invented-root",
          detail: `claims a root "${claim}" that appears in none of the words it is about`,
        });
        break;
      }
    }
  }

  // --- the sentence must not hand over the answer ---------------------------------------
  //
  //   "A college team's donation from a big company is called a 'sponsorship'.
  //    What does 'sponsorship' mean here?"
  //
  // The sentence STATES the definition, so the question is a copying exercise: read the
  // clause back and pick the option that matches. A context item is supposed to work the
  // other way — the sentence implies the meaning and the reader infers it, which is the
  // whole skill being taught.
  //
  // Note how narrow this is. Defining one word and asking about ANOTHER is the good
  // version — `"Spect" means to look... what does "circumspect" mean?` supplies a rule and
  // asks you to apply it. The fault is defining the very word you then ask about.
  {
    const { context, targets } = contextAndTarget(item.stem);
    const asked = targets.map(bare).filter((t) => t.length >= 3);

    if (context.length > 0 && asked.length === 1) {
      const target = asked[0];
      const quotedish = "['\"\u2018\u2019\u201c\u201d]?";
      const defined = new RegExp(
        // "...is called a 'sponsorship'" / "...are known as 'sponsorships'"
        `(?:is|are)\\s+(?:called|known as|termed)\\s+(?:an?\\s+)?${quotedish}${target}` +
          // "'sponsorship' means ..." / "'sponsorship' refers to ..."
          `|${quotedish}${target}${quotedish}\\s+(?:means|refers to|is a term for|is the word for)`,
        "i",
      );
      if (defined.test(context)) {
        failures.push({
          code: "definition-in-stem",
          detail: `the sentence defines "${targets[0]}" and then asks what it means`,
        });
      }
    }
  }

  // --- a root that "appears in" itself teaches nothing ---------------------------------
  //
  //   The root "gust" appears in "gustatory" and "gust". What does it most likely mean?
  //
  // Listing the target among its own examples is circular, and the reader who spots it
  // learns that the question is broken rather than what the root means.
  {
    // Only within the CONTEXT. Quoting the same word in the sentence and again in the
    // question is the ordinary shape of a vocabulary item — "...called a 'sponsorship'.
    // What does 'sponsorship' mean here?" — and flagging that rejected sixty good items.
    const { context: circularContext } = contextAndTarget(item.stem);
    const quoted = [...circularContext.matchAll(/['"‘’“”]([^'"‘’“”]{2,40})['"‘’“”]/g)]
      .map((m) => bare(m[1]))
      .filter((w) => w.length >= 3);
    const seen = new Set<string>();
    for (const w of quoted) {
      if (seen.has(w)) {
        failures.push({
          code: "circular-example",
          detail: `quotes "${w}" as an example of itself`,
        });
        break;
      }
      seen.add(w);
    }
  }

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

// ---- reading encounters -------------------------------------------------------------------

/** Words that mean the scene has drawn its own conclusion instead of leaving it to be found. */
const CONCLUSION_TELLS = [
  /\bwhich means\b/i,
  /\bso it must\b/i,
  /\bclearly\b/i,
  /\bobviously\b/i,
  /\byou realise\b/i,
  /\byou realize\b/i,
  /\bthis tells you\b/i,
  /\bthe answer is\b/i,
];

/** An "action" that is really a statement about the world rather than something you do. */
const NOT_AN_ACTION = /^(the|there|it|this|that|a|an)\s/i;

/**
 * Mechanical checks for a scene.
 *
 * The schema already guarantees exactly one good action and distinct labels. What these add
 * is the part that makes a scene WORK: the evidence has to be left for the reader to find,
 * the actions have to be things you do, and a wrong action has to be worth considering.
 */
export function checkEncounter(item: Encounter): CheckFailure[] {
  const failures: CheckFailure[] = [];

  for (const tell of CONCLUSION_TELLS) {
    if (tell.test(item.scene)) {
      failures.push({
        code: "scene-concludes",
        detail: `scene draws its own conclusion (${tell}), leaving nothing to work out`,
      });
      break;
    }
  }

  item.actions.forEach((a, i) => {
    if (NOT_AN_ACTION.test(a.label.trim())) {
      failures.push({
        code: "not-an-action",
        detail: `action ${i} ("${a.label}") describes the world instead of doing something`,
      });
    }
    if (/\b(correct|right|wrong|best|obviously)\b/i.test(a.label)) {
      failures.push({
        code: "action-gives-answer",
        detail: `action ${i} labels itself`,
      });
    }
  });

  // The prompt tells the model to decide the deciding DETAIL first. Eight scenes in the
  // first batch narrated that instruction back — "The concrete detail was the rope..." —
  // which reads as the game explaining its own homework.
  if (/\b(the )?concrete detail\b|\bthe deciding detail\b/i.test(item.reveal)) {
    failures.push({
      code: "scaffolding-leak",
      detail: "reveal narrates the prompt's instructions instead of explaining the scene",
    });
  }

  // NOT CHECKED HERE: whether the reveal's facts actually appear in the scene. The obvious
  // metric — how much vocabulary the reveal shares with the scene — does not separate good
  // from bad: the hand-authored fixtures score 0.18 to 0.60 and the generated batch has a
  // median of 0.27, so the best fixture scores below the average generated one. Grounding
  // is a reading judgement, and it belongs to the judge.

  // A reveal that repeats the scene verbatim teaches nothing; it has to EXPLAIN the detail.
  if (item.scene.toLowerCase().includes(item.reveal.toLowerCase().slice(0, 40))) {
    failures.push({
      code: "reveal-restates-scene",
      detail: "reveal repeats the scene rather than explaining what the detail meant",
    });
  }

  // NOT CHECKED HERE: whether the good action actually follows from the scene. The obvious
  // mechanical version — does the good outcome share vocabulary with the scene — rejected
  // four of the five hand-authored fixtures, because an outcome describes what happens NEXT
  // and naturally introduces new words ("look up" -> "sixty feet above you, something is
  // folded along a branch"). The link is semantic, and a check that throws away 80% of the
  // known-good bank is worse than no check. That judgement belongs to the blind judge.

  return failures;
}
