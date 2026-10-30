import { describe, expect, it } from "vitest";
import { assessPredictorTiming, predictorCloseLabel, predictorEntryClose, predictorTimestamp } from "./predictorAuditTiming";

describe("Predictor official entry-close timing", () => {
  it.each(["2026-07-24", "2026-10-23", "2026-04-03", "2026-04-06", "2026-10-02", "2026-10-05"])("uses fixed AEST on %s across DST boundaries", target => {
    expect(predictorEntryClose(target)).toBe(`${target}T09:30:00.000Z`);
    expect(assessPredictorTiming(target, `${target}T09:29:59.999Z`).freezeEligible).toBe(true);
    expect(assessPredictorTiming(target, `${target}T09:30:00.000Z`).freezeEligible).toBe(false);
    expect(assessPredictorTiming(target, `${target}T09:30:00.001Z`).freezeEligible).toBe(false);
  });
  it("displays the correct Melbourne winter and daylight-saving hours", () => {
    expect(predictorCloseLabel("2026-07-24")).toMatch(/7:30\s*pm/i);
    expect(predictorCloseLabel("2026-10-23")).toMatch(/8:30\s*pm/i);
    expect(predictorTimestamp("2026-10-23T20:29:59+11:00")).toBe(predictorTimestamp("2026-10-23T09:29:59Z"));
    expect(predictorTimestamp("2026-07-24T19:29:59+10:00")).toBe(predictorTimestamp("2026-07-24T09:29:59Z"));
    expect(predictorTimestamp("2026-10-23T02:29:59-07:00")).toBe(predictorTimestamp("2026-10-23T09:29:59Z"));
  });
  it.each([undefined, "bad", "2026-10-23", "2026-10-23T18:31:00", "2026-02-30T01:00:00Z", "2026-10-23T24:00:00Z", "2026-10-23T01:60:00Z", "2026-10-23T01:00:00+25:00"])("rejects ambiguous or malformed timestamp %s", timestamp => {
    expect(predictorTimestamp(timestamp)).toBeNull();
  });
  it.each(["2026-10-24", "2026-02-30", "10/23/26", "2026-10-23junk"])("rejects invalid or unscheduled target %s", target => {
    expect(predictorEntryClose(target)).toBeNull();
    expect(assessPredictorTiming(target, "2026-10-23T07:23:03.955Z").eligible).toBe(false);
  });
  it("accepts a same-day freeze/save/review and rejects late or reversed timestamps", () => {
    const saved = {createdAt:"2026-10-23T07:31:40.685Z",reviewedAt:"2026-10-23T07:31:40.685Z",reviewStatus:"reviewedByUser"};
    const check = (overrides = {}, frozen = "2026-10-23T07:23:03.955Z") => assessPredictorTiming("2026-10-23", frozen, {...saved,...overrides});
    expect(check().eligible).toBe(true);
    expect(check({reviewedAt:"2026-10-23T09:30:00Z"}).eligible).toBe(false);
    expect(check({createdAt:"2026-10-23T09:30:00Z",reviewedAt:"2026-10-23T09:30:01Z"}).eligible).toBe(false);
    expect(check({reviewedAt:"2026-10-23T07:30:00Z"}).eligible).toBe(false);
    expect(check({},"2026-10-23T07:32:00Z").eligible).toBe(false);
    expect(check({reviewStatus:"notReviewed"}).eligible).toBe(false);
    expect(check({reviewedAt:undefined}).eligible).toBe(false);
    expect(check({archivedAt:"2026-10-24T01:00:00Z"}).eligible).toBe(false);
    expect(check({createdAt:"bad"}).eligible).toBe(false);
  });
});
