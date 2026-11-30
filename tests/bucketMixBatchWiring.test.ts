import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (relative: string) => readFileSync(resolve(process.cwd(), relative), "utf8");

describe("Bucket Mix Combinatorics Stage-path batch wiring", () => {
  const panel = read("src/components/MonthlyDrawsSummaryPanel.tsx");
  const app = read("src/App.tsx");

  it("offers the batch button in the Explorer with a live Stage-path row count", () => {
    expect(panel).toContain('data-testid="bucket-mix-batch-controls"');
    expect(panel).toContain("per Stage-path mix");
    expect(panel).toContain("selectStageMatchedMixes(sortedBucketMixRows)");
    expect(panel).toContain("onBatchGenerateBucketMixes?.({");
  });

  it("passes the active buckets and month label so the batch matches the visible state", () => {
    expect(panel).toContain("buckets: activeBucketSets");
    expect(panel).toContain("monthLabel: summary.effectiveMonthLabel");
    expect(panel).toContain("perMixTarget: bucketMixBatchPerMix");
  });

  it("disables the button while running and when no row has a Stage-path match", () => {
    expect(panel).toContain("const bucketMixBatchDisabled = !onBatchGenerateBucketMixes");
    expect(panel).toContain("stageMatchedBucketMixes.length === 0");
    expect(panel).toContain("No row currently has a Stage path match");
  });

  it("wires the panel to the App batch handler", () => {
    expect(app).toContain("onBatchGenerateBucketMixes={handleBatchGenerateBucketMixes}");
    expect(app).toContain("bucketMixBatchRunning={isBucketMixBatchRunning}");
    expect(app).toContain("bucketMixBatchMessage={bucketMixBatchMessage}");
  });

  it("generates each mix with the mix passed in, not through panel state", () => {
    expect(app).toContain("const monthlyOverride = { constraints: mix.counts, buckets: request.buckets };");
    expect(app).toContain("num: perMixTarget * Math.max(1, overgenFactor)");
    expect(app).toContain("dedupeCandidatesByMains(satisfying, perMixTarget)");
  });

  it("runs each mix in the generation worker and chains the next from its result", () => {
    expect(app).toContain("runGenerate(\n        args,");
    expect(app).toContain("runMix(mixIndex + 1);");
    expect(app).toContain("const runMix = (mixIndex: number) => {");
    // A failed mix must not stall the queue.
    expect(app).toContain("(error: string) => {");
  });

  it("builds worker args for the batch through the same builder the Generate button uses", () => {
    expect(app).toContain("const args = buildGenerationWorkerArgs({");
    expect(app).toContain("const workerArgs: GenerateWorkerArgs = buildGenerationWorkerArgs({");
    expect(app).toContain("knobs: effectiveGenerationKnobs,");
    // One definition of the folded-in knob toggles, shared by every path.
    expect(app.match(/const effectiveGenerationKnobs/g) ?? []).toHaveLength(1);
    expect(app).toContain("const effectiveKnobsForGen: Knobs = effectiveGenerationKnobs;");
  });

  it("shares one post-generation filter pipeline between the batch paths", () => {
    expect(app).toContain("const finishBatchGeneration = (");
    // Exactly two call sites: the synchronous batch and the worker-driven bucket mix batch.
    expect(app.match(/finishBatchGeneration\(/g) ?? []).toHaveLength(2);
    expect(app).toContain("return finishBatchGeneration(result, target, traceLabel, {");
    expect(app).toContain("const { processed } = finishBatchGeneration(result, perMixTarget, traceLabel, {");
  });

  it("shows progress and blocks the main Generate button while the batch runs", () => {
    expect(app).toContain("isGenerating={isGenerating || isBucketMixBatchRunning}");
    expect(app).toContain("setBucketMixBatchProgress({ completed: mixIndex, total: mixes.length });");
    expect(panel).toContain("`Generating ${bucketMixBatchProgress.completed + 1} of ${bucketMixBatchProgress.total}...`");
  });

  it("re-checks the mix counts before storing and appends through the shared kept-rows receiver", () => {
    expect(app).toContain("const satisfying = processed.filter((candidate) => meetsMonthlyBucketCounts(");
    expect(app).toContain("setKeptGeneratedCandidateRows((current) => [...current, ...collectedRows]);");
  });

  it("honours the mix in the monthly and MiAN post-filters instead of the stored payload", () => {
    expect(app).toContain("meetsMonthlyBucketCounts(nums, activeMonthlyOverride.buckets, activeMonthlyOverride.constraints)");
    expect(app).toContain("const ac = ctx.overrideMianCounts ?? effectiveMianCounts;");
    expect(app).toContain("const mianExcl = getMianHardExclusions(overrideMianCounts ?? undefined, request.buckets);");
  });

  it("states in the trace that the run did not read the Acceptance Needs panel", () => {
    expect(app).toContain("Acceptance Needs panel state was not used");
  });
});
