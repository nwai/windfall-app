import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildPredictionCaptureBatch, clonePredictionCaptureBatch, parsePredictionCaptureRows,
} from "../src/lib/predictionCapture";

const APP_SOURCE = readFileSync(join(process.cwd(), "src/App.tsx"), "utf8");
const DRAFT_SOURCE = readFileSync(join(process.cwd(), "src/components/PredictionJournalGamesDraft.tsx"), "utf8");

const numberSources = [
  { label: "Number Trends", numbers: [7, 19] },
  { label: "Drought-break shortlist", numbers: [41] },
];
const rows = (text: string) => parsePredictionCaptureRows(text, { playedOnly: true });

describe("recording which panel held each number of a saved line", () => {
  it("stamps the record onto each saved line, counting that line's numbers only", () => {
    const batch = buildPredictionCaptureBatch({
      externalRows: rows("7, 19, 23, 31, 41, 44\n2, 3, 5, 8, 13, 21"),
      includeAnalyticalForecasts: false, numberSources, now: "2026-12-01T00:00:00.000Z",
    });

    const first = batch.games.find((game) => game.numbers.includes(7))!;
    expect(first.numberSources?.labelCounts).toEqual({ "Number Trends": 2, "Drought-break shortlist": 1 });
    expect(first.numberSources?.unattributedNumbers).toEqual([23, 31, 44]);

    // The second line shares none of the held numbers, so it gets no labels rather than the
    // first line's.
    const second = batch.games.find((game) => game.numbers.includes(13))!;
    expect(second.numberSources?.labelCounts).toEqual({});
    expect(second.numberSources?.unattributedNumbers).toEqual([2, 3, 5, 8, 13, 21]);
  });

  it("writes no record at all when no panel list was supplied", () => {
    const batch = buildPredictionCaptureBatch({
      externalRows: rows("7, 19, 23, 31, 41, 44"), includeAnalyticalForecasts: false,
      now: "2026-12-01T00:00:00.000Z",
    });
    // Absent and empty mean different things: absent is "not known", empty would claim no panel
    // held anything, which would be a statement this call cannot make.
    expect(batch.games[0].numberSources).toBeUndefined();
    expect("numberSources" in batch.games[0]).toBe(false);
  });

  it("recomputes a stored record's counts, so an edited backup cannot overstate a source", () => {
    const batch = buildPredictionCaptureBatch({
      externalRows: rows("7, 19, 23, 31, 41, 44"), includeAnalyticalForecasts: false,
      numberSources, now: "2026-12-01T00:00:00.000Z",
    });
    const tampered = JSON.parse(JSON.stringify(batch)) as typeof batch;
    tampered.games[0].numberSources!.labelCounts = { "Number Trends": 99 };
    tampered.games[0].numberSources!.unattributedNumbers = [];

    const restored = clonePredictionCaptureBatch(tampered)!;
    expect(restored.games[0].numberSources?.labelCounts).toEqual({
      "Number Trends": 2, "Drought-break shortlist": 1,
    });
    expect(restored.games[0].numberSources?.unattributedNumbers).toEqual([23, 31, 44]);
  });

  it("keeps a reopened line's original record instead of restamping it with today's panels", () => {
    // This is the honesty case. Re-opening a journal entry rebuilds the batch from the text, so
    // without the carry-over the record would silently become a record of today.
    const draft = DRAFT_SOURCE.slice(
      DRAFT_SOURCE.indexOf("result.games = result.games.map(game => {"),
      DRAFT_SOURCE.indexOf("return <div"),
    );
    expect(draft).toContain("if (saved.numberSources) next.numberSources = saved.numberSources;");
    expect(draft).toContain("else delete next.numberSources;");
    expect(draft).toContain("not restamp it with whatever the panels happen to hold today");
  });

  it("feeds the panels that hold numbers, and not the strip the line is assembled on", () => {
    const list = APP_SOURCE.slice(
      APP_SOURCE.indexOf("const lineNumberSources"),
      APP_SOURCE.indexOf("const handleLineReset"),
    );
    expect(list).toContain("forcedInclusionSources");
    expect(list).toContain("source.numbers.length > 0");
    // Counting the strip would attribute every number to it and leave nothing unattributed.
    expect(list).not.toContain("dgaStripSelectedNumbers");
    expect(list).not.toContain("userSelectedNumbers");

    // Both places a line can be saved from get the same list.
    expect(APP_SOURCE).toContain("lineNumberSources={lineNumberSources}");
    expect(APP_SOURCE.match(/lineNumberSources=\{lineNumberSources\}/g)).toHaveLength(2);
  });
});
