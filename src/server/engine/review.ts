/**
 * Spaced repetition for missed items.
 *
 * Deliberately narrow: only items he has actually missed enter the review ladder. Items
 * answered correctly first try are never scheduled — re-asking those is the fastest way
 * to make the game feel like a worksheet.
 */

export const REVIEW_INTERVALS_DAYS = [1, 3, 7, 21] as const;

const DAY_MS = 24 * 60 * 60 * 1000;

export interface ReviewState {
  /** In the review ladder because it was missed at least once and hasn't graduated. */
  inReview: boolean;
  consecutiveCorrect: number;
  nextDueAt: Date | null;
}

export function scheduleNext(
  prev: ReviewState,
  correct: boolean,
  now: Date,
): ReviewState {
  if (!correct) {
    // A miss always (re)starts the ladder — including for an item that had graduated.
    return { inReview: true, consecutiveCorrect: 0, nextDueAt: new Date(now.getTime() + DAY_MS) };
  }

  if (!prev.inReview) {
    // Never missed: track the streak, but don't schedule anything.
    return {
      inReview: false,
      consecutiveCorrect: prev.consecutiveCorrect + 1,
      nextDueAt: null,
    };
  }

  const consecutiveCorrect = prev.consecutiveCorrect + 1;
  const idx = consecutiveCorrect - 1;

  if (idx >= REVIEW_INTERVALS_DAYS.length) {
    // Graduated: cleared the whole ladder, stop scheduling it.
    return { inReview: false, consecutiveCorrect, nextDueAt: null };
  }

  return {
    inReview: true,
    consecutiveCorrect,
    nextDueAt: new Date(now.getTime() + REVIEW_INTERVALS_DAYS[idx] * DAY_MS),
  };
}

export function isDue(state: Pick<ReviewState, "nextDueAt">, now: Date): boolean {
  return state.nextDueAt !== null && state.nextDueAt.getTime() <= now.getTime();
}
