"use client";

/**
 * A Sign: a scene, a choice, and what it cost or bought.
 *
 * The one screen in the game where reading is the mechanic rather than a gate in front of
 * one. No timer, no health bar, nothing moving — he reads, he decides, and the world
 * answers. Whatever he picks, the reveal explains what the scene implied, because a misread
 * is content too.
 *
 * The actions are deliberately verbs, not answers. "Look up" is a thing you do; "the
 * creature is in the tree" is a quiz option wearing a costume, and the difference is most
 * of why this node exists.
 */

import { useState } from "react";
import type { PresentedEncounter } from "@/content/itemSchema";

export interface SignOutcome {
  kind: "good" | "neutral" | "cost";
  result: string;
  reveal: string;
  reward: { heal: number; harm: number; gold: number; itemKey: string | null };
}

const TONE: Record<SignOutcome["kind"], { color: string; label: string }> = {
  good: { color: "var(--good)", label: "You read it right." },
  neutral: { color: "var(--text-dim)", label: "No harm done." },
  cost: { color: "var(--accent)", label: "That cost you a little." },
};

export function SignStop({
  encounter, outcome, busy, onChoose, onLeave,
}: {
  encounter: PresentedEncounter;
  /** Null until an action has been taken. */
  outcome: SignOutcome | null;
  busy: boolean;
  onChoose: (index: number) => void;
  onLeave: () => void;
}) {
  const [picked, setPicked] = useState<number | null>(null);
  const tone = outcome ? TONE[outcome.kind] : null;

  return (
    <div className="mx-auto max-w-2xl rounded-xl border border-[var(--border)] bg-[var(--bg-panel)] p-6">
      <p className="text-xs font-bold uppercase tracking-widest text-[var(--text-dim)]">
        A sign on the path
      </p>

      <p className="reading mt-4 whitespace-pre-wrap text-[1.05rem] leading-relaxed">
        {encounter.scene}
      </p>

      {!outcome && (
        <>
          <p className="mt-5 font-semibold">{encounter.prompt}</p>
          <ul className="mt-3 space-y-2">
            {encounter.actions.map((label, i) => (
              <li key={label}>
                <button
                  onClick={() => {
                    if (busy || picked !== null) return;
                    setPicked(i);
                    onChoose(i);
                  }}
                  disabled={busy || picked !== null}
                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg-raised)]
                             px-4 py-3 text-left transition hover:border-[var(--accent)]
                             disabled:opacity-60"
                >
                  <span className="mr-3 text-xs text-[var(--text-dim)]">{i + 1}</span>
                  {label}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      {outcome && tone && (
        <div className="mt-5">
          <p className="text-sm font-bold" style={{ color: tone.color }}>
            {tone.label}
          </p>
          <p className="reading mt-2 text-[1.02rem] leading-relaxed">{outcome.result}</p>

          {/* Said whichever action was taken — this is the teaching, not a scoreboard. */}
          <div className="mt-4 rounded-lg border border-[var(--border)] bg-[var(--bg-raised)] px-4 py-3">
            <p className="text-xs font-bold uppercase tracking-widest text-[var(--text-dim)]">
              What the sign told you
            </p>
            <p className="reading mt-1 text-[0.98rem]">{outcome.reveal}</p>
          </div>

          <p className="mt-3 text-sm text-[var(--text-dim)]">
            {[
              outcome.reward.heal > 0 && `the team patches up`,
              outcome.reward.harm > 0 && `a few scrapes`,
              outcome.reward.gold > 0 && `+${outcome.reward.gold} gold`,
              outcome.reward.itemKey && `a ${outcome.reward.itemKey} for the satchel`,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>

          <button
            onClick={onLeave}
            className="mt-5 rounded-lg bg-[var(--accent)] px-5 py-2.5 font-semibold text-black"
          >
            Walk on
          </button>
        </div>
      )}
    </div>
  );
}
