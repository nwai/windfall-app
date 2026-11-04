import type { AppPresetSnapshot } from "./presets";
import type { Draw } from "../types";
import { SETTINGS_MODEL_VERSION } from "./settingsTransparency";
import { predictorEntryClose, predictorTimestamp, PREDICTOR_TIMING_POLICY } from "./predictorAuditTiming";

export const AUTOMATIC_SETUP_RECEIPT_VERSION = "ASR-1";

export interface SetupHistoryScope {
  label: string;
  count: number;
  firstDate: string | null;
  lastDate: string | null;
  fingerprint: string;
}

export interface AutomaticSetupContext {
  version: typeof AUTOMATIC_SETUP_RECEIPT_VERSION;
  capturedAt: string;
  modelVersion: string;
  source: "current-setup" | "generation-start";
  settingsFingerprint: string;
  history: SetupHistoryScope[];
  target: { date: string; month: string; ordinal: number; monthLength: number };
  limitations: string[];
}

export interface GenerationExecutionReceipt {
  mode: "standard" | "rwr45";
  randomSeed: number | null;
  request: Record<string, unknown>;
}

export interface SetupSaveTiming {
  policy: string;
  firstTargetDate: string | null;
  cutoffAt: string | null;
  status: "before-entry-close" | "late-or-retrospective" | "unknown";
}

export function setupSaveTiming(targetDate: string | null, savedAt: string, updatedAt: string, retrospective = false): SetupSaveTiming {
  const cutoffAt = targetDate ? predictorEntryClose(targetDate) : null;
  const saved = predictorTimestamp(savedAt), updated = predictorTimestamp(updatedAt);
  return { policy: PREDICTOR_TIMING_POLICY, firstTargetDate: targetDate, cutoffAt,
    status: retrospective ? "late-or-retrospective" : !cutoffAt || saved === null || updated === null || updated < saved ? "unknown"
      : Math.max(saved, updated) < Date.parse(cutoffAt) ? "before-entry-close" : "late-or-retrospective" };
}

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value, (_key, item) =>
  item instanceof Set ? [...item] : item instanceof Map ? [...item.entries()] : item)) as T;

// Stable fingerprints detect changed inputs; they are not signatures or proof of pre-draw timing.
export function setupFingerprint(value: unknown): string {
  const stable = (item: unknown): unknown => Array.isArray(item) ? item.map(stable)
    : item && typeof item === "object" ? Object.fromEntries(Object.entries(item).filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => a.localeCompare(b)).map(([key, v]) => [key, stable(v)])) : item;
  const text = JSON.stringify(stable(value)) ?? "null";
  let hash = 2166136261;
  for (let i = 0; i < text.length; i += 1) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
  return (hash >>> 0).toString(16).padStart(8, "0");
}

export function setupHistoryScope(label: string, draws: Draw[]): SetupHistoryScope {
  const real = draws.filter(draw => !draw.isSimulated);
  return { label, count: real.length, firstDate: real[0]?.date ?? null, lastDate: real[real.length - 1]?.date ?? null,
    fingerprint: setupFingerprint(real.map(draw => ({ date: draw.date, main: draw.main, supp: draw.supp }))) };
}

export function attachAutomaticSetupContext(snapshot: AppPresetSnapshot, context: Pick<AutomaticSetupContext, "history" | "target">,
  now = new Date().toISOString()): AppPresetSnapshot {
  const copy = clone(snapshot);
  delete copy.automaticSetupContext;
  copy.automaticSetupContext = {
    ...context, version: AUTOMATIC_SETUP_RECEIPT_VERSION, capturedAt: now, source: "current-setup",
    modelVersion: SETTINGS_MODEL_VERSION, settingsFingerprint: setupFingerprint(copy),
    limitations: [
      "Captures main-generator controls, shared number sources, applied evidence and recorded history scopes, including Off values.",
      "Independent panel-local experiments, unsaved external notes and the user's reasoning are not inferred.",
      "History fingerprints detect changes; the CSV itself is not embedded. Restoring settings does not restore historical data.",
      "A save-time setup is context, not proof that it generated pasted games. Timestamps are local records, not independently certified.",
    ],
  };
  return copy;
}

export function attachGenerationExecution(snapshot: AppPresetSnapshot, mode: GenerationExecutionReceipt["mode"], request: unknown,
  randomSeed: number | null): AppPresetSnapshot {
  const copy = clone(snapshot);
  const payload = clone(request) as Record<string, unknown>;
  delete payload.history;
  copy.generationExecution = { mode, randomSeed, request: payload };
  copy.lastWorkerGenerationSeed = mode === "standard" ? randomSeed : null;
  if (copy.automaticSetupContext) {
    copy.automaticSetupContext.source = "generation-start";
    copy.automaticSetupContext.settingsFingerprint = setupFingerprint({ ...copy, automaticSetupContext: undefined });
  }
  return copy;
}

export function setupReceiptRows(snapshot: AppPresetSnapshot): Array<{ path: string; value: string }> {
  const rows: Array<{ path: string; value: string }> = [];
  const walk = (value: unknown, path: string) => {
    if (value && typeof value === "object" && !Array.isArray(value) && Object.keys(value).length) {
      Object.entries(value).forEach(([key, item]) => walk(item, path ? `${path}.${key}` : key));
    } else {
      rows.push({ path, value: value === undefined ? "Not recorded" : typeof value === "boolean" ? value ? "On" : "Off"
        : value === null ? "None recorded" : typeof value === "string" ? value : JSON.stringify(value) });
    }
  };
  walk(snapshot, "");
  return rows;
}
