/**
 * The asset manifest — the ONLY place in the codebase that knows a file path.
 *
 * The art is still moving: evolution sprites for caught creatures, less photorealistic
 * backgrounds, and a player figure are all planned. Everything resolves through here so a
 * swap is an edit to this file rather than a hunt through components.
 *
 * ALWAYS .webp, NEVER .png. The PNGs in public/assets/creatures have no alpha channel —
 * they are on solid white — so a .png reference renders a white box over the background.
 * The WebPs are properly masked. assets.test.ts fails the build on any .png in battle code.
 */

import { ELEMENTS, type Element } from "./elements";
import { SPECIES, type Species } from "./creatures";
// Value import is safe: zones.ts only takes ZoneKey from here, and takes it as a type.
import { ZONES } from "./zones";

const ROOT = "/assets";

export type Facing = "left" | "right";

/** Sprite path plus whether the caller has to mirror it to face the way it was asked to. */
export interface SpriteRef {
  src: string;
  /** True when only the opposite facing exists on disk — render with scaleX(-1). */
  mirrored: boolean;
}

/**
 * A creature sprite at a given evolution stage and facing.
 *
 * Wild species ship left-facing only, so a caught one fighting on your side comes back
 * mirrored. That's a render detail, not a data problem — if right-facing art is added later,
 * flip `facing` to "both" in creatures.ts and this silently stops mirroring.
 */
export function creatureSprite(
  species: Species,
  spriteKey: string,
  facing: Facing,
): SpriteRef {
  if (species.facing === "both") {
    return { src: `${ROOT}/creatures/${spriteKey}_${facing}.webp`, mirrored: false };
  }
  return {
    src: `${ROOT}/creatures/${spriteKey}_left.webp`,
    mirrored: facing === "right",
  };
}

// ---- elements ------------------------------------------------------------------------

export function elementIcon(element: Element): string {
  return `${ROOT}/icons/el-${element}.webp`;
}

/** The travelling projectile. Wide and short — it flies horizontally. */
export function elementProjectile(element: Element): string {
  return `${ROOT}/effects/${element}_shot.webp`;
}

/**
 * Impact animation frames, played in order on the struck target.
 *
 * These come from `effects/impact/`, NOT from `effects/<element>_N.webp`. The shipped
 * files are sprite SHEETS of roughly three rows, and the rows are different elements —
 * `ember_1.webp` holds ember, frost and storm bursts. Rendering a whole sheet as one
 * image put "partially cut off splashes from other projectile types" on screen.
 *
 * `scripts/assets/extract-effects.ts` cuts each sheet into single-element frames; re-run
 * it (`npm run assets:effects`) if the source art is replaced.
 */
export const IMPACT_FRAME_COUNT = 3;

export function elementImpactFrames(element: Element): string[] {
  return Array.from(
    { length: IMPACT_FRAME_COUNT },
    (_, i) => `${ROOT}/effects/impact/${element}_${i + 1}.webp`,
  );
}

// ---- zones ---------------------------------------------------------------------------

export const ZONE_KEYS = [
  "foundations",
  "vocabulary",
  "conventions",
  "literature",
  "informational",
] as const;

export type ZoneKey = (typeof ZONE_KEYS)[number];

export function zoneBackground(zone: ZoneKey): string {
  return `${ROOT}/backgrounds/${zone}.webp`;
}

/** The route art a run is walked across. Not every zone has one painted yet. */
export function zoneRouteArt(zone: ZoneKey): string {
  return `${ROOT}/routes/${zone}.webp`;
}

export function zoneIcon(zone: ZoneKey): string {
  return `${ROOT}/icons/zone-${zone}.webp`;
}

// ---- world ---------------------------------------------------------------------------

export const WORLD_MAP = `${ROOT}/map.webp`;
export const TITLE_ART = `${ROOT}/title.webp`;

// ---- player figure --------------------------------------------------------------------

/**
 * The player's own sprite. Art is being made; until it exists these resolve to null and
 * <PlayerFigure> reserves the space without rendering anything. The battle scene is laid
 * out around this slot from day one because retrofitting a figure into a composed scene
 * means redoing every position and every VFX origin.
 */
export type PlayerPose = "idle" | "cast" | "hurt" | "victory";

export function playerSprite(_pose: PlayerPose): string | null {
  return null;
}

export const PLAYER_ART_READY = false;

// ---- manifest walk (for the test) -------------------------------------------------------

/** Every path the manifest can produce, for existence checking. */
export function allAssetPaths(): string[] {
  const paths: string[] = [WORLD_MAP, TITLE_ART];

  for (const element of ELEMENTS) {
    paths.push(elementIcon(element), elementProjectile(element));
    paths.push(...elementImpactFrames(element));
  }

  for (const zone of ZONE_KEYS) {
    paths.push(zoneBackground(zone), zoneIcon(zone));
  }

  // Route art is painted zone by zone; a zone only claims one once the file is in.
  for (const zone of ZONES) {
    if (zone.route) paths.push(zoneRouteArt(zone.key));
  }

  for (const species of SPECIES) {
    for (const stage of species.stages) {
      paths.push(creatureSprite(species, stage.spriteKey, "left").src);
      if (species.facing === "both") {
        paths.push(creatureSprite(species, stage.spriteKey, "right").src);
      }
    }
  }

  return [...new Set(paths)];
}
