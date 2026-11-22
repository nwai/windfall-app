import { describe, expect, it } from "vitest";
import { generateExhaustiveCombos } from "./exhaustiveGenerator";
import { generatePasteWeightedCandidates, parsePastedCandidateNumbers } from "./pasteWeightedCandidates";
import { buildCoreAndHedgePortfolio } from "./portfolioConcentration";
import { generateRwR45Candidates } from "./rwr45Candidates";
import { candidateOddEvenRatio } from "./oddEvenRatios";
import { seededRandom } from "./settingsTransparency";
import { normalizeTerminalDigitSelectionBoost, terminalDigitSelectionFactor } from "./terminalDigitSelectionBoost";

const on = { enabled: true, digits: [2] };
const off = { ...on, enabled: false };

describe("manual terminal digit selection", () => {
  it("normalizes saved picks, including zero, and stays neutral with the switch off", () => {
    const boost = normalizeTerminalDigitSelectionBoost({ enabled: true, digits: [2, 2, -1, 0, 10] });
    expect(boost.digits).toEqual([0, 2]);
    expect([2, 10, 12, 13, 42].map(number => terminalDigitSelectionFactor(number, boost))).toEqual([1.5, 1.5, 1.5, 1, 1.5]);
    expect(terminalDigitSelectionFactor(12, off)).toBe(1);
  });

  it("changes paste-weighted sampling, not its raw counts, source pool or exclusions", () => {
    const rows = "1,2,3,4,5,6\n11,12,13,14,15,16\n21,22,23,24,25,26";
    const run = (terminalDigitBoost = off) => generatePasteWeightedCandidates(rows, {
      candidateCount: 30, rng: seededRandom(937), constraints: { forcedNumbers: [1], excludedNumbers: [12] }, terminalDigitBoost,
    });
    const boosted = run(on), neutral = run();
    expect(boosted.counts).toEqual(neutral.counts);
    expect(boosted.candidates).not.toEqual(neutral.candidates);
    for (const row of boosted.candidates) {
      expect(row.main).toContain(1);
      expect(row.main).not.toContain(12);
      expect(row.main).not.toContain(32);
    }
  });

  it("favours selected endings in RwR45 while maintaining coverage and ratio rules", () => {
    const normal = generateRwR45Candidates(seededRandom(17));
    expect(generateRwR45Candidates(seededRandom(17), { terminalDigitBoost: off }).candidates).toEqual(normal.candidates);
    const runs = [false, true].map(enabled => Array.from({ length: 100 }, (_, i) => generateRwR45Candidates(seededRandom(i + 75), {
      terminalDigitBoost: { enabled, digits: [2] },
    })));
    const hits = (rows: typeof runs[number]) => rows.flatMap(run => run.candidates.flatMap(row => [...row.main, ...row.supp])).filter(n => n % 10 === 2).length;
    expect(hits(runs[1])).toBeGreaterThan(hits(runs[0]));
    expect(runs[1].every(run => new Set(run.candidates.flatMap(row => row.main)).size === 42)).toBe(true);
    const parity = generateRwR45Candidates(seededRandom(17), {
      terminalDigitBoost: on, oddEvenRatios: ["4:4"], forcedNumbers: [45], excludedNumbers: [12],
    });
    expect(parity.candidates).toHaveLength(7);
    expect(parity.candidates.every(row => new Set([...row.main, ...row.supp]).size === 8
      && row.main.includes(45) && ![...row.main, ...row.supp].includes(12) && candidateOddEvenRatio(row) === "4:4")).toBe(true);
    expect(parity.traceLines.join("\n")).toContain("selected endings [2]");
  });

  it("changes the capped exhaustive subset without changing combinations or the uncapped run", () => {
    const pool = [1, 2, 3, 4, 5, 6, 7, 8, 12, 22];
    const plain = generateExhaustiveCombos(pool, { cap: 30 });
    const boosted = generateExhaustiveCombos(pool, { cap: 30, terminalDigitBoost: on });
    expect(boosted.total).toBe(plain.total);
    expect(boosted.endingPriorityApplied).toBe(true);
    expect(boosted.combos).toHaveLength(30);
    expect(new Set(boosted.combos.map(row => JSON.stringify(row))).size).toBe(30);
    expect(boosted.combos.every(row => [2, 12, 22].every(n => [...row.main, ...row.supp].includes(n)))).toBe(true);
    expect(generateExhaustiveCombos(pool, { terminalDigitBoost: on })).toEqual(generateExhaustiveCombos(pool));
  });

  it("ranks distiller lines with the preference without inflating observed support", () => {
    const rows = parsePastedCandidateNumbers("1,2,3,4,5,6,12,22").rows;
    const original = buildCoreAndHedgePortfolio(rows);
    const boosted = buildCoreAndHedgePortfolio(rows, { terminalDigitBoost: on });
    expect(original.primaryCore).toEqual([1, 2, 3, 4, 5, 6]);
    expect(boosted.primaryCore).toEqual([1, 2, 3, 4, 12, 22]);
    expect(boosted.lines[0].rowCountSupport).toBe(6);
  });
});
