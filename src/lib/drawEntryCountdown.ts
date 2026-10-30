import { predictorEntryClose } from "./predictorAuditTiming";

const DAY_MS = 86_400_000;
const AEST_OFFSET_MS = 10 * 60 * 60 * 1000;

export function nextDrawEntryClose(now: number): { targetDate: string; closesAt: string; remainingMs: number } | null {
  if (!Number.isFinite(now)) return null;
  const aest = new Date(now + AEST_OFFSET_MS);
  if (!Number.isFinite(aest.getTime())) return null;
  const start = Date.UTC(aest.getUTCFullYear(), aest.getUTCMonth(), aest.getUTCDate());
  for (let day = 0; day < 8; day++) {
    const targetDate = new Date(start + day * DAY_MS).toISOString().slice(0, 10);
    const closesAt = predictorEntryClose(targetDate);
    if (closesAt && Date.parse(closesAt) > now) return { targetDate, closesAt, remainingMs: Date.parse(closesAt) - now };
  }
  return null;
}

export function formatEntryCountdown(remainingMs: number): string {
  const seconds = Math.max(0, Math.ceil(remainingMs / 1000));
  return [Math.floor(seconds / 86400), Math.floor(seconds / 3600) % 24, Math.floor(seconds / 60) % 60, seconds % 60]
    .map(value => String(value).padStart(2, "0")).join(":");
}

export function entryCloseAestLabel(closesAt: string): string {
  return `${new Intl.DateTimeFormat("en-AU", { timeZone: "Australia/Brisbane", weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(closesAt))} AEST`;
}
