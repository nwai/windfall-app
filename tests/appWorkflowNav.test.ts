import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AppWorkflowNav } from "../src/components/layout/AppWorkflowNav";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const css = readFileSync(resolve(process.cwd(), "src/index.css"), "utf8");
const block = (selector: string): string => {
  const at = css.indexOf(`${selector} {`);
  return at < 0 ? "" : css.slice(at, css.indexOf("}", at));
};

const WORKFLOWS = ["history", "signals", "validation", "generation", "dga", "patterns"];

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
  document.querySelectorAll("[data-test-anchor]").forEach((node) => node.remove());
  window.location.hash = "";
  setPage({ scrollY: 0, innerHeight: 800, scrollHeight: 10000 });
});

/** jsdom has no layout, so the page geometry the spy reads is set explicitly. */
const setPage = ({ scrollY, innerHeight, scrollHeight }: { scrollY: number; innerHeight: number; scrollHeight: number }) => {
  Object.defineProperty(window, "scrollY", { value: scrollY, configurable: true });
  Object.defineProperty(window, "innerHeight", { value: innerHeight, configurable: true });
  Object.defineProperty(document.documentElement, "scrollHeight", { value: scrollHeight, configurable: true });
};

/** Place the six section anchors at known page positions, jsdom having no layout. */
const placeAnchors = (tops: Record<string, number>) => {
  for (const workflow of WORKFLOWS) {
    const anchor = document.createElement("div");
    anchor.id = `workflow-${workflow}`;
    anchor.setAttribute("data-test-anchor", "true");
    anchor.getBoundingClientRect = () => ({ top: tops[workflow], bottom: tops[workflow], left: 0, right: 0, width: 0, height: 0, x: 0, y: tops[workflow], toJSON: () => ({}) });
    document.body.append(anchor);
  }
};

const links = () => [...container.querySelectorAll<HTMLAnchorElement>(".windfall-workflow-nav__link")];
const current = () => links().find((link) => link.getAttribute("aria-current") === "page")?.textContent ?? null;

describe("the workflow bar's look", () => {
  it("is a pill, not a rounded rectangle", () => {
    expect(block(".windfall-workflow-nav")).toContain("border-radius: 999px");
    expect(block(".windfall-workflow-nav__link")).toContain("border-radius: 999px");
  });

  it("builds its depth from layers rather than one flat shadow", () => {
    const shell = block(".windfall-workflow-nav");
    expect(shell).toContain("0 0 0 0.5px");        // hairline ring
    expect(shell).toContain("0 10px 28px");        // soft lift
    expect(shell).toContain("inset 0 1px 0");      // top highlight
  });

  it("drops the uppercase shouting for sentence-case chips", () => {
    const link = block(".windfall-workflow-nav__link");
    expect(link).toContain("text-transform: none");
    expect(link).toContain("font-size: 12.5px");
    expect(link).not.toContain("letter-spacing: 0.03em");
  });

  it("keeps every chip on its own workflow colour, which is how you tell where you are", () => {
    expect(block(".windfall-workflow-nav__link")).toContain("color: var(--wf-section-title)");
    for (const workflow of WORKFLOWS) {
      expect(css).toContain(`[data-workflow-home="${workflow}"] { --wf-section-title: var(--wf-workflow-${workflow}); }`);
    }
  });

  it("marks the current section with fill, ring, weight and scale, never colour alone", () => {
    const knob = block('.windfall-workflow-nav__link[aria-current="page"]');
    expect(knob).toContain("background: #fff");
    expect(knob).toContain("box-shadow: 0 0 0 0.5px var(--wf-section-title)");
    expect(knob).toContain("font-weight: 700");
    expect(knob).toContain("transform: scale(1.04)");
  });

  it("stops moving for anyone who asked for less motion", () => {
    // the file has more than one reduced-motion block; find the one for this bar
    const blocks = css.split("@media (prefers-reduced-motion: reduce)").slice(1);
    const navBlock = blocks.find((part) => part.slice(0, 500).includes(".windfall-workflow-nav__link"));
    expect(navBlock, "no reduced-motion rule covers the workflow nav").toBeTruthy();
    expect(navBlock!.slice(0, 500)).toContain("transition: none");
    expect(navBlock!.slice(0, 500)).toContain("transform: none");
  });
});

describe("the bar says which section you are in", () => {
  it("renders the six workflow chips with their labels", async () => {
    placeAnchors({ history: 10, signals: 900, validation: 1800, generation: 2700, dga: 3600, patterns: 4500 });
    await act(async () => root.render(React.createElement(AppWorkflowNav)));
    expect(links().map((link) => link.textContent)).toEqual(["History", "Signals", "Validation", "Generation", "DGA", "Patterns"]);
  });

  it("marks the last section whose top has passed under the bar", async () => {
    placeAnchors({ history: -2000, signals: -900, validation: -10, generation: 800, dga: 1700, patterns: 2600 });
    await act(async () => root.render(React.createElement(AppWorkflowNav)));
    expect(current()).toBe("Validation");
  });

  it("marks exactly one chip at a time", async () => {
    placeAnchors({ history: -2000, signals: -900, validation: -10, generation: 800, dga: 1700, patterns: 2600 });
    await act(async () => root.render(React.createElement(AppWorkflowNav)));
    expect(links().filter((link) => link.getAttribute("aria-current") === "page")).toHaveLength(1);
  });

  it("falls back to the first chip above the first section rather than marking none", async () => {
    placeAnchors({ history: 600, signals: 1500, validation: 2400, generation: 3300, dga: 4200, patterns: 5100 });
    await act(async () => root.render(React.createElement(AppWorkflowNav)));
    expect(current()).toBe("History");
  });

  it("follows the page as it scrolls", async () => {
    const tops: Record<string, number> = { history: -2000, signals: -900, validation: -10, generation: 800, dga: 1700, patterns: 2600 };
    placeAnchors(tops);
    await act(async () => root.render(React.createElement(AppWorkflowNav)));
    expect(current()).toBe("Validation");

    // scroll far enough that DGA's anchor passes under the bar
    document.querySelectorAll<HTMLElement>("[data-test-anchor]").forEach((anchor) => {
      const workflow = anchor.id.replace("workflow-", "");
      const top = tops[workflow] - 1800;
      anchor.getBoundingClientRect = () => ({ top, bottom: top, left: 0, right: 0, width: 0, height: 0, x: 0, y: top, toJSON: () => ({}) });
    });
    await act(async () => { window.dispatchEvent(new Event("scroll")); await new Promise((r) => setTimeout(r, 40)); });
    expect(current()).toBe("DGA");
  });

  it("marks Patterns at the foot of the page, where its anchor can never reach the line", async () => {
    // The bug Kono found. Patterns is the last section and its panels start closed, so
    // clicking it bottoms the page out with the anchor still below the bar. The rule
    // "last anchor above the line" therefore picked DGA, and the knob never moved.
    placeAnchors({ history: -5000, signals: -4000, validation: -3000, generation: -2000, dga: -900, patterns: 420 });
    setPage({ scrollY: 9200, innerHeight: 800, scrollHeight: 10000 });
    await act(async () => root.render(React.createElement(AppWorkflowNav)));
    expect(current()).toBe("Patterns");
  });

  it("does not claim the last section merely because it is on screen mid-page", async () => {
    // Same anchors, but the page has plenty of scroll left: DGA is still the answer.
    placeAnchors({ history: -5000, signals: -4000, validation: -3000, generation: -2000, dga: -900, patterns: 420 });
    setPage({ scrollY: 5000, innerHeight: 800, scrollHeight: 20000 });
    await act(async () => root.render(React.createElement(AppWorkflowNav)));
    expect(current()).toBe("DGA");
  });

  it("follows a click whose target is already in view, where no scroll event fires", async () => {
    placeAnchors({ history: -5000, signals: -4000, validation: -3000, generation: -2000, dga: -900, patterns: 420 });
    setPage({ scrollY: 9200, innerHeight: 800, scrollHeight: 10000 });
    await act(async () => root.render(React.createElement(AppWorkflowNav)));
    await act(async () => {
      window.location.hash = "#workflow-signals";
      window.dispatchEvent(new Event("hashchange"));
    });
    expect(current()).toBe("Signals");
  });

  it("ignores a hash that is not one of the six sections", async () => {
    placeAnchors({ history: -2000, signals: -900, validation: -10, generation: 800, dga: 1700, patterns: 2600 });
    await act(async () => root.render(React.createElement(AppWorkflowNav)));
    expect(current()).toBe("Validation");
    await act(async () => {
      window.location.hash = "#panel-prediction-journal";
      window.dispatchEvent(new Event("hashchange"));
    });
    expect(current()).toBe("Validation");
  });

  it("survives a page with no section anchors at all", async () => {
    await act(async () => root.render(React.createElement(AppWorkflowNav)));
    expect(links()).toHaveLength(6);
    expect(current()).toBe("History");
  });
});
