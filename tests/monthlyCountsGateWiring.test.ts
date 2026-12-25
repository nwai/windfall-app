import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const app = readFileSync(resolve(process.cwd(), "src/App.tsx"), "utf8");

describe("the monthly-counts gate has one definition and no copies", () => {
  it("no longer re-derives the gate condition anywhere in App", () => {
    // The old expression, repeated at three sites, is what let the receipt and the
    // generator disagree about whether monthly minimums were in force.
    expect(app).not.toContain("bucketCoveragePlannerCountTotal > 0 &&");
  });

  it("reads the gate at every site that needs it", () => {
    expect([...app.matchAll(/monthlyCountsGate\.open/g)]).toHaveLength(3);
  });

  it("builds the gate exactly once", () => {
    expect([...app.matchAll(/resolveMonthlyCountsGate\(/g)]).toHaveLength(1);
  });

  it("hands the generator the buckets the gate carries, not a separately held value", () => {
    expect([...app.matchAll(/buckets: monthlyCountsGate\.buckets,/g)]).toHaveLength(2);
  });

  it("imports the frequency-count helpers rather than keeping a second copy", () => {
    expect(app).toContain('from "./lib/monthlyCountsGate"');
    for (const helper of [
      "const MONTHLY_FREQUENCY_KEYS",
      "const zeroMonthlyFrequencyConstraints",
      "const maxMonthlyFrequencyConstraints",
      "const formatMonthlyConstraintCountsForTrace",
    ]) {
      expect(app).not.toContain(helper);
    }
  });
});

describe("the monthly-counts receipt reports what generation received", () => {
  const row = app.slice(app.indexOf('id: "monthly-counts"'));
  const applied = row.slice(0, row.indexOf("source:"));

  it("takes its applied line from the gate", () => {
    expect(applied).toContain("applied: describeMonthlyCountsGate(monthlyCountsGate)");
  });

  it("no longer prints the Construction counts straight from the payload", () => {
    // The payload existing never meant the counts were applied.
    expect(applied).not.toContain("monthlyConstraintPayload.constraints");
    expect(applied).not.toContain("monthlyConstructiveEnabled && monthlyConstraintPayload");
  });

  it("still reports the switch positions under requested", () => {
    expect(applied).toContain("requested:");
    expect(applied).toContain("monthlyConstructiveEnabled");
    expect(applied).toContain("acceptanceNeedsEnabled");
  });
});
