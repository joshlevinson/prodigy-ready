/**
 * A turn, as data.
 *
 * WHY THIS EXISTS. Turn presentation used to be an async function in the React component
 * that interleaved `setState` with `await wait(...)`. That function *was* the timeline, so
 * the only way to ask "what is on screen 2 seconds in?" was to open a browser, play a
 * fight by hand, and screenshot it. Three real bugs shipped behind that:
 *
 *   - two damage numbers written to one state slot, so the first was destroyed mid-float
 *   - the fully-resolved state applied at the first impact, so the player's health
 *     dropped before the enemy had visibly attacked
 *   - a catch step that could fail to emit completion, soft-locking the battle
 *
 * Not one of those is a question about pixels. They are all assertions about what is true
 * at step N — so the timeline becomes a pure array of frames that a test can walk with no
 * clock, no DOM and no browser, and the component becomes a dumb player of those frames.
 *
 * The catch sequence is folded in here too, rather than being a component with its own
 * timers. That removes the soft-lock hazard by construction instead of testing for it.
 */

import type { Element } from "@/content/elements";
import type { Spell } from "@/content/spells";
import type { BattleState, TurnEvent } from "./battle";

export type BannerTone = "player" | "enemy" | "callout";
/** How hard a hit landed. A heal is not a hit, so it is not one of these. */
export type HitEffectiveness = "strong" | "neutral" | "weak";
/** What a floating number over a creature can mean. */
export type Effectiveness = HitEffectiveness | "heal";
export type CatchStage = "drawing" | "held" | "shake1" | "shake2" | "shake3" | "caught" | "escaped";

export interface DamageSpawn {
  amount: number;
  side: "enemy" | "player";
  effectiveness: Effectiveness;
  /** Which combatant the number floats over — a pack needs this to place it. */
  combatantId: string;
}

export interface TurnFrame {
  /** A label naming the beat. Tests read these; it also makes failures legible. */
  label: string;
  /** How the battle should APPEAR during this frame — not the final state. */
  state: BattleState;
  banner: { text: string; tone: BannerTone; element?: Element | null } | null;
  /** Damage numbers that begin their float at the start of this frame. */
  spawns: DamageSpawn[];
  /**
   * A projectile in flight, with its route. Carrying the endpoints here rather than
   * hardcoding "player to enemy" in the component is what lets an ENEMY attack be
   * animated the same way a player attack is.
   */
  projectile: { element: Element; fromId: string; toId: string } | null;
  /** An attacker winding up or driving forward. */
  lunge: { combatantId: string; phase: "windup" | "strike" } | null;
  impact: { element: Element; side: "enemy" | "player"; combatantId: string } | null;
  flinch: { side: "enemy" | "player"; combatantId: string } | null;
  shake: "" | "shake-sm" | "shake-lg";
  flare: Element | null;
  /** Null when no catch is in progress. */
  catchStage: CatchStage | null;
  /** Which pack member the catch sequence is playing over. */
  catchTargetId: string | null;
  /** Sound to fire as this frame begins. */
  sound:
    | { kind: "cast"; element: Element | null }
    | { kind: "impact"; effectiveness: HitEffectiveness }
    | { kind: "hurt" }
    | { kind: "snare" }
    | { kind: "thump" }
    | { kind: "caught" }
    | { kind: "escaped" }
    | null;
  /** How long this frame is held before the next, pre-speed-scaling. */
  holdMs: number;
}

/** Beat durations, in one place so the rhythm of a turn is readable and tunable. */
export const BEAT = {
  answerSettles: 550,
  announce: 600,
  projectile: 340,
  /** The telegraph before an attack commits. */
  windup: 260,
  strike: 750,
  hold: 400,
  callout: 450,
  announceEnemy: 500,
  enemyStrike: 600,
  holdShort: 350,
  catchBind: 620,
  catchDraw: 700,
  catchShake: 430,
  catchRest: 480,
  catchResult: 1100,
} as const;

const EMPTY = {
  banner: null,
  spawns: [] as DamageSpawn[],
  projectile: null,
  lunge: null,
  impact: null,
  flinch: null,
  shake: "" as const,
  flare: null,
  catchStage: null,
  catchTargetId: null,
  sound: null,
};

/**
 * Expand a resolved turn into the frames that present it.
 *
 * `before` is the state as it looked when the question was asked; `after` is what the
 * engine produced. Health is applied INCREMENTALLY across frames — never by dropping
 * `after` in at the first impact, which is what leaked the enemy's counterattack onto the
 * player's health bar before the enemy had done anything.
 */
export function turnTimeline(
  before: BattleState,
  after: BattleState,
  events: readonly TurnEvent[],
  spell: Spell | null,
  /** Shown when the turn was an item rather than a move. */
  itemName?: string,
): TurnFrame[] {
  const frames: TurnFrame[] = [];
  let shown = before;
  const element = spell?.element ?? null;

  const push = (label: string, holdMs: number, over: Partial<TurnFrame> = {}) => {
    frames.push({ label, state: shown, holdMs, ...EMPTY, ...over });
  };

  // The answer lands. Nothing moves — he reads whether he got it.
  push("answer-settles", BEAT.answerSettles);

  for (const ev of events) {
    switch (ev.type) {
      case "hint-offered":
        // Handled by the question UI, not by the turn presentation.
        break;

      case "player-hit": {
        const attacker = shown.team[shown.activeIndex];
        const struck = shown.enemies.find((e) => e.id === ev.targetId) ?? shown.enemies[0];
        push("announce-player", BEAT.announce, {
          banner: {
            text: `${attacker.name} uses ${spell?.name ?? "Strike"}`,
            tone: "player",
            element,
          },
          sound: { kind: "cast", element },
          flare: element,
        });

        push("player-windup", BEAT.windup, {
          lunge: { combatantId: attacker.id, phase: "windup" },
          flare: element,
        });

        push("projectile", BEAT.projectile, {
          lunge: { combatantId: attacker.id, phase: "strike" },
          ...(element ? { projectile: { element, fromId: attacker.id, toId: struck.id } } : {}),
          flare: element,
        });

        // Only the struck ENEMY's health moves here.
        shown = {
          ...shown,
          enemies: shown.enemies.map((e) =>
            e.id === ev.targetId ? { ...e, hp: Math.max(0, e.hp - ev.damage) } : e,
          ),
          focus: after.focus,
          streak: after.streak,
        };
        push("player-strike", BEAT.strike, {
          impact: element ? { element, side: "enemy", combatantId: struck.id } : null,
          flinch: { side: "enemy", combatantId: struck.id },
          spawns: [
            { amount: ev.damage, side: "enemy", effectiveness: ev.effectiveness, combatantId: struck.id },
          ],
          shake: ev.effectiveness === "strong" ? "shake-lg" : "shake-sm",
          sound: { kind: "impact", effectiveness: ev.effectiveness },
          flare: element,
        });

        push("hold", BEAT.hold);

        if (ev.effectiveness !== "neutral") {
          push("callout", BEAT.callout, {
            banner: {
              text: ev.effectiveness === "strong" ? "Super effective!" : "Not very effective",
              tone: "callout",
            },
          });
        }
        break;
      }

      case "spell-fizzled":
        push("fizzle", BEAT.announce, {
          banner: { text: `${spell?.name ?? "The spell"} fizzled`, tone: "enemy" },
        });
        break;

      case "party-healed": {
        const mender = shown.team[shown.activeIndex];
        push("announce-heal", BEAT.announce, {
          banner: { text: `${mender.name} mends the party`, tone: "player" },
          sound: { kind: "cast", element: null },
        });

        shown = {
          ...shown,
          team: shown.team.map((c) => {
            const got = ev.amounts.find((a) => a.combatantId === c.id);
            return got ? { ...c, hp: Math.min(c.maxHp, c.hp + got.amount) } : c;
          }),
        };

        push("heal-lands", BEAT.strike, {
          spawns: ev.amounts.map((a) => ({
            amount: a.amount,
            side: "player" as const,
            effectiveness: "heal" as const,
            combatantId: a.combatantId,
          })),
          sound: { kind: "thump" },
        });
        push("hold", BEAT.hold);
        break;
      }

      case "item-used": {
        push("announce-item", BEAT.announce, {
          banner: { text: `${itemName ?? "An item"} used`, tone: "player" },
          sound: { kind: "cast", element: null },
        });

        shown = {
          ...shown,
          team: shown.team.map((c) => {
            const got = ev.amounts.find((a) => a.combatantId === c.id);
            return got ? { ...c, hp: Math.min(c.maxHp, c.hp + got.amount) } : c;
          }),
        };

        push("item-lands", BEAT.strike, {
          spawns: ev.amounts.map((a) => ({
            amount: a.amount,
            side: "player" as const,
            effectiveness: "heal" as const,
            combatantId: a.combatantId,
          })),
          sound: { kind: "thump" },
        });
        push("hold", BEAT.hold);
        break;
      }

      case "guard-raised":
        push("guard", BEAT.announce, {
          banner: { text: `${shown.team[shown.activeIndex].name} braces`, tone: "player" },
        });
        break;

      case "catch-attempt": {
        const quarry = shown.enemies.find((e) => e.id === ev.targetId) ?? shown.enemies[0];
        push("catch-bind", BEAT.catchBind, {
          banner: { text: `${quarry.name} is bound!`, tone: "callout" },
          sound: { kind: "snare" },
          catchTargetId: quarry.id,
        });
        // Three shakes with silence between. The silence is the mechanism — it is what
        // makes the third shake tense rather than just another frame.
        push("catch-draw", BEAT.catchDraw, { catchStage: "drawing", catchTargetId: quarry.id });

        for (const stage of ["shake1", "shake2", "shake3"] as const) {
          push(`catch-${stage}`, BEAT.catchShake, {
            catchStage: stage, catchTargetId: quarry.id, sound: { kind: "thump" },
          });
          push(`catch-rest-after-${stage}`, BEAT.catchRest, {
            catchStage: "held", catchTargetId: quarry.id,
          });
        }

        push("catch-result", BEAT.catchResult, {
          catchStage: ev.success ? "caught" : "escaped",
          catchTargetId: quarry.id,
          sound: ev.success ? { kind: "caught" } : { kind: "escaped" },
        });

        if (ev.success) {
          shown = { ...shown, enemies: shown.enemies.filter((e) => e.id !== ev.targetId) };
        }
        break;
      }

      case "enemy-hit": {
        // An enemy attack is built from the SAME beats as the player's — announce, wind
        // up, travel, land. It used to be a single small shake on our creature, which
        // read as "something happened" rather than "it attacked me".
        const attacker = shown.enemies.find((e) => e.id === ev.sourceId) ?? shown.enemies[0];
        // Each enemy picks its own defender now, so the hit has to land on the creature the
        // engine actually struck — not on whoever happens to be taking the turn.
        const defenderIndex = shown.team.findIndex((c) => c.id === ev.targetId);
        const defender = shown.team[defenderIndex] ?? shown.team[shown.activeIndex];

        push("announce-enemy", BEAT.announceEnemy, {
          banner: { text: `${attacker.name} strikes back`, tone: "enemy" },
        });

        // Telegraph: pull back before committing, so the hit is something you see coming.
        push("enemy-windup", BEAT.windup, {
          lunge: { combatantId: attacker.id, phase: "windup" },
          flare: attacker.element,
        });

        push("enemy-lunge", BEAT.projectile, {
          lunge: { combatantId: attacker.id, phase: "strike" },
          projectile: { element: attacker.element, fromId: attacker.id, toId: defender.id },
          flare: attacker.element,
        });

        // Only OUR health moves here.
        shown = {
          ...shown,
          team: shown.team.map((c) =>
            c.id === defender.id ? { ...c, hp: Math.max(0, c.hp - ev.damage) } : c,
          ),
        };

        // Shake scales with how much it hurt, so a big hit lands like one.
        const bite = ev.damage / Math.max(1, defender.maxHp);
        push("enemy-strike", BEAT.enemyStrike, {
          impact: { element: attacker.element, side: "player", combatantId: defender.id },
          flinch: { side: "player", combatantId: defender.id },
          spawns: [
            {
              amount: ev.damage, side: "player", effectiveness: "neutral",
              combatantId: defender.id,
            },
          ],
          shake: bite >= 0.18 ? "shake-lg" : "shake-sm",
          sound: { kind: "impact", effectiveness: "neutral" },
        });
        push("hold-short", BEAT.holdShort);
        break;
      }

      case "creature-fainted": {
        const downed = after.team.find((c) => c.id === ev.combatantId);
        push("fainted", BEAT.announce, {
          banner: { text: `${downed?.name ?? "Your creature"} is down`, tone: "enemy" },
        });
        break;
      }

      case "swapped-in": {
        const next = after.team.find((c) => c.id === ev.combatantId);
        shown = { ...shown, activeIndex: after.activeIndex };
        push("swap", BEAT.announce, {
          banner: { text: `${next?.name ?? "Next up"} steps in`, tone: "player" },
        });
        break;
      }

      case "enemy-down": {
        const downed = shown.enemies.find((e) => e.id === ev.combatantId);
        push("enemy-down", BEAT.announce, {
          banner: { text: `${downed?.name ?? "It"} falls`, tone: "player" },
        });
        break;
      }

      case "enemy-defeated":
      case "player-defeated":
        // The outcome screen covers these; no extra beat needed.
        break;
    }
  }

  return frames;
}

/** Total duration of a turn, pre-speed-scaling. Useful for asserting pacing. */
export function timelineDuration(frames: readonly TurnFrame[]): number {
  return frames.reduce((sum, f) => sum + f.holdMs, 0);
}
