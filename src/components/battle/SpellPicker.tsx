"use client";

/**
 * The action menu — the step the first build didn't have.
 *
 * This is where the game lives. It shows BEFORE the question, uses icons and colour rather
 * than prose, and displays the matchup outcome up front. That last part is deliberate:
 * this is a decision, not a memory test, and a kid who reads below grade level should
 * never have to also memorise a type chart to play.
 */

import Image from "next/image";
import { elementIcon } from "@/content/assets";
import { ELEMENT_META, effectivenessLabel, type Element } from "@/content/elements";
import { canAfford, type Spell } from "@/content/spells";

const MATCHUP = {
  strong: { label: "2×", color: "var(--good)", title: "Strong against this enemy" },
  weak: { label: "½×", color: "var(--bad)", title: "Weak against this enemy" },
  neutral: { label: "", color: "", title: "" },
} as const;

export function SpellPicker({
  spellbook,
  focus,
  enemyElement,
  canSnare,
  catchChance,
  onPick,
  disabled = false,
}: {
  spellbook: Spell[];
  focus: number;
  enemyElement: Element;
  canSnare: boolean;
  /** 0-1. Shown on the button so spending Focus on a catch is an informed choice. */
  catchChance: number;
  onPick: (spell: Spell) => void;
  disabled?: boolean;
}) {
  const visible = spellbook.filter((s) => s.kind !== "snare");

  return (
    <div className="flex flex-col gap-2">
      <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-dim)]">
        Choose your move
      </p>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {visible.map((spell, i) => (
          <SpellButton
            key={spell.key}
            spell={spell}
            index={i + 1}
            focus={focus}
            enemyElement={enemyElement}
            disabled={disabled}
            onPick={onPick}
          />
        ))}

        {canSnare && (
          <SnareButton
            focus={focus}
            disabled={disabled}
            onPick={onPick}
            chance={catchChance}
            spell={spellbook.find((s) => s.kind === "snare")}
          />
        )}
      </div>
    </div>
  );
}

function SpellButton({
  spell, index, focus, enemyElement, disabled, onPick,
}: {
  spell: Spell; index: number; focus: number; enemyElement: Element;
  disabled: boolean; onPick: (s: Spell) => void;
}) {
  const affordable = canAfford(spell, focus);
  const matchup = spell.element ? effectivenessLabel(spell.element, enemyElement) : "neutral";
  const m = MATCHUP[matchup];
  const color = spell.element ? ELEMENT_META[spell.element].color : "var(--text-dim)";

  return (
    <button
      onClick={() => onPick(spell)}
      disabled={disabled || !affordable}
      title={spell.blurb}
      className="group relative flex items-center gap-2 rounded-lg border px-3 py-2.5 text-left transition disabled:cursor-not-allowed disabled:opacity-35"
      style={{
        borderColor: affordable ? `${color}55` : "var(--border)",
        background: affordable ? `${color}12` : "transparent",
      }}
    >
      <kbd className="w-4 shrink-0 text-center text-[11px] text-[var(--text-dim)]">{index}</kbd>

      {spell.element ? (
        <Image src={elementIcon(spell.element)} alt="" width={26} height={26} aria-hidden
               className="shrink-0 rounded-full" />
      ) : (
        <span className="w-[26px] shrink-0 text-center text-lg" aria-hidden>
          {spell.kind === "guard" ? "🛡" : "⚔"}
        </span>
      )}

      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold">{spell.name}</span>
        <span className="block text-[11px] text-[var(--text-dim)]">
          {spell.focusCost === 0 ? "free" : `${spell.focusCost} focus`}
        </span>
      </span>

      {m.label && (
        <span className="shrink-0 text-sm font-black" style={{ color: m.color }} title={m.title}>
          {m.label}
        </span>
      )}
    </button>
  );
}

function SnareButton({
  spell, focus, disabled, chance, onPick,
}: {
  spell: Spell | undefined; focus: number; disabled: boolean; chance: number;
  onPick: (s: Spell) => void;
}) {
  if (!spell) return null;
  const affordable = canAfford(spell, focus);
  const odds = Math.round(chance * 100);

  return (
    <button
      onClick={() => onPick(spell)}
      disabled={disabled || !affordable}
      title="Throw a binding sigil and try to catch this creature"
      className="col-span-2 flex items-center gap-2 rounded-lg border-2 border-[var(--accent)] bg-[var(--accent)]/20 px-3 py-2.5 text-left transition disabled:cursor-not-allowed disabled:opacity-35"
    >
      <span className="w-[26px] text-center text-lg" aria-hidden>◎</span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-bold text-[var(--accent)]">
          Catch <span className="tabular-nums">· {odds}%</span>
        </span>
        <span className="block text-[11px] text-[var(--text-dim)]">
          {spell.focusCost} focus · weaken it further to improve the odds
        </span>
      </span>
    </button>
  );
}
