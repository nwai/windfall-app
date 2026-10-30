import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Draw } from "../types";
import { parseCSVorJSON } from "../parseCSVorJSON";
import { portfolioIsoDate, preparePortfolioHistory } from "./evidencePortfolio";
import { compositionRowsMatch, freezePredictorComposition, previewPredictorComposition, predictorCompositionTargets, predictorCompositionSlots, type PredictorCompositionInput } from "./predictorComposition";
import { buildWindfallPredictor, isWindfallPredictorSnapshot, scoreWindfallPredictor } from "./windfallPredictor";
import { createWindfallPredictorEntry, auditSavedWindfallPredictors } from "./windfallPredictorJournal";
import { parsePredictionJournalBackup, serializePredictionJournalBackup, scorePredictionJournalEntry } from "./predictionJournal";

// The actual CSV supplies evidence; the target result is withheld throughout construction.
const recorded = preparePortfolioHistory(parseCSVorJSON(readFileSync("src/windfall_history_lottolyzer.csv", "utf8")) as Draw[]).draws;
const history = recorded.filter(draw => portfolioIsoDate(draw.date) < "2026-10-19");
const base = { history, targetDate: "2026-10-19", now: "2026-10-16T01:00:00Z", seed: 17 };
const fiveShapeInput = (): PredictorCompositionInput => ({ history, ratios: [], linked: false,
  shapes: { enabled: true, allocationBasis: "equal", selectedShapes: ["2+2+1+1+1+1", "3+1+1+1+1+1", "2+2+2+1+1", "3+2+1+1+1", "2+1+1+1+1+1+1"], shapeOptions: [] },
  runs: { enabled: false, mode: "allocation", selectedRuns: [], runOptions: [] } });

describe("Predictor opt-in composition planning", () => {
  it("recommends the first jointly feasible count with representation, not the sum of category counts", () => {
    const input = fiveShapeInput(), plan = previewPredictorComposition(input, [], []);
    expect(plan.four.feasible).toBe(true); expect(plan.four.omitted).toHaveLength(1);
    expect(plan.suggested?.count).toBe(5); expect(plan.suggested?.omitted).toEqual([]);
    expect(Object.values(plan.suggested!.targets.shapes)).toEqual([1,1,1,1,1]);
    expect(input.shapes.shapeOptions).toEqual([]);
  });
  it("rebuilds real counts instead of trusting supplied counts, while preserving manual zero observations", () => {
    const input = fiveShapeInput(); input.history = history.slice(-3);
    input.shapes.shapeOptions = [{shape:"4+4",count:999,percent:100}];
    const frozen = freezePredictorComposition(input);
    expect(frozen.shapes.shapeOptions.reduce((sum, row) => sum + row.count, 0)).toBe(3);
    expect(frozen.shapes.shapeOptions.every(row => row.count <= 3)).toBe(true);
    expect(frozen.sourceDates).toHaveLength(3);
    const manual = {...input, shapes:{...input.shapes,selectedShapes:["5+3"]}};
    expect(freezePredictorComposition(manual).shapes.shapeOptions.find(row => row.shape === "5+3")?.count).toBe(0);
    expect(() => freezePredictorComposition({...manual,shapes:{...manual.shapes,allocationBasis:"history"}})).toThrow(/no real WFMQYH observations/);
  });
  it("reports conflicts and the 40-game bound without dropping rules or fabricating candidates", () => {
    const input = fiveShapeInput();
    const plan = previewPredictorComposition(input, [1,2,3,4,5,6,7,8], []);
    expect(plan.four.feasible).toBe(false); expect(plan.suggested).toBeNull();
    expect(plan.four.error).toContain("no constraints were relaxed");
    expect(() => previewPredictorComposition(input,[1],[1])).toThrow(/conflicts/);
  });
  it("retains independent history shares and exact maximal run requirements in the joint plan", () => {
    const input = fiveShapeInput();
    input.shapes.selectedShapes = input.shapes.selectedShapes.slice(0,2);
    input.ratios = ["4:4","5:3"];
    input.runs = { enabled:true,mode:"allocation",allocationBasis:"equal",selectedRuns:["0-1-2","4-5-6"],runOptions:[] };
    const plan = previewPredictorComposition(input,[2],[45]);
    const count = plan.suggested!.count;
    const receipt = buildWindfallPredictor({...base,forced:[2],excluded:[45],composition:{input,gameCount:count,countChoice:count===4?"four":"suggested"}});
    expect(isWindfallPredictorSnapshot(receipt)).toBe(true);
    for (const rows of [receipt.games,receipt.controls]) {
      expect(compositionRowsMatch(rows,receipt.composition!)).toBe(true);
      rows.forEach(row => { expect([...row.main,...row.supp]).toContain(2); expect([...row.main,...row.supp]).not.toContain(45); });
      expect(rows.every(row => row.terminalRunQuota)).toBe(true);
    }
  }, 20000);
  it("varies joint shape/run pairings by seed without changing any marginal quota", () => {
    const input = fiveShapeInput(); input.shapes.selectedShapes = input.shapes.selectedShapes.slice(0,2);
    input.runs = {enabled:true,mode:"allocation",allocationBasis:"equal",selectedRuns:["0-1-2","4-5-6"],runOptions:[]};
    const settings = freezePredictorComposition(input), signatures = new Set<string>();
    const plan = (seed:number) => predictorCompositionSlots(settings,4,[2],[45],seed);
    expect(plan(1)).toEqual(plan(1));
    for (let seed = 1; seed <= 12; seed++) {
      const allocated = plan(seed), shapes: Record<string,number> = {}, runs: Record<string,number> = {};
      const pairs = allocated.slots.map(slot => {
        const shape = slot.vectors[0].counts.filter(Boolean).sort((a,b)=>b-a).join("+");
        expect(slot.vectors.every(vector => vector.counts.filter(Boolean).sort((a,b)=>b-a).join("+") === shape)).toBe(true);
        shapes[shape] = (shapes[shape]??0)+1; runs[slot.run!] = (runs[slot.run!]??0)+1;
        return `${shape}|${slot.run}`;
      });
      expect(shapes).toEqual(allocated.targets.shapes); expect(runs).toEqual(allocated.targets.runs);
      signatures.add(pairs.sort().join(";"));
    }
    expect(signatures.size).toBeGreaterThan(1);
    expect(() => predictorCompositionSlots(settings,4,[2],[2],1)).toThrow(/conflicts/);
    expect(() => plan(-1)).toThrow(/seed/);
  });
});

describe("Predictor variable-sized receipts and matched controls", () => {
  const input = fiveShapeInput();
  const snapshot = buildWindfallPredictor({...base,composition:{input,gameCount:5,countChoice:"suggested"}});
  it("requires explicit count acceptance, is reproducible and verifies both sides against the same quotas", () => {
    expect(snapshot.games).toHaveLength(5); expect(snapshot.controls).toHaveLength(5);
    expect(snapshot.composition?.targets).toEqual(predictorCompositionTargets(snapshot.composition!.settings,5));
    expect(snapshot.version).toBe("WP-3"); expect(snapshot.composition?.allocationPolicy).toBe("seeded-joint-1");
    expect(buildWindfallPredictor({...base,composition:{input,gameCount:5,countChoice:"suggested"}})).toEqual(snapshot);
    expect(buildWindfallPredictor(base).games).toHaveLength(4);
    expect(() => buildWindfallPredictor({...base,composition:{input,gameCount:5,countChoice:"four"}})).toThrow(/confirmed/);
    expect(() => buildWindfallPredictor({...base,composition:{input,gameCount:41,countChoice:"suggested"}})).toThrow(/confirmed/);
  });
  it("blocks future or altered composition evidence, not merely future training outcomes", () => {
    expect(() => buildWindfallPredictor({...base,composition:{input:{...input,history:recorded},gameCount:5,countChoice:"suggested"}})).toThrow(/pre-target/);
    const changed = history.map((draw,index)=>index ? draw : {...draw,main:[1,2,3,4,5,6],supp:[7,8]});
    expect(() => buildWindfallPredictor({...base,composition:{input:{...input,history:changed},gameCount:5,countChoice:"suggested"}})).toThrow(/pre-target/);
  });
  it("rejects changed counts, targets, one-sided constraints and malformed backup receipts", () => {
    expect(isWindfallPredictorSnapshot({...snapshot,gameCount:6})).toBe(false);
    const bad = structuredClone(snapshot); bad.composition!.targets.shapes[Object.keys(bad.composition!.targets.shapes)[0]]++;
    expect(isWindfallPredictorSnapshot(bad)).toBe(false);
    const changed = structuredClone(snapshot); changed.controls[0] = {...changed.controls[1]};
    expect(isWindfallPredictorSnapshot(changed)).toBe(false);
    expect(isWindfallPredictorSnapshot({...snapshot,composition:{}})).toBe(false);
    const altered = structuredClone(snapshot);
    altered.composition!.settings.shapes.shapeOptions[0].count++;
    expect(scoreWindfallPredictor(altered,recorded).historyMatches).toBe(false);
  });
  it("preserves old four-game receipts and round-trips the new count and evidence through the journal", () => {
    const legacy = {...buildWindfallPredictor(base),version:"WP-1" as const}; delete legacy.gameCount; delete legacy.auditTiming;
    expect(isWindfallPredictorSnapshot(legacy)).toBe(true);
    const entries = [createWindfallPredictorEntry(snapshot,true,base.now),createWindfallPredictorEntry(legacy,true,"2026-10-16T02:00:00Z")];
    const imported = parsePredictionJournalBackup(serializePredictionJournalBackup(entries));
    expect(imported.rejectedCount).toBe(0); expect(imported.entries.map(entry=>entry.windfallPredictor)).toEqual([snapshot,legacy]);
    const score = scorePredictionJournalEntry(entries[0],recorded);
    expect(score.scores).toHaveLength(5);
    const audit = auditSavedWindfallPredictors(entries,recorded);
    expect(audit.rows).toHaveLength(1); expect(audit.rows[0].gameCount).toBe(5);
    expect(audit.meanMainHits).toBeGreaterThanOrEqual(0); expect(audit.meanMainHits).toBeLessThanOrEqual(6);
    expect(audit.groups[0].key).toContain("5 games");
  });
});
