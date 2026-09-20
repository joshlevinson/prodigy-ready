import { notFound } from "next/navigation";
import { getProfile } from "@/server/repo/profiles";
import { randomEnemy, playerAttack } from "@/content/enemies";
import { Battle } from "./Battle";

export const dynamic = "force-dynamic";

export default async function PlayPage({
  params,
}: {
  params: Promise<{ profileId: string }>;
}) {
  const { profileId } = await params;
  const profile = await getProfile(profileId);
  if (!profile) notFound();

  const level = profile.character?.level ?? 1;
  const enemy = randomEnemy(level);

  return (
    <Battle
      profileId={profile.id}
      displayName={profile.displayName}
      level={level}
      playerMaxHp={profile.character?.maxHp ?? 40}
      playerAttack={playerAttack(level)}
      enemy={{
        key: enemy.key,
        name: enemy.name,
        maxHp: enemy.maxHp,
        attack: enemy.attack,
        goldReward: enemy.goldReward,
        xpReward: enemy.xpReward,
        glyph: enemy.art.glyph,
        accent: enemy.art.accent,
      }}
    />
  );
}
