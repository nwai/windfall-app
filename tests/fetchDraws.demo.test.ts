import { describe, expect, it } from "vitest";
import { buildDemoDrawHistory } from "../src/lib/fetchDraws";

describe("buildDemoDrawHistory", () => {
  it("marks fallback rows as simulated and prevents main/supp overlap", () => {
    const rng = (n: number, min: number, max: number, exclude: number[] = []) => {
      const values: number[] = [];
      for (let x = min; x <= max && values.length < n; x += 1) {
        if (!exclude.includes(x)) values.push(x);
      }
      return values;
    };

    const rows = buildDemoDrawHistory(3, 6, 1, 45, rng, Date.UTC(2026, 0, 3));

    expect(rows).toHaveLength(3);
    for (const row of rows) {
      expect(row.isSimulated).toBe(true);
      expect(row.main).toHaveLength(6);
      expect(row.supp).toHaveLength(2);
      expect(new Set([...row.main, ...row.supp]).size).toBe(8);
    }
  });
});

import { vi } from "vitest";
import { fetchDraws, mergeRealDraws, normalizeDrawDay } from "../src/lib/fetchDraws";

describe("fetchDraws never invents history", () => {
  it("leaves history untouched and reports an error when no real source is available", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    const setHistory = vi.fn();
    const traces: string[] = [];
    await fetchDraws({
      apiUrl: "http://example.invalid",
      minValidDraws: 45,
      numMains: 6,
      mainMin: 1,
      mainMax: 45,
      setHistory,
      setTrace: (u: any) => { traces.splice(0, traces.length, ...(typeof u === "function" ? u(traces) : u)); },
      setHighlights: vi.fn(),
      rng: () => [1, 2, 3, 4, 5, 6],
      strictValidateDraws: () => [], // nothing validates -> bundled CSV yields no rows either
    });
    vi.unstubAllGlobals();
    expect(setHistory).not.toHaveBeenCalled();
    expect(traces.join("\n")).toContain("no simulated draws were generated");
  });
});

describe("mergeRealDraws", () => {
  const d = (date: string, main: number[], supp: number[], isSimulated?: boolean) => ({ date, main, supp, isSimulated });
  it("normalises ISO and M/D/YY dates to the same day", () => {
    expect(normalizeDrawDay("2024-05-01T00:00:00")).toBe("2024-05-01");
    expect(normalizeDrawDay("5/1/24")).toBe("2024-05-01");
  });
  it("keeps existing rows, adds new days, drops simulated rows and reports conflicts", () => {
    const existing = [d("5/1/24", [1, 2, 3, 4, 5, 6], [7, 8]), d("2024-05-03", [9, 10, 11, 12, 13, 14], [15, 16]), d("2024-01-01", [1, 2, 3, 4, 5, 6], [7, 8], true)];
    const incoming = [d("2024-05-01T00:00:00", [6, 5, 4, 3, 2, 1], [8, 7]), d("2024-05-03T00:00:00", [1, 2, 3, 4, 5, 6], [7, 8]), d("2024-05-06T00:00:00", [20, 21, 22, 23, 24, 25], [26, 27])];
    const { merged, added, conflicts } = mergeRealDraws(existing, incoming);
    expect(added).toBe(1);
    expect(conflicts).toEqual(["2024-05-03"]);
    expect(merged.map((x) => normalizeDrawDay(x.date))).toEqual(["2024-05-01", "2024-05-03", "2024-05-06"]);
    expect(merged.some((x) => x.isSimulated)).toBe(false);
  });
});
