"use client";

/**
 * What you are carrying, and spending it.
 *
 * Only shown when there is something to spend and a turn to spend it on. Using one costs
 * the turn and asks no question — which is exactly why it sits beside the moves rather
 * than inside them: it is a different kind of decision.
 */

import { CONSUMABLES, countOf, type Satchel } from "@/content/consumables";

export function SatchelTray({
  satchel, usable, onUse,
}: {
  satchel: Satchel;
  /** False while a question is up or a turn is playing out. */
  usable: boolean;
  onUse: (itemKey: string) => void;
}) {
  const carried = CONSUMABLES.filter((c) => countOf(satchel, c.key) > 0);
  if (carried.length === 0) return null;

  return (
    <div className="mt-3 flex flex-wrap items-center gap-2">
      <span className="text-[11px] font-bold uppercase tracking-widest text-[var(--text-dim)]">
        Satchel
      </span>
      {carried.map((item) => {
        const count = countOf(satchel, item.key);
        return (
          <button
            key={item.key}
            onClick={() => usable && onUse(item.key)}
            disabled={!usable}
            title={`${item.blurb} — costs your turn, asks no question.`}
            aria-label={`Use ${item.name}, ${count} left`}
            className="rounded-lg border border-[var(--border)] bg-[var(--bg-raised)] px-3 py-1.5
                       text-left transition hover:border-[var(--good)] disabled:opacity-45
                       disabled:hover:border-[var(--border)]"
          >
            <span className="text-sm font-semibold">{item.name}</span>
            <span className="ml-2 text-xs tabular-nums text-[var(--text-dim)]">×{count}</span>
          </button>
        );
      })}
    </div>
  );
}
