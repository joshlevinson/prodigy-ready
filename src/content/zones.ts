/**
 * The five zones of the island.
 *
 * Each zone is one reading strand plus one elemental bias, which is the quietly elegant
 * part of this design: choosing where to explore IS choosing what to practise, and the
 * adaptive engine then steers difficulty within that choice. He never sees a skill picker.
 *
 * Names and blurbs carry no grade information and never will. He is thirteen; the moment
 * this reads as remediation he stops playing, and a game he won't play teaches nothing.
 */

import type { Element } from "./elements";
import type { Domain } from "./skills";
import type { ZoneKey } from "./assets";

export interface ZoneDef {
  key: ZoneKey;
  name: string;
  blurb: string;
  domain: Domain;
  element: Element;
  requiredLevel: number;
  ordinal: number;
  /** Species that spawn here, weighted by rarity at encounter time. */
  encounters: string[];
  /**
   * Background compositing. The current backgrounds are photoreal and the creatures are
   * stylised, so they need pushing back to read as backdrop rather than competing detail.
   * Per-zone values because stylised replacements are planned and will want far less
   * correction — that should be a number change here, not a rewrite of the render layer.
   */
  backdrop: { blurPx: number; brightness: number; saturate: number };
  /**
   * The creature the zone is built around, faced alone at the end of a run.
   *
   * A named, single opponent rather than a buffed random pack — which is what a Warden was
   * until this existed: two ordinary creatures with a multiplier, indistinguishable from
   * the fight two nodes earlier.
   */
  bossKey: string;
  /**
   * Where the route art's ground plane lies, as fractions of image height: `far` just
   * below the horizon, `near` at the closest ground worth standing on. The route is laid
   * out inside this band so the stops sit ON the painting rather than floating over it,
   * which is why the numbers are per-zone — every painting puts its horizon somewhere
   * else, and Thornwood's foreground is too tangled to place anything in.
   *
   * Absent means no route art yet; the map falls back to a painted gradient.
   */
  route?: { far: number; near: number };
}

const DEFAULT_BACKDROP = { blurPx: 3, brightness: 0.55, saturate: 0.8 };

export const ZONES: ZoneDef[] = [
  {
    key: "foundations",
    bossKey: "giantisopod",
    name: "The Shallows",
    blurb: "Where the ground is still solid and the words come apart cleanly.",
    domain: "foundations",
    element: "ooze",
    requiredLevel: 1,
    ordinal: 0,
    backdrop: DEFAULT_BACKDROP,
    route: { far: 0.58, near: 0.93 },
    encounters: [
      "nematode", "tick", "mosquito", "toad", "newt", "jelly", "leechmob",
      "trilobite", "crab", "locust", "giantisopod",
    ],
  },
  {
    key: "vocabulary",
    bossKey: "rhino",
    name: "Thornwood",
    blurb: "Every thing in here has a name, and most of them bite.",
    domain: "vocab",
    element: "ember",
    requiredLevel: 3,
    ordinal: 1,
    backdrop: DEFAULT_BACKDROP,
    route: { far: 0.57, near: 0.88 },
    encounters: [
      "boar", "hyena", "honeybadger", "wolverine", "raven", "tarantula", "hornet",
      "centipede", "scorpion", "batswarm", "ratking", "raptor", "rhino",
    ],
  },
  {
    key: "conventions",
    bossKey: "arthropleura",
    name: "The Bone Yards",
    blurb: "Structures that held for a very long time. Some still do.",
    domain: "conventions",
    element: "bone",
    requiredLevel: 6,
    ordinal: 2,
    backdrop: DEFAULT_BACKDROP,
    route: { far: 0.79, near: 0.97 },
    encounters: [
      "horseshoecrab", "nautilus", "lobster", "glyptodon", "arthropleura",
      "eurypterid", "anomalocaris", "vulturemob", "dimetrodon", "groundsloth",
    ],
  },
  {
    key: "literature",
    bossKey: "titanoboa",
    name: "The Deepwood",
    blurb: "Nothing here says what it means the first time.",
    domain: "literature",
    element: "frost",
    requiredLevel: 10,
    ordinal: 3,
    backdrop: { blurPx: 4, brightness: 0.5, saturate: 0.75 },
    route: { far: 0.80, near: 0.96 },
    encounters: [
      "mammoth", "walrus", "elephantseal", "slothbeast", "python", "titanoboa",
      "crocodile", "terrorbird", "pterosaur", "allosaur", "trex",
      "dragonfly", "mantis", "cobra",
    ],
  },
  {
    key: "informational",
    bossKey: "megalodon",
    name: "The Drowned Reach",
    blurb: "Facts, in the dark, a long way down.",
    domain: "informational",
    element: "storm",
    requiredLevel: 15,
    ordinal: 4,
    backdrop: { blurPx: 4, brightness: 0.45, saturate: 0.7 },
    route: { far: 0.80, near: 0.97 },
    encounters: [
      "hatchetfish", "viperfish", "gulpereel", "morayeel", "barracuda", "piranha",
      "giantsquid", "orca", "greatwhite", "dunkleosteus", "mosasaur", "megalodon",
    ],
  },
];

export const ZONE_BY_KEY = new Map(ZONES.map((z) => [z.key, z]));

export function zoneFor(key: string): ZoneDef {
  const z = ZONE_BY_KEY.get(key as ZoneKey);
  if (!z) throw new Error(`unknown zone: ${key}`);
  return z;
}

export function unlockedZones(level: number): ZoneDef[] {
  return ZONES.filter((z) => z.requiredLevel <= level);
}

/** Rarer creatures appear less often. Weight 1 is common, 3 is rare. */
const RARITY_WEIGHT: Record<1 | 2 | 3, number> = { 1: 6, 2: 3, 3: 1 };

export function rollEncounter(
  zone: ZoneDef,
  rarityOf: (key: string) => 1 | 2 | 3,
  rng: () => number = Math.random,
): string {
  const weighted = zone.encounters.map((key) => ({ key, w: RARITY_WEIGHT[rarityOf(key)] }));
  const total = weighted.reduce((s, e) => s + e.w, 0);

  let roll = rng() * total;
  for (const e of weighted) {
    roll -= e.w;
    if (roll <= 0) return e.key;
  }
  return weighted[weighted.length - 1].key;
}
