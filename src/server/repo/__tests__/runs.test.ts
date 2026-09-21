import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/server/db";
import {
  activeRun, arriveAtZone, startRun, enterNode, completeNode, endRun, type RunView,
} from "../runs";
import { nodeById } from "@/server/engine/run";

/**
 * Walking a run, against the real database.
 *
 * Reported: "I battled a creature in one but it didn't let me then advance to another
 * path node." The stored runs showed nodes being ENTERED (`currentNodeId` set) but never
 * cleared (`visited` empty), so the route never opened up. These tests walk the same
 * sequence the screen does.
 */

const PROFILE = "test-run-walker";

async function freshProfile() {
  await prisma.profile.deleteMany({ where: { id: PROFILE } });
  await prisma.profile.create({
    data: {
      id: PROFILE,
      displayName: "Run Walker",
      character: { create: { level: 6 } },
      creatures: {
        create: [{ speciesKey: "cinderpup", nickname: "Cinderpup", level: 6, teamSlot: 0 }],
      },
    },
  });
}

beforeEach(freshProfile);
afterAll(async () => {
  await prisma.profile.deleteMany({ where: { id: PROFILE } });
});

const kindOf = (run: RunView, id: string) => nodeById(run.map, id)?.kind;

describe("walking a run", () => {
  it("opens on exactly the entrance", async () => {
    const run = await startRun(PROFILE, "foundations");
    expect(run.visited).toEqual([]);
    expect(run.available).toEqual(run.map.entrances);
    expect(run.available).toHaveLength(1);
  });

  it("clears a node and opens the ones beyond it", async () => {
    // THE REPORTED BUG. Entering set `currentNodeId`; if completing never lands, the
    // route still offers only the entrance and the run cannot progress.
    let run = await startRun(PROFILE, "foundations");
    const first = run.available[0];

    run = await enterNode(PROFILE, first);
    expect(run.currentNodeId).toBe(first);
    expect(run.visited, "entering must not clear it on its own").toEqual([]);

    run = await completeNode(PROFILE, { teamHp: { anything: 10 } });
    expect(run.visited, "the node was never marked cleared").toEqual([first]);
    expect(run.currentNodeId).toBeNull();

    const beyond = nodeById(run.map, first)!.next;
    expect(run.available.length).toBeGreaterThan(0);
    expect(run.available).toEqual(expect.arrayContaining(beyond));
    expect(run.available).not.toContain(first);
  });

  it("walks the whole way to the boss", async () => {
    let run = await startRun(PROFILE, "foundations");

    for (let step = 0; step < 20 && run.status === "active"; step++) {
      const next = run.available[0];
      expect(next, `no way forward after ${run.visited.length} nodes`).toBeDefined();
      run = await enterNode(PROFILE, next);
      run = await completeNode(PROFILE);
    }

    expect(run.status).toBe("won");
    expect(run.visited.at(-1)).toBe(run.map.bossId);
  });

  it("refuses a node that is not adjacent to where you are", async () => {
    const run = await startRun(PROFILE, "foundations");
    const faraway = run.map.nodes.find((n) => n.column === 3)!;
    await expect(enterNode(PROFILE, faraway.id)).rejects.toThrow(/cannot move/);
  });

  it("carries damage between nodes", async () => {
    let run = await startRun(PROFILE, "foundations");
    const creature = Object.keys(run.teamHp)[0];
    const full = run.teamHp[creature];

    run = await enterNode(PROFILE, run.available[0]);
    run = await completeNode(PROFILE, { teamHp: { [creature]: full - 12 } });

    expect(run.teamHp[creature]).toBe(full - 12);
    const reloaded = await activeRun(PROFILE);
    expect(reloaded!.teamHp[creature], "damage did not survive a reload").toBe(full - 12);
  });

  it("keeps a run resumable after leaving the page", async () => {
    let run = await startRun(PROFILE, "foundations");
    run = await enterNode(PROFILE, run.available[0]);
    run = await completeNode(PROFILE);

    const resumed = await activeRun(PROFILE);
    expect(resumed!.id).toBe(run.id);
    expect(resumed!.visited).toEqual(run.visited);
  });

  it("does not resurrect a run that was abandoned", async () => {
    await startRun(PROFILE, "foundations");
    await endRun(PROFILE, "left");
    expect(await activeRun(PROFILE)).toBeNull();
  });
});

describe("switching zones", () => {
  it("abandons the run in progress", async () => {
    // Worth pinning because it is destructive and silent: walking into another zone
    // throws away everything cleared in the current one.
    let run = await startRun(PROFILE, "foundations");
    run = await enterNode(PROFILE, run.available[0]);
    run = await completeNode(PROFILE);
    expect(run.visited).toHaveLength(1);

    const other = await startRun(PROFILE, "vocabulary");
    expect(other.zoneKey).toBe("vocabulary");
    expect(other.visited).toEqual([]);

    const foundations = await prisma.run.findFirst({
      where: { profileId: PROFILE, zoneKey: "foundations" },
      orderBy: { startedAt: "desc" },
    });
    expect(foundations!.status).toBe("left");
  });
});

describe("arriving at a zone", () => {
  it("offers to set out when the player has never been", async () => {
    expect(await arriveAtZone(PROFILE, "foundations")).toEqual({ kind: "none" });
  });

  it("resumes a run in progress without touching it", async () => {
    let run = await startRun(PROFILE, "foundations");
    run = await enterNode(PROFILE, run.available[0]);
    run = await completeNode(PROFILE);

    const arrival = await arriveAtZone(PROFILE, "foundations");
    expect(arrival.kind).toBe("active");
    if (arrival.kind !== "active") throw new Error("unreachable");
    expect(arrival.run.id).toBe(run.id);
    expect(arrival.run.visited).toEqual(run.visited);
  });

  it("reports a run that ended instead of quietly starting another", async () => {
    // THE REPORTED BUG. Losing ended the run; walking back to the route then built a
    // fresh map, so the fight the player had just won appeared never to have happened.
    let run = await startRun(PROFILE, "foundations");
    run = await enterNode(PROFILE, run.available[0]);
    run = await completeNode(PROFILE);
    await endRun(PROFILE, "lost");

    const arrival = await arriveAtZone(PROFILE, "foundations");
    expect(arrival.kind).toBe("ended");
    if (arrival.kind !== "ended") throw new Error("unreachable");
    expect(arrival.status).toBe("lost");
    expect(arrival.cleared, "the player should be told how far they got").toBe(1);
    expect(arrival.total).toBeGreaterThan(1);
  });

  it("does not create a run just by looking at the zone", async () => {
    await arriveAtZone(PROFILE, "foundations");
    await arriveAtZone(PROFILE, "foundations");
    expect(await prisma.run.count({ where: { profileId: PROFILE } })).toBe(0);
  });

  it("points the player back at a run they left open in another zone", async () => {
    let run = await startRun(PROFILE, "vocabulary");
    run = await enterNode(PROFILE, run.available[0]);
    await completeNode(PROFILE);

    const arrival = await arriveAtZone(PROFILE, "foundations");
    expect(arrival.kind).toBe("elsewhere");
    if (arrival.kind !== "elsewhere") throw new Error("unreachable");
    expect(arrival.zoneKey).toBe("vocabulary");
    expect(arrival.cleared).toBe(1);

    // And looking must not have abandoned it.
    expect((await activeRun(PROFILE))!.zoneKey).toBe("vocabulary");
  });
});
