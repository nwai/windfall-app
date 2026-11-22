import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { DgaBlankSpacePanel } from "../src/components/DgaBlankSpacePanel";
import { analyzeDgaBlankSpace } from "../src/lib/dgaBlankSpace";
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
});
