"use client";

/**
 * The battle screen.
 *
 * The interaction rule that matters: a wrong answer never ends the turn. First miss shows
 * the reteach line, greys out one distractor, and hands control straight back. Only a
 * second miss lets the enemy swing. He should never be stuck, and never punished for
 * thinking.
 *
 * Keyboard-first (1-4 to answer, Enter to continue) because he's on a laptop and reaching
 * for a mouse between every question breaks the rhythm that makes this feel like a game.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  newBattle, resolveTurn, isOver, type BattleState, type EnemyDef, type TurnEvent,
} from "@/server/engine/battle";
import type { PresentedItem } from "@/content/itemSchema";

interface EnemyView extends EnemyDef {
  glyph: string;
  accent: string;
}

interface AnswerResult {
  correct: boolean;
  correctIndex: number;
  teach: string;
  rationales: string[];
  hintEliminates: number;
}

type Phase = "loading" | "asking" | "hinting" | "resolved" | "over" | "empty";

export function Battle(props: {
  profileId: string;
  displayName: string;
  level: number;
  playerMaxHp: number;
  playerAttack: number;
  enemy: EnemyView;
}) {
  const { profileId, enemy } = props;

  const [state, setState] = useState<BattleState>(() =>
    newBattle(enemy, props.playerMaxHp, props.playerMaxHp),
  );
  const [phase, setPhase] = useState<Phase>("loading");
  const [question, setQuestion] = useState<PresentedItem | null>(null);
  const [result, setResult] = useState<AnswerResult | null>(null);
  const [chosen, setChosen] = useState<number | null>(null);
  const [eliminated, setEliminated] = useState<number | null>(null);
  const [events, setEvents] = useState<TurnEvent[]>([]);
  const [rewards, setRewards] = useState({ gold: 0, xp: 0 });
  const [hitFlash, setHitFlash] = useState<"player" | "enemy" | null>(null);

  const seenRef = useRef<string[]>([]);
  const askedAtRef = useRef<number>(Date.now());

  const loadQuestion = useCallback(async () => {
    setPhase("loading");
    setResult(null);
    setChosen(null);
    setEliminated(null);

    const res = await fetch("/api/question", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ profileId, excludeItemIds: seenRef.current }),
    });

    const { question } = await res.json();

    if (!question) {
      setPhase("empty");
      return;
    }

    setQuestion(question);
    askedAtRef.current = Date.now();
    setPhase("asking");
  }, [profileId]);

  useEffect(() => {
    void loadQuestion();
  }, [loadQuestion]);

  async function answer(choiceIndex: number) {
    if (!question || (phase !== "asking" && phase !== "hinting")) return;

    const afterHint = phase === "hinting";
    setChosen(choiceIndex);

    const res = await fetch("/api/answer", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        profileId,
        itemId: question.itemId,
        choiceIndex,
        msElapsed: Date.now() - askedAtRef.current,
        afterHint,
      }),
    });

    const { result } = (await res.json()) as { result: AnswerResult };
    setResult(result);

    const turn = resolveTurn(state, {
      correct: result.correct,
      msElapsed: Date.now() - askedAtRef.current,
      isPassageItem: question.passage !== null,
      enemy,
      playerAttack: props.playerAttack,
    });

    setState(turn.state);
    setEvents(turn.events);

    for (const ev of turn.events) {
      if (ev.type === "enemy-defeated") setRewards({ gold: ev.gold, xp: ev.xp });
    }

    const hinted = turn.events.some((e) => e.type === "hint-offered");

    if (hinted) {
      // First miss: hand control straight back, one distractor removed. No damage taken.
      setEliminated(result.hintEliminates);
      setPhase("hinting");
      setChosen(null);
      askedAtRef.current = Date.now();
      return;
    }

    setHitFlash(turn.events.some((e) => e.type === "enemy-hit") ? "player" : "enemy");
    setTimeout(() => setHitFlash(null), 300);

    // Only count the item as seen once the turn actually resolves.
    seenRef.current = [...seenRef.current, question.itemId];
    setPhase(isOver(turn.state) ? "over" : "resolved");
  }

  // ---- keyboard ---------------------------------------------------------------------
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (phase === "asking" || phase === "hinting") {
        const n = Number(e.key);
        if (n >= 1 && n <= 4) {
          const idx = n - 1;
          if (idx !== eliminated) void answer(idx);
        }
      } else if (phase === "resolved" && (e.key === "Enter" || e.key === " ")) {
        e.preventDefault();
        void loadQuestion();
      }
    }

    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const won = state.enemyHp === 0;

  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col gap-6 px-6 py-8">
      {/* --- combatants --- */}
      <section className="flex items-stretch justify-between gap-4">
        <Combatant
          name={props.displayName}
          sub={`Level ${props.level}`}
          hp={state.playerHp}
          maxHp={state.playerMaxHp}
          color="var(--good)"
          flash={hitFlash === "player"}
          glyph="⚔"
          accent="#3b82f6"
        />

        <div className="flex flex-col items-center justify-center px-2">
          {state.streak > 1 && (
            <span className="pop text-sm font-bold text-[var(--accent)]">
              {state.streak}× streak
            </span>
          )}
        </div>

        <Combatant
          name={enemy.name}
          sub={`${state.enemyHp}/${state.enemyMaxHp}`}
          hp={state.enemyHp}
          maxHp={state.enemyMaxHp}
          color="var(--bad)"
          flash={hitFlash === "enemy"}
          glyph={enemy.glyph}
          accent={enemy.accent}
          alignRight
        />
      </section>

      {/* --- passage, when this is a dungeon fight --- */}
      {question?.passage && (
        <details
          open
          className="rounded-lg border border-[var(--border)] bg-[var(--bg-panel)] px-5 py-4"
        >
          <summary className="cursor-pointer text-sm font-medium text-[var(--accent)]">
            {question.passage.title}
          </summary>
          <div className="reading mt-3 whitespace-pre-wrap text-[var(--text)]">
            {question.passage.body}
          </div>
        </details>
      )}

      {/* --- question --- */}
      <section className="flex-1 rounded-lg border border-[var(--border)] bg-[var(--bg-panel)] p-6">
        {phase === "loading" && <p className="text-[var(--text-dim)]">…</p>}

        {phase === "empty" && (
          <div className="flex flex-col gap-3">
            <p className="text-lg">You&apos;ve cleared everything in the bank.</p>
            <p className="text-sm text-[var(--text-dim)]">
              Generate more content, or come back tomorrow for review items.
            </p>
            <Link href="/" className="text-[var(--accent)] underline underline-offset-4">
              Back to characters
            </Link>
          </div>
        )}

        {question && phase !== "loading" && phase !== "empty" && (
          <>
            <p className="reading mb-5">{question.stem}</p>

            <ul className="flex flex-col gap-2">
              {question.options.map((opt, i) => (
                <li key={i}>
                  <button
                    onClick={() => answer(i)}
                    disabled={
                      i === eliminated ||
                      (phase !== "asking" && phase !== "hinting")
                    }
                    className={optionClass({
                      index: i,
                      chosen,
                      eliminated,
                      result,
                      revealed: phase === "resolved" || phase === "over",
                    })}
                  >
                    <kbd className="mr-3 inline-block w-5 text-center text-xs text-[var(--text-dim)]">
                      {i + 1}
                    </kbd>
                    {opt}
                  </button>
                </li>
              ))}
            </ul>

            {/* The reteach line: a nudge, never the answer. */}
            {phase === "hinting" && result && (
              <div className="shake mt-5 rounded-lg border border-[var(--accent-dim)] bg-[#2a1f0a] px-4 py-3">
                <p className="text-sm font-medium text-[var(--accent)]">Not quite — try again.</p>
                <p className="reading mt-1 text-[0.95rem]">{result.teach}</p>
              </div>
            )}

            {/* Rationales, shown on every resolution: right answers too. */}
            {(phase === "resolved" || phase === "over") && result && (
              <div className="mt-5 rounded-lg border border-[var(--border)] bg-[var(--bg-raised)] px-4 py-3">
                <p
                  className="text-sm font-medium"
                  style={{ color: result.correct ? "var(--good)" : "var(--bad)" }}
                >
                  {result.correct ? "Correct." : "The answer was:"}{" "}
                  <span className="text-[var(--text)]">
                    {question.options[result.correctIndex]}
                  </span>
                </p>
                <p className="reading mt-2 text-[0.95rem]">
                  {result.rationales[result.correctIndex]}
                </p>
                {!result.correct && chosen !== null && chosen !== result.correctIndex && (
                  <p className="reading mt-2 text-[0.95rem] text-[var(--text-dim)]">
                    You picked &ldquo;{question.options[chosen]}&rdquo; — {result.rationales[chosen]}
                  </p>
                )}
              </div>
            )}
          </>
        )}
      </section>

      {/* --- turn outcome / continue --- */}
      <section className="min-h-[3.5rem]">
        {phase === "resolved" && (
          <button
            onClick={() => void loadQuestion()}
            className="w-full rounded-lg bg-[var(--accent)] px-5 py-3 font-medium text-black"
          >
            Continue <span className="opacity-60">(Enter)</span>
          </button>
        )}

        {phase === "over" && (
          <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-panel)] p-5 text-center">
            {won ? (
              <>
                <p className="text-xl font-bold text-[var(--good)]">{enemy.name} defeated</p>
                <p className="mt-1 text-sm text-[var(--text-dim)]">
                  +{rewards.gold} gold · +{rewards.xp} XP
                </p>
              </>
            ) : (
              <>
                <p className="text-xl font-bold text-[var(--bad)]">You were driven back.</p>
                {/* Losing costs nothing but a walk back. No progress is ever lost. */}
                <p className="mt-1 text-sm text-[var(--text-dim)]">
                  Everything you learned this fight is kept.
                </p>
              </>
            )}
            <div className="mt-4 flex justify-center gap-3">
              <button
                onClick={() => window.location.reload()}
                className="rounded-lg bg-[var(--accent)] px-5 py-2.5 font-medium text-black"
              >
                Next fight
              </button>
              <Link
                href="/"
                className="rounded-lg border border-[var(--border)] px-5 py-2.5 hover:bg-[var(--bg-raised)]"
              >
                Leave
              </Link>
            </div>
          </div>
        )}

        {events.some((e) => e.type === "enemy-hit") && phase === "resolved" && (
          <p className="mt-2 text-center text-sm text-[var(--bad)]">
            {enemy.name} hits you for {enemy.attack}.
          </p>
        )}
      </section>
    </main>
  );
}

function optionClass(args: {
  index: number;
  chosen: number | null;
  eliminated: number | null;
  result: AnswerResult | null;
  revealed: boolean;
}): string {
  const base =
    "w-full rounded-lg border px-4 py-3 text-left transition disabled:cursor-default";

  if (args.index === args.eliminated) {
    return `${base} border-[var(--border)] bg-transparent text-[var(--text-dim)] line-through opacity-40`;
  }

  if (args.revealed && args.result) {
    if (args.index === args.result.correctIndex) {
      return `${base} border-[var(--good)] bg-[#0f2a18] text-[var(--text)]`;
    }
    if (args.index === args.chosen) {
      return `${base} border-[var(--bad)] bg-[#2a1010] text-[var(--text)]`;
    }
    return `${base} border-[var(--border)] bg-transparent text-[var(--text-dim)]`;
  }

  return `${base} border-[var(--border)] bg-[var(--bg-raised)] hover:border-[var(--accent)]`;
}

function Combatant(props: {
  name: string;
  sub: string;
  hp: number;
  maxHp: number;
  color: string;
  flash: boolean;
  glyph: string;
  accent: string;
  alignRight?: boolean;
}) {
  const pct = Math.max(0, (props.hp / props.maxHp) * 100);

  return (
    <div className={`flex flex-1 flex-col gap-2 ${props.alignRight ? "items-end" : ""}`}>
      <div
        className={`flex h-20 w-20 items-center justify-center rounded-lg border text-4xl ${props.flash ? "shake" : ""}`}
        style={{ borderColor: props.accent, color: props.accent, background: "var(--bg-panel)" }}
        aria-hidden
      >
        {props.glyph}
      </div>
      <div className={`w-full ${props.alignRight ? "text-right" : ""}`}>
        <p className="text-sm font-medium">{props.name}</p>
        <p className="text-xs text-[var(--text-dim)]">{props.sub}</p>
        <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-[var(--bg-raised)]">
          <div
            className="h-full transition-all duration-300"
            style={{ width: `${pct}%`, background: props.color }}
          />
        </div>
      </div>
    </div>
  );
}
