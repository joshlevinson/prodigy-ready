"use client";

/**
 * The battle screen.
 *
 * Three rules shape this file:
 *
 * 1. THE DECISION COMES FIRST. Pick a move, then the question appears, then the move
 *    resolves. Strategy and reading never compete for attention.
 * 2. THE QUESTION SCREEN STAYS QUIET. While a question is up, nothing animates and nothing
 *    flashes. Gamification research is clear that game elements at the moment of learning
 *    act as seductive details; all the spectacle waits until after the answer.
 * 3. A WRONG ANSWER IS NEVER A DEAD END. First miss gives a reteach line, removes one
 *    distractor, and hands control straight back.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  newBattle, chooseSpell, resolveAnswer, canSnare, active, catchChance,
  type BattleState, type Combatant, type TurnEvent,
} from "@/server/engine/battle";
import { spellbookFor, type Spell } from "@/content/spells";
import { type Element } from "@/content/elements";
import { zoneBackground, type ZoneKey } from "@/content/assets";
import { Sprite, ContactShadow } from "@/components/Sprite";
import {
  CastFlare, DamageLayer, ImpactBurst, Projectile, type FloatingDamage,
} from "@/components/battle/Effects";
import { TurnBanner, type BannerTone } from "@/components/battle/TurnBanner";
import { CatchSequence } from "@/components/battle/CatchSequence";
import { FocusMeter, Nameplate, PlayerFigure } from "@/components/battle/Hud";
import { SpellPicker } from "@/components/battle/SpellPicker";
import type { PresentedItem } from "@/content/itemSchema";
import { initAudio, isMuted, setMuted, sfx } from "@/lib/audio";
import { createBeats, getSpeed, initPacing, setSpeed, type Speed } from "@/lib/pacing";
import { turnTimeline, type CatchStage, type TurnFrame } from "@/server/engine/turnTimeline";

interface ZoneView {
  key: ZoneKey;
  name: string;
  domain: string;
  backdrop: { blurPx: number; brightness: number; saturate: number };
}

interface AnswerResult {
  correct: boolean;
  correctIndex: number;
  teach: string;
  rationales: string[];
  hintEliminates: number;
}

interface Rewards {
  xp: number;
  gold: number;
  levelsGained: number;
  evolved: Array<{ creatureId: string; name: string; stage: number }>;
  caught: { id: string; name: string; speciesKey: string } | null;
  unlockedZone: string | null;
  newLevel: number;
}

type Screen = "loading" | "choosing" | "question" | "resolving" | "resolved" | "over" | "empty";

const ENEMY_ANCHOR = { x: 76, y: 32 };
const PLAYER_ANCHOR = { x: 24, y: 62 };
const pct = (p: { x: number; y: number }) => ({ x: `${p.x}%`, y: `${p.y}%` });

export function Battle({
  profileId, zone, team: initialTeam, enemy: initialEnemy,
}: {
  profileId: string;
  zone: ZoneView;
  team: Combatant[];
  enemy: Combatant;
}) {
  const [state, setState] = useState<BattleState>(() => newBattle(initialTeam, initialEnemy));
  const [screen, setScreen] = useState<Screen>("choosing");
  const [question, setQuestion] = useState<PresentedItem | null>(null);
  const [result, setResult] = useState<AnswerResult | null>(null);
  const [chosen, setChosen] = useState<number | null>(null);
  const [eliminated, setEliminated] = useState<number | null>(null);
  const [pendingSpell, setPendingSpell] = useState<Spell | null>(null);
  const [rewards, setRewards] = useState<Rewards | null>(null);

  // --- transient VFX ---
  const [projectile, setProjectile] = useState<Element | null>(null);
  const [impact, setImpact] = useState<{ element: Element; at: "enemy" | "player" } | null>(null);
  const [floats, setFloats] = useState<FloatingDamage[]>([]);
  const [banner, setBanner] = useState<{ text: string; tone: BannerTone; element?: Element | null } | null>(null);
  const [flare, setFlare] = useState<Element | null>(null);
  const [shake, setShake] = useState<"" | "shake-sm" | "shake-lg">("");
  const [flinch, setFlinch] = useState<"enemy" | "player" | null>(null);

  const [mute, setMute] = useState(false);
  const [speed, setSpeedState] = useState<Speed>("normal");
  // The catch is a stage on the timeline, not a component with its own timers. That
  // removes the soft-lock hazard entirely — a self-timing component could fail to report
  // completion and strand the battle; a frame list cannot.
  const [catchStage, setCatchStage] = useState<CatchStage | null>(null);

  const seenRef = useRef<string[]>([]);
  const askedAtRef = useRef(Date.now());
  const bestStreakRef = useRef(0);
  const floatIdRef = useRef(0);
  const beatsRef = useRef(createBeats());
  const playingRef = useRef(false);

  useEffect(() => {
    initAudio();
    initPacing();
    setMute(isMuted());
    setSpeedState(getSpeed());
  }, []);

  /** Frames carry a sound to fire; this maps it onto the synth. */
  const playSound = useCallback((sound: TurnFrame["sound"], element: Element | null) => {
    if (!sound) return;
    switch (sound.kind) {
      case "cast": return sfx.cast(sound.element ?? element);
      case "impact": return sfx.impact(sound.effectiveness);
      case "hurt": return sfx.hurt();
      case "snare": return sfx.snare();
      case "thump": return sfx.select();
      case "caught": return sfx.caught();
      case "escaped": return sfx.escaped();
    }
  }, []);

  /** Add a damage float that lives out its own animation, independent of any other. */
  const pushFloat = useCallback(
    (amount: number, side: "enemy" | "player", effectiveness: FloatingDamage["effectiveness"]) => {
      const anchor = side === "enemy" ? ENEMY_ANCHOR : PLAYER_ANCHOR;
      const id = ++floatIdRef.current;
      setFloats((cur) => [
        ...cur,
        {
          id,
          amount,
          effectiveness,
          at: { x: window.innerWidth * (anchor.x / 100), y: window.innerHeight * 0.14 },
        },
      ]);
      // Matches the damage-float animation; removing it early is what truncated the
      // player's number before.
      setTimeout(() => setFloats((cur) => cur.filter((f) => f.id !== id)), 1100);
    },
    [],
  );
  const spellbook = spellbookFor(initialTeam.map((c) => c.element as Element));

  const you = active(state);

  // ---- question loading -----------------------------------------------------------------

  const loadQuestion = useCallback(async () => {
    const res = await fetch("/api/question", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ profileId, zoneKey: zone.key, excludeItemIds: seenRef.current }),
    });
    const { question } = await res.json();

    if (!question) {
      setScreen("empty");
      return;
    }
    setQuestion(question);
    askedAtRef.current = Date.now();
    setScreen("question");
  }, [profileId, zone.key]);

  // ---- choosing a move -------------------------------------------------------------------

  function pickSpell(spell: Spell) {
    if (screen !== "choosing") return;
    sfx.select();
    setPendingSpell(spell);
    setState(chooseSpell(state, spell.key));
    setResult(null);
    setChosen(null);
    setEliminated(null);
    setScreen("loading");
    void loadQuestion();
  }

  // ---- answering ---------------------------------------------------------------------------

  async function answer(choiceIndex: number) {
    if (!question || screen !== "question" || chosen !== null) return;

    const afterHint = eliminated !== null;
    setChosen(choiceIndex);

    const res = await fetch("/api/answer", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        profileId, itemId: question.itemId, choiceIndex,
        msElapsed: Date.now() - askedAtRef.current, afterHint,
      }),
    });
    const { result } = (await res.json()) as { result: AnswerResult };
    setResult(result);
    if (result.correct) sfx.correct();
    else sfx.wrong();

    const stateBefore = state;
    const turn = resolveAnswer(state, {
      correct: result.correct,
      msElapsed: Date.now() - askedAtRef.current,
      isPassageItem: question.passage !== null,
    });

    // First miss: reteach, drop a distractor, hand control straight back. No damage.
    if (turn.state.phase === "after-hint") {
      setState(turn.state);
      setEliminated(result.hintEliminates);
      setChosen(null);
      askedAtRef.current = Date.now();
      return;
    }

    seenRef.current = [...seenRef.current, question.itemId];
    bestStreakRef.current = Math.max(bestStreakRef.current, turn.state.streak);
    // Deliberately NOT setState here: the resolved state is applied inside playEvents at
    // the moment of impact, so the health bar drains with the hit instead of before it.
    void playEvents(turn.events, turn.state, stateBefore);
  }

  // ---- the spectacle, strictly after the answer ---------------------------------------------

  /**
   * Play a turn by walking its frames.
   *
   * All the sequencing logic lives in `turnTimeline` as pure data, so what happens on a
   * turn is asserted in tests with no clock and no DOM. This function only applies frames
   * and waits — if a beat is wrong, the test catches it, not a screenshot.
   */
  async function playEvents(events: TurnEvent[], finalState: BattleState, before: BattleState) {
    const beats = beatsRef.current;
    const frames = turnTimeline(before, finalState, events, pendingSpell);
    playingRef.current = true;
    setScreen("resolving");

    for (const frame of frames) {
      setState(frame.state);
      setBanner(frame.banner);
      setProjectile(frame.projectile);
      setImpact(frame.impact ? { element: frame.impact.element, at: frame.impact.side } : null);
      setFlinch(frame.flinch);
      setShake(frame.shake);
      setFlare(frame.flare);
      setCatchStage(frame.catchStage);

      for (const spawn of frame.spawns) pushFloat(spawn.amount, spawn.side, spawn.effectiveness);
      playSound(frame.sound, pendingSpell?.element ?? null);

      await beats.wait(frame.holdMs);
    }

    setBanner(null);
    setProjectile(null);
    setImpact(null);
    setFlinch(null);
    setShake("");
    setFlare(null);
    setCatchStage(null);
    playingRef.current = false;
    setState(finalState);

    if (finalState.outcome) {
      await finishBattle(finalState);
      return;
    }
    setScreen("resolved");
  }

  async function finishBattle(finalState: BattleState) {
    const res = await fetch("/api/battle/finish", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        profileId,
        outcome: finalState.outcome,
        enemy: finalState.enemy,
        zoneKey: zone.key,
        bestStreak: bestStreakRef.current,
        teamHp: Object.fromEntries(finalState.team.map((c) => [c.id, c.hp])),
      }),
    });
    const { result } = await res.json();

    if (finalState.outcome === "lost") sfx.defeat();
    else sfx.victory();
    if (result.levelsGained > 0) setTimeout(() => sfx.levelUp(), 450);
    if (result.evolved.length > 0) setTimeout(() => sfx.evolve(), 900);

    setRewards(result);
    setScreen("over");
  }

  function nextTurn() {
    setPendingSpell(null);
    setResult(null);
    setChosen(null);
    setEliminated(null);
    setQuestion(null);
    setScreen("choosing");
  }

  // ---- keyboard ------------------------------------------------------------------------------

  /** Jump to the end of whatever beat is playing. Keeps a slower turn from being a tax. */
  const skipBeat = useCallback(() => {
    if (playingRef.current) beatsRef.current.skip();
  }, []);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (screen === "resolving") {
        if (e.key === " " || e.key === "Enter") {
          e.preventDefault();
          skipBeat();
        }
        return;
      }
      if (screen === "question" && chosen === null) {
        const n = Number(e.key);
        if (n >= 1 && n <= 4 && n - 1 !== eliminated) void answer(n - 1);
        return;
      }
      if (screen === "resolved" && (e.key === "Enter" || e.key === " ")) {
        e.preventDefault();
        nextTurn();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // ---- render -----------------------------------------------------------------------------

  const quiet = screen === "question"; // nothing moves while a question is up

  return (
    <main className={`relative min-h-screen overflow-hidden ${shake}`}>
      {/* Backdrop: pushed back so the stylised sprites don't read as pasted on. */}
      <div className="absolute inset-0 -z-10">
        <Image
          src={zoneBackground(zone.key)}
          alt=""
          fill
          priority={false}
          loading="eager"
          fetchPriority="high"
          aria-hidden
          className="object-cover"
          style={{
            filter: `blur(${zone.backdrop.blurPx}px) brightness(${zone.backdrop.brightness}) saturate(${zone.backdrop.saturate})`,
            transform: "scale(1.06)",
          }}
        />
        <div className="absolute inset-0 bg-gradient-to-b from-black/50 via-transparent to-black/85" />
      </div>

      {flare && <CastFlare element={flare} />}
      {banner && <TurnBanner text={banner.text} tone={banner.tone} element={banner.element} />}

      {/* ---- the arena ---- */}
      <section
        className="relative h-[46vh] min-h-[330px]"
        onClick={screen === "resolving" ? skipBeat : undefined}
      >
        <div className="absolute left-4 top-4 z-20 flex flex-col gap-2">
          <Nameplate
            name={you.name} level={you.level} element={you.element}
            hp={you.hp} maxHp={you.maxHp} versus={state.enemy.element}
          />
          <FocusMeter focus={state.focus} pending={pendingSpell?.focusCost ?? 0} />
        </div>

        <div className="absolute right-4 top-4 z-20">
          <Nameplate
            name={state.enemy.name} level={state.enemy.level} element={state.enemy.element}
            hp={state.enemy.hp} maxHp={state.enemy.maxHp} alignRight
          />
          {canSnare(state) && (
            <p className="mt-1 text-right text-[11px] font-semibold text-[var(--accent)]">
              weakened — {Math.round(catchChance(state.enemy, state.streak) * 100)}% catch
            </p>
          )}
        </div>

        <div className="absolute bottom-2 right-3 z-30 flex items-center gap-1">
          <button
            onClick={() => {
              const next: Speed = speed === "normal" ? "fast" : "normal";
              setSpeed(next);
              setSpeedState(next);
            }}
            className="rounded px-2 py-1 text-xs font-bold opacity-50 transition hover:opacity-100"
            title="Animation speed"
          >
            {speed === "fast" ? "▶▶" : "▶"}
          </button>
          <button
            onClick={() => {
              const next = !mute;
              setMuted(next);
              setMute(next);
              if (!next) sfx.select();
            }}
            className="rounded px-2 py-1 text-lg opacity-50 transition hover:opacity-100"
            title={mute ? "Sound off" : "Sound on"}
            aria-label={mute ? "Turn sound on" : "Turn sound off"}
          >
            {mute ? "🔇" : "🔊"}
          </button>
        </div>

        {state.streak >= 3 && !quiet && (
          <div className="streak-pulse absolute left-1/2 top-3 z-20 -translate-x-1/2 rounded-full border border-[var(--accent)] bg-black/70 px-3 py-1">
            <span className="text-sm font-black text-[var(--accent)]">{state.streak}× streak</span>
          </div>
        )}

        {/* enemy */}
        <div
          className="absolute z-10 -translate-x-1/2 -translate-y-1/2"
          style={{ left: pct(ENEMY_ANCHOR).x, top: pct(ENEMY_ANCHOR).y }}
        >
          <div
            className={`relative ${
              catchStage === "drawing"
                ? "drawn-in"
                : catchStage === "caught"
                  ? "opacity-0"
                  : catchStage === "escaped"
                    ? "snap-back"
                    : catchStage
                      ? "opacity-0"
                      : flinch === "enemy"
                        ? "hit-flinch"
                        : quiet
                          ? ""
                          : "idle-bob"
            }`}
          >
            <Sprite
              speciesKey={state.enemy.speciesKey}
              spriteKey={state.enemy.spriteKey}
              facing="left"
              size={210}
              eager
              alt={state.enemy.name}
            />
            <ContactShadow width={150} />
          </div>
        </div>

        {/* your creature, plus the player figure slot beside it */}
        <div
          className="absolute z-10 flex -translate-x-1/2 -translate-y-1/2 items-end gap-1"
          style={{ left: pct(PLAYER_ANCHOR).x, top: pct(PLAYER_ANCHOR).y }}
        >
          <PlayerFigure pose={screen === "resolved" ? "cast" : "idle"} size={140} />
          <div className={`relative ${flinch === "player" ? "hit-flinch" : quiet ? "" : "idle-bob-slow"}`}>
            <Sprite
              speciesKey={you.speciesKey}
              spriteKey={you.spriteKey}
              facing="right"
              size={185}
              eager
              alt={you.name}
            />
            <ContactShadow width={132} />
          </div>
        </div>

        {projectile && (
          <Projectile
            element={projectile}
            from={{ x: window.innerWidth * (PLAYER_ANCHOR.x / 100) + 70, y: window.innerHeight * 0.26 }}
            to={{ x: window.innerWidth * (ENEMY_ANCHOR.x / 100), y: window.innerHeight * 0.16 }}
            onArrive={() => {}}
          />
        )}

        {impact && (
          <ImpactBurst
            element={impact.element}
            at={{
              x: window.innerWidth * ((impact.at === "enemy" ? ENEMY_ANCHOR.x : PLAYER_ANCHOR.x) / 100),
              y: window.innerHeight * 0.16,
            }}
          />
        )}

        <DamageLayer floats={floats} />

        {catchStage && (
          <CatchSequence
            stage={catchStage}
            targetName={state.enemy.name}
            at={{
              x: window.innerWidth * (ENEMY_ANCHOR.x / 100),
              y: window.innerHeight * 0.14,
            }}
          />
        )}
      </section>

      {/* ---- the panel ---- */}
      <section className="relative z-20 mx-auto -mt-4 max-w-3xl px-4 pb-8">
        <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-panel)]/95 p-5 shadow-2xl backdrop-blur">
          {screen === "loading" && <p className="text-[var(--text-dim)]">…</p>}

          {screen === "choosing" && (
            <SpellPicker
              spellbook={spellbook}
              focus={state.focus}
              enemyElement={state.enemy.element}
              canSnare={canSnare(state)}
              catchChance={catchChance(state.enemy, state.streak)}
              onPick={pickSpell}
            />
          )}

          {screen === "empty" && (
            <div className="flex flex-col gap-3">
              <p className="text-lg">You&apos;ve cleared every question in this zone.</p>
              <p className="text-sm text-[var(--text-dim)]">
                Generate more content, or try a different zone.
              </p>
              <Link href={`/map/${profileId}`} className="text-[var(--accent)] underline">
                Back to the map
              </Link>
            </div>
          )}

          {screen === "resolving" && (
            <p className="text-center text-sm text-[var(--text-dim)]">
              {result?.correct ? "Correct" : "Not this time"}
              <span className="ml-2 opacity-60">· click or press space to speed up</span>
            </p>
          )}

          {question && (screen === "question" || screen === "resolved") && (
            <>
              {pendingSpell && (
                <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-[var(--text-dim)]">
                  Answer to land {pendingSpell.name}
                </p>
              )}

              {question.passage && (
                <details open className="mb-4 rounded-lg border border-[var(--border)] bg-black/30 px-4 py-3">
                  <summary className="cursor-pointer text-sm font-medium text-[var(--accent)]">
                    {question.passage.title}
                  </summary>
                  <div className="reading mt-2 whitespace-pre-wrap">{question.passage.body}</div>
                </details>
              )}

              <p className="reading mb-4">{question.stem}</p>

              <ul className="flex flex-col gap-2">
                {question.options.map((opt, i) => (
                  <li key={i}>
                    <button
                      onClick={() => answer(i)}
                      disabled={i === eliminated || screen !== "question" || chosen !== null}
                      className={optionClass({ index: i, chosen, eliminated, result, revealed: screen === "resolved" })}
                    >
                      <kbd className="mr-3 inline-block w-5 text-center text-xs text-[var(--text-dim)]">
                        {i + 1}
                      </kbd>
                      {opt}
                    </button>
                  </li>
                ))}
              </ul>

              {eliminated !== null && screen === "question" && result && (
                <div className="pop-in mt-4 rounded-lg border border-[var(--accent)]/50 bg-[var(--accent)]/10 px-4 py-3">
                  <p className="text-sm font-semibold text-[var(--accent)]">Not quite — try again.</p>
                  <p className="reading mt-1 text-[0.95rem]">{result.teach}</p>
                </div>
              )}

              {screen === "resolved" && result && (
                <>
                  <div className="mt-4 rounded-lg border border-[var(--border)] bg-[var(--bg-raised)] px-4 py-3">
                    <p className="text-sm font-semibold" style={{ color: result.correct ? "var(--good)" : "var(--bad)" }}>
                      {result.correct ? "Correct." : "The answer was:"}{" "}
                      <span className="text-[var(--text)]">{question.options[result.correctIndex]}</span>
                    </p>
                    <p className="reading mt-2 text-[0.95rem]">{result.rationales[result.correctIndex]}</p>
                    {!result.correct && chosen !== null && chosen !== result.correctIndex && (
                      <p className="reading mt-2 text-[0.95rem] text-[var(--text-dim)]">
                        You picked &ldquo;{question.options[chosen]}&rdquo; — {result.rationales[chosen]}
                      </p>
                    )}
                  </div>

                  <button
                    onClick={nextTurn}
                    className="mt-4 w-full rounded-lg bg-[var(--accent)] px-5 py-3 font-semibold text-black"
                  >
                    Next move <span className="opacity-60">(Enter)</span>
                  </button>
                </>
              )}
            </>
          )}

          {screen === "over" && rewards && (
            <BattleOver state={state} rewards={rewards} profileId={profileId} zoneKey={zone.key} />
          )}
        </div>
      </section>
    </main>
  );
}

function BattleOver({
  state, rewards, profileId, zoneKey,
}: {
  state: BattleState; rewards: Rewards; profileId: string; zoneKey: string;
}) {
  const { outcome } = state;

  return (
    <div className="pop-in text-center">
      {outcome === "caught" && (
        <p className="text-2xl font-black text-[var(--accent)]">
          {state.enemy.name} caught!
        </p>
      )}
      {outcome === "won" && (
        <p className="text-2xl font-black text-[var(--good)]">{state.enemy.name} defeated</p>
      )}
      {outcome === "lost" && (
        <>
          <p className="text-2xl font-black text-[var(--bad)]">You were driven back.</p>
          {/* Losing costs nothing but the walk back — see the no-punishment-spiral rule. */}
          <p className="mt-1 text-sm text-[var(--text-dim)]">
            Everything you learned this fight is kept.
          </p>
        </>
      )}

      <p className="mt-3 text-sm text-[var(--text-dim)]">
        +{rewards.xp} XP{rewards.gold > 0 && ` · +${rewards.gold} gold`}
      </p>

      {rewards.levelsGained > 0 && (
        <p className="mt-2 text-lg font-bold text-[var(--accent)]">
          Level {rewards.newLevel}!
        </p>
      )}

      {rewards.evolved.map((e) => (
        <p key={e.creatureId} className="mt-2 text-lg font-bold text-[var(--good)]">
          Evolved into {e.name}!
        </p>
      ))}

      {rewards.unlockedZone && (
        <p className="mt-2 text-sm font-semibold text-[var(--accent)]">
          New zone unlocked.
        </p>
      )}

      <div className="mt-5 flex justify-center gap-3">
        <a
          href={`/play/${profileId}?zone=${zoneKey}`}
          className="rounded-lg bg-[var(--accent)] px-5 py-2.5 font-semibold text-black"
        >
          Next fight
        </a>
        <Link
          href={`/map/${profileId}`}
          className="rounded-lg border border-[var(--border)] px-5 py-2.5 hover:bg-[var(--bg-raised)]"
        >
          World map
        </Link>
      </div>
    </div>
  );
}

function optionClass(a: {
  index: number; chosen: number | null; eliminated: number | null;
  result: AnswerResult | null; revealed: boolean;
}): string {
  const base = "w-full rounded-lg border px-4 py-3 text-left transition disabled:cursor-default";

  if (a.index === a.eliminated) {
    return `${base} border-[var(--border)] text-[var(--text-dim)] line-through opacity-40`;
  }
  if (a.revealed && a.result) {
    if (a.index === a.result.correctIndex) return `${base} border-[var(--good)] bg-[#0f2a18]`;
    if (a.index === a.chosen) return `${base} border-[var(--bad)] bg-[#2a1010]`;
    return `${base} border-[var(--border)] text-[var(--text-dim)]`;
  }
  return `${base} border-[var(--border)] bg-[var(--bg-raised)] hover:border-[var(--accent)]`;
}
