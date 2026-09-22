/**
 * Traveller's marks.
 *
 * `Profile.avatarKey` has existed since the first schema and nothing has ever written to it
 * or read it — every player is a "wanderer" they never chose to be.
 *
 * These are marks rather than portraits, and that is a deliberate choice rather than a
 * placeholder. There is no player art yet (see PLAYER_ART_READY), and a set of crude faces
 * would be worse than none: a thirteen-year-old picking between four bad drawings of a kid
 * learns immediately what the game thinks of him. A crest he burns into his gear is a real
 * identity, costs no art, and does not get in the way of portraits arriving later.
 *
 * Drawn rather than loaded, so they render at any size and cost nothing to ship.
 */

export interface Avatar {
  key: string;
  name: string;
  /** One line, in his voice. Why someone would pick this one. */
  blurb: string;
  colour: string;
  /** Path data on a 24x24 grid, stroked. */
  path: string;
}

export const AVATARS: Avatar[] = [
  {
    key: "wanderer",
    name: "The Long Road",
    blurb: "You have been walking a while. You will be walking a while longer.",
    colour: "#f59e0b",
    path: "M4 20 L12 4 L20 20 M8 14 h8",
  },
  {
    key: "emberbrand",
    name: "Emberbrand",
    blurb: "Burned into the gear so nobody has to ask twice.",
    colour: "#f87171",
    path: "M12 3 C15 8 18 10 18 14 a6 6 0 0 1 -12 0 c0 -4 3 -6 6 -11 Z M12 19 v-5",
  },
  {
    key: "tidewatch",
    name: "Tidewatch",
    blurb: "You learned to read the water before you learned to read.",
    colour: "#38bdf8",
    path: "M3 9 q4.5 -4 9 0 t9 0 M3 15 q4.5 -4 9 0 t9 0",
  },
  {
    key: "keeper",
    name: "The Keeper",
    blurb: "Whatever else happens, the ones who follow you come home.",
    colour: "#4ade80",
    path: "M12 3 L20 7 v6 c0 4 -4 7 -8 8 c-4 -1 -8 -4 -8 -8 V7 Z M9 12 l2.5 2.5 L16 10",
  },
  {
    key: "boneset",
    name: "Boneset",
    blurb: "You go where the old things are, and you come back out.",
    colour: "#e7e5e4",
    path: "M6 5 a2.5 2.5 0 1 1 3 3 L15 16 a2.5 2.5 0 1 1 -3 3 Z M18 5 a2.5 2.5 0 1 0 -3 3 L9 16 a2.5 2.5 0 1 0 3 3 Z",
  },
  {
    key: "stormcall",
    name: "Stormcall",
    blurb: "You go out in the weather everyone else waits out.",
    colour: "#a78bfa",
    path: "M13 2 L5 13 h6 l-2 9 8 -11 h-6 Z",
  },
];

export const AVATAR_BY_KEY = new Map(AVATARS.map((a) => [a.key, a]));

/** Falls back rather than throwing: an unknown mark should never break a save file. */
export function avatarFor(key: string | null | undefined): Avatar {
  return AVATAR_BY_KEY.get(key ?? "") ?? AVATARS[0];
}
