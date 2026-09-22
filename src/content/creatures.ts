/**
 * The species registry.
 *
 * Species are static content, not database rows — same pattern as skills.ts. What a player
 * *owns* is a CaughtCreature row pointing at a species key.
 *
 * EVOLUTION IS GENERAL. `stages` is an ordinary property of every species, not a privilege
 * of the three starters. Most wild species declare one stage today because that's the art we
 * have; when evolution sprites arrive, adding them is an edit to this file — no code change,
 * no migration, no special-casing. Resist any temptation to branch on "is it a starter".
 *
 * `facing` records what art exists, not what the game can show. Wild species ship
 * left-facing only and get mirrored with scaleX(-1) when they fight for you.
 */

import type { Element } from "./elements";

export type CreatureKind = "starter" | "wild";

export interface Stage {
  /** 1-based. Stage 1 is what you catch or start with. */
  stage: number;
  /** Sprite basename in public/assets/creatures, minus the _left/_right suffix. */
  spriteKey: string;
  name: string;
  /** Level at which this stage is reached. Stage 1 is always 1. */
  minLevel: number;
}

export interface Species {
  key: string;
  element: Element;
  kind: CreatureKind;
  /** Which facings exist on disk. Missing ones are produced by mirroring. */
  facing: "both" | "left";
  baseHp: number;
  baseAttack: number;
  /** Higher is rarer. Drives encounter tables and catch difficulty. */
  rarity: 1 | 2 | 3;
  /**
   * What the creature is FOR. A support creature hits softly and mends the whole party,
   * which is the first reason to build a team around something other than raw damage.
   */
  role: "attacker" | "support";
  stages: Stage[];
  blurb: string;
}

/** Starters: full four-stage evolution art, both facings. */
const STARTERS: Species[] = [
  {
    key: "cinderpup",
    element: "ember",
    kind: "starter",
    role: "attacker",
    facing: "both",
    baseHp: 34,
    baseAttack: 7,
    rarity: 1,
    blurb: "Runs hot. Leaves scorch marks on everything it sleeps on.",
    stages: [
      { stage: 1, spriteKey: "cinderpup1", name: "Cinderpup", minLevel: 1 },
      { stage: 2, spriteKey: "cinderpup2", name: "Emberhound", minLevel: 8 },
      { stage: 3, spriteKey: "cinderpup3", name: "Pyrefang", minLevel: 18 },
      { stage: 4, spriteKey: "cinderpup4", name: "Magmawrath", minLevel: 30 },
    ],
  },
  {
    key: "frostkit",
    element: "frost",
    kind: "starter",
    role: "attacker",
    facing: "both",
    baseHp: 36,
    baseAttack: 6,
    rarity: 1,
    blurb: "Breathes fog. The ground it walks on stays cold for hours.",
    stages: [
      { stage: 1, spriteKey: "frostkit1", name: "Frostkit", minLevel: 1 },
      { stage: 2, spriteKey: "frostkit2", name: "Rimelynx", minLevel: 8 },
      { stage: 3, spriteKey: "frostkit3", name: "Glacierclaw", minLevel: 18 },
      { stage: 4, spriteKey: "frostkit4", name: "Hoarfrost", minLevel: 30 },
    ],
  },
  {
    key: "mireling",
    element: "ooze",
    kind: "starter",
    role: "attacker",
    facing: "both",
    baseHp: 40,
    baseAttack: 5,
    rarity: 1,
    blurb: "Mostly liquid. Gets into places nothing solid could reach.",
    stages: [
      { stage: 1, spriteKey: "mireling1", name: "Mireling", minLevel: 1 },
      { stage: 2, spriteKey: "mireling2", name: "Sludgeback", minLevel: 8 },
      { stage: 3, spriteKey: "mireling3", name: "Quagmirth", minLevel: 18 },
      { stage: 4, spriteKey: "mireling4", name: "Tarsovereign", minLevel: 30 },
    ],
  },
];

/**
 * Wild species.
 *
 * ELEMENTS ARE ASSIGNED FROM THE ART, NOT FROM THE ANIMAL. Every sprite is already
 * elementally themed — the T-rex has lava cracks, the megalodon is encrusted with ice, the
 * toad drips green. Assigning by what the animal "should" be produced an ice-covered
 * megalodon labelled Storm, which turns the type chart into arbitrary noise he has to
 * memorise instead of something he can read off the screen and reason about.
 *
 * The distribution is also balanced (~12 per element) on purpose: keying purely off sprite
 * colour gave 27 frost and 2 storm, which would leave a third of the chart pointless.
 *
 * Note storm and bone have no starter line: the only route to those elements is catching
 * one. That's a third of the type chart gated behind collecting, which is deliberate.
 */
/**
 * Creatures that mend rather than maim.
 *
 * Chosen for things that are actually true about them — a newt regrows a severed limb, a
 * jellyfish can revert to its juvenile form — because the creature facts are the one place
 * this game gets to be quietly educational without ever looking like a lesson.
 *
 * Spread across the zones on purpose: a healer he can never reach is a mechanic he never
 * meets, so there is one in reach early and more as the island opens up.
 */
export const SUPPORT_KEYS = new Set(["newt", "jelly", "nautilus", "groundsloth", "slothbeast"]);

/**
 * Support creatures trade damage for mending; this is the trade, in one number.
 *
 * Started at 0.6, which made a healer strictly worse: 66% wins against 84% for an
 * all-attacker team at 60% accuracy. At 0.75 it lands at 79% — still a trade, no longer a
 * trap. Note that a SINGLE battle understates a healer, because in one fight you rarely
 * die; you simply need to out-damage. Mending is meant to pay off across a run, where
 * damage carries between nodes, and that is not yet measurable — see the note in
 * scripts/simulate-battle.ts.
 */
export const SUPPORT_ATTACK_FACTOR = 0.75;

const WILD: Array<[string, Element, number, number, 1 | 2 | 3, string]> = [
  // ember — hot-blooded hunters, dinosaurs, desert and savanna
  ["trex", "ember", 62, 14, 3, "The one everybody draws first. Earns it."],
  ["allosaur", "ember", 52, 12, 2, "Hunted in packs long before wolves existed."],
  ["raptor", "ember", 34, 11, 1, "Fast, and smarter than it has any right to be."],
  ["dimetrodon", "ember", 40, 9, 2, "The sail soaks up heat. Not a dinosaur, despite everything."],
  ["terrorbird", "ember", 44, 12, 2, "Three metres of flightless bad news."],
  ["hyena", "ember", 32, 9, 1, "Jaws that crack femurs. Laughs about it."],
  ["honeybadger", "ember", 30, 11, 2, "Genuinely does not care."],
  ["wolverine", "bone", 33, 10, 2, "Drives bears off kills. Weighs as much as a spaniel."],
  ["boar", "ember", 38, 8, 1, "Charges first. Reconsiders never."],
  ["rhino", "bone", 56, 11, 2, "Two tonnes at thirty miles an hour."],
  ["locust", "ember", 22, 6, 1, "One is nothing. This is not one."],
  ["tarantula", "ember", 28, 8, 1, "Flicks barbed hairs at your eyes before it ever bites."],

  // frost — cold water, polar, and the big ice-age mammals
  ["mammoth", "frost", 68, 12, 3, "Tusks worn flat from shovelling snow."],
  ["walrus", "frost", 54, 9, 2, "A tonne of muscle with ivory on the front."],
  ["elephantseal", "frost", 58, 10, 2, "Dives a mile down and holds its breath for two hours."],
  ["orca", "frost", 60, 13, 3, "Hunts in families. Teaches its children the technique."],
  ["groundsloth", "frost", 62, 8, 2, "The size of an elephant, with claws."],
  ["glyptodon", "frost", 66, 6, 2, "An armoured dome the size of a car."],
  ["slothbeast", "frost", 50, 9, 2, "Slow, unbothered, extremely hard to move."],
  ["newt", "ooze", 20, 5, 1, "Regrows whole limbs. Nobody knows why we can't."],

  // ooze — soft bodies, parasites, deep-sea horrors
  ["jelly", "frost", 26, 7, 1, "No brain, no heart, no blood. Still stings."],
  ["leechmob", "ooze", 24, 8, 1, "Anaesthetic first, so you never feel the bite."],
  ["nematode", "ooze", 18, 5, 1, "Four out of every five animals on Earth is one of these."],
  ["giantsquid", "bone", 58, 13, 3, "Eyes the size of dinner plates. Filmed alive only recently."],
  ["gulpereel", "ooze", 34, 10, 2, "A mouth that unhinges wider than its own body."],
  ["morayeel", "ooze", 36, 10, 2, "A second set of jaws in its throat drags prey down."],
  ["toad", "ooze", 24, 6, 1, "Sweats poison when frightened."],
  ["tick", "ooze", 16, 6, 1, "Waits on a grass blade for a year if it has to."],
  ["mosquito", "ooze", 14, 7, 1, "Has killed more people than every war combined."],
  ["giantisopod", "frost", 40, 7, 2, "A woodlouse the size of a cat. Goes years between meals."],

  // bone — shells, exoskeletons, scavengers, deep time
  ["trilobite", "bone", 26, 5, 1, "Ran the oceans for 270 million years."],
  ["nautilus", "bone", 32, 7, 2, "Unchanged since before there were trees."],
  ["horseshoecrab", "frost", 34, 6, 2, "Blue blood. Used to test every vaccine you've had."],
  ["crab", "bone", 28, 7, 1, "Evolution keeps reinventing this shape. Nobody knows why."],
  ["lobster", "bone", 36, 8, 1, "Doesn't really age. Just gets bigger."],
  ["scorpion", "frost", 30, 10, 2, "Glows under ultraviolet light. Unclear what for."],
  ["eurypterid", "bone", 48, 11, 3, "A sea scorpion longer than you are tall."],
  ["anomalocaris", "bone", 44, 10, 3, "The first real predator. Everything since is a sequel."],
  ["arthropleura", "ooze", 50, 8, 3, "A millipede two and a half metres long."],
  ["centipede", "bone", 26, 9, 1, "Venom in the first pair of legs, not the mouth."],
  ["ratking", "bone", 38, 9, 2, "Tails knotted together. Found in cellars. Real."],
  ["raven", "storm", 24, 8, 1, "Holds grudges. Remembers faces for years."],
  ["batswarm", "storm", 28, 9, 1, "Sees with echoes. Thousands at once, never colliding."],
  ["vulturemob", "bone", 32, 8, 1, "Stomach acid strong enough to dissolve anthrax."],

  // storm — speed, flight, and open water
  ["dragonfly", "storm", 22, 9, 1, "Catches ninety-five percent of what it chases."],
  ["hornet", "ember", 20, 10, 1, "Coordinates. Forty of them can clear a beehive of thirty thousand."],
  ["mantis", "storm", 24, 10, 1, "Strikes faster than your eye updates."],
  ["pterosaur", "storm", 42, 11, 2, "Wingspan of a small plane. Hollow bones."],
  ["barracuda", "storm", 34, 12, 1, "Ambushes at twenty-seven miles an hour."],
  ["piranha", "ember", 22, 9, 1, "The reputation is mostly wrong. Mostly."],
  ["greatwhite", "frost", 58, 14, 3, "Senses the electricity in your muscles."],
  ["megalodon", "frost", 74, 16, 3, "Teeth the size of your hand. Bite force of a truck."],
  ["mosasaur", "storm", 64, 14, 3, "A sea lizard that ate sharks."],
  ["dunkleosteus", "bone", 60, 13, 3, "No teeth. Self-sharpening bone plates instead."],
  ["viperfish", "storm", 30, 11, 2, "Fangs too long to fit in its own mouth."],
  ["hatchetfish", "storm", 20, 7, 1, "Glows on its belly to erase its own silhouette."],
  ["cobra", "storm", 30, 11, 2, "Spits venom at your eyes from two metres."],
  ["python", "ooze", 46, 10, 2, "Doesn't crush. Stops the blood instead."],
  ["titanoboa", "ooze", 70, 13, 3, "Thirteen metres. Ruled the swamps after the dinosaurs left."],
  ["crocodile", "ooze", 56, 13, 2, "The strongest bite ever measured."],
];

const WILD_SPECIES: Species[] = WILD.map(([key, element, baseHp, baseAttack, rarity, blurb]) => ({
  key,
  element,
  kind: "wild" as const,
  facing: "left" as const,
  baseHp,
  baseAttack: SUPPORT_KEYS.has(key)
    ? Math.max(1, Math.round(baseAttack * SUPPORT_ATTACK_FACTOR))
    : baseAttack,
  rarity,
  role: SUPPORT_KEYS.has(key) ? ("support" as const) : ("attacker" as const),
  blurb,
  // One stage today. Evolution art for wild species is planned; when it lands it is added
  // here and everything downstream already handles it.
  stages: [{ stage: 1, spriteKey: key, name: displayName(key), minLevel: 1 }],
}));

function displayName(key: string): string {
  const overrides: Record<string, string> = {
    trex: "T-Rex",
    greatwhite: "Great White",
    batswarm: "Bat Swarm",
    leechmob: "Leech Mob",
    vulturemob: "Vulture Mob",
    ratking: "Rat King",
    giantsquid: "Giant Squid",
    giantisopod: "Giant Isopod",
    horseshoecrab: "Horseshoe Crab",
    elephantseal: "Elephant Seal",
    groundsloth: "Ground Sloth",
    slothbeast: "Sloth Beast",
    morayeel: "Moray Eel",
    gulpereel: "Gulper Eel",
    hatchetfish: "Hatchetfish",
    viperfish: "Viperfish",
    terrorbird: "Terror Bird",
    honeybadger: "Honey Badger",
  };
  return overrides[key] ?? key.charAt(0).toUpperCase() + key.slice(1);
}

export const SPECIES: Species[] = [...STARTERS, ...WILD_SPECIES];
export const SPECIES_BY_KEY = new Map(SPECIES.map((s) => [s.key, s]));
export const STARTER_KEYS = STARTERS.map((s) => s.key);

export function speciesFor(key: string): Species {
  const s = SPECIES_BY_KEY.get(key);
  if (!s) throw new Error(`unknown species: ${key}`);
  return s;
}

/** The stage a creature of this species is at, given its level. */
export function stageAtLevel(species: Species, level: number): Stage {
  let current = species.stages[0];
  for (const s of species.stages) if (level >= s.minLevel) current = s;
  return current;
}

/** The stage it would become next, or null if fully evolved. */
export function nextStage(species: Species, level: number): Stage | null {
  return species.stages.find((s) => s.minLevel > level) ?? null;
}

export function speciesByElement(element: Element): Species[] {
  return SPECIES.filter((s) => s.element === element);
}

/** Stats scale with level; base values are the level-1 figures. */
export function statsAtLevel(species: Species, level: number) {
  const growth = 1 + (level - 1) * 0.08;
  return {
    maxHp: Math.round(species.baseHp * growth),
    attack: Math.round(species.baseAttack * growth),
  };
}
