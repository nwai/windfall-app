import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { DgaAutoSuppForwardAudit } from "../src/components/DgaAutoSuppForwardAudit";
import { parseCSVorJSON } from "../src/parseCSVorJSON";
import type { Draw } from "../src/types";
import { portfolioIsoDate, preparePortfolioHistory } from "../src/lib/evidencePortfolio";
import { buildDgaAutoSuppCurrentComparison } from "../src/lib/dgaAutoSuppLearningAudit";
import { buildAutoSuppForwardSnapshot, loadAutoSuppForwardSnapshots, saveAutoSuppForwardSnapshots } from "../src/lib/dgaAutoSuppForwardAudit";

(globalThis as {IS_REACT_ACT_ENVIRONMENT?:boolean}).IS_REACT_ACT_ENVIRONMENT=true;
const recorded=preparePortfolioHistory(parseCSVorJSON(readFileSync("src/windfall_history_lottolyzer.csv","utf8")) as Draw[]).draws;
const history=recorded.filter(draw=>portfolioIsoDate(draw.date)<"2026-10-23"), activeHistory=history.slice(-13);
const comparison=buildDgaAutoSuppCurrentComparison(history,activeHistory,[1,2,3,4,5,6,7,8]);
let root:Root, container:HTMLDivElement;
const button=(name:string)=>[...container.querySelectorAll<HTMLButtonElement>("button")].find(button=>button.textContent===name)!;
const click=async(element:HTMLElement)=>{await act(async()=>element.click());};
beforeEach(()=> {localStorage.clear();vi.useFakeTimers();vi.setSystemTime(new Date("2026-10-23T07:00:00Z"));container=document.createElement("div");document.body.append(container);root=createRoot(container);});
afterEach(async()=>{await act(async()=>root.unmount());container.remove();localStorage.clear();vi.restoreAllMocks();vi.useRealTimers();});

describe("Frozen Auto supp audit interface",()=> {
  it("requires explicit review, stores all methods once and keeps the receipt unchanged after real outcomes",async()=> {
    await act(async()=>root.render(React.createElement(DgaAutoSuppForwardAudit,{history,activeHistory,comparison})));
    expect(button("Freeze audit snapshot").disabled).toBe(true);
    await click(container.querySelector<HTMLInputElement>('input[type="checkbox"]')!);
    expect(button("Freeze audit snapshot").disabled).toBe(false);
    await click(button("Freeze audit snapshot"));
    const saved=loadAutoSuppForwardSnapshots(); expect(saved).toHaveLength(1); expect(Object.keys(saved[0].pairs)).toHaveLength(3);
    expect(saved[0].tempered?.version).toBe("TSR-1");
    expect(container.textContent).toContain("Reviewed all four pairs");
    expect(button("Snapshot frozen").disabled).toBe(true);
    expect(container.textContent).toContain("no game was purchased"); expect(container.textContent).toContain("Pending real target");
    const original=JSON.stringify(saved);
    await act(async()=>root.render(React.createElement(DgaAutoSuppForwardAudit,{history:recorded,activeHistory,comparison:buildDgaAutoSuppCurrentComparison(recorded,activeHistory,[1,2,3,4,5,6,7,8])})));
    expect(container.textContent).toContain("1 distinct scored target counted");
    expect(container.textContent).toContain("available"); expect(container.textContent).toContain("first verified snapshot");
    expect(container.textContent).toContain("TSR-1 captured scope only");
    expect(JSON.stringify(loadAutoSuppForwardSnapshots())).toBe(original);
  });
  it("refuses late freezes and resets review when the live selection changes",async()=> {
    const props={history,activeHistory,comparison};
    await act(async()=>root.render(React.createElement(DgaAutoSuppForwardAudit,props)));
    await click(container.querySelector<HTMLInputElement>('input[type="checkbox"]')!);
    const changed=buildDgaAutoSuppCurrentComparison(history,activeHistory,[11,12,13,14,15,16,17,18]);
    await act(async()=>root.render(React.createElement(DgaAutoSuppForwardAudit,{...props,comparison:changed})));
    expect(container.querySelector<HTMLInputElement>('input[type="checkbox"]')!.checked).toBe(false);
    await click(container.querySelector<HTMLInputElement>('input[type="checkbox"]')!);
    vi.setSystemTime(new Date("2026-10-23T09:30:00Z"));
    await click(button("Freeze audit snapshot"));
    expect(container.querySelector('[role="status"]')?.textContent).toContain("Entry close has passed");
    expect(loadAutoSuppForwardSnapshots()).toHaveLength(0);
  });
  it("reports storage failures without falsely saving or discarding existing data",async()=> {
    await act(async()=>root.render(React.createElement(DgaAutoSuppForwardAudit,{history,activeHistory,comparison})));
    await click(container.querySelector<HTMLInputElement>('input[type="checkbox"]')!);
    vi.spyOn(Storage.prototype,"setItem").mockImplementation(()=>{throw new Error("Storage quota reached");});
    await click(button("Freeze audit snapshot"));
    expect(container.querySelector('[role="status"]')?.textContent).toBe("Storage quota reached");
    expect(loadAutoSuppForwardSnapshots()).toHaveLength(0);
    expect(button("Freeze audit snapshot")).toBeTruthy();
  });
  it("renders legacy receipts without backfilled tempered pairs or a misleading shared denominator",async()=> {
    const legacy=buildAutoSuppForwardSnapshot(history,activeHistory,comparison.selectedNumbers,"2026-10-23T07:00:00Z",true);
    delete legacy.tempered;
    saveAutoSuppForwardSnapshots([legacy]);
    const before=JSON.stringify(loadAutoSuppForwardSnapshots());
    await act(async()=>root.render(React.createElement(DgaAutoSuppForwardAudit,{
      history:recorded,activeHistory,comparison:buildDgaAutoSuppCurrentComparison(recorded,activeHistory,comparison.selectedNumbers),
    })));
    expect(container.textContent).toContain("Not captured · legacy receipt");
    expect(container.textContent).not.toContain("TSR-1 captured scope only");
    expect(JSON.stringify(loadAutoSuppForwardSnapshots())).toBe(before);
  });
});
