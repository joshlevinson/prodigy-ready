import { describe, it, expect } from "vitest";
import { STARTER_ITEMS } from "../../content/fixtures/starter";
import { BAD_ITEMS } from "../../content/fixtures/bad-items";
import { checkItem } from "./checks";

/**
 * The calibration set, as a test.
 *
 * `bad-items.ts` holds items that actually reached a player and were wrong. Running the
 * checks against BOTH banks in CI is what stops the next check from being tuned until it
 * feels right: a change that starts rejecting the hand-authored bank fails here, and so
 * does one that stops catching a failure we have already shipped once.
 *
 * Three checks were written, measured against these, and deleted for rejecting known-good
 * content. See the note at the top of checks.ts.
 */

describe("the mechanical checks", () => {
  it("passes every hand-authored item", () => {
    // Zero tolerance. These are the bar; rejecting one means the check is wrong.
    const rejected = STARTER_ITEMS.filter((f) => checkItem(f.item).length > 0);
    expect(
      rejected.map((r) => `${r.skillCode}: ${checkItem(r.item)[0].code}`),
    ).toEqual([]);
  });

  it("catches the failures a regex can decide", () => {
    const decidable = BAD_ITEMS.filter((b) => b.caughtBy === "checks");
    for (const b of decidable) {
      expect(checkItem(b.item).length, `${b.fault} slipped through: ${b.why}`).toBeGreaterThan(0);
    }
  });

  it("catches the invented root that shipped", () => {
    // "the root 'brak'" — a fabricated etymology taught as fact, which is the worst kind of
    // bad item because he cannot tell it is wrong.
    const brak = BAD_ITEMS.find((b) => b.fault === "invented-root")!;
    expect(checkItem(brak.item).map((f) => f.code)).toContain("invented-root");
  });

  it("does not pretend to catch what it cannot", () => {
    // Two equally defensible answers is a reading judgement. It is recorded as judge-only
    // on purpose; if a future check claims it, that check needs measuring against the
    // hand-authored bank first.
    const judgeOnly = BAD_ITEMS.filter((b) => b.caughtBy === "judge-only");
    expect(judgeOnly.length).toBeGreaterThan(0);
  });
});

describe("the labelled failures themselves", () => {
  it("each names what is wrong", () => {
    for (const b of BAD_ITEMS) {
      expect(b.why.length, `${b.fault} has no explanation`).toBeGreaterThan(20);
    }
  });

  it("are all still structurally valid items", () => {
    // They are bad CONTENT, not malformed data — that is what makes them worth keeping.
    for (const b of BAD_ITEMS) {
      expect(b.item.options).toHaveLength(4);
      expect(b.item.rationales).toHaveLength(4);
    }
  });
});
