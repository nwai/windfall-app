import { describe, expect, it } from "vitest";
import { normalizePanelSearchText, searchPanels } from "./panelSearch";
import { FAVORITE_PANEL_REGISTRY } from "./panelFavorites";

const panels = [
  { id: "a", title: "Generated Candidates", workflow: "Generation" as const },
  { id: "b", title: "User Selected Numbers", workflow: "Generation" as const },
  { id: "c", title: "Previous ±1/±2 Neighbour Diagnostics", workflow: "Validation" as const },
  { id: "d", title: "Number Trends Table", workflow: "History" as const },
  { id: "e", title: "Candidate Generation Setup", workflow: "Generation" as const },
];

describe("normalizePanelSearchText", () => {
  it("strips case, accents and punctuation so awkward titles stay reachable", () => {
    expect(normalizePanelSearchText("Previous ±1/±2 Neighbour")).toBe("previous 1 2 neighbour");
    expect(normalizePanelSearchText("  Odd/Even  ")).toBe("odd even");
  });
});

describe("searchPanels", () => {
  it("finds nothing for an empty query rather than listing everything", () => {
    expect(searchPanels("", panels)).toEqual([]);
    expect(searchPanels("   ", panels)).toEqual([]);
  });

  it("matches anywhere in the title, not just the start", () => {
    expect(searchPanels("candidates", panels).map((row) => row.panel.id)).toEqual(["a"]);
    expect(searchPanels("numbers", panels).map((row) => row.panel.id)).toEqual(["b"]);
  });

  it("ignores case", () => {
    expect(searchPanels("GENERATED", panels).map((row) => row.panel.id)).toEqual(["a"]);
  });

  it("reaches a panel whose title is full of punctuation", () => {
    expect(searchPanels("1/±2 neighbour", panels).map((row) => row.panel.id)).toEqual(["c"]);
    expect(searchPanels("1 2 neighbour", panels).map((row) => row.panel.id)).toEqual(["c"]);
  });

  it("matches a workflow name as well as a title", () => {
    const results = searchPanels("validation", panels);
    // No title contains it, so the only match is on the workflow name.
    expect(results.map((row) => row.panel.id)).toEqual(["c"]);
    expect(results[0].titleIndex).toBe(-1);
  });

  it("ranks a title match above a panel that only matches by workflow", () => {
    // "Candidate Generation Setup" holds it in the title; a and b only sit in Generation.
    const results = searchPanels("generation", panels);
    expect(results[0].panel.id).toBe("e");
    expect(results[0].titleIndex).toBeGreaterThanOrEqual(0);
    expect(results.slice(1).map((row) => row.panel.id).sort()).toEqual(["a", "b"]);
    expect(results.slice(1).every((row) => row.titleIndex === -1)).toBe(true);
  });

  it("puts an earlier title match before a later one", () => {
    const results = searchPanels("number", panels);
    // "Number Trends Table" starts with it; "User Selected Numbers" has it at the end.
    expect(results.map((row) => row.panel.id)).toEqual(["d", "b"]);
  });

  it("is stable: the same query always gives the same order", () => {
    const once = searchPanels("e", panels).map((row) => row.panel.id);
    const twice = searchPanels("e", panels).map((row) => row.panel.id);
    expect(once).toEqual(twice);
  });

  it("searches every panel the app actually shows, by default", () => {
    // The index was missing six on-screen panels; this is what stops that recurring.
    expect(searchPanels("Previous").some((row) => row.panel.id === "previous-neighbour-backtest")).toBe(true);
    expect(searchPanels("Consecutive").some((row) => row.panel.id === "consecutive-run-monthly-watch")).toBe(true);
    expect(searchPanels("Tattslotto").some((row) => row.panel.id === "tattslotto-ticket-grid-replay")).toBe(true);
    expect(FAVORITE_PANEL_REGISTRY.length).toBeGreaterThanOrEqual(62);
  });

  it("returns nothing for a query that matches no panel", () => {
    expect(searchPanels("zzzznotapanel", panels)).toEqual([]);
  });
});
