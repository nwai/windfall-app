import type { CandidateSet, Draw } from "../types";
import { computeWeekdayWindfallPrizeDivision, splitWeekdayWindfallRow } from "./prizeDivisions";
import { maximalTerminalDigitRuns } from "./terminalDigitRuns";
import { terminalRepetitionShape } from "./terminalShapeQuotas";

export function candidateTerminalComposition(candidate: CandidateSet): {
  shape: string | null;
  runs: string[];
  assignedRun: string | null;
} {
  const numbers = [...candidate.main, ...candidate.supp];
  const shape = candidate.main.length === 6 && candidate.supp.length === 2
    ? terminalRepetitionShape(numbers)
    : null;
  if (!shape) return { shape: null, runs: [], assignedRun: null };
  const runs = maximalTerminalDigitRuns(numbers).map((run) => run.key);
  return {
    shape,
    runs,
    assignedRun: candidate.terminalRunQuota && runs.includes(candidate.terminalRunQuota)
      ? candidate.terminalRunQuota
      : null,
  };
}

export interface GeneratedCandidateViewRow<TCandidate = CandidateSet> {
  c: TCandidate;
  origIdx: number;
  matched?: boolean;
}

export interface HistoricalPrizeBacktestRow {
  draw: Draw;
  tally: Record<string, number>;
  total: number;
  bestDiv: string;
  qualifying: { idx: number; div: string }[];
}

export function selectRowsForCandidateExport<TCandidate>(
  rows: readonly GeneratedCandidateViewRow<TCandidate>[],
  filteringActive: boolean,
): GeneratedCandidateViewRow<TCandidate>[] {
  if (!filteringActive) return [...rows];
  return rows.filter((row) => row.matched === true);
}

const isValidLotteryNumber = (number: number): boolean => (
  Number.isInteger(number) && number >= 1 && number <= 45
);

export function formatCandidateRowsForPasteWeightedGenerator<TCandidate extends { main: readonly number[]; supp?: readonly number[] }>(
  rows: readonly GeneratedCandidateViewRow<TCandidate>[],
): string {
  return rows
    .map(({ c }) => [...c.main, ...(c.supp ?? [])]
      .filter(isValidLotteryNumber)
      .slice(0, 8)
      .join(","))
    .join("\n");
}

const dateRank = (date: string): number => {
  const parsed = Date.parse(date);
  return Number.isFinite(parsed) ? parsed : Number.NEGATIVE_INFINITY;
};

export function sortDrawsNewestFirst(history: readonly Draw[]): Draw[] {
  return history
    .map((draw, index) => ({ draw, index, rank: dateRank(draw.date) }))
    .sort((a, b) => b.rank - a.rank || b.index - a.index)
    .map(({ draw }) => draw);
}

export function buildHistoricalPrizeBacktest(input: {
  history: readonly Draw[] | undefined | null;
  manualSelection: readonly number[];
}): HistoricalPrizeBacktestRow[] {
  const { history, manualSelection } = input;
  if (!history?.length || manualSelection.length < 8) return [];

  // A standard entry is the first six numbers. The supplementary slots are recorded but not
  // played, so they take no part in the prize check.
  const { played: manualMain } = splitWeekdayWindfallRow(manualSelection);
  return sortDrawsNewestFirst(history).map((draw) => {
    const drawMainSet = new Set(draw.main);
    const drawSuppSet = new Set(draw.supp);
    const div = computeWeekdayWindfallPrizeDivision(manualMain, drawMainSet, drawSuppSet);
    if (div === "—") {
      return { draw, tally: {}, total: 0, bestDiv: "—", qualifying: [] };
    }
    return {
      draw,
      tally: { [div]: 1 },
      total: 1,
      bestDiv: div,
      qualifying: [{ idx: 0, div }],
    };
  });
}
