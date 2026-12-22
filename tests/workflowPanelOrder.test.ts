import { readFileSync } from "node:fs";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { getPanelOwnership, PANEL_OWNERSHIP_MANIFEST } from "../src/lib/evidenceFamilyRegistry";
import { FAVORITE_PANEL_REGISTRY } from "../src/lib/panelFavorites";
import { searchPanels } from "../src/lib/panelSearch";

const app = ts.createSourceFile("src/App.tsx", readFileSync("src/App.tsx", "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const attribute = (node: ts.JsxOpeningLikeElement, name: string) => node.attributes.properties.find(
  (prop): prop is ts.JsxAttribute => ts.isJsxAttribute(prop) && prop.name.getText(app) === name,
)?.initializer;
const literal = (node: ts.JsxOpeningLikeElement, name: string) => {
  const value = attribute(node, name);
  return value && ts.isStringLiteral(value) ? value.text : undefined;
};

function findShell(node: ts.Node): ts.JsxElement | undefined {
  if (ts.isJsxElement(node) && literal(node.openingElement, "className") === "windfall-app-shell") return node;
  return ts.forEachChild(node, findShell);
}

function panelTitle(node: ts.JsxOpeningLikeElement): string {
  const value = attribute(node, "title");
  if (value && ts.isStringLiteral(value)) return value.text;
  if (value && ts.isJsxExpression(value) && value.expression && ts.isJsxElement(value.expression)) {
    const firstText = value.expression.children.find(ts.isJsxText)?.text ?? "";
    return firstText.trim().replace(/\s*\($/, "").replaceAll("&amp;", "&");
  }
  throw new Error(`No display title found for ${node.getText(app)}`);
}

function readWorkflows() {
  const shell = findShell(app);
  if (!shell) throw new Error("Windfall app shell not found");
  const workflows: Array<{ id: string; title: string; panels: Array<{ id: string; title: string }> }> = [];
  for (const child of shell.children) {
    const node = ts.isJsxElement(child) ? child.openingElement : ts.isJsxSelfClosingElement(child) ? child : undefined;
    if (!node) continue;
    const tag = node.tagName.getText(app);
    if (tag === "WorkflowAnchor") {
      workflows.push({ id: literal(node, "id")!, title: panelTitle(node), panels: [] });
    } else if (tag === "CollapsibleSection" || tag === "TracePanel") {
      const workflow = workflows.at(-1);
      if (!workflow) throw new Error("Panel is missing a workflow heading");
      const title = tag === "TracePanel" ? "Trace" : panelTitle(node);
      const id = tag === "TracePanel" ? "trace" : literal(node, "panelId") ?? (literal(node, "chrome") === "bodyOnly" ? "diamond-grid-analysis" : undefined);
      if (!id) throw new Error(`Panel ${title} is missing an id`);
      workflow.panels.push({ id, title });
    }
  }
  return workflows;
}

describe("top-level workflow panel order", () => {
  it("follows the registry's workflow order within each home, not the alphabet", () => {
    // Panels sit in the order the work is done. Alphabetical ordering was tried and put
    // User Selected Numbers after Generated Candidates, which inverts the actual sequence.
    const workflows = readWorkflows();
    expect(workflows.map(workflow => workflow.id)).toEqual([
      "workflow-history", "workflow-signals", "workflow-validation", "workflow-generation", "workflow-dga", "workflow-patterns",
    ]);
    for (const workflow of workflows) {
      const home = workflow.id.replace("workflow-", "");
      const ids = workflow.panels.map(panel => panel.id);
      expect(ids.length).toBeGreaterThan(0);
      const expected = PANEL_OWNERSHIP_MANIFEST
        .filter(panel => panel.currentHome === home && ids.includes(panel.panelId))
        .map(panel => panel.panelId);
      expect(expected, `${home} is not fully covered by the manifest`).toHaveLength(ids.length);
      expect(ids, home).toEqual(expected);
      for (const panel of workflow.panels) {
        expect(getPanelOwnership(panel.id)?.currentHome, panel.id).toBe(home);
      }
    }
  });

  it("keeps the sequence that alphabetical ordering broke", () => {
    const generation = readWorkflows().find(workflow => workflow.id === "workflow-generation")!;
    const ids = generation.panels.map(panel => panel.id);
    // Choose numbers before generating from them, and read the results after.
    expect(ids.indexOf("user-selected-numbers")).toBeLessThan(ids.indexOf("generated-candidates"));
    expect(ids.indexOf("candidate-generation-influences")).toBeLessThan(ids.indexOf("generated-candidates"));
    expect(ids.indexOf("selection-insights")).toBeLessThan(ids.indexOf("candidate-generation-influences"));
    // The grid is the headline panel of its own section, so it leads.
    const dga = readWorkflows().find(workflow => workflow.id === "workflow-dga")!;
    expect(dga.panels[0].id).toBe("diamond-grid-analysis");
  });

  it("can find every on-screen panel by name", () => {
    // Six panels were on screen but absent from the index, so they could be neither
    // favourited nor searched for. Panels are in workflow order now, which makes the
    // search the way to locate one by name, so the index must stay complete.
    const onScreen = readWorkflows().flatMap(workflow => workflow.panels.map(panel => panel.id));
    const indexed = new Set(FAVORITE_PANEL_REGISTRY.map(panel => panel.id));
    expect(onScreen.filter(id => !indexed.has(id))).toEqual([]);
    for (const id of onScreen) {
      const meta = FAVORITE_PANEL_REGISTRY.find(panel => panel.id === id)!;
      expect(searchPanels(meta.title).some(result => result.panel.id === id), id).toBe(true);
    }
  });

  it("lists the same panels in the manual, with working links", () => {
    const manual = new DOMParser().parseFromString(readFileSync("public/user-manual.html", "utf8"), "text/html");
    const rows = Array.from(manual.querySelectorAll<HTMLTableRowElement>("#app-panel-order + p + table tbody tr"));
    const expected = readWorkflows().flatMap(workflow => workflow.panels.map(panel => [workflow.title, panel.title]));
    expect(rows.map(row => [row.cells[0].textContent, row.cells[2].textContent])).toEqual(expected);
    rows.forEach((row, index) => {
      expect(Number(row.cells[1].textContent)).toBe(index + 1);
      const anchor = row.querySelector("a")?.getAttribute("href");
      expect(anchor).toMatch(/^#/);
      expect(manual.getElementById(anchor!.slice(1))).not.toBeNull();
    });
  });
});
