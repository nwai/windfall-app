import type { Draw } from "../types";
import { parseDrawDateToEpoch } from "./recentDraws";

export type DgaRowShadingMode = "wfmqyh" | "all-history" | "off";

const drawKey = (draw: Draw): string => `${parseDrawDateToEpoch(draw.date)}:${draw.main.slice().sort((a, b) => a - b).join(",")}|${draw.supp.slice().sort((a, b) => a - b).join(",")}`;

export function dgaActiveDrawIndices(history: readonly Draw[], activeHistory: readonly Draw[]): number[] {
  const active = new Set(activeHistory.filter(draw => !draw.isSimulated).map(drawKey));
  return history.flatMap((draw, index) => !draw.isSimulated && active.has(drawKey(draw)) ? [index] : []);
}

export function buildDgaRowFrequency(grid: readonly (readonly number[])[], historicalColumns: number, activeIndices: readonly number[]) {
  const count = Math.max(0, Math.floor(historicalColumns));
  const activeColumns = [...new Set(activeIndices.filter(index => Number.isInteger(index) && index >= 0 && index < count))].sort((a, b) => a - b);
  const activeSet = new Set(activeColumns);
  const allCounts = grid.map(row => row.slice(0, count).filter(cell => cell === 1 || cell === 2).length);
  const activeCounts = grid.map(row => activeColumns.filter(index => row[index] === 1 || row[index] === 2).length);
  const range = (counts: number[]): [number, number] => counts.length ? [Math.min(...counts), Math.max(...counts)] : [0, 0];
  return { activeColumns, activeSet, activeCounts, allCounts, activeRange: range(activeCounts), allRange: range(allCounts), historicalColumns: count };
}

export interface DgaFrequencyPreview {
  counts: number[];
  range: [number, number];
  selectedRows: number[];
}

export function buildDgaFrequencyPreview(recordedCounts: readonly number[], grid: readonly (readonly number[])[], historicalColumns: number): DgaFrequencyPreview {
  const selectedRows: number[] = [];
  const counts = recordedCounts.map((count, row) => {
    const next = historicalColumns > 0 ? grid[row]?.[historicalColumns] : 0;
    if (next !== 1 && next !== 2) return count;
    selectedRows.push(row);
    return count + 1;
  });
  return { counts, selectedRows, range: counts.length ? [Math.min(...counts), Math.max(...counts)] : [0, 0] };
}

export function dgaFrequencyColor(count: number, min: number, max: number): string {
  if (![count, min, max].every(Number.isFinite) || max <= min) return "#fff";
  const position = Math.min(1, Math.max(0, (count - min) / (max - min)));
  return `rgba(${Math.round(255 * position)},${Math.round(220 * (1 - position) + 50 * position)},${Math.round(255 * (1 - position))},0.20)`;
}

export function dgaRowFrequencyRank(counts: readonly number[], row: number): number | null {
  const value = counts[row];
  return Number.isFinite(value) ? 1 + counts.filter(count => count > value).length : null;
}
