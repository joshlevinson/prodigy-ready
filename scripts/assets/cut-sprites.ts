/**
 * Cut creature sprites off their white backgrounds.
 *
 * Generated creature art arrives as flat-white PNGs with a soft shadow baked in and no
 * alpha. The game composites them over dark backdrops, so the background has to go or the
 * creature turns up in a white box.
 *
 * It removes the background only, not the baked shadow — see the note in cutBackground
 * for why every attempt at the latter damaged the creature.
 *
 * Two things this script has learned the hard way:
 *
 * 1. **The background is not "white".** Different sprites were generated against 255, 245
 *    and 235, while the pale creatures — the walrus, the bone ones — sit only 20-40 levels
 *    below their own background. A fixed brightness threshold either leaves a halo on one
 *    sprite or walks straight through a white walrus and shreds it. So the background is
 *    measured per file, off the border, and the tolerance around it is tight.
 * 2. **Never redo the whole set.** By default this only touches sprites whose webp has no
 *    alpha; redoing one means naming it. There is no flag that rewrites all 84, because a
 *    blanket re-encode is exactly how the set got destroyed once already.
 *
 *   npm run assets:sprites                                cut whatever still needs it
 *   npm run assets:sprites -- --recut a,b                 redo these by name
 *   npm run assets:sprites -- --recut a --preview <dir>   write elsewhere, change nothing
 */

import { readdirSync, existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";

const DIR = "public/assets/creatures";

/** How far a pixel may drift from the measured background and still be background. */
const BG_TOLERANCE = 16;
/** A cut taking more than this share of the frame has leaked into the creature. */
const LEAK_LIMIT = 0.94;
/** ...and less than this barely cut anything, which is equally worth a look. */
const SUSPICIOUS_FLOOR = 0.15;

/** The background colour, read off the border rather than assumed. */
function backgroundColour(data: Buffer, w: number, h: number, channels: number) {
  const samples: number[][] = [];
  const take = (x: number, y: number) => {
    const o = (y * w + x) * channels;
    samples.push([data[o], data[o + 1], data[o + 2]]);
  };
  for (let x = 0; x < w; x += 4) {
    take(x, 0);
    take(x, h - 1);
  }
  for (let y = 0; y < h; y += 4) {
    take(0, y);
    take(w - 1, y);
  }
  const median = (channel: number) => {
    const values = samples.map((s) => s[channel]).sort((a, b) => a - b);
    return values[values.length >> 1];
  };
  return [median(0), median(1), median(2)] as const;
}

/** Iterative, because a 1024x1024 recursion will not survive the stack. */
function cutBackground(data: Buffer, w: number, h: number, channels: number) {
  const n = w * h;
  const bg = backgroundColour(data, w, h, channels);
  const alpha = new Uint8Array(n).fill(255);
  const queue = new Int32Array(n);
  let head = 0;
  let tail = 0;

  const isBackground = (i: number) => {
    const o = i * channels;
    return (
      Math.abs(data[o] - bg[0]) <= BG_TOLERANCE &&
      Math.abs(data[o + 1] - bg[1]) <= BG_TOLERANCE &&
      Math.abs(data[o + 2] - bg[2]) <= BG_TOLERANCE
    );
  };

  const push = (i: number) => {
    if (alpha[i] === 0 || !isBackground(i)) return;
    alpha[i] = 0;
    queue[tail++] = i;
  };

  for (let x = 0; x < w; x++) {
    push(x);
    push((h - 1) * w + x);
  }
  for (let y = 0; y < h; y++) {
    push(y * w);
    push(y * w + w - 1);
  }

  while (head < tail) {
    const i = queue[head++];
    const x = i % w;
    const y = (i / w) | 0;
    if (x > 0) push(i - 1);
    if (x < w - 1) push(i + 1);
    if (y > 0) push(i - w);
    if (y < h - 1) push(i + w);
  }

  // Two things were tried here and both were measured against the real sprites and
  // thrown out. Keying out enclosed background globally punches the trilobite's white eye
  // into a hole; flooding onward through the baked shadow eats the pale bodies — the
  // walrus and the wolverine come back full of holes. Border connectivity alone is the
  // part that is safe, so that is all this does.
  //
  // The consequence is that the baked drop shadow survives the cut. On a dark backdrop it
  // reads as a faint grey smudge under the creature. Look at any new sprite before you
  // keep it.

  let removed = 0;
  for (let i = 0; i < n; i++) if (alpha[i] === 0) removed++;
  return { alpha, removed: removed / n };
}

/** A 3x3 average, so the cut edge is not a staircase. */
function feather(alpha: Uint8Array, w: number, h: number): Uint8Array {
  const out = new Uint8Array(alpha.length);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let sum = 0;
      let count = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          sum += alpha[ny * w + nx];
          count++;
        }
      }
      out[y * w + x] = Math.round(sum / count);
    }
  }
  return out;
}

async function cut(stem: string, outDir: string) {
  const { data, info } = await sharp(join(DIR, `${stem}.png`))
    .raw()
    .toBuffer({ resolveWithObject: true });
  const { width: w, height: h, channels } = info;

  const { alpha, removed } = cutBackground(data, w, h, channels);
  const smooth = feather(alpha, w, h);

  const rgba = Buffer.alloc(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const o = i * channels;
    rgba[i * 4] = data[o];
    rgba[i * 4 + 1] = data[o + 1];
    rgba[i * 4 + 2] = data[o + 2];
    rgba[i * 4 + 3] = smooth[i];
  }

  await sharp(rgba, { raw: { width: w, height: h, channels: 4 } })
    .webp({ quality: 88, alphaQuality: 100 })
    .toFile(join(outDir, `${stem}.webp`));

  return { removed };
}

/** Which sprites still need cutting: the ones whose webp has no alpha to speak of. */
async function needsCutting(): Promise<string[]> {
  const out: string[] = [];
  for (const file of readdirSync(DIR)) {
    if (!/\.png$/i.test(file)) continue;
    const stem = file.replace(/\.png$/i, "");
    const webp = join(DIR, `${stem}.webp`);
    if (!existsSync(webp)) {
      out.push(stem);
      continue;
    }
    if (!(await sharp(webp).metadata()).hasAlpha) out.push(stem);
  }
  return out;
}

function flag(name: string): string | null {
  const i = process.argv.indexOf(name);
  return i >= 0 ? (process.argv[i + 1] ?? null) : null;
}

async function main() {
  const recut = flag("--recut");
  const preview = flag("--preview");
  const outDir = preview ?? DIR;
  if (preview) mkdirSync(preview, { recursive: true });

  const targets = recut ? recut.split(",").filter(Boolean) : await needsCutting();
  if (targets.length === 0) {
    console.log("every sprite already has its background cut");
    return;
  }

  console.log(
    `cutting ${targets.length} sprite${targets.length === 1 ? "" : "s"}` +
      (preview ? ` into ${preview} (nothing in ${DIR} is touched)` : ""),
  );

  const suspect: string[] = [];
  for (const stem of targets) {
    const { removed } = await cut(stem, outDir);
    const pct = `${(removed * 100).toFixed(0)}%`;
    if (removed > LEAK_LIMIT || removed < SUSPICIOUS_FLOOR) {
      suspect.push(`${stem} — cut took ${pct} of the frame`);
    }
    console.log(`  ${stem.padEnd(22)} ${pct} removed`);
  }

  if (suspect.length > 0) {
    console.log("\nworth looking at before you keep these:");
    for (const s of suspect) console.log(`  ${s}`);
  }
}

void main();
