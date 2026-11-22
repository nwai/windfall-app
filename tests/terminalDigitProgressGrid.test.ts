import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import { EndingDigitSequencePanel } from "../src/components/EndingDigitSequencePanel";
import { TerminalDigitProgressGrid } from "../src/components/TerminalDigitProgressGrid";
import { buildTerminalDigitProgress } from "../src/lib/terminalDigitProgress";
import { normalizeTerminalDigitSelectionBoost } from "../src/lib/terminalDigitSelectionBoost";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const first = { date: "2026-11-02", main: [1, 11, 4, 7, 27, 18], supp: [20, 31] };
const last = { ...first, date: "2026-11-06" };
const change = (select: HTMLSelectElement, value: string) => act(async () => {
  select.value = value;
  select.dispatchEvent(new Event("change", { bubbles: true }));
});

describe("Terminal Digit Progress grid", () => {
  it("shows how to read each measure and a worked example in the help popover", async () => {
    const container = document.createElement("div");
    const root = createRoot(container);
    try {
      const progress = buildTerminalDigitProgress([first], "2026-11", true);
      await act(async () => root.render(React.createElement(TerminalDigitProgressGrid, { progress, monthLabel: "Nov 2026", includeSupp: true })));
      const button = container.querySelector<HTMLButtonElement>('button[aria-label="About terminal digit progress"]')!;
      const popoverId = button.getAttribute("aria-controls")!;
      expect(document.getElementById(popoverId)).toBeNull();
      await act(async () => button.click());
      const help = document.getElementById(popoverId)!;
      expect(help.getAttribute("role")).toBe("tooltip");
      expect(help.textContent).toContain("High for counts, low for rank.");
      expect(help.textContent).toContain("Running total: higher means more hits so far.");
      expect(help.textContent).toContain("Hits per draw: higher means more hits in that draw only.");
      expect(help.textContent).toContain("its D2 hits per draw is 1 and its running total is 3");
      await act(async () => button.click());
      expect(document.getElementById(popoverId)).toBeNull();
    } finally { await act(async () => root.unmount()); }
  });

  it("lets users select zero and toggle the boost independently without losing their picks", async () => {
    const container = document.createElement("div");
    const root = createRoot(container);
    function Harness() {
      const [value, onChange] = React.useState(() => normalizeTerminalDigitSelectionBoost());
      return React.createElement(TerminalDigitProgressGrid, {
        progress: buildTerminalDigitProgress([first], "2026-11", true), monthLabel: "Nov 2026",
        includeSupp: true, boost: { value, onChange },
      });
    }
    try {
      await act(async () => root.render(React.createElement(Harness)));
      const zero = container.querySelector<HTMLButtonElement>('button[aria-label="Ending 0"]')!;
      const enable = container.querySelector<HTMLInputElement>("input")!;
      expect(enable.checked).toBe(false);
      await act(async () => zero.click());
      expect(zero.getAttribute("aria-pressed")).toBe("true");
      expect(container.querySelector('[role="status"]')?.textContent).toBe("Off · Selected: 0");
      await act(async () => enable.click());
      expect(container.querySelector('[role="status"]')?.textContent).toBe("On · ×1.5 · Selected: 0");
      await act(async () => enable.click());
      expect(zero.getAttribute("aria-pressed")).toBe("true");
      await act(async () => zero.click());
      expect(container.querySelector('[role="status"]')?.textContent).toBe("Off · Selected: none");
    } finally { await act(async () => root.unmount()); }
  });

  it("switches values without mistaking missing results for zero hits", async () => {
    const container = document.createElement("div");
    const root = createRoot(container);
    try {
      const progress = buildTerminalDigitProgress([first, last], "2026-11", true);
      await act(async () => root.render(React.createElement(TerminalDigitProgressGrid, { progress, monthLabel: "Nov 2026", includeSupp: true })));
      expect([...container.querySelectorAll("tbody th")].map(cell => cell.textContent)).toEqual(["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"]);
      expect(container.querySelectorAll("thead th")).toHaveLength(15);
      const cells = container.querySelectorAll("tbody tr:nth-child(2) td");
      expect(cells[0].textContent).toBe("6");
      expect(cells[1].getAttribute("data-state")).toBe("unrecorded");
      expect(cells[2].getAttribute("data-state")).toBe("gap");

      const hitsButton = [...container.querySelectorAll("button")].find(button => button.textContent === "Hits per draw")!;
      await act(async () => hitsButton.click());
      expect(hitsButton.getAttribute("aria-pressed")).toBe("true");
      expect(cells[0].textContent).toBe("0");
      expect(cells[1].getAttribute("data-state")).toBe("unrecorded");
      expect(cells[2].textContent).toBe("0");
    } finally { await act(async () => root.unmount()); }
  });

  it("keeps all 14 columns, shows D1 through the selected draw, and masks later results", async () => {
    const container = document.createElement("div");
    const root = createRoot(container);
    try {
      const progress = buildTerminalDigitProgress([first, { ...first, date: "2026-11-04" }, last, { ...first, date: "2026-11-11" }], "2026-11", true);
      await act(async () => root.render(React.createElement(TerminalDigitProgressGrid, { progress, monthLabel: "Nov 2026", includeSupp: true })));
      const draw = container.querySelector("select")!;
      expect(draw.labels?.[0].textContent).toBe("Draw");
      expect(draw.selectedOptions[0].textContent).toBe("All draws");
      const columnCount = () => container.querySelectorAll("thead th").length;
      const endingOne = () => [...container.querySelectorAll("tbody tr:first-child td")];
      expect(columnCount()).toBe(15);
      await change(draw, "2026-11-02");
      expect(columnCount()).toBe(15);
      expect(endingOne()[0].textContent).toBe("1");
      expect(endingOne()[1].getAttribute("data-state")).toBe("after-cutoff");
      await change(draw, "2026-11-06");
      expect(columnCount()).toBe(15);
      expect(endingOne().slice(0, 3).map(cell => cell.textContent)).toEqual(["1", "1", "1"]);
      expect(endingOne().filter(cell => cell.matches('[data-state="after-cutoff"]'))).toHaveLength(10);
      expect(endingOne()[4].querySelector('[aria-hidden="true"]')?.textContent).toBe("\u2014");
      expect(endingOne()[13].getAttribute("data-state")).toBe("not-scheduled");
      expect(container.querySelector('th[data-selected="true"] time')?.getAttribute("datetime")).toBe("2026-11-06");
      const view = (name: string) => act(async () => {
        [...container.querySelectorAll("button")].find(button => button.textContent === name)!.click();
      });
      await view("Running total");
      expect(endingOne().slice(0, 3).map(cell => cell.textContent)).toEqual(["3", "6", "9"]);
      await view("Hits per draw");
      expect(endingOne().slice(0, 3).map(cell => cell.textContent)).toEqual(["3", "3", "3"]);
      await change(draw, "2026-11-09");
      expect(draw.selectedOptions[0].textContent).toContain("No result");
      expect(draw.selectedOptions[0].disabled).toBe(false);
      expect(endingOne()[3].getAttribute("data-state")).toBe("unrecorded");
      expect(endingOne()[4].getAttribute("data-state")).toBe("after-cutoff");
      await change(draw, "");
      expect(columnCount()).toBe(15);
      expect(endingOne()[4].textContent).toBe("3");
    } finally { await act(async () => root.unmount()); }
  });

  it("selects a month inside the grid and updates the shared month-stage summary", async () => {
    const container = document.createElement("div");
    const root = createRoot(container);
    try {
      await act(async () => root.render(React.createElement(EndingDigitSequencePanel, {
        draws: [], allDraws: ["2026-02-02", "2026-07-01", "2026-07-03", "2026-08-03"].map(date => ({ ...first, date })), currentMonthKey: "2026-11",
      })));
      const section = container.querySelector(".terminal-progress")!;
      expect(section.textContent).toContain("Nov 2026 · 0/13 scheduled draws recorded");
      const month = section.querySelector("select")!;
      expect(month.labels?.[0].textContent).toBe("Month");
      expect(month.value).toBe("2026-11");
      const draw = section.querySelectorAll("select")[1];
      const unavailable = () => [...draw.querySelectorAll("option:disabled")].map(option => option.textContent?.trim());
      expect(unavailable()).toEqual(["D14 · Not available"]);
      expect(section.querySelector("thead th[data-unavailable]")?.textContent).toBe("D14N/A");
      expect(section.querySelectorAll('td[data-state="not-scheduled"]')).toHaveLength(10);
      const hits = [...section.querySelectorAll("button")].find(button => button.textContent === "Hits per draw")!;
      await act(async () => hits.click());
      await change(month, "2026-07");
      expect(section.textContent).toContain("July 2026 · 2/14 scheduled draws recorded");
      expect(section.querySelectorAll("thead th")).toHaveLength(15);
      expect(unavailable()).toEqual([]);
      expect(section.querySelector("time")?.dateTime).toBe("2026-07-01");
      const firstDraws = [...section.parentElement!.querySelectorAll("select")].find(select => !section.contains(select))!;
      await change(firstDraws, "2");
      await change(draw, "2026-07-01");
      expect(section.parentElement!.textContent).toContain("First 2 draws of 2");
      await change(month, "2026-08");
      expect(draw.value).toBe("");
      expect(section.querySelector("time")?.dateTime).toBe("2026-08-03");
      expect(section.parentElement!.textContent).toContain("First 1 draw of 1");
      expect(hits.getAttribute("aria-pressed")).toBe("true");
      await change(month, "2026-02");
      expect(section.querySelectorAll("thead th")).toHaveLength(15);
      expect(unavailable()).toEqual(["D13 · Not available", "D14 · Not available"]);
    } finally { await act(async () => root.unmount()); }
  });
});
