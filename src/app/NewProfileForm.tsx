"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function NewProfileForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || busy) return;

    setBusy(true);
    setError(null);

    const res = await fetch("/api/profiles", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ displayName: name }),
    });

    setBusy(false);

    if (!res.ok) {
      setError((await res.json()).error ?? "Could not create that character.");
      return;
    }

    setName("");
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-2">
      <div className="flex gap-2">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="New character name"
          maxLength={24}
          className="flex-1 rounded-lg border border-[var(--border)] bg-[var(--bg-panel)] px-4 py-3 outline-none focus:border-[var(--accent)]"
        />
        <button
          type="submit"
          disabled={busy || !name.trim()}
          className="rounded-lg bg-[var(--accent)] px-5 py-3 font-medium text-black transition disabled:opacity-40"
        >
          Create
        </button>
      </div>
      {error && <p className="text-sm text-[var(--bad)]">{error}</p>}
    </form>
  );
}
