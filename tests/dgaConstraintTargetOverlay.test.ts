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
