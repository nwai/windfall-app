import { readFileSync } from "node:fs";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { getPanelOwnership } from "../src/lib/evidenceFamilyRegistry";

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
  it("alphabetizes panel titles within the existing workflow sequence and homes", () => {
    const workflows = readWorkflows();
    expect(workflows.map(workflow => workflow.id)).toEqual([
      "workflow-history", "workflow-signals", "workflow-validation", "workflow-generation", "workflow-dga", "workflow-patterns",
    ]);
    const collator = new Intl.Collator("en-AU", { sensitivity: "base", ignorePunctuation: true, numeric: true });
    for (const workflow of workflows) {
      const titles = workflow.panels.map(panel => panel.title);
      expect(titles.length).toBeGreaterThan(0);
      expect(titles, workflow.id).toEqual([...titles].sort(collator.compare));
      for (const panel of workflow.panels) {
        expect(getPanelOwnership(panel.id)?.currentHome, panel.id).toBe(workflow.id.replace("workflow-", ""));
      }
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
