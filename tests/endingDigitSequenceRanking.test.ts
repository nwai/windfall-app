import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { EndingDigitSequencePanel } from "../src/components/EndingDigitSequencePanel";
import { predictNextEndingDigitSequence } from "../src/lib/endingDigitSequences";
import type { EndingDigitRankingRequest, EndingDigitRankingResponse } from "../src/workers/endingDigitRankingWorker";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const draws = [
  { date: "11/2/26", main: [1, 11, 22, 33, 45, 37], supp: [8, 40] },
  { date: "11/4/26", main: [21, 12, 23, 34, 36, 38], supp: [5, 30] },
  { date: "11/6/26", main: [2, 13, 24, 36, 38, 5], supp: [7, 30] },
];

class RankingWorkerStub {
  static instances: RankingWorkerStub[] = [];
  onmessage?: (event: { data: EndingDigitRankingResponse }) => void;
  onerror?: () => void;
  postMessage = vi.fn<(request: EndingDigitRankingRequest) => void>();
  terminate = vi.fn();

  constructor() { RankingWorkerStub.instances.push(this); }
}

describe("Within-draw ending ranking controls", () => {
  let container: HTMLDivElement;
  let root: ReturnType<typeof createRoot>;
  const button = () => [...container.querySelectorAll("button")].find(element => /^(Rank ending candidates|Ranking…)$/i.test(element.textContent ?? ""))!;
  const results = () => container.querySelector<HTMLElement>(`[id="${button().getAttribute("aria-controls")}"]`)!;
  const click = () => act(async () => button().click());

  beforeEach(async () => {
    RankingWorkerStub.instances = [];
    vi.stubGlobal("Worker", RankingWorkerStub);
    container = document.createElement("div");
    root = createRoot(container);
    await act(async () => root.render(React.createElement(EndingDigitSequencePanel, { draws })));
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
  });

  it("shows immediate feedback and places the real ranking before the other diagnostics", async () => {
    expect(results().textContent).toBe("");
    await click();

    expect(button().textContent).toBe("Ranking…");
    expect(button().disabled).toBe(true);
    expect(results().getAttribute("aria-busy")).toBe("true");
    expect(results().previousElementSibling?.textContent).toBe("Running the walk-forward backtest…");
    const worker = RankingWorkerStub.instances[0];
    const [request] = worker.postMessage.mock.calls[0];
    expect(request).toEqual({ draws, options: { includeSupp: true, sequenceLength: "auto", recentWindow: 20, halfLife: 12 } });

    const result = predictNextEndingDigitSequence(request.draws, request.options);
    await act(async () => worker.onmessage?.({ data: { result } }));
    expect(worker.terminate).toHaveBeenCalledOnce();
    expect(button().disabled).toBe(false);
    expect(results().getAttribute("aria-busy")).toBe("false");
    expect(results().textContent).toContain("Best-Supported Ending Run Candidates");
    expect(results().textContent).toContain(result.topSequence?.digits.join("-"));
    expect(container.textContent?.indexOf("Best-Supported Ending Run Candidates")).toBeLessThan(container.textContent?.indexOf("Terminal Structure Transition Lab") ?? -1);
  });

  it("cancels stale work when settings change and allows retry after a worker error", async () => {
    await click();
    const stale = RankingWorkerStub.instances[0];
    const halfLife = container.querySelector<HTMLSelectElement>("#ending-sequence-half-life")!;
    await act(async () => {
      halfLife.value = "6";
      halfLife.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(stale.terminate).toHaveBeenCalledOnce();
    expect(button().textContent).toBe("Rank ending candidates");
    await act(async () => stale.onmessage?.({ data: { result: predictNextEndingDigitSequence(draws) } }));
    expect(results().textContent).toBe("");

    await click();
    const current = RankingWorkerStub.instances[1];
    expect(current.postMessage.mock.calls[0][0].options.halfLife).toBe(6);
    await act(async () => current.onerror?.());
    expect(results().querySelector('[role="alert"]')?.textContent).toContain("No results were substituted");
    expect(button().disabled).toBe(false);
    await click();
    expect(RankingWorkerStub.instances).toHaveLength(3);
    expect(results().textContent).toBe("");
  });
});
