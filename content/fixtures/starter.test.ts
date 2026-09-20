import { describe, it, expect } from "vitest";
import { STARTER_ITEMS } from "./starter";
import { Mcq4Schema } from "../../src/content/itemSchema";
import {
  checkItem, findDuplicates, positionHistogram, balancePositions,
} from "../../scripts/generate/checks";
import { SKILL_BY_CODE } from "../../src/content/skills";
import { ZONES } from "../../src/content/zones";

/**
 * The starter bank is the quality reference generated items get compared against, so it
 * has to clear the same gate they do. If these fail, the bar is wrong, not the fixtures.
 */

describe("starter item bank", () => {
  it("conforms to the item schema", () => {
    for (const f of STARTER_ITEMS) {
      const r = Mcq4Schema.safeParse(f.item);
      expect(r.success, `${f.skillCode}: ${r.success ? "" : JSON.stringify(r.error.issues)}`).toBe(true);
    }
  });

  it("passes every mechanical check the validator applies", () => {
    for (const f of STARTER_ITEMS) {
      const failures = checkItem(f.item);
      expect(failures, `${f.skillCode}: "${f.item.stem.slice(0, 50)}"`).toEqual([]);
    }
  });

  it("references only real skills, at bands those skills generate for", () => {
    for (const f of STARTER_ITEMS) {
      const skill = SKILL_BY_CODE.get(f.skillCode);
      expect(skill, `unknown skill ${f.skillCode}`).toBeDefined();
      expect(skill!.bands, `${f.skillCode} band ${f.band}`).toContain(f.band);
    }
  });

  it("contains no near-duplicates", () => {
    const dupes = findDuplicates(
      STARTER_ITEMS.map((f) => ({ skillCode: f.skillCode, stem: f.item.stem })),
    );
    expect([...dupes].map((i) => STARTER_ITEMS[i].item.stem)).toEqual([]);
  });

  it("gives every distractor a rationale that explains the specific error", () => {
    // The property that makes a wrong answer teach something. Weak proxy, but it catches
    // one-word placeholder rationales.
    for (const f of STARTER_ITEMS) {
      f.item.rationales.forEach((r, i) => {
        if (i === f.item.correctIndex) return;
        expect(r.length, `${f.skillCode} rationale ${i} too thin: "${r}"`).toBeGreaterThan(20);
      });
    }
  });

  it("gives every zone enough items to actually be playable", () => {
    // This is the check that was missing. Adding the `foundations` domain created a
    // starting zone with zero questions in it: the first thing anyone saw on entering the
    // game was "you have cleared every question in this zone". A zone with no content is
    // not a content gap, it is a broken door.
    for (const zone of ZONES) {
      const items = STARTER_ITEMS.filter(
        (f) => SKILL_BY_CODE.get(f.skillCode)?.domain === zone.domain,
      );
      expect(
        items.length,
        `zone "${zone.name}" (${zone.domain}) has ${items.length} items — it will open empty`,
      ).toBeGreaterThanOrEqual(6);
    }
  });

  it("is spread across enough skills and bands for selection to have room", () => {
    const skills = new Set(STARTER_ITEMS.map((f) => f.skillCode));
    const bands = new Set(STARTER_ITEMS.map((f) => f.band));
    expect(skills.size).toBeGreaterThanOrEqual(10);
    expect(bands.size).toBeGreaterThanOrEqual(3);
  });

  it("is rebalanced before it ships, however it was authored", () => {
    // These are deliberately authored with the answer first — it keeps the source readable
    // and diffable. What must never happen is *shipping* that way: a bank where the answer
    // is always A teaches pattern-matching, and he'd find that long before he found the
    // reading strategy. Import runs balancePositions, so that's what gets asserted.
    const balanced = balancePositions(STARTER_ITEMS.map((f) => f.item));
    const hist = positionHistogram(balanced);
    expect(Math.max(...hist) - Math.min(...hist)).toBeLessThanOrEqual(1);
  });

  it("keeps the hint pointing at a distractor after rebalancing", () => {
    for (const item of balancePositions(STARTER_ITEMS.map((f) => f.item))) {
      expect(item.hintEliminates).not.toBe(item.correctIndex);
    }
  });
});
