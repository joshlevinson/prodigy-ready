import { describe, it, expect } from "vitest";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import sharp from "sharp";
import { join, resolve } from "node:path";
import {
  allAssetPaths, creatureSprite, elementImpactFrames, elementProjectile, zoneBackground,
} from "./assets";
import { SPECIES, SPECIES_BY_KEY, speciesFor } from "./creatures";
import { ELEMENTS } from "./elements";

const PUBLIC = resolve(__dirname, "../../public");
const onDisk = (webPath: string) => existsSync(join(PUBLIC, webPath));

describe("asset manifest", () => {
  it("resolves every path to a file that actually exists", () => {
    const missing = allAssetPaths().filter((p) => !onDisk(p));
    expect(missing, `missing assets:\n${missing.join("\n")}`).toEqual([]);
  });

  it("never references a .png", () => {
    // The PNGs have no alpha — they sit on solid white and render as boxes over the
    // background. This is the single most expensive mistake available in this codebase.
    const png = allAssetPaths().filter((p) => p.endsWith(".png"));
    expect(png).toEqual([]);
  });

  it("covers every species stage", () => {
    for (const species of SPECIES) {
      for (const stage of species.stages) {
        const left = creatureSprite(species, stage.spriteKey, "left");
        expect(onDisk(left.src), `${species.key} stage ${stage.stage}: ${left.src}`).toBe(true);
      }
    }
  });

  it("mirrors wild creatures rather than inventing a right-facing file", () => {
    const wild = speciesFor("trex");
    const right = creatureSprite(wild, "trex", "right");
    expect(right.mirrored).toBe(true);
    expect(right.src).toContain("_left");
    expect(onDisk(right.src)).toBe(true);
  });

  it("does not mirror starters, which have both facings", () => {
    const starter = speciesFor("cinderpup");
    const right = creatureSprite(starter, "cinderpup1", "right");
    expect(right.mirrored).toBe(false);
    expect(right.src).toContain("_right");
  });

  it("has a full VFX set for every element", () => {
    for (const element of ELEMENTS) {
      expect(onDisk(elementProjectile(element)), `${element} projectile`).toBe(true);
      for (const frame of elementImpactFrames(element)) {
        expect(onDisk(frame), frame).toBe(true);
      }
    }
  });
});

describe("species registry", () => {
  it("accounts for every creature sprite on disk", () => {
    // Guards the other direction: art added to the folder but never registered is invisible
    // to the game, which is a silent and confusing way to lose work.
    const files = readdirSync(join(PUBLIC, "assets/creatures"))
      .filter((f) => f.endsWith(".webp"))
      .map((f) => f.replace(/_(left|right)\.webp$/, ""));

    const registered = new Set(SPECIES.flatMap((s) => s.stages.map((st) => st.spriteKey)));
    const orphans = [...new Set(files)].filter((f) => !registered.has(f));

    expect(orphans, `sprites on disk with no species entry:\n${orphans.join(", ")}`).toEqual([]);
  });

  it("has unique keys", () => {
    expect(SPECIES_BY_KEY.size).toBe(SPECIES.length);
  });

  it("gives every element at least one catchable creature", () => {
    // Storm and bone have no starter, so if they had no wild creatures either those
    // elements would be unreachable and a third of the type chart would be dead.
    for (const element of ELEMENTS) {
      const catchable = SPECIES.filter((s) => s.element === element);
      expect(catchable.length, `no creatures for ${element}`).toBeGreaterThan(0);
    }
  });

  it("orders stages by level, starting at 1", () => {
    for (const s of SPECIES) {
      expect(s.stages[0].minLevel, `${s.key} stage 1`).toBe(1);
      for (let i = 1; i < s.stages.length; i++) {
        expect(s.stages[i].minLevel, `${s.key} stage ${i + 1}`).toBeGreaterThan(
          s.stages[i - 1].minLevel,
        );
        expect(s.stages[i].stage).toBe(i + 1);
      }
    }
  });
});

describe("no hardcoded asset paths outside the manifest", () => {
  it("keeps /assets/ references confined to assets.ts", () => {
    const offenders: string[] = [];

    const walk = (dir: string) => {
      for (const entry of readdirSync(dir)) {
        const full = join(dir, entry);
        if (statSync(full).isDirectory()) {
          walk(full);
          continue;
        }
        if (!/\.(ts|tsx)$/.test(entry)) continue;
        if (full.endsWith("content/assets.ts") || full.endsWith("assets.test.ts")) continue;

        // Strip comments first — documentation is allowed to name the folder, code is not.
        const body = readFileSync(full, "utf8")
          .replace(/\/\*[\s\S]*?\*\//g, "")
          .replace(/(^|[^:])\/\/.*$/gm, "$1");

        if (body.includes("/assets/")) {
          offenders.push(full.replace(resolve(__dirname, "../.."), "."));
        }
      }
    };

    walk(resolve(__dirname, ".."));
    expect(
      offenders,
      `these bypass the manifest, so an art swap will miss them:\n${offenders.join("\n")}`,
    ).toEqual([]);
  });
});

describe("sprites composite over a backdrop", () => {
  /**
   * Every creature is drawn over a dark scene, so a sprite without an alpha channel shows
   * up as a white box around the creature.
   *
   * This exists because it happened twice. Once in a commit that re-encoded fourteen
   * sprites from their alpha-less PNG sources, and once when an asset conversion script
   * walked directories it had no business in and did the same to all eighty-four. Nothing
   * failed either time — the game rendered, the tests passed, and it was only caught by
   * eye, in a screenshot, mid-battle.
   */
  const sprites = readdirSync(join(PUBLIC, "assets/creatures")).filter((f) =>
    f.endsWith(".webp"),
  );

  it("has sprites to check", () => {
    expect(sprites.length).toBeGreaterThan(50);
  });

  it.concurrent("every creature sprite has an alpha channel", async () => {
    const opaque: string[] = [];
    for (const file of sprites) {
      const meta = await sharp(join(PUBLIC, "assets/creatures", file)).metadata();
      if (!meta.hasAlpha) opaque.push(file);
    }
    expect(
      opaque,
      `these will render in a white box:\n${opaque.join("\n")}`,
    ).toEqual([]);
  });

  it.concurrent("every creature sprite is actually cut out, not just alpha-capable", async () => {
    // An alpha channel that is fully opaque is the same white box with extra bytes.
    const uncut: string[] = [];
    for (const file of sprites) {
      const img = sharp(join(PUBLIC, "assets/creatures", file));
      const { data, info } = await img.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      const at = (x: number, y: number) => data[(y * info.width + x) * info.channels + 3];
      const corners = [
        at(2, 2),
        at(info.width - 3, 2),
        at(2, info.height - 3),
        at(info.width - 3, info.height - 3),
      ];
      if (corners.some((a) => a > 8)) uncut.push(file);
    }
    expect(uncut, `background still opaque in:\n${uncut.join("\n")}`).toEqual([]);
  });
});
