import { describe, it, expect } from "vitest";
import { scheduleNext, isDue, REVIEW_INTERVALS_DAYS, type ReviewState } from "../review";

const NOW = new Date("2026-01-01T00:00:00Z");
const DAY = 24 * 60 * 60 * 1000;
const fresh: ReviewState = { inReview: false, consecutiveCorrect: 0, nextDueAt: null };

const daysOut = (d: Date | null) => (d ? (d.getTime() - NOW.getTime()) / DAY : null);

describe("scheduleNext", () => {
  it("never schedules an item answered correctly on the first try", () => {
    // Re-asking items he already knows is the fastest way to make this feel like homework.
    const r = scheduleNext(fresh, true, NOW);
    expect(r.nextDueAt).toBeNull();
    expect(r.inReview).toBe(false);
  });

  it("puts a missed item into the ladder for tomorrow", () => {
    const r = scheduleNext(fresh, false, NOW);
    expect(r.inReview).toBe(true);
    expect(daysOut(r.nextDueAt)).toBe(1);
  });

  it("walks the full interval ladder on successive correct answers", () => {
    let s = scheduleNext(fresh, false, NOW);
    for (const expectedDays of REVIEW_INTERVALS_DAYS) {
      s = scheduleNext(s, true, NOW);
      expect(daysOut(s.nextDueAt)).toBe(expectedDays);
    }
  });

  it("graduates an item that clears the whole ladder", () => {
    let s = scheduleNext(fresh, false, NOW);
    for (let i = 0; i < REVIEW_INTERVALS_DAYS.length + 1; i++) s = scheduleNext(s, true, NOW);
    expect(s.inReview).toBe(false);
    expect(s.nextDueAt).toBeNull();
  });

  it("restarts the ladder when a graduated item is missed again", () => {
    let s = scheduleNext(fresh, false, NOW);
    for (let i = 0; i < 6; i++) s = scheduleNext(s, true, NOW);
    expect(s.inReview).toBe(false);

    s = scheduleNext(s, false, NOW);
    expect(s.inReview).toBe(true);
    expect(s.consecutiveCorrect).toBe(0);
    expect(daysOut(s.nextDueAt)).toBe(1);
  });
});

describe("isDue", () => {
  it("is false for unscheduled items", () => {
    expect(isDue({ nextDueAt: null }, NOW)).toBe(false);
  });

  it("is true once the due date has passed", () => {
    expect(isDue({ nextDueAt: new Date(NOW.getTime() - 1) }, NOW)).toBe(true);
    expect(isDue({ nextDueAt: new Date(NOW.getTime() + DAY) }, NOW)).toBe(false);
  });
});
