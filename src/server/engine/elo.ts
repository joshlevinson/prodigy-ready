/**
 * Elo-style online ability estimation.
 *
 * Chosen over IRT/BKT because it needs no training data, converges in a few dozen items,
 * and is a handful of lines you can actually unit-test. Student ability and item
 * difficulty live on the same logit scale, so P(correct) is just a logistic of the gap.
 */

/** How fast item difficulty drifts. Small: the bank should be stable, students move. */
export const K_ITEM = 0.02;

const K_STUDENT_START = 0.4;
const K_STUDENT_FLOOR = 0.1;
const K_STUDENT_DECAY = 20;

/** Probability this student answers this item correctly. */
export function pCorrect(theta: number, difficulty: number): number {
  return 1 / (1 + Math.exp(-(theta - difficulty)));
}

/**
 * Learning rate for the student estimate, decaying with experience: move fast while we
 * know nothing about them, settle down once the estimate means something.
 * ~0.40 at 0 attempts, ~0.21 at 20, ~0.12 at 50.
 */
export function studentK(attemptCount: number): number {
  return (
    K_STUDENT_FLOOR +
    (K_STUDENT_START - K_STUDENT_FLOOR) * Math.exp(-attemptCount / K_STUDENT_DECAY)
  );
}

export interface UpdateInput {
  theta: number;
  difficulty: number;
  correct: boolean;
  attemptCount: number;
  /**
   * Credit weight. A correct answer given *after* a hint is real but partial, so it moves
   * the estimate half as much as an unaided one. Prevents the hint path from inflating
   * ability, which would push difficulty up and make the game quietly unfair.
   */
  weight?: number;
}

export interface UpdateOutput {
  theta: number;
  difficulty: number;
  /** P(correct) before the update — worth logging, it's the whole basis of selection. */
  expected: number;
}

export function update({
  theta,
  difficulty,
  correct,
  attemptCount,
  weight = 1,
}: UpdateInput): UpdateOutput {
  const expected = pCorrect(theta, difficulty);
  const observed = correct ? 1 : 0;
  const error = observed - expected;

  return {
    theta: theta + studentK(attemptCount) * error * weight,
    // Difficulty moves opposite to ability: an item everyone gets right is easier than we
    // thought. Unweighted — the item's difficulty doesn't care whether a hint was used.
    difficulty: difficulty - K_ITEM * error,
    expected,
  };
}
