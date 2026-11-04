import type { CandidateSet } from "../types";
import { isPredictionCaptureSession, type PredictionCaptureSession, type PredictionCaptureRunSnapshot } from "./predictionCapture";

export const LATEST_OUTPUT_CAPTURE_KEY = "windfall:latest-output-receipt:v1";

export function loadLatestOutputCapture(): PredictionCaptureSession | null {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(LATEST_OUTPUT_CAPTURE_KEY) ?? "null");
    return isPredictionCaptureSession(value) ? value : null;
  } catch { return null; }
}

export function saveLatestOutputCapture(session: PredictionCaptureSession | null): boolean {
  try {
    if (session) localStorage.setItem(LATEST_OUTPUT_CAPTURE_KEY, JSON.stringify(session));
    else localStorage.removeItem(LATEST_OUTPUT_CAPTURE_KEY);
    return true;
  } catch { return false; }
}

export function mergeSetupCaptureSessions(session: PredictionCaptureSession | null, latest: PredictionCaptureSession | null): PredictionCaptureSession | null {
  if (!session) return latest;
  if (!latest) return session;
  return { ...session, runs: [...new Map([...session.runs, ...latest.runs].map(run => [run.id, run])).values()],
    rows: [...new Map([...session.rows, ...latest.rows].map(row => [row.id, row])).values()] };
}

const key = (numbers: number[]) => numbers.slice().sort((a, b) => a - b).join("-");
export function findCapturedOutputRun(session: PredictionCaptureSession | null, candidates: CandidateSet[]): PredictionCaptureRunSnapshot | undefined {
  if (!session || !candidates.length) return undefined;
  const matches = session.runs.filter(run => candidates.every(candidate => session.rows.some(row => row.runId === run.id
    && key(row.main) === key(candidate.main) && key(row.supp) === key(candidate.supp))));
  return matches.length === 1 ? matches[0] : undefined;
}
