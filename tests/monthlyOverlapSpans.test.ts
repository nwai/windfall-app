import React from "react";
import { act } from "react-dom/test-utils";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import { MonthlyOverlapPanel } from "../src/components/MonthlyOverlapPanel";
import type { Draw } from "../src/types";

/**
 * The panel shows two counts of the same month side by side, and they are not the same
 * measurement: the Overlap numbers column stops at the target draw, while the expanded
 * detail totals the whole month. Real December 2026 is used because it contains both
 * cases that make them diverge.
 */
const DECEMBER_2026: Draw[] = [
  { date: "12/2/26", main: [43, 22, 13, 2, 27, 20], supp: [26, 31] },
  { date: "12/4/26", main: [17, 39, 16, 10, 7, 41], supp: [44, 29] },
  { date: "12/7/26", main: [34, 17, 16, 21, 41, 7], supp: [11, 23] },
  { date: "12/9/26", main: [11, 18, 26, 31, 39, 12], supp: [7, 40] },
  { date: "12/11/26", main: [23, 41, 36, 37, 24, 12], supp: [13, 16] },
  { date: "12/14/26", main: [13, 26, 30, 35, 22, 6], supp: [36, 32] },
  { date: "12/16/26", main: [20, 6, 21, 31, 30, 17], supp: [7, 16] },
];

const mount = async () => {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(React.createElement(MonthlyOverlapPanel, {
      history: DECEMBER_2026, today: new Date("2026-12-18T00:00:00Z"),
    }));
  });
  const tick = async (label: string) => {
    const box = [...container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')]
      .find((input) => (input.closest("label")?.textContent ?? "").toLowerCase().includes(label));
    if (box && !box.checked) {
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "checked")!.set!.call(box, true);
        box.dispatchEvent(new Event("click", { bubbles: true }));
      });
    }
    return box;
  };
  return { container, root, tick };
};

describe("Monthly Numbers Overlap counts two different spans", () => {
  it("counts the Overlap numbers column only up to the target draw", async () => {
    const { container, root, tick } = await mount();
    expect(await tick("supp")).toBeTruthy();
    const text = container.textContent ?? "";
    // The 4th draw of the month is 12/9. 7 appeared twice before it, the others once.
    expect(text).toContain("7");
    expect(text).toContain("(2 before)");
    expect(text).toContain("(1 before)");
    await act(async () => { root.unmount(); });
    container.remove();
  });

  it("shows a larger whole-month total for a number that comes up again after the target draw", async () => {
    const { container, root, tick } = await mount();
    await tick("supp");
    const arrow = [...container.querySelectorAll<HTMLElement>("*")]
      .find((node) => node.textContent === "\u25b6");
    await act(async () => { arrow?.click(); });
    const text = container.textContent ?? "";
    // 7 is drawn on 12/4, 12/7, 12/9 and 12/16: two before the target, four in the month.
    expect(text).toContain("\u00d74");
    // And the panel must say the two are not the same figures, where they sit together.
    expect(text).toContain("whole-month totals and are not the same figures");
    expect(text).toContain("stops at the");
    await act(async () => { root.unmount(); });
    container.remove();
  });

  it("explains that a repeated number can be absent from the column entirely", async () => {
    // 16 is drawn four times in the month but is not in the 4th draw, so the column
    // never lists it. Without saying so, the two lists look inconsistent.
    const { container, root, tick } = await mount();
    await tick("supp");
    const arrow = [...container.querySelectorAll<HTMLElement>("*")]
      .find((node) => node.textContent === "\u25b6");
    await act(async () => { arrow?.click(); });
    expect(container.textContent ?? "").toContain("not in the");
    await act(async () => { root.unmount(); });
    container.remove();
  });

  it("tells the reader what the bracketed figure counts", async () => {
    const { container, root } = await mount();
    const header = [...container.querySelectorAll("th")]
      .find((cell) => cell.textContent?.includes("Overlap numbers"));
    expect(header).toBeTruthy();
    const title = header!.getAttribute("title") ?? "";
    expect(title).toContain("prior draws");
    expect(title).toContain("not the number");
    await act(async () => { root.unmount(); });
    container.remove();
  });
});


describe("selecting a month's undrawn numbers", () => {
  const mountWith = async (onUseUndrawnNumbers?: (numbers: number[], monthLabel: string) => void) => {
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    await act(async () => {
      root.render(React.createElement(MonthlyOverlapPanel, {
        history: DECEMBER_2026, today: new Date("2026-12-18T00:00:00Z"), onUseUndrawnNumbers,
      }));
    });
    const undrawnButton = () => [...container.querySelectorAll<HTMLButtonElement>("button")]
      .find((button) => (button.getAttribute("aria-label") ?? "").includes("still undrawn in"));
    return { container, root, undrawnButton };
  };

  it("hands over exactly the undrawn numbers for that month", async () => {
    const calls: Array<{ numbers: number[]; monthLabel: string }> = [];
    const { container, root, undrawnButton } = await mountWith(
      (numbers, monthLabel) => calls.push({ numbers, monthLabel }),
    );
    const button = undrawnButton();
    expect(button).toBeTruthy();
    await act(async () => { button!.click(); });
    expect(calls).toHaveLength(1);
    expect(calls[0].monthLabel).toBe("2026-12");
    // Mains only, through the 4th draw (12/9): everything not yet seen in 12/2 to 12/9.
    expect(calls[0].numbers).toEqual([
      1, 3, 4, 5, 6, 8, 9, 14, 15, 19, 23, 24, 25, 28, 29, 30,
      32, 33, 35, 36, 37, 38, 40, 42, 44, 45,
    ]);
    // 19 distinct mains appear in 12/2 to 12/9, so 26 remain undrawn.
    expect(calls[0].numbers).toHaveLength(26);
    await act(async () => { root.unmount(); });
    container.remove();
  });

  it("hands over a copy, so the panel's own row cannot be mutated by the caller", async () => {
    const captured: number[][] = [];
    const { container, root, undrawnButton } = await mountWith((numbers) => captured.push(numbers));
    await act(async () => { undrawnButton()!.click(); });
    const first = captured[0].slice();
    captured[0].push(999);
    await act(async () => { undrawnButton()!.click(); });
    expect(captured[1]).toEqual(first);
    await act(async () => { root.unmount(); });
    container.remove();
  });

  it("says that clicking replaces the selection, and that it is not a generator rule", async () => {
    const { container, root } = await mountWith(() => {});
    const text = container.textContent ?? "";
    expect(text).toContain("replaces");
    expect(text).toContain("excluded are left out");
    const guardrail = container.querySelector('[data-guardrail-note]');
    expect(guardrail).toBeTruthy();
    expect(guardrail!.textContent).toContain("does not turn overlap evidence into an automatic generator rule");
    await act(async () => { root.unmount(); });
    container.remove();
  });

  it("stays plain text, with no control and no instructions, when the action is not wired", async () => {
    const { container, root, undrawnButton } = await mountWith(undefined);
    expect(undrawnButton()).toBeUndefined();
    expect(container.textContent ?? "").not.toContain("make them the User Selected numbers");
    // The numbers themselves must still be readable.
    expect(container.textContent ?? "").toContain("1, 3, 4, 5, 6, 8, 9");
    await act(async () => { root.unmount(); });
    container.remove();
  });
});
