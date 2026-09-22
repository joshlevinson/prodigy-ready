"use client";

/**
 * The battle screen.
 *
 * This component decides nothing. All of it — which phase we're in, when to load a
 * question, what a first miss does, how a turn animates, when the battle ends — lives in
 * `src/server/engine/flow/battleFlow.ts` as a pure reducer that tests drive headlessly.
 *
 * What's left here is: dispatch events, perform the effects the reducer asks for, and
 * render the current state. It used to be 19 pieces of useState and a scatter of
 * setScreen calls, and every bug shipped so far lived in that tangle.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useMachine } from "@xstate/react";
import Image from "next/image";
import Link from "next/link";
import {
  newBattle, canSnare, active, catchChance, target, fieldOf,
  type BattleState, type Combatant,
} from "@/server/engine/battle";
import { battleMachine } from "@/server/engine/flow/battleMachine";
import type { GradedAnswer } from "@/server/engine/flow/types";
import type { TurnFrame } from "@/server/engine/turnTimeline";
import { bookFor, type Spell } from "@/content/spells";
import { consumableFor, type Satchel } from "@/content/consumables";
import type { Element } from "@/content/elements";
import { zoneBackground, type ZoneKey } from "@/content/assets";
import { Sprite, ContactShadow } from "@/components/Sprite";
import { EnemyRow } from "@/components/battle/EnemyRow";
import { AllyRow, allySpot } from "@/components/battle/AllyRow";
import {
  CastFlare, DamageLayer, ImpactBurst, Projectile, type FloatingDamage,
} from "@/components/battle/Effects";
import { TurnBanner } from "@/components/battle/TurnBanner";
import { CatchSequence } from "@/components/battle/CatchSequence";
import { FocusMeter, Nameplate, PlayerFigure } from "@/components/battle/Hud";
import { TeamBar } from "@/components/battle/TeamBar";
import { SpellPicker } from "@/components/battle/SpellPicker";
import { SatchelTray } from "@/components/battle/SatchelTray";
import { initAudio, isMuted, setMuted, sfx } from "@/lib/audio";
import { getSpeed, initPacing, scale, setSpeed, type Speed } from "@/lib/pacing";

interface ZoneView {
  key: ZoneKey;
  name: string;
  domain: string;
  backdrop: { blurPx: number; brightness: number; saturate: number };
}

const ENEMY_ANCHOR = { x: 76, y: 32 };
const PLAYER_ANCHOR = { x: 24, y: 62 };

export function Battle({
  profileId, zone, team: initialTeam, enemies: initialEnemies, runNodeId = null, lure = false,
  boss = false, satchel: initialSatchel = {}, resumed,
}: {
  profileId: string;
  zone: ZoneView;
  team: Combatant[];
  enemies: Combatant[];
  /** Set when this fight is a node on a run, so health and progress carry. */
  runNodeId?: string | null;
  lure?: boolean;
  /** A boss fields the whole team, whatever the size of the pack it brought. */
  boss?: boolean;
  /** What the player is carrying when the fight starts. */
  satchel?: Satchel;
  /** A fight already in progress, restored exactly as it stood. */
  resumed?: BattleState;
}) {
  const [snapshot, send] = useMachine(battleMachine, {
    input: {
      // A resumed fight is taken as-is: re-deriving it would re-roll the field and undo
      // whatever had already happened in it.
      battle: resumed ?? newBattle(initialTeam, initialEnemies, { boss }),
      speedScale: scale(1000) / 1000,
    },
  });

  const [floats, setFloats] = useState<FloatingDamage[]>([]);
  const [mute, setMute] = useState(false);
  const [satchel, setSatchel] = useState<Satchel>(initialSatchel);
  const [speed, setSpeedState] = useState<Speed>("normal");
  const floatIdRef = useRef(0);
  /** Guards the async effects below against React's double-invoke in development. */
  const inFlightRef = useRef<string | null>(null);
  /**
   * Everyone who has stood on the field this battle, for the XP split. Accumulated rather
   * than read at the end, because a creature that fainted and was replaced still fought —
   * and would not be in the final field.
   */
  const foughtRef = useRef<Set<string>>(new Set());



  useEffect(() => {
    initAudio();
    initPacing();
    setMute(isMuted());
    setSpeedState(getSpeed());
  }, []);

  const pushFloat = useCallback(
    (
      amount: number,
      side: "enemy" | "player",
      effectiveness: FloatingDamage["effectiveness"],
      anchorOverride?: { x: number; y: number },
    ) => {
      const anchor = anchorOverride ?? (side === "enemy" ? ENEMY_ANCHOR : PLAYER_ANCHOR);
      const id = ++floatIdRef.current;
      // Just above whoever was hit. This used to be a fixed 14% of the viewport, so every
      // number floated in the same spot no matter which creature took the damage.
      setFloats((cur) => [
        ...cur,
        { id, amount, effectiveness, at: { x: anchor.x, y: Math.max(4, anchor.y - 10) } },
      ]);
      setTimeout(() => setFloats((cur) => cur.filter((f) => f.id !== id)), 1100);
    },
    [],
  );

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

  const ctx = snapshot.context;
  // Follows whoever is acting: each creature brings its own moves, so this changes as the
  // turn passes down the field and as creatures are switched in.
  const spellbook = bookFor(active(ctx.battle));

  for (const c of fieldOf(ctx.battle)) foughtRef.current.add(c.id);

  // Persist the fight between turns, so a refresh resumes it rather than rerolling the
  // encounter — which used to heal the enemy and undo the team's damage.
  const savedAtRef = useRef<number>(-1);
  useEffect(() => {
    if (!snapshot.matches("choosing")) return;
    if (ctx.battle.outcome !== null) return;
    if (savedAtRef.current === ctx.battle.turns) return;
    savedAtRef.current = ctx.battle.turns;

    void fetch("/api/battle/state", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ profileId, nodeId: runNodeId, state: ctx.battle }),
    });
  }, [snapshot, ctx.battle, profileId, runNodeId]);

  // ---- the ONLY place I/O happens -------------------------------------------------------
  // The machine is deliberately event-driven rather than using invoked actors, so that
  // @xstate/graph can explore it exhaustively. That means React owns the async work and
  // sends the answer back in.

  useEffect(() => {
    // Fire once per *entry* into a state that needs I/O, and re-arm the moment the machine
    // leaves one. This used to key on (state, item, choice), which cannot tell a retry from
    // the attempt it already sent: a first miss hands back the same question, and re-picking
    // the same option produced an identical key, so the request was dropped and the battle
    // hung in `grading` forever — taking the whole run with it.
    const token = String(snapshot.value);
    const needsIo =
      snapshot.matches("loading") || snapshot.matches("grading") || snapshot.matches("persisting");
    if (!needsIo) {
      inFlightRef.current = null;
      return;
    }
    if (inFlightRef.current === token) return;

    if (snapshot.matches("loading")) {
      inFlightRef.current = token;
      void (async () => {
        const res = await fetch("/api/question", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ profileId, zoneKey: zone.key, excludeItemIds: ctx.seenItemIds }),
        });
        const { question } = await res.json();
        send({ type: "QUESTION_LOADED", question, now: Date.now() });
      })();
      return;
    }

    if (snapshot.matches("grading") && ctx.question && ctx.chosenIndex !== null) {
      inFlightRef.current = token;
      const msElapsed = Math.max(0, Date.now() - ctx.askedAt);
      void (async () => {
        const res = await fetch("/api/answer", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            profileId, itemId: ctx.question!.itemId, choiceIndex: ctx.chosenIndex,
            msElapsed: Number.isFinite(msElapsed) ? msElapsed : 0,
            afterHint: ctx.eliminated !== null,
          }),
        });
        const { result } = (await res.json()) as { result: GradedAnswer };
        (result.correct ? sfx.correct : sfx.wrong)();
        send({ type: "ANSWER_GRADED", result });
      })();
      return;
    }

    if (snapshot.matches("persisting") && ctx.outcome) {
      inFlightRef.current = token;
      void (async () => {
        const res = await fetch("/api/battle/finish", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            profileId, outcome: ctx.outcome, enemies: ctx.packFaced,
            caughtSpeciesKeys: ctx.battle.caughtSpeciesKeys, zoneKey: zone.key,
            teamHp: Object.fromEntries(ctx.battle.team.map((c) => [c.id, c.hp])),
            bestStreak: ctx.bestStreak,
            fought: [...foughtRef.current],
          }),
        });
        const { result } = await res.json();

        // Carry damage back into the run, and mark the node cleared. A loss ends the
        // run — but everything earned on the way there has already been written.
        if (runNodeId) {
          const teamHp = Object.fromEntries(ctx.battle.team.map((c) => [c.id, c.hp]));
          await fetch("/api/run", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(
              ctx.outcome === "lost"
                ? { profileId, action: "leave" }
                : { profileId, action: "complete", teamHp },
            ),
          });
        }

        if (ctx.outcome === "lost") sfx.defeat();
        else sfx.victory();
        if (result.levelsGained > 0) setTimeout(() => sfx.levelUp(), 450);
        if (result.evolved.length > 0) setTimeout(() => sfx.evolve(), 900);

        send({ type: "OUTCOME_PERSISTED", rewards: result });
      })();
    }
  }, [snapshot, ctx, profileId, zone.key, send, runNodeId]);

  // Frames drive sound and damage numbers as they come up.
  const frame = snapshot.matches("animating") ? ctx.frames[ctx.cursor] : null;
  const frameKey = frame ? `${ctx.cursor}:${frame.label}` : null;
  const lastFrameRef = useRef<string | null>(null);

  useEffect(() => {
    if (!frame || frameKey === lastFrameRef.current) return;
    lastFrameRef.current = frameKey;
    for (const spawn of frame.spawns) {
      pushFloat(
        spawn.amount, spawn.side, spawn.effectiveness,
        anchorFor(ctx.battle, spawn.combatantId),
      );
    }
    playSound(frame.sound, currentSpell(ctx.spellKey, spellbook)?.element ?? null);
  }, [frame, frameKey, pushFloat, playSound, ctx.spellKey, spellbook]);

  // ---- keyboard -------------------------------------------------------------------------

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (snapshot.matches("animating")) {
        if (e.key === " " || e.key === "Enter") {
          e.preventDefault();
          send({ type: "SKIP" });
        }
        return;
      }
      if (snapshot.matches("asking")) {
        const n = Number(e.key);
        if (n >= 1 && n <= 4) send({ type: "ANSWER", choiceIndex: n - 1, now: Date.now() });
        return;
      }
      if (snapshot.matches("reviewing") && (e.key === "Enter" || e.key === " ")) {
        e.preventDefault();
        send({ type: "CONTINUE" });
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [snapshot, send]);

  // ---- derived view -----------------------------------------------------------------
  // Everything below is read off the machine. The component holds no opinion about what
  // phase the battle is in.

  const battle = ctx.battle;
  const you = active(battle);
  const quiet = snapshot.matches("asking");
  const question = ctx.question;
  const result = ctx.result;
  const chosenIndex = ctx.chosenIndex;
  const eliminated = snapshot.matches("asking") ? ctx.eliminated : null;
  const revealed = snapshot.matches("reviewing");
  const spellInFlight = currentSpell(ctx.spellKey, spellbook);
  /**
   * What we are aiming at — or nothing, once the last creature has been caught and
   * removed from the pack. Every use below has to survive that, because the outcome
   * screen renders over an empty field.
   */
  const aim = target(battle);
  // The pack is emptied as creatures are caught, so remember a name for the end screen.
  const lastFoeName =
    battle.enemies[0]?.name ?? ctx.packFaced[0]?.name ?? "The pack";

  return (
    <main className={`relative min-h-screen overflow-hidden ${frame?.shake ?? ""}`}>
      <div className="absolute inset-0 -z-10">
        <Image
          src={zoneBackground(zone.key)} alt="" fill aria-hidden loading="eager"
          fetchPriority="high" className="object-cover"
          style={{
            filter: `blur(${zone.backdrop.blurPx}px) brightness(${zone.backdrop.brightness}) saturate(${zone.backdrop.saturate})`,
            transform: "scale(1.06)",
          }}
        />
        <div className="absolute inset-0 bg-gradient-to-b from-black/50 via-transparent to-black/85" />
      </div>

      {frame?.flare && <CastFlare element={frame.flare} />}
      {frame?.banner && (
        <TurnBanner text={frame.banner.text} tone={frame.banner.tone} element={frame.banner.element} />
      )}

      <section
        className="relative h-[46vh] min-h-[330px]"
        onClick={snapshot.matches("animating") ? () => send({ type: "SKIP" }) : undefined}
      >
        <div className="absolute left-4 top-4 z-30 flex flex-col gap-2">
          <Nameplate
            name={you.name} level={you.level} element={you.element}
            hp={you.hp} maxHp={you.maxHp} versus={aim?.element}
          />
          <FocusMeter focus={battle.focus} />
          <TeamBar
            team={battle.team}
            field={battle.field}
            canSwitch={snapshot.matches("choosing")}
            onSwitch={(index) => {
              sfx.select();
              send({ type: "SWITCH_TO", index });
            }}
          />
        </div>

        {aim && canSnare(battle) && snapshot.matches("choosing") && (
          <p className="absolute right-4 top-1 z-20 text-right text-[11px] font-semibold text-[var(--accent)]">
            {aim?.name} weakened — {aim ? Math.round(catchChance(aim, battle.streak) * 100) : 0}% catch
          </p>
        )}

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
            aria-label={mute ? "Turn sound on" : "Turn sound off"}
          >
            {mute ? "🔇" : "🔊"}
          </button>
        </div>

        {battle.streak >= 3 && !quiet && (
          <div className="streak-pulse absolute left-1/2 top-3 z-20 -translate-x-1/2 rounded-full border border-[var(--accent)] bg-black/70 px-3 py-1">
            <span className="text-sm font-black text-[var(--accent)]">{battle.streak}× streak</span>
          </div>
        )}

        <EnemyRow
          enemies={battle.enemies}
          targetIndex={battle.targetIndex}
          playerElement={you.element}
          frame={frame}
          quiet={quiet}
          selectable={snapshot.matches("choosing")}
          onTarget={(index) => {
            sfx.select();
            send({ type: "SET_TARGET", index });
          }}
        />

        <div className="absolute z-10 -translate-x-1/2 -translate-y-1/2"
             style={{ left: `${PLAYER_ANCHOR.x - 13}%`, top: `${PLAYER_ANCHOR.y + 4}%` }}>
          <PlayerFigure pose={snapshot.matches("animating") ? "cast" : "idle"} size={140} />
        </div>

        <AllyRow
          field={fieldOf(battle)}
          activeId={you.id}
          frame={frame}
          quiet={quiet}
          selectable={snapshot.matches("choosing")}
          onTakeTurn={(slot) => {
            const index = battle.field[slot];
            if (index === undefined) return;
            sfx.select();
            send({ type: "SWITCH_TO", index });
          }}
        />

        {frame?.projectile && (
          <Projectile
            key={`${frame.projectile.fromId}->${frame.projectile.toId}`}
            element={frame.projectile.element}
            from={anchorFor(battle, frame.projectile.fromId)}
            to={anchorFor(battle, frame.projectile.toId)}
          />
        )}

        {frame?.impact && (
          <ImpactBurst
            element={frame.impact.element}
            at={anchorFor(battle, frame.impact.combatantId)}
          />
        )}

        <DamageLayer floats={floats} />

        {frame?.catchStage && (
          <CatchSequence
            stage={frame.catchStage}
            targetName={battle.enemies.find((e) => e.id === frame.catchTargetId)?.name ??
              ctx.packFaced.find((e) => e.id === frame.catchTargetId)?.name ??
              "It"}
            at={anchorFor(battle, frame.catchTargetId)}
          />
        )}
      </section>

      <section className="relative z-20 mx-auto -mt-4 max-w-3xl px-4 pb-8">
        <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-panel)]/95 p-5 shadow-2xl backdrop-blur">
          {snapshot.matches("loading") && <p className="text-[var(--text-dim)]">…</p>}

          {snapshot.matches("choosing") && (
            <SpellPicker
              spellbook={spellbook}
              focus={battle.focus}
              enemyElement={aim?.element ?? you.element}
              canSnare={canSnare(battle)}
              catchChance={aim ? catchChance(aim, battle.streak) : 0}
              onPick={(spell: Spell) => {
                sfx.select();
                send({ type: "CHOOSE_SPELL", spellKey: spell.key });
              }}
            />
          )}

          {snapshot.matches("choosing") && (
            <SatchelTray
              satchel={satchel}
              usable
              onUse={(itemKey) => {
                // Spent on the server first: the count is what keeps a satchel from being
                // a way to never answer another question, so the page does not get to
                // decide it still has one.
                void (async () => {
                  const res = await fetch("/api/satchel", {
                    method: "POST",
                    headers: { "content-type": "application/json" },
                    body: JSON.stringify({ profileId, itemKey }),
                  });
                  if (!res.ok) return;
                  const { satchel: left } = await res.json();
                  setSatchel(left);
                  sfx.select();
                  send({ type: "USE_ITEM", item: consumableFor(itemKey) });
                })();
              }}
            />
          )}

          {snapshot.matches("exhausted") && (
            <div className="flex flex-col gap-3">
              <p className="text-lg">You&apos;ve cleared every question in this zone.</p>
              <Link href={`/map/${profileId}`} className="text-[var(--accent)] underline">
                Back to the map
              </Link>
            </div>
          )}

          {snapshot.matches("animating") && (
            <p className="text-center text-sm text-[var(--text-dim)]">
              {result?.correct ? "Correct" : "Not this time"}
              <span className="ml-2 opacity-60">· click or press space to speed up</span>
            </p>
          )}

          {question && (snapshot.matches("asking") || snapshot.matches("reviewing")) && (
            <>
              <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-[var(--text-dim)]">
                Answer to land {spellInFlight?.name ?? "your move"}
              </p>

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
                      onClick={() => send({ type: "ANSWER", choiceIndex: i, now: Date.now() })}
                      disabled={i === eliminated || !snapshot.matches("asking")}
                      className={optionClass({ index: i, chosen: chosenIndex, eliminated, result, revealed })}
                    >
                      <kbd className="mr-3 inline-block w-5 text-center text-xs text-[var(--text-dim)]">
                        {i + 1}
                      </kbd>
                      {opt}
                    </button>
                  </li>
                ))}
              </ul>

              {snapshot.matches("asking") && ctx.teach && (
                <div className="pop-in mt-4 rounded-lg border border-[var(--accent)]/50 bg-[var(--accent)]/10 px-4 py-3">
                  <p className="text-sm font-semibold text-[var(--accent)]">Not quite — try again.</p>
                  <p className="reading mt-1 text-[0.95rem]">{ctx.teach}</p>
                </div>
              )}

              {revealed && result && (
                <>
                  <div className="mt-4 rounded-lg border border-[var(--border)] bg-[var(--bg-raised)] px-4 py-3">
                    <p className="text-sm font-semibold"
                       style={{ color: result.correct ? "var(--good)" : "var(--bad)" }}>
                      {result.correct ? "Correct." : "The answer was:"}{" "}
                      <span className="text-[var(--text)]">{question.options[result.correctIndex]}</span>
                    </p>
                    <p className="reading mt-2 text-[0.95rem]">{result.rationales?.[result.correctIndex] ?? ctx.teach}</p>
                    {!result.correct && chosenIndex !== null && chosenIndex !== result.correctIndex && (
                      <p className="reading mt-2 text-[0.95rem] text-[var(--text-dim)]">
                        You picked &ldquo;{question.options[chosenIndex]}&rdquo;.{" "}
                        {result.rationales?.[chosenIndex] ?? ""}
                      </p>
                    )}
                  </div>

                  <button onClick={() => send({ type: "CONTINUE" })}
                          className="mt-4 w-full rounded-lg bg-[var(--accent)] px-5 py-3 font-semibold text-black">
                    Next move <span className="opacity-60">(Enter)</span>
                  </button>
                </>
              )}
            </>
          )}

          {snapshot.matches("persisting") && (
            <p className="text-center text-sm text-[var(--text-dim)]">…</p>
          )}

          {snapshot.matches("finished") && (
            <BattleOver
              outcome={ctx.outcome!}
              enemyName={lastFoeName}
              rewards={ctx.rewards}
              profileId={profileId}
              zoneKey={zone.key}
              runNodeId={runNodeId}
            />
          )}
        </div>
      </section>
    </main>
  );
}

/**
 * Where a pack member sits on screen. Damage numbers, impacts and the catch sigil all
 * have to land on the creature they belong to, not on a fixed "enemy side".
 * Mirrors the layout in EnemyRow.
 */
const PACK_LAYOUT: Record<number, Array<{ x: number; y: number }>> = {
  1: [{ x: 74, y: 42 }],
  2: [{ x: 83, y: 36 }, { x: 60, y: 50 }],
  3: [{ x: 87, y: 32 }, { x: 70, y: 43 }, { x: 52, y: 54 }],
};

/**
 * Where a combatant stands, as a share of the arena.
 *
 * Both sides now have several creatures out, so this has to resolve YOUR creatures too —
 * it used to answer "not an enemy" with a single fixed player anchor, which would drop
 * every impact and damage number onto the same spot however many were on the field.
 */
function anchorFor(battle: BattleState, combatantId: string | null) {
  const enemy = battle.enemies.findIndex((e) => e.id === combatantId);
  if (enemy >= 0) {
    const layout = PACK_LAYOUT[Math.min(3, battle.enemies.length)] ?? PACK_LAYOUT[1];
    return layout[enemy] ?? layout[layout.length - 1];
  }

  const slot = battle.field.findIndex((i) => battle.team[i]?.id === combatantId);
  if (slot >= 0) return allySpot(battle.field.length, slot);

  return PLAYER_ANCHOR;
}

/** Which spell is in flight, read off the machine's context. */
function currentSpell(spellKey: string | null, spellbook: Spell[]): Spell | null {
  return spellKey ? (spellbook.find((s) => s.key === spellKey) ?? null) : null;
}

/** Our creature stands on the left, so it lunges rightward at the pack. */
function playerSpriteClass(frame: TurnFrame | null, creatureId: string, quiet: boolean): string {
  if (frame?.lunge?.combatantId === creatureId) {
    return frame.lunge.phase === "windup" ? "windup-right" : "lunge-right";
  }
  if (frame?.flinch?.combatantId === creatureId) return "hit-flinch";
  return quiet ? "" : "idle-bob-slow";
}

function enemyClass(frame: TurnFrame | null, quiet: boolean): string {
  if (frame?.catchStage === "drawing") return "drawn-in";
  if (frame?.catchStage === "escaped") return "snap-back";
  if (frame?.catchStage) return "opacity-0";
  if (frame?.flinch?.side === "enemy") return "hit-flinch";
  return quiet ? "" : "idle-bob";
}

function BattleOver({
  outcome, enemyName, rewards, profileId, zoneKey, runNodeId,
}: {
  outcome: "won" | "lost" | "caught";
  enemyName: string;
  rewards: {
    xp: number; gold: number; levelsGained: number; newLevel: number;
    evolved: Array<{ creatureId: string; name: string }>;
    caught: Array<{ id: string; name: string }>;
    unlockedZone: string | null;
  } | null;
  profileId: string;
  zoneKey: string;
  runNodeId: string | null;
}) {
  const back = runNodeId ? `/zone/${profileId}/${zoneKey}` : `/map/${profileId}`;
  return (
    <div className="pop-in text-center">
      {outcome === "caught" && (
        <p className="text-2xl font-black text-[var(--accent)]">
          {rewards?.caught.length === 1 ? `${rewards.caught[0].name} caught!` : "Pack caught!"}
        </p>
      )}
      {outcome === "won" && <p className="text-2xl font-black text-[var(--good)]">{enemyName} defeated</p>}
      {outcome === "lost" && (
        <>
          <p className="text-2xl font-black text-[var(--bad)]">You were driven back.</p>
          <p className="mt-1 text-sm text-[var(--text-dim)]">
            {runNodeId
              ? "The route ends here — but everything you earned along it is yours."
              : "Everything you learned this fight is kept."}
          </p>
        </>
      )}

      {rewards && (
        <>
          <p className="mt-3 text-sm text-[var(--text-dim)]">
            +{rewards.xp} XP{rewards.gold > 0 && ` · +${rewards.gold} gold`}
          </p>
          {rewards.levelsGained > 0 && (
            <p className="mt-2 text-lg font-bold text-[var(--accent)]">Level {rewards.newLevel}!</p>
          )}
          {rewards.caught.length > 0 && outcome !== "caught" && (
            <p className="mt-2 text-sm font-semibold text-[var(--accent)]">
              Caught {rewards.caught.map((c) => c.name).join(", ")}
            </p>
          )}
          {rewards.evolved.map((e) => (
            <p key={e.creatureId} className="mt-2 text-lg font-bold text-[var(--good)]">
              Evolved into {e.name}!
            </p>
          ))}
          {rewards.unlockedZone && (
            <p className="mt-2 text-sm font-semibold text-[var(--accent)]">New zone unlocked.</p>
          )}
        </>
      )}

      <div className="mt-5 flex justify-center gap-3">
        <a href={back} className="rounded-lg bg-[var(--accent)] px-5 py-2.5 font-semibold text-black">
          {!runNodeId ? "Next fight" : outcome === "lost" ? "Set out again" : "Back to the route"}
        </a>
        <Link href={`/map/${profileId}`}
              className="rounded-lg border border-[var(--border)] px-5 py-2.5 hover:bg-[var(--bg-raised)]">
          World map
        </Link>
      </div>
    </div>
  );
}

function optionClass(a: {
  index: number; chosen: number | null; eliminated: number | null;
  result: GradedAnswer | null; revealed: boolean;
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

/** Exposed so tests can assert effects land on the sprites rather than on hardcoded spots. */
export const PACK_LAYOUT_FOR_TEST = PACK_LAYOUT;
