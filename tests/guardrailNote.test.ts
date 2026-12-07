import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { GuardrailNote, GUARDRAIL_NOTE_COLOR, GUARDRAIL_NOTE_WEIGHT } from "../src/components/shared/GuardrailNote";

const render = (props: { block?: boolean }, text: string) =>
  renderToStaticMarkup(React.createElement(GuardrailNote, props, text));

describe("GuardrailNote", () => {
  it("carries its emphasis in the markup as well as the colour", () => {
    const html = render({}, "not evidence of anything");
    // <strong> matters: a reader who cannot distinguish the red still gets the emphasis
    // from the element itself, so the warning is never colour-only.
    expect(html).toMatch(/^<strong[ >]/);
    expect(html).toContain("not evidence of anything");
    expect(html).toContain(GUARDRAIL_NOTE_COLOR);
    expect(html).toContain(`font-weight:${GUARDRAIL_NOTE_WEIGHT}`);
  });

  it("uses the colour the app already uses for standing cautionary prose", () => {
    // red-800, matching the existing repeat-pool and overlap-control warnings in App.tsx
    expect(GUARDRAIL_NOTE_COLOR).toBe("#991b1b");
    expect(GUARDRAIL_NOTE_WEIGHT).toBe(800);
  });

  it("sits inline by default and takes its own line only when asked", () => {
    expect(render({}, "x")).toContain('data-guardrail-note="inline"');
    expect(render({}, "x")).not.toContain("display:block");
    const blocked = render({ block: true }, "x");
    expect(blocked).toContain('data-guardrail-note="block"');
    expect(blocked).toContain("display:block");
  });
});

describe("guardrail lines across the app", () => {
  const source = (file: string) => readFileSync(`src/components/${file}`, "utf8");

  // Each entry: the file, and a distinctive fragment of the sentence that must stay
  // inside a GuardrailNote. These are the lines where misreading would lead a user to
  // treat a description as evidence, a chance baseline as a prediction, or an
  // unverified row as confirmed.
  const marked: ReadonlyArray<readonly [string, string]> = [
    ["PreviousNeighbourBacktestPanel.tsx", "does not turn Atlas evidence into an automatic generator rule"],
    ["NumberTrendsTable.tsx", "not evidence that a number is more likely to be drawn"],
    ["NeighbourCloudMap.tsx", "not evidence that a number is more likely or less likely to be drawn"],
    ["AutomaticSetupReceipt.tsx", "not evidence of predictive advantage"],
    ["BatesPanel.tsx", "it does not predict future draws"],
    ["UndrawnHistoryValidation.tsx", "not evidence of skill"],
    ["SelectionInsightsSuppPairs.tsx", "does not predict the eight"],
    ["EvidencePortfolioReplayCard.tsx", "not games known to have been played"],
  ];

  it.each(marked)("%s keeps its guardrail sentence marked", (file, fragment) => {
    const text = source(file);
    expect(text).toContain(fragment);
    const wrapped = new RegExp(`<GuardrailNote[^>]*>[^<]*${fragment.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`);
    expect(text).toMatch(wrapped);
  });

  it("stays rare enough to still mean something", () => {
    // The red only works while it is scarce. This is not a hard design limit; it is a
    // tripwire, so that widening the treatment is a decision someone makes on purpose
    // rather than a thing that creeps in one panel at a time.
    const files = readdirSync("src/components", { recursive: true, encoding: "utf8" })
      .filter(name => typeof name === "string" && name.endsWith(".tsx"))
      .filter(name => readFileSync(`src/components/${name}`, "utf8").includes("<GuardrailNote"));
    expect(files.length).toBeGreaterThanOrEqual(marked.length);
    expect(files.length).toBeLessThanOrEqual(12);
  });
});
