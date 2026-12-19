import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SimulateButton } from "../src/components/shared/SimulateButton";

const render = (props: Partial<React.ComponentProps<typeof SimulateButton>> = {}) =>
  renderToStaticMarkup(React.createElement(SimulateButton, {
    pressed: false, subject: "generated candidate 1", onClick: () => {}, ...props,
  }));

const readRepoFile = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");

const SIMULATE_PANELS = [
  "src/components/candidates/GeneratedCandidatesPanel.tsx",
  "src/components/candidates/PasteWeightedCandidatesPanel.tsx",
  "src/components/candidates/PortfolioConcentrationCard.tsx",
  "src/components/candidates/PortfolioCompressionPanel.tsx",
  "src/components/EvidencePortfolioPanel.tsx",
];

describe("the shared Simulate button", () => {
  it("marks the pressed state for assistive technology, not by colour alone", () => {
    const pressed = render({ pressed: true });
    expect(pressed).toContain('aria-pressed="true"');
    expect(pressed).toContain("Simulated");
    const idle = render({ pressed: false });
    expect(idle).toContain('aria-pressed="false"');
    expect(idle).toContain(">Simulate<");
  });

  it("says in its label that a second press clears the simulation", () => {
    expect(render({ pressed: true })).toContain("Press to clear the simulation");
    expect(render({ pressed: false })).toContain("Simulate generated candidate 1 in DGA");
  });

  it("uses the app's primary variant when pressed and its ordinary one when not", () => {
    expect(render({ pressed: true })).toContain("windfall-hig-button--primary");
    expect(render({ pressed: false })).toContain("windfall-hig-button--secondary");
    expect(render({ pressed: false })).not.toContain("windfall-hig-button--primary");
  });

  it("lets a panel keep its own wording without losing the state", () => {
    const markup = render({ pressed: true, label: { idle: "Simulate in DGA", pressed: "Simulated in DGA" } });
    expect(markup).toContain("Simulated in DGA");
    expect(markup).toContain('aria-pressed="true"');
  });

  it("is disabled without claiming to be pressed", () => {
    const markup = render({ disabled: true });
    expect(markup).toContain("disabled");
    expect(markup).toContain('aria-pressed="false"');
  });
});

describe("every per-row Simulate button shares one definition", () => {
  it.each(SIMULATE_PANELS)("%s renders its Simulate action through SimulateButton", (path) => {
    const source = readRepoFile(path);
    expect(source).toContain("SimulateButton");
  });

  it.each(SIMULATE_PANELS)("%s builds no Simulate label or pressed state of its own", (path) => {
    const source = readRepoFile(path);
    // Each of these built its own label and state before they shared a definition, and
    // they had drifted into three different treatments. If either returns, they drift again.
    expect(source).not.toMatch(/\?\s*"Simulated"/);
    expect(source).not.toMatch(/Sim\w*\s*\?\s*"#/);
  });

  it("keeps the toggle decision keyed on what the panels colour on", () => {
    const toggle = readRepoFile("src/lib/dgaSimulationToggle.ts");
    const app = readRepoFile("src/App.tsx");
    // A press must clear exactly when its button looks pressed, so App has to hand the
    // decision the same three values the panels use.
    expect(toggle).toContain("generated-candidate");
    expect(toggle).toContain("main-key");
    expect(toggle).toContain("evidence-portfolio");
    expect(app).toContain("pressRepeatsLoadedSimulation");
    expect(app).toContain("clearDgaSimulation");
    expect(app).toContain("selectionAfterClearingSimulation");
  });
});
