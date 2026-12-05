import { describe, expect, it } from "vitest";
import type { BlankSpaceAnalysis, BlankSpaceAudit } from "./dgaBlankSpace";
import {
  MONTH_END_POCKET_HYPOTHESIS_DATE, buildMonthEndPocketCounter, describeMonthEndPocketCounter,
} from "./monthEndPocketTrials";

const audit = (cutoff: string, nextDraw: string, hits: number, extra: Partial<BlankSpaceAudit> = {}) => ({
  horizon: 1, complete: true, invalidProjection: false, hits,
  pocket: { cutoff },
  projection: [{ date: nextDraw }],
  ...extra,
}) as unknown as BlankSpaceAudit;
const analysis = (audits: BlankSpaceAudit[]) => ({ audits }) as unknown as BlankSpaceAnalysis;

describe("counting the month-end pocket hypothesis as it accumulates", () => {
  it("counts one month-end as one trial however many pockets were alive there", () => {
    // Both pockets are decided by the same single draw, so counting them separately would
    // double a sample that has only one independent outcome in it.
    const counter = buildMonthEndPocketCounter(analysis([
      audit("2026-02-27", "2026-03-02", 1), audit("2026-02-27", "2026-03-02", 2),
    ]), "2026-01-01");

    expect(counter.trials).toHaveLength(1);
    expect(counter.trials[0].pockets).toBe(2);
    expect(counter.after.trials).toBe(1);
  });

  it("needs every pocket terminated, so one survivor fails the trial", () => {
    const counter = buildMonthEndPocketCounter(analysis([
      audit("2026-02-27", "2026-03-02", 1), audit("2026-02-27", "2026-03-02", 0),
    ]), "2026-01-01");

    expect(counter.trials[0].allTerminated).toBe(false);
    expect(counter.after.allTerminated).toBe(0);
  });

  it("never pools the trials that produced the idea with the trials that test it", () => {
    // Nine month-ends before the date, all terminated, is exactly the run that prompted this.
    // However long that run is, it must not move the post-registration verdict.
    const before = ["2024-06-28", "2024-07-31", "2024-09-30", "2024-12-30", "2025-04-30",
      "2025-09-29", "2026-02-27", "2026-06-29", "2026-08-31"]
      .map(cutoff => audit(cutoff, `${cutoff.slice(0, 4)}-${String(Number(cutoff.slice(5, 7)) % 12 + 1).padStart(2, "0")}-01`, 1));
    const counter = buildMonthEndPocketCounter(analysis([
      ...before,
      ...Array.from({ length: 40 }, (_, i) => audit(`2025-03-${String(i % 28 + 1).padStart(2, "0")}`, `2025-03-${String(i % 28 + 2).padStart(2, "0")}`, i % 2)),
    ]));

    expect(counter.before.trials).toBe(9);
    expect(counter.before.allTerminated).toBe(9);
    expect(counter.after.trials).toBe(0);
    // The whole point: a perfect nine-for-nine before the date settles nothing.
    expect(counter.settled).toBe(false);
    expect(counter.afterTail).toBeNull();
    expect(describeMonthEndPocketCounter(counter)).toContain("produced the idea and cannot test it");
    expect(describeMonthEndPocketCounter(counter)).toContain("no evidence yet");
  });

  it("splits on the first draw of the new month, which is the draw that decides the trial", () => {
    const counter = buildMonthEndPocketCounter(analysis([
      audit("2026-11-30", "2026-12-02", 1),
      audit("2026-10-30", "2026-11-02", 1),
    ]), MONTH_END_POCKET_HYPOTHESIS_DATE);

    expect(counter.trials.find(t => t.cutoff === "2026-11-30")?.era).toBe("after");
    expect(counter.trials.find(t => t.cutoff === "2026-10-30")?.era).toBe("before");
  });

  it("compares against ordinary draws only, leaving month-ends out of their own baseline", () => {
    const counter = buildMonthEndPocketCounter(analysis([
      audit("2026-03-04", "2026-03-06", 1), audit("2026-03-09", "2026-03-11", 0),
      audit("2026-03-13", "2026-03-16", 1), audit("2026-03-18", "2026-03-20", 0),
      audit("2026-03-31", "2026-04-01", 1),
    ]), "2026-01-01");

    expect(counter.baseline.trials).toBe(4);
    expect(counter.baseline.rate).toBeCloseTo(0.5, 5);
    expect(counter.after.trials).toBe(1);
  });

  it("holds a run to the app's two-standard-error mark before calling anything settled", () => {
    // Baseline of one terminated in two, then a post-registration run against it.
    const baseline = [audit("2026-03-04", "2026-03-06", 1), audit("2026-03-09", "2026-03-11", 0)];
    const run = (n: number) => Array.from({ length: n }, (_, i) =>
      audit(`2027-${String(i + 1).padStart(2, "0")}-28`, `2027-${String(i + 2).padStart(2, "0")}-01`, 1));

    const four = buildMonthEndPocketCounter(analysis([...baseline, ...run(4)]), "2027-01-01");
    expect(four.after.allTerminated).toBe(4);
    // Four heads at a 50% baseline is 6.25%: suggestive, not settled.
    expect(four.afterTail).toBeCloseTo(0.0625, 4);
    expect(four.settled).toBe(false);

    const six = buildMonthEndPocketCounter(analysis([...baseline, ...run(6)]), "2027-01-01");
    expect(six.afterTail).toBeCloseTo(0.015625, 5);
    expect(six.settled).toBe(true);
    expect(describeMonthEndPocketCounter(six)).toContain("cleared on post-registration trials alone");
  });

  it("ignores checks that are pending, left the field, or look further than one draw", () => {
    const counter = buildMonthEndPocketCounter(analysis([
      audit("2026-03-31", "2026-04-01", 1, { complete: false }),
      audit("2026-04-30", "2026-05-01", 1, { invalidProjection: true }),
      audit("2026-05-29", "2026-06-01", 1, { horizon: 3 }),
    ]), "2026-01-01");

    expect(counter.trials).toHaveLength(0);
    expect(buildMonthEndPocketCounter(null).trials).toHaveLength(0);
    expect(buildMonthEndPocketCounter(analysis([])).baseline.rate).toBeNull();
  });
});
