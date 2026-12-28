import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DGAVisualizer } from "../src/components/DGAVisualizer";

/**
 * The Constraint Builder's ticked targets reach generation as forced numbers but used to
 * leave the grid unmarked. A green ring now shows them, and where a target is also an
 * Atlas cloud member the deliberate choice takes precedence over the cloud.
 */
const GREEN = "inset 0 0 0 2px #15803d";
const BLUE = "inset 0 0 0 2px #2563eb";
/** The bar on the sticky number label, the row's other marked end. */
const GREEN_LABEL_BAR = "inset 3px 0 0 0 #15803d";

const grid = Array.from({ length: 45 }, () => Array.from({ length: 4 }, () => 0));

const render = (props: Record<string, unknown>) => renderToStaticMarkup(
  React.createElement(DGAVisualizer, {
    grid, diamonds: [], predictions: [], drawLabels: ["D1", "D2", "D3", "D4"],
    numberLabels: Array.from({ length: 45 }, (_unused, index) => String(index + 1)),
    ...props,
  } as never),
);

describe("Constraint Builder targets in the DGA grid", () => {
  it("rings a ticked target in green", () => {
    const html = render({ constraintTargetNumbers: [43, 45], showConstraintTargets: true });
    expect(html).toContain(GREEN);
  });

  it("shows nothing when the overlay is switched off", () => {
    const html = render({ constraintTargetNumbers: [43, 45], showConstraintTargets: false });
    expect(html).not.toContain(GREEN);
  });

  it("shows nothing when no target is ticked", () => {
    expect(render({ constraintTargetNumbers: [], showConstraintTargets: true })).not.toContain(GREEN);
  });

  it("lets a ticked target outrank the Atlas cloud marking on the same row", () => {
    // 43 is both a cloud member and a ticked target; 20 is only a cloud member.
    const html = render({
      constraintTargetNumbers: [43], showConstraintTargets: true,
      atlasOverlayNumbers: [43, 20], showAtlasOverlay: true,
    });
    expect(html).toContain(GREEN);
    // 20 keeps its blue ring, so the Atlas overlay is not simply suppressed.
    expect(html).toContain(BLUE);
    expect(html.split(GREEN).length - 1).toBe(1);
    expect(html.split(BLUE).length - 1).toBe(1);
  });

  it("rings nothing for numbers outside 1-45", () => {
    // Note: this holds because a grid row is always 1-45, so an out-of-range entry could
    // never match regardless of the normalising filter. Removing that filter does NOT make
    // this fail; it is documenting the guarantee, not guarding the filter.
    const html = render({ constraintTargetNumbers: [0, 46, -3, 7.5], showConstraintTargets: true });
    expect(html).not.toContain(GREEN);
  });

  it("leaves the Atlas overlay alone when no targets are ticked", () => {
    const html = render({
      constraintTargetNumbers: [], showConstraintTargets: true,
      atlasOverlayNumbers: [20], showAtlasOverlay: true,
    });
    expect(html).toContain(BLUE);
    expect(html).not.toContain(GREEN);
  });
});

/**
 * The Next column sits at the far right of a grid that is hundreds of columns wide,
 * so a ring there alone was invisible unless the view happened to be scrolled to the
 * end. Each target is now marked at both ends of its row, and the number label is
 * sticky, so the left-hand mark never scrolls away.
 */
describe("Constraint Builder targets on the row number label", () => {
  const labelCell = (html: string, numberLabel: string): string | undefined => html
    .split("<td")
    .find((chunk) => chunk.includes(`>${numberLabel}</td>`));

  it("bars the number label of a ticked target", () => {
    const html = render({ constraintTargetNumbers: [43], showConstraintTargets: true });
    expect(html).toContain(GREEN_LABEL_BAR);
    expect(labelCell(html, "43")).toContain(GREEN_LABEL_BAR);
  });

  it("marks both ends of the row, not the cells between them", () => {
    const html = render({ constraintTargetNumbers: [43], showConstraintTargets: true });
    // The label bar and the Next-column ring are different shapes, so counting each
    // separately confirms both ends are marked rather than one of them twice.
    expect(html.split(GREEN_LABEL_BAR)).toHaveLength(2);
    expect(html.split(GREEN)).toHaveLength(2);
  });

  it("leaves other rows' labels unmarked", () => {
    const html = render({ constraintTargetNumbers: [43], showConstraintTargets: true });
    expect(labelCell(html, "42")).not.toContain("#15803d");
    expect(labelCell(html, "44")).not.toContain("#15803d");
  });

  it("bars one label per ticked target", () => {
    const html = render({ constraintTargetNumbers: [7, 21, 43], showConstraintTargets: true });
    expect(html.split(GREEN_LABEL_BAR)).toHaveLength(4);
    for (const number of ["7", "21", "43"]) {
      expect(labelCell(html, number)).toContain(GREEN_LABEL_BAR);
    }
  });

  it("marks no label when the overlay is switched off or nothing is ticked", () => {
    expect(render({ constraintTargetNumbers: [43], showConstraintTargets: false }))
      .not.toContain(GREEN_LABEL_BAR);
    expect(render({ constraintTargetNumbers: [], showConstraintTargets: true }))
      .not.toContain(GREEN_LABEL_BAR);
  });

  it("names the target in the label's own accessible name and tooltip", () => {
    // The bar is a colour, so it is not the only cue: the cell carries the reason in
    // words, and the control above the grid lists the numbers in visible text.
    const chunk = labelCell(render({ constraintTargetNumbers: [43], showConstraintTargets: true }), "43")!;
    expect(chunk).toContain("Latest Draw ±1/±2 builder target");
    expect(chunk).toContain('data-constraint-target="true"');
  });

  it("keeps the focused row readable when it is also a target", () => {
    // Both marks must survive together: an edge bar and a full ring are different
    // shapes, so neither hides the other.
    const html = render({ constraintTargetNumbers: [43], showConstraintTargets: true, focusNumber: 43 });
    const chunk = labelCell(html, "43")!;
    expect(chunk).toContain(GREEN_LABEL_BAR);
    expect(chunk).toContain("#ff9800");
  });
});
