import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BucketAwareDroughtPanel } from "../src/components/BucketAwareDroughtPanel";
import { analyzeBucketAwareDrought, type BucketAwareDroughtResult } from "../src/lib/bucketAwareDrought";
import { parseCSVorJSON } from "../src/parseCSVorJSON";
import { prepareNextDrawEvidenceHistory } from "../src/lib/nextDrawEvidenceEnsemble";
import { buildEmpiricalDroughtQuotaShortlist } from "../src/lib/strictDroughtQuotaAdvice";
import { getPanelOwnership, panelCanProvideIndependentPortfolioEvidence } from "../src/lib/evidenceFamilyRegistry";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const history = prepareNextDrawEvidenceHistory(parseCSVorJSON(readFileSync("src/windfall_history_lottolyzer.csv", "utf8"))).draws
  .filter(draw => new Date(draw.date).getTime() <= new Date(2026, 9, 23).getTime());
const options = { history, targetDrawDate: "2026-10-26", targetMonthLabel: "2026-10", targetDrawOrdinal: 11, targetMonthExpectedDrawCount: 13, threshold: 6, topK: 8 };
const result = analyzeBucketAwareDrought(options);
const props = { ...options, strictNumbers: result.currentLists.strict, empiricalNumbers: buildEmpiricalDroughtQuotaShortlist(history).numbers };
class AuditWorker {
  static instances: AuditWorker[] = [];
  onmessage: ((event: { data: { result?: BucketAwareDroughtResult; error?: string } }) => void) | null = null;
  onerror: (() => void) | null = null;
  postMessage = vi.fn(); terminated = false;
  constructor() { AuditWorker.instances.push(this); }
  terminate() { this.terminated = true; }
}
let root: Root | undefined, container: HTMLDivElement;
async function mount() {
  vi.stubGlobal("Worker", AuditWorker);
  container = document.createElement("div"); document.body.append(container); root = createRoot(container);
  await act(async () => root!.render(React.createElement(BucketAwareDroughtPanel, props)));
}
const button = (text: string) => [...container.querySelectorAll("button")].find(item => item.textContent === text)!;
const open = async () => act(async () => [...container.querySelectorAll("button")].find(item => item.textContent?.includes("Review"))!.click());
const finish = async () => act(async () => AuditWorker.instances[AuditWorker.instances.length - 1].onmessage!({ data: { result } }));
afterEach(async () => { await act(async () => root?.unmount()); container?.remove(); vi.unstubAllGlobals(); AuditWorker.instances = []; });

describe("monthly bucket reach and context panel", () => {
  it("starts closed, computes in a worker only on request, and includes N1 outside Strict", async () => {
    await mount(); expect(AuditWorker.instances).toHaveLength(0);
    await open(); expect(AuditWorker.instances).toHaveLength(1);
    expect(AuditWorker.instances[0].postMessage).toHaveBeenCalledWith(options);
    await finish();
    expect(container.textContent).toContain("28 complete months");
    expect(container.querySelectorAll('.windfall-bucket-drought__matrix tbody tr')).toHaveLength(45);
    const n1 = container.querySelector('tr[data-number="1"]')!;
    expect(n1.textContent).toContain("Never (28 months)");
    expect(n1.querySelector('[aria-label="One appearance below the watched bucket"]')).not.toBeNull();
    expect(n1.querySelector('[aria-label="In current Strict shortlist"]')).toBeNull();
    expect(container.querySelector('[aria-label="Bucket reach inspection"]')!.textContent).toContain("0/28");
    expect(container.textContent).toContain("does not mean zero next-draw probability");
    expect(container.textContent).toContain("all generation weights remain unchanged");
  });

  it("keeps inspection local, filters never-reached rows and exposes the retrospective audit", async () => {
    await mount(); await open(); await finish();
    await act(async () => {
      const select = container.querySelector<HTMLSelectElement>('select[aria-label="Filter bucket reach numbers"]')!;
      select.value = "never"; select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(container.querySelectorAll('.windfall-bucket-drought__matrix tbody tr')).toHaveLength(1);
    await act(async () => button("Ranking audit").click());
    expect(container.textContent).toContain("351 scored draws");
    expect(container.textContent).toContain("Original Strict");
    expect(container.textContent).toContain("Context-ranked Strict");
    expect(container.textContent).toContain("not prospective proof");
    expect(container.textContent).not.toContain("Apply boost");
    expect(container.querySelectorAll('[aria-label="Bucket-aware drought target ledger"] tbody tr')).toHaveLength(60);
    expect(AuditWorker.instances).toHaveLength(1);
  });

  it("updates source badges without changing the audit scope and rejects stale history responses", async () => {
    await mount(); await open(); await finish();
    await act(async () => root!.render(React.createElement(BucketAwareDroughtPanel, { ...props, empiricalNumbers: [] })));
    expect(AuditWorker.instances).toHaveLength(1);
    expect(container.querySelectorAll('[aria-label="In current Empirical shortlist"]')).toHaveLength(0);
    const old = AuditWorker.instances[0], changed = history.slice(0, -1);
    await act(async () => root!.render(React.createElement(BucketAwareDroughtPanel, { ...props, history: changed })));
    expect(old.terminated).toBe(true); expect(container.textContent).toContain("Reading real draw history");
    await act(async () => old.onmessage!({ data: { result } }));
    expect(container.textContent).toContain("Reading real draw history");
    expect(container.textContent).not.toContain("28 complete months");
    await act(async () => AuditWorker.instances[1].onmessage!({ data: { result: analyzeBucketAwareDrought({ ...options, history: changed }) } }));
    expect(container.textContent).toContain("380 real draws");
  });

  it("reports failure without fabricated evidence and offers a fresh worker retry", async () => {
    await mount(); await open();
    await act(async () => AuditWorker.instances[0].onerror!());
    expect(container.querySelector('[role="alert"]')?.textContent).toContain("No result was substituted");
    expect(container.querySelector('.windfall-bucket-drought__matrix')).toBeNull();
    await act(async () => button("Retry audit").click());
    expect(AuditWorker.instances[0].terminated).toBe(true); expect(AuditWorker.instances).toHaveLength(2);
    await finish(); expect(container.querySelector('.windfall-bucket-drought__matrix')).not.toBeNull();
  });

  it("does not display a current factor when the monthly prefix is incomplete", async () => {
    await mount(); await open();
    const incomplete = analyzeBucketAwareDrought({ ...options, history: history.filter(draw => draw.date !== "10/12/26") });
    await act(async () => AuditWorker.instances[0].onmessage!({ data: { result: incomplete } }));
    const inspection = container.querySelector('[aria-label="Bucket reach inspection"]')!.textContent!;
    expect(inspection).toContain("Current-state audit unavailable");
    expect(inspection).not.toContain("context factor");
  });

  it("registers shared dependencies without creating an independent evidence vote", () => {
    expect(getPanelOwnership("bucket-aware-drought")).toMatchObject({ primaryFamily: "drought", role: "consumer", allowedUse: "observe-only", dependencies: ["monthly-stage"] });
    expect(panelCanProvideIndependentPortfolioEvidence("bucket-aware-drought")).toBe(false);
    expect(readFileSync("public/user-manual.html", "utf8")).toContain('id="bucket-aware-drought"');
  });
});
