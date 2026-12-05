import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import SupplementaryAppearancePanel from "../src/components/SupplementaryAppearancePanel";
import { getPanelOwnership, panelCanProvideIndependentPortfolioEvidence } from "../src/lib/evidenceFamilyRegistry";
import { PANEL_HELP } from "../src/lib/panelHelp";
import type { Draw } from "../src/types";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root, container: HTMLDivElement;
const draw = (date: string, supp: number[]): Draw => ({ date, main: [1, 2, 3, 4, 5, 6], supp });
const history = [draw("2026-10-07", [7, 9]), draw("2026-09-30", [8, 10]), draw("2026-10-05", [7, 8])];
const render = (source = history, window = history.slice(0, 1)) => act(async () => root.render(React.createElement(SupplementaryAppearancePanel, {
  history: source, windowHistory: window, windowLabel: "Custom 1 draw",
})));
const card = (title: string) => container.querySelector<HTMLElement>(`section[aria-label="${title} supplementary rankings"]`)!;
const rows = (title: string) => [...card(title).querySelectorAll<HTMLTableRowElement>("tbody tr[data-number]")];
const click = (element: HTMLElement) => act(async () => element.click());

beforeEach(() => { container = document.createElement("div"); document.body.append(container); root = createRoot(container); });
afterEach(async () => { await act(async () => root.unmount()); container.remove(); });

describe("Supplementary Appearance Rankings panel", () => {
  it("shows three independent ranks, latest companions and count-based ties", async () => {
    await render();
    expect(container.querySelectorAll("table")).toHaveLength(3);
    expect(card("All History").textContent).toContain("3 real draws");
    expect(card("WFMQYH").textContent).toContain("1 real draw");
    expect(card("Selected Month").textContent).toContain("October 2026");
    expect(rows("All History").map(row => row.dataset.number)).toEqual(["7", "8", "9", "10"]);
    expect(rows("All History").map(row => row.cells[0].textContent)).toEqual(["1", "1", "3", "3"]);
    expect(rows("All History")[0].cells[3].textContent).toBe("66.7%");
    expect(rows("All History")[0].querySelector(".supp-appearance-number")?.textContent).toBe("7");
    expect(rows("All History")[0].querySelector(".supp-appearance-companion")?.textContent).toBe(" (9)");
    expect(container.textContent).toContain("Each table ranks independently");
    expect(container.textContent).toContain("No effect on generation or Auto supps");
    expect(container.querySelector("input[type=checkbox]")?.hasAttribute("checked")).toBe(false);
  });

  it("sorts Latest both ways using real dates, not day/month display strings, independently in all three tables", async () => {
    await render();
    for (const [title, descending, ascending] of [
      ["All History", ["7", "9", "8", "10"], ["10", "8", "7", "9"]],
      ["WFMQYH", ["7", "9"], ["7", "9"]],
      ["Selected Month", ["7", "9", "8"], ["8", "7", "9"]],
    ] as const) {
      const button = card(title).querySelector<HTMLButtonElement>(`button[aria-label="Sort ${title} by Latest"]`)!;
      expect(button.textContent).toContain("↕");
      await click(button);
      expect(button.closest("th")?.getAttribute("aria-sort")).toBe("descending");
      expect(rows(title).map(row => row.dataset.number)).toEqual(descending);
      await click(button);
      expect(button.closest("th")?.getAttribute("aria-sort")).toBe("ascending");
      expect(rows(title).map(row => row.dataset.number)).toEqual(ascending);
    }
    await click(container.querySelector<HTMLInputElement>('input[type="checkbox"]')!);
    expect(rows("All History").at(-1)?.querySelector("time")).toBeNull();
  });

  it("reveals every dated other-supp pairing without mixing scopes or changing rank and counts", async () => {
    await render();
    const numberButton = rows("All History")[0].querySelector<HTMLButtonElement>("button")!;
    expect(numberButton.getAttribute("aria-expanded")).toBe("false");
    await click(numberButton);
    const pairings = card("All History").querySelector<HTMLElement>('[aria-label="All History draw pairings for number 7"]')!;
    expect(numberButton.getAttribute("aria-expanded")).toBe("true");
    expect([...pairings.querySelectorAll("time")].map(time => time.dateTime)).toEqual(["2026-10-07", "2026-10-05"]);
    expect([...pairings.querySelectorAll("dd")].map(item => item.textContent)).toEqual(["7 (9)", "7 (8)"]);
    expect(rows("All History")[0].cells[0].textContent).toBe("1");
    expect(rows("All History")[0].cells[2].textContent).toBe("2");
    expect(card("WFMQYH").querySelector(".supp-appearance-pairings")).toBeNull();
    await click(rows("WFMQYH")[0].querySelector<HTMLButtonElement>("button")!);
    expect(card("WFMQYH").querySelectorAll(".supp-appearance-pairings time")).toHaveLength(1);
    await click(numberButton);
    expect(card("All History").querySelector(".supp-appearance-pairings")).toBeNull();
    await click(container.querySelector<HTMLInputElement>('input[type="checkbox"]')!);
    expect(rows("All History").find(row => row.dataset.number === "1")!.cells[1].querySelector("button")).toBeNull();
  });

  it("sorts each table independently without changing ranks and can display all 45", async () => {
    await render();
    const button = card("All History").querySelector<HTMLButtonElement>('button[aria-label="Sort All History by Supps"]')!;
    await click(button); // default descending count
    await click(button); // ascending count
    expect(rows("All History").map(row => row.dataset.number)).toEqual(["9", "10", "7", "8"]);
    expect(rows("All History")[0].cells[0].textContent).toBe("3");
    expect(button.closest("th")?.getAttribute("aria-sort")).toBe("ascending");
    expect(rows("WFMQYH").map(row => row.dataset.number)).toEqual(["7", "9"]);
    await click(container.querySelector<HTMLInputElement>('input[type="checkbox"]')!);
    expect(rows("All History")).toHaveLength(45);
    const zero = rows("All History").find(row => row.dataset.number === "1")!;
    expect([...zero.cells].map(cell => cell.textContent)).toEqual(["-", "1", "0", "0%", "-"]);
  });

  it("keeps month selection local and retains a chosen month when new history arrives", async () => {
    await render();
    const select = container.querySelector<HTMLSelectElement>("select")!;
    const windowText = card("WFMQYH").textContent;
    await act(async () => { select.value = "2026-09"; select.dispatchEvent(new Event("change", { bubbles: true })); });
    expect(card("Selected Month").textContent).toContain("September 2026");
    expect(rows("Selected Month").map(row => row.dataset.number)).toEqual(["8", "10"]);
    expect(card("WFMQYH").textContent).toBe(windowText);
    await render([...history, draw("2026-11-02", [11, 12])]);
    expect(select.value).toBe("2026-09");
    expect(card("All History").textContent).toContain("4 real draws");
    expect(card("WFMQYH").textContent).toBe(windowText);
  });

  it("advances the default to the latest recorded month, shows no invented data when empty and discloses rejected rows", async () => {
    await render();
    await render([...history, draw("2026-11-02", [11, 12])]);
    expect(container.querySelector<HTMLSelectElement>("select")!.value).toBe("2026-11");
    await render([{ ...history[0], isSimulated: true }], []);
    expect(container.querySelector<HTMLSelectElement>("select")!.disabled).toBe(true);
    expect(container.querySelectorAll("tbody tr")).toHaveLength(0);
    expect(container.textContent).toContain("No real supplementary results available");
    expect(container.textContent).toContain("1 simulated");
    await click(container.querySelector<HTMLInputElement>('input[type="checkbox"]')!);
    expect(rows("All History")[0].cells[3].textContent).toBe("-");
  });

  it("is registered in Signals as a non-voting observe-only consumer, with help, manual and real source wiring", () => {
    const id = "supplementary-appearance-rankings";
    expect(getPanelOwnership(id)).toMatchObject({ currentHome: "signals", primaryFamily: "frequency-recency", role: "consumer", allowedUse: "observe-only" });
    expect(panelCanProvideIndependentPortfolioEvidence(id)).toBe(false);
    expect(PANEL_HELP[id].manualAnchor).toBe(id);
    const app = readFileSync("src/App.tsx", "utf8");
    // Asserted prop by prop rather than as one literal line, so reformatting the call does not
    // fail the test while a genuinely dropped prop still does.
    for (const wiring of [
      "<SupplementaryAppearancePanel",
      "history={history}",
      "windowHistory={realFilteredHistory}",
      "windowLabel={historyWindowName}",
      "auditReviewRequest={supplementaryRoleAuditRequest}",
      // The supp-only bar is a manual control, so the panel must receive both the current set
      // and the toggle; without the toggle the column does not render at all.
      "suppExcludedNumbers={suppExcludedNumbers}",
      "onToggleSuppExcluded={toggleSuppExcludedNumber}",
    ]) {
      expect(app).toContain(wiring);
    }
    expect(readFileSync("public/user-manual.html", "utf8")).toContain(`id="${id}"`);
  });
});

describe("supplementary-only bar control", () => {
  const history: Draw[] = [
    { date: "11/02/26", main: [1, 11, 21, 31, 41, 2], supp: [12, 22] },
    { date: "11/04/26", main: [3, 13, 23, 33, 43, 4], supp: [12, 24] },
  ];

  const render = (props: Partial<React.ComponentProps<typeof SupplementaryAppearancePanel>> = {}) =>
    renderToStaticMarkup(React.createElement(SupplementaryAppearancePanel, {
      history, windowHistory: history, windowLabel: "test window", ...props,
    }));

  it("offers no bar control at all unless a toggle handler is supplied", () => {
    const html = render();
    expect(html).not.toContain("supp-appearance-bar");
    expect(html).not.toContain("Bar as supp");
  });

  it("adds the column only to Selected Month, leaving the other scopes read-only", () => {
    const html = render({ suppExcludedNumbers: [], onToggleSuppExcluded: () => {} });
    // One ranking table gains the control; All History and WFMQYH stay as they were.
    expect(html.split("Bar as supp").length - 1).toBe(1);
  });

  it("marks a barred number and says the bar carries no claim", () => {
    const html = render({ suppExcludedNumbers: [12], onToggleSuppExcluded: () => {} });
    expect(html).toContain('data-supp-barred="true"');
    expect(html).toContain("Bar number 12 from supplementary slots");
    expect(html).toContain("it carries no claim about what is drawn next");
    // The help text states the arithmetic rather than implying the bar improves anything.
    expect(html).toContain("chance 2 in 45 in");
    expect(html).toContain("does not");
    expect(html).toContain("leaving it fully available to the six you play");
  });

  it("checks exactly the barred numbers and leaves the rest allowed", () => {
    const html = render({ suppExcludedNumbers: [12], onToggleSuppExcluded: () => {} });
    const barred = (html.match(/data-supp-barred="true"/g) ?? []).length;
    expect(barred).toBe(1);
    expect((html.match(/>barred</g) ?? []).length).toBe(1);
    expect((html.match(/>allow</g) ?? []).length).toBeGreaterThan(0);
  });
});
