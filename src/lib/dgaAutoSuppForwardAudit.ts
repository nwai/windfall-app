import type { Draw } from "../types";
import { buildPlanningDrawContext } from "./planningDrawContext";
import { portfolioHistoryFingerprint, portfolioIsoDate, preparePortfolioHistory } from "./evidencePortfolio";
import { assessPredictorTiming, predictorEntryClose, predictorTimestamp } from "./predictorAuditTiming";
import { buildDgaAutoSuppCurrentComparison, DGA_AUTO_SUPP_AUDIT_VERSION, DGA_AUTO_SUPP_MIN_HISTORY, type DgaAutoSuppAuditModel } from "./dgaAutoSuppLearningAudit";
import { rankTemperedSuppPairs, TEMPERED_SUPP_VERSION } from "./temperedSuppPairs";

export const AUTO_SUPP_FORWARD_STORAGE_KEY = "windfall.auto-supp-forward.v2";
export const AUTO_SUPP_FORWARD_UPDATED = "windfall:auto-supp-forward-updated";
export const AUTO_SUPP_FORWARD_LIMIT = 500;
const MODELS: DgaAutoSuppAuditModel[] = ["champion", "role-rate", "pair-blend"];
export interface AutoSuppForwardSnapshot {
  format: "windfall-auto-supp-forward";
  version: typeof DGA_AUTO_SUPP_AUDIT_VERSION;
  id: string; frozenAt: string; reviewedAt: string;
  targetDate: string; cutoffDate: string; entryCloseAt: string;
  sourceDrawCount: number; sourceFingerprint: string;
  activeDates: string[]; activeFingerprint: string; scopeRule: string;
  selectedNumbers: number[];
  pairs: Record<DgaAutoSuppAuditModel, number[]>;
  tempered?: { version: typeof TEMPERED_SUPP_VERSION; pair: number[] };
}

function scopeRule(fullDates: string[], activeDates: string[]): string {
  if (JSON.stringify(fullDates) === JSON.stringify(activeDates)) return "expanding-all-real";
  if (activeDates.length && JSON.stringify(fullDates.slice(-activeDates.length)) === JSON.stringify(activeDates)) return `latest-${activeDates.length}`;
  return `fixed:${activeDates.join(",") || "none"}`;
}

export function buildAutoSuppForwardSnapshot(history: readonly Draw[], activeHistory: readonly Draw[], selectedNumbers: readonly number[], now: string, reviewed: boolean): AutoSuppForwardSnapshot {
  if (!reviewed) throw new Error("Review all four proposed pairs before freezing this unplayed audit snapshot.");
  const comparison = buildDgaAutoSuppCurrentComparison(history, activeHistory, selectedNumbers);
  const full = comparison.fullHistory, latest = full[full.length - 1];
  if (!comparison.scopeValid || !latest || full.length < DGA_AUTO_SUPP_MIN_HISTORY) throw new Error("Load at least 24 valid, non-conflicting scheduled real draws and a matching WFMQYH source first.");
  if (comparison.selectedNumbers.length !== 8 || comparison.pairs.length !== 3) throw new Error("Select exactly eight eligible numbers with available role evidence before freezing.");
  const tempered = rankTemperedSuppPairs(comparison.selectedNumbers, comparison.activeHistory, full);
  if (!tempered?.pair) throw new Error("Tempered role evidence is unavailable; no replacement pair was frozen.");
  const targetDate = buildPlanningDrawContext(full, {now:latest.date}).targetDrawDate;
  const cutoffDate = portfolioIsoDate(latest.date);
  if (predictorTimestamp(now) !== null && Date.parse(now) < Date.parse(predictorEntryClose(cutoffDate)!)) throw new Error("Loaded source results postdate the freeze clock. Correct the device time or source before recording; future evidence is not accepted.");
  if (!assessPredictorTiming(targetDate, now).freezeEligible) throw new Error("Entry close has passed or the device timestamp is invalid. Load missing results before freezing a future target; no late prediction is relabelled as pre-draw.");
  return { format:"windfall-auto-supp-forward", version:DGA_AUTO_SUPP_AUDIT_VERSION,
    id:`asla2-${now.replace(/\D/g, "")}-${comparison.fullFingerprint}-${comparison.selectedNumbers.join(".")}`,
    frozenAt:now,reviewedAt:now,targetDate,cutoffDate,entryCloseAt:predictorEntryClose(targetDate)!,
    sourceDrawCount:full.length,sourceFingerprint:comparison.fullFingerprint,
    activeDates:comparison.activeDates,activeFingerprint:comparison.activeFingerprint,
    scopeRule:scopeRule(full.map(draw=>portfolioIsoDate(draw.date)),comparison.activeDates),
    selectedNumbers:comparison.selectedNumbers,
    pairs:Object.fromEntries(comparison.pairs.map(row=>[row.model,row.pair.slice()])) as AutoSuppForwardSnapshot["pairs"],
    tempered:{version:TEMPERED_SUPP_VERSION,pair:tempered.pair.slice()} };
}

export function isAutoSuppForwardSnapshot(value: unknown): value is AutoSuppForwardSnapshot {
  try {
    const item = value as AutoSuppForwardSnapshot;
    const validNumbers = (numbers: unknown, count: number): numbers is number[] => Array.isArray(numbers) && numbers.length === count && new Set(numbers).size === count
      && numbers.every(n=>Number.isInteger(n) && n>=1 && n<=45);
    const iso = (date: unknown): date is string => typeof date === "string" && portfolioIsoDate(date) === date && predictorEntryClose(date) !== null;
    return !!item && item.format === "windfall-auto-supp-forward" && item.version === DGA_AUTO_SUPP_AUDIT_VERSION
      && typeof item.id === "string" && item.id.startsWith("asla2-") && predictorTimestamp(item.frozenAt) !== null
      && item.reviewedAt === item.frozenAt && iso(item.targetDate) && iso(item.cutoffDate) && item.cutoffDate < item.targetDate
      && Date.parse(item.frozenAt) >= Date.parse(predictorEntryClose(item.cutoffDate)!)
      && item.entryCloseAt === predictorEntryClose(item.targetDate) && assessPredictorTiming(item.targetDate,item.frozenAt).freezeEligible
      && Number.isInteger(item.sourceDrawCount) && item.sourceDrawCount >= 24 && /^[a-f0-9]{8}$/.test(item.sourceFingerprint)
      && /^[a-f0-9]{8}$/.test(item.activeFingerprint) && Array.isArray(item.activeDates)
      && item.activeDates.length <= item.sourceDrawCount && new Set(item.activeDates).size === item.activeDates.length
      && item.activeDates.every(date=>iso(date) && date<=item.cutoffDate)
      && item.activeDates.every((date,index)=>index===0 || date>item.activeDates[index-1])
      && typeof item.scopeRule === "string" && (item.scopeRule === "expanding-all-real" || item.scopeRule === `latest-${item.activeDates.length}` || item.scopeRule === `fixed:${item.activeDates.join(",") || "none"}`)
      && validNumbers(item.selectedNumbers,8) && !!item.pairs && Object.keys(item.pairs).length === 3
      && MODELS.every(model=>validNumbers(item.pairs[model],2) && item.pairs[model].every(n=>item.selectedNumbers.includes(n)))
      && (item.tempered === undefined || item.tempered !== null && item.tempered.version === TEMPERED_SUPP_VERSION
        && validNumbers(item.tempered.pair,2) && item.tempered.pair.every(n=>item.selectedNumbers.includes(n)));
  } catch { return false; }
}

export function scoreAutoSuppForwardSnapshot(snapshot: AutoSuppForwardSnapshot, history: readonly Draw[]) {
  const full = preparePortfolioHistory(history).draws;
  const prior = full.filter(draw=>portfolioIsoDate(draw.date)<=snapshot.cutoffDate);
  const activeDates = new Set(snapshot.activeDates), active = prior.filter(draw=>activeDates.has(portfolioIsoDate(draw.date)));
  const comparison = buildDgaAutoSuppCurrentComparison(prior,active,snapshot.selectedNumbers);
  const tempered = snapshot.tempered && comparison.scopeValid ? rankTemperedSuppPairs(snapshot.selectedNumbers,active,prior) : null;
  const actual = full.find(draw=>portfolioIsoDate(draw.date)===snapshot.targetDate);
  const sourceMatches = isAutoSuppForwardSnapshot(snapshot) && prior.length === snapshot.sourceDrawCount
    && comparison.fullFingerprint === snapshot.sourceFingerprint && comparison.activeFingerprint === snapshot.activeFingerprint
    && snapshot.scopeRule === scopeRule(prior.map(draw=>portfolioIsoDate(draw.date)),comparison.activeDates)
    && buildPlanningDrawContext(prior,{now:prior[prior.length-1]?.date}).targetDrawDate === snapshot.targetDate
    && MODELS.every(model=>JSON.stringify(comparison.pairs.find(row=>row.model===model)?.pair) === JSON.stringify(snapshot.pairs[model]))
    && (!snapshot.tempered || JSON.stringify(tempered?.pair) === JSON.stringify(snapshot.tempered.pair));
  const availableSupps = actual ? actual.supp.filter(n=>snapshot.selectedNumbers.includes(n)).length : null;
  const hits = Object.fromEntries(MODELS.map(model=>[model,actual ? snapshot.pairs[model].filter(n=>actual.supp.includes(n)).length : null])) as Record<DgaAutoSuppAuditModel,number|null>;
  const temperedHits = snapshot.tempered && actual ? snapshot.tempered.pair.filter(number=>actual.supp.includes(number)).length : null;
  return {snapshot,actualSupp:actual?.supp ?? [],availableSupps,expectedRandomHits:availableSupps === null ? null : availableSupps/4,temperedHits,
    hits,sourceMatches,status:!sourceMatches ? "Source changed / receipt unverified" : actual ? availableSupps === 0 ? "No role opportunity" : "Scored" : "Pending real target"};
}

export function auditAutoSuppForwardSnapshots(snapshots: readonly AutoSuppForwardSnapshot[], history: readonly Draw[]) {
  const counted = new Set<string>();
  const rows = snapshots.slice().sort((a,b)=>Date.parse(a.frozenAt)-Date.parse(b.frozenAt) || a.id.localeCompare(b.id)).map(snapshot=> {
    const scored = scoreAutoSuppForwardSnapshot(snapshot,history);
    const countsInAudit = scored.sourceMatches && scored.availableSupps !== null && !counted.has(snapshot.targetDate);
    if (countsInAudit) counted.add(snapshot.targetDate);
    return {...scored,countsInAudit};
  });
  const keys = [...new Set(rows.filter(row=>row.countsInAudit).map(row=>row.snapshot.scopeRule))];
  const groups = keys.map(key=> {
    const countedRows = rows.filter(row=>row.countsInAudit && row.snapshot.scopeRule===key), opportunities = countedRows.filter(row=>row.availableSupps!>0);
    const temperedRows = countedRows.filter(row=>row.snapshot.tempered?.version===TEMPERED_SUPP_VERSION);
    const temperedOpportunities = temperedRows.filter(row=>row.availableSupps!>0);
    const matchedMean = (values: number[]) => values.length ? values.reduce((sum,value)=>sum+value,0)/values.length : null;
    return {key,targets:countedRows.length,opportunities:opportunities.length,noOpportunity:countedRows.length-opportunities.length,
      expectedRandomHits:opportunities.length ? opportunities.reduce((sum,row)=>sum+row.expectedRandomHits!,0)/opportunities.length : null,
      means:Object.fromEntries(MODELS.map(model=>[model,opportunities.length ? opportunities.reduce((sum,row)=>sum+row.hits[model]!,0)/opportunities.length : null])) as Record<DgaAutoSuppAuditModel,number|null>,
      tempered:{targets:temperedRows.length,opportunities:temperedOpportunities.length,
        meanHits:matchedMean(temperedOpportunities.map(row=>row.temperedHits!)),
        matchedCurrentMean:matchedMean(temperedOpportunities.map(row=>row.hits.champion!)),
        expectedRandomHits:matchedMean(temperedOpportunities.map(row=>row.expectedRandomHits!))}};
  });
  return {rows:rows.reverse(),groups,targets:counted.size};
}

export function parseAutoSuppForwardBackup(text: string) {
  const data = JSON.parse(text);
  const rows: unknown[] = data?.format === "windfall-auto-supp-forward-backup" && data.version === 2 && Array.isArray(data.snapshots) ? data.snapshots : [];
  if (!rows.length && !(data?.format === "windfall-auto-supp-forward-backup" && data.version === 2 && Array.isArray(data.snapshots))) throw new Error("Not a V2 Auto supp forward-audit backup.");
  if (rows.length > AUTO_SUPP_FORWARD_LIMIT) throw new Error("Backup exceeds the 500-snapshot safety limit. Nothing was replaced.");
  const valid = rows.filter(isAutoSuppForwardSnapshot), byId = new Map<string,AutoSuppForwardSnapshot>();
  let rejected = rows.length-valid.length;
  for (const snapshot of valid) {
    if (byId.has(snapshot.id)) { rejected++; continue; }
    byId.set(snapshot.id,snapshot);
  }
  return {snapshots:[...byId.values()],rejected};
}
export function mergeAutoSuppForwardSnapshots(existing: readonly AutoSuppForwardSnapshot[], incoming: readonly AutoSuppForwardSnapshot[]) {
  const snapshots = existing.slice();
  let added = 0, conflicts = 0;
  for (const snapshot of incoming) {
    const prior = snapshots.find(row=>row.id===snapshot.id);
    if (prior) { if (JSON.stringify(prior)!==JSON.stringify(snapshot)) conflicts++; continue; }
    if (!isAutoSuppForwardSnapshot(snapshot)) { conflicts++; continue; }
    snapshots.push(snapshot); added++;
  }
  if (snapshots.length>AUTO_SUPP_FORWARD_LIMIT) throw new Error("Merged backup exceeds the 500-snapshot safety limit. Existing records were not changed.");
  return {snapshots,added,conflicts};
}
export function serializeAutoSuppForwardBackup(snapshots: readonly AutoSuppForwardSnapshot[]) {
  if (snapshots.some(snapshot=>!isAutoSuppForwardSnapshot(snapshot))) throw new Error("Invalid audit snapshot; nothing was exported.");
  return JSON.stringify({format:"windfall-auto-supp-forward-backup",version:2,snapshots},null,2);
}
export function loadAutoSuppForwardSnapshots(storage: Pick<Storage,"getItem"> = localStorage): AutoSuppForwardSnapshot[] {
  const text = storage.getItem(AUTO_SUPP_FORWARD_STORAGE_KEY);
  if (!text) return [];
  const parsed = parseAutoSuppForwardBackup(text);
  if (parsed.rejected) throw new Error("Stored forward audit contains invalid or duplicate records. Storage was left untouched; saving and merging are disabled until the stored data is repaired.");
  return parsed.snapshots;
}
export function saveAutoSuppForwardSnapshots(snapshots: readonly AutoSuppForwardSnapshot[], storage: Pick<Storage,"setItem"> = localStorage) {
  if (snapshots.length > AUTO_SUPP_FORWARD_LIMIT) throw new Error("The 500-snapshot local safety limit is reached. Export the audit; no older snapshots were discarded.");
  if (new Set(snapshots.map(row=>row.id)).size!==snapshots.length) throw new Error("Duplicate audit identities are not saved.");
  storage.setItem(AUTO_SUPP_FORWARD_STORAGE_KEY,serializeAutoSuppForwardBackup(snapshots));
  if (typeof window !== "undefined") window.dispatchEvent(new Event(AUTO_SUPP_FORWARD_UPDATED));
}
