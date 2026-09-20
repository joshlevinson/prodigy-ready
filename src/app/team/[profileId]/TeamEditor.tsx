"use client";

/**
 * Team management.
 *
 * The screen that makes collecting matter: your team IS your elemental coverage, and
 * coverage is what decides whether a correct answer hits for double or half. The coverage
 * strip at the top is the whole point — it shows, without any text to read, which
 * elements you can currently punish and which you can't touch.
 */

import { useRouter } from "next/navigation";
import { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { ELEMENTS, ELEMENT_META, strongAgainst, type Element } from "@/content/elements";
import { elementIcon } from "@/content/assets";
import { Sprite } from "@/components/Sprite";

interface CreatureView {
  id: string;
  speciesKey: string;
  spriteKey: string;
  name: string;
  element: Element;
  level: number;
  teamSlot: number | null;
  maxHp: number;
  attack: number;
}

export function TeamEditor({
  profileId, creatures,
}: {
  profileId: string; creatures: CreatureView[];
}) {
  const router = useRouter();
  const [team, setTeam] = useState<string[]>(
    creatures.filter((c) => c.teamSlot !== null)
      .sort((a, b) => (a.teamSlot ?? 0) - (b.teamSlot ?? 0))
      .map((c) => c.id),
  );
  const [saving, setSaving] = useState(false);

  const byId = new Map(creatures.map((c) => [c.id, c]));
  const teamElements = team.map((id) => byId.get(id)!.element);
  const covered = new Set(teamElements.map(strongAgainst));

  function toggle(id: string) {
    setTeam((cur) =>
      cur.includes(id) ? cur.filter((x) => x !== id) : cur.length < 3 ? [...cur, id] : cur,
    );
  }

  async function save() {
    if (team.length === 0 || saving) return;
    setSaving(true);
    await fetch("/api/team", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ profileId, creatureIds: team }),
    });
    setSaving(false);
    router.push(`/map/${profileId}`);
    router.refresh();
  }

  return (
    <main className="mx-auto max-w-4xl px-4 py-8">
      <header className="mb-5 flex items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Your team</h1>
          <p className="text-sm text-[var(--text-dim)]">Pick up to three. {team.length}/3 chosen.</p>
        </div>
        <Link href={`/map/${profileId}`} className="text-sm text-[var(--text-dim)] underline">
          World map
        </Link>
      </header>

      {/* Coverage — readable at a glance, no prose required. */}
      <section className="mb-6 rounded-lg border border-[var(--border)] bg-[var(--bg-panel)] p-4">
        <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--text-dim)]">
          What this team is strong against
        </p>
        <div className="flex flex-wrap gap-2">
          {ELEMENTS.map((el) => {
            const can = covered.has(el);
            return (
              <div key={el}
                   className="flex items-center gap-1.5 rounded-full border px-2.5 py-1"
                   style={{
                     borderColor: can ? ELEMENT_META[el].color : "var(--border)",
                     background: can ? `${ELEMENT_META[el].color}18` : "transparent",
                     opacity: can ? 1 : 0.4,
                   }}>
                <Image src={elementIcon(el)} alt="" width={18} height={18} aria-hidden
                       className="rounded-full" style={{ filter: can ? undefined : "grayscale(1)" }} />
                <span className="text-xs font-semibold"
                      style={{ color: can ? ELEMENT_META[el].color : "var(--text-dim)" }}>
                  {ELEMENT_META[el].name}
                </span>
              </div>
            );
          })}
        </div>
        {covered.size < 3 && creatures.length > team.length && (
          <p className="mt-2 text-xs text-[var(--text-dim)]">
            Mixing elements covers more of the map. Catching fills the gaps.
          </p>
        )}
      </section>

      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {creatures.map((c) => {
          const picked = team.includes(c.id);
          const slot = team.indexOf(c.id);
          return (
            <li key={c.id}>
              <button
                onClick={() => toggle(c.id)}
                className="relative w-full rounded-lg border-2 bg-[var(--bg-panel)] p-3 text-left transition hover:bg-[var(--bg-raised)]"
                style={{ borderColor: picked ? ELEMENT_META[c.element].color : "var(--border)" }}
              >
                {picked && (
                  <span className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold text-black"
                        style={{ background: ELEMENT_META[c.element].color }}>
                    {slot + 1}
                  </span>
                )}
                <div className="flex justify-center">
                  <Sprite speciesKey={c.speciesKey} spriteKey={c.spriteKey}
                          facing="right" size={92} alt={c.name} />
                </div>
                <p className="mt-1 truncate text-sm font-semibold">{c.name}</p>
                <p className="text-xs" style={{ color: ELEMENT_META[c.element].color }}>
                  {ELEMENT_META[c.element].name} · Lv {c.level}
                </p>
                <p className="text-[11px] text-[var(--text-dim)]">
                  {c.maxHp} hp · {c.attack} atk
                </p>
              </button>
            </li>
          );
        })}
      </ul>

      <button
        onClick={save}
        disabled={team.length === 0 || saving}
        className="mt-6 w-full rounded-lg bg-[var(--accent)] px-5 py-3 font-semibold text-black disabled:opacity-40"
      >
        {team.length === 0 ? "Pick at least one" : saving ? "Saving…" : "Save team"}
      </button>
    </main>
  );
}
