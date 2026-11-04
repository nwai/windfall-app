import { beforeEach, describe, expect, it } from "vitest";
import { appendPredictionCaptureRun, buildPredictionCaptureBatch, createPredictionCaptureSession, parsePredictionCaptureRows } from "./predictionCapture";
import { findCapturedOutputRun, loadLatestOutputCapture, mergeSetupCaptureSessions, saveLatestOutputCapture } from "./latestSetupCapture";
import type { AppPresetSnapshot } from "./presets";

const candidates = [{ main: [1, 2, 3, 4, 5, 6], supp: [7, 8] }];
const captured = () => appendPredictionCaptureRun(createPredictionCaptureSession(), { action: "generated", candidates,
  setupSnapshot: { knobs: {}, maxLastDrawMatchesValue: 2 } as AppPresetSnapshot, windowLabel: "13 real draws", windowDrawCount: 13 }).session;

describe("Latest output setup capture", () => {
  beforeEach(() => localStorage.clear());
  it("keeps one replaceable receipt and links an exact pasted game to it", () => {
    const session = captured();
    expect(saveLatestOutputCapture(session)).toBe(true);
    expect(loadLatestOutputCapture()).toEqual(session);
    const batch = buildPredictionCaptureBatch({ session: loadLatestOutputCapture(), externalRows: parsePredictionCaptureRows("1,2,3,4,5,6\n9,10,11,12,13,14") });
    expect(batch.sourceSummary.capturedGames).toBe(1);
    expect(batch.sourceSummary.externalGames).toBe(1);
    expect(batch.runSnapshots[0].setupSnapshot.maxLastDrawMatchesValue).toBe(2);
    saveLatestOutputCapture(null);
    expect(loadLatestOutputCapture()).toBeNull();
    expect(batch.runSnapshots).toHaveLength(1);
  });
  it("does not guess an original run for ambiguous, external or role-different rows", () => {
    const session = captured();
    expect(findCapturedOutputRun(session, candidates)?.setupSnapshot.maxLastDrawMatchesValue).toBe(2);
    expect(mergeSetupCaptureSessions(session, session)?.runs).toHaveLength(1);
    expect(findCapturedOutputRun(session, [{ main: candidates[0].main, supp: [8, 9] }])).toBeUndefined();
    const merged = mergeSetupCaptureSessions(session, captured());
    expect(merged?.runs).toHaveLength(2);
    expect(findCapturedOutputRun(merged, candidates)).toBeUndefined();
  });
});
