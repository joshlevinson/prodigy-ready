import { notFound } from "next/navigation";
import { getProfile } from "@/server/repo/profiles";
import { getCollection } from "@/server/repo/progression";
import { speciesFor, stageAtLevel, statsAtLevel } from "@/content/creatures";
import { TeamEditor } from "./TeamEditor";

export const dynamic = "force-dynamic";

export default async function TeamPage({
  params,
}: {
  params: Promise<{ profileId: string }>;
}) {
  const { profileId } = await params;
  const profile = await getProfile(profileId);
  if (!profile) notFound();

  const rows = await getCollection(profileId);

  const creatures = rows.map((c) => {
    const species = speciesFor(c.speciesKey);
    const stage = stageAtLevel(species, c.level);
    const stats = statsAtLevel(species, c.level);
    return {
      id: c.id,
      speciesKey: c.speciesKey,
      spriteKey: stage.spriteKey,
      name: c.nickname || stage.name,
      element: species.element,
      level: c.level,
      teamSlot: c.teamSlot,
      maxHp: stats.maxHp,
      attack: stats.attack,
    };
  });

  return <TeamEditor profileId={profileId} creatures={creatures} />;
}
