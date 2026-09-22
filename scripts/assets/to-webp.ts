/**
 * Convert dropped-in artwork to webp.
 *
 * Generated art arrives as multi-megabyte jpegs named for the place rather than the zone
 * key. Everything the game loads is webp, addressed by zone key, so this normalises both:
 * it resizes to a sane width, converts, renames, and leaves the original in place so a
 * bad conversion is never destructive.
 *
 *   npm run assets:webp                 convert everything not yet converted
 *   npm run assets:webp -- --force      redo conversions that already exist
 */

import { readdirSync, existsSync, statSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { ZONES } from "../../src/content/zones";

const ROOT = "public/assets";

/**
 * Art is generated under its in-world name; the code addresses zones by key. Rather than
 * keep a hand-written list in step with the zones — which lasted exactly as long as it
 * took someone to save "boneyard" instead of "boneyards" — the aliases are derived from
 * the zone registry, matched loosely enough to survive punctuation and a missing plural.
 */
function fold(s: string) {
  const bare = s.toLowerCase().replace(/[^a-z0-9]/g, "").replace(/^the/, "");
  return bare.replace(/s$/, "");
}

const ZONE_ALIASES = new Map<string, string>();
for (const zone of ZONES) {
  for (const alias of [zone.key, zone.name]) ZONE_ALIASES.set(fold(alias), zone.key);
}

function zoneKeyFor(stem: string): string | undefined {
  return ZONE_ALIASES.get(fold(stem));
}

/**
 * Art dropped at the top of `public/assets` has to be told where it belongs, because the
 * filename alone doesn't say. `foundations.jpeg` is a battle backdrop and belongs in
 * `backgrounds/`; putting it beside the sheets would leave the real backdrop untouched
 * and the game none the wiser.
 */
const ROOT_DESTINATION: Record<string, string> = {
  foundations: "backgrounds/foundations",
  vocabulary: "backgrounds/vocabulary",
  conventions: "backgrounds/conventions",
  literature: "backgrounds/literature",
  informational: "backgrounds/informational",
  map: "map",
  title: "title",
};

/**
 * Source sheets, not assets. These get cut into frames by their own scripts, so a webp of
 * the whole sheet is at best dead weight and at worst something that looks importable.
 */
const SHEETS = new Set(["icons", "projectiles", "attack-effects"]);

/**
 * The only directories this script may write to, as an allowlist rather than "everything
 * under assets". It previously walked every subdirectory, which meant a --force run
 * re-encoded all 84 creature sprites from their alpha-less PNG sources and destroyed the
 * cut-out backgrounds. Creature sprites, effect frames and the icon set are each produced
 * by their own pipeline and are not this script's business.
 */
const CONVERTIBLE = new Set(["routes", "backgrounds"]);

/** Widest the game ever draws these, times a bit of headroom for high-density screens. */
const MAX_WIDTH: Record<string, number> = {
  routes: 2048,
  backgrounds: 1920,
};

const SOURCE = /\.(jpe?g|png)$/i;

function convert(src: string, out: string, width: number, force: boolean) {
  const label = `${src.replace(`${ROOT}/`, "")} -> ${out.replace(`${ROOT}/`, "")}`;
  if (existsSync(out) && !force) {
    console.log(`  skip ${label} (exists; --force to replace)`);
    return;
  }
  void sharp(src)
    .resize({ width, withoutEnlargement: true })
    .webp({ quality: 82 })
    .toFile(out)
    .then(({ size }) => {
      const before = statSync(src).size;
      console.log(`  ${label}  ${(before / 1e6).toFixed(1)}MB -> ${(size / 1e6).toFixed(2)}MB`);
    })
    .catch((err: Error) => console.log(`  FAILED ${label}: ${err.message}`));
}

/** Art sitting in a subdirectory already says where it goes. */
function convertDir(dir: string, force: boolean) {
  const abs = join(ROOT, dir);
  for (const file of readdirSync(abs)) {
    if (file === ".DS_Store") {
      unlinkSync(join(abs, file));
      continue;
    }
    if (!SOURCE.test(file)) continue;

    const stem = file.replace(SOURCE, "").toLowerCase();
    const renamed = zoneKeyFor(stem);
    if (!renamed && dir === "routes") {
      console.log(`  ?    ${file} — no zone answers to this name, leaving it alone`);
      continue;
    }
    convert(join(abs, file), join(abs, `${renamed ?? stem}.webp`), MAX_WIDTH[dir] ?? 2048, force);
  }
}

/** Art at the top level has to be routed explicitly. */
function convertRoot(force: boolean) {
  for (const file of readdirSync(ROOT)) {
    if (!SOURCE.test(file)) continue;
    const stem = file.replace(SOURCE, "").toLowerCase();

    if (SHEETS.has(stem)) {
      console.log(`  sheet ${file} — cut by its own script, not converted`);
      continue;
    }
    const dest = ROOT_DESTINATION[stem];
    if (!dest) {
      console.log(`  ?    ${file} — no destination known, leaving it alone`);
      continue;
    }
    const width = MAX_WIDTH[dest.split("/")[0]] ?? 2048;
    convert(join(ROOT, file), join(ROOT, `${dest}.webp`), width, force);
  }
}

const force = process.argv.includes("--force");
console.log(`(root)`);
convertRoot(force);
for (const entry of readdirSync(ROOT)) {
  if (!statSync(join(ROOT, entry)).isDirectory()) continue;
  if (!CONVERTIBLE.has(entry)) continue;
  console.log(entry);
  convertDir(entry, force);
}
