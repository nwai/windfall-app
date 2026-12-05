import type { Draw } from "../types";
import { preparePortfolioHistory, portfolioIsoDate } from "./evidencePortfolio";
import { deriveNextScheduledDrawDateAfterCutoff } from "./nextDrawEvidenceEnsemble";
import { countScheduledDrawsInMonth, parseDrawDateParts } from "./planningDrawContext";

export const BLANK_SPACE_VERSION = "DBSP-1";
// Every horizon is replayed on each run, so the list sets the analysis cost: seven horizons
// across the full real history is roughly 60ms in the worker. Values past 8 are offered for
// inspection rather than evidence; see the panel note on why a longer span is not a stronger
// test. 26 matches the deepest contour option.
export const BLANK_SPACE_HORIZONS = [1, 3, 5, 8, 13, 20, 26] as const;
export type BlankSpaceHorizon = typeof BLANK_SPACE_HORIZONS[number];
export type BlankSpaceDepth = 6 | 13 | 26;
interface Gap { low: number; high: number }
export interface BlankSpaceSlice extends Gap { index: number; date: string }
export interface BlankSpacePocket {
  id: string;
  cutoff: string;
  cutoffIndex: number;
  contour: BlankSpaceSlice[];
  width: number;
  area: number;
  depthLimited: boolean;
  drift: number;
}
export interface BlankSpaceProjection extends Gap {
  date: string;
  step: number;
  control: number[] | null;
}
export interface BlankSpaceHit { number: number; role: "main" | "supp" }
export interface BlankSpaceAudit {
  pocket: BlankSpacePocket;
  horizon: BlankSpaceHorizon;
  projection: BlankSpaceProjection[];
  available: number;
  complete: boolean;
  invalidProjection: boolean;
  hits: number;
  firstIntrusion: { date: string; step: number; numbers: BlankSpaceHit[] } | null;
  expectedHits: number;
  expectedEmpty: number;
  controlHits: number | null;
  targetOrdinal: number;
  monthLength: number;
}
export interface BlankSpaceSummary {
  checks: number;
  cutoffs: number;
  empty: number;
  expectedEmpty: number | null;
  hitsPerCheck: number | null;
  expectedHitsPerCheck: number | null;
  matchedChecks: number;
  matchedPocketEmpty: number;
  matchedControlEmpty: number;
}
export interface BlankSpaceAnalysis {
  version: typeof BLANK_SPACE_VERSION;
  depth: BlankSpaceDepth;
  draws: Draw[];
  warnings: string[];
  audits: BlankSpaceAudit[];
  latest: BlankSpacePocket[];
  summary: { horizon: BlankSpaceHorizon; result: BlankSpaceSummary }[];
  gapResets: number;
}

const numbers = (draw: Draw) => [...draw.main, ...draw.supp].sort((a, b) => a - b);
const width = (gap: Gap) => gap.high - gap.low + 1;
const middle = (gap: Gap) => (gap.low + gap.high) / 2;
const contained = (number: number, gap: Gap) => number >= gap.low && number <= gap.high;
const range = (gap: Gap) => Array.from({ length: width(gap) }, (_, i) => gap.low + i);

function boundedGaps(draw: Draw): Gap[] {
  const hits = numbers(draw);
  return hits.slice(1).flatMap((hit, i) => hit - hits[i] > 1 ? [{ low: hits[i] + 1, high: hit - 1 }] : []);
}

function overlap(a: Gap, b: Gap) {
  return Math.max(0, Math.min(a.high, b.high) - Math.max(a.low, b.low) + 1);
}

function pocketsAt(draws: Draw[], gaps: Gap[][], index: number, segmentStart: number, depth: BlankSpaceDepth): BlankSpacePocket[] {
  return gaps[index].filter(gap => width(gap) >= 2).flatMap(seed => {
    const contour: BlankSpaceSlice[] = [{ ...seed, date: draws[index].date, index }];
    const start = Math.max(segmentStart, index - depth + 1);
    for (let j = index - 1; j >= start; j--) {
      const next = contour[0];
      // This fixed, local rule cannot route around an intrusion using future cells.
      const candidates = gaps[j].filter(gap => overlap(gap, next) > 0
        && Math.abs(gap.low - next.low) <= 2 && Math.abs(gap.high - next.high) <= 2);
      const similarity = (gap: Gap) => overlap(gap, next) / (width(gap) + width(next) - overlap(gap, next));
      candidates.sort((a, b) => similarity(b) - similarity(a) || Math.abs(middle(a) - middle(next)) - Math.abs(middle(b) - middle(next)) || a.low - b.low);
      if (!candidates[0]) break;
      contour.unshift({ ...candidates[0], date: draws[j].date, index: j });
    }
    if (contour.length < 3) return [];
    const previous = contour[contour.length - 2];
    const movement = middle(seed) - middle(previous);
    const drift = Math.sign(movement) * Math.min(1, Math.floor(Math.abs(movement) + 0.5));
    return [{ id: `${draws[index].date}:${seed.low}-${seed.high}`, cutoff: draws[index].date,
      cutoffIndex: index, contour, width: width(seed), area: contour.reduce((total, gap) => total + width(gap), 0),
      depthLimited: contour[0].index === start, drift }];
  });
}

export function blankSpaceFairEmpty(width: number): number {
  if (!Number.isInteger(width) || width < 0 || width > 45) throw new RangeError("Blank-space width must be between 0 and 45.");
  if (45 - width < 8) return 0;
  let chance = 1;
  for (let i = 0; i < 8; i++) chance *= (45 - width - i) / (45 - i);
  return chance;
}

function matchedControl(gap: Gap, droughts: (number | null)[]): number[] | null {
  const selected: number[] = [];
  for (const number of range(gap)) {
    const drought = droughts[number];
    if (drought === null) return null;
    const match = droughts.findIndex((value, candidate) => candidate >= 1 && value === drought && !contained(candidate, gap) && !selected.includes(candidate));
    if (match < 0) return null;
    selected.push(match);
  }
  return selected;
}

function auditPocket(pocket: BlankSpacePocket, draws: Draw[], droughts: (number | null)[], horizon: BlankSpaceHorizon): BlankSpaceAudit {
  const edge = pocket.contour[pocket.contour.length - 1];
  const projection: BlankSpaceProjection[] = [];
  let date = pocket.cutoff;
  let invalidProjection = false;
  for (let step = 1; step <= horizon; step++) {
    date = deriveNextScheduledDrawDateAfterCutoff(date)!;
    const low = Math.max(1, edge.low + pocket.drift * step), high = Math.min(45, edge.high + pocket.drift * step);
    if (high < low) { invalidProjection = true; break; }
    const gap = { low, high };
    projection.push({ ...gap, date, step, control: matchedControl(gap, droughts) });
  }
  let hits = 0, available = 0, controlHits: number | null = projection.every(row => row.control !== null) ? 0 : null;
  let firstIntrusion: BlankSpaceAudit["firstIntrusion"] = null;
  for (const projected of projection) {
    const actual = draws[pocket.cutoffIndex + projected.step];
    if (!actual || actual.date !== projected.date) break;
    const hitNumbers: BlankSpaceHit[] = [
      ...actual.main.filter(n => contained(n, projected)).map(number => ({ number, role: "main" as const })),
      ...actual.supp.filter(n => contained(n, projected)).map(number => ({ number, role: "supp" as const })),
    ];
    available++;
    hits += hitNumbers.length;
    if (controlHits !== null) controlHits += numbers(actual).filter(n => projected.control!.includes(n)).length;
    if (!firstIntrusion && hitNumbers.length) firstIntrusion = { date: projected.date, step: projected.step, numbers: hitNumbers };
  }
  const parts = parseDrawDateParts(projection[0].date)!;
  return { pocket, horizon, projection, invalidProjection, available, complete: !invalidProjection && available === horizon, hits, firstIntrusion,
    expectedHits: projection.reduce((total, row) => total + 8 * width(row) / 45, 0),
    expectedEmpty: projection.reduce((chance, row) => chance * blankSpaceFairEmpty(width(row)), 1), controlHits,
    targetOrdinal: countScheduledDrawsInMonth(projection[0].date.slice(0, 7), parts.day),
    monthLength: countScheduledDrawsInMonth(projection[0].date.slice(0, 7)) };
}

export function summarizeBlankSpaceAudits(audits: readonly BlankSpaceAudit[]): BlankSpaceSummary {
  const complete = audits.filter(row => row.complete);
  const matched = complete.filter(row => row.controlHits !== null);
  const mean = (values: number[]) => values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
  return { checks: complete.length, cutoffs: new Set(complete.map(row => row.pocket.cutoff)).size,
    empty: complete.filter(row => row.hits === 0).length, expectedEmpty: mean(complete.map(row => row.expectedEmpty)),
    hitsPerCheck: mean(complete.map(row => row.hits)), expectedHitsPerCheck: mean(complete.map(row => row.expectedHits)),
    matchedChecks: matched.length, matchedPocketEmpty: matched.filter(row => row.hits === 0).length,
    matchedControlEmpty: matched.filter(row => row.controlHits === 0).length };
}

export function analyzeDgaBlankSpace(history: readonly Draw[], options: { depth?: BlankSpaceDepth; asOfDate: string }): BlankSpaceAnalysis {
  const depth = options.depth ?? 13;
  if (![6, 13, 26].includes(depth) || !parseDrawDateParts(options.asOfDate)) throw new Error("Use a valid as-of date and a contour depth of 6, 13 or 26.");
  const prepared = preparePortfolioHistory(history);
  const cutoff = portfolioIsoDate(options.asOfDate);
  const draws = prepared.draws.map(draw => ({ ...draw, date: portfolioIsoDate(draw.date) })).filter(draw => draw.date <= cutoff);
  const warnings = [...prepared.warnings];
  const future = prepared.draws.length - draws.length;
  if (future) warnings.push(`${future} future-dated result rows omitted.`);
  const gaps = draws.map(boundedGaps);
  const audits: BlankSpaceAudit[] = [];
  let segmentStart = 0, gapResets = 0, latest: BlankSpacePocket[] = [];
  const droughts: (number | null)[] = Array(46).fill(null);
  for (let i = 0; i < draws.length; i++) {
    if (i > 0 && deriveNextScheduledDrawDateAfterCutoff(draws[i - 1].date) !== draws[i].date) {
      segmentStart = i; gapResets++; droughts.fill(null);
    }
    const hits = new Set(numbers(draws[i]));
    for (let n = 1; n <= 45; n++) droughts[n] = hits.has(n) ? 0 : droughts[n] === null ? null : droughts[n]! + 1;
    latest = pocketsAt(draws, gaps, i, segmentStart, depth);
    for (const pocket of latest) for (const horizon of BLANK_SPACE_HORIZONS) audits.push(auditPocket(pocket, draws, droughts, horizon));
  }
  if (gapResets) warnings.push(`${gapResets} schedule gaps reset contour and drought context; missing results are not empty cells.`);
  return { version: BLANK_SPACE_VERSION, depth, draws, warnings, audits, latest,
    summary: BLANK_SPACE_HORIZONS.map(horizon => ({ horizon, result: summarizeBlankSpaceAudits(audits.filter(row => row.horizon === horizon)) })), gapResets };
}
