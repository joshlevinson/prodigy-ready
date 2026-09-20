/**
 * Grade band <-> logit scale.
 *
 * The engine works in logits; bands only exist because content is *generated* per grade
 * band and because the parent dashboard needs a human-readable number. Bands are never
 * shown to the player — see the dignity constraint in the plan.
 */

export const BAND_MIN = 2;
export const BAND_MAX = 8;

/** One grade band is 0.75 logits. Band 5 sits at 0. */
const LOGITS_PER_BAND = 0.75;
const CENTER_BAND = 5;

/** band 3 -> -1.5, 4 -> -0.75, 5 -> 0, 6 -> +0.75, 7 -> +1.5, 8 -> +2.25 */
export function bandToLogit(band: number): number {
  return (band - CENTER_BAND) * LOGITS_PER_BAND;
}

/**
 * Continuous inverse, for the dashboard trend line. Clamped to a sane display range so a
 * cold-start or a bad streak can't render as "grade -2".
 */
export function logitToBand(theta: number): number {
  const raw = theta / LOGITS_PER_BAND + CENTER_BAND;
  return Math.min(12, Math.max(1, raw));
}

/** Starting ability for a new profile: roughly grade 4, matching the reported gap. */
export const SEED_THETA = bandToLogit(4);
