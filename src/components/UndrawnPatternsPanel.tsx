import React, { useMemo, useState } from "react";
import type { Draw } from "../types";
import { analyzeUndrawnHistory, prepareUndrawnHistory } from "../lib/undrawnForecast";
import { analyzeMonthEndCarryOver } from "../lib/monthEndCarryOver";
import { sortDrawsChronologically } from "../lib/recentDraws";
import { HigButton, HigField } from "./shared/HigControls";
import { UndrawnHistoryValidation } from "./UndrawnHistoryValidation";

interface UndrawnPatternsPanelProps {
  history: Draw[];
  windowLabel?: string;
  loadedDrawCount?: number;
}

interface MonthEndRankedNumber {
  n: number;
  hits: number;
  monthEnds: number;
  rate: number;
  adjustedRate: number;
  lift: number;
  adjustedLift: number;
  support: number;
}

interface UndrawnStats {
  draws: number;
  undrawnPerDraw: number;
  totalUndrawnInstances: number;
  topCold: { n: number; c: number }[];
  topHot: { n: number; c: number }[];
  oddEven: { avgOdds: number; variance: number; observedRange: [number, number]; notes: string };
  groups: { label: string; avg: number; expected: number; note?: string }[];
  pairs: { pair: string; count: number; note?: string }[];
  patterns: string[];
  monthEnd: {
    transitions: number;
    earlyDrawLimit: number;
    totalMonthEndUndrawnInstances: number;
    earlyHitCount: number;
    earlyHitRate: number;
    baselineHitRate: number;
    lift: number;
    monthEndUndrawnMean: number;
    earlyHitRange95: [number, number];
    topEarlyHitNumbers: MonthEndRankedNumber[];
    topPersistentNumbers: MonthEndRankedNumber[];
    timing: { drawOffset: number; hitCount: number; hitRate: number }[];
    notes: string[];
  };
  caveat?: string;
}

const TOTAL_NUMBERS = 45;
const DEFAULT_OBSERVED_DRAW_COUNT = 13;
const GROUPS = [
  { label: "1-9", range: [1, 9] },
  { label: "10-18", range: [10, 18] },
  { label: "19-26", range: [19, 26] },
  { label: "27-35", range: [27, 35] },
  { label: "36-45", range: [36, 45] },
];

const numberStyle = (_n: number) => ({
  display: "inline-block",
  minWidth: 26,
  padding: "4px 6px",
  margin: "2px 4px 2px 0",
  borderRadius: 6,
  fontWeight: 700,
  textAlign: "center" as const,
  color: "#123",
  background: "#eef3ff",
  border: "1px solid #d7e2ff",
});

const cardStyle: React.CSSProperties = {
  border: "1px solid #e2e8f0",
  borderRadius: 8,
  padding: 12,
  background: "#fafbff",
  boxShadow: "0 1px 2px rgba(0,0,0,0.04)",
};

function mean(arr: number[]): number {
  return arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0;
}

function variance(arr: number[], m: number): number {
  if (arr.length === 0) return 0;
  const v = arr.reduce((acc, x) => acc + (x - m) * (x - m), 0) / arr.length;
  return v;
}

function expectedUndrawn(groupSize: number, undrawnPerDraw: number): number {
  return (groupSize / TOTAL_NUMBERS) * undrawnPerDraw;
}

const formatRange = (range: [number, number]): string => `${range[0].toFixed(1)}–${range[1].toFixed(1)}`;
const formatPercent = (rate: number): string => `${(rate * 100).toFixed(1)}%`;

function computeStats(history: Draw[], includeSupp: boolean): UndrawnStats {
  const monthEndCarryOver = analyzeMonthEndCarryOver(history, { includeSupp, earlyDrawLimit: 3, topNumbers: 6 });

  if (!history.length) {
    return {
      draws: 0,
      undrawnPerDraw: 0,
      totalUndrawnInstances: 0,
      topCold: [],
      topHot: [],
      oddEven: { avgOdds: 0, variance: 0, observedRange: [0, 0], notes: "" },
      groups: [],
      pairs: [],
      patterns: [],
      monthEnd: {
        transitions: 0,
        earlyDrawLimit: 3,
        totalMonthEndUndrawnInstances: 0,
        earlyHitCount: 0,
        earlyHitRate: 0,
        baselineHitRate: 0,
        lift: 0,
        monthEndUndrawnMean: 0,
        earlyHitRange95: [0, 0],
        topEarlyHitNumbers: [],
        topPersistentNumbers: [],
        timing: [],
        notes: ["Need at least two complete months in the active history window to analyse month-end carry-over."],
      },
    };
  }

  const freq = Array(TOTAL_NUMBERS + 1).fill(0);
  const oddsPerDraw: number[] = [];
  const groupCounts = GROUPS.map(() => [] as number[]);
  const pairMap = new Map<string, number>();
  const undrawnSizes: number[] = [];

  for (const d of history) {
    const drawn = includeSupp ? [...d.main, ...d.supp] : [...d.main];
    const seen = new Set(drawn);
    const undrawn: number[] = [];
    for (let n = 1; n <= TOTAL_NUMBERS; n++) {
      if (!seen.has(n)) {
        undrawn.push(n);
        freq[n] += 1;
      }
    }
    undrawnSizes.push(undrawn.length);

    // odds/evens
    const odds = undrawn.filter((n) => n % 2 === 1).length;
    oddsPerDraw.push(odds);

    // groups
    GROUPS.forEach((g, idx) => {
      const count = undrawn.filter((n) => n >= g.range[0] && n <= g.range[1]).length;
      groupCounts[idx].push(count);
    });

    // pairs (co-undrawn)
    for (let i = 0; i < undrawn.length; i++) {
      for (let j = i + 1; j < undrawn.length; j++) {
        const a = undrawn[i];
        const b = undrawn[j];
        const key = a < b ? `${a},${b}` : `${b},${a}`;
        pairMap.set(key, (pairMap.get(key) || 0) + 1);
      }
    }
  }

  const draws = history.length;
  const undrawnPerDraw = mean(undrawnSizes);
  const totalUndrawnInstances = undrawnSizes.reduce((sum, size) => sum + size, 0);

  const cold = Array.from({ length: TOTAL_NUMBERS }, (_, i) => ({ n: i + 1, c: freq[i + 1] }))
    .sort((a, b) => b.c - a.c || a.n - b.n)
    .slice(0, 10);
  const hot = Array.from({ length: TOTAL_NUMBERS }, (_, i) => ({ n: i + 1, c: freq[i + 1] }))
    .sort((a, b) => a.c - b.c || a.n - b.n)
    .slice(0, 10);

  const avgOdds = mean(oddsPerDraw);
  const varOdds = variance(oddsPerDraw, avgOdds);
  const observedRange: [number, number] = [
    Math.min(...oddsPerDraw),
    Math.max(...oddsPerDraw),
  ];

  const groups = GROUPS.map((g, idx) => {
    const avg = mean(groupCounts[idx]);
    const expected = expectedUndrawn(g.range[1] - g.range[0] + 1, undrawnPerDraw);
    return { label: g.label, avg, expected };
  });

  const pairs = Array.from(pairMap.entries())
    .map(([k, c]) => ({ pair: `(${k})`, count: c }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);

  const modeLabel = includeSupp ? "mains+supps" : "mains";

  return {
    draws,
    undrawnPerDraw,
    totalUndrawnInstances,
    topCold: cold,
    topHot: hot,
    oddEven: {
      avgOdds,
      variance: varOdds,
      observedRange,
      notes: `Observed odds mean ${avgOdds.toFixed(2)} over ${draws} draws (${modeLabel}); uniform-number reference ${((23 / 45) * undrawnPerDraw).toFixed(2)}. This alone does not establish a bias.`,
    },
    groups,
    pairs,
    patterns: [
      `${totalUndrawnInstances} number-draw absences were recorded across ${draws} draws.`,
      `${cold[0]?.n} had the most absences (${cold[0]?.c}); ${hot[0]?.n} had the fewest (${hot[0]?.c}). Ties use number order.`,
      `Under uniform selection, any fixed pair would both be absent in ${((undrawnPerDraw * (undrawnPerDraw - 1) / (45 * 44)) * 100).toFixed(1)}% of draws. Frequent co-absence alone is not a predictive signal.`,
    ],
    monthEnd: {
      transitions: monthEndCarryOver.summary.transitions,
      earlyDrawLimit: monthEndCarryOver.summary.earlyDrawLimit,
      totalMonthEndUndrawnInstances: monthEndCarryOver.summary.totalMonthEndUndrawnInstances,
      earlyHitCount: monthEndCarryOver.summary.earlyHitCount,
      earlyHitRate: monthEndCarryOver.summary.earlyHitRate,
      baselineHitRate: monthEndCarryOver.summary.baselineHitRate,
      lift: monthEndCarryOver.summary.lift,
      monthEndUndrawnMean: monthEndCarryOver.summary.monthEndUndrawnMean,
      earlyHitRange95: monthEndCarryOver.summary.earlyHitRange95,
      topEarlyHitNumbers: monthEndCarryOver.topEarlyHitNumbers.map((item) => ({
        n: item.number,
        hits: item.earlyNextMonthHits,
        monthEnds: item.monthEndsUndrawn,
        rate: item.earlyHitRate,
        adjustedRate: item.adjustedEarlyHitRate,
        lift: item.lift,
        adjustedLift: item.adjustedLift,
        support: item.supportWeight,
      })),
      topPersistentNumbers: monthEndCarryOver.topPersistentNumbers.map((item) => ({
        n: item.number,
        hits: item.earlyNextMonthHits,
        monthEnds: item.monthEndsUndrawn,
        rate: item.earlyHitRate,
        adjustedRate: item.adjustedEarlyHitRate,
        lift: item.lift,
        adjustedLift: item.adjustedLift,
        support: item.supportWeight,
      })),
      timing: monthEndCarryOver.timing,
      notes: monthEndCarryOver.notes,
    },
  };
}

export const UndrawnPatternsPanel: React.FC<UndrawnPatternsPanelProps> = ({ history, windowLabel, loadedDrawCount }) => {
  const [mode, setMode] = useState<"mains" | "all">("mains");
  const [observedDrawCount, setObservedDrawCount] = useState(DEFAULT_OBSERVED_DRAW_COUNT);
  const prepared = useMemo(() => prepareUndrawnHistory(history), [history]);
  const validHistory = prepared.draws;
  const effectiveObservedDrawCount = validHistory.length > 0
    ? Math.min(Math.max(1, observedDrawCount), validHistory.length)
    : 0;
  const observedHistory = useMemo(() => {
    if (effectiveObservedDrawCount <= 0) return [];
    return sortDrawsChronologically(validHistory).slice(-effectiveObservedDrawCount);
  }, [effectiveObservedDrawCount, validHistory]);
  const stats = useMemo(() => computeStats(observedHistory, mode === "all"), [mode, observedHistory]);
  const validation = useMemo(() => analyzeUndrawnHistory(history, { includeSupp: mode === "all", lookback: effectiveObservedDrawCount }), [history, mode, effectiveObservedDrawCount]);
  const oddsRange = `${stats.oddEven.observedRange[0]}–${stats.oddEven.observedRange[1]}`;
  const effectiveLoadedDrawCount = typeof loadedDrawCount === "number" && Number.isFinite(loadedDrawCount)
    ? Math.max(loadedDrawCount, stats.draws)
    : stats.draws;
  const scopeLabel = windowLabel?.trim() || "Full History";
  const usesLocalSubset = stats.draws < validHistory.length;
  const datasetSummary = usesLocalSubset
    ? `Window: ${scopeLabel} • Analysing latest ${stats.draws} of ${validHistory.length} active draws${effectiveLoadedDrawCount > validHistory.length ? ` (${effectiveLoadedDrawCount} loaded)` : ""} • Undrawn per draw: ${stats.undrawnPerDraw} ${mode === "mains" ? "(mains only)" : "(mains + supps)"}`
    : effectiveLoadedDrawCount > stats.draws
      ? `Window: ${scopeLabel} • Analysing ${stats.draws} of ${effectiveLoadedDrawCount} loaded draws • Undrawn per draw: ${stats.undrawnPerDraw} ${mode === "mains" ? "(mains only)" : "(mains + supps)"}`
      : `Window: ${scopeLabel} • Analysing ${stats.draws} draws • Undrawn per draw: ${stats.undrawnPerDraw} ${mode === "mains" ? "(mains only)" : "(mains + supps)"}`;

  const updateObservedDrawCount = (value: string) => {
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) return;
    setObservedDrawCount(Math.min(Math.max(1, Math.floor(parsed)), Math.max(1, validHistory.length)));
  };

  return (
    <div className="windfall-evidence-panel windfall-undrawn-patterns" style={{ width: "100%", maxWidth: 1180, margin: "0 auto", display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <div>
          <h3 style={{ margin: 0 }}>Observed Patterns in Undrawn Numbers</h3>
          <div style={{ color: "#4a5568", fontSize: 13 }}>
            {datasetSummary}
          </div>
          <div style={{ color: "#64748b", fontSize: 12, marginTop: 4, maxWidth: 760, lineHeight: 1.45 }}>
            Descriptive cards use the newest <b>{stats.draws}</b> valid real draw{stats.draws === 1 ? "" : "s"} inside WFMQYH. The separate replay tests earlier active targets with this count as its maximum prior lookback. A number can add up to {stats.draws} undrawn instance{stats.draws === 1 ? "" : "s"} in the descriptive window.
          </div>
          {stats.caveat && <div style={{ color: "#a16207", fontSize: 12, marginTop: 4 }}>{stats.caveat}</div>}
        </div>
        <div style={{ display: "flex", alignItems: "end", justifyContent: "flex-end", gap: 8, flexWrap: "wrap" }}>
          <HigField
            label="Observed window"
            help="Local only: newest N valid active draws for descriptive cards; at most N prior active draws per replay target. Does not change WFMQYH or generation."
          >
            <input
              type="number"
              min={1}
              max={Math.max(1, validHistory.length)}
              step={1}
              value={effectiveObservedDrawCount || ""}
              disabled={validHistory.length === 0}
              aria-label="Observed pattern draw count"
              onChange={(event) => updateObservedDrawCount(event.target.value)}
              style={{ width: 78 }}
            />
          </HigField>
          <HigButton
            size="compact"
            variant="secondary"
            disabled={validHistory.length === 0 || effectiveObservedDrawCount === validHistory.length}
            onClick={() => setObservedDrawCount(Math.max(1, validHistory.length))}
          >
            Use all active
          </HigButton>
          <div style={{ display: "flex", alignItems: "center", gap: 6, minHeight: 32 }}>
            <span style={{ fontSize: 13, color: "#2d3748", fontWeight: 700 }}>Mode</span>
            <div style={{ display: "inline-flex", border: "1px solid #cbd5e0", borderRadius: 6, overflow: "hidden" }}>
              <button type="button" aria-pressed={mode === "mains"} onClick={() => setMode("mains")} style={{ minHeight: 32, padding: "6px 10px", background: mode === "mains" ? "#2563eb" : "#f8fafc", color: mode === "mains" ? "#fff" : "#1a202c", border: "none", cursor: "pointer" }}>Mains only</button>
              <button type="button" aria-pressed={mode === "all"} onClick={() => setMode("all")} style={{ minHeight: 32, padding: "6px 10px", background: mode === "all" ? "#2563eb" : "#f8fafc", color: mode === "all" ? "#fff" : "#1a202c", border: "none", borderLeft: "1px solid #cbd5e0", cursor: "pointer" }}>Mains + supps</button>
            </div>
          </div>
        </div>
      </div>

      <div className="windfall-evidence-wall" style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 420px), 1fr))" }}>
        <div style={cardStyle}>
          <div style={{ fontWeight: 700, marginBottom: 6 }}>Top 10 cold undrawn</div>
          <div style={{ color: "#4a5568", fontSize: 12, marginBottom: 8, lineHeight: 1.45 }}>
            Brackets show how many analysed draws each number was <b>undrawn</b> in. Only the 10 highest and 10 lowest undrawn counts are shown here, so these two lists do not add up to the full total across all 45 numbers ({stats.totalUndrawnInstances}).
          </div>
          <div>{stats.topCold.map((t) => (<span key={t.n} style={numberStyle(t.n)}>{t.n}<span style={{ marginLeft: 4, fontSize: 12, fontWeight: 600 }}>({t.c})</span></span>))}</div>
          <div style={{ marginTop: 8, fontWeight: 700 }}>Top 10 hot (least undrawn)</div>
          <div>{stats.topHot.map((t) => (<span key={t.n} style={numberStyle(t.n)}>{t.n}<span style={{ marginLeft: 4, fontSize: 12, fontWeight: 600 }}>({t.c})</span></span>))}</div>
        </div>

        <div style={cardStyle}>
          <div style={{ fontWeight: 700, marginBottom: 6 }}>Odd / Even balance</div>
          <div style={{ color: "#2d3748", fontSize: 14 }}>Avg odds: {stats.oddEven.avgOdds.toFixed(2)} • Var: {stats.oddEven.variance.toFixed(1)} • Observed range: {stats.draws ? oddsRange : "Unavailable"}</div>
          <div style={{ marginTop: 6, color: "#4a5568" }}>{stats.oddEven.notes}</div>
          <div style={{ marginTop: 10, fontWeight: 700 }}>Group distribution</div>
          <ul style={{ paddingLeft: 16, margin: "6px 0" }}>
            {stats.groups.map((g) => (
              <li key={g.label} style={{ marginBottom: 4 }}>
                <b>{g.label}</b>: {g.avg.toFixed(2)} (exp {g.expected.toFixed(2)}) {g.note ? `• ${g.note}` : ""}
              </li>
            ))}
          </ul>
        </div>

        <div style={cardStyle}>
          <div style={{ fontWeight: 700, marginBottom: 6 }}>Common undrawn pairs</div>
          <ul style={{ paddingLeft: 16, margin: "0" }}>
            {stats.pairs.map((p) => (
              <li key={p.pair} style={{ marginBottom: 4 }}>
                <b>{p.pair}</b>: {p.count} {p.note ? `• ${p.note}` : ""}
              </li>
            ))}
          </ul>
          <div style={{ marginTop: 10, fontWeight: 700 }}>Other patterns</div>
          <ul style={{ paddingLeft: 16, margin: "0" }}>
            {stats.patterns.map((p, idx) => (
              <li key={idx} style={{ marginBottom: 4 }}>{p}</li>
            ))}
          </ul>
        </div>

        <div style={cardStyle}>
          <div style={{ fontWeight: 700, marginBottom: 6 }}>Month-end carry-over</div>
          {stats.monthEnd.transitions > 0 ? <>
          <div style={{ color: "#2d3748", fontSize: 14, lineHeight: 1.5 }}>
            Transitions: {stats.monthEnd.transitions} • Month-end undrawn avg: {stats.monthEnd.monthEndUndrawnMean.toFixed(1)} • Early-next-month hit rate: {formatPercent(stats.monthEnd.earlyHitRate)} • Baseline: {formatPercent(stats.monthEnd.baselineHitRate)} • Lift: {stats.monthEnd.lift.toFixed(2)}x
          </div>
          <div style={{ color: "#4a5568", fontSize: 12, marginTop: 6, lineHeight: 1.45 }}>
            {stats.monthEnd.earlyHitCount} of {stats.monthEnd.totalMonthEndUndrawnInstances} month-end undrawn instances were drawn within the first {stats.monthEnd.earlyDrawLimit} draw{stats.monthEnd.earlyDrawLimit === 1 ? "" : "s"} of the next month.
          </div>
          <div style={{ color: "#4a5568", fontSize: 12, marginTop: 4, lineHeight: 1.45 }}>
            First {stats.monthEnd.earlyDrawLimit} draw{stats.monthEnd.earlyDrawLimit === 1 ? "" : "s"} of the next month • Early-hit count range (95%): {formatRange(stats.monthEnd.earlyHitRange95)}
          </div>
          </> : <p style={{ margin: 0 }}>Carry-over rates: Unavailable. No eligible month boundary in this local window.</p>}
          {stats.monthEnd.transitions > 0 ? <ul style={{ paddingLeft: 16, margin: "8px 0 0" }}>
            {stats.monthEnd.notes.map((note, idx) => (
              <li key={idx} style={{ marginBottom: 4 }}>{note}</li>
            ))}
          </ul> : <p style={{ color: "#4a5568", fontSize: 12, marginTop: 8 }}>Broaden the local window to include complete month boundaries before interpreting carry-over rates.</p>}
          {stats.monthEnd.topEarlyHitNumbers.length > 0 && (
            <>
              <div style={{ marginTop: 10, fontWeight: 700 }}>Best-supported early next-month flips</div>
              <div style={{ color: "#4a5568", fontSize: 12, marginTop: 4, lineHeight: 1.45 }}>
                Stabilised historical rate is shown first, not a calibrated probability; the evidence count is early hits/month-end undrawn opportunities.
              </div>
              <div style={{ marginTop: 6 }}>
                {stats.monthEnd.topEarlyHitNumbers.map((item) => (
                  <span
                    key={`month-end-early-${item.n}`}
                    style={numberStyle(item.n)}
                    title={`Adjusted ${formatPercent(item.adjustedRate)}; raw ${formatPercent(item.rate)} from ${item.hits}/${item.monthEnds}; adjusted lift ${item.adjustedLift.toFixed(2)}x`}
                  >
                    {item.n}
                    <span style={{ marginLeft: 4, fontSize: 12, fontWeight: 600 }}>({formatPercent(item.adjustedRate)} adj · {item.hits}/{item.monthEnds})</span>
                  </span>
                ))}
              </div>
            </>
          )}
          {stats.monthEnd.topPersistentNumbers.length > 0 && (
            <>
              <div style={{ marginTop: 10, fontWeight: 700 }}>Most persistent into next month</div>
              <div style={{ marginTop: 6 }}>
                {stats.monthEnd.topPersistentNumbers.map((item) => (
                  <span
                    key={`month-end-persist-${item.n}`}
                    style={numberStyle(item.n)}
                    title={`Adjusted ${formatPercent(item.adjustedRate)}; raw ${formatPercent(item.rate)} from ${item.hits}/${item.monthEnds}; adjusted lift ${item.adjustedLift.toFixed(2)}x`}
                  >
                    {item.n}
                    <span style={{ marginLeft: 4, fontSize: 12, fontWeight: 600 }}>({formatPercent(item.adjustedRate)} adj · {item.hits}/{item.monthEnds})</span>
                  </span>
                ))}
              </div>
            </>
          )}
          {stats.monthEnd.transitions > 0 && stats.monthEnd.timing.length > 0 && (
            <div style={{ marginTop: 10, color: "#4a5568", fontSize: 13 }}>
              Early-hit timing: {stats.monthEnd.timing.map((item) => `D${item.drawOffset} ${(item.hitRate * 100).toFixed(1)}%`).join(" • ")}
            </div>
          )}
        </div>
      </div>
      <UndrawnHistoryValidation result={validation} />
    </div>
  );
};

export default UndrawnPatternsPanel;
