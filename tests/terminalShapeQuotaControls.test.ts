import React, { act, useState } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import { afterEach, describe,expect,it } from "vitest";
import TerminalShapeQuotaControls from "../src/components/TerminalShapeQuotaControls";
import { buildTerminalShapeOptions, resolveTerminalShapeSelection, terminalRepetitionShape, type TerminalShapeOption, type TerminalShapeSelectionMode, type TerminalShapeQuotaOptions } from "../src/lib/terminalShapeQuotas";

const options: TerminalShapeQuotaOptions={enabled:false,selectedShapes:[],shapeOptions:buildTerminalShapeOptions([
  {date:"2026-10-05",main:[2,12,7,17,21,33],supp:[34,40]},
])};
const render=(overrides:Partial<TerminalShapeQuotaOptions>={},bypassed=false)=>renderToStaticMarkup(React.createElement(TerminalShapeQuotaControls,{
  options:{...options,...overrides},requested:10,bypassed,onEnabledChange:()=>undefined,onSelectionChange:()=>undefined,
}));
describe("terminal shape quota controls",()=>{
  it("shows all 18 real-count shapes, zero labels, accessible controls and an off state",()=>{
    const html=render(); expect((html.match(/terminal shape"/g)??[]).length).toBe(18);
    expect(html).toContain("Not observed"); expect(html).toContain("OFF · No terminal shape quota affects generation");
    expect(html).toContain("role=\"region\""); expect(html).toContain("About terminal repetition shapes");
    expect(html).toContain("1 valid eight-number real WFMQYH draws");
  });
  it("shows activated quota targets separately from source evidence",()=>{
    const html=render({enabled:true,selectedShapes:["2+2+1+1+1+1"]});
    expect(html).toContain("10/10"); expect(html).toContain("allocated jointly");
    expect(render({enabled:true},true)).toContain("bypasses terminal shape quotas");
    expect(render({enabled:true})).toContain("role=\"alert\"");
  });
  it("explains a genuine eight-number shape without presenting the example as historical evidence",()=>{
    const html=render();
    expect(html).toContain("2, 12, 7, 17, 21, 33, 34, 40");
    expect(html).toContain("2 and 12 both end in 2; 7 and 17 both end in 7");
    expect(html).toContain("These make the four 1s");
    expect(html).toContain("Example only, not a recorded draw");
    expect(terminalRepetitionShape([2,12,7,17,21,33,34,40])).toBe("2+2+1+1+1+1");
  });
  it("wires both generation paths, saved setup and final allocation",()=>{
    const app=readFileSync("src/App.tsx","utf8");
    expect(app).toContain("title={<b>Draw Composition Quotas</b>}");
    expect(app).toContain("useState(false)");
    expect(app).toContain("applyCompositionQuotas(processedCandidates, numCandidates");
    expect(app).toContain("applyCompositionQuotas(processed, target");
    expect(app).toContain("selectedTerminalShapes: [...selectedTerminalShapes]");
    expect(app).toContain("s.terminalShapeIndependentSettings?.enabled ?? !!s.terminalShapeQuotaEnabled");
    expect(readFileSync("src/workers/generateWorker.ts","utf8")).toContain("args.terminalShapeQuotaOptions");
    expect(readFileSync("src/hooks/useGenerateWorker.ts","utf8")).toContain("args.terminalShapeQuotaOptions");
    expect(readFileSync("public/user-manual.html","utf8")).toContain("id=\"draw-composition-quotas\"");
  });
  it("shows matching-only evidence and makes linked controls read-only without losing independent controls",()=>{
    const html=renderToStaticMarkup(React.createElement(TerminalShapeQuotaControls,{
      options:{...options,enabled:true,selectedShapes:["2+2+1+1+1+1"]},requested:10,bypassed:false,
      linkedEvidence:{sourceDraws:13,matchingDraws:1},onEnabledChange:()=>undefined,onSelectionChange:()=>undefined,
    }));
    expect(html).toContain("1 shapes observed across 1 matching draws");
    expect(html).toContain("13 valid real WFMQYH draws inspected");
    expect(html).toContain("Turn off linking");
    expect(html).toMatch(/type="checkbox" disabled="" checked=""/);
    expect(render({enabled:true,selectedShapes:["2+2+1+1+1+1"]})).not.toMatch(/type="checkbox" disabled="" checked=""/);
    const empty=renderToStaticMarkup(React.createElement(TerminalShapeQuotaControls,{
      options:{...options,enabled:true,selectedShapes:[],sourceError:"No matching real draws"},requested:10,bypassed:false,
      linkedEvidence:{sourceDraws:13,matchingDraws:0},onEnabledChange:()=>undefined,onSelectionChange:()=>undefined,
    }));
    expect(empty).toContain("Edit shapes independently");
    expect(empty).not.toContain("Select observed shapes before generating");
  });
});

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | undefined, container: HTMLDivElement;
afterEach(async () => { await act(async () => root?.unmount()); root = undefined; container?.remove(); });
function Harness({ rows = options.shapeOptions, linked = false, busy = false }: { rows?: TerminalShapeOption[]; linked?: boolean; busy?: boolean }) {
  const [mode, setMode] = useState<TerminalShapeSelectionMode>("observed");
  const [custom, setCustom] = useState<string[]>([]);
  const [basis, setBasis] = useState<"history" | "equal">("history");
  const [enabled, setEnabled] = useState(false);
  const [isLinked, setLinked] = useState(linked);
  const resolved = resolveTerminalShapeSelection(mode, custom, rows, basis);
  return React.createElement(TerminalShapeQuotaControls, {
    options: { enabled, shapeOptions: rows, ...resolved, selectionMode: mode }, requested: 5, bypassed: false,
    onEnabledChange: setEnabled, onSelectionModeChange: setMode,
    onSelectionChange: shapes => { setBasis(resolveTerminalShapeSelection("custom", shapes, rows, resolved.allocationBasis).allocationBasis); setCustom(shapes); setMode("custom"); },
    onAllocationBasisChange: setBasis, onEditIndependently: () => setLinked(false), busy,
    linkedEvidence: isLinked ? { sourceDraws: 1, matchingDraws: 1 } : undefined,
  });
}
async function mount(props: Parameters<typeof Harness>[0] = {}) {
  container = document.createElement("div"); document.body.append(container); root = createRoot(container);
  await act(async () => root!.render(React.createElement(Harness, props)));
}
const shape = (value: string) => container.querySelector<HTMLInputElement>(`input[aria-label="${value} terminal shape"]`)!;
const modeInput = () => container.querySelector<HTMLSelectElement>('select[aria-label="Terminal shape selection"]')!;
async function selectMode(value: TerminalShapeSelectionMode) {
  await act(async () => { modeInput().value = value; modeInput().dispatchEvent(new Event("change", { bubbles: true })); });
}

describe("observed, unseen and custom shape interaction", () => {
  it("selects unseen shapes with real zero evidence, without enabling generation automatically", async () => {
    await mount();
    expect(container.querySelector<HTMLInputElement>('input[type="checkbox"]')!.checked).toBe(false);
    expect(modeInput().value).toBe("observed"); expect(shape("2+2+1+1+1+1").checked).toBe(true);
    await selectMode("unseen");
    expect(container.querySelectorAll('tbody tr[data-selected="true"]')).toHaveLength(17);
    expect(shape("3+3+1+1").checked).toBe(true); expect(shape("3+3+1+1").disabled).toBe(false);
    expect(shape("2+2+1+1+1+1").checked).toBe(false);
    expect(container.querySelector<HTMLInputElement>('input[type="checkbox"]')!.checked).toBe(false);
    expect(container.textContent).toContain("equal and user-defined, not historical support");
    await act(async () => container.querySelector<HTMLInputElement>('input[type="checkbox"]')!.click());
    expect(container.textContent).not.toContain("Selected terminal shapes have no real");
    expect(container.textContent).toContain("12 selected shapes have a zero-row target at Count 5");
    expect(shape("3+3+1+1").closest("tr")?.textContent).toContain("00.0%");
  });

  it("permits a custom observed/unseen mix and preserves it across automatic group changes", async () => {
    await mount(); await selectMode("custom");
    await act(async () => shape("3+3+1+1").click());
    await act(async () => shape("2+2+1+1+1+1").click());
    expect(modeInput().value).toBe("custom");
    expect(container.querySelector<HTMLSelectElement>('select[aria-label="Terminal shape allocation shares"]')!.value).toBe("equal");
    expect(container.querySelector<HTMLOptionElement>('option[value="history"]')!.disabled).toBe(true);
    await act(async () => container.querySelector<HTMLInputElement>('input[type="checkbox"]')!.click());
    expect(container.querySelector('[role="alert"]')).toBeNull();
    expect(shape("3+3+1+1").closest("tr")?.textContent).toContain("50.0%");
    expect(shape("2+2+1+1+1+1").closest("tr")?.textContent).toContain("50.0%");
    await selectMode("observed"); expect(shape("3+3+1+1").checked).toBe(false);
    await selectMode("unseen"); expect(container.querySelectorAll('tbody tr[data-selected="true"]')).toHaveLength(17);
    await selectMode("custom"); expect(container.querySelectorAll('tbody tr[data-selected="true"]')).toHaveLength(2);
    expect(shape("3+3+1+1").checked).toBe(true);
    const later = buildTerminalShapeOptions([{date:"2026-10-05",main:[2,12,7,17,21,33],supp:[34,40]},
      {date:"2026-10-26",main:[32,33,42,12,14,31],supp:[13,3]}]);
    await act(async () => root!.render(React.createElement(Harness, { rows: later })));
    expect(container.querySelector<HTMLSelectElement>('select[aria-label="Terminal shape allocation shares"]')!.value).toBe("equal");
    expect(shape("3+3+1+1").checked).toBe(true);
  });

  it("updates group membership with new real evidence, and changes to Custom on an individual edit or Clear", async () => {
    await mount(); await selectMode("unseen");
    const rows = buildTerminalShapeOptions([{date:"2026-10-05",main:[2,12,7,17,21,33],supp:[34,40]},
      {date:"2026-10-26",main:[32,33,42,12,14,31],supp:[13,3]}]);
    await act(async () => root!.render(React.createElement(Harness, { rows })));
    expect(modeInput().value).toBe("unseen"); expect(shape("3+3+1+1").checked).toBe(false);
    await selectMode("observed"); expect(shape("3+3+1+1").checked).toBe(true);
    await act(async () => shape("3+3+1+1").click());
    expect(modeInput().value).toBe("custom"); expect(shape("2+2+1+1+1+1").checked).toBe(true);
    await act(async () => [...container.querySelectorAll("button")].find(button => button.textContent === "Clear")!.click());
    expect(modeInput().value).toBe("custom"); expect(container.querySelectorAll('tbody tr[data-selected="true"]')).toHaveLength(0);
  });

  it("requires an explicit unlink and locks generation-affecting edits while generating", async () => {
    await mount({ linked: true });
    expect(modeInput().value).toBe("linked");
    expect(modeInput().disabled).toBe(true); expect(shape("3+3+1+1").disabled).toBe(true);
    await act(async () => [...container.querySelectorAll("button")].find(button => button.textContent === "Edit shapes independently")!.click());
    expect(modeInput().disabled).toBe(false); expect(shape("3+3+1+1").disabled).toBe(false);
    expect(container.querySelector<HTMLInputElement>('input[type="checkbox"]')!.checked).toBe(false);
    await act(async () => root!.render(React.createElement(Harness, { busy: true })));
    expect(modeInput().disabled).toBe(true); expect(shape("3+3+1+1").disabled).toBe(true);
  });
});
