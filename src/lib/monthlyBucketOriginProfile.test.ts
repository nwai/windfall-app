import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Draw } from "../types";
import { parseCSVorJSON } from "../parseCSVorJSON";
import { countScheduledDrawsInMonth, datePartsToIso, parseDrawDateParts } from "./planningDrawContext";
import { analyzeMonthlyBucketOriginProfile, matchesMonthlyOriginMix, monthlyOriginGenerationError, monthlyOriginSnapshot, originCountsToConstraints, resolveMonthlyOriginPlanning } from "./monthlyBucketOriginProfile";
import { MONTHLY_BUCKET_KEYS } from "./monthlyDrawSummary";
import { analyzeGenerationPreflight } from "./generationPreflight";
import { generateRwR45Candidates } from "./rwr45Candidates";
import { seededRandom } from "./settingsTransparency";

const history = parseCSVorJSON(readFileSync("src/windfall_history_lottolyzer.csv", "utf8")) as Draw[];
const throughOct26 = history.filter(draw => datePartsToIso(parseDrawDateParts(draw.date)!) < "2026-10-28");
const target = (date = "2026-10-26") => ({ targetDrawDate: date, targetMonthLabel: date.slice(0, 7),
  targetDrawOrdinal: countScheduledDrawsInMonth(date.slice(0, 7), parseDrawDateParts(date)!.day), targetMonthExpectedDrawCount: countScheduledDrawsInMonth(date.slice(0, 7)) });
const result = () => analyzeMonthlyBucketOriginProfile(history, target());

describe("Monthly Bucket Origin Profile from real history", () => {
  it("keeps the default calendar guard but permits a truthful next-unrecorded configuration experiment", () => {
    const before = JSON.stringify(throughOct26), calendarTarget = target("2026-10-30");
    const calendar = resolveMonthlyOriginPlanning(throughOct26, calendarTarget);
    expect(calendar.mode).toBe("calendar"); expect(calendar.target).toEqual(calendarTarget);
    expect(monthlyOriginGenerationError(analyzeMonthlyBucketOriginProfile(throughOct26, calendar.target), calendar)).toContain("2026-10-28");
    const experiment = resolveMonthlyOriginPlanning(throughOct26, calendarTarget, "afterHistory");
    expect(experiment.target).toEqual(target("2026-10-28"));
    expect(experiment.latestLoadedDrawDate).toBe("2026-10-26");
    expect(experiment.calendarTarget).toEqual(calendarTarget);
    const profile = analyzeMonthlyBucketOriginProfile(throughOct26, experiment.target);
    expect(monthlyOriginGenerationError(profile, experiment)).toBeUndefined();
    const snapshot = monthlyOriginSnapshot(profile, true, experiment);
    expect(snapshot.planning).toMatchObject({ mode: "afterHistory", configurationExperiment: true, calendarTarget });
    expect(monthlyOriginSnapshot(profile, false, experiment).planning?.configurationExperiment).toBe(false);
    expect(snapshot.target.targetDrawOrdinal).toBe(12);
    expect(analyzeGenerationPreflight({ mode: "standard", requested: 4, forcedNumbers: [], excludedNumbers: [],
      monthly: { counts: originCountsToConstraints(profile.targetRow!.recipe.counts), buckets: profile.currentBuckets },
      monthlyOriginError: monthlyOriginGenerationError(profile, experiment) }).blockers).toEqual([]);
    expect(JSON.stringify(throughOct26)).toBe(before);
  });

  it("never fills earlier gaps or falls back silently when the experiment has no valid history", () => {
    const calendarTarget = target("2026-10-30");
    const gapped = throughOct26.filter(draw => draw.date !== "10/2/26");
    const planning = resolveMonthlyOriginPlanning(gapped, calendarTarget, "afterHistory");
    expect(monthlyOriginGenerationError(analyzeMonthlyBucketOriginProfile(gapped, planning.target), planning)).toContain("2026-10-02");
    const empty = resolveMonthlyOriginPlanning([], calendarTarget, "afterHistory");
    expect(empty.latestLoadedDrawDate).toBeNull(); expect(empty.error).toContain("load at least one valid real");
    expect(monthlyOriginGenerationError(analyzeMonthlyBucketOriginProfile([], empty.target), empty)).toBe(empty.error);
  });

  it("advances the experiment only when a real eligible result is loaded, including month boundaries", () => {
    const prior = history.filter(draw => {
      const parts = parseDrawDateParts(draw.date)!;
      return `${parts.year}-${String(parts.month).padStart(2, "0")}-${String(parts.day).padStart(2, "0")}` <= "2026-10-21";
    });
    const calendarTarget = target("2026-10-30");
    const first = resolveMonthlyOriginPlanning(prior, calendarTarget, "afterHistory");
    expect(first.target.targetDrawDate).toBe("2026-10-23");
    const actual = history.find(draw => draw.date === "10/23/26")!;
    expect(resolveMonthlyOriginPlanning([...prior, { ...actual, isSimulated: true }], calendarTarget, "afterHistory").target).toEqual(first.target);
    expect(resolveMonthlyOriginPlanning([...prior, actual], calendarTarget, "afterHistory").target.targetDrawDate).toBe("2026-10-26");
    const june = history.filter(draw => {
      const parts = parseDrawDateParts(draw.date)!;
      return `${parts.year}-${String(parts.month).padStart(2, "0")}-${String(parts.day).padStart(2, "0")}` <= "2026-06-29";
    });
    expect(resolveMonthlyOriginPlanning(june, target("2026-07-03"), "afterHistory").target).toEqual(target("2026-07-01"));
  });
  it("reproduces the investigated 13D and 14D D2 samples and excludes unfinished/opening months", () => {
    const profile = result();
    expect(profile.source.completedMonths).toHaveLength(28);
    expect(profile.source.excludedOpeningMonths).toEqual(["2024-05"]);
    expect(profile.source.incompleteMonths).toEqual(["2026-10"]);
    const a = profile.rows.find(row => row.ordinal === 2 && row.length === 13)!;
    const b = profile.rows.find(row => row.ordinal === 2 && row.length === 14)!;
    expect(a.trials).toBe(19); expect(b.trials).toBe(5);
    expect(a.originMean[0]).toBeCloseTo(6.263157894736842);
    expect(a.originMean[1]).toBeCloseTo(1.736842105263158);
    expect(b.originMean.slice(0, 2)).toEqual([6.2, 1.8]);
    expect(a.recipe.counts).toEqual([6, 2, 0, 0, 0, 0, 0, 0, 0]);
    expect(a.recipe.occurrences).toBe(8); expect(b.recipe.occurrences).toBe(2);
    expect(profile.targetRow?.ordinal).toBe(11);
  });

  it("conserves all 8 origin picks and 45 after-draw states without fractional generation slots", () => {
    const before = JSON.stringify(history), profile = result();
    for (const row of profile.rows) {
      expect(row.originMean.reduce((a, b) => a + b, 0)).toBeCloseTo(8);
      expect(row.afterMean.reduce((a, b) => a + b, 0)).toBeCloseTo(45);
      expect(row.recipe.counts.every(Number.isInteger)).toBe(true);
      expect(row.recipe.counts.reduce((a, b) => a + b, 0)).toBe(8);
      expect(row.mixes).toContainEqual(row.recipe);
      expect(row.mixes.reduce((sum, mix) => sum + mix.occurrences, 0)).toBe(row.trials);
      const distance = (mix: { counts: number[] }) => mix.counts.reduce((sum, n, i) => sum + (n - row.originMean[i]) ** 2, 0);
      expect(distance(row.recipe)).toBeCloseTo(Math.min(...row.mixes.map(distance)));
    }
    expect(JSON.stringify(history)).toBe(before);
  });

  it("rebuilds identical prior evidence when later real results are present and has no silent cohort fallback", () => {
    const context = target("2026-09-04");
    const prior = history.filter(draw => {
      const parts = parseDrawDateParts(draw.date)!;
      return `${parts.year}-${String(parts.month).padStart(2, "0")}-${String(parts.day).padStart(2, "0")}` < context.targetDrawDate;
    });
    const full = analyzeMonthlyBucketOriginProfile(history, context), truncated = analyzeMonthlyBucketOriginProfile(prior, context);
    expect(full.rows).toEqual(truncated.rows);
    expect(full.currentBuckets).toEqual(truncated.currentBuckets);
    const noD14 = analyzeMonthlyBucketOriginProfile(history, target("2026-07-31"), 13);
    expect(noD14.targetRow).toBeNull();
    expect(monthlyOriginGenerationError(noD14)).toContain("No fallback mix");
    const allD14 = analyzeMonthlyBucketOriginProfile(history, target("2026-07-31"), "all");
    expect(monthlyOriginSnapshot(allD14, false).sourceMonths).toHaveLength(allD14.targetRow!.trials);
  });

  it("excludes simulated, duplicate, conflicting, malformed, off-schedule and incomplete-month evidence", () => {
    const profile = result();
    const junk: Draw[] = [history[0], { ...history[1], isSimulated: true }, { ...history[2], date: "2026-10-24" }, { ...history[3], main: [1] }];
    const checked = analyzeMonthlyBucketOriginProfile([...history, ...junk], target());
    expect(checked.rows).toEqual(profile.rows);
    expect(checked.source.invalidRows).toBeGreaterThanOrEqual(2);
    expect(checked.source.duplicateRows).toBe(1); expect(checked.source.simulatedRows).toBe(1);
    const gapped = analyzeMonthlyBucketOriginProfile(history.filter(draw => draw.date !== "6/14/24"), target());
    expect(gapped.source.completedMonths).toHaveLength(27); expect(gapped.source.incompleteMonths).toContain("2024-06");
    const conflict = analyzeMonthlyBucketOriginProfile([...history, { ...history[0], date: "6/14/24" }], target());
    expect(conflict.source.completedMonths).toHaveLength(27);
    expect(conflict.source.invalidRows).toBe(2);
    const missingPrefix = analyzeMonthlyBucketOriginProfile(history.filter(draw => draw.date !== "10/2/26"), target());
    expect(missingPrefix.currentBuckets).toBeNull();
    expect(monthlyOriginGenerationError(missingPrefix)).toContain("every earlier scheduled result");
    expect(monthlyOriginGenerationError(missingPrefix)).toContain("2026-10-02");
    expect(analyzeMonthlyBucketOriginProfile([], target()).rows).toEqual([]);
    expect(() => analyzeMonthlyBucketOriginProfile(history, { ...target(), targetDrawOrdinal: 2 })).toThrow("consistent scheduled target");
  });

  it("honors exact whole mixes in RwR45 and blocks conflicting forced picks and missing evidence", () => {
    const profile = analyzeMonthlyBucketOriginProfile(history, target("2026-10-05"));
    const counts = originCountsToConstraints(profile.targetRow!.recipe.counts), buckets = profile.currentBuckets!;
    const generated = generateRwR45Candidates(seededRandom(7), { monthlyAcceptanceNeeds: { constraints: counts, buckets } });
    expect(generated.candidates).toHaveLength(7);
    expect(generated.candidates.every(row => matchesMonthlyOriginMix(profile, [...row.main, ...row.supp]))).toBe(true);
    const forced = [...buckets.times1].slice(0, 3);
    expect(analyzeGenerationPreflight({ mode: "standard", requested: 4, forcedNumbers: forced, excludedNumbers: [], monthly: { counts, buckets } }).blockers.length).toBeGreaterThan(0);
    expect(analyzeGenerationPreflight({ mode: "rwr45", requested: 7, forcedNumbers: [], excludedNumbers: [], monthlyOriginError: "No observed mix" }).blockers[0].target).toBe("monthlyOrigin");
    expect(matchesMonthlyOriginMix(profile, Array(8).fill(1))).toBe(false);
    expect(MONTHLY_BUCKET_KEYS.reduce((sum, key) => sum + counts[key], 0)).toBe(8);
    expect(monthlyOriginSnapshot(profile, false).enabled).toBe(false);
    expect(monthlyOriginSnapshot(profile, true).wholeMix).toEqual(profile.targetRow!.recipe.counts);
  });
});
