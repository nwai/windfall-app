import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const APP = readFileSync(resolve(process.cwd(), "src/App.tsx"), "utf8");
const card = () => APP.slice(APP.indexOf('aria-labelledby="decade-bias-title"'), APP.indexOf('aria-labelledby="group-bias-title"'));

describe("the rolling average on the decade cards", () => {
  it("comes from the active WFMQYH window, not the calendar month", () => {
    expect(APP).toContain("buildDecadeRollingAverages(realFilteredHistory, DEFAULT_ROLLING_SPAN)");
    // the monthly totals above it are a separate, calendar-based figure and must stay
    expect(APP).toContain("currentMonthDecadeTotals");
  });

  it("shows a per-draw rate and the span it covers", () => {
    expect(card()).toContain("Rolling {decadeRollingAverages.span}-draw:");
    expect(card()).toContain("{rate.rolling.toFixed(2)}");
  });

  it("gives each decade its own chance rate rather than one shared figure", () => {
    // 1.78 for a ten-number decade, 1.07 for 40-45: a single number would mislead
    expect(card()).toContain("{rate.chance.toFixed(2)}");
    expect(card()).toContain("8 x ${rate.size}/45");
  });

  it("states the departure from chance, so it need not be subtracted by eye", () => {
    expect(card()).toContain("{rate.departure.toFixed(2)}");
  });

  it("shows the whole-window rate too, so the direction of travel is visible", () => {
    expect(card()).toContain("window {rate.window.toFixed(2)}");
  });

  it("warns against comparing one decade with another", () => {
    expect(card()).toContain("compare a decade with its own chance rate rather than");
  });

  it("says the rate carries no claim about the next draw", () => {
    const c = card();
    expect(c).toContain("6/45");
    expect(c).toContain("2/45");
    expect(c).toMatch(/whatever its decade has done/);
  });

  it("says so plainly when the window holds no draws", () => {
    expect(card()).toContain("no draws in the active WFMQYH window");
    expect(card()).toContain("decadeRollingAverages.span === 0");
  });
});
