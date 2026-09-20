/** Read models for the parent dashboard. Read-only; never mutates progress. */

import { prisma } from "../db";
import { logitToBand } from "../engine/bands";
import { DOMAIN_LABELS, type Domain } from "@/content/skills";

/**
 * Attempts below this and the ability estimate is mostly cold-start seed, not measurement.
 * Showing a parent "reading at grade 3.5" off two questions is worse than showing nothing:
 * it's a number they'll remember and repeat.
 */
export const MIN_ATTEMPTS_FOR_ESTIMATE = 8;

export interface SkillRow {
  code: string;
  name: string;
  domain: string;
  domainLabel: string;
  theta: number;
  /** null until there's enough evidence to report a level honestly. */
  band: number | null;
  attempts: number;
  /** Share of questions answered correctly with no hint. */
  firstTryAccuracy: number;
  lastSeenAt: Date | null;
}

export interface ProfileReport {
  displayName: string;
  /** Distinct questions faced — NOT raw attempts, which double-count hint retries. */
  questionsFaced: number;
  /** Got it right with no hint. The number that actually means something. */
  firstTryAccuracy: number;
  /** Got there after the reteach line. Not a failure — this is the loop working. */
  solvedWithHint: number;
  minutesPracticed: number;
  skills: SkillRow[];
  /** Items missed most often — the actual misconceptions worth sitting down about. */
  troubleSpots: Array<{ stem: string; skillName: string; misses: number }>;
  recentDays: Array<{ date: string; attempts: number; accuracy: number }>;
}

export async function profileReport(profileId: string): Promise<ProfileReport | null> {
  const profile = await prisma.profile.findUnique({ where: { id: profileId } });
  if (!profile) return null;

  const [states, attempts] = await Promise.all([
    prisma.skillState.findMany({ where: { profileId }, include: { skill: true } }),
    prisma.attempt.findMany({
      where: { profileId },
      include: { item: { include: { skill: true } } },
      orderBy: { createdAt: "desc" },
      take: 2000,
    }),
  ]);

  // Score on FIRST attempts only. A hint retry is part of the same question, so counting
  // it separately both inflates the question count and deflates accuracy.
  const firstAttempts = attempts.filter((a) => !a.afterHint);

  const bySkill = new Map<string, { correct: number; total: number }>();
  for (const a of firstAttempts) {
    const agg = bySkill.get(a.item.skillId) ?? { correct: 0, total: 0 };
    agg.total++;
    if (a.correct) agg.correct++;
    bySkill.set(a.item.skillId, agg);
  }

  const skills: SkillRow[] = states
    .map((s) => {
      const agg = bySkill.get(s.skillId) ?? { correct: 0, total: 0 };
      return {
        code: s.skill.code,
        name: s.skill.name,
        domain: s.skill.domain,
        domainLabel: DOMAIN_LABELS[s.skill.domain as Domain] ?? s.skill.domain,
        theta: s.theta,
        band: s.attemptCount >= MIN_ATTEMPTS_FOR_ESTIMATE ? logitToBand(s.theta) : null,
        attempts: s.attemptCount,
        firstTryAccuracy: agg.total ? agg.correct / agg.total : 0,
        lastSeenAt: s.lastSeenAt,
      };
    })
    // Weakest first, but skills without an estimate yet sort to the bottom.
    .sort((a, b) => (a.band ?? 99) - (b.band ?? 99));

  // Most-missed items. Only counts first attempts, so the hint retry doesn't double-count.
  const missesByItem = new Map<string, { misses: number; stem: string; skillName: string }>();
  for (const a of attempts) {
    if (a.correct || a.afterHint) continue;
    const prev = missesByItem.get(a.itemId);
    if (prev) {
      prev.misses++;
      continue;
    }
    try {
      const payload = JSON.parse(a.item.payload) as { stem: string };
      missesByItem.set(a.itemId, { misses: 1, stem: payload.stem, skillName: a.item.skill.name });
    } catch {
      // A malformed payload shouldn't take down the dashboard.
    }
  }

  const troubleSpots = [...missesByItem.values()]
    .filter((t) => t.misses > 1)
    .sort((a, b) => b.misses - a.misses)
    .slice(0, 8);

  // Daily activity for the last two weeks.
  const byDay = new Map<string, { attempts: number; correct: number }>();
  for (const a of firstAttempts) {
    const key = a.createdAt.toISOString().slice(0, 10);
    const agg = byDay.get(key) ?? { attempts: 0, correct: 0 };
    agg.attempts++;
    if (a.correct) agg.correct++;
    byDay.set(key, agg);
  }

  const recentDays = [...byDay.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .slice(0, 14)
    .map(([date, v]) => ({ date, attempts: v.attempts, accuracy: v.correct / v.attempts }));

  const firstTryCorrect = firstAttempts.filter((a) => a.correct).length;
  const solvedWithHint = attempts.filter((a) => a.afterHint && a.correct).length;

  return {
    displayName: profile.displayName,
    questionsFaced: firstAttempts.length,
    firstTryAccuracy: firstAttempts.length ? firstTryCorrect / firstAttempts.length : 0,
    solvedWithHint,
    minutesPracticed: Math.round(attempts.reduce((sum, a) => sum + a.msElapsed, 0) / 60000),
    skills,
    troubleSpots,
    recentDays,
  };
}
