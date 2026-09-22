"use client";

/**
 * A run through a zone.
 *
 * Health carries between nodes, which is what makes the route a decision: push on with
 * what you have left, take the Camp, or walk away with everything you've earned. Walking
 * away is always safe and always visible — nothing banked during a run is ever taken
 * back, so the stakes are about progress, never about loss.
 */

import { useRouter } from "next/navigation";
import { useState } from "react";
import Link from "next/link";
import { NodeMap, type RouteArt } from "@/components/run/NodeMap";
import { SignStop, type SignOutcome } from "@/components/run/SignStop";
import type { PresentedEncounter } from "@/content/itemSchema";
import { NODE_META } from "@/content/nodes";
import type { RunView } from "@/server/repo/runs";

interface TeamMember {
  id: string;
  name: string;
  maxHp: number;
}

export function RunScreen({
  profileId, zone, run: initialRun, team, art,
}: {
  profileId: string;
  zone: { key: string; name: string; blurb: string };
  /** The painting the route is walked across, when the zone has one. */
  art?: RouteArt;
  run: RunView;
  team: TeamMember[];
}) {
  const router = useRouter();
  const [run, setRun] = useState(initialRun);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  /** A Sign in progress: the scene, then what came of it. */
  const [sign, setSign] = useState<PresentedEncounter | null>(null);
  const [signOutcome, setSignOutcome] = useState<SignOutcome | null>(null);
  const [seenSigns, setSeenSigns] = useState<string[]>([]);

  const call = async (body: Record<string, unknown>) => {
    setBusy(true);
    const res = await fetch("/api/run", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ profileId, ...body }),
    });
    const json = await res.json();
    setBusy(false);
    return json;
  };

  async function enter(nodeId: string) {
    const node = run.map.nodes.find((n) => n.id === nodeId);
    if (!node) return;

    const { run: entered } = await call({ action: "enter", nodeId });
    if (!entered) return;
    setRun(entered);

    // Fighting nodes hand off to the battle screen; the rest resolve here.
    if (node.kind === "battle" || node.kind === "elite" || node.kind === "boss") {
      router.push(`/play/${profileId}?zone=${zone.key}&node=${nodeId}`);
      return;
    }

    if (node.kind === "cache") {
      const { reward } = await call({ action: "cache" });
      setMessage(
        `You find ${reward.gold} gold${reward.lure ? " and a lure — the next creature will be easier to catch." : "."}`,
      );
      const { run: done } = await call({ action: "complete" });
      setRun(done);
      router.refresh();
      return;
    }

    if (node.kind === "encounter") {
      setBusy(true);
      const res = await fetch("/api/encounter", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ profileId, zoneKey: zone.key, excludeItemIds: seenSigns }),
      });
      const { encounter } = await res.json();
      setBusy(false);

      if (!encounter) {
        // Nothing left in the bank to read. Better a quiet stop than a stuck route.
        setMessage("The path is quiet here.");
        const { run: done } = await call({ action: "complete" });
        setRun(done);
        return;
      }

      setSignOutcome(null);
      setSign(encounter);
      return;
    }
  }

  async function chooseAction(actionIndex: number) {
    if (!sign) return;
    setBusy(true);
    const res = await fetch("/api/encounter", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ profileId, itemId: sign.itemId, actionIndex }),
    });
    const { outcome } = await res.json();
    setBusy(false);
    if (outcome) setSignOutcome(outcome);
  }

  /** The stop is over: bank it and go back to the map. */
  async function leaveSign() {
    if (sign) setSeenSigns((prev) => [...prev, sign.itemId]);
    setSign(null);
    setSignOutcome(null);
    const { run: done } = await call({ action: "complete" });
    setRun(done);
  }

  async function rest(choice: { kind: "heal" } | { kind: "train"; creatureId: string }) {
    const { outcome } = await call({ action: "rest", choice });
    setMessage(
      outcome.kind === "heal"
        ? `The team patches up.`
        : `${outcome.trained.name} trains hard${outcome.trained.levelsGained ? ` and reaches level ${outcome.trained.level}` : ""}.`,
    );
    const { run: done } = await call({ action: "complete" });
    setRun(done);
    router.refresh();
  }

  const currentNode = run.currentNodeId
    ? run.map.nodes.find((n) => n.id === run.currentNodeId)
    : null;
  const atCamp = currentNode?.kind === "rest";
  const finished = run.status === "won";

  const hurt = team.filter((m) => (run.teamHp[m.id] ?? m.maxHp) < m.maxHp);

  // A Sign takes over the screen. The map is still there underneath, but reading is the
  // only thing being asked for, so nothing else competes for attention.
  if (sign) {
    return (
      <main className="mx-auto max-w-5xl px-4 py-8">
        <SignStop
          encounter={sign}
          outcome={signOutcome}
          busy={busy}
          onChoose={chooseAction}
          onLeave={leaveSign}
        />
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-5xl px-4 py-8">
      <header className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{zone.name}</h1>
          <p className="text-sm text-[var(--text-dim)]">{zone.blurb}</p>
        </div>
        <div className="flex items-center gap-3 text-sm">
          {run.lure && <span className="text-[var(--accent)]">lure ready</span>}
          <button
            onClick={async () => {
              await call({ action: "leave" });
              router.push(`/map/${profileId}`);
            }}
            disabled={busy}
            className="rounded-lg border border-[var(--border)] px-3 py-1.5 hover:bg-[var(--bg-raised)]"
          >
            Head back
          </button>
        </div>
      </header>

      {/* Team health is the run's real resource. */}
      <section className="mb-4 flex flex-wrap gap-3">
        {team.map((m) => {
          const hp = run.teamHp[m.id] ?? m.maxHp;
          const pct = Math.max(0, (hp / m.maxHp) * 100);
          return (
            <div key={m.id} className="min-w-40 flex-1 rounded-lg border border-[var(--border)] bg-[var(--bg-panel)] px-3 py-2">
              <div className="flex justify-between text-xs">
                <span className="font-medium">{m.name}</span>
                <span className="tabular-nums text-[var(--text-dim)]">{hp}/{m.maxHp}</span>
              </div>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-black/50">
                <div className="hp-fill h-full rounded-full"
                     style={{ width: `${pct}%`, background: pct > 40 ? "var(--good)" : "var(--bad)" }} />
              </div>
            </div>
          );
        })}
      </section>

      {message && (
        <p className="pop-in mb-4 rounded-lg border border-[var(--accent)]/40 bg-[var(--accent)]/10 px-4 py-3 text-sm">
          {message}
        </p>
      )}

      {finished ? (
        <div className="rounded-xl border border-[var(--accent)] bg-[var(--bg-panel)] p-6 text-center">
          <p className="text-2xl font-black text-[var(--accent)]">{zone.name} cleared</p>
          <p className="mt-2 text-sm text-[var(--text-dim)]">The warden is down. The way on is open.</p>
          <Link href={`/map/${profileId}`}
                className="mt-4 inline-block rounded-lg bg-[var(--accent)] px-5 py-2.5 font-semibold text-black">
            World map
          </Link>
        </div>
      ) : atCamp ? (
        <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-panel)] p-5">
          <h2 className="text-lg font-semibold">Camp</h2>
          <p className="mt-1 text-sm text-[var(--text-dim)]">
            {hurt.length > 0
              ? "Patch up, or push the time into one creature instead."
              : "Nobody's hurt — this is a chance to train someone."}
          </p>

          <div className="mt-4 flex flex-wrap gap-2">
            <button onClick={() => rest({ kind: "heal" })} disabled={busy}
                    className="rounded-lg bg-[var(--good)]/20 border border-[var(--good)] px-4 py-2 text-sm font-semibold text-[var(--good)]">
              Rest the team
            </button>
            {team.map((m) => (
              <button key={m.id} onClick={() => rest({ kind: "train", creatureId: m.id })} disabled={busy}
                      className="rounded-lg border border-[var(--border)] px-4 py-2 text-sm hover:bg-[var(--bg-raised)]">
                Train {m.name}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <NodeMap art={art} map={run.map} visited={run.visited} available={run.available}
                 onEnter={enter} busy={busy} />
      )}

      <p className="mt-4 text-center text-xs text-[var(--text-dim)]">
        {run.visited.length} of {run.map.nodes.length} cleared · damage carries between stops ·
        everything you earn is kept even if you turn back
      </p>
    </main>
  );
}
