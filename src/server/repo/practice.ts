/**
 * The core loop: pick a question, record what happened, move every estimate.
 *
 * One answer touches five things (attempt log, ability, item difficulty, review schedule,
 * battle state), and a partial write would silently corrupt the adaptive model. So the
 * whole thing is one transaction.
 */

import { prisma } from "../db";
import { selectNext } from "../engine/select";
import { update } from "../engine/elo";
import { scheduleNext, type ReviewState } from "../engine/review";
import { SEED_THETA } from "../engine/bands";
import { present, type PresentedItem } from "@/content/itemSchema";
import { candidatesFor, loadItem } from "./items";
import { getSkillStates } from "./profiles";
import { advanceBounties } from "./bounties";

export interface NextQuestion {
  presented: PresentedItem;
  /** What we expected them to score. Logged for tuning; never shown. */
  expected: number;
}

/**
 * Pick the next question.
 *
 * `excludeItemIds` keeps a single battle from repeating itself, but it is a PREFERENCE,
 * not a constraint: a fight runs 6-10 questions and a thin zone may hold barely more than
 * that, so honouring the exclusion strictly ended battles mid-swing with "you've cleared
 * this zone". Repeating a question is a much smaller problem than a fight that cannot
 * finish — and a repeat inside one session is decent practice anyway.
 */
export async function nextQuestion(
  profileId: string,
  opts: { passageId?: string | null; domains?: string[]; excludeItemIds?: string[] } = {},
): Promise<NextQuestion | null> {
  const [candidates, { thetaBySkill, attemptsBySkill }] = await Promise.all([
    candidatesFor(profileId, opts),
    getSkillStates(profileId),
  ]);

  const ctx = { thetaBySkill, attemptsBySkill, now: new Date() };

  const picked =
    selectNext(candidates, { ...ctx, excludeItemIds: new Set(opts.excludeItemIds ?? []) }) ??
    // Pool exhausted for this session — allow a repeat rather than stranding the battle.
    selectNext(candidates, ctx);

  if (!picked) return null;

  const item = await loadItem(picked.candidate.itemId);
  if (!item) return null;

  return {
    presented: present(item.id, item.skillCode, item.payload, item.passage),
    expected: picked.expected,
  };
}

export interface AnswerInput {
  profileId: string;
  itemId: string;
  choiceIndex: number;
  msElapsed: number;
  /** True when this is the retry after a hint — scored at half credit. */
  afterHint: boolean;
  battleId?: string | null;
}

export interface AnswerResult {
  correct: boolean;
  correctIndex: number;
  /** The nudge, shown on a first miss. */
  teach: string;
  /** Why every option is right or wrong — shown after the answer resolves, always. */
  rationales: string[];
  /** Which distractor to grey out if they get another go. */
  hintEliminates: number;
  theta: number;
}

export async function recordAnswer(input: AnswerInput): Promise<AnswerResult> {
  const item = await loadItem(input.itemId);
  if (!item) throw new Error(`unknown item ${input.itemId}`);

  const payload = item.payload;
  // Encounters are resolved by their own path — they have actions and outcomes, not a key.
  if (payload.type !== "mcq4") {
    throw new Error(`item ${input.itemId} is an ${payload.type}, not a question`);
  }
  const correct = input.choiceIndex === payload.correctIndex;
  const now = new Date();

  const theta = await prisma.$transaction(async (tx) => {
    const skillState = await tx.skillState.findUnique({
      where: { profileId_skillId: { profileId: input.profileId, skillId: item.skillId } },
    });

    const prevTheta = skillState?.theta ?? SEED_THETA;
    const attemptCount = skillState?.attemptCount ?? 0;

    const next = update({
      theta: prevTheta,
      difficulty: item.difficulty,
      correct,
      attemptCount,
      // A hinted answer is real but partial; full credit here would inflate ability and
      // push difficulty up, quietly making the game unfair.
      weight: input.afterHint ? 0.5 : 1,
    });

    await tx.attempt.create({
      data: {
        profileId: input.profileId,
        itemId: input.itemId,
        battleId: input.battleId ?? null,
        correct,
        choiceIndex: input.choiceIndex,
        afterHint: input.afterHint,
        msElapsed: input.msElapsed,
      },
    });

    if (skillState) {
      await tx.skillState.update({
        where: { id: skillState.id },
        data: { theta: next.theta, attemptCount: attemptCount + 1, lastSeenAt: now },
      });
    } else {
      await tx.skillState.create({
        data: {
          profileId: input.profileId,
          skillId: item.skillId,
          theta: next.theta,
          attemptCount: 1,
          lastSeenAt: now,
        },
      });
    }

    await tx.item.update({
      where: { id: input.itemId },
      data: { difficulty: next.difficulty },
    });

    const itemState = await tx.itemState.findUnique({
      where: { profileId_itemId: { profileId: input.profileId, itemId: input.itemId } },
    });

    const prevReview: ReviewState = {
      inReview: itemState?.nextDueAt != null,
      consecutiveCorrect: itemState?.consecutiveCorrect ?? 0,
      nextDueAt: itemState?.nextDueAt ?? null,
    };
    const review = scheduleNext(prevReview, correct, now);

    await tx.itemState.upsert({
      where: { profileId_itemId: { profileId: input.profileId, itemId: input.itemId } },
      create: {
        profileId: input.profileId,
        itemId: input.itemId,
        timesSeen: 1,
        consecutiveCorrect: review.consecutiveCorrect,
        lastSeenAt: now,
        nextDueAt: review.nextDueAt,
      },
      update: {
        timesSeen: { increment: 1 },
        consecutiveCorrect: review.consecutiveCorrect,
        lastSeenAt: now,
        nextDueAt: review.nextDueAt,
      },
    });

    return next.theta;
  });

  // A clean answer — right, first try, no hint — is the thing the bounty rewards.
  if (correct && !input.afterHint) {
    try {
      await advanceBounties(input.profileId, "clean", 1);
    } catch {
      // Never let bounty bookkeeping break answering a question.
    }
  }

  return {
    correct,
    correctIndex: payload.correctIndex,
    teach: payload.teach,
    rationales: payload.rationales,
    hintEliminates: payload.hintEliminates,
    theta,
  };
}
