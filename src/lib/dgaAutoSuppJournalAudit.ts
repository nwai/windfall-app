import type { Draw } from "../types";
import {
  buildPredictionJournalProvenance,
  computePredictionJournalStatus,
  type PredictionJournalEntry,
} from "./predictionJournal";
import { portfolioIsoDate, preparePortfolioHistory } from "./evidencePortfolio";
import { assessPredictorTiming } from "./predictorAuditTiming";

export interface DgaAutoSuppJournalAuditRow {
  entryId: string;
  targetDate: string;
  predictedSupp: number[];
  actualSupp: number[];
  hits: number;
  archived: boolean;
  selectedNumbers: number[];
  availableSupps: number;
  expectedRandomHits: number;
  timingEligible: boolean;
  timingReason: string;
}

export interface DgaAutoSuppJournalAudit {
  capturedEntries: number;
  scoredEntries: number;
  pendingEntries: number;
  zeroHits: number;
  oneHit: number;
  twoHits: number;
  meanHits: number | null;
  noOpportunityEntries: number;
  oneAvailableEntries: number;
  bothAvailableEntries: number;
  reviewedPreCloseEntries: number;
  invalidEntries: number;
  expectedRandomHits: number | null;
  rows: DgaAutoSuppJournalAuditRow[];
}

export const analyzeDgaAutoSuppJournal = (
  entries: readonly PredictionJournalEntry[],
  history: Draw[],
): DgaAutoSuppJournalAudit => {
  const rows: DgaAutoSuppJournalAuditRow[] = [];
  let capturedEntries = 0;
  let pendingEntries = 0, invalidEntries = 0;
  const validHistory = preparePortfolioHistory(history).draws;

  for (const entry of entries) {
    const provenance = entry.provenance?.dgaAutoSupps
      ?? buildPredictionJournalProvenance(entry.inputs, entry.setupSnapshot).dgaAutoSupps;
    if (!provenance) continue;
    capturedEntries += 1;

    if (!Array.isArray(provenance.mainNumbers) || !Array.isArray(provenance.suppNumbers)) { invalidEntries++; continue; }
    const selectedNumbers = [...new Set([...provenance.mainNumbers, ...provenance.suppNumbers])];
    if (provenance.mainNumbers.length !== 6 || new Set(provenance.mainNumbers).size !== 6
      || selectedNumbers.length !== 8 || provenance.suppNumbers.length !== 2 || new Set(provenance.suppNumbers).size !== 2
      || selectedNumbers.some(n => !Number.isInteger(n) || n < 1 || n > 45)) { invalidEntries++; continue; }
    const status = computePredictionJournalStatus(entry, validHistory);
    if (status.status === "void") { invalidEntries++; continue; }
    const target = status.targetDraws[0];
    if (!target) { pendingEntries++; continue; }
    if (!Array.isArray(target.supp) || target.supp.length !== 2) { invalidEntries++; continue; }
    const availableSupps = target.supp.filter(n => selectedNumbers.includes(n)).length;
    const timing = assessPredictorTiming(portfolioIsoDate(target.date), entry.createdAt, entry);

    rows.push({
      entryId: entry.id,
      targetDate: target.date,
      predictedSupp: [...provenance.suppNumbers].sort((left, right) => left - right),
      actualSupp: [...target.supp].sort((left, right) => left - right),
      hits: provenance.suppNumbers.filter(n => target.supp.includes(n)).length,
      archived: Boolean(entry.archivedAt),
      selectedNumbers, availableSupps, expectedRandomHits: availableSupps / 4,
      timingEligible: timing.eligible, timingReason: timing.reason,
    });
  }

  rows.sort((left, right) => portfolioIsoDate(right.targetDate).localeCompare(portfolioIsoDate(left.targetDate)) || left.entryId.localeCompare(right.entryId));
  const hitTotal = rows.reduce((sum, row) => sum + row.hits, 0);

  return {
    capturedEntries,
    scoredEntries: rows.length,
    pendingEntries,
    zeroHits: rows.filter((row) => row.hits === 0).length,
    oneHit: rows.filter((row) => row.hits === 1).length,
    twoHits: rows.filter((row) => row.hits === 2).length,
    meanHits: rows.length ? hitTotal / rows.length : null,
    noOpportunityEntries: rows.filter(row => row.availableSupps === 0).length,
    oneAvailableEntries: rows.filter(row => row.availableSupps === 1).length,
    bothAvailableEntries: rows.filter(row => row.availableSupps === 2).length,
    reviewedPreCloseEntries: rows.filter(row => row.timingEligible).length,
    invalidEntries,
    expectedRandomHits: rows.length ? rows.reduce((sum, row) => sum + row.expectedRandomHits, 0) / rows.length : null,
    rows,
  };
};
