export interface PredictionNumberSourceInput {
  label: string;
  numbers: readonly number[];
}

export interface PredictionNumberAttribution {
  number: number;
  /** Sources that held this number when the line was saved; empty when none did. */
  labels: string[];
}

export interface PredictionNumberSourceRecord {
  version: 1;
  /** Every number in the line, ascending, with the sources that held it. */
  numbers: PredictionNumberAttribution[];
  /** Numbers no listed source held. */
  unattributedNumbers: number[];
  /** Each source present on this line, with how many of the line's numbers it held. */
  labelCounts: Record<string, number>;
}

const FIELD_MIN = 1;
const FIELD_MAX = 45;

const onField = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= FIELD_MIN && value <= FIELD_MAX;

const ascending = (values: readonly unknown[]): number[] =>
  [...new Set(values.filter(onField))].sort((left, right) => left - right);

/**
 * Which panel held each number of a line at the moment the line was saved.
 *
 * What this is: a record of where the numbers sat. What it is not: a record of why they were
 * picked, and not evidence that a source is worth anything. Three limits are worth knowing when
 * reading one back:
 *
 * - A source cleared before the line was saved leaves its numbers unattributed, because the
 *   record is taken at save time and nothing earlier is kept.
 * - A number held by two panels lists both. There is no way to tell which one prompted the pick,
 *   so neither is favoured and the number counts once under each.
 * - A line is the six played numbers, so two of a hand-picked eight do not appear here at all.
 *
 * Nothing in this module ranks a source or compares one with another.
 */
export function attributePredictionNumbers(
  numbers: readonly unknown[],
  sources: readonly PredictionNumberSourceInput[] = [],
): PredictionNumberSourceRecord {
  const line = ascending(numbers);
  const held = sources
    .filter((source) => typeof source?.label === "string" && source.label.length > 0)
    .map((source) => ({ label: source.label, numbers: new Set(ascending(source.numbers ?? [])) }));

  const attributions = line.map((number) => ({
    number,
    labels: held.filter((source) => source.numbers.has(number)).map((source) => source.label),
  }));
  const labelCounts: Record<string, number> = {};
  for (const attribution of attributions) {
    for (const label of attribution.labels) labelCounts[label] = (labelCounts[label] ?? 0) + 1;
  }

  return {
    version: 1,
    numbers: attributions,
    unattributedNumbers: attributions.filter((entry) => !entry.labels.length).map((entry) => entry.number),
    labelCounts,
  };
}

/** One line for the journal and the trace. States what the record does not know. */
export function describePredictionNumberSources(record: PredictionNumberSourceRecord): string {
  const counts = Object.entries(record.labelCounts).sort((left, right) =>
    right[1] - left[1] || left[0].localeCompare(right[0]));
  if (!counts.length) {
    return `No panel held any of these ${record.numbers.length} numbers when the line was saved.`;
  }
  const parts = counts.map(([label, count]) => `${label} ${count}`);
  const unattributed = record.unattributedNumbers.length
    ? ` · ${record.unattributedNumbers.join(", ")} held by no panel`
    : "";
  return `Held at save time by ${parts.join(", ")}${unattributed}. Where a number was picked, not why.`;
}

/** Reads a stored record back, dropping anything that is not a number on the field. */
export function normalizePredictionNumberSourceRecord(input: unknown): PredictionNumberSourceRecord | undefined {
  if (!input || typeof input !== "object") return undefined;
  const value = input as Partial<PredictionNumberSourceRecord>;
  if (!Array.isArray(value.numbers)) return undefined;
  const sources = new Map<string, number[]>();
  const numbers: PredictionNumberAttribution[] = [];
  for (const entry of value.numbers) {
    if (!entry || typeof entry !== "object" || !onField((entry as PredictionNumberAttribution).number)) continue;
    const labels = Array.isArray((entry as PredictionNumberAttribution).labels)
      ? [...new Set((entry as PredictionNumberAttribution).labels.filter((label): label is string =>
        typeof label === "string" && label.length > 0))]
      : [];
    numbers.push({ number: (entry as PredictionNumberAttribution).number, labels });
    for (const label of labels) sources.set(label, [...(sources.get(label) ?? []), (entry as PredictionNumberAttribution).number]);
  }
  if (!numbers.length) return undefined;
  numbers.sort((left, right) => left.number - right.number);
  return {
    version: 1,
    numbers,
    unattributedNumbers: numbers.filter((entry) => !entry.labels.length).map((entry) => entry.number),
    labelCounts: Object.fromEntries([...sources.entries()].map(([label, held]) => [label, held.length])),
  };
}
