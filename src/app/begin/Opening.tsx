"use client";

/**
 * Making a character.
 *
 * What this replaced: a single text box that took a name and dropped you on the world map
 * with no idea what the island was — and which silently assigned you a starter, because
 * `ensureStarter` took a `preferred` argument that nothing ever passed.
 *
 * Four story beats, then the two choices that are actually yours: who you are, and who
 * comes with you. Picking the first creature is the oldest hook in this genre and we were
 * skipping it entirely.
 *
 * Skippable throughout. An opening you cannot skip is an opening a thirteen-year-old learns
 * to resent on the second character he makes.
 */

import { useRouter } from "next/navigation";
import { useState } from "react";
import Image from "next/image";
import { OPENING, TONE_COLOUR } from "@/content/opening";
import { AVATARS } from "@/content/avatars";
import { AvatarMark } from "@/components/AvatarMark";
import { Ashfall } from "@/components/Ashfall";
import { Sprite } from "@/components/Sprite";
import { TITLE_ART } from "@/content/assets";
import { ELEMENT_META, type Element } from "@/content/elements";

export interface StarterChoice {
  key: string;
  name: string;
  element: string;
  blurb: string;
  spriteKey: string;
  /** The whole evolution line, because what it becomes is most of why you pick it. */
  line: string[];
}

type Step = "title" | "story" | "who" | "companion";

export function Opening({ starters }: { starters: StarterChoice[] }) {
  const router = useRouter();
  const [step, setStep] = useState<Step>("title");
  const [beat, setBeat] = useState(0);
  const [name, setName] = useState("");
  const [avatarKey, setAvatarKey] = useState(AVATARS[0].key);
  const [starterKey, setStarterKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const tone = step === "story" ? TONE_COLOUR[OPENING[beat].tone] : "#d6d3d1";

  async function begin() {
    if (!name.trim() || !starterKey || busy) return;
    setBusy(true);
    setError(null);

    const res = await fetch("/api/profiles", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ displayName: name.trim(), avatarKey, starterKey }),
    });

    if (!res.ok) {
      setBusy(false);
      setError((await res.json()).error ?? "Could not start that character.");
      return;
    }

    const { profile } = await res.json();
    router.push(`/map/${profile.id}`);
  }

  return (
    <main className="relative min-h-dvh overflow-hidden bg-[var(--bg)]">
      <Ashfall tint={tone} />

      {/* The light shifts with the beat, so the story moves even while the text sits still. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 transition-all duration-1000"
        style={{ background: `radial-gradient(120% 90% at 50% 0%, ${tone}18, transparent 60%)` }}
      />

      <div className="relative mx-auto flex min-h-dvh max-w-2xl flex-col justify-center px-6 py-12">
        {step === "title" && (
          <div className="beat-in">
            <div className="overflow-hidden rounded-xl border border-[var(--border)]">
              <Image
                src={TITLE_ART}
                alt=""
                width={1536}
                height={652}
                loading="eager"
                fetchPriority="high"
                className="w-full"
              />
            </div>
            <h1 className="mt-6 text-5xl font-black tracking-tight text-[var(--accent)]">
              ASHFALL
            </h1>
            <p className="mt-2 text-lg text-[var(--text-dim)]">
              An island, five ways in, and something waiting at the end of each.
            </p>
            <button
              onClick={() => setStep("story")}
              className="mt-8 rounded-lg bg-[var(--accent)] px-6 py-3 text-lg font-semibold text-black"
            >
              Begin
            </button>
          </div>
        )}

        {step === "story" && (
          <div>
            {/* Keyed so each beat replays the animation instead of cross-fading in place. */}
            <p key={beat} className="beat-in reading text-2xl leading-relaxed">
              {OPENING[beat].text}
            </p>

            <div className="mt-10 flex items-center gap-4">
              <button
                onClick={() =>
                  beat + 1 < OPENING.length ? setBeat(beat + 1) : setStep("who")
                }
                className="rounded-lg bg-[var(--accent)] px-6 py-3 font-semibold text-black"
              >
                {beat + 1 < OPENING.length ? "Go on" : "Who are you?"}
              </button>
              <button
                onClick={() => setStep("who")}
                className="text-sm text-[var(--text-dim)] underline hover:text-[var(--text)]"
              >
                Skip
              </button>
              <span className="ml-auto flex gap-1.5" aria-hidden>
                {OPENING.map((_, i) => (
                  <span
                    key={i}
                    className="h-1.5 w-6 rounded-full transition-colors"
                    style={{ background: i <= beat ? tone : "var(--border)" }}
                  />
                ))}
              </span>
            </div>
          </div>
        )}

        {step === "who" && (
          <div className="beat-in">
            <h2 className="text-3xl font-black">Who are you?</h2>
            <p className="mt-1 text-[var(--text-dim)]">
              A name, and a mark to burn into your gear.
            </p>

            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Your name"
              maxLength={24}
              autoFocus
              className="mt-6 w-full rounded-lg border border-[var(--border)] bg-[var(--bg-panel)]
                         px-4 py-3 text-lg outline-none focus:border-[var(--accent)]"
            />

            <ul className="mt-6 grid grid-cols-2 gap-2 sm:grid-cols-3">
              {AVATARS.map((a) => {
                const picked = a.key === avatarKey;
                return (
                  <li key={a.key}>
                    <button
                      onClick={() => setAvatarKey(a.key)}
                      aria-pressed={picked}
                      className="flex w-full flex-col items-center gap-2 rounded-lg border px-3 py-4 transition"
                      style={{
                        borderColor: picked ? a.colour : "var(--border)",
                        background: picked ? `${a.colour}14` : "var(--bg-panel)",
                      }}
                    >
                      <span className={picked ? "mark-pick" : ""}>
                        <AvatarMark avatarKey={a.key} size={46} />
                      </span>
                      <span className="text-sm font-semibold">{a.name}</span>
                    </button>
                  </li>
                );
              })}
            </ul>

            <p className="reading mt-4 min-h-[3rem] text-[var(--text-dim)]">
              {AVATARS.find((a) => a.key === avatarKey)?.blurb}
            </p>

            <button
              onClick={() => setStep("companion")}
              disabled={!name.trim()}
              className="mt-4 rounded-lg bg-[var(--accent)] px-6 py-3 font-semibold text-black disabled:opacity-40"
            >
              Next
            </button>
          </div>
        )}

        {step === "companion" && (
          <div className="beat-in">
            <h2 className="text-3xl font-black">Who comes with you?</h2>
            <p className="mt-1 text-[var(--text-dim)]">
              One of them. You will find others out there.
            </p>

            <ul className="mt-6 flex flex-col gap-3">
              {starters.map((s) => {
                const picked = s.key === starterKey;
                const meta = ELEMENT_META[s.element as Element];
                return (
                  <li key={s.key}>
                    <button
                      onClick={() => setStarterKey(s.key)}
                      aria-pressed={picked}
                      className="flex w-full items-center gap-4 rounded-lg border px-4 py-3 text-left transition"
                      style={{
                        borderColor: picked ? meta.color : "var(--border)",
                        background: picked ? `${meta.color}14` : "var(--bg-panel)",
                      }}
                    >
                      <Sprite
                        speciesKey={s.key}
                        spriteKey={s.spriteKey}
                        facing="right"
                        size={72}
                        eager
                        alt={s.name}
                      />
                      <span className="min-w-0">
                        <span className="flex items-baseline gap-2">
                          <span className="text-lg font-bold">{s.name}</span>
                          <span
                            className="text-xs font-bold uppercase tracking-wider"
                            style={{ color: meta.color }}
                          >
                            {s.element}
                          </span>
                        </span>
                        <span className="reading mt-0.5 block text-sm text-[var(--text-dim)]">
                          {s.blurb}
                        </span>
                        {/* What it grows into is most of the reason to choose one. */}
                        <span className="mt-1 block text-xs text-[var(--text-dim)]">
                          {s.line.join(" → ")}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>

            {error && <p className="mt-4 text-sm text-[var(--bad)]">{error}</p>}

            <button
              onClick={begin}
              disabled={!starterKey || busy}
              className="mt-6 rounded-lg bg-[var(--accent)] px-6 py-3 text-lg font-semibold text-black disabled:opacity-40"
            >
              {busy ? "Setting out…" : "Set out"}
            </button>
          </div>
        )}
      </div>
    </main>
  );
}
