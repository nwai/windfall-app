import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const readAppSource = () => readFileSync(resolve(process.cwd(), "src/App.tsx"), "utf8");
const readDgaVisualizerSource = () => readFileSync(resolve(process.cwd(), "src/components/DGAVisualizer.tsx"), "utf8");
const readDgaNumberStripsSource = () => readFileSync(resolve(process.cwd(), "src/components/DGANumberStrips.tsx"), "utf8");

describe("DGA heatmap simulation strip wiring", () => {
  it("uses the shared user-selected numbers in every DGA user selection strip", () => {
    const appSource = readAppSource();
    const heatmapStart = appSource.indexOf('title="DGA heatmap"');
    const gridStart = appSource.indexOf('title="DGA grid"');

    expect(heatmapStart).toBeGreaterThanOrEqual(0);
    expect(gridStart).toBeGreaterThan(heatmapStart);

    const heatmapBlock = appSource.slice(heatmapStart, gridStart);
    const gridBlock = appSource.slice(gridStart, appSource.indexOf("<DGAMonthlyBucketStateGrid", gridStart));
    const monthlyBucketBlock = appSource.slice(appSource.indexOf("<DGAMonthlyBucketStateGrid", gridStart), appSource.indexOf("</CollapsibleSection>", gridStart));
    const handlerStart = appSource.indexOf("const handleDgaStripChange");
    const handlerBlock = appSource.slice(handlerStart, appSource.indexOf("}, [", handlerStart));

    expect(heatmapBlock).toContain("simulation strip");
    expect(heatmapBlock).toContain("<DGASimulateStrip");
    expect(heatmapBlock).toContain("selectedNumbers={dgaStripSelectedNumbers}");
    expect(heatmapBlock).toContain("scoringNumberDiagnostics={dgaScoringNumberDiagnostics}");
    expect(heatmapBlock).toContain("suppSuggestion={dgaSuppSuggestion}");
    expect(heatmapBlock).toContain("onChange={handleDgaStripChange}");
    expect(heatmapBlock).not.toContain("<UserExclusionsStrip");
    expect(gridBlock).toContain("selectedNumbers={dgaStripSelectedNumbers}");
    expect(gridBlock).toContain("scoringNumberDiagnostics={dgaScoringNumberDiagnostics}");
    expect(gridBlock).toContain("suppSuggestion={dgaSuppSuggestion}");
    expect(gridBlock).toContain("onChange={handleDgaStripChange}");
    expect(monthlyBucketBlock).toContain("selectedNumbers={dgaStripSelectedNumbers}");
    expect(handlerBlock).toContain("setUserSelectedNumbers(sorted);");
    expect(handlerBlock).toContain("const simulationNumbers = sorted.slice(0, 8);");
    expect(handlerBlock).toContain("setSimulatedDraw(buildDgaStripSimulationDraw(simulationNumbers));");
  });

  it("exposes Scoring System Numbers diagnostic ranks through hover and accessibility text", () => {
    const appSource = readAppSource();
    const stripSource = readDgaNumberStripsSource();
    const rankMapStart = appSource.indexOf("const dgaScoringNumberDiagnostics = useMemo");

    expect(rankMapStart).toBeGreaterThanOrEqual(0);
    expect(appSource.slice(rankMapStart, appSource.indexOf("const drawHistoryProvenance", rankMapStart))).toContain("scoringGenerationProfile.numberScores");
    expect(stripSource).toContain("Numbers diagnostic rank #");
    expect(stripSource).toContain("diagnostic support, not probability");
    expect(stripSource).not.toContain("#{diagnostic.rank}");
    expect(stripSource).toContain("Numbers diagnostic rank ${diagnostic.rank} of 45");
  });

  it("can mirror DGA strip selections into the latest draw ±1/±2 constraint builder", () => {
    const appSource = readAppSource();
    const gridStart = appSource.indexOf('title="DGA grid"');
    const monthlyGridStart = appSource.indexOf("<DGAMonthlyBucketStateGrid", gridStart);
    const gridBlock = appSource.slice(gridStart, monthlyGridStart);

    expect(appSource).toContain("mirrorDgaStripToPreviousNeighbour");
    expect(appSource).toContain("applyDgaStripMirrorToPreviousNeighbour");
    expect(appSource).toContain("setPreviousNeighbourConstraintNumbers(");
    expect(appSource).toContain("dgaStripInvalidPreviousNeighbourTargets");
    expect(gridBlock).toContain("Mirror strip to ±1/±2 builder");
    expect(gridBlock).toContain("aria-pressed={mirrorDgaStripToPreviousNeighbour}");
    expect(gridBlock).toContain("only valid latest-draw ±1/±2 targets");
    expect(gridBlock).toContain("Invalid for this builder:");
  });

  it("keeps the mirror bridge visible above the DGA grid and places constellation before monthly bucket state", () => {
    const appSource = readAppSource();
    const gridStart = appSource.indexOf('title="DGA grid"');
    const monthlyGridStart = appSource.indexOf("<DGAMonthlyBucketStateGrid", gridStart);
    const gridBlock = appSource.slice(gridStart, monthlyGridStart);
    const mirrorStart = gridBlock.indexOf("windfall-dga-mirror-control");
    const visualizerStart = gridBlock.indexOf("<DGAVisualizer");
    const constellationStart = appSource.indexOf('title="DGA constellation diagnostic"', gridStart);

    expect(mirrorStart).toBeGreaterThanOrEqual(0);
    expect(visualizerStart).toBeGreaterThan(mirrorStart);
    expect(gridBlock).toContain('controlsPosition="above"');
    expect(gridBlock).toContain("gridSidecar={");
    expect(constellationStart).toBeGreaterThan(gridStart);
    expect(monthlyGridStart).toBeGreaterThan(constellationStart);
  });

  it("keeps the DGA geometry tools inside a closed disclosure by default", () => {
    const source = readDgaVisualizerSource();
    const toolsStart = source.indexOf('title="DGA tools"');
    const aimStart = source.indexOf("Aim helper:", toolsStart);
    const exportStart = source.indexOf("Export / Import Configuration", toolsStart);
    const sidecarStart = source.indexOf("windfall-dga-visualizer-grid-row", toolsStart);

    expect(toolsStart).toBeGreaterThanOrEqual(0);
    expect(exportStart).toBeGreaterThan(toolsStart);
    expect(sidecarStart).toBeGreaterThan(exportStart);
    expect(source.slice(toolsStart, aimStart)).toContain("defaultExpanded={false}");
    expect(source.slice(toolsStart, exportStart)).toContain("Manual Diamond (West & North points)");
    expect(source.slice(toolsStart, exportStart)).toContain("Center from diamond:");
    expect(source.slice(toolsStart, exportStart)).toContain("Advanced (optional): Slope, Bias, Thickness");
  });

  it("updates DGA simulation from shared user selections regardless of which strip changed them", () => {
    const appSource = readAppSource();
    const keyStart = appSource.indexOf("const dgaStripSelectedKey = useMemo");
    const refreshStart = appSource.indexOf("lastDgaStripSimulationRefreshKeyRef.current = dgaStripSimulationRefreshKey;", keyStart);
    const effectStart = appSource.indexOf("const simulationNumbers = dgaStripSelectedNumbers.slice(0, 8);", refreshStart);
    const effectBlock = appSource.slice(effectStart, appSource.indexOf("}, [", effectStart));

    expect(keyStart).toBeGreaterThanOrEqual(0);
    expect(refreshStart).toBeGreaterThan(keyStart);
    expect(effectStart).toBeGreaterThan(refreshStart);
    expect(effectBlock).not.toContain('if (simSource !== "dga-strip") return;');
    expect(effectBlock).toContain("activeSimulatedDgaSelectionKey === dgaStripSelectedKey");
    expect(effectBlock).toContain("activeSimulatedDgaRoleKey === desiredDgaStripSimulationRoleKey");
    expect(effectBlock).toContain("const simulationNumbers = dgaStripSelectedNumbers.slice(0, 8);");
    expect(effectBlock).toContain("setSimulatedDraw(null);");
    expect(effectBlock).toContain("setSimSource(\"none\");");
    expect(effectBlock).toContain("setSimulatedDraw(buildDgaStripSimulationDraw(simulationNumbers));");
    expect(appSource).toContain("const dgaSuppSuggestion = useMemo");
    expect(appSource).toContain("buildDgaSuppSuggestion(dgaStripSelectedNumbers, realFilteredHistory, realHistory)");
    expect(appSource).toContain("desiredDgaStripSimulationRoleKey");
  });

  it("aligns heatmap strip rows to the heatmap canvas row gutter", () => {
    const appSource = readAppSource();
    const heatmapStart = appSource.indexOf('title="DGA heatmap"');
    const gridStart = appSource.indexOf('title="DGA grid"');
    const heatmapBlock = appSource.slice(heatmapStart, gridStart);

    expect(appSource).toContain("const DGA_HEATMAP_GUTTER = 15");
    expect(heatmapBlock).toContain("gutter={DGA_HEATMAP_GUTTER}");
    expect(heatmapBlock).toContain("topOffsetPx={DGA_HEATMAP_GUTTER}");
    expect(heatmapBlock).toContain("includeHeaderSpacer={false}");
  });

  it("adds a mock next-draw column to the Temperature heatmap from shared strip selections", () => {
    const appSource = readAppSource();
    const heatmapStart = appSource.indexOf('title="DGA heatmap"');
    const gridStart = appSource.indexOf('title="DGA grid"');
    const heatmapBlock = appSource.slice(heatmapStart, gridStart);

    expect(appSource).toContain("blank Next column for DGA strip mockups");
    expect(heatmapBlock).toContain("showNextDrawColumn={!isMonthlyBucketHeatmapView}");
    expect(heatmapBlock).toContain("nextDrawNumbers={!isMonthlyBucketHeatmapView ? dgaStripSelectedNumbers : []}");
  });

  it("separates heatmap hover labels from the monthly heatmap spark-line toggle", () => {
    const appSource = readAppSource();
    const heatmapStart = appSource.indexOf('title="DGA heatmap"');
    const gridStart = appSource.indexOf('title="DGA grid"');
    const heatmapBlock = appSource.slice(heatmapStart, gridStart);

    expect(appSource).toContain("showHeatmapHoverLabels");
    expect(heatmapBlock).toContain("Hover labels:");
    expect(heatmapBlock).toContain("checked={showHeatmapHoverLabels}");
    expect(heatmapBlock).toContain("showHoverLabel={showHeatmapHoverLabels}");
    expect(heatmapBlock).toContain("Heatmap hover spark-line:");
    expect(heatmapBlock).toContain("showHoverSparkline={!isMonthlyBucketHeatmapView || showMbsHoverSparkline}");
  });

  it("aligns the main DGA grid strip to the table header without adding row drift", () => {
    const appSource = readAppSource();
    const gridStart = appSource.indexOf('title="DGA grid"');
    const monthlyGridStart = appSource.indexOf("<DGAMonthlyBucketStateGrid", gridStart);
    const gridBlock = appSource.slice(gridStart, monthlyGridStart);

    expect(gridBlock).toContain("<DGASimulateStrip");
    expect(gridBlock).toContain("cellSize={DGA_CELL_SIZE}");
    expect(gridBlock).toContain("topOffsetPx={0}");
    const visualizerCss = readFileSync(resolve(process.cwd(), "src/components/DGAVisualizer.css"), "utf8");
    expect(visualizerCss).toContain("padding-top: var(--wf-dga-header-height)");
    expect(gridBlock).toContain("includeHeaderSpacer={false}");
  });

  it("keeps the DGA return Back button directly above the complete grid and selection strip", () => {
    const appSource = readAppSource();
    const gridStart = appSource.indexOf('title="DGA grid"');
    const visualizerStart = appSource.indexOf("<DGAVisualizer", gridStart);
    const visualizerEnd = appSource.indexOf("</InlineCollapsibleCard>", visualizerStart);
    const visualizerBlock = appSource.slice(visualizerStart, visualizerEnd);

    expect(gridStart).toBeGreaterThanOrEqual(0);
    expect(visualizerStart).toBeGreaterThan(gridStart);
    expect(visualizerEnd).toBeGreaterThan(visualizerStart);
    // The return control has a permanent slot above the grid: it is disabled rather than absent
    // when there is nowhere to return from, so a missing button can never be confused with a
    // lost scroll position. It used to be rendered only while armed.
    expect(visualizerBlock).not.toContain("gridToolbar={simScrollOriginY !== null");
    expect(visualizerBlock).toContain("disabled={simScrollOriginY === null}");
    expect(visualizerBlock).toContain("Armed when you Simulate in DGA");
    expect(visualizerBlock).toContain("Nothing to return from yet");
    expect(visualizerBlock).toContain("scrollBackToOrigin");
    expect(visualizerBlock).toContain("↑ Back");

    // And the return clamps to the page as it stands, since it can be shorter than when the
    // position was recorded.
    expect(appSource).toContain("Math.max(0, document.documentElement.scrollHeight - window.innerHeight)");
    expect(appSource).toContain("Math.min(simScrollOriginY, maxTop)");

    const visualizerSource = readDgaVisualizerSource();
    expect(visualizerSource).toContain('{gridToolbar ? <div data-testid="dga-grid-toolbar"');
    expect(visualizerSource.indexOf("{gridToolbar ?")).toBeGreaterThan(visualizerSource.indexOf('<DgaRowShadingControls'));
    expect(visualizerSource.indexOf("{gridToolbar ?")).toBeGreaterThan(visualizerSource.indexOf('aria-label="DGA column inspection"'));
    expect(visualizerSource.indexOf("{gridToolbar ?")).toBeLessThan(visualizerSource.indexOf("{renderGridWithSidecar()}"));
  });
});
