import type { Draw } from "../types";
import { portfolioIsoDate } from "./evidencePortfolio";
import { normalizeSelectionInsightNumbers } from "./selectionInsights";
import { rankSupplementaryPairs } from "./nextDrawEvidenceEnsemble";

// Saved receipts bind to this recipe; add a version rather than retuning it in place.
export const TEMPERED_SUPP_VERSION = "TSR-1";
export const TEMPERED_SUPP_POLICY = {
  backgroundPriorAppearances: 16, recentPriorAppearances: 16,
  minimumRecentLift: 0.8, maximumRecentLift: 1.25,
  pairPriorCoDraws: 56, pairWeight: 0.25,
} as const;

export interface TemperedSuppNumberEvidence {
  number: number;
  backgroundAppearances: number; backgroundSupps: number;
  recentAppearances: number; recentSupps: number;
  backgroundRoleEstimate: number; recentEvidenceShare: number; recentLift: number;
  temperedRoleSupport: number;
}
export interface TemperedSuppPairRow {
  pair: [number, number]; score: number; rank: number; ties: number;
  coDraws: number; exactSupps: number;
}
export interface TemperedSuppComparison {
  version: typeof TEMPERED_SUPP_VERSION;
  pair: [number, number] | null;
  rows: TemperedSuppPairRow[];
  numbers: TemperedSuppNumberEvidence[];
  recentContrastAvailable: boolean;
  recentDraws: number; backgroundDraws: number;
  recentSuppObservations: number;
}

// Sources must already be qualified, chronological and mutually consistent by the shared audit caller.
export function rankTemperedSuppPairs(selected: readonly number[], active: readonly Draw[], full: readonly Draw[]): TemperedSuppComparison | null {
  const selectedNumbers = normalizeSelectionInsightNumbers([...selected]);
  if (selectedNumbers.length !== 8) return null;
  const activeDates = new Set(active.map(draw => portfolioIsoDate(draw.date)));
  const background = full.filter(draw => !activeDates.has(portfolioIsoDate(draw.date)));
  const recentContrastAvailable = active.length > 0 && background.length > 0;
  const counts = (history: readonly Draw[], number: number) => ({
    appearances: history.filter(draw => [...draw.main, ...draw.supp].includes(number)).length,
    supps: history.filter(draw => draw.supp.includes(number)).length,
  });
  const numbers = selectedNumbers.map((number): TemperedSuppNumberEvidence => {
    const older = counts(recentContrastAvailable ? background : full, number), recent = counts(active, number);
    const base = (older.supps + TEMPERED_SUPP_POLICY.backgroundPriorAppearances * 0.25)
      / (older.appearances + TEMPERED_SUPP_POLICY.backgroundPriorAppearances);
    const updated = (recent.supps + TEMPERED_SUPP_POLICY.recentPriorAppearances * base)
      / (recent.appearances + TEMPERED_SUPP_POLICY.recentPriorAppearances);
    const recentLift = recentContrastAvailable
      ? Math.max(TEMPERED_SUPP_POLICY.minimumRecentLift, Math.min(TEMPERED_SUPP_POLICY.maximumRecentLift, updated / base)) : 1;
    return { number, backgroundAppearances: older.appearances, backgroundSupps: older.supps,
      recentAppearances: recent.appearances, recentSupps: recent.supps, backgroundRoleEstimate: base,
      recentEvidenceShare: recentContrastAvailable ? recent.appearances / (recent.appearances + TEMPERED_SUPP_POLICY.recentPriorAppearances) : 0,
      recentLift, temperedRoleSupport: base * recentLift };
  });
  const byNumber = new Map(numbers.map(row => [row.number, row]));
  const rows: TemperedSuppPairRow[] = rankSupplementaryPairs(selectedNumbers, full).map(evidence => {
    const a = byNumber.get(evidence.numbers[0])!, b = byNumber.get(evidence.numbers[1])!;
    const score = recentContrastAvailable
      ? (Math.log(a.temperedRoleSupport / 0.25) + Math.log(b.temperedRoleSupport / 0.25)) / 2
        + TEMPERED_SUPP_POLICY.pairWeight * evidence.pairSupport
      : evidence.score;
    return { pair: evidence.numbers, score, rank: 0, ties: 0, coDraws: evidence.pairExposure, exactSupps: evidence.pairSuppHits };
  });
  rows.sort((a, b) => b.score - a.score || b.exactSupps - a.exactSupps || a.pair[0] - b.pair[0] || a.pair[1] - b.pair[1]);
  for (let start = 0; start < rows.length;) {
    let end = start + 1;
    while (end < rows.length && rows[end].score === rows[start].score && rows[end].exactSupps === rows[start].exactSupps) end++;
    for (let index = start; index < end; index++) { rows[index].rank = start + 1; rows[index].ties = end - start; }
    start = end;
  }
  const hasRoleEvidence = selectedNumbers.some(number => full.some(draw => draw.supp.includes(number)));
  return { version: TEMPERED_SUPP_VERSION, pair: hasRoleEvidence ? rows[0].pair : null, rows, numbers,
    recentContrastAvailable, recentDraws: active.length, backgroundDraws: background.length,
    recentSuppObservations: numbers.reduce((sum, row) => sum + row.recentSupps, 0) };
}
