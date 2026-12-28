import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { BatchPrizeNullPanel } from "../src/components/BatchPrizeNullPanel";
import { BATCH_PRIZE_NULL_SELECTION_CAVEAT } from "../src/lib/batchPrizeNull";
import type { Draw } from "../src/types";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// Real history is written M/D/YY, not ISO, so that is what these fixtures use.
// An ISO fixture hid a sort that compared the dates as text, which put September
// above December and dropped the year from the ordering altogether. The rows are
// deliberately out of order, and span two years and both one- and two-digit
// months, so the ordering has real work to do.
const history: Draw[] = [
  { date: "9/4/26", main: [2, 3, 4, 6, 7, 8], supp: [10, 11] },
  { date: "12/28/26", main: [19, 34, 17, 31, 29, 5], supp: [35, 45] },
  { date: "12/30/25", main: [20, 21, 22, 23, 24, 25], supp: [26, 27] },
  { date: "12/25/26", main: [1, 2, 3, 4, 6, 7], supp: [8, 9] },
  { date: "1/2/26", main: [30, 31, 32, 33, 36, 37], supp: [38, 39] },
  { date: "12/23/26", main: [10, 11, 12, 13, 14, 15], supp: [16, 18], isSimulated: true },
];

let root: Root;
let container: HTMLDivElement;

beforeEach(() => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

const render = (generatedRows?: number[][]) => act(async () => root.render(
  React.createElement(BatchPrizeNullPanel, { history, generatedRows }),
));

const text = () => container.textContent ?? "";

const selects = () => [...container.querySelectorAll("select")];

const setSelect = async (index: number, value: string) => {
  const element = selects()[index];
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!;
    setter.call(element, value);
    element.dispatchEvent(new Event("change", { bubbles: true }));
  });
};

const typeLines = async (value: string) => {
  const area = container.querySelector("textarea")!;
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
    setter.call(area, value);
    area.dispatchEvent(new Event("input", { bubbles: true }));
  });
};

const scoreButton = () => [...container.querySelectorAll("button")]
  .find((button) => button.textContent?.includes("Score this batch"))!;

const score = async () => { await act(async () => scoreButton().click()); };

const rowFigures = (label: string): string[] => {
  const row = [...container.querySelectorAll("tr")]
    .find((candidate) => candidate.querySelector("th")?.textContent?.trim() === label);
  return [...(row?.querySelectorAll("td") ?? [])].map((cell) => cell.textContent?.trim() ?? "");
};

describe("batch prize check panel", () => {
  it("lists real draws newest first, by date and not by text, and leaves simulated ones out", async () => {
    await render();
    const options = [...selects()[1].querySelectorAll("option")].map((option) => option.value);
    // Comparing these as strings would lead with 9/4/26 and bury 1/2/26 below the
    // December rows, because the month sorts first and the year never counts.
    expect(options).toEqual(["12/28/26", "12/25/26", "9/4/26", "1/2/26", "12/30/25"]);
    expect(options).not.toContain("12/23/26");
  });

  it("starts on the latest draw, so scoring last night's batch needs no choosing", async () => {
    await render();
    expect(selects()[1].value).toBe("12/28/26");
    await typeLines("5,17,19,29,31,34");
    await score();
    expect(text()).toContain("12/28/26");
    expect(rowFigures("Div1")[0]).toBe("1");
  });

  it("will not score until there are lines", async () => {
    await render();
    expect(scoreButton().disabled).toBe(true);
    expect(text()).toContain("No lines yet.");
  });

  it("scores a pasted batch and reports the divisions won beside the expected counts", async () => {
    await render();
    await typeLines([
      "5,17,19,29,31,34", // six mains  -> Div1
      "5,17,19,29,31,35", // five + supp -> Div2
      "5,17,19,29,2,3",   // four mains  -> Div4
      "5,17,19,35,2,3",   // three + supp -> Div5
      "2,3,4,6,7,8",      // nothing
    ].join("\n"));
    expect(text()).toContain("5 of 5 rows");
    await score();

    expect(rowFigures("Div1")[0]).toBe("1");
    expect(rowFigures("Div2")[0]).toBe("1");
    expect(rowFigures("Div4")[0]).toBe("1");
    expect(rowFigures("Div5")[0]).toBe("1");
    expect(rowFigures("Div6")[0]).toBe("0");
    // Expected counts come from the line count alone: 5 x 0.00695 for Div6.
    expect(rowFigures("Div6")[1]).toBe("0.03");
    expect(rowFigures("Any prize")[0]).toBe("4");
  });

  it("never matches a candidate row's own two supplementary slots", async () => {
    // The central honesty property. This row plays 1,2,3,4,6,7 - no mains - but
    // its slots hold the drawn supplementaries 35 and 45. Counting them would
    // invent a Division 6 and overstate the any-prize rate roughly threefold.
    await render();
    await typeLines("1,2,3,4,6,7,35,45");
    await score();
    expect(rowFigures("Div6")[0]).toBe("0");
    expect(rowFigures("Any prize")[0]).toBe("0");
  });

  it("rejects unusable rows, says why, and scores only the rest", async () => {
    await render();
    await typeLines(["5,17,19,29,31,34", "1,2,3,4,5", "1,1,2,3,4,5"].join("\n"));
    expect(text()).toContain("1 of 3 rows");
    expect(text()).toContain("2 rejected");
    expect(text()).toContain("Line 2:");
    expect(text()).toContain("repeated");
    await score();
    expect(rowFigures("Div1")[0]).toBe("1");
  });

  it("shows the exact expectation beside the simulated mean so they can be compared", async () => {
    await render();
    await typeLines(Array.from({ length: 30 }, (_unused, index) => {
      const start = (index % 20) + 1;
      return [start, start + 5, start + 10, start + 15, start + 20, start + 24].join(",");
    }).join("\n"));
    await score();
    const figures = rowFigures("Any prize");
    const expected = Number(figures[1]);
    const simulated = Number(figures[2]);
    expect(expected).toBeCloseTo(30 / 85.4, 2);
    expect(Math.abs(simulated - expected)).toBeLessThanOrEqual(0.2);
    expect(text()).not.toContain("cannot be relied on");
  });

  it("always shows the look-everywhere caveat with a result", async () => {
    await render();
    expect(text()).not.toContain(BATCH_PRIZE_NULL_SELECTION_CAVEAT);
    await typeLines("5,17,19,29,31,34");
    await score();
    expect(text()).toContain(BATCH_PRIZE_NULL_SELECTION_CAVEAT);
    expect(text()).toContain("Before reading anything into that percentage");
  });

  it("states the seed and rep count so a figure can be reproduced", async () => {
    await render();
    await typeLines("5,17,19,29,31,34");
    await score();
    expect(text()).toContain("Seed");
    expect(text()).toContain("20,000 simulated draws");
  });

  it("scores the generator's lines when that source is chosen", async () => {
    await render([[5, 17, 19, 29, 31, 34], [2, 3, 4, 6, 7, 8]]);
    expect(text()).toContain("Lines in the generator (2)");
    expect(container.querySelector("textarea")).toBeNull();
    await score();
    expect(rowFigures("Div1")[0]).toBe("1");
    expect(rowFigures("Any prize")[0]).toBe("1");
  });

  it("clears a stale result when the draw is changed", async () => {
    await render();
    await typeLines("5,17,19,29,31,34");
    await score();
    expect(rowFigures("Div1")[0]).toBe("1");
    await setSelect(1, "12/25/26");
    expect(container.querySelector("table")).toBeNull();
    await score();
    expect(rowFigures("Div1")[0]).toBe("0");
  });

  it("does not describe an ordinary night as anything more", async () => {
    await render();
    await typeLines("2,3,4,6,7,8");
    await score();
    expect(text()).toContain("An ordinary night for this batch");
    expect(text()).not.toContain("significant");
  });
});
