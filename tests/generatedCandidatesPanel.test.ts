import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";

import {
  formatGeneratedCandidatePlayCost,
  GeneratedCandidatesPanel,
  type GeneratedCandidatesPanelProps,
} from "../src/components/candidates/GeneratedCandidatesPanel";
import type { CandidateSet } from "../src/types";
import type { PreviousNeighbourAtlasEvidenceSnapshot } from "../src/lib/previousNeighbourAtlasEvidence";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function buildProps(overrides: Partial<GeneratedCandidatesPanelProps> = {}): GeneratedCandidatesPanelProps {
  return {
    onGenerate: vi.fn(),
    candidates: [],
    numCandidates: 25,
    setNumCandidates: vi.fn(),
    userSelectedNumbers: [3, 12],
    setUserSelectedNumbers: vi.fn(),
    onSelectCandidate: vi.fn(),
    selectedCandidateIdx: -1,
    mostRecentDraw: null,
    manualSimSelected: [],
    setManualSimSelected: vi.fn(),
    batchSize: 100,
    setBatchSize: vi.fn(),
    onRunBatch: vi.fn(),
    batchFreq: [],
    batchSessionRuns: 10,
    setBatchSessionRuns: vi.fn(),
    onRunBatchSession: vi.fn(),
    ...overrides,
  };
}

function buildCandidate(index: number): CandidateSet {
  const numbers = Array.from({ length: 8 }, (_, offset) => ((index * 8 + offset) % 45) + 1);
  return {
    main: numbers.slice(0, 6),
    supp: numbers.slice(6, 8),
    finalCompositeAdj: index / 1000,
  };
}

const neighbourAtlasEvidence: PreviousNeighbourAtlasEvidenceSnapshot = {
  version: 1,
  observeOnly: true,
  historySource: "baseline",
  historySourceLabel: "Baseline history",
  scope: "mains-plus-supps",
  lookbackDraws: 1,
  transitionCount: 30,
  validDraws: 31,
  excludedTargetDraws: 0,
  excludedTargetMonthLabels: [],
  targetDrawOrdinal: 4,
  targetMonthExpectedDrawCount: 13,
  overall: { averageUniqueHits: 2, averageExpectedUniqueHits: 1.8, averageDirectionalHits: 2.2, lift: 1.11 },
  composition: { oddLift: null, evenLift: null, oneDigitLift: null, twoDigitLift: null },
  ordinalEvidence: null,
  currentCloud: {
    sourceDateLabel: "9/28/26",
    sourceNumbers: [2, 10],
    targetNumbers: [1, 3, 8, 9, 11, 12],
    ambiguousTargetNumbers: [1],
    targetCount: 6,
    oddTargetCount: 4,
    evenTargetCount: 2,
    oneDigitTargetCount: 4,
    twoDigitTargetCount: 2,
    numbers: [
      { number: 1, directions: ["-1", "+1"], ambiguous: true },
      { number: 3, directions: ["+1"], ambiguous: false },
      { number: 8, directions: ["-2"], ambiguous: false },
      { number: 9, directions: ["-1"], ambiguous: false },
      { number: 11, directions: ["+1"], ambiguous: false },
      { number: 12, directions: ["+2"], ambiguous: false },
    ],
  },
  warnings: [],
};

describe("GeneratedCandidatesPanel", () => {
  it("shows the shared monthly target controls even when a calendar gap blocks Generate", () => {
    const html = renderToStaticMarkup(React.createElement(GeneratedCandidatesPanel, buildProps({
      monthlyOriginPlanningControls: React.createElement("div", { "data-testid": "origin-target-choice" }, "Profile target: calendar or after loaded history"),
      generationPreflight: { mode: "standard", eligibleCount: 45, forcedNumbers: [], notices: [], blockers: [{ target: "monthlyOrigin", message: "Missing earlier real result" }] },
      onReviewGenerationConflict: vi.fn(),
    })));
    expect(html).toContain("origin-target-choice");
    expect(html).toContain("Missing earlier real result");
    expect(html).toMatch(/disabled=""[^>]*>Generate<\/button>/);
  });
  it("disables main Generate for known conflicts and exposes the owning rule", () => {
    const html = renderToStaticMarkup(React.createElement(GeneratedCandidatesPanel, buildProps({
      generationPreflight: { mode: "standard", eligibleCount: 45, forcedNumbers: [7,17], notices: [],
        blockers: [{ target: "endingDigits", message: "Two forced 7-endings exceed maximum 1." }] },
      onReviewGenerationConflict: vi.fn(),
    })));
    const view = new DOMParser().parseFromString(html, "text/html");
    const generate = Array.from(view.querySelectorAll("button")).find((button) => button.textContent === "Generate");
    expect(generate?.disabled).toBe(true);
    expect(view.querySelector('[aria-label="Pre-generation conflict summary"]')?.textContent).toContain("Needs attention");
    expect(view.querySelector('[role="alert"]')?.textContent).toContain("Two forced 7-endings");
  });
  it("keeps Manual Prize Check independent of generation exclusions", async () => {
    const setManualSimSelected = vi.fn();
    const container = document.createElement("div");
    const root = createRoot(container);
    try {
      await act(async () => root.render(React.createElement(GeneratedCandidatesPanel, buildProps({
        excludedNumbers: [28], manualSimSelected: [28], setManualSimSelected,
      }))));
      const manualHeading = Array.from(container.querySelectorAll("div"))
        .find((element) => element.textContent === "Manual Prize Check (select up to 8; first 6 main, next 2 supp)");
      expect(manualHeading).toBeDefined();
      const manual = manualHeading!.parentElement!.parentElement!;
      const checkbox = Array.from(manual.querySelectorAll("label"))
        .find((element) => element.textContent?.trim() === "28")?.querySelector("input") as HTMLInputElement;
      expect(checkbox.checked).toBe(true);
      expect(checkbox.disabled).toBe(false);
      expect(setManualSimSelected).not.toHaveBeenCalled();
      await act(async () => checkbox.click());
      expect(setManualSimSelected).toHaveBeenCalled();
    } finally {
      await act(async () => root.unmount());
    }
  });
  const monthlyBucketSets = (buckets: Partial<Record<
    "undrawn" | "times1" | "times2" | "times3" | "times4" | "times5" | "times6" | "times7" | "times8",
    number[]
  >>) => ({
    undrawn: new Set(buckets.undrawn ?? []),
    times1: new Set(buckets.times1 ?? []),
    times2: new Set(buckets.times2 ?? []),
    times3: new Set(buckets.times3 ?? []),
    times4: new Set(buckets.times4 ?? []),
    times5: new Set(buckets.times5 ?? []),
    times6: new Set(buckets.times6 ?? []),
    times7: new Set(buckets.times7 ?? []),
    times8: new Set(buckets.times8 ?? []),
  });

  it("renders the compact user selected numbers strip above the generator output", () => {
    const html = renderToStaticMarkup(
      React.createElement(GeneratedCandidatesPanel, buildProps()),
    );
    const document = new DOMParser().parseFromString(html, "text/html");
    const strip = document.querySelector('[data-testid="generated-user-selected-strip"]');

    expect(strip).not.toBeNull();
    expect(strip?.textContent).toContain("User selected numbers");
    expect(strip?.textContent).toContain("2 selected");
    expect(strip?.querySelectorAll('[aria-label^="Toggle user selected number"]').length).toBe(45);
    expect(strip?.querySelector('[aria-label="Toggle user selected number 3"]')?.getAttribute("aria-pressed")).toBe("true");
    expect(strip?.querySelector('[aria-label="Toggle user selected number 4"]')?.getAttribute("aria-pressed")).toBe("false");
  });

  it("places the live selected shape and runs before forced inclusions without adding forced-only numbers", () => {
    const props = buildProps({ userSelectedNumbers: [2, 12, 7, 17, 21, 33, 34, 40], forcedNumbers: [8, 9] });
    const html = renderToStaticMarkup(React.createElement(GeneratedCandidatesPanel, props));
    const view = new DOMParser().parseFromString(html, "text/html");
    const strip = view.querySelector('[data-testid="generated-user-selected-strip"]')!;
    const composition = strip.querySelector('[data-testid="selected-terminal-composition"]')!;
    const forced = strip.querySelector('[data-testid="forced-inclusion-summary"]')!;
    expect(composition.querySelector('[data-testid="selected-terminal-shape"]')?.textContent).toBe("2+2+1+1+1+1");
    expect(composition.querySelector('[data-testid="selected-terminal-runs"]')?.textContent).toBe("0-1-2-3-4");
    expect(composition.getAttribute("aria-live")).toBe("polite");
    expect(composition.compareDocumentPosition(forced) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(composition.querySelectorAll("input, select")).toHaveLength(0);
    expect(props.setUserSelectedNumbers).not.toHaveBeenCalled();
  });

  it("uses only normalized non-excluded selections and supports separate wraparound runs", () => {
    const html = renderToStaticMarkup(React.createElement(GeneratedCandidatesPanel, buildProps({
      userSelectedNumbers: [8, 9, 10, 21, 23, 24, 25, 33, 31, 31, 0, 46], excludedNumbers: [33],
    })));
    const view = new DOMParser().parseFromString(html, "text/html");
    expect(view.querySelector('[data-testid="selected-terminal-shape"]')?.textContent).toBe("2+1+1+1+1+1+1");
    expect(view.querySelector('[data-testid="selected-terminal-runs"]')?.textContent).toBe("3-4-5 · 8-9-0-1");
    expect(view.querySelector('[data-testid="selected-terminal-composition"]')?.textContent).not.toContain("3-4 ·");
  });

  it("offers separate default-off selected-shape and selected-run rules without changing selected numbers", async () => {
    const container = document.createElement("div"); document.body.appendChild(container);
    const root = createRoot(container), onShape = vi.fn(), onRuns = vi.fn(), setNumbers = vi.fn();
    try {
      await act(async () => root.render(React.createElement(GeneratedCandidatesPanel, buildProps({
        userSelectedNumbers: [2, 12, 7, 17, 21, 33, 34, 40], setUserSelectedNumbers: setNumbers,
        onUseSelectedTerminalShapeChange: onShape, onUseSelectedTerminalRunsChange: onRuns,
        selectedTerminalStatus: "Off · current generation behavior unchanged.",
      }))));
      const shape = container.querySelector('[aria-label="Use selected terminal shape as a generation rule"]') as HTMLInputElement;
      const runs = container.querySelector('[aria-label="Use selected terminal runs as a generation rule"]') as HTMLInputElement;
      expect(shape.checked).toBe(false); expect(runs.checked).toBe(false);
      await act(async () => shape.click()); expect(onShape).toHaveBeenCalledWith(true); expect(onRuns).not.toHaveBeenCalled();
      await act(async () => runs.click()); expect(onRuns).toHaveBeenCalledWith(true); expect(setNumbers).not.toHaveBeenCalled();
    } finally { await act(async () => root.unmount()); container.remove(); }
  });

  it("shows selected-template status and prevents toggling its rules during generation", () => {
    const html = renderToStaticMarkup(React.createElement(GeneratedCandidatesPanel, buildProps({
      useSelectedTerminalShape: true, useSelectedTerminalRuns: true, isGenerating: true,
      onUseSelectedTerminalShapeChange: vi.fn(), onUseSelectedTerminalRunsChange: vi.fn(),
      selectedTerminalStatus: "Selected terminal rules need exactly 8 checked, non-excluded numbers; currently 2.",
    })));
    const view = new DOMParser().parseFromString(html, "text/html");
    const section = view.querySelector('[data-testid="selected-terminal-composition"]')!;
    expect(section.textContent).toContain("currently 2");
    expect(section.querySelectorAll('input[type="checkbox"]:checked:disabled')).toHaveLength(2);
    expect(section.id).toBe("generated-selected-terminal-rules");
  });

  it.each([
    { numbers: [], shape: "—", runs: "—" },
    { numbers: [1, 11], shape: "2", runs: "None" },
    { numbers: [2, 12, 7, 17, 21, 33], shape: "2+2+1+1", runs: "1-2-3" },
    { numbers: [2, 12, 7, 17, 21, 33, 34, 40, 42], shape: "3+2+1+1+1+1", runs: "0-1-2-3-4" },
  ])("shows honest composition for $numbers selections", ({ numbers, shape, runs }) => {
    const view = new DOMParser().parseFromString(renderToStaticMarkup(
      React.createElement(GeneratedCandidatesPanel, buildProps({ userSelectedNumbers: numbers })),
    ), "text/html");
    expect(view.querySelector('[data-testid="selected-terminal-shape"]')?.textContent).toBe(shape);
    expect(view.querySelector('[data-testid="selected-terminal-runs"]')?.textContent).toBe(runs);
  });

  it("recalculates when the selection changes locally or from another panel, and clears immediately", async () => {
    const container = document.createElement("div"); document.body.appendChild(container);
    const root = createRoot(container);
    let replaceSelection: React.Dispatch<React.SetStateAction<number[]>>;
    const Harness = () => {
      const [numbers, setNumbers] = React.useState([2, 12, 7, 17, 21, 33, 34, 40]);
      replaceSelection = setNumbers;
      return React.createElement(GeneratedCandidatesPanel, buildProps({ userSelectedNumbers: numbers, setUserSelectedNumbers: setNumbers }));
    };
    const shape = () => container.querySelector('[data-testid="selected-terminal-shape"]')?.textContent;
    const runs = () => container.querySelector('[data-testid="selected-terminal-runs"]')?.textContent;
    try {
      await act(async () => root.render(React.createElement(Harness)));
      expect(shape()).toBe("2+2+1+1+1+1");
      await act(async () => (container.querySelector('[aria-label="Toggle user selected number 12"]') as HTMLButtonElement).click());
      expect(shape()).toBe("2+1+1+1+1+1");
      await act(async () => replaceSelection([8, 9, 10, 21, 23, 24, 25, 33, 31]));
      expect(shape()).toBe("2+2+1+1+1+1+1");
      expect(runs()).toBe("3-4-5 · 8-9-0-1");
      const clear = container.querySelector('[data-testid="generated-user-selected-strip"] button[title="Clear user selected numbers"]') as HTMLButtonElement;
      await act(async () => clear.click());
      expect(shape()).toBe("—"); expect(runs()).toBe("—");
    } finally {
      await act(async () => root.unmount()); container.remove();
    }
  });

  it("shows selected-row Atlas coverage without describing it as a ranking influence", () => {
    const html = renderToStaticMarkup(
      React.createElement(GeneratedCandidatesPanel, buildProps({
        candidates: [{ main: [1, 2, 3, 4, 5, 6], supp: [8, 12] }],
        selectedCandidateIdx: 0,
        neighbourAtlasEvidence,
      })),
    );
    const document = new DOMParser().parseFromString(html, "text/html");
    const card = document.querySelector('[data-testid="generated-candidates-neighbour-atlas"]');

    expect(card?.textContent).toContain("Selected row #1: 4 unique Atlas targets (1, 3, 8, 12)");
    expect(card?.textContent).toContain("ambiguous 1");
    expect(card?.textContent).toContain("no rank or filter effect");
  });

  it("locks active exclusions in the compact generator user selected strip", async () => {
    const setUserSelectedNumbers = vi.fn();
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);

    try {
      await act(async () => {
        root.render(React.createElement(GeneratedCandidatesPanel, buildProps({
          excludedNumbers: [12, 22],
          setUserSelectedNumbers,
          userSelectedNumbers: [3, 12],
        })));
      });

      const strip = container.querySelector('[data-testid="generated-user-selected-strip"]');
      const lockedButton = strip?.querySelector(
        'button[aria-label="Number 12 is unavailable because it is excluded"]',
      ) as HTMLButtonElement | null;
      const selectedButton = strip?.querySelector(
        'button[aria-label="Toggle user selected number 3"]',
      ) as HTMLButtonElement | null;

      expect(strip?.textContent).toContain("1 selected");
      expect(lockedButton).not.toBeNull();
      expect(lockedButton?.disabled).toBe(true);
      expect(lockedButton?.getAttribute("title")).toContain("Clear the active exclusion");
      expect(selectedButton?.getAttribute("aria-pressed")).toBe("true");

      await act(async () => {
        lockedButton?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      });

      expect(setUserSelectedNumbers).not.toHaveBeenCalled();
    } finally {
      await act(async () => {
        root.unmount();
      });
      container.remove();
    }
  });

  it("colors compact user-selected strip numbers by monthly bucket", () => {
    const html = renderToStaticMarkup(
      React.createElement(GeneratedCandidatesPanel, buildProps({
        userSelectedNumbers: [3, 12],
        monthlyBuckets: monthlyBucketSets({
          undrawn: [3],
          times5: [12],
          times2: [4],
        }),
      })),
    );
    const document = new DOMParser().parseFromString(html, "text/html");
    const selectedUndrawn = document.querySelector('[aria-label="Toggle user selected number 3"]');
    const selectedTimes5 = document.querySelector('[aria-label="Toggle user selected number 12"]');
    const unselectedTimes2 = document.querySelector('[aria-label="Toggle user selected number 4"]');

    expect(selectedUndrawn?.getAttribute("style")).toContain("background:#64748b");
    expect(selectedUndrawn?.getAttribute("title")).toContain("Monthly bucket: Undrawn");
    expect(selectedTimes5?.getAttribute("style")).toContain("background:#ea580c");
    expect(selectedTimes5?.getAttribute("title")).toContain("Monthly bucket: 5x");
    expect(unselectedTimes2?.getAttribute("style")).toContain("background:#f0fdf4");
    expect(unselectedTimes2?.getAttribute("title")).toContain("Monthly bucket: 2x");
  });

  it("renders RwR45 as an explicit mode that disables the normal Count input when active", () => {
    const html = renderToStaticMarkup(
      React.createElement(GeneratedCandidatesPanel, buildProps({
        rwr45Enabled: true,
        setRwr45Enabled: vi.fn(),
      })),
    );
    const document = new DOMParser().parseFromString(html, "text/html");
    const toggle = document.querySelector('input[aria-label="Toggle RwR45 random coverage mode"]');
    const countInput = document.querySelector('input[aria-label="Generated candidate count"]');

    expect(toggle).not.toBeNull();
    expect(toggle?.getAttribute("checked")).toBe("");
    expect(countInput?.getAttribute("disabled")).toBe("");
    expect(document.body.textContent).toContain("Count ignored");
    expect(document.body.textContent).toContain("exactly 7");
  });

  it("requires explicit confirmation before saving a complete Manual Prize Check row as an official draw result", async () => {
    const onSaveManualAsNextDraw = vi.fn();
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);

    try {
      await act(async () => {
        root.render(React.createElement(GeneratedCandidatesPanel, buildProps({
          manualSimSelected: [1, 2, 3, 4, 5, 6, 7, 8],
          manualNextDrawDate: "2026-09-04",
          onSaveManualAsNextDraw,
        })));
      });

      const button = Array.from(container.querySelectorAll("button"))
        .find((candidate) => candidate.textContent?.includes("Save Official Draw Result")) as HTMLButtonElement | undefined;
      expect(button).toBeTruthy();
      expect(button?.disabled).toBe(false);
      expect(button?.getAttribute("title")).toContain("2026-09-04");

      await act(async () => {
        button?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      });

      expect(onSaveManualAsNextDraw).not.toHaveBeenCalled();
      expect(container.textContent).toContain("Save official draw result?");
      expect(container.textContent).toContain("This writes the selected Manual Prize Check values into Windfall draw history.");
      expect(container.textContent).toContain("1, 2, 3, 4, 5, 6");
      expect(container.textContent).toContain("7, 8");

      const finalSaveButton = Array.from(container.querySelectorAll("button"))
        .find((candidate) => candidate.textContent === "Save to history") as HTMLButtonElement | undefined;
      expect(finalSaveButton).toBeTruthy();
      expect(finalSaveButton?.disabled).toBe(true);

      const checkbox = container.querySelector(
        'input[aria-label="Confirm these are official draw results"]',
      ) as HTMLInputElement | null;
      expect(checkbox).not.toBeNull();
      await act(async () => {
        checkbox?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      });
      expect(finalSaveButton?.disabled).toBe(true);
      vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ Success: true, DrawResults: [{
        ProductId: "MondayWednesdayFridayLotto", DrawDate: "2026-09-04T00:00:00", PrimaryNumbers: [1,2,3,4,5,6], SecondaryNumbers: [7,8],
      }] }) }));
      const checkButton = Array.from(container.querySelectorAll("button")).find(button => button.textContent === "Check against The Lott")!;
      await act(async () => checkButton.click());
      expect(finalSaveButton?.disabled).toBe(false);

      await act(async () => {
        finalSaveButton?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      });

      expect(onSaveManualAsNextDraw).toHaveBeenCalledWith([1, 2, 3, 4, 5, 6, 7, 8]);
    } finally {
      await act(async () => {
        root.unmount();
      });
      container.remove();
      vi.unstubAllGlobals();
    }
  });

  it("disables Save Official Draw Result until Manual Prize Check has 8 numbers", () => {
    const html = renderToStaticMarkup(
      React.createElement(GeneratedCandidatesPanel, buildProps({
        manualSimSelected: [1, 2, 3, 4, 5, 6, 7],
        manualNextDrawDate: "2026-09-04",
        onSaveManualAsNextDraw: vi.fn(),
      })),
    );
    const document = new DOMParser().parseFromString(html, "text/html");
    const button = Array.from(document.querySelectorAll("button"))
      .find((candidate) => candidate.textContent?.includes("Save Official Draw Result"));

    expect(button?.getAttribute("disabled")).toBe("");
    expect(button?.getAttribute("title")).toContain("Select 8 numbers");
  });

  it("shows a stop-and-partial button only while generation is running", () => {
    const idleHtml = renderToStaticMarkup(
      React.createElement(GeneratedCandidatesPanel, buildProps({
        isGenerating: false,
        onStopGenerate: vi.fn(),
      })),
    );
    const runningHtml = renderToStaticMarkup(
      React.createElement(GeneratedCandidatesPanel, buildProps({
        isGenerating: true,
        onStopGenerate: vi.fn(),
      })),
    );

    expect(idleHtml).not.toContain("Stop and show partial");
    expect(runningHtml).toContain("Stop and show partial");
    expect(runningHtml).toContain("Stop generating and show accepted candidates so far");
  });

  it("renders generation session controls and dispatches session actions", async () => {
    const onStartGenerationSession = vi.fn();
    const onEndGenerationSession = vi.fn();
    const onClearGenerationSession = vi.fn();
    const onExportGenerationSession = vi.fn();
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);

    try {
      await act(async () => {
        root.render(React.createElement(GeneratedCandidatesPanel, buildProps({
          generationSessionActive: false,
          generationSessionCount: 3,
          onStartGenerationSession,
          onEndGenerationSession,
          onClearGenerationSession,
          onExportGenerationSession,
        })));
      });

      expect(container.textContent).toContain("Session off · 3 stored");

      const startButton = container.querySelector('button[aria-label="Start generation session"]') as HTMLButtonElement | null;
      const endButton = container.querySelector('button[aria-label="End generation session"]') as HTMLButtonElement | null;
      const clearButton = container.querySelector('button[aria-label="Clear generation session"]') as HTMLButtonElement | null;
      const exportButton = container.querySelector('button[aria-label="Export generation session to Portfolio Compression and Paste-Weighted Candidate Generator"]') as HTMLButtonElement | null;

      expect(startButton?.disabled).toBe(false);
      expect(endButton?.disabled).toBe(true);
      expect(clearButton?.disabled).toBe(false);
      expect(exportButton?.disabled).toBe(false);

      await act(async () => {
        startButton?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
        clearButton?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
        exportButton?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      });

      expect(onStartGenerationSession).toHaveBeenCalledTimes(1);
      expect(onClearGenerationSession).toHaveBeenCalledTimes(1);
      expect(onExportGenerationSession).toHaveBeenCalledTimes(1);
      expect(onEndGenerationSession).not.toHaveBeenCalled();
    } finally {
      await act(async () => {
        root.unmount();
      });
      container.remove();
    }
  });

  it("copies generated candidate rows as paste-weighted comma-separated evidence rows", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    const originalClipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard");
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);

    try {
      await act(async () => {
        root.render(React.createElement(GeneratedCandidatesPanel, buildProps({
          candidates: [buildCandidate(0), buildCandidate(1)],
        })));
      });

      const copyButton = container.querySelector(
        'button[aria-label="Copy generated candidate rows as comma-separated rows for the Paste-Weighted Candidate Generator"]',
      ) as HTMLButtonElement | null;
      expect(copyButton).not.toBeNull();

      await act(async () => {
        copyButton?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
        await Promise.resolve();
      });

      expect(writeText).toHaveBeenCalledWith("1,2,3,4,5,6,7,8\n9,10,11,12,13,14,15,16");
      expect(container.textContent).toContain("Copied 2 candidate rows");
    } finally {
      await act(async () => {
        root.unmount();
      });
      container.remove();
      if (originalClipboard) {
        Object.defineProperty(navigator, "clipboard", originalClipboard);
      } else {
        delete (navigator as Navigator & { clipboard?: unknown }).clipboard;
      }
    }
  });

  it("labels the active generated-candidate simulation button as Simulated", () => {
    const html = renderToStaticMarkup(
      React.createElement(GeneratedCandidatesPanel, buildProps({
        candidates: [buildCandidate(0), buildCandidate(1)],
        activeSimCandidateIdx: 1,
        simSourceKind: "candidate",
      })),
    );
    const document = new DOMParser().parseFromString(html, "text/html");
    const activeButton = document.querySelector('button[aria-label="Generated candidate 2 is simulated in DGA. Press to clear the simulation."]');
    const inactiveButton = document.querySelector('button[aria-label="Simulate generated candidate 1 in DGA"]');

    expect(activeButton).not.toBeNull();
    expect(activeButton?.textContent).toBe("Simulated");
    expect(activeButton?.getAttribute("aria-pressed")).toBe("true");
    expect(activeButton?.getAttribute("title")).toContain("currently simulated");
    expect(inactiveButton).not.toBeNull();
    expect(inactiveButton?.textContent).toBe("Simulate");
    expect(inactiveButton?.getAttribute("aria-pressed")).toBe("false");
  });

  it("keeps a generated candidate row for downstream portfolio and paste-weighted panels", async () => {
    const keptRows: number[] = [];
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);

    try {
      await act(async () => {
        root.render(React.createElement(GeneratedCandidatesPanel, buildProps({
          candidates: [buildCandidate(0)],
          onKeepCandidate: (index) => keptRows.push(index),
        })));
      });

      const keepButton = container.querySelector(
        'button[aria-label="Keep generated candidate 1 in Portfolio Compression and Paste-Weighted rows"]',
      ) as HTMLButtonElement | null;
      expect(keepButton).not.toBeNull();

      await act(async () => {
        keepButton?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      });

      expect(keptRows).toEqual([0]);
      expect(container.textContent).toContain("Kept candidate #1");
      expect(container.textContent).toContain("Kept");
    } finally {
      await act(async () => {
        root.unmount();
      });
      container.remove();
    }
  });

  it("leaves Manual Prize Check independent from User Selected numbers while sync is off", async () => {
    const setManualSimSelected = vi.fn();
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);

    try {
      await act(async () => {
        root.render(React.createElement(GeneratedCandidatesPanel, buildProps({
          userSelectedNumbers: [1, 2, 3, 4, 5, 6, 7, 8],
          manualSimSelected: [20, 21, 22],
          setManualSimSelected,
        })));
      });

      await act(async () => {
        root.render(React.createElement(GeneratedCandidatesPanel, buildProps({
          userSelectedNumbers: [9, 10, 11, 12, 13, 14, 15, 16],
          manualSimSelected: [20, 21, 22],
          setManualSimSelected,
        })));
      });

      expect(setManualSimSelected).not.toHaveBeenCalled();
    } finally {
      await act(async () => {
        root.unmount();
      });
      container.remove();
    }
  });

  it("clears only Manual Prize Check and notifies its consumers without changing shared numbers or history", async () => {
    const setManualSimSelected = vi.fn(), onManualSimulationChanged = vi.fn(), setUserSelectedNumbers = vi.fn(), onSaveManualAsNextDraw = vi.fn();
    const container = document.createElement("div"), root = createRoot(container);
    try {
      await act(async () => root.render(React.createElement(GeneratedCandidatesPanel, buildProps({
        manualSimSelected: [12, 4, 25, 36, 7, 18, 29, 40], setManualSimSelected, onManualSimulationChanged,
        setUserSelectedNumbers, onSaveManualAsNextDraw,
      }))));
      const clear = container.querySelector<HTMLButtonElement>('[aria-label="Clear Manual Prize Check numbers"]')!;
      expect(clear.disabled).toBe(false);
      await act(async () => clear.click());
      expect(setManualSimSelected).toHaveBeenCalledExactlyOnceWith([]);
      expect(onManualSimulationChanged).toHaveBeenCalledExactlyOnceWith([]);
      expect(setUserSelectedNumbers).not.toHaveBeenCalled();
      expect(onSaveManualAsNextDraw).not.toHaveBeenCalled();
      expect(container.textContent).toContain("Prize check cleared. Shared selections are unchanged.");
    } finally { await act(async () => root.unmount()); }
  });

  it("turns off User Selected syncing when clearing so the checker stays empty and can be edited directly", async () => {
    const shared = [12, 1, 5, 2, 9, 10, 11, 8], setUserSelectedNumbers = vi.fn();
    const onManualSimulationChanged = vi.fn();
    const container = document.createElement("div"), root = createRoot(container);
    const props = buildProps({userSelectedNumbers: shared,setUserSelectedNumbers,onManualSimulationChanged});
    const Harness = () => {
      const [manualSimSelected, setManualSimSelected] = React.useState<number[]>([30]);
      return React.createElement(GeneratedCandidatesPanel,{...props,manualSimSelected,setManualSimSelected});
    };
    try {
      await act(async()=>root.render(React.createElement(Harness)));
      const follow = container.querySelector<HTMLInputElement>('[aria-label="Sync Manual Prize Check with User Selected numbers"]')!;
      await act(async()=>follow.click());
      expect(follow.checked).toBe(true);
      expect(onManualSimulationChanged).toHaveBeenLastCalledWith(shared);
      const clear = container.querySelector<HTMLButtonElement>('[aria-label="Clear Manual Prize Check numbers"]')!;
      await act(async()=>clear.click());
      expect(follow.checked).toBe(false); expect(clear.disabled).toBe(true);
      expect(onManualSimulationChanged).toHaveBeenLastCalledWith([]);
      expect(setUserSelectedNumbers).not.toHaveBeenCalled();
      expect(container.textContent).toContain("Use User Selected is now off; shared selections are unchanged.");
      expect(container.querySelector('[data-testid="generated-user-selected-strip"]')?.textContent).toContain("8 selected");
    } finally { await act(async()=>root.unmount()); }
  });

  it("disables clearing an empty prize checker or while an official save is running", () => {
    for (const options of [{manualSimSelected:[]},{manualSimSelected:[12],isSavingManualAsNextDraw:true}]) {
      const html = renderToStaticMarkup(React.createElement(GeneratedCandidatesPanel,buildProps(options)));
      const view = new DOMParser().parseFromString(html,"text/html");
      expect(view.querySelector<HTMLButtonElement>('[aria-label="Clear Manual Prize Check numbers"]')?.disabled).toBe(true);
    }
  });

  it("can sync Manual Prize Check from User Selected order when enabled", async () => {
    const setManualSimSelected = vi.fn();
    const onManualSimulationChanged = vi.fn();
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);

    try {
      await act(async () => {
        root.render(React.createElement(GeneratedCandidatesPanel, buildProps({
          userSelectedNumbers: [12, 1, 5, 2, 9, 10, 11, 8, 13],
          manualSimSelected: [30],
          setManualSimSelected,
          onManualSimulationChanged,
        })));
      });

      const syncToggle = container.querySelector(
        'input[aria-label="Sync Manual Prize Check with User Selected numbers"]',
      ) as HTMLInputElement | null;
      expect(syncToggle).not.toBeNull();

      await act(async () => {
        syncToggle?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      });

      expect(setManualSimSelected).toHaveBeenLastCalledWith([12, 1, 5, 2, 9, 10, 11, 8]);
      expect(onManualSimulationChanged).toHaveBeenLastCalledWith([12, 1, 5, 2, 9, 10, 11, 8]);
      expect(container.textContent).toContain("Using User Selected order");

      setManualSimSelected.mockClear();
      onManualSimulationChanged.mockClear();

      await act(async () => {
        root.render(React.createElement(GeneratedCandidatesPanel, buildProps({
          userSelectedNumbers: [6, 7, 8, 9, 10, 11, 12, 13],
          manualSimSelected: [12, 1, 5, 2, 9, 10, 11, 8],
          setManualSimSelected,
          onManualSimulationChanged,
        })));
      });

      expect(setManualSimSelected).toHaveBeenLastCalledWith([6, 7, 8, 9, 10, 11, 12, 13]);
      expect(onManualSimulationChanged).toHaveBeenLastCalledWith([6, 7, 8, 9, 10, 11, 12, 13]);
    } finally {
      await act(async () => {
        root.unmount();
      });
      container.remove();
    }
  });

  it("renders the compact generated-candidate table with only decision-useful visible diagnostics", () => {
    const html = renderToStaticMarkup(
      React.createElement(GeneratedCandidatesPanel, buildProps({
        candidates: [
          {
            main: [1, 2, 3, 4, 5, 6],
            supp: [7, 8],
            ogaScore: 0.42,
            ogaPercentile: 55,
          },
        ],
        monthlyAvgBuckets: {
          undrawn: 1,
          times1: 1,
          times2: 1,
          times3: 1,
          times4: 1,
          times5: 1,
          times6: 1,
          times7: 0,
          times8: 0,
        },
      })),
    );
    const document = new DOMParser().parseFromString(html, "text/html");
    const table = document.querySelector('[data-testid="generated-candidates-scroll"] table');
    const headers = Array.from(table?.querySelectorAll("thead th") ?? []).map((th) => {
      const explicitButtonLabel = th.querySelector(".windfall-sortable-header__button")?.textContent;
      return (explicitButtonLabel ?? th.childNodes[0]?.textContent ?? th.textContent ?? "").replace(/[▲▼]/g, "").trim();
    });

    expect(document.querySelector('[aria-label="Conv metric explanation"]')).not.toBeNull();
    expect(document.querySelector('[aria-label="Stage IDM metric explanation"]')).not.toBeNull();
    expect(document.querySelector('[aria-label="IDM metric explanation"]')).toBeNull();
    expect(document.querySelector('[aria-label="Rdy metric explanation"]')).toBeNull();
    expect(document.querySelector('[aria-label="Win metric explanation"]')).toBeNull();
    expect(document.querySelector('[aria-label="Nrr metric explanation"]')).toBeNull();
    expect(document.querySelector('[aria-label="NS metric explanation"]')).toBeNull();
    expect(document.querySelector('[aria-label="Terminal Repetition Shapes metric explanation"]')).not.toBeNull();
    expect(document.querySelector('[aria-label="Terminal Run Quotas metric explanation"]')).not.toBeNull();
    expect(headers).toHaveLength(23);
    expect(headers).toEqual(expect.arrayContaining([
      "Main (6)", "Supp (2)", "Manual (M/S)", "Prize", "Odd/Even (8)",
      "Terminal shape", "Terminal runs", "RecentHits", "Prev±2 of 6", "Dup±2", "Dir±2",
      "0x", "1x", "2x", "3x", "4x", "5x", "6x", "7x", "8x+",
      "Conv", "Stage IDM", "Actions",
    ]));
    for (const hiddenHeader of ["#", "SelHits", "Sel/Forced Hits", "Comp%", "OGA Raw", "OGA%", "IDM", "Rdy", "Win", "Nrr", "NS"]) {
      expect(headers).not.toContain(hiddenHeader);
    }
    const firstRowCells = table?.querySelectorAll("tbody tr td") ?? [];
    expect(firstRowCells[0]?.getAttribute("style")).toContain("white-space:nowrap");
    expect(firstRowCells[1]?.getAttribute("style")).toContain("white-space:nowrap");
    expect(html).toContain("next draw-stage target");
    expect(html).not.toContain("not a calibrated next-draw probability");
    expect(html).not.toContain('title="Convergence:');
    expect(html).not.toContain('title="Ideal Draw Match:');
    expect(html).not.toContain('title="Readiness score:');
  });

  it("shows actual terminal composition with genuine quota attribution, not assumed rules", () => {
    const html = renderToStaticMarkup(React.createElement(GeneratedCandidatesPanel, buildProps({
      candidates: [
        { main: [2, 12, 3, 4, 6, 16], supp: [7, 8], terminalRunQuota: "6-7-8" },
        { main: [9, 10, 11, 19, 20, 21], supp: [30, 31], terminalRunQuota: "0-1" },
        { main: [2, 12, 22, 32, 7, 17], supp: [27, 37] },
        { main: [1, 2, 3, 4, 5, 6], supp: [], terminalRunQuota: "1-2-3-4-5-6" },
      ],
      forcedNumbers: [2],
    })));
    const document = new DOMParser().parseFromString(html, "text/html");
    const table = document.querySelector('[data-testid="generated-candidates-scroll"] table');
    const shapes = Array.from(table?.querySelectorAll("[data-terminal-shape]") ?? []).map((cell) => cell.textContent);
    const runs = Array.from(table?.querySelectorAll("[data-terminal-runs]") ?? []).map((cell) => cell.textContent);
    expect(shapes).toEqual(["2+2+1+1+1+1", "3+3+2", "4+4", "—"]);
    expect(runs).toEqual(["2-3-4 · 6-7-8*", "9-0-1", "None", "—"]);
    expect(table?.querySelectorAll('[aria-label$=", assigned quota"]')).toHaveLength(1);
    expect(Array.from(table?.querySelectorAll("tbody tr") ?? []).every((row) => row.children.length === 23)).toBe(true);
    expect(table?.querySelector("thead")?.textContent).not.toContain("Sel/Forced Hits");
  });

  it("sorts terminal composition while retaining generated positions and action callbacks", async () => {
    const onSimulateCandidate = vi.fn();
    const onKeepCandidate = vi.fn();
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    try {
      await act(async () => {
        root.render(React.createElement(GeneratedCandidatesPanel, buildProps({
          candidates: [
            { main: [2, 12, 22, 32, 7, 17], supp: [27, 37] },
            { main: [2, 12, 3, 4, 6, 16], supp: [7, 8] },
            { main: [1, 2, 3, 4, 5, 6], supp: [] },
          ],
          onSimulateCandidate,
          onKeepCandidate,
        })));
      });
      const table = container.querySelector('[data-testid="generated-candidates-scroll"] table');
      const sort = container.querySelector<HTMLButtonElement>('[aria-label="Sort by Terminal Repetition Shapes"]');
      await act(async () => sort?.click());
      const positions = () => Array.from(table?.querySelectorAll("tbody tr") ?? []).map((row) => row.getAttribute("data-generated-position"));
      expect(positions()).toEqual(["2", "1", "3"]);
      expect(sort?.closest("th")?.getAttribute("aria-sort")).toBe("ascending");
      const row = table?.querySelector("tbody tr");
      await act(async () => row?.querySelector<HTMLButtonElement>('[aria-label="Simulate generated candidate 2 in DGA"]')?.click());
      await act(async () => row?.querySelector<HTMLButtonElement>('[aria-label^="Keep generated candidate 2 "]')?.click());
      expect(onSimulateCandidate).toHaveBeenCalledWith(1);
      expect(onKeepCandidate).toHaveBeenCalledWith(1);
      await act(async () => sort?.click());
      expect(positions()).toEqual(["1", "2", "3"]);
      const runSort = container.querySelector<HTMLButtonElement>('[aria-label="Sort by Terminal Run Quotas"]');
      await act(async () => runSort?.click());
      expect(positions()).toEqual(["1", "2", "3"]);
      await act(async () => runSort?.click());
      expect(positions()).toEqual(["2", "1", "3"]);
    } finally {
      await act(async () => root.unmount());
      container.remove();
    }
  });

  it("defaults to generated order and only applies prize ordering when Prize sort is selected", async () => {
    const candidates: CandidateSet[] = [
      { main: [31, 32, 33, 34, 35, 36], supp: [37, 38] },
      { main: [1, 2, 3, 4, 5, 6], supp: [7, 8] },
    ];
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);

    const firstMainCellCompact = () => (
      container.querySelector('[data-testid="generated-candidates-scroll"] tbody tr td:nth-child(1)')?.textContent ?? ""
    ).replace(/\s+/g, "");
    const firstPosition = () => container.querySelector('[data-testid="generated-candidates-scroll"] tbody tr')?.getAttribute("data-generated-position");
    const prizeHeader = () => Array.from(container.querySelectorAll("th"))
      .find((th) => th.textContent?.includes("Prize"));

    try {
      await act(async () => {
        root.render(React.createElement(GeneratedCandidatesPanel, buildProps({
          candidates,
          manualSimSelected: [1, 2, 3, 4, 5, 6, 7, 8],
        })));
      });

      expect(container.textContent).toContain("generated order");
      expect(firstMainCellCompact()).toBe("313233343536");
      expect(firstPosition()).toBe("1");

      await act(async () => {
        prizeHeader()?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      });

      expect(firstMainCellCompact()).toBe("123456");
      expect(firstPosition()).toBe("2");

      await act(async () => {
        root.render(React.createElement(GeneratedCandidatesPanel, buildProps({
          candidates,
          manualSimSelected: [31, 32, 33, 34, 35, 36, 37, 38],
        })));
      });

      expect(firstMainCellCompact()).toBe("313233343536");
      expect(firstPosition()).toBe("1");
    } finally {
      await act(async () => {
        root.unmount();
      });
      container.remove();
    }
  });

  it("shows the estimated play cost for all generated candidate rows", () => {
    const html = renderToStaticMarkup(
      React.createElement(GeneratedCandidatesPanel, buildProps({
        candidates: [buildCandidate(0), buildCandidate(1), buildCandidate(2)],
      })),
    );

    expect(html).toContain("Play cost");
    expect(html).toContain("$2.01");
  });

  it("shows dynamic generation session cost separately from the current run cost", () => {
    const html = renderToStaticMarkup(
      React.createElement(GeneratedCandidatesPanel, buildProps({
        candidates: [buildCandidate(0), buildCandidate(1)],
        generationSessionActive: true,
        generationSessionCount: 5,
        onStartGenerationSession: vi.fn(),
        onEndGenerationSession: vi.fn(),
        onClearGenerationSession: vi.fn(),
        onExportGenerationSession: vi.fn(),
      })),
    );

    expect(formatGeneratedCandidatePlayCost(354)).toBe("$237.18");
    expect(html).toContain("Play cost");
    expect(html).toContain("$1.34");
    expect(html).toContain("Session cost");
    expect(html).toContain("$3.35");
    expect(html).toContain("Session active · 5 stored · $3.35");
  });

  it("scores Prize labels and Manual M/S dots from the six played numbers, not the supp slots", () => {
    const html = renderToStaticMarkup(
      React.createElement(GeneratedCandidatesPanel, buildProps({
        candidates: [
          { main: [10, 11, 12, 13, 14, 20], supp: [1, 2] },
          { main: [10, 11, 12, 13, 30, 31], supp: [14, 40] },
          { main: [10, 11, 20, 21, 31, 32], supp: [1, 2] },
        ],
        manualSimSelected: [10, 11, 12, 13, 14, 15, 20, 21],
      })),
    );
    const document = new DOMParser().parseFromString(html, "text/html");

    // Row 1: 5 mains + supp 20 from its six numbers -> Div2.
    // Row 2: 4 mains from its six numbers -> Div4. The 14 sitting in its supp slot is not
    // played, so it cannot lift this to Div3.
    // Row 3: 2 mains + both supps from its six numbers -> Div6.
    expect(document.body.textContent).toContain("Div2");
    expect(document.body.textContent).toContain("Div4");
    expect(document.body.textContent).toContain("Div6");
    expect(document.body.textContent).not.toContain("Div3");
    expect(html).toContain("Manual main hits from the six played numbers");
    expect(html).toContain("Manual supp hits from the six played numbers");
  });

  it("keeps generated-candidate column headers sticky inside the scrolling table", () => {
    const html = renderToStaticMarkup(
      React.createElement(GeneratedCandidatesPanel, buildProps({
        candidates: Array.from({ length: 120 }, (_, index) => buildCandidate(index)),
      })),
    );
    const document = new DOMParser().parseFromString(html, "text/html");
    const scroller = document.querySelector('[data-testid="generated-candidates-scroll"]');
    const firstHeader = scroller?.querySelector("thead th");

    expect(scroller?.getAttribute("style")).toContain("overflow-y:auto");
    expect(firstHeader?.getAttribute("style")).toContain("position:sticky");
    expect(firstHeader?.getAttribute("style")).toContain("top:0");
    expect(firstHeader?.getAttribute("style")).toContain("z-index:2");
  });

  it("renders the shared Monthly Draws Summary ideal state as the hidden IDM target", () => {
    const buckets = monthlyBucketSets({
      undrawn: [1, 2],
      times1: [3, 4, 5, 6, 7],
      times2: [8],
    });
    const html = renderToStaticMarkup(
      React.createElement(GeneratedCandidatesPanel, buildProps({
        candidates: [
          {
            main: [1, 2, 3, 4, 5, 6],
            supp: [7, 8],
            ogaScore: 0.42,
            ogaPercentile: 55,
          },
        ],
        monthlyBuckets: buckets,
        monthlyIdealDrawState: {
          bucketSets: buckets,
          targetDistribution: [4, 8, 12, 10, 6, 3, 1, 1, 0],
          idealDrawBucketCounts: [2, 5, 1, 0, 0, 0, 0, 0, 0],
          effectiveMonthLabel: "2026-06",
          effectiveMonthIsSynthetic: false,
        },
      } as any)),
    );

    expect(html).toContain("IDM target:");
    expect(html).toContain("Robust Baseline / Ideal Draw");
    expect(html).toContain("0x=2");
    expect(html).toContain("1x=5");
    expect(html).toContain("2x=1");
  });

  it("uses an applied Bucket Mix target as the active IDM target when supplied", () => {
    const buckets = monthlyBucketSets({
      undrawn: [1, 2, 3, 4],
      times1: [5, 6, 7],
      times2: [8],
    });
    const html = renderToStaticMarkup(
      React.createElement(GeneratedCandidatesPanel, buildProps({
        candidates: [
          {
            main: [1, 2, 3, 4, 5, 6],
            supp: [7, 8],
            ogaScore: 0.42,
            ogaPercentile: 55,
          },
        ],
        monthlyBuckets: buckets,
        monthlyIdealDrawState: {
          bucketSets: buckets,
          targetDistribution: [4, 8, 12, 10, 6, 3, 1, 1, 0],
          idealDrawBucketCounts: [2, 5, 1, 0, 0, 0, 0, 0, 0],
          effectiveMonthLabel: "2026-06",
          effectiveMonthIsSynthetic: false,
        },
        idmTargetComposition: [4, 3, 1, 0, 0, 0, 0, 0, 0],
        idmTargetSourceLabel: "Bucket Mix Combinatorics Apply",
        idmTargetDetail: "2026-06 · D8 of 13D · 0x 4 · 1x 3 · 2x 1",
      } as any)),
    );

    expect(html).toContain("Bucket Mix Combinatorics Apply");
    expect(html).toContain("0x=4");
    expect(html).toContain("1x=3");
    expect(html).toContain("2x=1");
  });

  it("renders Stage IDM target and score when stage ideal state is available", () => {
    const buckets = monthlyBucketSets({
      undrawn: [1, 2],
      times1: [3, 4, 5, 6, 7],
      times2: [8],
    });
    const html = renderToStaticMarkup(
      React.createElement(GeneratedCandidatesPanel, buildProps({
        candidates: [
          {
            main: [1, 2, 3, 4, 5, 6],
            supp: [7, 8],
            ogaScore: 0.42,
            ogaPercentile: 55,
          },
        ],
        monthlyBuckets: buckets,
        stageIdealDrawState: {
          bucketSets: buckets,
          currentDistribution: [2, 5, 1, 0, 0, 0, 0, 0, 0],
          targetDistribution: [4, 8, 12, 10, 6, 3, 1, 1, 0],
          idealDrawBucketCounts: [2, 5, 1, 0, 0, 0, 0, 0, 0],
          workingMonthLabel: "2026-06",
          expectedDrawCount: 13,
          targetStageDrawCount: 6,
          completedDrawCount: 5,
          comparableMonthCount: 4,
          expectedDrawCountSource: "auto",
          warnings: [],
        },
      } as any)),
    );

    expect(html).toContain("Stage IDM target:");
    expect(html).toContain("draw 6 of a 13-draw month");
    expect(html).toContain("Stage IDM");
    expect(html).toContain("Top 100.0%");
  });

  it("renders previous-draw ±1/±2 neighbour diagnostics as observe-only columns", () => {
    const html = renderToStaticMarkup(
      React.createElement(GeneratedCandidatesPanel, buildProps({
        candidates: [
          {
            main: [20, 5, 34, 22, 13, 14],
            supp: [12, 29],
            previousNeighbourHits: 6,
            previousNeighbourDuplicateHits: 2,
            previousNeighbourDirectionalHits: 8,
            previousNeighbourDirectionalPattern: "-2:2 -1:2 +1:2 +2:2",
          },
        ],
      })),
    );

    expect(html).toContain("Dup±2");
    expect(html).toContain("Dir±2");
    // The neighbour diagnostics are counted over the six numbers an entry plays, so the header
    // and every tooltip must name that basis rather than leaving an eight-number reading open.
    expect(html).toContain("Prev±2 of 6");
    expect(html).toContain("title=\"How many of the six numbers this entry plays are ±1 or ±2");
    expect(html).toContain("cloud is built from all eight drawn numbers");
    expect(html).toContain("title=\"Played numbers that are ±1 or ±2 from one of the latest draw");
    expect(html).toContain("title=\"Played numbers that are ±1/±2 neighbour targets from more than one");
    expect(html).toContain("title=\"Directional fingerprint of the played six: -2:2 -1:2 +1:2 +2:2");
    expect(html).toContain(">6</td>");
    expect(html).toContain(">2</td>");
    expect(html).toContain(">2/2/2/2</td>");
  });

  it("updates the virtualized row window only after crossing row-window boundaries", async () => {
    const previousAnimationFrame = window.requestAnimationFrame;
    const previousCancelAnimationFrame = window.cancelAnimationFrame;
    const rafCallbacks: FrameRequestCallback[] = [];
    window.requestAnimationFrame = ((callback: FrameRequestCallback) => {
      rafCallbacks.push(callback);
      return rafCallbacks.length;
    }) as typeof window.requestAnimationFrame;
    window.cancelAnimationFrame = ((id: number) => {
      rafCallbacks[id - 1] = () => undefined;
    }) as typeof window.cancelAnimationFrame;
    const flushAnimationFrame = () => {
      const callback = rafCallbacks.shift();
      callback?.(0);
    };

    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);

    try {
      await act(async () => {
        root.render(React.createElement(GeneratedCandidatesPanel, buildProps({
          candidates: Array.from({ length: 120 }, (_, index) => buildCandidate(index)),
        })));
      });

      expect(container.textContent).toContain("Showing rows 1–29 of 120");
      expect(Array.from(container.querySelectorAll('[data-testid="generated-candidates-scroll"] td[colspan]')).every((cell) => cell.getAttribute("colspan") === "23")).toBe(true);
      const scroller = container.querySelector('[data-testid="generated-candidates-scroll"]') as HTMLDivElement | null;
      expect(scroller).not.toBeNull();

      await act(async () => {
        Object.defineProperty(scroller, "scrollTop", { value: 31, configurable: true });
        scroller?.dispatchEvent(new Event("scroll", { bubbles: true }));
        flushAnimationFrame();
      });

      expect(container.textContent).toContain("Showing rows 1–29 of 120");

      await act(async () => {
        Object.defineProperty(scroller, "scrollTop", { value: 200, configurable: true });
        scroller?.dispatchEvent(new Event("scroll", { bubbles: true }));
        flushAnimationFrame();
      });

      expect(container.textContent).toContain("Showing rows 2–30 of 120");
    } finally {
      await act(async () => {
        root.unmount();
      });
      container.remove();
      window.requestAnimationFrame = previousAnimationFrame;
      window.cancelAnimationFrame = previousCancelAnimationFrame;
    }
  });
});

describe("the candidate table's colour key", () => {
  const source = readFileSync(resolve(process.cwd(), "src/components/candidates/GeneratedCandidatesPanel.tsx"), "utf8");

  const markup = () => renderToStaticMarkup(
    React.createElement(GeneratedCandidatesPanel, buildProps({
      userSelectedNumbers: [3, 12, 21, 33],
      candidates: [
        { main: [3, 12, 21, 33, 40, 41], supp: [1, 2] },
        { main: [5, 6, 7, 8, 9, 10], supp: [11, 13] },
      ] as CandidateSet[],
      selectedCandidateIdx: 1,
    })),
  );

  it("states what every row colour means, where it can be read without a mouse", () => {
    const shown = markup();
    for (const meaning of [
      "deeper blue means more of them",
      "The row you clicked",
      "Best convergence score",
      "Does not match the active filter",
    ]) {
      expect(shown, meaning).toContain(meaning);
    }
  });

  it("states what every number colour means too", () => {
    const shown = markup();
    for (const meaning of ["In the most recent draw", "You selected it", "Matches your number search"]) {
      expect(shown, meaning).toContain(meaning);
    }
  });

  it("says plainly that colour is not a claim about winning", () => {
    expect(markup()).toContain("It never says a row is");
  });

  it("gives the row fill one meaning only, so nothing it encodes can be hidden", () => {
    // Before 2026-12-28 the clicked row painted itself #FFF9C4 through the same
    // variable, and lost to the blue whenever the row held a selected number.
    const fill = source.slice(source.indexOf("const shade = selHits"), source.indexOf("const isActiveSim"));
    expect(fill).toContain("rgba(25,118,210,");
    expect(fill).not.toContain("#FFF9C4");
    expect(fill).not.toContain("isSelRow");
  });

  it("marks the clicked row on its edge, where the fill cannot cover it", () => {
    expect(source).toContain('isSelRow ? "4px solid #f9a825"');
    expect(markup()).toContain('data-row-selected="true"');
  });

  it("draws best convergence as an outline whether or not the row is blue", () => {
    // It used to be a fill when the row had no blue and an outline when it did, so the
    // same fact changed its appearance depending on an unrelated one.
    expect(source).toContain('const outlineColor = isBestConv ? "#2e7d32" : undefined;');
    expect(source).not.toContain('isBestConv && shade');
    expect(source).not.toContain('rgba(46,125,50,0.15)');
  });

  it("names both cues in the row's own text, not in colour alone", () => {
    expect(source).toContain('isSelRow ? " \u2022 Selected row" : ""');
    expect(source).toContain('isBestConv ? " \u2022 Best convergence" : ""');
  });
});
