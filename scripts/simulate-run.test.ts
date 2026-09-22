import { describe, it, expect } from "vitest";
import { runBatch } from "./simulate-run";
import { SPECIES } from "../src/content/creatures";

/**
 * The run is the unit of difficulty.
 *
 * A single fight is now mostly winnable on purpose — see the note in simulate-battle.test.ts.
 * What decides whether a route is worth walking is attrition across it, and these are the
 * numbers the plan committed to.
 *
 * These ran at 5% completion when this file was written. The route held 8.8 fights and 1.2
 * Camps — about 96 questions — and the health arithmetic simply did not close: a fight cost
 * 0.46 of the team's health, a whole route handed back 0.28, and there were nearly six
 * fights. No amount of skill finishes that.
 */

const midFoes = SPECIES.filter((s) => s.kind === "wild" && s.rarity === 2).map((s) => s.key);
const attackers = ["cinderpup", "toad", "crab"];

const run = (accuracy: number, rest: "camps" | "skip-camps" = "camps", team = attackers) =>
  runBatch({ teamKeys: team, enemyKeys: midFoes, level: 10, accuracy, rest, trials: 240 });

describe("finishing a run", () => {
  it("lets the reader we tune against finish more often than not", () => {
    // The whole design bends around this row. He is thirteen, reading four years behind,
    // and already believes he is bad at this.
    expect(run(0.6).completion).toBeGreaterThanOrEqual(0.55);
  });

  it("lets a typical reader finish comfortably", () => {
    expect(run(0.77).completion).toBeGreaterThanOrEqual(0.75);
  });

  it("still does not hand it to him", () => {
    // A run that cannot be lost makes the Camps, the satchel and the route meaningless.
    expect(run(0.6).completion).toBeLessThan(0.9);
  });

  it("rewards reading better", () => {
    expect(run(0.9).completion).toBeGreaterThan(run(0.77).completion);
    expect(run(0.77).completion).toBeGreaterThan(run(0.6).completion);
  });
});

describe("a run is one sitting", () => {
  it("asks 40-60 questions of the reader we tune against", () => {
    const r = run(0.6);
    expect(r.medianQuestions).toBeGreaterThanOrEqual(38);
    expect(r.medianQuestions).toBeLessThanOrEqual(62);
  });

  it("never becomes an expedition", () => {
    expect(run(0.6).p90Questions).toBeLessThan(110);
  });
});

describe("the route is a decision", () => {
  it("punishes skipping Camps", () => {
    // If this ever stops being true, the map is decoration and the node types are paint.
    const withCamps = run(0.6, "camps").completion;
    const without = run(0.6, "skip-camps").completion;
    expect(without).toBeLessThan(withCamps - 0.15);
  });
});

describe("bringing a healer", () => {
  it("is a real alternative, not a trap", () => {
    // It was a trap twice over: once because support creatures hit too softly, and once
    // because the policy measured the whole team's health while the bench sat at full and
    // the creature actually being hit was nearly dead.
    const healers = ["cinderpup", "toad", "newt"];
    expect(run(0.6, "camps", healers).completion).toBeGreaterThan(run(0.6).completion - 0.08);
  });
});
