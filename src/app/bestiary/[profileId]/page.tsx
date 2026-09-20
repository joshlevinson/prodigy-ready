import Link from "next/link";
import { notFound } from "next/navigation";
import { getProfile } from "@/server/repo/profiles";
import { getCollection } from "@/server/repo/progression";
import { SPECIES, speciesFor, stageAtLevel } from "@/content/creatures";
import { ELEMENTS, ELEMENT_META } from "@/content/elements";
import { Sprite } from "@/components/Sprite";

export const dynamic = "force-dynamic";

/**
 * The Bestiary.
 *
 * Silhouettes for what he hasn't caught yet. This is the completionist pull, and the
 * reason the 60 wild creatures are a retention mechanic rather than decoration.
 */
export default async function BestiaryPage({
  params,
}: {
  params: Promise<{ profileId: string }>;
}) {
  const { profileId } = await params;
  const profile = await getProfile(profileId);
  if (!profile) notFound();

  const owned = await getCollection(profileId);
  const ownedByKey = new Map(owned.map((c) => [c.speciesKey, c]));

  return (
    <main className="mx-auto max-w-5xl px-4 py-8">
      <header className="mb-6 flex items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Bestiary</h1>
          <p className="text-sm text-[var(--text-dim)]">
            {ownedByKey.size} of {SPECIES.length} found
          </p>
        </div>
        <Link href={`/map/${profileId}`} className="text-sm text-[var(--accent)] underline">
          World map
        </Link>
      </header>

      {ELEMENTS.map((element) => {
        const group = SPECIES.filter((s) => s.element === element);
        const found = group.filter((s) => ownedByKey.has(s.key)).length;

        return (
          <section key={element} className="mb-8">
            <h2 className="mb-3 flex items-center gap-2 text-sm font-bold uppercase tracking-wider"
                style={{ color: ELEMENT_META[element].color }}>
              {ELEMENT_META[element].name}
              <span className="text-[var(--text-dim)]">{found}/{group.length}</span>
            </h2>

            <ul className="grid grid-cols-3 gap-3 sm:grid-cols-5 lg:grid-cols-6">
              {group.map((species) => {
                const mine = ownedByKey.get(species.key);
                const stage = mine ? stageAtLevel(speciesFor(species.key), mine.level) : species.stages[0];

                return (
                  <li key={species.key}
                      className="flex flex-col items-center rounded-lg border border-[var(--border)] bg-[var(--bg-panel)] p-2"
                      title={mine ? species.blurb : "Not yet found"}>
                    <div style={{ filter: mine ? undefined : "brightness(0) opacity(0.35)" }}>
                      <Sprite speciesKey={species.key} spriteKey={stage.spriteKey}
                              facing="left" size={84} alt={mine ? stage.name : "Unknown"} />
                    </div>
                    <span className="mt-1 truncate text-center text-[11px] font-medium">
                      {mine ? stage.name : "???"}
                    </span>
                    {mine && (
                      <span className="text-[10px] text-[var(--text-dim)]">Lv {mine.level}</span>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </main>
  );
}
