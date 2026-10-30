import type { Draw } from "../types";
import { portfolioHistoryFingerprint, portfolioIsoDate, preparePortfolioHistory } from "./evidencePortfolio";
import { deriveNextScheduledDrawDateAfterCutoff } from "./nextDrawEvidenceEnsemble";
import { countScheduledDrawsInMonth, parseDrawDateParts } from "./planningDrawContext";

export const SUPPLEMENTARY_ROLE_AUDIT_VERSION = "SRA-1";
export const SUPPLEMENTARY_ROLE_PROTOCOL = { warmup: 26, recentDraws: 13, minTargets: 60, minMonths: 6, alpha: 0.05, comparisons: 10 } as const;
const PAIRS = 45 * 44 / 2;
export const SUPPLEMENTARY_ROLE_NEUTRAL = {
  meanSuppHits: 4 / 45, meanMainsBlocked: 12 / 45,
  anySupp: 1 - (43 * 42 / 2) / PAIRS, exactPair: 1 / PAIRS,
  anyMainBlocked: 1 - (39 * 38 / 2) / PAIRS,
  safeSupp: (2 * 37 + 1) / PAIRS,
};
export const SUPPLEMENTARY_ROLE_POLICIES = [
  { id: "last-pair", label: "Previous supplementary pair", recipe: "The immediately preceding draw's two supps." },
  { id: "recent", label: "Recent 13 supp leaders", recipe: "Two highest supp counts in the newest 13 prior draws; full-prior supp count, then number, break ties." },
  { id: "all-prior", label: "Full-prior supp leaders", recipe: "Two highest full-prior supp counts; recent-13 count, then number, break ties." },
  { id: "pair-memory", label: "Repeated historical pair", recipe: "Most frequent unordered prior supp pair; latest prior occurrence, then number order, break ties." },
  { id: "month", label: "Month-to-date supp leaders", recipe: "Two highest supp counts before the target in its month; full-prior count, then number, break ties. Requires a complete recorded prefix; abstains at D1." },
] as const;
export type SupplementaryRolePolicy = typeof SUPPLEMENTARY_ROLE_POLICIES[number]["id"];
export type SupplementaryRoleScope = "all" | "window" | "month";
type Pair = [number, number];
export interface SuppRoleProbe { policy: SupplementaryRolePolicy; pair: Pair | null; unavailable: string | null }
export interface SuppRoleOutcome extends SuppRoleProbe { suppHits: number[]; mainsBlocked: number[]; absent: number[] }
interface RoleCounts { opportunities: number; main: number; supp: number; absent: number }
export interface SuppRoleTarget {
  date: string; cutoff: string; trainingDraws: number; ordinal: number; monthLength: number;
  actualMain: number[]; actualSupp: number[]; outcomes: SuppRoleOutcome[]; gaps: RoleCounts[];
}
const GAP_LABELS = ["1 draw since last supp", "2-3 draws", "4-6 draws", "7-13 draws", "14-26 draws", "27+ draws", "Not seen in continuous prior record"];
const emptyRoles = (): RoleCounts => ({ opportunities: 0, main: 0, supp: 0, absent: 0 });
const identity = (draw: Draw) => `${portfolioIsoDate(draw.date)}|${draw.main.slice().sort((a, b) => a - b)}|${draw.supp.slice().sort((a, b) => a - b)}`;
const pairKey = (pair: readonly number[]) => pair.slice().sort((a, b) => a - b).join(",");
const sortedPair = (pair: readonly number[]) => pair.slice().sort((a, b) => a - b) as Pair;
const counts = (draws: readonly Draw[]) => {
  const result = Array<number>(46).fill(0);
  draws.forEach(draw => draw.supp.forEach(number => result[number]++));
  return result;
};
interface PriorEvidence {
  fullCounts: number[];
  months: Map<string, { counts: number[]; draws: number }>;
  pairs: Map<string, { pair: Pair; count: number; latest: string }>;
  bestPair: { pair: Pair; count: number; latest: string } | null;
  lastPair: Pair | null;
}
function remember(evidence: PriorEvidence, draw: Draw) {
  const month = draw.date.slice(0, 7), monthly = evidence.months.get(month) ?? { counts: Array<number>(46).fill(0), draws: 0 };
  for (const number of draw.supp) { evidence.fullCounts[number]++; monthly.counts[number]++; }
  monthly.draws++; evidence.months.set(month, monthly);
  const key = pairKey(draw.supp), entry = evidence.pairs.get(key) ?? { pair: sortedPair(draw.supp), count: 0, latest: draw.date };
  entry.count++; entry.latest = draw.date; evidence.pairs.set(key, entry);
  // A newly updated equal-count pair wins by its later prior occurrence.
  if (!evidence.bestPair || entry.count >= evidence.bestPair.count) evidence.bestPair = entry;
  evidence.lastPair = sortedPair(draw.supp);
}
const leaders = (primary: number[], secondary: number[]): Pair | null => {
  const numbers = Array.from({ length: 45 }, (_, index) => index + 1).filter(number => primary[number] > 0)
    .sort((a, b) => primary[b] - primary[a] || secondary[b] - secondary[a] || a - b);
  return numbers.length >= 2 ? sortedPair(numbers.slice(0, 2)) : null;
};

function nominate(evidence: PriorEvidence, recentHistory: readonly Draw[], targetDate: string): SuppRoleProbe[] {
  const full = evidence.fullCounts, recent = counts(recentHistory);
  const monthPrior = evidence.months.get(targetDate.slice(0, 7));
  const ordinal = countScheduledDrawsInMonth(targetDate.slice(0, 7), parseDrawDateParts(targetDate)!.day);
  return SUPPLEMENTARY_ROLE_POLICIES.map(({ id }): SuppRoleProbe => {
    if (id === "last-pair") return { policy: id, pair: evidence.lastPair ? sortedPair(evidence.lastPair) : null, unavailable: null };
    if (id === "recent") return { policy: id, pair: leaders(recent, full), unavailable: null };
    if (id === "all-prior") return { policy: id, pair: leaders(full, recent), unavailable: null };
    if (id === "pair-memory") return { policy: id, pair: evidence.bestPair ? sortedPair(evidence.bestPair.pair) : null, unavailable: null };
    const complete = ordinal > 1 && monthPrior?.draws === ordinal - 1;
    return { policy: id, pair: complete ? leaders(monthPrior!.counts, full) : null,
      unavailable: complete ? null : ordinal === 1 ? "D1 has no prior draws in its month" : "Incomplete recorded month prefix" };
  });
}

export function buildSupplementaryRoleAudit(history: readonly Draw[]) {
  const prepared = preparePortfolioHistory(history);
  const draws = prepared.draws.map(draw => ({ ...draw, date: portfolioIsoDate(draw.date) }));
  const targets: SuppRoleTarget[] = [];
  const evidence: PriorEvidence = { fullCounts: Array<number>(46).fill(0), months: new Map(), pairs: new Map(), bestPair: null, lastPair: null };
  const lastSupp = Array<number | null>(46).fill(null);
  let runStart = 0, gaps = 0;
  for (let index = 0; index < draws.length; index++) {
    const target = draws[index];
    if (index > 0 && deriveNextScheduledDrawDateAfterCutoff(draws[index - 1].date) !== target.date) { runStart = index; lastSupp.fill(null); gaps++; }
    if (index - runStart >= SUPPLEMENTARY_ROLE_PROTOCOL.warmup) {
      // Nominate from prior history before consulting this target's numbers or roles.
      const probes = nominate(evidence, draws.slice(index - SUPPLEMENTARY_ROLE_PROTOCOL.recentDraws, index), target.date);
      const roleGaps = GAP_LABELS.map(emptyRoles);
      for (let number = 1; number <= 45; number++) {
        const previous = lastSupp[number], gap = previous == null ? null : index - previous;
        const bucket = gap == null ? 6 : gap === 1 ? 0 : gap <= 3 ? 1 : gap <= 6 ? 2 : gap <= 13 ? 3 : gap <= 26 ? 4 : 5;
        const row = roleGaps[bucket]; row.opportunities++;
        if (target.supp.includes(number)) row.supp++;
        else if (target.main.includes(number)) row.main++;
        else row.absent++;
      }
      targets.push({ date: target.date, cutoff: draws[index - 1].date, trainingDraws: index,
        ordinal: countScheduledDrawsInMonth(target.date.slice(0, 7), parseDrawDateParts(target.date)!.day),
        monthLength: countScheduledDrawsInMonth(target.date.slice(0, 7)), actualMain: target.main.slice(), actualSupp: target.supp.slice(), gaps: roleGaps,
        outcomes: probes.map(probe => ({ ...probe,
          suppHits: (probe.pair ?? []).filter(number => target.supp.includes(number)),
          mainsBlocked: (probe.pair ?? []).filter(number => target.main.includes(number)),
          absent: (probe.pair ?? []).filter(number => !target.main.includes(number) && !target.supp.includes(number)),
        })),
      });
    }
    remember(evidence, target);
    target.supp.forEach(number => { lastSupp[number] = index; });
  }
  const latest = draws[draws.length - 1]?.date ?? null;
  const nextDate = latest ? deriveNextScheduledDrawDateAfterCutoff(latest) ?? null : null;
  const ready = draws.length - runStart >= SUPPLEMENTARY_ROLE_PROTOCOL.warmup;
  return { version: SUPPLEMENTARY_ROLE_AUDIT_VERSION, fingerprint: portfolioHistoryFingerprint(draws),
    draws, loadedRows: history.length, warnings: prepared.warnings, gaps, targets,
    skippedTargets: draws.length - targets.length,
    current: { cutoff: latest, targetDate: nextDate, ready,
      probes: nextDate && ready ? nominate(evidence, draws.slice(-SUPPLEMENTARY_ROLE_PROTOCOL.recentDraws), nextDate) : [],
      reason: ready ? null : `Requires ${SUPPLEMENTARY_ROLE_PROTOCOL.warmup} consecutive valid scheduled prior draws; no pair was substituted.` },
  };
}
export type SupplementaryRoleAudit = ReturnType<typeof buildSupplementaryRoleAudit>;

const mean = (values: number[]) => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
const rate = (values: boolean[]) => mean(values.map(Number));
function scoreBounds(values: number[]): [number, number] | null {
  if (values.length < 2) return null;
  const n = values.length;
  const alphaAtLook = SUPPLEMENTARY_ROLE_PROTOCOL.alpha / (SUPPLEMENTARY_ROLE_PROTOCOL.comparisons * n * (n + 1));
  const margin = 2 * Math.sqrt(Math.log(2 / alphaAtLook) / (2 * n));
  return [Math.max(0, mean(values)! - margin), Math.min(2, mean(values)! + margin)];
}

export function summarizeSupplementaryRoleAudit(audit: SupplementaryRoleAudit, windowHistory: readonly Draw[], scope: SupplementaryRoleScope, month: string) {
  const fullKeys = new Set(audit.draws.map(identity));
  const windowSource = preparePortfolioHistory(windowHistory);
  const matchingWindow = windowSource.draws.filter(draw => fullKeys.has(identity(draw)));
  const unmatched = windowSource.draws.length - matchingWindow.length;
  const dates = new Set((scope === "all" ? audit.draws : scope === "window" ? matchingWindow : audit.draws.filter(draw => draw.date.startsWith(`${month}-`))).map(draw => portfolioIsoDate(draw.date)));
  const targets = audit.targets.filter(row => dates.has(row.date));
  const summaries = SUPPLEMENTARY_ROLE_POLICIES.map(policy => {
    const records = targets.flatMap(target => target.outcomes.filter(outcome => outcome.policy === policy.id && outcome.pair != null).map(outcome => ({ target, outcome })));
    const supp = records.map(row => row.outcome.suppHits.length), mains = records.map(row => row.outcome.mainsBlocked.length);
    const suppBounds = scoreBounds(supp), mainBounds = scoreBounds(mains);
    const months = new Set(records.map(row => row.target.date.slice(0, 7))).size;
    const sufficient = records.length >= SUPPLEMENTARY_ROLE_PROTOCOL.minTargets && months >= SUPPLEMENTARY_ROLE_PROTOCOL.minMonths;
    const clears = sufficient && !!suppBounds && !!mainBounds && suppBounds[0] > SUPPLEMENTARY_ROLE_NEUTRAL.meanSuppHits && mainBounds[1] < SUPPLEMENTARY_ROLE_NEUTRAL.meanMainsBlocked;
    return { ...policy, trials: records.length, abstained: targets.length - records.length, months,
      totalSuppHits: supp.reduce((sum, value) => sum + value, 0), totalMainsBlocked: mains.reduce((sum, value) => sum + value, 0),
      meanSuppHits: mean(supp), meanMainsBlocked: mean(mains),
      anySuppRate: rate(supp.map(hits => hits > 0)), exactPairRate: rate(supp.map(hits => hits === 2)),
      anyMainBlockedRate: rate(mains.map(hits => hits > 0)),
      safeSuppRate: rate(records.map(row => row.outcome.suppHits.length > 0 && row.outcome.mainsBlocked.length === 0)),
      suppBounds, mainBounds,
      status: scope !== "all" ? "Exploratory scope only" : !sufficient ? "Insufficient evidence" : clears ? "Historical screen cleared only" : "No demonstrated joint advantage",
    };
  });
  const gapRows = GAP_LABELS.map((label, index) => {
    const result = emptyRoles();
    targets.forEach(target => { const row = target.gaps[index]; result.opportunities += row.opportunities; result.main += row.main; result.supp += row.supp; result.absent += row.absent; });
    return { label, ...result, targetDraws: targets.filter(target => target.gaps[index].opportunities > 0).length };
  });
  const ordinals = Array.from(new Set(targets.map(row => row.ordinal))).sort((a, b) => a - b).map(ordinal => {
    const rows = targets.filter(row => row.ordinal === ordinal);
    const previousPairs = rows.map(row => row.outcomes.find(outcome => outcome.policy === "last-pair")!);
    return { ordinal, trials: rows.length, zeroSupp: previousPairs.filter(row => row.suppHits.length === 0).length,
      oneSupp: previousPairs.filter(row => row.suppHits.length === 1).length, twoSupp: previousPairs.filter(row => row.suppHits.length === 2).length,
      meanSupp: mean(previousPairs.map(row => row.suppHits.length)), meanMains: mean(previousPairs.map(row => row.mainsBlocked.length)) };
  });
  return { targets, summaries, gapRows, ordinals, eligibleDraws: dates.size, skipped: dates.size - targets.length,
    firstTarget: targets[0]?.date ?? null, lastTarget: targets[targets.length - 1]?.date ?? null,
    warnings: scope === "window" ? [...windowSource.warnings, ...(unmatched ? [`${unmatched} window rows do not match the eligible full source and were excluded.`] : [])] : [],
  };
}
