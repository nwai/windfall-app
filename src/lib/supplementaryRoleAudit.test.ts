import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Draw } from "../types";
import { parseCSVorJSON } from "../parseCSVorJSON";
import { portfolioIsoDate } from "./evidencePortfolio";
import { deriveNextScheduledDrawDateAfterCutoff } from "./nextDrawEvidenceEnsemble";
import { buildSupplementaryRoleAudit, summarizeSupplementaryRoleAudit, SUPPLEMENTARY_ROLE_NEUTRAL as neutral } from "./supplementaryRoleAudit";

// Constructed fixtures test mechanics only; no synthetic result is used in the app.
function fixture(count: number): Draw[] {
  let date = "2025-01-01";
  return Array.from({ length: count }, () => {
    const row = { date, main: [1, 2, 3, 4, 5, 6], supp: [7, 8] };
    date = deriveNextScheduledDrawDateAfterCutoff(date)!;
    return row;
  });
}
const csv = (parseCSVorJSON(readFileSync("src/windfall_history_lottolyzer.csv", "utf8")) as Draw[])
  .sort((a, b) => portfolioIsoDate(a.date).localeCompare(portfolioIsoDate(b.date)));

describe("SRA-1 full-field supplementary recurrence and exclusion-cost audit", () => {
  it("matches exact enumeration of all 990 two-number probes, not known-eight or simulated references", () => {
    let anySupp = 0, bothSupp = 0, anyMain = 0, safe = 0, suppSum = 0, mainSum = 0;
    for (let a = 1; a < 45; a++) for (let b = a + 1; b <= 45; b++) {
      const supp = [a, b].filter(number => number === 7 || number === 8).length;
      const main = [a, b].filter(number => number <= 6).length;
      anySupp += Number(supp > 0); bothSupp += Number(supp === 2); anyMain += Number(main > 0);
      safe += Number(supp > 0 && main === 0); suppSum += supp; mainSum += main;
    }
    expect(neutral.meanSuppHits).toBeCloseTo(suppSum / 990, 12);
    expect(neutral.meanMainsBlocked).toBeCloseTo(mainSum / 990, 12);
    expect(neutral.anySupp).toBeCloseTo(anySupp / 990, 12);
    expect(neutral.exactPair).toBe(bothSupp / 990);
    expect(neutral.anyMainBlocked).toBeCloseTo(anyMain / 990, 12);
    expect(neutral.safeSupp).toBe(safe / 990);
    expect(bothSupp).toBe(1); expect(anySupp).toBe(87); expect(safe).toBe(75);
  });

  it("scores real roles separately and conserves all 45 number/draw opportunities", () => {
    const history = fixture(27);
    history[26] = { ...history[26], main: [7, 9, 10, 11, 12, 13], supp: [8, 14] };
    const audit = buildSupplementaryRoleAudit(history), target = audit.targets[0];
    expect(audit.targets).toHaveLength(1);
    expect(target.outcomes[0]).toMatchObject({ policy: "last-pair", pair: [7, 8], suppHits: [8], mainsBlocked: [7], absent: [] });
    expect(target.gaps[0]).toEqual({ opportunities: 2, main: 1, supp: 1, absent: 0 });
    expect(target.gaps.reduce((sum, row) => sum + row.opportunities, 0)).toBe(45);
    expect(target.gaps.reduce((sum, row) => sum + row.main, 0)).toBe(6);
    expect(target.gaps.reduce((sum, row) => sum + row.supp, 0)).toBe(2);
    expect(target.gaps.reduce((sum, row) => sum + row.absent, 0)).toBe(37);
    const view = summarizeSupplementaryRoleAudit(audit, [], "all", "");
    expect(view.summaries[0]).toMatchObject({ trials: 1, totalSuppHits: 1, totalMainsBlocked: 1, safeSuppRate: 0, status: "Insufficient evidence" });
  });

  it("cannot see target roles when nominating and preserves earlier records when real results are appended", () => {
    const prefix = csv.slice(0, 101), original = buildSupplementaryRoleAudit(prefix);
    const changed = prefix.map(draw => ({ ...draw, main: [...draw.main], supp: [...draw.supp] }));
    [changed[100].main[0], changed[100].supp[0]] = [changed[100].supp[0], changed[100].main[0]];
    const altered = buildSupplementaryRoleAudit(changed);
    expect(altered.targets.at(-1)!.outcomes.map(row => row.pair)).toEqual(original.targets.at(-1)!.outcomes.map(row => row.pair));
    expect(altered.targets.slice(0, -1)).toEqual(original.targets.slice(0, -1));
    const extended = buildSupplementaryRoleAudit(csv.slice(0, 110));
    expect(extended.targets.slice(0, original.targets.length)).toEqual(original.targets);
    expect(original.current.probes.map(row => row.pair)).toEqual(extended.targets[original.targets.length].outcomes.map(row => row.pair));
    expect(extended.targets.every(row => row.cutoff < row.date && row.trainingDraws >= 26)).toBe(true);
    expect(JSON.stringify(prefix)).toBe(JSON.stringify(csv.slice(0, 101)));
  });

  it("resets continuous warm-up at missing scheduled draws; does not fabricate transitions or fallback pairs", () => {
    const source = fixture(40), gap = source.filter((_, index) => index !== 30);
    const audit = buildSupplementaryRoleAudit(gap);
    expect(audit.gaps).toBe(1);
    expect(audit.targets.every(row => row.date < source[30].date)).toBe(true);
    expect(audit.current.ready).toBe(false);
    expect(audit.current.probes).toEqual([]);
    const empty = buildSupplementaryRoleAudit([]);
    expect(empty.targets).toEqual([]); expect(empty.current.targetDate).toBeNull();
    expect(summarizeSupplementaryRoleAudit(empty, [], "all", "").summaries.every(row => row.meanSuppHits === null)).toBe(true);
  });

  it("uses actual custom target rows while reconstructing all prior evidence, not a replacement newest-N window", () => {
    const audit = buildSupplementaryRoleAudit(csv);
    const window = csv.slice(60, 73), dates = new Set(window.map(draw => portfolioIsoDate(draw.date)));
    const view = summarizeSupplementaryRoleAudit(audit, window, "window", "");
    expect(view.targets.map(row => row.date)).toEqual(audit.targets.filter(row => dates.has(row.date)).map(row => row.date));
    expect(view.targets.every(row => row.trainingDraws >= 60)).toBe(true);
    expect(view.summaries.every(row => row.status === "Exploratory scope only")).toBe(true);
    expect(summarizeSupplementaryRoleAudit(audit, [], "window", "").targets).toEqual([]);
    const month = "2026-09", monthView = summarizeSupplementaryRoleAudit(audit, [], "month", month);
    expect(monthView.targets.every(row => row.date.startsWith(month))).toBe(true);
    expect(monthView.targets.length).toBeGreaterThan(0);
  });

  it("discloses bad source rows and rejects a window-only copy of a conflicting full-source date", () => {
    const history = fixture(30), original = history[0];
    const audit = buildSupplementaryRoleAudit([...history, { ...history[0], supp: [8, 9] }, history[5],
      { ...history[6], isSimulated: true }, { ...history[7], supp: [7, 7] }, { ...history[8], date: "2025-01-02" }]);
    expect(audit.warnings.join(" ")).toMatch(/conflicting/);
    expect(audit.warnings.join(" ")).toMatch(/simulated/);
    expect(audit.warnings.join(" ")).toMatch(/duplicate/);
    expect(audit.warnings.join(" ")).toMatch(/off-schedule/);
    const view = summarizeSupplementaryRoleAudit(audit, [original], "window", "");
    expect(view.eligibleDraws).toBe(0); expect(view.warnings.join(" ")).toMatch(/do not match/);
  });

  it("abstains from month-to-date nominations at D1 and never counts abstentions as misses", () => {
    const audit = buildSupplementaryRoleAudit(csv.slice(0, 100));
    const firstDays = audit.targets.filter(row => row.ordinal === 1);
    expect(firstDays.length).toBeGreaterThan(0);
    expect(firstDays.every(row => row.outcomes.find(probe => probe.policy === "month")!.pair === null)).toBe(true);
    const summary = summarizeSupplementaryRoleAudit(audit, [], "all", "").summaries.find(row => row.id === "month")!;
    expect(summary.abstained).toBe(firstDays.length);
    expect(summary.trials + summary.abstained).toBe(audit.targets.length);
  });

  it("keeps joint evidence screens conservative and does not accept supp hits alone", () => {
    const history = fixture(130), audit = buildSupplementaryRoleAudit(history);
    const view = summarizeSupplementaryRoleAudit(audit, [], "all", "");
    // This deliberately perfect fixture still lacks enough independent context/precision to clear both bounds.
    expect(view.summaries.every(row => row.status !== "Historical screen cleared only")).toBe(true);
    expect(view.summaries[0].meanSuppHits).toBe(2);
    const cost = structuredClone(audit);
    cost.targets.forEach(target => target.outcomes.forEach(outcome => { if (outcome.pair) outcome.mainsBlocked = outcome.pair; }));
    expect(summarizeSupplementaryRoleAudit(cost, [], "all", "").summaries.every(row => row.status !== "Historical screen cleared only")).toBe(true);
  });

  it("reconciles all genuine CSV targets, gap groups, ordinal groups and outcome ledgers", () => {
    const audit = buildSupplementaryRoleAudit(csv), view = summarizeSupplementaryRoleAudit(audit, [], "all", "");
    expect(audit.warnings).toEqual([]);
    expect(audit.draws.length).toBe(csv.length);
    expect(view.gapRows.reduce((sum, row) => sum + row.opportunities, 0)).toBe(view.targets.length * 45);
    expect(view.gapRows.reduce((sum, row) => sum + row.supp, 0)).toBe(view.targets.length * 2);
    expect(view.ordinals.reduce((sum, row) => sum + row.trials, 0)).toBe(view.targets.length);
    for (const target of audit.targets) {
      expect(deriveNextScheduledDrawDateAfterCutoff(target.cutoff)).toBe(target.date);
      for (const row of target.outcomes.filter(row => row.pair)) {
        expect(new Set(row.pair).size).toBe(2);
        expect([...row.suppHits, ...row.mainsBlocked, ...row.absent].sort((a, b) => a - b)).toEqual(row.pair);
      }
    }
  });

  it("matches independent prefix recounts after incremental evidence updates on genuine draws", () => {
    const audit = buildSupplementaryRoleAudit(csv);
    for (const target of audit.targets.filter((_, index) => index % 53 === 0)) {
      const prior = csv.slice(0, target.trainingDraws), recent = prior.slice(-13);
      const tally = (rows: Draw[]) => Array.from({ length: 46 }, (_, number) => rows.filter(draw => draw.supp.includes(number)).length);
      const fullCounts = tally(prior), recentCounts = tally(recent);
      const expected = (primary: number[], secondary: number[]) => Array.from({ length: 45 }, (_, index) => index + 1)
        .filter(number => primary[number] > 0).sort((a, b) => primary[b] - primary[a] || secondary[b] - secondary[a] || a - b).slice(0, 2).sort((a, b) => a - b);
      expect(target.outcomes.find(row => row.policy === "recent")!.pair).toEqual(expected(recentCounts, fullCounts));
      expect(target.outcomes.find(row => row.policy === "all-prior")!.pair).toEqual(expected(fullCounts, recentCounts));
      const pairCounts = new Map<string, { pair: number[]; count: number; date: string }>();
      for (const draw of prior) {
        const pair = draw.supp.slice().sort((a, b) => a - b), key = pair.join(",");
        pairCounts.set(key, { pair, count: (pairCounts.get(key)?.count ?? 0) + 1, date: portfolioIsoDate(draw.date) });
      }
      const best = [...pairCounts.values()].sort((a, b) => b.count - a.count || b.date.localeCompare(a.date) || a.pair[0] - b.pair[0] || a.pair[1] - b.pair[1])[0];
      expect(target.outcomes.find(row => row.policy === "pair-memory")!.pair).toEqual(best.pair);
    }
  });
});
