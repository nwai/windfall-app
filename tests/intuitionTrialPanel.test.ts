import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it } from "vitest";
import { IntuitionTrialPanel } from "../src/components/candidates/IntuitionTrialPanel";
import { INTUITION_TRIAL_STORAGE_KEY, loadIntuitionTrials } from "../src/lib/intuitionTrialLog";
import type { Draw } from "../src/types";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const draw = (date: string, main: number[], supp: number[] = []): Draw => ({ date, main, supp });

// Two December draws before the target, so numbers 1-8 and 10-17 are drawn this month.
const history: Draw[] = [
  draw("2026-12-02", [1, 2, 3, 4, 5, 6], [7, 8]),
  draw("2026-12-04", [10, 11, 12, 13, 14, 15], [16, 17]),
];
const TARGET = "2026-12-07";

const nativeArea = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;

describe("the intuition trial panel", () => {
  beforeEach(() => localStorage.clear());

  it("shows the fixed shortlist and says plainly that it is not evidence", () => {
    const html = renderToStaticMarkup(React.createElement(IntuitionTrialPanel, {
      history, targetDrawDate: TARGET, drawOrdinal: 3,
    }));
    expect(html).toContain("Departures versus the tool shortlist");
    expect(html).toContain("Tool shortlist:");
    expect(html).toContain("expected value, if judgement adds nothing, is exactly zero");
    expect(html).toContain("A running count is not evidence of skill");
    expect(html).toContain("cannot improve the odds of any six");
  });

  it("records a trial, and the result fills in once the draw is in history", async () => {
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    await act(async () => {
      root.render(React.createElement(IntuitionTrialPanel, { history, targetDrawDate: TARGET, drawOrdinal: 3 }));
    });

    const field = container.querySelector<HTMLTextAreaElement>("textarea[aria-label='The sets of six you are playing, one per line']")!;
    await act(async () => {
      nativeArea.call(field, "9, 18, 19, 28, 29, 44");
      field.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const button = [...container.querySelectorAll<HTMLButtonElement>("button")]
      .find((b) => b.textContent?.startsWith("Record"))!;
    expect(button.disabled).toBe(false);
    await act(async () => button.click());

    const saved = loadIntuitionTrials(localStorage);
    expect(saved).toHaveLength(1);
    expect(saved[0].targetDate).toBe(TARGET);
    expect(saved[0].playedPicks).toEqual([[9, 18, 19, 28, 29, 44]]);
    expect(saved[0].toolPick).toHaveLength(6);
    expect(saved[0].drawnMains).toBeUndefined();     // still open

    // Now the draw lands: 44 was played and came up, and the shortlist numbers it replaced did not.
    await act(async () => {
      root.render(React.createElement(IntuitionTrialPanel, {
        history: [...history, draw(TARGET, [44, 30, 31, 32, 33, 34])],
        targetDrawDate: "2026-12-09", drawOrdinal: 4,
      }));
    });
    expect(container.textContent).toContain("1 trial");

    await act(async () => { root.unmount(); });
    container.remove();
  });

  it("refuses to let the picks be rewritten once the result is known", async () => {
    // A settled trial, stored directly, then an attempt to change the played six.
    localStorage.setItem(INTUITION_TRIAL_STORAGE_KEY, JSON.stringify([{
      targetDate: TARGET, drawOrdinal: 3,
      toolPick: [9, 18, 19, 28, 29, 30], playedPicks: [[9, 18, 19, 28, 29, 44]],
      drawnMains: [44, 30, 31, 32, 33, 34],
    }]));
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    await act(async () => {
      root.render(React.createElement(IntuitionTrialPanel, { history, targetDrawDate: TARGET, drawOrdinal: 3 }));
    });

    const field = container.querySelector<HTMLTextAreaElement>("textarea[aria-label='The sets of six you are playing, one per line']")!;
    await act(async () => {
      nativeArea.call(field, "1, 2, 3, 4, 5, 44");
      field.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => {
      [...container.querySelectorAll<HTMLButtonElement>("button")]
        .find((b) => b.textContent === "Update this trial")!.click();
    });

    expect(container.textContent).toContain("already has its result recorded, so the picks are locked");
    // and nothing was written
    expect(loadIntuitionTrials(localStorage)[0].playedPicks).toEqual([[9, 18, 19, 28, 29, 44]]);

    await act(async () => { root.unmount(); });
    container.remove();
  });

  it("will not record a trial until six valid numbers are entered", async () => {
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    await act(async () => {
      root.render(React.createElement(IntuitionTrialPanel, { history, targetDrawDate: TARGET, drawOrdinal: 3 }));
    });
    const button = () => [...container.querySelectorAll<HTMLButtonElement>("button")]
      .find((b) => b.textContent?.startsWith("Record"))!;
    expect(button().disabled).toBe(true);
    const field = container.querySelector<HTMLTextAreaElement>("textarea[aria-label='The sets of six you are playing, one per line']")!;
    await act(async () => {
      nativeArea.call(field, "9, 18, 19");
      field.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(button().disabled).toBe(true);
    expect(container.textContent).toContain("does not");   // the bad-line warning
    await act(async () => { root.unmount(); });
    container.remove();
  });

  it("warns rather than silently re-deriving when the stored shortlist no longer matches the rule", async () => {
    localStorage.setItem(INTUITION_TRIAL_STORAGE_KEY, JSON.stringify([{
      targetDate: TARGET, drawOrdinal: 3,
      toolPick: [41, 42, 43, 44, 45, 40], playedPicks: [[1, 2, 3, 4, 5, 6]],
    }]));
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    await act(async () => {
      root.render(React.createElement(IntuitionTrialPanel, { history, targetDrawDate: TARGET, drawOrdinal: 3 }));
    });
    expect(container.textContent).toContain("the history behind it has changed");
    expect(container.textContent).toContain("not re-derived after the fact");
    // the stored shortlist is the one shown
    expect(container.textContent).toContain("40, 41, 42, 43, 44, 45");
    await act(async () => { root.unmount(); });
    container.remove();
  });
});


describe("the panel with several sets", () => {
  const nativeArea2 = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;

  it("accepts a set per line and records them all", async () => {
    localStorage.clear();
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    await act(async () => {
      root.render(React.createElement(IntuitionTrialPanel, { history, targetDrawDate: TARGET, drawOrdinal: 3 }));
    });
    const field = container.querySelector<HTMLTextAreaElement>("textarea[aria-label='The sets of six you are playing, one per line']")!;
    await act(async () => {
      nativeArea2.call(field, "9, 18, 19, 28, 29, 44\n1, 2, 3, 4, 5, 6\n9, 18, 19, 28, 29, 30");
      field.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(container.textContent).toContain("Set 1:");
    expect(container.textContent).toContain("Set 3:");
    expect(container.textContent).toContain("3 sets");
    // the standard deviation is shown, because it is what the sets jointly carry
    expect(container.textContent).toContain("standard deviation");
    await act(async () => {
      [...container.querySelectorAll<HTMLButtonElement>("button")]
        .find((b) => b.textContent?.startsWith("Record"))!.click();
    });
    expect(loadIntuitionTrials(localStorage)[0].playedPicks).toHaveLength(3);
    await act(async () => { root.unmount(); });
    container.remove();
  });

  it("refuses to record while any line is malformed, rather than dropping it", async () => {
    localStorage.clear();
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    await act(async () => {
      root.render(React.createElement(IntuitionTrialPanel, { history, targetDrawDate: TARGET, drawOrdinal: 3 }));
    });
    const field = container.querySelector<HTMLTextAreaElement>("textarea[aria-label='The sets of six you are playing, one per line']")!;
    await act(async () => {
      nativeArea2.call(field, "9, 18, 19, 28, 29, 44\n1, 2, 3");
      field.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(container.textContent).toContain("Line 2");
    const record = [...container.querySelectorAll<HTMLButtonElement>("button")]
      .find((b) => b.textContent?.startsWith("Record"))!;
    expect(record.disabled).toBe(true);
    expect(loadIntuitionTrials(localStorage)).toHaveLength(0);
    await act(async () => { root.unmount(); });
    container.remove();
  });

  const render = async (container: HTMLElement) => {
    const root = createRoot(container);
    await act(async () => {
      root.render(React.createElement(IntuitionTrialPanel, { history, targetDrawDate: TARGET, drawOrdinal: 3 }));
    });
    const area = (label: string) =>
      container.querySelector<HTMLTextAreaElement>(`textarea[aria-label='${label}']`)!;
    const type = async (field: HTMLTextAreaElement, text: string) => {
      await act(async () => {
        nativeArea2.call(field, text);
        field.dispatchEvent(new Event("input", { bubbles: true }));
      });
    };
    return { root, sixes: area("The sets of six you are playing, one per line"),
      eights: area("The eight-number candidates, one per line"), type };
  };

  it("stores the eight-number candidates alongside the sixes they came from", async () => {
    localStorage.clear();
    const container = document.createElement("div");
    document.body.append(container);
    const { root, sixes, eights, type } = await render(container);
    await type(sixes, "9, 18, 19, 28, 29, 44\n1, 2, 3, 4, 5, 6");
    await type(eights, "9, 18, 19, 28, 29, 44, 7, 12\n1, 2, 3, 4, 5, 6, 40, 41");
    expect(container.textContent).toContain("2 candidates matched");
    await act(async () => {
      [...container.querySelectorAll<HTMLButtonElement>("button")]
        .find((b) => b.textContent?.startsWith("Record"))!.click();
    });
    const stored = loadIntuitionTrials(localStorage)[0];
    expect(stored.sourceEights).toHaveLength(2);
    expect(stored.sourceEights![0]).toEqual([7, 9, 12, 18, 19, 28, 29, 44]);
    await act(async () => { root.unmount(); });
    container.remove();
  });

  it("records the played sixes alone when no candidates are given", async () => {
    localStorage.clear();
    const container = document.createElement("div");
    document.body.append(container);
    const { root, sixes, type } = await render(container);
    await type(sixes, "9, 18, 19, 28, 29, 44");
    await act(async () => {
      [...container.querySelectorAll<HTMLButtonElement>("button")]
        .find((b) => b.textContent?.startsWith("Record"))!.click();
    });
    expect(loadIntuitionTrials(localStorage)[0].sourceEights).toBeUndefined();
    await act(async () => { root.unmount(); });
    container.remove();
  });

  it("names a six that is not contained in the candidate on its line, instead of scoring it", async () => {
    localStorage.clear();
    const container = document.createElement("div");
    document.body.append(container);
    const { root, sixes, eights, type } = await render(container);
    await type(sixes, "9, 18, 19, 28, 29, 44");
    await type(eights, "1, 2, 3, 4, 5, 6, 7, 8");
    expect(container.textContent).toContain("Played set 1");
    expect(container.textContent).toContain("not scored against it");
    expect(container.textContent).not.toMatch(/candidates? matched/);
    await act(async () => { root.unmount(); });
    container.remove();
  });

  it("refuses to record while a candidate line does not hold eight numbers", async () => {
    localStorage.clear();
    const container = document.createElement("div");
    document.body.append(container);
    const { root, sixes, eights, type } = await render(container);
    await type(sixes, "9, 18, 19, 28, 29, 44");
    await type(eights, "9, 18, 19, 28, 29, 44, 7");
    expect(container.textContent).toContain("Candidate line 1");
    const record = [...container.querySelectorAll<HTMLButtonElement>("button")]
      .find((b) => b.textContent?.startsWith("Record"))!;
    expect(record.disabled).toBe(true);
    expect(loadIntuitionTrials(localStorage)).toHaveLength(0);
    await act(async () => { root.unmount(); });
    container.remove();
  });
});
