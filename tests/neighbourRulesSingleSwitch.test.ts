import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { PreviousNeighbourBacktestPanel } from "../src/components/PreviousNeighbourBacktestPanel";
import { analyzePreviousNeighbourCountShapeAtlas } from "../src/lib/previousNeighbourCountShapeAtlas";
import type { Draw } from "../src/types";

const APP = readFileSync(join(process.cwd(), "src/App.tsx"), "utf8");
const draws: Draw[] = ["10/26/26", "10/28/26", "10/30/26"].map(date =>
  ({ date, main: [1, 10, 20, 30, 40, 45], supp: [5, 15] }) as Draw);
const render = (rulesEnabled: boolean) => renderToStaticMarkup(React.createElement(PreviousNeighbourBacktestPanel, {
  draws, fullHistory: draws, atlasAnalysis: analyzePreviousNeighbourCountShapeAtlas(draws),
  scope: "mains-plus-supps", onScopeChange: vi.fn(),
  rulesEnabled, onRulesEnabledChange: vi.fn(),
  atlasHistorySource: "wfmqyh", onAtlasHistorySourceChange: vi.fn(),
  planningTargetDate: "2026-11-02", planningTargetDrawOrdinal: 1, planningTargetMonthExpectedDrawCount: 13,
}));

describe("one switch for the ±1/±2 rules", () => {
  it("sits between the field map and the Scope selector", async () => {
    const html = render(true);
    const map = html.indexOf('id="windfall-neighbour-cloud-map"');
    const master = html.indexOf('name="neighbourRulesEnabled"');
    const scope = html.indexOf('name="previousNeighbourScope"');

    expect(map).toBeGreaterThan(-1);
    expect(master).toBeGreaterThan(map);
    expect(scope).toBeGreaterThan(master);
  });

  it("says it is the only switch, and names what it sets", () => {
    const html = render(true);

    expect(html).toContain("Use ±1/±2 neighbour rules in candidate generation");
    expect(html).toContain("This is the only switch");
    expect(html).toContain("the eligibility screen, the sampling boost and the observed-profile matching");
    expect(html).toContain("immediately preceding draw");
    expect(render(false)).toContain("Use ±1/±2 neighbour rules in candidate generation");
  });

  it("shows the measured counts with the chance figure beside them", () => {
    const html = render(true);

    // The count on its own would read as an affinity. Both halves or neither.
    expect(html).toContain("neighbours of the previous draw");
    expect(html).toContain("Chance alone gives");
    expect(html).toContain("shapes composition rather than improving any prize division&#x27;s odds");
  });

  it("drives all three downstream rules from the one handler", () => {
    const handler = APP.slice(APP.indexOf("const handleNeighbourRulesEnabled"), APP.indexOf("const handleNeighbourRulesEnabled") + 900);

    for (const setter of ["setNeighbourRulesEnabled", "setLatestNeighbourSupportEnabled",
      "setLatestNeighbourBoostEnabled", "setLatestNeighbourProfileQuotasEnabled"]) {
      expect(handler).toContain(`${setter}(enabled)`);
    }
    // And it records the change, because three rules moving from one click is worth a trace line.
    expect(handler).toContain("[TRACE] ±1/±2 neighbour rules turned");
  });

  it("starts on, and leaves the three unsettable on their own", () => {
    expect(APP).toContain("const [neighbourRulesEnabled, setNeighbourRulesEnabled] = useState<boolean>(true);");
    expect(APP).toContain("const [latestNeighbourSupportEnabled, setLatestNeighbourSupportEnabled] = useState<boolean>(true);");
    expect(APP).toContain("const [latestNeighbourBoostEnabled, setLatestNeighbourBoostEnabled] = useState(true);");
    // Profile matching is the exception, and deliberately so. It used to start on with the
    // rest, so turning the one switch on also began allocating candidates across observed
    // profiles - a construction choice the user had not made. It now ships off, and its
    // Counted over scope ships at None, so it takes two deliberate choices to start shaping
    // candidates. The one switch still governs whether it is available at all.
    expect(APP).toContain("const [latestNeighbourProfileQuotasEnabled, setLatestNeighbourProfileQuotasEnabled] = useState(false);");

    // Each of the three points back at the one switch rather than offering a second way in.
    expect(APP).toContain('title="Set by the one ±1/±2 switch in Previous ±1/±2 Neighbour Diagnostics."');
    expect(APP).toContain("Set by the one ±1/±2 switch in Previous ±1/±2 Neighbour Diagnostics, between the field map and the Scope selector.");
    expect(APP).toContain("· set in Previous ±1/±2 Neighbour Diagnostics");
  });

  it("no longer offers a two-draw cloud anywhere", () => {
    expect(render(true)).not.toContain("±1/±2 lookback");
    expect(APP).not.toContain("setPreviousNeighbourAtlasLookback");
    expect(APP).toContain("const previousNeighbourAtlasLookback = 1 as const;");
  });
});
