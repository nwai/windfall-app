import { describe, expect, it } from "vitest";
import { entryCloseAestLabel, formatEntryCountdown, nextDrawEntryClose } from "./drawEntryCountdown";

describe("Next draw entry-close countdown", () => {
  it.each([
    ["2026-10-23T09:29:59.999Z", "2026-10-23", "00:00:00:01"],
    ["2026-10-23T09:30:00Z", "2026-10-26", "03:00:00:00"],
    ["2026-10-26T09:30:00Z", "2026-10-28", "02:00:00:00"],
    ["2026-10-28T09:30:00Z", "2026-10-30", "02:00:00:00"],
    ["2026-10-25T23:59:59Z", "2026-10-26", "00:09:30:01"],
    ["2026-12-31T23:59:59Z", "2027-01-01", "00:09:30:01"],
    ["2026-07-24T19:29:59+10:00", "2026-07-24", "00:00:00:01"],
    ["2026-10-23T20:29:59+11:00", "2026-10-23", "00:00:00:01"],
    ["2026-10-02T09:30:00Z", "2026-10-05", "03:00:00:00"],
    ["2026-04-03T09:30:00Z", "2026-04-06", "03:00:00:00"],
  ])("uses the next future entry close at %s", (now, target, countdown) => {
    const next = nextDrawEntryClose(Date.parse(now))!;
    expect(next.targetDate).toBe(target);
    expect(next.closesAt).toBe(`${target}T09:30:00.000Z`);
    expect(formatEntryCountdown(next.remainingMs)).toBe(countdown);
  });
  it("formats duration components without drift or negative time", () => {
    expect(formatEntryCountdown(90061000)).toBe("01:01:01:01");
    expect(formatEntryCountdown(1)).toBe("00:00:00:01");
    expect(formatEntryCountdown(0)).toBe("00:00:00:00");
    expect(formatEntryCountdown(-1000)).toBe("00:00:00:00");
    expect(nextDrawEntryClose(NaN)).toBeNull();
    expect(nextDrawEntryClose(Infinity)).toBeNull();
  });
  it("keeps the deadline label in AEST, not the browser or Melbourne daylight timezone", () => {
    for (const date of ["2026-07-24","2026-10-23"]) {
      expect(entryCloseAestLabel(`${date}T09:30:00.000Z`)).toMatch(/7:30\s*pm AEST/i);
    }
  });
});
