import { datePartsToIso, monthLabelFromDateParts, parseDrawDateParts } from "./planningDrawContext";

export interface DgaDrawAxisColumn {
  drawLabel: string;
  dateLabel: string;
  monthKey: string | null;
  position: number | null;
  description: string;
}

export function buildDgaDrawAxis(drawLabels: readonly string[], drawDates: readonly string[] = []): DgaDrawAxisColumn[] {
  const entries = drawLabels.map((drawLabel, index) => {
    const parts = parseDrawDateParts(drawDates[index]);
    return { drawLabel, index, parts, iso: parts ? datePartsToIso(parts) : null, monthKey: parts ? monthLabelFromDateParts(parts) : null };
  });
  const positions = new Map<number, number>(), monthCounts = new Map<string, number>();
  // Derive positions from the complete dated history without reordering grid columns.
  for (const entry of entries.filter(entry => entry.iso !== null).sort((left, right) => left.iso!.localeCompare(right.iso!) || left.index - right.index)) {
    const position = (monthCounts.get(entry.monthKey!) ?? 0) + 1;
    monthCounts.set(entry.monthKey!, position); positions.set(entry.index, position);
  }
  const formatDate = new Intl.DateTimeFormat("en-AU", { day: "numeric", month: "short", year: "numeric" });
  return entries.map(entry => {
    const position = positions.get(entry.index) ?? null;
    const dateLabel = entry.parts ? formatDate.format(new Date(entry.parts.year, entry.parts.month - 1, entry.parts.day)) : "Date unavailable";
    return { drawLabel: entry.drawLabel, dateLabel, monthKey: entry.monthKey, position,
      description: `Draw D${entry.drawLabel} · ${dateLabel} · ${entry.monthKey ? `${entry.monthKey}, recorded monthly position ${position}` : "Monthly position unavailable"}` };
  });
}

export function groupDgaMonthHeaders(columns: readonly DgaDrawAxisColumn[], stickyColumns: ReadonlySet<number>) {
  const groups: { start: number; count: number; monthKey: string | null; sticky: boolean }[] = [];
  columns.forEach((column, index) => {
    const sticky = stickyColumns.has(index), previous = groups[groups.length - 1];
    if (previous && previous.monthKey === column.monthKey && previous.sticky === sticky) previous.count++;
    else groups.push({ start: index, count: 1, monthKey: column.monthKey, sticky });
  });
  return groups;
}
