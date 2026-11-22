import { Draw } from '../types';
import { parseCSVorJSON } from "../parseCSVorJSON";

const fallbackCsvModules = import.meta.glob("../windfall_history_lottolyzer.csv", {
  eager: true,
  import: "default",
  query: "?raw",
}) as Record<string, string>;

function bundledFallbackCsvText(): string {
  return fallbackCsvModules["../windfall_history_lottolyzer.csv"] ?? "";
}

export type FetchDrawsParams = {
  apiUrl: string;
  minValidDraws: number;
  numMains: number;
  mainMin: number;
  mainMax: number;
  setHistory: (history: Draw[]) => void;
  setTrace: React.Dispatch<React.SetStateAction<string[]>>;
  setHighlights: React.Dispatch<React.SetStateAction<any[]>>;
  rng: (
    n: number,
    min: number,
    max: number,
    exclude?: number[],
    pool?: number[]
  ) => number[];
  strictValidateDraws: (draws: Draw[]) => Draw[];
  /**
   * Draws currently held by the app. A successful API fetch is merged into the
   * real (non-simulated) rows already held instead of replacing them, because
   * the public endpoint only returns the most recent draws.
   */
  currentHistory?: Draw[];
};

/** Calendar day (YYYY-MM-DD) for ISO or M/D/YY style dates; "" when unparseable. */
export function normalizeDrawDay(s: string): string {
  if (!s) return "";
  const iso = /^(\d{4}-\d{2}-\d{2})/.exec(s);
  if (iso) return iso[1];
  const t = parseCsvDateToEpoch(s);
  if (!t) return "";
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

const sameNumbers = (a: number[], b: number[]) =>
  a.length === b.length && a.slice().sort((x, y) => x - y).every((v, i) => v === b.slice().sort((x, y) => x - y)[i]);

/**
 * Merge freshly fetched real draws into existing real draws (one draw per day).
 * Existing rows win on a same-day conflict and the conflict is reported, so a
 * fetch can never silently rewrite history the user already holds.
 */
export function mergeRealDraws(existing: Draw[], incoming: Draw[]): { merged: Draw[]; added: number; conflicts: string[] } {
  const byDay = new Map<string, Draw>();
  const undated: Draw[] = [];
  for (const d of existing) {
    if (d.isSimulated) continue;
    const day = normalizeDrawDay(d.date);
    if (!day) undated.push(d);
    else if (!byDay.has(day)) byDay.set(day, d);
  }
  let added = 0;
  const conflicts: string[] = [];
  for (const d of incoming) {
    const day = normalizeDrawDay(d.date);
    if (!day) continue;
    const prior = byDay.get(day);
    if (!prior) {
      byDay.set(day, d);
      added += 1;
    } else if (!sameNumbers(prior.main, d.main) || !sameNumbers(prior.supp, d.supp)) {
      conflicts.push(day);
    }
  }
  const merged = Array.from(byDay.entries())
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
    .map(([, d]) => d);
  return { merged: [...undated, ...merged], added, conflicts };
}

export function buildDemoDrawHistory(
  count: number,
  numMains: number,
  mainMin: number,
  mainMax: number,
  rng: FetchDrawsParams["rng"],
  now: number = Date.now()
): Draw[] {
  const rows: Draw[] = [];
  for (let i = 0; i < count; i++) {
    const main = rng(numMains, mainMin, mainMax);
    const supp = rng(2, mainMin, mainMax, main);
    rows.push({
      main,
      supp,
      date: new Date(now - (count - 1 - i) * 86400 * 1000).toISOString().slice(0, 10),
      isSimulated: true,
    });
  }
  return rows;
}

// Local date parser tolerant to ISO and M/D/YY formats
function parseCsvDateToEpoch(s: string): number {
  if (!s) return 0;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const [y, m, d] = s.split("-").map(Number);
    return new Date(y, m - 1, d).getTime();
    }
  const parts = s.split("/").map((x) => x.trim());
  if (parts.length >= 3) {
    const m = Number(parts[0]);
    const d = Number(parts[1]);
    let y = Number(parts[2]);
    if (y < 100) y = 2000 + y;
    return new Date(y, m - 1, d).getTime();
  }
  const t = Date.parse(s);
  return Number.isNaN(t) ? 0 : t;
}

export function loadCsvFallbackDraws(strictValidateDraws: (draws: Draw[]) => Draw[]): Draw[] {
  try {
    const fallbackCSV = bundledFallbackCsvText();
    if (!fallbackCSV || typeof fallbackCSV !== "string") return [];
    const rows = parseCSVorJSON(fallbackCSV) as { date: string; main: number[]; supp: number[] }[];
    const mapped: Draw[] = rows
      .filter((r) => Array.isArray(r.main) && Array.isArray(r.supp) && r.date !== "")
      .map((r) => ({ date: r.date, main: r.main.map(Number), supp: r.supp.map(Number) }));
    const valid = strictValidateDraws(mapped);
    return valid.slice().sort((a, b) => parseCsvDateToEpoch(a.date) - parseCsvDateToEpoch(b.date));
  } catch {
    return [];
  }
}

function tryLoadCsvFallback(strictValidateDraws: (draws: Draw[]) => Draw[], setTrace: FetchDrawsParams["setTrace"], setHighlights: FetchDrawsParams["setHighlights"], setHistory: FetchDrawsParams["setHistory"], minValidDraws: number): boolean {
  try {
    const ordered = loadCsvFallbackDraws(strictValidateDraws);
    if (ordered.length === 0) return false;
    setHistory(ordered);
    setHighlights([]);
    setTrace((t) => [...t, `[TRACE] Loaded ${ordered.length} draws from bundled CSV fallback.`]);
    if (ordered.length < minValidDraws) {
      setTrace((t) => [...t, `[TRACE] CSV fallback draws < minValidDraws (${minValidDraws}). Proceeding anyway.`]);
    }
    return true;
  } catch (e) {
    setTrace((t) => [...t, `[TRACE] Failed to load CSV fallback: ${String(e)}`]);
    return false;
  }
}

/**
 * Fetch draw history from the remote endpoint; falls back to the bundled CSV.
 * It never generates simulated draws: if no real source is available it reports
 * an error and leaves the current history untouched. Simulated demo rows are only
 * created by an explicit user action in the UI.
 */
export async function fetchDraws({
  apiUrl,
  minValidDraws,
  numMains,
  mainMin,
  mainMax,
  setHistory,
  setTrace,
  setHighlights,
  rng,
  strictValidateDraws,
  currentHistory,
}: FetchDrawsParams) {
  setTrace(t => [...t, "[TRACE] Fetching draws from primary public endpoint..."]);
  try {
    const res = await fetch(apiUrl, { headers: { "User-Agent": "Mozilla/5.0", Accept: "application/json" } });
    if (!res.ok) throw new Error(`Non-200 response (${res.status})`);
    const data = await res.json();

    const draws: Draw[] = (data?.DrawResults || [])
      .filter((d: any) => d.ProductId === "WeekdayWindfall")
      .map((d: any) => ({ main: d.PrimaryNumbers, supp: d.SecondaryNumbers, date: d.DrawDate }));

    const validDraws = strictValidateDraws(draws);

    if (draws.length !== validDraws.length) {
      setTrace(t => [...t, `[TRACE] Warning: ${draws.length - validDraws.length} invalid draws discarded.`]);
    }

    if (validDraws.length >= minValidDraws) {
      const newestFirst = new Date(validDraws[0].date) > new Date(validDraws[validDraws.length - 1].date);
      const ordered = newestFirst ? validDraws.slice().reverse() : validDraws.slice();
      const { merged, added, conflicts } = mergeRealDraws(currentHistory ?? [], ordered);
      setHistory(merged);
      setHighlights([]);
      setTrace(t => [
        ...t,
        `[TRACE] Got ${validDraws.length} valid draws from API; ${added} new draw(s) merged into ${merged.length} total real draws.`,
        ...(conflicts.length
          ? [`[TRACE] Warning: API numbers differ from existing history on ${conflicts.length} date(s) (${conflicts.slice(0, 5).join(", ")}${conflicts.length > 5 ? ", ..." : ""}). Existing rows were kept; verify against the official results.`]
          : []),
      ]);
      return;
    }

    setTrace(t => [...t, `[TRACE] Fewer than ${minValidDraws} valid draws from API; attempting CSV fallback...`]);
    const ok = tryLoadCsvFallback(strictValidateDraws, setTrace, setHighlights, setHistory, minValidDraws);
    if (ok) return;
  } catch (e) {
    setTrace(t => [...t, `[TRACE] Error fetching draws: ${String(e)}. Attempting CSV fallback...`]);
    const ok = tryLoadCsvFallback(strictValidateDraws, setTrace, setHighlights, setHistory, minValidDraws);
    if (ok) return;
  }

  // No real source was available. Do NOT invent data: leave the history as it is.
  setTrace(t => [...t, "[TRACE] ERROR: no real draw history source was available (API and bundled CSV both failed). History left unchanged; no simulated draws were generated. Import a verified CSV/JSON instead."]);
}
