/**
 * Cut the effect sheets into single-element impact frames.
 *
 * The shipped files named `ember_1.webp`, `frost_2.webp` and so on are NOT single images
 * and are not reliably the element they are named after. Each is a sheet of roughly three
 * rows, and the rows are DIFFERENT ELEMENTS — `ember_1.webp` contains ember, frost and
 * storm bursts. Rendering a whole sheet as one <Image> is what produced "partially cut
 * off splashes from other projectile types" on screen.
 *
 * So rather than guess cell coordinates at runtime, this cuts every cell out once,
 * classifies it by colour, and writes clean per-element frames the manifest can point at
 * honestly. Re-run it if the source art is replaced.
 *
 *   npm run assets:effects
 */

import sharp from "sharp";
import { mkdirSync, readdirSync } from "node:fs";
import { ELEMENTS, type Element } from "../../src/content/elements";

const SRC = "public/assets/effects";
const OUT = "public/assets/effects/impact";
/** Frames kept per element, ordered small to large so they read as a burst. */
const FRAMES_PER_ELEMENT = 3;

interface Cell {
  file: string;
  left: number;
  top: number;
  width: number;
  height: number;
  element: Element | null;
  /** Opaque pixel count — orders a burst and discards specks. */
  mass: number;
  hue: number;
  sat: number;
}

function bands(profile: number[], threshold: number, minRun: number): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  let start = -1;
  for (let i = 0; i <= profile.length; i++) {
    const on = i < profile.length && profile[i] > threshold;
    if (on && start < 0) start = i;
    if (!on && start >= 0) {
      if (i - start >= minRun) out.push([start, i]);
      start = -1;
    }
  }
  return out;
}

/**
 * Hue plus CHROMA, not HSL saturation.
 *
 * HSL saturation is useless for telling white-ish art from vivid art: cream
 * (240,225,200) computes as 0.57 because the denominator collapses near white, and every
 * one of the 82 cut cells measured above 0.86. Chroma — simply max minus min — separates
 * the pale bone bursts from the vivid ones cleanly.
 */
function hueChroma(r: number, g: number, b: number) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
  const chroma = mx - mn;
  if (chroma === 0) return { h: 0, chroma: 0, l };
  const h = mx === r ? ((g - b) / chroma + (g < b ? 6 : 0))
          : mx === g ? (b - r) / chroma + 2
          : (r - g) / chroma + 4;
  return { h: h * 60, chroma, l };
}

const PALE_MAX_CHROMA = 0.42;
const BLUE_MIN = 165;
const BLUE_MAX = 245;

/**
 * Pale art still has a hue, and that is the whole trick here.
 *
 * Chroma alone separates vivid from pale but then lumps the two pale elements together:
 * frost (pale blue ice) and bone (pale cream shards) both sit under the threshold, so
 * classifying on chroma alone found bone and lost frost entirely. Hue splits them.
 */
function classify(hue: number, chroma: number): Element | null {
  if (chroma < PALE_MAX_CHROMA) {
    return hue >= BLUE_MIN && hue < BLUE_MAX ? "frost" : "bone";
  }
  if (hue >= 330 || hue < 70) return "ember";
  if (hue < BLUE_MIN) return "ooze";
  if (hue < BLUE_MAX) return "frost";
  return "storm";
}

async function cellsIn(file: string): Promise<Cell[]> {
  const { data, info } = await sharp(`${SRC}/${file}`)
    .ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const at = (x: number, y: number) => (y * info.width + x) * info.channels;

  const rowSum = new Array(info.height).fill(0);
  for (let y = 0; y < info.height; y++) {
    for (let x = 0; x < info.width; x++) if (data[at(x, y) + 3] > 24) rowSum[y]++;
  }

  const cells: Cell[] = [];
  const minRun = Math.round(Math.min(info.width, info.height) * 0.05);

  for (const [top, bottom] of bands(rowSum, info.width * 0.008, minRun)) {
    const colSum = new Array(info.width).fill(0);
    for (let y = top; y < bottom; y++) {
      for (let x = 0; x < info.width; x++) if (data[at(x, y) + 3] > 24) colSum[x]++;
    }

    for (const [left, right] of bands(colSum, (bottom - top) * 0.008, minRun)) {
      let sx = 0, sy = 0, chromaTotal = 0, mass = 0;
      for (let y = top; y < bottom; y++) {
        for (let x = left; x < right; x++) {
          const i = at(x, y);
          if (data[i + 3] < 120) continue;
          const { h, chroma, l } = hueChroma(data[i], data[i + 1], data[i + 2]);
          if (l < 0.08) continue;
          const w = chroma * chroma;
          sx += Math.cos((h * Math.PI) / 180) * w;
          sy += Math.sin((h * Math.PI) / 180) * w;
          chromaTotal += chroma;
          mass++;
        }
      }
      if (mass < 400) continue;

      const hue = ((Math.atan2(sy, sx) * 180) / Math.PI + 360) % 360;
      const meanSat = chromaTotal / mass;
      cells.push({
        file, left, top, width: right - left, height: bottom - top,
        element: classify(hue, meanSat), mass, hue, sat: meanSat,
      });
    }
  }
  return cells;
}

async function main() {
  mkdirSync(OUT, { recursive: true });

  const sheets = readdirSync(SRC).filter((f) => f.endsWith(".webp") && !f.includes("_shot"));
  const all: Cell[] = [];
  for (const file of sheets) all.push(...(await cellsIn(file)));

  console.log(`cut ${all.length} cells from ${sheets.length} sheets\n`);

  if (process.argv.includes("--stats")) {
    console.log("hue  sat   as       size        source");
    for (const c of [...all].sort((a, b) => a.sat - b.sat)) {
      console.log(
        `${c.hue.toFixed(0).padStart(3)}  ${c.sat.toFixed(2)}  ${String(c.element).padEnd(7)} ` +
          `${`${c.width}x${c.height}`.padEnd(11)} ${c.file}`,
      );
    }
    console.log();
  }

  let written = 0;
  for (const element of ELEMENTS) {
    const mine = all.filter((c) => c.element === element).sort((a, b) => a.mass - b.mass);

    if (mine.length === 0) {
      console.error(`no cells found for ${element}`);
      process.exitCode = 1;
      continue;
    }

    // Spread the picks across the size range so three frames expand, rather than being
    // three near-identical blobs.
    const picks: Cell[] = [];
    for (let i = 0; i < FRAMES_PER_ELEMENT; i++) {
      const idx = Math.min(
        mine.length - 1,
        Math.round(((i + 1) / FRAMES_PER_ELEMENT) * (mine.length - 1)),
      );
      picks.push(mine[idx]);
    }

    for (const [i, cell] of picks.entries()) {
      await sharp(`${SRC}/${cell.file}`)
        .extract({ left: cell.left, top: cell.top, width: cell.width, height: cell.height })
        .resize(512, 512, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
        .webp({ quality: 90 })
        .toFile(`${OUT}/${element}_${i + 1}.webp`);
      written++;
    }

    console.log(
      `${element.padEnd(6)} ${String(mine.length).padStart(2)} candidates -> ` +
        picks.map((p) => `${p.file.replace(".webp", "")}@${p.width}x${p.height}`).join("  "),
    );
  }

  console.log(`\nwrote ${written} frames to ${OUT}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
