import React, { useMemo, useState } from "react";
import { Draw } from "../../types";

type SortMode = "lastAgoAsc" | "countDesc" | "numberAsc";

interface Row {
  n: number;
  count: number;
  lastAgo: number | null;
  gapWindow: number | null;
  gapAll: number | null;
  monthlyGaps: Array<{ month: string; gap: number }>;
}

function appearances(draws: Draw[], n: number): number[] {
  const idxs: number[] = [];
  for (let i = 0; i < draws.length; i++) {
    const d = draws[i];
    let hit = false;
    for (const m of d.main) if (m === n) { hit = true; break; }
    if (!hit) for (const s of d.supp) if (s === n) { hit = true; break; }
    if (hit) idxs.push(i);
  }
  return idxs;
}

function averageGap(idxs: number[]): number | null {
  if (idxs.length < 2) return null;
  let sum = 0;
  for (let i = 1; i < idxs.length; i++) sum += (idxs[i] - idxs[i - 1]);
  return sum / (idxs.length - 1);
}

function monthlyGapTrend(allDraws: Draw[], n: number): Array<{ month: string; gap: number }> {
  const parseDate = (s: string): Date => {
    const dt = new Date(s);
    if (!isNaN(dt.getTime())) return dt;
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
      const [y, m, d] = s.split("-").map(Number);
      return new Date(y, m - 1, d || 1);
    }
    const parts = s.split("/").map(Number);
    if (parts.length >= 3) {
      const [a, b, c] = parts;
      const y = c < 100 ? 2000 + c : c;
      return new Date(y, a - 1, b || 1);
    }
    return new Date(1970, 0, 1);
  };
  if (!allDraws.length) return [];
  const startDt = parseDate(allDraws[0].date);
  const endDt = parseDate(allDraws[allDraws.length - 1].date);
  const months: string[] = [];
  let y = startDt.getFullYear();
  let m = startDt.getMonth();
  const endY = endDt.getFullYear();
  const endM = endDt.getMonth();
  while (y < endY || (y === endY && m <= endM)) {
    months.push(`${y}-${String(m + 1).padStart(2, "0")}`);
    m += 1; if (m >= 12) { m = 0; y += 1; }
  }

  // Hits index map for quick lookup
  const hitIdxs = new Set<number>(appearances(allDraws, n));

  // Accumulate per-month samples of the running gap (draws since last hit)
  let since = 0; // start counting from first draw
  const perMonthSamples: Map<string, number[]> = new Map();
  for (let i = 0; i < allDraws.length; i++) {
    const dt = parseDate(allDraws[i].date);
    const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}`;
    if (hitIdxs.has(i)) {
      since = 0; // reset on hit
    } else {
      since += 1; // grow on non-hit
    }
    const arr = perMonthSamples.get(key) || [];
    arr.push(since);
    perMonthSamples.set(key, arr);
  }

  // Build contiguous series, carrying forward previous gap for months with no samples
  const series: Array<{ month: string; gap: number }> = [];
  let lastGap = 0;
  for (const mm of months) {
    const samples = perMonthSamples.get(mm) || [];
    if (samples.length) {
      const avg = samples.reduce((a, b) => a + b, 0) / samples.length;
      series.push({ month: mm, gap: avg });
      lastGap = avg;
    } else {
      // No draws recorded for this month; carry forward gap so visualization remains monotonic
      series.push({ month: mm, gap: lastGap });
    }
  }
  return series;
}

const HistogramTooltip: React.FC<{ data: Array<{ month: string; gap: number }> }> = ({ data }) => {
  if (!data.length) return <div style={{ padding: 6 }}>No monthly data</div>;
  const gaps = data.map(d => d.gap);
  const max = Math.max(...gaps);
  const norm = (g: number) => (max <= 0 ? 1 : Math.min(1, g / max));
  return (
    <div style={{ padding: 8, maxWidth: 360 }}>
      <div style={{ fontWeight: 600, marginBottom: 6 }}>Monthly avg gap (draws since last hit)</div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(6, 1fr)", gap: 6 }}>
        {data.map(({ month, gap }) => (
          <div key={month} title={`${month}: ${gap.toFixed(2)} draws`} style={{ textAlign: "center" }}>
            <div style={{ height: 44, background: "#eef7ff", position: "relative", borderRadius: 3 }}>
              <div style={{ position: "absolute", bottom: 0, left: 0, right: 0, height: Math.max(4, Math.round(norm(gap) * 44)), background: "#1976d2", borderRadius: 3 }} />
            </div>
            <div style={{ fontSize: 10, color: "#555", marginTop: 2 }}>{month.slice(5)}</div>
          </div>
        ))}
      </div>
      <div style={{ fontSize: 10, color: "#777", marginTop: 6 }}>Months without hits accumulate longer gaps and will show taller bars relative to months with hits.</div>
    </div>
  );
};

export const NumberFrequencyPanel: React.FC<{ draws: Draw[]; allDraws?: Draw[]; historyScopeLabel?: string }> = ({ draws, allDraws, historyScopeLabel = "WFMQYH" }) => {
  const [sortMode, setSortMode] = useState<SortMode>("lastAgoAsc");
  const [hoverRow, setHoverRow] = useState<number | null>(null);

  const rows = useMemo<Row[]>(() => {
    const N = 45;
    const counts = Array(N + 1).fill(0);
    const lastAgo = Array<number | null>(N + 1).fill(null);

    for (let i = 0; i < draws.length; i++) {
      const d = draws[i];
      for (const n of d.main) if (n >= 1 && n <= 45) counts[n] += 1;
      for (const n of d.supp) if (n >= 1 && n <= 45) counts[n] += 1;
    }

    for (let i = draws.length - 1; i >= 0; i--) {
      const ago = (draws.length - 1) - i;
      const d = draws[i];
      for (const n of d.main) if (n >= 1 && n <= 45 && lastAgo[n] === null) lastAgo[n] = ago;
      for (const n of d.supp) if (n >= 1 && n <= 45 && lastAgo[n] === null) lastAgo[n] = ago;
    }

    const out: Row[] = [];
    for (let n = 1; n <= N; n++) {
      const idxsWindow = appearances(draws, n);
      const gapW = averageGap(idxsWindow);
      const idxsAll = allDraws ? appearances(allDraws, n) : idxsWindow;
      const gapA = averageGap(idxsAll);
      const monthly = allDraws ? monthlyGapTrend(allDraws, n) : [];
      out.push({ n, count: counts[n], lastAgo: lastAgo[n], gapWindow: gapW, gapAll: gapA, monthlyGaps: monthly });
    }
    return out;
  }, [draws, allDraws]);

  const sorted = useMemo<Row[]>(() => {
    const asNum = (x: number | null) => (x === null ? Number.POSITIVE_INFINITY : x);
    const byLastAgoAsc = (a: Row, b: Row) => asNum(a.lastAgo) - asNum(b.lastAgo) || b.count - a.count || a.n - b.n;
    const byCountDesc = (a: Row, b: Row) => b.count - a.count || asNum(a.lastAgo) - asNum(b.lastAgo) || a.n - b.n;
    const byNumberAsc = (a: Row, b: Row) => a.n - b.n;
    const arr = rows.slice();
    switch (sortMode) {
      case "lastAgoAsc": return arr.sort(byLastAgoAsc);
      case "countDesc": return arr.sort(byCountDesc);
      case "numberAsc": return arr.sort(byNumberAsc);
      default: return arr;
    }
  }, [rows, sortMode]);

  const fmtAgo = (ago: number | null) => ago === null ? "—" : String(ago);
  const fmtGap = (gap: number | null) => gap === null ? "—" : gap.toFixed(2);

  return (
    <div style={{ position: "relative", background: "#fff", border: "1px solid #e0e0e0", borderRadius: 6 }}>
      {/* Small control bar */}
      <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "6px 8px", borderBottom: "1px solid #eee" }}>
        <label style={{ fontSize: 12, color: "#444" }}>
          Sort by:{" "}
          <select
            value={sortMode}
            onChange={(e) => setSortMode(e.target.value as SortMode)}
            style={{ marginLeft: 6, fontSize: 12 }}
            title="Change sorting of the table below"
          >
            <option value="lastAgoAsc">Last drawn (recent first)</option>
            <option value="countDesc">Count (high → low)</option>
            <option value="numberAsc">Number (1 → 45)</option>
          </select>
        </label>
      </div>

      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
        <thead>
          <tr style={{ background: "#f5f5f5" }}>
            <th style={thLeft}>#</th>
            <th style={thRight} title="Occurrences across mains+supp within the selected window">Count</th>
            <th
              style={thRight}
              title="How many draws ago this number last appeared (0 means it appeared in the most recent draw)"
            >
              Last drawn (ago)
            </th>
            <th style={thRight} title="Average gap in draws between hits across all history (All/H)">Gap (All/H)</th>
            <th style={thRight} title={`Average gap in draws between hits within ${historyScopeLabel}`}>Gap ({historyScopeLabel})</th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((r) => (
            <tr key={r.n} style={{ borderBottom: "1px solid #eee" }} onMouseEnter={() => setHoverRow(r.n)} onMouseLeave={() => setHoverRow(null)}>
              <td style={tdLeft}><b>{r.n}</b></td>
              <td style={tdRight}>{r.count}</td>
              <td style={tdRight}>{fmtAgo(r.lastAgo)}</td>
              <td style={tdRight}>{fmtGap(r.gapAll)}</td>
              <td style={tdRight}>{fmtGap(r.gapWindow)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {hoverRow !== null && (() => {
        const r = rows.find(rr => rr.n === hoverRow);
        if (!r) return null;
        return (
          <div style={{ position: "absolute", right: 12, top: 42, zIndex: 10, background: "#fff", border: "1px solid #ddd", boxShadow: "0 2px 10px rgba(0,0,0,0.08)", borderRadius: 6 }}>
            <HistogramTooltip data={r.monthlyGaps} />
          </div>
        );
      })()}
    </div>
  );
};

const thLeft: React.CSSProperties = { textAlign: "left", padding: "6px 8px", borderBottom: "2px solid #333" };
const thRight: React.CSSProperties = { textAlign: "right", padding: "6px 8px", borderBottom: "2px solid #333" };
const tdLeft: React.CSSProperties = { textAlign: "left", padding: "6px 8px" };
const tdRight: React.CSSProperties = { textAlign: "right", padding: "6px 8px" };
