import { isScheduledDrawDate, parseDrawDateParts } from "./planningDrawContext";

export const PREDICTOR_TIMING_POLICY = "entry-close-1";
export const PREDICTOR_CLOSE_SOURCE = "https://help.thelott.com/hc/en-us/articles/900000403663-Are-lottery-draws-still-being-conducted";

// Require an explicit offset: a browser's own timezone must never decide eligibility.
export function predictorTimestamp(value: unknown): number | null {
  if (typeof value !== "string") return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,3})?(Z|[+-]\d{2}:\d{2})$/.exec(value);
  if (!match) return null;
  const [, year, month, day, hour, minute, second, offset] = match;
  const calendar = new Date(Date.UTC(+year, +month - 1, +day));
  if (calendar.getUTCFullYear() !== +year || calendar.getUTCMonth() !== +month - 1 || calendar.getUTCDate() !== +day
    || +hour > 23 || +minute > 59 || +second > 59
    || offset !== "Z" && (+offset.slice(1, 3) > 23 || +offset.slice(4) > 59)) return null;
  const time = Date.parse(value);
  return Number.isFinite(time) ? time : null;
}

export function predictorEntryClose(targetDate: string): string | null {
  const parts = parseDrawDateParts(targetDate);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(targetDate) || predictorTimestamp(`${targetDate}T09:30:00.000Z`) === null || !parts || !isScheduledDrawDate(parts)) return null;
  // Official close is 19:30 AEST (fixed UTC+10), not 19:30 Melbourne year-round.
  return `${targetDate}T09:30:00.000Z`;
}

export function predictorCloseLabel(targetDate: string): string {
  const cutoff = predictorEntryClose(targetDate);
  return cutoff ? new Intl.DateTimeFormat("en-AU", {
    timeZone: "Australia/Melbourne", day: "numeric", month: "short", year: "numeric",
    hour: "numeric", minute: "2-digit", timeZoneName: "short",
  }).format(new Date(cutoff)) : "Unavailable";
}

export interface PredictorSavedTiming {
  createdAt: string; reviewedAt?: string; reviewStatus?: string; archivedAt?: string;
}

export function assessPredictorTiming(targetDate: string, frozenAt: string, saved?: PredictorSavedTiming) {
  const cutoffAt = predictorEntryClose(targetDate), cutoff = cutoffAt ? Date.parse(cutoffAt) : null;
  const frozen = predictorTimestamp(frozenAt);
  const freezeEligible = cutoff !== null && frozen !== null && frozen < cutoff;
  let reason = !freezeEligible ? "Freeze time is missing, invalid, or at/after entry close. Descriptive results only."
    : "Frozen before entry close. Save and review before that cutoff to qualify for timing eligibility.";
  let eligible = false;
  if (saved && freezeEligible) {
    const created = predictorTimestamp(saved.createdAt), reviewed = predictorTimestamp(saved.reviewedAt);
    if (saved.archivedAt) reason = "Archived entry: excluded from formal comparison.";
    else if (saved.reviewStatus !== "reviewedByUser" || reviewed === null) reason = "Not reviewed with a valid timestamp: descriptive results only.";
    else if (created === null || created < frozen! || reviewed < created) reason = "Invalid timestamp order: freeze, save and review must be chronological.";
    else if (created >= cutoff! || reviewed >= cutoff!) reason = "Saved or reviewed at/after entry close: descriptive results only.";
    else { eligible = true; reason = "Frozen, saved and reviewed before entry close. Timing eligible; real target and unchanged source history are also required."; }
  }
  return { policy: PREDICTOR_TIMING_POLICY, cutoffAt, freezeEligible, eligible, reason };
}
