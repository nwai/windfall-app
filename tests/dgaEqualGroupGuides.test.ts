import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const SRC = readFileSync(join(__dirname, "..", "src", "components", "DGAVisualizer.tsx"), "utf8");

describe("DGA equal band guides", () => {
  it("splits the rows into five equal bands, derived from the grid rather than hard-coded", () => {
    // 45 rows / 5 = 9, so edges fall under rows 9, 18, 27 and 36. Deriving the
    // size means a grid that is not 45 rows does not get mislabelled bands.
    expect(SRC).toContain("grid.length % 5 === 0 ? grid.length / 5 : 0");
    expect(SRC).not.toMatch(/isEqualGroupEdge[\s\S]{0,200}\b(9|18|27|36)\b/);
  });

  it("draws no line under the last row", () => {
    const fn = SRC.slice(SRC.indexOf("const isEqualGroupEdge"), SRC.indexOf("const equalGroupEdgeShadow"));
    expect(fn).toContain("rIdx + 1 < grid.length");
  });

  it("is off when the rows do not divide into five equal bands", () => {
    const fn = SRC.slice(SRC.indexOf("const equalGroupSize"), SRC.indexOf("const equalGroupEdgeShadow"));
    expect(fn).toContain("equalGroupSize > 0");
    // and the control cannot be switched on in that case
    expect(SRC).toContain("disabled={equalGroupSize === 0}");
  });

  it("reaches every cell of an edge row, the sticky rail and the Next column included", () => {
    const calls = SRC.match(/equalGroupEdgeShadow\(rIdx\)/g) ?? [];
    // row header, grid body cell, Next column initial style, Next column override
    expect(calls.length).toBe(4);
  });

  it("paints the guide above the grid line rather than under it", () => {
    // box-shadow paints first-listed on top, so the guide must precede gridLineShadow
    const merged = SRC.match(/mergeBoxShadows\(\s*equalGroupEdgeShadow\(rIdx\),\s*gridLineShadow/g) ?? [];
    expect(merged.length).toBeGreaterThanOrEqual(3);
    expect(SRC).not.toMatch(/mergeBoxShadows\(\s*gridLineShadow\([^)]*\),\s*equalGroupEdgeShadow/);
  });

  it("uses a quiet colour, not one of the panel's highlight colours", () => {
    expect(SRC).toContain("const EQUAL_GROUP_GUIDE_COLOR = '#94a3b8'");
    for (const loud of ["#ff9800", "#2563eb", "#15803d", "#d32f2f"]) {
      expect(SRC).not.toContain(`EQUAL_GROUP_GUIDE_COLOR = '${loud}'`);
    }
  });

  it("says in the control and in the code that the bands carry no predictive claim", () => {
    const label = SRC.slice(SRC.indexOf("Hairlines splitting the rows"), SRC.indexOf("Equal band guides"));
    expect(label).toMatch(/reading aid only/i);
    expect(label).toMatch(/no relationship was found/i);
    const comment = SRC.slice(SRC.indexOf("Hairlines splitting the rows into five equal bands, so"), SRC.indexOf("const equalGroupSize"));
    expect(comment).toMatch(/says nothing about what comes next/i);
  });

  it("survives export and import alongside the other display settings", () => {
    expect(SRC).toContain("equalGroupGuides?: boolean;");
    expect(SRC).toMatch(/previewSelectedNumbers,\s*\n\s*equalGroupGuides,/);
    expect(SRC).toContain("if (typeof s.equalGroupGuides === 'boolean') setEqualGroupGuides(s.equalGroupGuides);");
  });
});
