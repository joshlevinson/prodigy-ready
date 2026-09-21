/**
 * Cut creature sprites off their white backgrounds.
 *
 * The source PNGs are generated on flat white with a soft drop shadow baked in, and carry
 * no alpha. The game composites them over dark backdrops, so the background has to go or
 * every creature arrives in a white box.
 *
 * A plain white-key would punch holes in the pale creatures — the bone and ivory ones are
 * mostly background-coloured. So this floods inward from the border instead: only white
 * that is *connected to the edge* is removed, and white enclosed by the creature survives.
 * The baked shadow goes with it, since the renderer draws its own contact shadow.
 *
 *   npm run assets:sprites            cut every sprite whose webp is missing
 *   npm run assets:sprites -- --force redo all of them
 */

import { readdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";

const DIR = "public/assets/creatures";

/** Background is bright and colourless; a creature is neither, at its edge. */
const BG_LUMA = 170;
const BG_SATURATION = 38;
/** If a cut takes more than this share of the image, it has leaked into the creature. */
const LEAK_LIMIT = 0.96;
/** ...and less than this means it barely cut anything. */
const SUSPICIOUS_FLOOR = 0.15;

interface Cut {
  alpha: Uint8Array;
  removed: number;
}

/**
 * Flood from every border pixel through background-coloured neighbours.
 * Iterative, because a 1024x1024 recursion will not survive the stack.
 */
function cutBackground(data: Buffer, w: number, h: number, channels: number): Cut {
  const n = w * h;
  const alpha = new Uint8Array(n).fill(255);
  const queue = new Int32Array(n);
  let head = 0;
  let tail = 0;

  const isBackground = (i: number) => {
    const o = i * channels;
    const r = data[o];
    const g = data[o + 1];
    const b = data[o + 2];
    const luma = (r + g + b) / 3;
    const sat = Math.max(r, g, b) - Math.min(r, g, b);
    return luma > BG_LUMA && sat < BG_SATURATION;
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

async function cutOne(png: string, force: boolean) {
  const out = join(DIR, `${png.replace(/\.png$/i, "")}.webp`);
  if (existsSync(out) && !force) return null;

  const src = sharp(join(DIR, png));
  const { data, info } = await src.raw().toBuffer({ resolveWithObject: true });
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
    .toFile(out);

  return { name: png, removed };
}

async function main() {
  const force = process.argv.includes("--force");
  const pngs = readdirSync(DIR).filter((f) => /\.png$/i.test(f));

  const suspect: string[] = [];
  let done = 0;

  for (const png of pngs) {
    const result = await cutOne(png, force);
    if (!result) continue;
    done++;
    if (result.removed > LEAK_LIMIT || result.removed < SUSPICIOUS_FLOOR) {
      suspect.push(`${result.name} (${(result.removed * 100).toFixed(0)}% removed)`);
    }
  }

  console.log(`cut ${done} sprites`);
  if (suspect.length > 0) {
    console.log(`\nworth a look — the cut took an unusual share of the frame:`);
    for (const s of suspect) console.log(`  ${s}`);
  } else if (done > 0) {
    console.log("every cut landed in the expected range");
  }
}

void main();
