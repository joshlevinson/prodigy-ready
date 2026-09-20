import Link from "next/link";
import Image from "next/image";
import { notFound } from "next/navigation";
import { getProfile } from "@/server/repo/profiles";
import { getCollection } from "@/server/repo/progression";
import { ZONES } from "@/content/zones";
import { WORLD_MAP, zoneIcon } from "@/content/assets";
import { ELEMENT_META } from "@/content/elements";
import { DOMAIN_LABELS } from "@/content/skills";
import { xpToNextLevel } from "@/server/engine/progression";
import { ensureTodaysBounties } from "@/server/repo/bounties";
import { BountyBoard } from "@/components/BountyBoard";

export const dynamic = "force-dynamic";

/**
 * Where each zone sits on the painted island, as percentages of the map image.
 * Matched to terrain AND element: the volcano is ember, the bone badlands are bone, the
 * deep water off the shelf is storm. Getting these to disagree makes the world feel
 * assembled rather than designed.
 */
const PINS: Record<string, { x: number; y: number }> = {
  foundations: { x: 50, y: 70 },   // the shallow lagoon
  vocabulary: { x: 76, y: 36 },    // the volcano
  conventions: { x: 52, y: 20 },   // the bone badlands
  literature: { x: 26, y: 47 },    // deep forest
  informational: { x: 88, y: 76 },  // the dark water past the shelf
};

export default async function MapPage({
  params,
}: {
  params: Promise<{ profileId: string }>;
}) {
  const { profileId } = await params;
  const profile = await getProfile(profileId);
  if (!profile) notFound();

  const level = profile.character?.level ?? 1;
  const xp = profile.character?.xp ?? 0;
  const [collection, bounties] = await Promise.all([
    getCollection(profileId),
    ensureTodaysBounties(profileId),
  ]);

  return (
    <main className="mx-auto max-w-5xl px-4 py-8">
      <header className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{profile.displayName}</h1>
          <p className="text-sm text-[var(--text-dim)]">
            Level {level} · {xp}/{xpToNextLevel(level)} XP · {profile.character?.gold ?? 0} gold
          </p>
        </div>
        <nav className="flex gap-3 text-sm">
          <Link href={`/team/${profileId}`} className="text-[var(--accent)] underline">
            Team
          </Link>
          <Link href={`/bestiary/${profileId}`} className="text-[var(--accent)] underline">
            Bestiary ({collection.length})
          </Link>
          <Link href="/" className="text-[var(--text-dim)] underline">Characters</Link>
        </nav>
      </header>

      <div className="mb-5">
        <BountyBoard profileId={profileId} bounties={bounties} />
      </div>

      <div className="relative overflow-hidden rounded-xl border border-[var(--border)]">
        <Image src={WORLD_MAP} alt="The island" width={1792} height={978}
               className="w-full" priority={false} loading="eager" />

        {ZONES.map((zone) => {
          const pin = PINS[zone.key];
          const locked = level < zone.requiredLevel;

          return (
            <div key={zone.key} className="absolute -translate-x-1/2 -translate-y-1/2"
                 style={{ left: `${pin.x}%`, top: `${pin.y}%` }}>
              {locked ? (
                <div className="flex cursor-not-allowed flex-col items-center opacity-45" title={`Unlocks at level ${zone.requiredLevel}`}>
                  <ZonePin zoneKey={zone.key} element={zone.element} locked />
                  <span className="mt-1 rounded bg-black/80 px-2 py-0.5 text-[11px] font-semibold">
                    Level {zone.requiredLevel}
                  </span>
                </div>
              ) : (
                <Link href={`/play/${profileId}?zone=${zone.key}`}
                      className="group flex flex-col items-center transition hover:scale-105">
                  <ZonePin zoneKey={zone.key} element={zone.element} />
                  <span className="mt-1 rounded bg-black/85 px-2 py-0.5 text-[11px] font-bold">
                    {zone.name}
                  </span>
                </Link>
              )}
            </div>
          );
        })}
      </div>

      <ul className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {ZONES.map((zone) => {
          const locked = level < zone.requiredLevel;
          return (
            <li key={zone.key}
                className={`rounded-lg border border-[var(--border)] bg-[var(--bg-panel)] p-4 ${locked ? "opacity-45" : ""}`}>
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold">{zone.name}</span>
                <span className="text-xs font-semibold"
                      style={{ color: ELEMENT_META[zone.element].color }}>
                  {ELEMENT_META[zone.element].name}
                </span>
              </div>
              <p className="mt-1 text-sm text-[var(--text-dim)]">{zone.blurb}</p>
              <p className="mt-2 text-xs text-[var(--text-dim)]">
                {DOMAIN_LABELS[zone.domain]}
                {locked && ` · unlocks at level ${zone.requiredLevel}`}
              </p>
            </li>
          );
        })}
      </ul>
    </main>
  );
}

function ZonePin({
  zoneKey, element, locked = false,
}: {
  zoneKey: string; element: keyof typeof ELEMENT_META; locked?: boolean;
}) {
  return (
    <div className="relative h-14 w-14 rounded-full border-2 bg-black/70 p-1"
         style={{ borderColor: locked ? "#555" : ELEMENT_META[element].color }}>
      <Image src={zoneIcon(zoneKey as never)} alt="" width={48} height={48}
             className="h-full w-full rounded-full object-cover"
             style={{ filter: locked ? "grayscale(1)" : undefined }} />
    </div>
  );
}
