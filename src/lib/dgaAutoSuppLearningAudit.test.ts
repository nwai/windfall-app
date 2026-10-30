import { describe, expect, it } from "vitest";

import type { Draw } from "../types";
import {
  analyzeDgaAutoSuppLearningAudit,
  DGA_AUTO_SUPP_AUDIT_VERSION,
  DGA_AUTO_SUPP_RANDOM_EXACT_RATE,
  DGA_AUTO_SUPP_RANDOM_MEAN_HITS,
  boundedSuppAuditInterval,
  buildDgaAutoSuppCurrentComparison,
  evaluateDgaAutoSuppChallenger,
  DGA_AUTO_SUPP_SCREEN,
  type DgaAutoSuppAuditRecord,
} from "./dgaAutoSuppLearningAudit";
import { buildDgaSuppSuggestion } from "./dgaSuppSuggestion";

const scheduledDates = (count: number): string[] => {
  const dates: string[] = [];
  const cursor = new Date(2025, 0, 1);
  while (dates.length < count) {
    if ([1, 3, 5].includes(cursor.getDay())) {
      dates.push(`${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, "0")}-${String(cursor.getDate()).padStart(2, "0")}`);
    }
    cursor.setDate(cursor.getDate() + 1);
  }
  return dates;
};

const buildHistory = (count: number): Draw[] => scheduledDates(count).map((date, index) => {
  const numbers = Array.from({ length: 8 }, (_, offset) => ((index * 7 + offset * 5) % 45) + 1);
  const roleOffset = index % 8;
  const suppIndexes = new Set([roleOffset, (roleOffset + 3) % 8]);
  return {
    date,
    main: numbers.filter((_, numberIndex) => !suppIndexes.has(numberIndex)),
    supp: numbers.filter((_, numberIndex) => suppIndexes.has(numberIndex)),
  };
});

describe("analyzeDgaAutoSuppLearningAudit", () => {
  it("builds a versioned known-eight walk-forward replay", () => {
    const history = buildHistory(90);
    const selectedNumbers = [...history[history.length - 1].main, ...history[history.length - 1].supp];
    const result = analyzeDgaAutoSuppLearningAudit(history, {
      activeWindowSize: 13,
      selectedNumbers,
    });

    expect(result.modelVersion).toBe(DGA_AUTO_SUPP_AUDIT_VERSION);
    expect(result.records).toHaveLength(66);
    expect(result.records[0].trainingDraws).toBe(24);
    expect(result.records.at(-1)?.activeWindowDraws).toBe(13);
    expect(result.summaries.map((row) => row.model)).toEqual(["champion", "role-rate", "pair-blend"]);
    expect(result.currentPairs).toHaveLength(3);
    expect(result.currentPairs.every((row) => row.pair.length === 2)).toBe(true);
  });

  it("forms the final target recommendations before seeing its supplementary roles", () => {
    const history = buildHistory(90);
    const first = analyzeDgaAutoSuppLearningAudit(history, { activeWindowSize: 26 });
    const modified = history.map((draw) => ({ ...draw, main: [...draw.main], supp: [...draw.supp] }));
    const final = modified[modified.length - 1];
    const sameEight = [...final.main, ...final.supp];
    final.main = sameEight.slice(2);
    final.supp = sameEight.slice(0, 2);

    const second = analyzeDgaAutoSuppLearningAudit(modified, { activeWindowSize: 26 });
    const firstFinal = first.records.at(-1);
    const secondFinal = second.records.at(-1);

    expect(secondFinal?.champion.pair).toEqual(firstFinal?.champion.pair);
    expect(secondFinal?.roleRate.pair).toEqual(firstFinal?.roleRate.pair);
    expect(secondFinal?.pairBlend.pair).toEqual(firstFinal?.pairBlend.pair);
    expect(secondFinal?.gateStatusBeforeDraw).toBe(firstFinal?.gateStatusBeforeDraw);
  });

  it("keeps promotion unavailable before sixty paired target draws", () => {
    const result = analyzeDgaAutoSuppLearningAudit(buildHistory(70), { activeWindowSize: 13 });

    expect(result.records).toHaveLength(46);
    expect(result.currentMethodGate.status).toBe("insufficient");
    expect(result.gates.every((gate) => gate.status === "insufficient")).toBe(true);
    expect(result.selectedModel).toBe("champion");
  });

  it("uses the exact random known-eight role baselines", () => {
    expect(DGA_AUTO_SUPP_RANDOM_MEAN_HITS).toBe(0.5);
    expect(DGA_AUTO_SUPP_RANDOM_EXACT_RATE).toBeCloseTo(1 / 28, 12);
  });

  it("excludes off-schedule rows from the audit history", () => {
    const history = buildHistory(70);
    history.push({ date: "2026-01-04", main: [1, 2, 3, 4, 5, 6], supp: [7, 8] });
    const result = analyzeDgaAutoSuppLearningAudit(history, { activeWindowSize: 13 });

    expect(result.validHistoryDraws).toBe(70);
    expect(result.excludedHistoryRows).toBeGreaterThanOrEqual(1);
  });
  it("uses the actual custom WFMQYH rows for current comparison, including an empty scope", () => {
    const history=buildHistory(90), active=history.slice(3,16), selected=[...history[89].main,...history[89].supp];
    const current=buildDgaAutoSuppCurrentComparison(history,active,selected);
    expect(current.scopeValid).toBe(true);
    expect(current.activeDates).toEqual(active.map(draw=>draw.date));
    expect(current.pairs.find(row=>row.model==="champion")?.pair).toEqual(buildDgaSuppSuggestion(selected,active,history)?.supp);
    expect(buildDgaAutoSuppCurrentComparison(history,[],selected).pairs.find(row=>row.model==="champion")?.pair).toEqual(buildDgaSuppSuggestion(selected,[],history)?.supp);
    const altered=active.map((draw,index)=>index ? draw : {...draw,supp:[44,45]});
    expect(buildDgaAutoSuppCurrentComparison(history,altered,selected).scopeValid).toBe(false);
    expect(buildDgaAutoSuppCurrentComparison(history,altered,selected).pairs).toEqual([]);
    expect(buildDgaAutoSuppCurrentComparison(history.slice().reverse(),active,selected).scopeValid).toBe(false);
  });
  it("reports a zero-length replay honestly and does not let live selections alter historical scores", () => {
    const history=buildHistory(90), first=analyzeDgaAutoSuppLearningAudit(history,{activeWindowSize:0,selectedNumbers:[1,2,3,4,5,6,7,8]});
    const second=analyzeDgaAutoSuppLearningAudit(history,{activeWindowSize:0,selectedNumbers:[11,12,13,14,15,16,17,18]});
    expect(first.activeWindowSize).toBe(0);
    expect(first.records.every(record=>record.activeWindowDraws===0)).toBe(true);
    expect(first.records).toEqual(second.records);
    expect(first.gates).toEqual(second.gates);
  });
  it("spends at most the declared error budget over repeated looks and five comparisons", () => {
    let total=0;
    for(let n=1;n<=10000;n++) total+=DGA_AUTO_SUPP_SCREEN.alpha/(n*(n+1));
    expect(total).toBeLessThan(DGA_AUTO_SUPP_SCREEN.alpha);
    expect(boundedSuppAuditInterval([0],-2,2)).toBeNull();
    expect(boundedSuppAuditInterval(Array(500).fill(0.5),-0.5,1.5)![0]).toBeGreaterThan(0);
    expect(()=>boundedSuppAuditInterval([0,3],-2,2)).toThrow(/bounds/);
  });
  it("does not clear a challenger merely for beating a weak current method while its random comparison is uncertain", () => {
    // Score fixtures exercise gate arithmetic only; these are not historical draw results.
    const records: DgaAutoSuppAuditRecord[]=Array.from({length:3000},(_,i)=> {
      const hits=i<108 ? 2 : i<1398 ? 1 : 0;
      const outcome=(hits:number)=>({pair:[1,2] as [number,number],hits,exact:hits===2,actualPairRank:1});
      return {targetDate:new Date(Date.UTC(2020,0,1+i)).toISOString().slice(0,10),trainingDraws:24+i,activeWindowDraws:13,actualSupp:[1,2],
        champion:outcome(0),roleRate:outcome(hits),pairBlend:outcome(hits),policyModelBeforeDraw:"champion",policyHits:0,gateStatusBeforeDraw:"retain-champion"};
    });
    const weak=evaluateDgaAutoSuppChallenger(records,"role-rate");
    expect(weak.pairedDifferenceCi![0]).toBeGreaterThan(0);
    expect(weak.averageDifferenceFromRandom).toBeGreaterThan(0);
    expect(weak.differenceFromRandomCi![0]).toBeLessThan(0);
    expect(weak.status).toBe("watch-challenger");
    const strong=records.map(record=>({...record,roleRate:{...record.roleRate,hits:2,exact:true}}));
    expect(evaluateDgaAutoSuppChallenger(strong,"role-rate").status).toBe("promote-challenger");
  });
});
