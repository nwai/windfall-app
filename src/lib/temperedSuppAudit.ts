import type { Draw } from "../types";
import type { DgaAutoSuppLearningAuditResult, DgaAutoSuppAuditRecord, DgaAutoSuppModelOutcome } from "./dgaAutoSuppLearningAudit";
import { portfolioHistoryFingerprint, portfolioIsoDate, preparePortfolioHistory } from "./evidencePortfolio";
import { rankTemperedSuppPairs, TEMPERED_SUPP_VERSION } from "./temperedSuppPairs";

export const TEMPERED_SUPP_SCREEN = { alpha: 0.05, comparisons: 2, minimumTargets: 60, minimumMonths: 6 } as const;
export type TemperedSuppAuditRecord = DgaAutoSuppAuditRecord & { tempered: DgaAutoSuppModelOutcome; recentSuppObservations: number; cutoffDate: string };
type ReviewMethod = "champion" | "roleRate" | "pairBlend" | "tempered";
const METHODS: ReviewMethod[] = ["champion", "roleRate", "pairBlend", "tempered"];
export const TEMPERED_REVIEW_LABELS: Record<ReviewMethod, string> = {
  champion: "Current Auto supps", roleRate: "Shrunk role-rate", pairBlend: "Shrunk pair blend", tempered: "Tempered recency · TSR-1",
};
const mean = (values: number[]) => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
const bounds = (values: number[], lower: number, upper: number): [number, number] | null => {
  if (values.length < 2) return null;
  const alpha = TEMPERED_SUPP_SCREEN.alpha / (TEMPERED_SUPP_SCREEN.comparisons * values.length * (values.length + 1));
  const margin = (upper - lower) * Math.sqrt(Math.log(2 / alpha) / (2 * values.length));
  const average = mean(values)!;
  return [Math.max(lower, average - margin), Math.min(upper, average + margin)];
};
const summaries = (records: TemperedSuppAuditRecord[]) => METHODS.map(method => ({
  method, label: TEMPERED_REVIEW_LABELS[method], trials: records.length,
  meanHits: mean(records.map(record => record[method].hits)),
  zeroHits: records.filter(record => record[method].hits === 0).length,
  oneHit: records.filter(record => record[method].hits === 1).length,
  twoHits: records.filter(record => record[method].hits === 2).length,
  exactRate: mean(records.map(record => Number(record[method].exact))),
}));

export function analyzeTemperedSuppReview(history: readonly Draw[], legacy: DgaAutoSuppLearningAuditResult) {
  const draws = preparePortfolioHistory(history).draws;
  if (portfolioHistoryFingerprint(draws) !== legacy.sourceFingerprint) throw new Error("The review source does not match the existing replay. No replacement targets were used.");
  const records: TemperedSuppAuditRecord[] = [];
  let skipped = 0;
  for (const record of legacy.records) {
    const index = record.trainingDraws, target = draws[index];
    if (!target || portfolioIsoDate(target.date) !== portfolioIsoDate(record.targetDate)
      || target.supp.slice().sort((a, b) => a - b).join(",") !== record.actualSupp.join(",")) throw new Error("The review source does not match the existing replay. No replacement targets were used.");
    const prior = draws.slice(0, index), active = record.activeWindowDraws ? prior.slice(-record.activeWindowDraws) : [];
    const ranked = rankTemperedSuppPairs([...target.main, ...target.supp], active, prior);
    if (!ranked?.pair) { skipped++; continue; }
    const hits = ranked.pair.filter(number => target.supp.includes(number)).length;
    const actual = ranked.rows.find(row => target.supp.every(number => row.pair.includes(number)))!;
    records.push({ ...record, cutoffDate: portfolioIsoDate(prior[prior.length - 1].date), recentSuppObservations: ranked.recentSuppObservations,
      tempered: { pair: ranked.pair, hits, exact: hits === 2, actualPairRank: actual.rank } });
  }
  const differences = records.map(record => record.tempered.hits - record.champion.hits);
  const randomDifferences = records.map(record => record.tempered.hits - 0.5);
  const versusCurrent = bounds(differences, -2, 2), versusNeutral = bounds(randomDifferences, -0.5, 1.5);
  const rows = summaries(records), current = rows[0], tempered = rows[3];
  const months = new Set(records.map(record => portfolioIsoDate(record.targetDate).slice(0, 7))).size;
  const sufficient = records.length >= TEMPERED_SUPP_SCREEN.minimumTargets && months >= TEMPERED_SUPP_SCREEN.minimumMonths;
  const exactPreserved = records.length > 0 && tempered.exactRate! >= current.exactRate! && tempered.exactRate! >= 1 / 28;
  const clears = sufficient && versusCurrent !== null && versusCurrent[0] > 0 && versusNeutral !== null && versusNeutral[0] > 0 && exactPreserved;
  const status = !sufficient ? "Insufficient evidence" : clears ? "Exploratory screen cleared only"
    : (mean(differences) ?? 0) > 0 ? "Watch only; no demonstrated advantage" : "No demonstrated improvement";
  return { version: TEMPERED_SUPP_VERSION, records, summaries: rows, skipped, months,
    versusCurrent, versusNeutral, meanDifference: mean(differences), meanDifferenceFromNeutral: mean(randomDifferences), exactPreserved, status,
    strata: [0, 1, 2].map(group => {
      const subset = records.filter(record => group === 2 ? record.recentSuppObservations >= 2 : record.recentSuppObservations === group);
      return { label: group === 2 ? "2+ recent supp observations" : `${group} recent supp observation${group === 1 ? "" : "s"}`,
        trials: subset.length, currentMean: mean(subset.map(record => record.champion.hits)), temperedMean: mean(subset.map(record => record.tempered.hits)) };
    }) };
}
