"use client";

/**
 * The bounty board.
 *
 * Deliberately three small things, visible on the way in. The point is that opening the
 * game presents something finishable in one sitting — that's what turns it into a habit
 * rather than a thing he played once.
 */

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { BountyView } from "@/content/bounties";

export function BountyBoard({
  profileId, bounties,
}: {
  profileId: string; bounties: BountyView[];
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);

  async function claim(id: string) {
    setBusy(id);
    await fetch("/api/bounty", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ profileId, bountyId: id }),
    });
    setBusy(null);
    router.refresh();
  }

  return (
    <section className="rounded-lg border border-[var(--border)] bg-[var(--bg-panel)] p-4">
      <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-[var(--text-dim)]">
        Today&apos;s bounties
      </h2>

      <ul className="flex flex-col gap-2">
        {bounties.map((b) => {
          const pct = Math.min(100, (b.progress / b.target) * 100);

          return (
            <li key={b.id} className="flex items-center gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-2">
                  <span className={`truncate text-sm ${b.claimed ? "text-[var(--text-dim)] line-through" : ""}`}>
                    {b.title}
                  </span>
                  <span className="shrink-0 text-xs tabular-nums text-[var(--text-dim)]">
                    {Math.min(b.progress, b.target)}/{b.target}
                  </span>
                </div>
                <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-black/50">
                  <div
                    className="hp-fill h-full rounded-full"
                    style={{ width: `${pct}%`, background: b.done ? "var(--good)" : "var(--accent)" }}
                  />
                </div>
              </div>

              {b.claimed ? (
                <span className="shrink-0 text-xs text-[var(--text-dim)]">claimed</span>
              ) : b.done ? (
                <button
                  onClick={() => claim(b.id)}
                  disabled={busy === b.id}
                  className="shrink-0 rounded bg-[var(--accent)] px-3 py-1 text-xs font-bold text-black disabled:opacity-50"
                >
                  {busy === b.id ? "…" : `+${b.goldReward}g`}
                </button>
              ) : (
                <span className="shrink-0 text-xs text-[var(--text-dim)]">
                  {b.goldReward}g · {b.xpReward}xp
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
