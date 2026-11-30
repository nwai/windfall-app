import { describe, expect, it } from "vitest";
import type { Draw } from "../types";
import {
  allocateNeighbourProfileQuotas,
  describeNeighbourSources,
  neighbourBadgeFor,
  neighbourSourcesFor,
  applyNeighbourProfileQuotas,
  buildNeighbourProfileCloud,
  buildNeighbourProfileDistribution,
  buildNeighbourProfileQuotaPlan,
  neighbourProfileCloudTargets,
  neighbourProfileForNumbers,
  neighbourProfileKey,
  neighbourProfileReachability,
  nextNeighbourProfileTarget,
  parseNeighbourProfileKey,
} from "./latestNeighbourProfileQuotas";

// Previous draw used throughout: all eight of [1,2,3,4,10,20,30,40].
//   ±1 cloud = {1,2,3,4,5,9,11,19,21,29,31,39,41}
//   ±2 cloud = {1,2,3,4,5,6,8,12,18,22,28,32,38,42}
// Both columns hold 1-5, so those five numbers each fill one slot and score in both.
const previous: Draw = { date: "2026-06-01", main: [1, 2, 3, 4, 10, 20], supp: [30, 40] };
const field = Array.from({ length: 45 }, (_, index) => index + 1);

describe("latest-draw neighbour profile cloud", () => {
  it("builds both columns from all eight previous numbers and records the overlap", () => {
    const cloud = buildNeighbourProfileCloud([...previous.main, ...previous.supp]);
    expect([...cloud.pm1].sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 9, 11, 19, 21, 29, 31, 39, 41]);
    expect([...cloud.pm2].sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 8, 12, 18, 22, 28, 32, 38, 42]);
    expect([...cloud.both].sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5]);
    // 0 and 46 are off the field and must not appear from 1-1 or 45+1.
    expect(cloud.union.has(0)).toBe(false);
    expect([...cloud.union].every(n => n >= 1 && n <= 45)).toBe(true);
  });

  it("counts a shared number in both columns while it fills one slot", () => {
    const cloud = buildNeighbourProfileCloud([...previous.main, ...previous.supp]);
    // 3 is +2 of 1 and +1 of 2, so it scores once in each column from a single slot.
    expect(neighbourProfileForNumbers([3], cloud)).toEqual({ pm1: 1, pm2: 1 });
    expect(neighbourProfileForNumbers([6, 7, 8, 13, 14, 15], cloud)).toEqual({ pm1: 0, pm2: 2 });
  });
});

describe("observed profile distribution", () => {
  const history: Draw[] = [
    previous,
    { date: "2026-06-03", main: [6, 7, 8, 13, 14, 15], supp: [16, 17] },
    { date: "2026-06-05", main: [5, 9, 11, 19, 21, 29], supp: [23, 24] },
  ];

  it("measures the played six by default and the whole row when asked", () => {
    const mains = buildNeighbourProfileDistribution(history, "mains");
    expect(mains.transitions).toBe(2);
    // Transition 1 scores [6,7,8,13,14,15] against draw one's cloud: 0/2.
    // Transition 2 scores [5,9,11,19,21,29] against draw two's cloud, where 5 and 9 sit in both
    // columns and 11 and 19 in +/-2 only: 2/4.
    expect(mains.rows.map(row => row.profile).sort()).toEqual(["0/2", "2/4"]);

    const all8 = buildNeighbourProfileDistribution(history, "all8");
    expect(all8.transitions).toBe(2);
    // On this fixture every supplementary falls outside both clouds, so the two scopes agree
    // here. "scores the same row differently at each scope" below covers the divergent case,
    // which is the common one: the two bases disagree for 79.7% of the real history.
    expect(all8.rows.map(row => row.profile).sort()).toEqual(["0/2", "2/4"]);
  });

  it("reports real counts and shares without smoothing an unobserved profile into existence", () => {
    const distribution = buildNeighbourProfileDistribution(history, "mains");
    expect(distribution.rows.every(row => row.observed > 0)).toBe(true);
    expect(distribution.rows.reduce((sum, row) => sum + row.observed, 0)).toBe(distribution.transitions);
    expect(distribution.rows.reduce((sum, row) => sum + row.percent, 0)).toBeCloseTo(100, 6);
    expect(distribution.rows.find(row => row.profile === "1/1")).toBeUndefined();
  });

  it("skips a pair that lacks a full set of numbers and ignores simulated draws", () => {
    const ragged = buildNeighbourProfileDistribution([
      previous,
      { date: "2026-06-03", main: [6, 7, 8], supp: [16, 17] },
      { date: "2026-06-05", main: [5, 9, 11, 19, 21, 29], supp: [23, 24] },
    ], "mains");
    expect(ragged.skipped).toBe(2);
    expect(ragged.transitions).toBe(0);

    const withSimulated = buildNeighbourProfileDistribution([
      ...history,
      { date: "2026-06-08", main: [1, 2, 3, 4, 5, 6], supp: [7, 8], isSimulated: true },
    ], "mains");
    expect(withSimulated.transitions).toBe(2);
  });
});

describe("profile reachability", () => {
  const cloud = buildNeighbourProfileCloud([...previous.main, ...previous.supp]);

  it("refuses a profile the slots cannot hold and accepts one they can", () => {
    const { reachable, unreachable } = neighbourProfileReachability(
      cloud, field, [{ pm1: 2, pm2: 2 }, { pm1: 6, pm2: 6 }, { pm1: 0, pm2: 0 }], "mains",
    );
    expect(reachable.has("2/2")).toBe(true);
    expect(reachable.has("0/0")).toBe(true);
    // ±1 6 / ±2 6 needs twelve column hits from six slots; only the five shared numbers
    // double up, so the most six slots can score is 6 + 5 = 11 in total, not 6 and 6.
    expect(reachable.has("6/6")).toBe(false);
    expect(unreachable.get("6/6")).toContain("needs more than the pool offers");
  });

  it("tightens as the pool shrinks", () => {
    const poolWithoutPm1 = field.filter(n => !cloud.pm1.has(n));
    const { reachable } = neighbourProfileReachability(cloud, poolWithoutPm1, [{ pm1: 1, pm2: 1 }], "mains");
    expect(reachable.has("1/1")).toBe(false);
  });
});

describe("profile quota allocation", () => {
  it("allocates in proportion to observed counts and sums to the request", () => {
    const rows = [
      { profile: "2/2", observed: 56 },
      { profile: "1/2", observed: 55 },
      { profile: "1/1", observed: 38 },
      { profile: "2/1", observed: 37 },
    ];
    const quotas = allocateNeighbourProfileQuotas(20, rows);
    expect(Object.values(quotas).reduce((sum, quota) => sum + quota, 0)).toBe(20);
    expect(quotas["2/2"]).toBeGreaterThanOrEqual(quotas["2/1"]);
    expect(allocateNeighbourProfileQuotas(0, rows)).toEqual({});
    expect(allocateNeighbourProfileQuotas(10, [{ profile: "2/2", observed: 0 }])).toEqual({});
    expect(allocateNeighbourProfileQuotas(10, [{ profile: "nonsense", observed: 5 }])).toEqual({});
  });

  it("drops an unreachable profile from the plan and says so rather than silently shrinking", () => {
    const cloud = buildNeighbourProfileCloud([...previous.main, ...previous.supp]);
    const history: Draw[] = [
      previous,
      { date: "2026-06-03", main: [5, 9, 11, 19, 21, 29], supp: [23, 24] },
    ];
    const plan = buildNeighbourProfileQuotaPlan(10, history, {
      countScope: "mains", cloud, availableNumbers: field.filter(n => !cloud.pm1.has(n)),
    });
    expect(plan.distribution.rows).toHaveLength(1);
    expect(plan.droppedProfiles.size).toBe(1);
    expect(plan.quotas).toEqual({});
    expect(plan.unallocated).toBe(10);
    expect(plan.summary).toContain("unreachable from the current pool");
  });
});

describe("applying profile quotas", () => {
  const cloud = buildNeighbourProfileCloud([...previous.main, ...previous.supp]);

  it("never exceeds a quota and never admits an unallocated profile", () => {
    const rows = [
      { main: [6, 7, 8, 13, 14, 15], supp: [16, 17] },   // 0/2
      { main: [6, 7, 8, 13, 14, 15], supp: [23, 24] },   // 0/2
      { main: [6, 7, 8, 13, 14, 15], supp: [25, 26] },   // 0/2
      { main: [5, 9, 11, 19, 21, 29], supp: [23, 24] },  // 6/1
    ];
    const result = applyNeighbourProfileQuotas(rows, 4, { "0/2": 2 }, cloud, "mains");
    expect(result.candidates).toHaveLength(2);
    expect(result.acceptedProfiles).toEqual({ "0/2": 2 });
    expect(result.candidates.every(row => (
      neighbourProfileKey(neighbourProfileForNumbers(row.main, cloud)) === "0/2"
    ))).toBe(true);
    expect(result.shortfalls).toEqual({});
  });

  it("reports a shortfall instead of back-filling from another profile", () => {
    const rows = [{ main: [6, 7, 8, 13, 14, 15], supp: [16, 17] }];
    const result = applyNeighbourProfileQuotas(rows, 3, { "0/2": 1, "6/1": 2 }, cloud, "mains");
    expect(result.candidates).toHaveLength(1);
    expect(result.shortfalls).toEqual({ "6/1": 2 });
  });

  it("scores the same row differently at each scope", () => {
    const row = { main: [6, 7, 13, 14, 15, 16], supp: [8, 12] };
    expect(neighbourProfileKey(neighbourProfileForNumbers(row.main, cloud))).toBe("0/1");
    expect(neighbourProfileKey(neighbourProfileForNumbers([...row.main, ...row.supp], cloud))).toBe("0/3");
  });
});

describe("profile targeting helpers", () => {
  it("parses and rejects profile keys", () => {
    expect(parseNeighbourProfileKey("2/3")).toEqual({ pm1: 2, pm2: 3 });
    expect(parseNeighbourProfileKey("2-3")).toBeNull();
    expect(parseNeighbourProfileKey("")).toBeNull();
  });

  it("picks only profiles that still owe candidates, and stops when every quota is met", () => {
    const quotas = { "0/2": 2, "6/1": 1 };
    expect(nextNeighbourProfileTarget(quotas, { "0/2": 2, "6/1": 1 }, () => 0.5)).toBeNull();
    const only = nextNeighbourProfileTarget(quotas, { "0/2": 2 }, () => 0.5);
    expect(only).toEqual({ pm1: 6, pm2: 1 });
    const picked = new Set<string>();
    for (let i = 0; i < 50; i += 1) {
      const target = nextNeighbourProfileTarget(quotas, {}, () => i / 50);
      if (target) picked.add(neighbourProfileKey(target));
    }
    expect([...picked].sort()).toEqual(["0/2", "6/1"]);
  });

  it("exposes the plain cloud as a construction mask carrying both offsets where they overlap", () => {
    const cloud = buildNeighbourProfileCloud([...previous.main, ...previous.supp]);
    const targets = neighbourProfileCloudTargets(cloud);
    expect(targets).toHaveLength(cloud.union.size);
    expect(targets.find(target => target.number === 3)?.offsets).toEqual([1, 2]);
    expect(targets.find(target => target.number === 9)?.offsets).toEqual([1]);
    expect(targets.find(target => target.number === 8)?.offsets).toEqual([2]);
  });
});

describe("per-number neighbour badges", () => {
  const cloud = buildNeighbourProfileCloud([...previous.main, ...previous.supp]);

  it("awards the badge each number has actually earned, and none to a non-neighbour", () => {
    // 9 is +1 of 10 only. 8 is -2 of 10 only. 3 is +2 of 1 and +1 of 2, so it earns both.
    expect(neighbourBadgeFor(9, cloud)).toBe("pm1");
    expect(neighbourBadgeFor(8, cloud)).toBe("pm2");
    expect(neighbourBadgeFor(3, cloud)).toBe("both");
    // 7 is three away from 10 and five from 2: not a neighbour at any offset.
    expect(neighbourBadgeFor(7, cloud)).toBeNull();
    expect(neighbourBadgeFor(45, cloud)).toBeNull();
  });

  it("lists every source and offset that puts a number in the cloud", () => {
    expect(neighbourSourcesFor(9, cloud)).toEqual([{ offset: -1, source: 10 }]);
    // 3 sits one below 4, one above 2 and two above 1, all three of which were drawn.
    expect(neighbourSourcesFor(3, cloud)).toEqual([
      { offset: -1, source: 4 },
      { offset: 1, source: 2 },
      { offset: 2, source: 1 },
    ]);
    expect(neighbourSourcesFor(7, cloud)).toEqual([]);
    expect(neighbourSourcesFor(0, cloud)).toEqual([]);
  });

  it("describes the reason in plain language without claiming any advantage", () => {
    expect(describeNeighbourSources(9, cloud)).toBe("9 is \u22121 from 10 in the latest draw");
    expect(describeNeighbourSources(3, cloud)).toBe("3 is \u22121 from 4, +1 from 2 and +2 from 1 in the latest draw");
    expect(describeNeighbourSources(7, cloud)).toBeNull();
  });
});
