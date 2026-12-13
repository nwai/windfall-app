import React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { PasteWeightedCandidatesPanel } from "../src/components/candidates/PasteWeightedCandidatesPanel";
import type { Draw } from "../src/types";
import type { StageIdealDrawState } from "../src/lib/monthlyDrawSummary";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const draw = (main: number[]): Draw => ({ date: "", main, supp: [] });

// Rows are now asked for per odd/even ratio, so a generation test has to supply a window for the
// allowances to come from and then allocate rows from it before anything can be generated.
const generationWindow: Draw[] = [
  draw([1, 2, 3, 4, 5, 6]), draw([1, 2, 3, 4, 5, 7]), draw([8, 9, 10, 11, 12, 13]),
  draw([2, 4, 6, 8, 10, 1]), draw([3, 5, 7, 9, 11, 2]), draw([12, 14, 16, 18, 20, 1]),
];
const fillRowsFromWindow = async (container: HTMLElement) => {
  const fill = [...container.querySelectorAll<HTMLButtonElement>("button")]
    .find((button) => button.textContent?.startsWith("Fill from"));
  expect(fill, "Fill from <window> button").toBeDefined();
  await act(async () => { fill!.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
};

const stageState = (): StageIdealDrawState => ({
  bucketSets: {
    undrawn: new Set([1, 2, 3, 4, 5, 6, 7, 8]),
    times1: new Set([9, 10, 11, 12, 13, 14, 15, 16]),
    times2: new Set([17, 18, 19, 20, 21, 22, 23, 24]),
    times3: new Set([25, 26, 27, 28, 29, 30, 31, 32]),
    times4: new Set([33, 34, 35, 36, 37, 38]),
    times5: new Set([39, 40, 41]),
    times6: new Set([42]),
    times7: new Set([43]),
    times8: new Set([44, 45]),
  },
  currentDistribution: [8, 8, 8, 8, 6, 3, 1, 1, 2],
  targetDistribution: [7, 9, 8, 8, 6, 3, 1, 1, 2],
  idealDrawBucketCounts: [0, 2, 3, 2, 1, 0, 0, 0, 0],
  workingMonthLabel: "2026-06",
  expectedDrawCount: 13,
  targetStageDrawCount: 6,
  completedDrawCount: 5,
  comparableMonthCount: 4,
  expectedDrawCountSource: "auto",
  warnings: [],
});

describe("PasteWeightedCandidatesPanel", () => {
  it("renders the paste-weighted candidate controls without seeded fake input", () => {
    const html = renderToStaticMarkup(React.createElement(PasteWeightedCandidatesPanel));
    const document = new DOMParser().parseFromString(html, "text/html");
    const panel = document.querySelector("section[aria-label='Paste-Weighted Candidate Generator']");

    expect(html).toContain("Paste-Weighted Candidate Generator");
    expect(html).toContain("Paste candidate rows");
    expect(html).toContain("six-number rows or eight-number candidate rows");
    expect(html).toContain("Candidate rows");
    expect(html).toContain("Paste constraints");
    expect(html).toContain("Ending 5");
    expect(html).toContain("5, 15, 25, 35, 45");
    expect(html).toContain("Ending 0");
    expect(html).toContain("10, 20, 30, 40");
    expect(html).toContain("Odd/even mains");
    expect(html).toContain("Mains only");
    // There is no row-count control of its own any more: rows are asked for per odd/even ratio,
    // and the header reports the total that follows from them.
    expect(html).toContain("Candidate rows:");
    expect(html).toContain("set per ratio below, up to 30");
    expect(html).not.toContain("<option value=\"30\">30</option>");
    expect(panel?.classList.contains("windfall-ledger-panel")).toBe(true);
    expect(document.querySelector(".windfall-action-band")).not.toBeNull();
    expect(document.querySelector(".windfall-status-strip")).not.toBeNull();
    expect(html).not.toContain("3,12,14,28,29,30");
  });

  it("takes its mains-only ratios and their shares from the window, not from the paste", () => {
    // The pasted rows below are 3:3, 4:2 and 0:6. The window is deliberately different - two
    // draws at 3:3 and one at 5:1 - so the ratios on screen show which source is in charge.
    const html = renderToStaticMarkup(React.createElement(PasteWeightedCandidatesPanel, {
      initialPasteText: [
        "1,3,5,2,4,6",
        "1,3,5,7,2,4",
        "2,4,6,8,10,12",
      ].join("\n"),
      activeHistory: [
        draw([1, 3, 5, 2, 4, 6]),
        draw([7, 9, 11, 8, 10, 12]),
        draw([13, 15, 17, 19, 21, 14]),
      ],
      activeWindowLabel: "WFMQYH",
    }));

    expect(html).toContain("3:3");
    expect(html).toContain("5:1");
    // 0:6 is in the paste but never in the window, so it earns no allowance and no row of its own.
    expect(html).not.toContain("0:6");
    expect(html).toContain("WFMQYH drew this ratio");
    expect(html).toContain("will be generated");
  });

  it("says plainly when there is no window to take shares from", () => {
    const html = renderToStaticMarkup(React.createElement(PasteWeightedCandidatesPanel, {
      initialPasteText: "1,3,5,2,4,6",
    }));
    expect(html).toContain("No WFMQYH draws loaded, so no ratio shares can be measured.");
    expect(html).not.toContain("3:3");
  });

  it("highlights pasted rows that need attention with line number and reason", () => {
    const html = renderToStaticMarkup(React.createElement(PasteWeightedCandidatesPanel, {
      initialPasteText: [
        "1,1,2,3,4,5,6",
        "7,8,9,10,11,12",
      ].join("\n"),
    }));
    const document = new DOMParser().parseFromString(html, "text/html");
    const issueRows = document.querySelectorAll("[data-testid='paste-weighted-row-issue']");

    expect(html).toContain("1 row needs attention.");
    expect(html).toContain("Rows needing review");
    expect(issueRows).toHaveLength(1);
    expect(issueRows[0].textContent).toContain("Line 1");
    expect(issueRows[0].textContent).toContain("1,1,2,3,4,5,6");
    expect(issueRows[0].textContent).toContain("duplicate value counted once: 1");
  });

  it("appends kept generated candidates to pasted rows until Clear pasted rows is pressed", async () => {
    const keptRows = [{
      id: "keep-1",
      sourceIndex: 0,
      main: [1, 2, 3, 4, 5, 6],
      supp: [7, 8],
    }];
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(async () => {
      root.render(React.createElement(PasteWeightedCandidatesPanel, {
        initialPasteText: "10,11,12,13,14,15",
      }));
    });

    await act(async () => {
      root.render(React.createElement(PasteWeightedCandidatesPanel, {
        initialPasteText: "10,11,12,13,14,15",
        keptGeneratedRows: keptRows,
      }));
    });

    const textarea = container.querySelector("textarea") as HTMLTextAreaElement;
    expect(textarea.value).toBe("10,11,12,13,14,15\n1,2,3,4,5,6,7,8");

    await act(async () => {
      root.render(React.createElement(PasteWeightedCandidatesPanel, {
        initialPasteText: "10,11,12,13,14,15",
        keptGeneratedRows: [...keptRows],
      }));
    });

    expect(textarea.value).toBe("10,11,12,13,14,15\n1,2,3,4,5,6,7,8");

    const clearButton = Array.from(container.querySelectorAll("button"))
      .find((button) => button.textContent === "Clear pasted rows");
    expect(clearButton).toBeDefined();

    await act(async () => {
      clearButton!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });

    expect(textarea.value).toBe("");

    await act(async () => {
      root.unmount();
    });
    container.remove();
  });

  it("shows numbers missing from pasted rows and lets them be selected as Paste-Weighted forced inclusions", async () => {
    const toggledNumbers: number[] = [];
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(async () => {
      root.render(React.createElement(PasteWeightedCandidatesPanel, {
        initialPasteText: "1,2,3,4,5,6",
        forcedNumbers: [8],
        excludedNumbers: [7],
        onToggleForcedNumber: (number) => toggledNumbers.push(number),
      }));
    });

    expect(container.textContent).toContain("Missing numbers");
    expect(container.textContent).toContain("Missing from pasted rows (39)");
    expect(container.textContent).toContain("Active Paste-Weighted forced inclusions:");

    const excludedButton = container.querySelector("button[aria-label='Number 7 is excluded and cannot be forced from Paste-Weighted missing numbers']") as HTMLButtonElement | null;
    const activeButton = container.querySelector("button[aria-label='Remove Paste-Weighted forced inclusion 8']") as HTMLButtonElement | null;
    const addButton = container.querySelector("button[aria-label='Add Paste-Weighted forced inclusion 9']") as HTMLButtonElement | null;
    expect(excludedButton?.disabled).toBe(true);
    expect(activeButton?.getAttribute("aria-pressed")).toBe("true");
    expect(addButton?.disabled).toBe(false);

    await act(async () => {
      addButton!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });

    expect(toggledNumbers).toEqual([9]);

    await act(async () => {
      root.unmount();
    });
    container.remove();
  });

  it("renders adaptive WFMQYH evidence with latest-50 shrink target", () => {
    const fullHistory = [
      ...Array.from({ length: 30 }, () => draw([1, 10, 12, 14, 16, 18])),
      ...Array.from({ length: 20 }, () => draw([10, 12, 14, 16, 18, 20])),
    ];
    const activeHistory = [
      ...Array.from({ length: 10 }, () => draw([1, 3, 10, 12, 14, 16])),
      ...Array.from({ length: 10 }, () => draw([1, 10, 12, 14, 16, 18])),
    ];

    const html = renderToStaticMarkup(React.createElement(PasteWeightedCandidatesPanel, {
      fullHistory,
      activeHistory,
      activeWindowLabel: "Weekly",
    }));

    expect(html).toContain("Adaptive shape");
    expect(html).toContain("Weekly");
    expect(html).toContain("20 active draws");
    expect(html).toContain("shrunk toward latest 50");
    expect(html).toContain("Only Quota filter mode uses the full profile distribution");
    expect(html).toContain("S1:0 D0:5");
    expect(html).toContain("56%");
  });

  it("renders Stage IDM bucket-mix controls with six-main defaults", () => {
    const html = renderToStaticMarkup(React.createElement(PasteWeightedCandidatesPanel, {
      stageIdealDrawState: stageState(),
    }));

    expect(html).toContain("Stage IDM bucket mix");
    expect(html).toContain("Descriptive next-stage monthly bucket composition");
    expect(html).toContain("2026-06 · draw 6 of 13");
    expect(html).toContain("Mains-only default: 0x 0 · 1x 2 · 2x 2 · 3x 1 · 4x 1");
    expect(html).toContain("Reset to Stage IDM");
  });

  it("renders Monthly Acceptance Needs as ceilings on the six played numbers", () => {
    const html = renderToStaticMarkup(React.createElement(PasteWeightedCandidatesPanel, {
      stageIdealDrawState: stageState(),
      monthlyBucketSets: stageState().bucketSets,
      monthlyAcceptanceNeeds: {
        undrawn: 2,
        times1: 1,
        times2: 0,
        times3: 0,
        times4: 0,
        times5: 0,
        times6: 0,
        times7: 0,
        times8: 0,
      },
    }));

    expect(html).toContain("Monthly Acceptance Needs");
    expect(html).toContain("Ceilings from Monthly Draws Summary, not rescaled.");
    expect(html).toMatch(/Acceptance Needs ceilings: 0x(≤|&#x2264;|&#8804;)2 · 1x(≤|&#x2264;|&#8804;)1/);
    expect(html).toContain("Selected Acceptance Needs total: 3 of up to 8");
    // A selection below six leaves the unselected buckets open.
    expect(html).toContain("Buckets you have not selected stay open until the total reaches six.");
  });

  it("sends a generated paste-weighted row to simulation", async () => {
    const simulatedRows: number[][] = [];
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(async () => {
      root.render(React.createElement(PasteWeightedCandidatesPanel, {
        initialPasteText: "1,2,3,4,5,6\n1,2,3,4,5,7\n8,9,10,11,12,13",
        activeHistory: generationWindow,
        onSimulateCandidate: (numbers: number[]) => simulatedRows.push(numbers),
      }));
    });

    await fillRowsFromWindow(container);
    const generateButton = Array.from(container.querySelectorAll("button"))
      .find((button) => button.textContent === "Generate paste-weighted candidates");
    expect(generateButton).toBeDefined();
    await act(async () => {
      generateButton!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });

    const simulateButton = Array.from(container.querySelectorAll("button"))
      .find((button) => button.textContent === "Simulate");
    expect(simulateButton).toBeDefined();
    await act(async () => {
      simulateButton!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });

    expect(simulatedRows).toHaveLength(1);
    expect(simulatedRows[0]).toHaveLength(6);
    expect(simulatedRows[0]).toEqual([...simulatedRows[0]].sort((left, right) => left - right));

    await act(async () => {
      root.unmount();
    });
    container.remove();
  });

  it("reports generated rows for portfolio compression", async () => {
    const generatedCounts: number[] = [];
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(async () => {
      root.render(React.createElement(PasteWeightedCandidatesPanel, {
        initialPasteText: "1,2,3,4,5,6\n1,2,3,4,5,7\n8,9,10,11,12,13",
        activeHistory: generationWindow,
        onGeneratedCandidatesChange: (candidates) => generatedCounts.push(candidates.length),
      }));
    });

    await fillRowsFromWindow(container);
    const generateButton = Array.from(container.querySelectorAll("button"))
      .find((button) => button.textContent === "Generate paste-weighted candidates");
    expect(generateButton).toBeDefined();
    await act(async () => {
      generateButton!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });

    expect(generatedCounts.at(-1)).toBeGreaterThan(0);

    const clearButton = Array.from(container.querySelectorAll("button"))
      .find((button) => button.textContent === "Clear pasted rows");
    expect(clearButton).toBeDefined();
    await act(async () => {
      clearButton!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });

    expect(generatedCounts.at(-1)).toBe(0);

    await act(async () => {
      root.unmount();
    });
    container.remove();
  });

  it("filters generated paste candidates through enabled Stage IDM controls", async () => {
    const generatedRows: number[][] = [];
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(async () => {
      root.render(React.createElement(PasteWeightedCandidatesPanel, {
        initialPasteText: Array.from({ length: 45 }, (_, index) => index + 1).join(","),
        activeHistory: generationWindow,
        stageIdealDrawState: stageState(),
        onGeneratedCandidatesChange: (candidates) => {
          generatedRows.splice(0, generatedRows.length, ...candidates.map((candidate) => candidate.main));
        },
      }));
    });

    const stageCheckbox = Array.from(container.querySelectorAll("input[type='checkbox']"))
      .find((input) => input.parentElement?.textContent?.includes("Stage IDM bucket mix")) as HTMLInputElement | undefined;
    expect(stageCheckbox).toBeDefined();
    await act(async () => {
      stageCheckbox!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });

    await fillRowsFromWindow(container);
    const generateButton = Array.from(container.querySelectorAll("button"))
      .find((button) => button.textContent === "Generate paste-weighted candidates");
    expect(generateButton).toBeDefined();
    await act(async () => {
      generateButton!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });

    expect(container.textContent).toContain("Stage IDM accepted:");
    // The row count now follows from the window's own ratio counts rather than a figure set
    // here, so it is read off the panel instead of hardcoded. What this test is really about is
    // that every generated row obeys the Stage IDM bucket mix below.
    const header = container.textContent?.match(/Candidate rows: (\d+)/);
    expect(header).not.toBeNull();
    // The header is what the ratio allocation asks for; Stage IDM is a hard filter applied after,
    // so it can legitimately return fewer. An upper bound is the honest assertion here.
    expect(generatedRows.length).toBeGreaterThan(0);
    expect(generatedRows.length).toBeLessThanOrEqual(Number(header![1]));
    for (const row of generatedRows) {
      expect(row.filter((number) => number >= 9 && number <= 16)).toHaveLength(2);
      expect(row.filter((number) => number >= 17 && number <= 24)).toHaveLength(2);
      expect(row.filter((number) => number >= 25 && number <= 32)).toHaveLength(1);
      expect(row.filter((number) => number >= 33 && number <= 38)).toHaveLength(1);
    }

    await act(async () => {
      root.unmount();
    });
    container.remove();
  });
});


describe("asking for rows per odd/even ratio", () => {
  // Two draws at 3:3 and one at 5:1, so the window permits three rows in total.
  const windowHistory = [
    draw([1, 3, 5, 2, 4, 6]),
    draw([7, 9, 11, 8, 10, 12]),
    draw([13, 15, 17, 19, 21, 14]),
  ];
  const paste = ["1,3,5,2,4,6", "7,9,11,8,10,12", "13,15,17,19,21,14", "23,25,27,22,24,26"].join("\n");

  // React replaces the value setter on the DOM node to track changes, so assigning value
  // directly leaves onChange unfired and an assertion would read back only what the test set.
  const nativeValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  const type = async (input: HTMLInputElement, text: string) => {
    await act(async () => {
      nativeValue.call(input, text);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
  };
  const ratioBox = (container: HTMLElement, ratio: string) =>
    container.querySelector<HTMLInputElement>(`input[aria-label='Rows at ratio ${ratio}']`)!;
  const button = (container: HTMLElement, text: string) =>
    [...container.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent === text)!;

  const mount = async () => {
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    await act(async () => {
      root.render(React.createElement(PasteWeightedCandidatesPanel, {
        initialPasteText: paste, activeHistory: windowHistory, activeWindowLabel: "WFMQYH",
      }));
    });
    return { container, root };
  };

  it("offers a box per ratio the window drew, and none for any it did not", async () => {
    const { container, root } = await mount();
    expect(ratioBox(container, "3:3")).toBeTruthy();
    expect(ratioBox(container, "5:1")).toBeTruthy();
    expect(container.querySelector("input[aria-label='Rows at ratio 0:6']")).toBeNull();
    // Each box is capped at the window's own count of draws at that ratio.
    expect(ratioBox(container, "3:3").max).toBe("2");
    expect(ratioBox(container, "5:1").max).toBe("1");
    await act(async () => { root.unmount(); }); container.remove();
  });

  it("totals the rows asked for, and starts at none", async () => {
    const { container, root } = await mount();
    expect(container.textContent).toContain("Candidate rows: 0");
    await type(ratioBox(container, "3:3"), "2");
    expect(container.textContent).toContain("Candidate rows: 2");
    await type(ratioBox(container, "5:1"), "1");
    expect(container.textContent).toContain("Candidate rows: 3");
    expect(container.textContent).toContain("3 rows will be generated");
    await act(async () => { root.unmount(); }); container.remove();
  });

  it("refuses more rows than the window drew at that ratio", async () => {
    const { container, root } = await mount();
    await type(ratioBox(container, "3:3"), "9");
    // Held at the window's two draws rather than accepted and quietly trimmed later.
    expect(ratioBox(container, "3:3").value).toBe("2");
    expect(container.textContent).toContain("Candidate rows: 2");
    await act(async () => { root.unmount(); }); container.remove();
  });

  it("fills from the window and clears again", async () => {
    const { container, root } = await mount();
    await act(async () => { button(container, "Fill from WFMQYH").click(); });
    expect(ratioBox(container, "3:3").value).toBe("2");
    expect(ratioBox(container, "5:1").value).toBe("1");
    expect(container.textContent).toContain("Candidate rows: 3");
    await act(async () => { button(container, "Clear rows").click(); });
    expect(container.textContent).toContain("Candidate rows: 0");
    await act(async () => { root.unmount(); }); container.remove();
  });

  it("will not generate until some rows have been asked for", async () => {
    const { container, root } = await mount();
    expect(container.textContent).toContain("Set how many rows to build at one or more odd/even ratios.");
    await act(async () => { button(container, "Fill from WFMQYH").click(); });
    expect(container.textContent).not.toContain("Set how many rows to build at one or more odd/even ratios.");
    await act(async () => { root.unmount(); }); container.remove();
  });
});
