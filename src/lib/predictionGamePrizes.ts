import type { PredictionJournalEntry } from "./predictionJournal";
import type { WeekdayWindfallPrizeDivision } from "./prizeDivisions";
import type { Draw } from "../types";
import { preparePredictionGameHistory } from "./predictionGameHistory";
import { datePartsToIso, parseDrawDateParts } from "./planningDrawContext";

export type ReportedPrizeDivision = Exclude<WeekdayWindfallPrizeDivision, "—">;
export const REPORTED_PRIZE_DIVISIONS: ReportedPrizeDivision[] = ["Div1", "Div2", "Div3", "Div4", "Div5", "Div6"];

export interface JournalGamePrizeReport {
  version: 1;
  source: "user";
  division: ReportedPrizeDivision | null;
  reportedAt: string;
  updatedAt: string;
}
export type JournalGamePrizeReports = Record<string, JournalGamePrizeReport>;

export function eligibleJournalPrizeTarget(history: Draw[], target: Draw | undefined): Draw | undefined {
  if (!target || target.isSimulated) return undefined;
  const parts = parseDrawDateParts(target.date);
  if (!parts) return undefined;
  const date = datePartsToIso(parts);
  return preparePredictionGameHistory(history, date).draws.find(draw => draw.date === date);
}

export function normalizeGamePrizeReports(value: unknown, gameKeys: readonly string[]): JournalGamePrizeReports {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const validKeys = new Set(gameKeys);
  return Object.fromEntries(Object.entries(value).flatMap(([key, report]) => {
    const item = report as Partial<JournalGamePrizeReport> | null;
    if (!validKeys.has(key) || !item || item.version !== 1 || item.source !== "user"
      || typeof item.reportedAt !== "string" || !Number.isFinite(Date.parse(item.reportedAt))
      || typeof item.updatedAt !== "string" || !Number.isFinite(Date.parse(item.updatedAt))
      || Date.parse(item.updatedAt) < Date.parse(item.reportedAt)
      || item.division !== null && !REPORTED_PRIZE_DIVISIONS.includes(item.division as ReportedPrizeDivision)) return [];
    return [[key, { version: 1, source: "user", division: item.division, reportedAt: item.reportedAt, updatedAt: item.updatedAt }]];
  })) as JournalGamePrizeReports;
}

export function changeGamePrizeReport(reports: JournalGamePrizeReports, key: string, enabled: boolean, division: ReportedPrizeDivision | null, now: string): JournalGamePrizeReports {
  const next = { ...reports };
  if (!enabled) delete next[key];
  else next[key] = { version: 1, source: "user", division: division && REPORTED_PRIZE_DIVISIONS.includes(division) ? division : null, reportedAt: next[key]?.reportedAt ?? now, updatedAt: now };
  return next;
}

export function annotateJournalGamePrize(entry: PredictionJournalEntry, key: string, enabled: boolean, division: ReportedPrizeDivision | null, now: string): PredictionJournalEntry {
  const keys = entry.captureBatch?.games.map(game => game.mainKey) ?? [];
  if (!keys.includes(key)) return entry;
  const reports = normalizeGamePrizeReports(entry.gamePrizeReports, keys);
  const changed = changeGamePrizeReport(reports, key, enabled, division, now);
  // Outcome annotations have their own timestamp. Never make a pre-draw prediction look edited after the draw.
  return { ...entry, revision: entry.revision + 1, gamePrizeReports: changed, outcomeAnnotationsUpdatedAt: now };
}
