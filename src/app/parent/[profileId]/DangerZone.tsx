"use client";

/**
 * Resetting and deleting a character, from the parent dashboard.
 *
 * Two operations that look similar and are not, so the copy does most of the work here:
 *
 * - **Reset** starts the adventure over and KEEPS the reading record. That is almost always
 *   what is wanted ("he picked the wrong creature", "he wants to start again"), and the
 *   record is weeks of measurement that the adaptive engine depends on.
 * - **Delete** removes the child's reading history along with everything else, and says so
 *   in those words. It asks for the name to be typed back, because this is the one button
 *   in the app that can destroy something a parent would actually miss.
 *
 * Both are collapsed behind a disclosure, because a dashboard whose most dangerous controls
 * are the most visible ones is a dashboard that gets misclicked.
 */

import { useRouter } from "next/navigation";
import { useState } from "react";

export function DangerZone({
  profileId, displayName, footprint,
}: {
  profileId: string;
  displayName: string;
  footprint: { attempts: number; creatures: number; runs: number; since: string | null };
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [confirmName, setConfirmName] = useState("");
  const [busy, setBusy] = useState<"reset" | "delete" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  async function run(action: "reset" | "delete") {
    setBusy(action);
    setError(null);

    const res = await fetch("/api/profile", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ profileId, action, confirmName }),
    });

    if (!res.ok) {
      setBusy(null);
      setError((await res.json()).error ?? "That did not work.");
      return;
    }

    if (action === "delete") {
      router.push("/parent");
      return;
    }
    setBusy(null);
    setDone("Progress reset. The reading record was kept.");
    router.refresh();
  }

  const since = footprint.since
    ? new Date(footprint.since).toLocaleDateString(undefined, {
        day: "numeric", month: "long", year: "numeric",
      })
    : null;

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="mt-10 text-sm text-[var(--text-dim)] underline hover:text-[var(--text)]"
      >
        Reset or delete this character
      </button>
    );
  }

  return (
    <section className="mt-10 rounded-xl border border-[var(--border)] bg-[var(--bg-panel)] p-5">
      <h2 className="text-lg font-bold">Reset or delete {displayName}</h2>

      <p className="reading mt-2 text-sm text-[var(--text-dim)]">
        {footprint.attempts.toLocaleString()} questions answered
        {since ? ` since ${since}` : ""} · {footprint.creatures} creatures ·{" "}
        {footprint.runs} runs.
      </p>

      {done && <p className="mt-3 text-sm text-[var(--good)]">{done}</p>}

      <div className="mt-5 rounded-lg border border-[var(--border)] px-4 py-4">
        <h3 className="font-semibold">Start the adventure again</h3>
        <p className="reading mt-1 text-sm text-[var(--text-dim)]">
          Clears the level, gold, creatures and any run in progress, and locks the zones back
          to the first one. <strong className="text-[var(--text)]">Keeps every question
          answered and everything the game has learned about how {displayName} reads</strong> —
          so the difficulty picks up where it left off rather than starting from scratch.
        </p>
        <button
          onClick={() => run("reset")}
          disabled={busy !== null}
          className="mt-3 rounded-lg border border-[var(--border)] px-4 py-2 font-medium
                     hover:border-[var(--accent)] disabled:opacity-50"
        >
          {busy === "reset" ? "Resetting…" : "Reset progress"}
        </button>
      </div>

      <div className="mt-4 rounded-lg border px-4 py-4" style={{ borderColor: "var(--bad)" }}>
        <h3 className="font-semibold" style={{ color: "var(--bad)" }}>
          Delete {displayName} entirely
        </h3>
        <p className="reading mt-1 text-sm text-[var(--text-dim)]">
          Removes the character and{" "}
          <strong className="text-[var(--text)]">
            all {footprint.attempts.toLocaleString()} answers and the reading record with it
          </strong>
          . This cannot be undone. Type the name to confirm.
        </p>

        <input
          value={confirmName}
          onChange={(e) => setConfirmName(e.target.value)}
          placeholder={displayName}
          className="mt-3 w-full max-w-xs rounded-lg border border-[var(--border)]
                     bg-[var(--bg-raised)] px-3 py-2 outline-none focus:border-[var(--bad)]"
        />

        {error && <p className="mt-2 text-sm text-[var(--bad)]">{error}</p>}

        <button
          onClick={() => run("delete")}
          disabled={
            busy !== null ||
            confirmName.trim().toLowerCase() !== displayName.trim().toLowerCase()
          }
          className="mt-3 block rounded-lg px-4 py-2 font-semibold text-black disabled:opacity-40"
          style={{ background: "var(--bad)" }}
        >
          {busy === "delete" ? "Deleting…" : "Delete permanently"}
        </button>
      </div>

      <button
        onClick={() => setOpen(false)}
        className="mt-4 text-sm text-[var(--text-dim)] underline hover:text-[var(--text)]"
      >
        Close
      </button>
    </section>
  );
}
