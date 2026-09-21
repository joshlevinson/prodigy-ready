"use client";

/**
 * What you see when you walk into a zone and there is no run underway.
 *
 * Setting out is a deliberate act. The screen used to resume-or-start in one line, so
 * arriving after a loss silently built a fresh map and the fight you had just finished
 * appeared never to have happened. Whatever ended the last run, it gets said out loud —
 * and the standing promise is repeated, because it is the whole reason the stakes are
 * safe: nothing earned is ever taken back.
 */

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ZoneArrival } from "@/server/repo/runs";

type Ended = Extract<ZoneArrival, { kind: "ended" }>;
type Elsewhere = Extract<ZoneArrival, { kind: "elsewhere" }>;

const HEADLINE: Record<Ended["status"], string> = {
  won: "You cleared the route.",
  lost: "Your team was driven back.",
  left: "You stepped off the route.",
};

export function ZoneGate({
  profileId, zone, arrival, elsewhereName,
}: {
  profileId: string;
  zone: { key: string; name: string; blurb: string };
  arrival: Exclude<ZoneArrival, { kind: "active" }>;
  /** Display name of the zone holding an unfinished run, when there is one. */
  elsewhereName?: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function setOut() {
    setBusy(true);
    await fetch("/api/run", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ profileId, action: "start", zoneKey: zone.key }),
    });
    router.refresh();
  }

  const ended = arrival.kind === "ended" ? (arrival as Ended) : null;
  const other = arrival.kind === "elsewhere" ? (arrival as Elsewhere) : null;

  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center gap-6 px-6 py-12">
      <div>
        <p className="text-sm uppercase tracking-widest text-[var(--text-dim)]">{zone.name}</p>
        <h1 className="mt-1 text-3xl font-black">
          {ended ? HEADLINE[ended.status] : other ? "One route at a time." : zone.name}
        </h1>
      </div>

      {ended && (
        <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-raised)] p-5">
          <p className="text-lg font-semibold">
            You cleared {ended.cleared} of {ended.total} stops.
          </p>
          <p className="mt-2 text-sm text-[var(--text-dim)]">
            Every scrap of XP, every coin and every creature you caught is already yours.
            Setting out again lays down a new route.
          </p>
        </div>
      )}

      {other && (
        <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-raised)] p-5">
          <p className="text-lg font-semibold">
            You are partway through {elsewhereName ?? other.zoneKey} — {other.cleared} of{" "}
            {other.total} stops cleared.
          </p>
          <p className="mt-2 text-sm text-[var(--text-dim)]">
            Setting out here leaves that route behind. You keep what you earned there, but
            those stops will have to be walked again.
          </p>
        </div>
      )}

      {arrival.kind === "none" && (
        <p className="text-[var(--text-dim)]">{zone.blurb}</p>
      )}

      <div className="flex flex-wrap gap-3">
        {other && (
          <Link
            href={`/zone/${profileId}/${other.zoneKey}`}
            className="rounded-lg bg-[var(--accent)] px-5 py-2.5 font-semibold text-black"
          >
            Back to that route
          </Link>
        )}
        <button
          onClick={setOut}
          disabled={busy}
          className={
            other
              ? "rounded-lg border border-[var(--border)] px-5 py-2.5 hover:bg-[var(--bg-raised)] disabled:opacity-50"
              : "rounded-lg bg-[var(--accent)] px-5 py-2.5 font-semibold text-black disabled:opacity-50"
          }
        >
          {busy ? "Setting out…" : other ? "Set out here instead" : ended ? "Set out again" : "Set out"}
        </button>
        <Link
          href={`/map/${profileId}`}
          className="rounded-lg border border-[var(--border)] px-5 py-2.5 hover:bg-[var(--bg-raised)]"
        >
          World map
        </Link>
      </div>
    </main>
  );
}
