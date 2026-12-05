import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { ForcedInclusionSummary } from "../src/components/shared/ForcedInclusionSummary";
import { DGASimulateStrip } from "../src/components/DGANumberStrips";
import { describeDgaStripPull, planDgaStripPull } from "../src/lib/dgaStripPull";

const APP_SOURCE = readFileSync(join(process.cwd(), "src/App.tsx"), "utf8");

describe("adding forced panel picks to the DGA strip", () => {
  it("offers the action on both simulation strips, from the strip's own three inputs", () => {
    const calls = APP_SOURCE.match(/<DGASimulateStrip[\s\S]*?\/>/g) ?? [];
    expect(calls.length).toBeGreaterThanOrEqual(2);
    expect(calls.filter((call) => call.includes("pullForcedInclusions={dgaStripPullControl}")).length)
      .toBe(calls.length);

    // The plan has to read the same exclusion list the strip itself is given, or the button
    // would offer a number the strip then drops straight back out.
    expect(APP_SOURCE).toContain("selectedNumbers: userSelectedNumbers,");
    expect(APP_SOURCE).toContain("forcedNumbers: generationForcedNumbers,");
    expect(APP_SOURCE).toContain("excludedNumbers: selectionUnavailableNumbers,");
    // Adding to the strip must not clear the panels' own selections.
    expect(APP_SOURCE).toContain("The panels keep their own forced selections and nothing was cleared");
  });

  it("shows no action when every forced pick is already on the strip", () => {
    const plan = planDgaStripPull({ selectedNumbers: [7, 19], forcedNumbers: [7, 19] });
    expect(plan.pullableNumbers).toEqual([]);
    // The control is only built when there is something to add, so the summary renders as before.
    const html = renderToStaticMarkup(React.createElement(ForcedInclusionSummary, { numbers: [7, 19] }));
    expect(html).not.toContain("to strip");
    expect(html).toContain("Forced inclusions:");
  });

  it("states what it will add, what it cannot, and what will not simulate", () => {
    const plan = planDgaStripPull({
      selectedNumbers: [1, 2, 3, 4, 5, 6],
      forcedNumbers: [7, 8, 9, 31],
      excludedNumbers: [31],
    });
    const title = describeDgaStripPull(plan);
    const html = renderToStaticMarkup(React.createElement(ForcedInclusionSummary, {
      numbers: [7, 8, 9, 31],
      pull: { label: `Add ${plan.pullableNumbers.length} to strip`, title, onPull: () => undefined },
    }));

    expect(html).toContain("Add 3 to strip");
    expect(title).toContain("Add 7, 8, 9 to the strip selection, making 9 of 8.");
    expect(title).toContain("9 would be held but not simulated");
    expect(title).toContain("31 cannot be added while excluded");
    // The promise on the button matches what the plan actually does.
    expect(plan.pullableNumbers).toEqual([7, 8, 9]);
    expect(plan.nextSelection).not.toContain(31);
  });

  it("hands the strip's own selection plus the picks back to the caller when clicked", async () => {
    const onPull = vi.fn();
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    const previous = (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

    const plan = planDgaStripPull({ selectedNumbers: [7], forcedNumbers: [23, 41] });
    await act(async () => root.render(React.createElement(DGASimulateStrip, {
      selectedNumbers: [7],
      forcedNumbers: [23, 41],
      onChange: () => undefined,
      pullForcedInclusions: { label: "Add 2 to strip", title: describeDgaStripPull(plan), onPull },
    })));

    const button = [...host.querySelectorAll("button")].find((node) => node.textContent === "Add 2 to strip");
    expect(button).toBeDefined();
    await act(async () => button!.click());
    expect(onPull).toHaveBeenCalledTimes(1);
    // What the action would apply keeps the existing selection and adds the picks.
    expect(plan.nextSelection).toEqual([7, 23, 41]);

    await act(async () => root.unmount());
    host.remove();
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = previous;
  });

  it("keeps saying the two lists are separate, since adding is a deliberate crossing", () => {
    const withPull = renderToStaticMarkup(React.createElement(ForcedInclusionSummary, {
      numbers: [23], pull: { label: "Add 1 to strip", title: "t", onPull: () => undefined },
    }));
    expect(withPull).toContain("Separate from user-selected numbers");
    expect(withPull).toContain("Add them to the strip to simulate them in DGA.");

    const withoutPull = renderToStaticMarkup(React.createElement(ForcedInclusionSummary, { numbers: [23] }));
    expect(withoutPull).toContain("Separate from user-selected numbers");
    expect(withoutPull).not.toContain("Add them to the strip");
  });
});
