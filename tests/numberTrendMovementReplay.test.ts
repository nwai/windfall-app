import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { NumberTrendsTable } from "../src/components/NumberTrendsTable";
import { analyzeNumberTrendMovement } from "../src/lib/numberTrendMovement";
import type { Draw } from "../src/types";

const history: Draw[] = Array.from({ length: 32 }, (_, index) => {
  const date = new Date(2026, 0, 2 + Math.floor(index / 3) * 7 + [0, 3, 5][index % 3]);
  return { date: `${date.getMonth() + 1}/${date.getDate()}/26`, main: index % 3 ? [2, 3, 4, 5, 6, 7] : [1, 2, 3, 4, 5, 6], supp: [8, 9] };
});

describe("Number Trends Movement Replay UI", () => {
  let container: HTMLDivElement, root: Root, previousAct: unknown;
  beforeEach(() => {
    container = document.createElement("div"); document.body.appendChild(container); root = createRoot(container);
    previousAct = (globalThis as any).IS_REACT_ACT_ENVIRONMENT;
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  });
  afterEach(async () => {
    await act(async () => root.unmount()); container.remove();
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = previousAct;
  });
  const render = async (props: React.ComponentProps<typeof NumberTrendsTable>) => {
    await act(async () => root.render(React.createElement(NumberTrendsTable, props)));
  };
  const open = async () => {
    const button = container.querySelector<HTMLButtonElement>('#number-trends-movement-replay .windfall-inline-card__button')!;
    await act(async () => button.click());
  };
  const select = async (label: string, value: string) => {
    const field = Array.from(container.querySelectorAll(".windfall-hig-field")).find(field => field.querySelector("label")?.textContent === label)!;
    const control = field.querySelector("select")!;
    await act(async () => { control.value = value; control.dispatchEvent(new Event("change", { bubbles: true })); });
  };
  const numberControl = (number: number) => Array.from(container.querySelectorAll<HTMLButtonElement>('.windfall-trend-replay__numbers [role="radio"]'))
    .find(button => button.textContent === String(number))!;

  it("starts collapsed and inspects any number without touching shared forced or excluded selections", async () => {
    const onToggle = vi.fn(), onTrace = vi.fn();
    await render({ history, allHistory: history, selected: [2], excludedNumbers: [1], onToggle, onTrace });
    expect(container.querySelector(".windfall-trend-replay")).toBeNull();
    await open();
    expect(container.querySelector('[aria-label="Scrollable trend movement timeline"] svg')).not.toBeNull();
    expect(container.textContent).toContain("Current value · n22");
    expect(container.textContent).toContain("20 full-window states");
    expect(numberControl(22).getAttribute("aria-checked")).toBe("true");
    expect(Array.from(container.querySelectorAll('.windfall-trend-replay__numbers [role="radio"]')).map(button => Number(button.textContent)))
      .toEqual(Array.from({ length: 45 }, (_, index) => index + 1));
    expect(Array.from(container.querySelectorAll('.windfall-trend-replay__controls .windfall-hig-field label')).map(label => label.textContent)).not.toContain("Inspect number");
    await act(async () => numberControl(45).click());
    expect(container.textContent).toContain("Current value · n45");
    expect(container.querySelector('[aria-label="Toggle forced inclusion for number 2"]')?.getAttribute("aria-pressed")).toBe("true");
    expect(container.querySelector('[aria-label="Number 1 is unavailable because it is excluded"]')?.hasAttribute("disabled")).toBe(true);
    expect(onToggle).not.toHaveBeenCalled(); expect(onTrace).not.toHaveBeenCalled();
  });

  it("updates all replay evidence on mouse hover, without focus or a generation selection", async () => {
    const onToggle = vi.fn(), onTrace = vi.fn();
    await render({ history, allHistory: history, selected: [2], excludedNumbers: [1], onToggle, onTrace }); await open();
    const focusBefore = document.activeElement;
    await act(async () => numberControl(1).dispatchEvent(new MouseEvent("mouseover", { bubbles: true })));
    const replay = analyzeNumberTrendMovement(history, 1);
    const current = replay.points.at(-1)!;
    expect(numberControl(1).getAttribute("aria-checked")).toBe("true");
    expect(numberControl(22).getAttribute("aria-checked")).toBe("false");
    expect(container.querySelectorAll('.windfall-trend-replay__numbers [aria-checked="true"]')).toHaveLength(1);
    expect(container.querySelector('.windfall-trend-replay__metrics')?.textContent).toContain("Current value · n1");
    expect(container.querySelector('.windfall-trend-replay__metrics dd')?.textContent).toContain(current.deltaPP.toFixed(1));
    expect(container.querySelector('.windfall-trend-replay__chart-scroll title')?.textContent).toBe("Number 1 movement by recorded draw");
    expect(container.querySelector('.windfall-trend-replay__log thead')?.textContent).toContain("n1 in this draw");
    expect(container.querySelector('.windfall-trend-replay__inspection')?.textContent).toContain("n1:");
    expect(document.activeElement).toBe(focusBefore);
    await act(async () => numberControl(1).dispatchEvent(new MouseEvent("mouseout", { bubbles: true, relatedTarget: document.body })));
    expect(numberControl(1).getAttribute("aria-checked")).toBe("true");
    expect(onToggle).not.toHaveBeenCalled(); expect(onTrace).not.toHaveBeenCalled();
    await open(); await open();
    expect(numberControl(1).getAttribute("aria-checked")).toBe("true");
    expect(container.textContent).toContain("Current value · n1");
  });

  it("supports keyboard focus, arrow keys and Home/End with one tab stop", async () => {
    await render({ history, allHistory: history }); await open();
    expect(numberControl(22).tabIndex).toBe(0);
    expect(numberControl(1).tabIndex).toBe(-1);
    await act(async () => numberControl(22).focus());
    for (const [key, number] of [["ArrowRight", 23], ["ArrowLeft", 22], ["Home", 1], ["ArrowLeft", 45], ["ArrowRight", 1], ["End", 45], ["ArrowUp", 44], ["ArrowDown", 45]] as const) {
      await act(async () => document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true })));
      expect(document.activeElement).toBe(numberControl(number));
      expect(numberControl(number).getAttribute("aria-checked")).toBe("true");
      expect(numberControl(number).tabIndex).toBe(0);
      expect(container.querySelectorAll('.windfall-trend-replay__numbers [tabindex="0"]')).toHaveLength(1);
      expect(container.querySelector('.windfall-trend-replay__metrics')?.textContent).toContain(`Current value · n${number}`);
    }
    await act(async () => numberControl(7).focus());
    expect(container.textContent).toContain("Current value · n7");
  });

  it("retains the inspected number on source changes and documents pointer and touch inspection", async () => {
    const props = { history: history.slice(-6), allHistory: history };
    await render(props); await open();
    await act(async () => numberControl(9).click());
    const all = container.querySelectorAll<HTMLInputElement>('fieldset input[type="radio"]')[1];
    await act(async () => all.click());
    expect(numberControl(9).getAttribute("aria-checked")).toBe("true");
    expect(container.querySelector('.windfall-trend-replay__scope')?.textContent).toContain("All history · 32");
    const help = container.querySelector<HTMLButtonElement>('.windfall-trend-replay__controls [aria-label="About Movement Replay"]')!;
    await act(async () => help.click());
    expect(document.querySelector('[role="tooltip"]')?.textContent).toContain("starts at 22");
    expect(document.querySelector('[role="tooltip"]')?.textContent).toContain("Hover, click or tap");
    await act(async () => help.click());
    const manual = readFileSync("public/user-manual.html", "utf8");
    expect(manual).toContain("The default is <strong>22</strong>");
    expect(manual).toContain("Hover a number to immediately update");
  });

  it("follows the panel's local source, handles short windows, and refreshes from real history", async () => {
    const props = { history: history.slice(-6), allHistory: history };
    await render(props); await open();
    expect(container.querySelector(".windfall-trend-replay__scope")?.textContent).toContain("WFMQYH · 6 qualifying real draws");
    expect(container.querySelector(".windfall-trend-replay__metrics")?.textContent).toContain("Needs 13 real draws");
    expect(container.querySelector('[aria-label="Next-draw results by fixed trend band"]')?.textContent).not.toContain("NaN");
    const all = container.querySelectorAll<HTMLInputElement>('fieldset input[type="radio"]')[1];
    await act(async () => all.click());
    expect(container.querySelector(".windfall-trend-replay__scope")?.textContent).toContain("All history · 32 qualifying real draws");
    expect(container.querySelector(".windfall-trend-replay__metrics")?.textContent).toContain("20 full-window states");
    await render({ ...props, allHistory: history.slice(0, 30) });
    expect(container.querySelector(".windfall-trend-replay__scope")?.textContent).toContain("All history · 30 qualifying real draws");
  });

  it("provides real temporal rows, raw comparison counts and accessible methodology", async () => {
    await render({ history, allHistory: history }); await open();
    const log = container.querySelector('[aria-label="Movement replay draw log"]')!;
    expect(log.querySelectorAll("tbody tr")).toHaveLength(32);
    expect(log.querySelector("tbody tr")?.textContent).toContain("Not available in this source");
    const dates = Array.from(log.querySelectorAll("tbody th")).map(cell => cell.textContent);
    expect(dates[0]).toBe("3/16/26");
    expect(dates.at(-1)).toBe("1/2/26");
    expect(container.querySelectorAll('[data-current-band="true"]')).toHaveLength(1);
    const help = container.querySelector<HTMLButtonElement>('button[aria-label="About next-draw trend comparisons"]')!;
    await act(async () => help.click());
    expect(document.querySelector('[role="tooltip"]')?.textContent).toContain("trials are not independent");
    expect(document.querySelector('[role="tooltip"]')?.textContent).toContain("outcome is never used");
    await act(async () => help.click());
    expect(container.textContent).toContain("not a next-draw forecast");
  });

  it("commits draw inspection independently and returns to the latest real point", async () => {
    const onToggle = vi.fn();
    await render({ history, allHistory: history, onToggle }); await open();
    const slider = container.querySelector<HTMLInputElement>('.windfall-trend-replay__scrubber input[type="range"]')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(slider, "0");
      slider.dispatchEvent(new Event("input", { bubbles: true }));
      slider.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
    });
    expect(container.querySelector(".windfall-trend-replay__inspection")?.textContent).toContain("1/2/26");
    expect(container.querySelector(".windfall-trend-replay__inspection")?.textContent).toContain("Warm-up");
    const latest = Array.from(container.querySelectorAll<HTMLButtonElement>("button")).find(button => button.textContent === "Latest")!;
    await act(async () => latest.click());
    expect(container.querySelector(".windfall-trend-replay__inspection")?.textContent).toContain("3/16/26");
    expect(onToggle).not.toHaveBeenCalled();
  });

  it("keeps an empty replay honest and documents the score limits and no-lookahead method", async () => {
    await render({ history: [], allHistory: [] }); await open();
    expect(container.textContent).toContain("No qualifying real draws in this source");
    expect(container.querySelector(".windfall-trend-replay__chart-scroll")).toBeNull();
    const manual = readFileSync("public/user-manual.html", "utf8");
    expect(manual).toContain('id="number-trends-movement-replay"');
    expect(manual).toContain("-76.9 to +76.9");
    expect(manual).toContain("not a hit/miss indicator");
  });
});
