import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { DgaBlankSpacePanel } from "../src/components/DgaBlankSpacePanel";
import { analyzeDgaBlankSpace, BLANK_SPACE_HORIZONS } from "../src/lib/dgaBlankSpace";
import type { BlankSpaceWorkerRequest, BlankSpaceWorkerResponse } from "../src/workers/dgaBlankSpaceWorker";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const history = ["2026-11-02", "2026-11-04", "2026-11-06", "2026-11-09", "2026-11-11", "2026-11-13"]
  .map(date => ({ date, main: [1, 6, 10, 20, 30, 40], supp: [44, 45] }));
class WorkerStub {
  static instances: WorkerStub[] = [];
  onmessage?: (event: { data: BlankSpaceWorkerResponse }) => void;
  onerror?: () => void;
  postMessage = vi.fn<(request: BlankSpaceWorkerRequest) => void>();
  terminate = vi.fn();
  constructor() { WorkerStub.instances.push(this); }
  finish() {
    const request = this.postMessage.mock.calls[0][0];
    this.onmessage?.({ data: { result: analyzeDgaBlankSpace(request.history, request) } });
  }
}

describe("DGA Blank-Space Persistence Lab", () => {
  let root: ReturnType<typeof createRoot>, container: HTMLDivElement;
  const scrollIntoView = vi.fn();
  const originalScrollIntoView = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "scrollIntoView");
  beforeEach(async () => {
    WorkerStub.instances = []; vi.stubGlobal("Worker", WorkerStub);
    scrollIntoView.mockClear();
    Object.defineProperty(HTMLElement.prototype, "scrollIntoView", { configurable: true, value: scrollIntoView });
    container = document.createElement("div"); document.body.append(container); root = createRoot(container);
    await act(async () => root.render(React.createElement(DgaBlankSpacePanel, { history, activeHistory: history.slice(-4), asOfDate: "2026-11-19" })));
  });
  afterEach(async () => {
    await act(async () => root.unmount()); container.remove(); vi.unstubAllGlobals();
    if (originalScrollIntoView) Object.defineProperty(HTMLElement.prototype, "scrollIntoView", originalScrollIntoView);
    else Reflect.deleteProperty(HTMLElement.prototype, "scrollIntoView");
  });
  const open = () => act(async () => container.querySelector<HTMLButtonElement>('button[aria-expanded="false"]')!.click());

  it("starts closed and runs only the active history when explicitly opened", async () => {
    expect(WorkerStub.instances).toHaveLength(0);
    await open();
    expect(WorkerStub.instances[0].postMessage.mock.calls[0][0].history).toEqual(history.slice(-4));
    expect(container.textContent).toContain("freezing past-only");
    await act(async () => WorkerStub.instances[0].finish());
    expect(container.textContent).toContain("Observe-only · DBSP-1");
    expect(container.textContent).toContain("No selections, exclusions, scores or generator settings are changed");
    expect(container.querySelectorAll('table[aria-label="Blank-space contour and frozen projection"] tbody tr')).toHaveLength(45);
    expect(container.textContent).toContain("Not recorded");
    expect(container.textContent).toContain("D6/13");
    expect(container.textContent).toContain("All history");
  });

  it("changes local history and horizon, and ignores stale work after a source change", async () => {
    await open();
    const stale = WorkerStub.instances[0];
    const all = [...container.querySelectorAll<HTMLInputElement>('input[type="radio"]')].find(input => input.parentElement?.textContent === "All history")!;
    await act(async () => all.click());
    expect(stale.terminate).toHaveBeenCalledOnce();
    await act(async () => stale.finish());
    expect(container.textContent).not.toContain("Observe-only · DBSP-1");
    const latest = WorkerStub.instances.at(-1)!;
    expect(latest.postMessage.mock.calls[0][0].history).toEqual(history);
    await act(async () => latest.finish());
    const horizon = [...container.querySelectorAll<HTMLSelectElement>("select")].find(select => select.labels?.[0].textContent === "Forward check")!;
    await act(async () => { horizon.value = "1"; horizon.dispatchEvent(new Event("change", { bubbles: true })); });
    expect(container.textContent).toContain("Stayed blank through +1");
    const inspect = [...container.querySelectorAll<HTMLButtonElement>("button")].filter(button => button.textContent === "Inspect").at(-1)!;
    await act(async () => inspect.click());
    expect(container.querySelector('[aria-label="Inspected blank pocket"]')?.textContent).toContain("Blank through +1");
    const app = readFileSync("src/App.tsx", "utf8");
    expect(app).toContain("<DgaBlankSpacePanel history={realHistory} activeHistory={realFilteredHistory} asOfDate={planningDrawContext.todayIso} />");
    expect(app.indexOf("<DgaBlankSpacePanel")).toBeLessThan(app.indexOf("<DGAMonthlyBucketStateGrid"));
  });

  it("displays worker failure without generating substitute data", async () => {
    await open();
    await act(async () => WorkerStub.instances[0].onerror?.());
    expect(container.querySelector('[role="alert"]')?.textContent).toContain("No result was substituted");
    expect(container.textContent).not.toContain("Fully observed checks");
  });

  it("reveals the selected result, keeps button feedback, and allows repeat inspection", async () => {
    await open();
    await act(async () => WorkerStub.instances[0].finish());
    expect(scrollIntoView).not.toHaveBeenCalled();
    const buttons = () => [...container.querySelectorAll<HTMLButtonElement>(".blank-space__inspect-button")];
    const button = buttons().find(item => item.getAttribute("aria-pressed") === "false")!;
    const selectedRow = button.closest("tr")!;
    const cutoff = selectedRow.querySelector("td")!.textContent!;
    const result = container.querySelector<HTMLElement>('[aria-label="Inspected blank pocket"]')!;
    await act(async () => button.click());
    expect(result.querySelector("h4")?.textContent).toContain(cutoff);
    expect(result.id).toBe(button.getAttribute("aria-controls"));
    expect(document.activeElement).toBe(result);
    expect(selectedRow.getAttribute("aria-selected")).toBe("true");
    expect(button.textContent).toBe("Inspecting");
    expect(button.classList.contains("windfall-hig-button--primary")).toBe(true);
    expect(buttons().filter(item => item.textContent === "Inspecting")).toHaveLength(1);
    expect(scrollIntoView).toHaveBeenLastCalledWith({ block: "start", behavior: "smooth" });
    await act(async () => button.click());
    expect(scrollIntoView).toHaveBeenCalledTimes(2);
    expect(result.querySelector("h4")?.textContent).toContain(cutoff);

    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    await act(async () => button.click());
    expect(scrollIntoView).toHaveBeenLastCalledWith({ block: "start", behavior: "auto" });
  });

  it("explains the D heading, and says when the pocket on screen is older than the latest draw", async () => {
    // A last draw packed tightly enough that every bounded gap is one number wide leaves no
    // pocket at the cutoff. That is the state which puts a historical pocket on screen, and the
    // state in which the last D column is not the newest draw.
    const packed = [...history, { date: "2026-11-16", main: [1, 3, 5, 7, 9, 11], supp: [13, 15] }];
    const own = document.createElement("div");
    document.body.append(own);
    const ownRoot = createRoot(own);
    await act(async () => ownRoot.render(React.createElement(DgaBlankSpacePanel,
      { history: packed, activeHistory: packed, asOfDate: "2026-11-19" })));
    await act(async () => own.querySelector<HTMLButtonElement>('button[aria-expanded="false"]')!.click());
    await act(async () => WorkerStub.instances[WorkerStub.instances.length - 1].finish());

    expect(own.textContent).toContain("No bounded empty corridor meets the three-draw, two-number minimum at this cutoff");
    expect(own.textContent).toContain("The most recent pocket from earlier in the history is shown below instead");
    const inspection = own.querySelector<HTMLElement>('[aria-label="Inspected blank pocket"]')!;
    expect(inspection.querySelector("h4")?.textContent).toContain("Historical pocket");
    expect(inspection.querySelector("h4")?.textContent).not.toContain("Current pocket");

    // The column heading that prompted this note.
    expect(inspection.textContent).toContain("chronological number in the full loaded real history");
    expect(inspection.textContent).toContain("need not be the newest draw on record");
    expect(inspection.querySelector('th[scope="col"] span')).toBeTruthy();

    await act(async () => ownRoot.unmount());
    own.remove();
  });

  it("keeps the Current pocket heading when a pocket is still open at the cutoff", async () => {
    await open();
    await act(async () => WorkerStub.instances[0].finish());

    const inspection = container.querySelector<HTMLElement>('[aria-label="Inspected blank pocket"]')!;
    expect(inspection.querySelector("h4")?.textContent).toContain("Current pocket");
    expect(container.textContent).not.toContain("The most recent pocket from earlier in the history");
    // The D explanation is there either way; it is about the heading, not the pocket's age.
    expect(inspection.textContent).toContain("chronological number in the full loaded real history");
  });

  it("offers every horizon in the dropdown and replays all of them, longest last", async () => {
    await open();
    await act(async () => WorkerStub.instances[0].finish());

    const select = [...container.querySelectorAll<HTMLSelectElement>("select")]
      .find(node => node.labels?.[0].textContent === "Forward check")!;
    const values = [...select.options].map(option => Number(option.value));
    expect(values).toEqual([...BLANK_SPACE_HORIZONS]);
    expect(values).toEqual([...values].sort((a, b) => a - b));
    expect(select.value).toBe("3");
    expect([...select.options].map(option => option.textContent))
      .toEqual(BLANK_SPACE_HORIZONS.map(n => `Next ${n} ${n === 1 ? "draw" : "draws"}`));

    // Every horizon is replayed on each run, so switching to the longest needs no new worker.
    const workers = WorkerStub.instances.length;
    await act(async () => { select.value = "26"; select.dispatchEvent(new Event("change", { bubbles: true })); });
    expect(WorkerStub.instances).toHaveLength(workers);
    expect(container.textContent).toContain("Stayed blank through +26");
  });

  it("warns that a longer forward check is not a stronger test", async () => {
    await open();
    await act(async () => WorkerStub.instances[0].finish());

    // Both the observed rate and the fair reference floor at zero as the span grows, so the
    // panel must not let a long horizon read as a harder test that was passed.
    expect(container.textContent).toContain("A longer forward check is not a stronger test");
    expect(container.textContent).toContain("nearly certain to intrude somewhere");
    expect(container.textContent).toContain("drift off the 1-45 field and are discarded");
    expect(container.textContent).toContain("never against another horizon's");
  });

  it("counts month-end trials apart from the run that produced the hypothesis", async () => {
    // Scheduled draws running from late February into March, so one cutoff is a month-end.
    const crossing = ["2026-02-18", "2026-02-20", "2026-02-23", "2026-02-25", "2026-02-27", "2026-03-02"]
      .map(date => ({ date, main: [1, 6, 10, 20, 30, 40], supp: [44, 45] }));
    const own = document.createElement("div");
    document.body.append(own);
    const ownRoot = createRoot(own);
    await act(async () => ownRoot.render(React.createElement(DgaBlankSpacePanel,
      { history: crossing, activeHistory: crossing, asOfDate: "2026-03-06" })));
    await act(async () => own.querySelector<HTMLButtonElement>('button[aria-expanded="false"]')!.click());
    await act(async () => WorkerStub.instances[WorkerStub.instances.length - 1].finish());

    const section = own.querySelector<HTMLElement>('[aria-label="Month-end pocket hypothesis"]')!;
    expect(section).toBeTruthy();
    expect(section.textContent).toContain("Written down 2026-12-02");
    expect(section.textContent).toContain("One month-end is one trial however many pockets were alive");

    // Every trial here predates the hypothesis, so the count must report no evidence rather
    // than pooling them in and looking settled.
    expect(section.textContent).toContain("produced the idea, so not evidence for it");
    expect(section.textContent).toContain("no evidence yet");
    expect(section.textContent).toContain("cannot test it");
    expect([...section.querySelectorAll("tbody td")].some(cell => cell.textContent === "idea only")).toBe(true);
    expect([...section.querySelectorAll("tbody td")].some(cell => cell.textContent === "evidence")).toBe(false);
    // The month-end row is decided by the first March draw, not by another February one.
    expect([...section.querySelectorAll("tbody th")].some(cell => cell.textContent === "2026-02-27")).toBe(true);

    await act(async () => ownRoot.unmount());
    own.remove();
  });

  it("documents the D heading, the historical fallback and the horizon range in the user manual", () => {
    const manual = readFileSync("public/user-manual.html", "utf8");
    const section = manual.slice(manual.indexOf('id="dga-blank-space"'), manual.indexOf('id="dga-drought-break"'));

    expect(section).toContain("chronological number in the <strong>full loaded real history</strong>");
    expect(section).toContain("not its position within the pocket, the month or the active history window");
    expect(section).toContain("<strong>Historical pocket</strong> rather than <strong>Current pocket</strong>");
    expect(section).toContain("nothing is invented to fill the gap");
    for (const horizon of BLANK_SPACE_HORIZONS) expect(section).toContain(String(horizon));
    expect(section).toContain("every horizon is replayed on each run");
    expect(section).toContain("A longer <strong>Forward check</strong> is not a stronger test");
    expect(section).toContain("never against another horizon's result");
  });
});
