import React from "react";
import { act } from "react-dom/test-utils";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../src/App";

/**
 * Drives the real Reset setup button in a mounted app.
 *
 * The source-level tests beside this file all passed while the reset did nothing whatever:
 * the snapshot capture had been written as a plain statement placed after the component's
 * JSX return, so it never executed and every press hit the `if (!pristine) return;` guard.
 * Reading the source cannot catch that. Pressing the button can.
 */

const setNumber = (input: HTMLInputElement, value: string) => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
};

let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

const mount = async () => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => { root.render(React.createElement(App)); });
};

const byText = <T extends HTMLElement>(selector: string, text: string | RegExp): T | undefined =>
  [...container.querySelectorAll<T>(selector)].find((e) => {
    const t = (e.textContent ?? "").trim();
    return typeof text === "string" ? t === text : text.test(t);
  });

const openCards = async () => {
  const setup = byText<HTMLElement>("summary", /^.?Candidate Generation Setup/);
  if (setup) await act(async () => { setup.click(); });
  for (const title of [/^Shape & Bucket Quotas/, /^Number Biases/]) {
    const card = byText<HTMLButtonElement>("button", title);
    if (card) await act(async () => { card.click(); });
  }
};

const setSelect = (select: HTMLSelectElement, value: string) => {
  Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(select, value);
  select.dispatchEvent(new Event("change", { bubbles: true }));
};

const checkboxLabelled = (text: RegExp): HTMLInputElement | undefined =>
  [...container.querySelectorAll<HTMLLabelElement>("label")]
    .find((l) => text.test(l.textContent ?? ""))
    ?.querySelector<HTMLInputElement>('input[type="checkbox"]') ?? undefined;

const decadeSelects = () =>
  [...container.querySelectorAll<HTMLSelectElement>(".windfall-influence-bias-grid select")];

const resetButton = () => byText<HTMLButtonElement>("button", "Reset setup")!;
const groupBiasInput = () =>
  container.querySelector<HTMLInputElement>('input[aria-label="Generation bias for numbers 1-9"]');

beforeEach(() => { vi.spyOn(window, "confirm").mockReturnValue(true); });
afterEach(async () => {
  if (root) await act(async () => { root.unmount(); });
  container?.remove();
  vi.restoreAllMocks();
  window.localStorage.clear();
});

describe("pressing Reset setup", () => {
  it("actually does something", async () => {
    await mount();
    const button = resetButton();
    expect(button).toBeTruthy();
    expect(button.disabled).toBe(false);

    await act(async () => { button.click(); });

    // both only appear after applySnapshot has run, so they prove the capture existed
    expect(container.textContent).toContain("Generation setup reset");
    expect(container.textContent).toContain("reset to the shipped defaults");
  }, 180000);

  it("puts back every control reported as holding its value", async () => {
    await mount();
    await openCards();

    // the four named in the bug report, each set away from its shipped state
    const decade = decadeSelects();
    expect(decade.length, "decade bias selects should be reachable").toBeGreaterThan(0);
    const group = groupBiasInput();
    expect(group, "the 1-9 group bias input should be reachable").toBeTruthy();
    const mrb = checkboxLabelled(/Enable per-bucket boost/);
    expect(mrb, "the monthly repeat bias checkbox should be reachable").toBeTruthy();
    const boost = checkboxLabelled(/Boost User Selected numbers during generation/);
    expect(boost, "the selected-number boost checkbox should be reachable").toBeTruthy();

    await act(async () => { setSelect(decade[0], "3"); });
    await act(async () => { setNumber(group!, "4"); });
    await act(async () => { mrb!.click(); });
    await act(async () => { boost!.click(); });

    expect(decadeSelects()[0].value).toBe("3");
    expect(groupBiasInput()!.value).toBe("4");
    expect(checkboxLabelled(/Enable per-bucket boost/)!.checked).toBe(true);
    expect(checkboxLabelled(/Boost User Selected numbers/)!.checked).toBe(true);

    await act(async () => { resetButton().click(); });

    expect(decadeSelects()[0].value, "decade bias").toBe("0");
    expect(groupBiasInput()!.value, "group bias").toBe("0");
    expect(checkboxLabelled(/Enable per-bucket boost/)!.checked, "monthly repeat bias").toBe(false);
    expect(checkboxLabelled(/Boost User Selected numbers/)!.checked, "selected-number boost").toBe(false);
  }, 180000);

  it("asks before clearing anything, and does nothing if the answer is no", async () => {
    vi.restoreAllMocks();
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(false);
    await mount();
    await openCards();
    const input = groupBiasInput()!;
    await act(async () => { setNumber(input, "3"); });

    await act(async () => { resetButton().click(); });

    expect(confirmSpy).toHaveBeenCalled();
    expect(groupBiasInput()!.value).toBe("3");
    expect(container.textContent).not.toContain("Generation setup reset.");
  }, 180000);

  it("resets to the shipped defaults, not to the autosaved session", async () => {
    // The tests above start from an empty browser, so the autosave restore is a no-op in
    // them and they say nothing about what happens to a returning user. This one saves a
    // session, reloads it, and checks that Reset setup still returns the shipped defaults
    // rather than handing the restored session straight back - which would look exactly like
    // the reset not working.
    //
    // It does not discriminate the capture hook's position relative to the autosave hook:
    // moving it below was tried and this still passes, because the restore's setState calls
    // land in a later render than the capture's closure. What it does catch is a capture that
    // happens too late to hold the shipped state at all.
    //
    // The autosave is written by the app itself rather than hand-built, because applySnapshot
    // needs far more of the snapshot than is obvious and a partial one just throws.
    await mount();
    await openCards();
    await act(async () => { setSelect(decadeSelects()[0], "4"); });
    await act(async () => { setNumber(groupBiasInput()!, "5"); });
    await act(async () => { checkboxLabelled(/Enable per-bucket boost/)!.click(); });
    await act(async () => { window.dispatchEvent(new Event("pagehide")); });
    expect(window.localStorage.getItem("app:autosave:v1"), "the app should have autosaved").toBeTruthy();
    await act(async () => { root.unmount(); });
    container.remove();

    // second visit: the saved session comes back
    await mount();
    await openCards();
    expect(decadeSelects()[0].value, "the autosave should have been restored").toBe("4");
    expect(groupBiasInput()!.value).toBe("5");
    expect(checkboxLabelled(/Enable per-bucket boost/)!.checked).toBe(true);

    await act(async () => { resetButton().click(); });

    expect(decadeSelects()[0].value, "decade bias must return to the shipped 0, not the saved 4").toBe("0");
    expect(groupBiasInput()!.value, "group bias must return to the shipped 0, not the saved 5").toBe("0");
    expect(checkboxLabelled(/Enable per-bucket boost/)!.checked, "monthly repeat bias").toBe(false);
  }, 300000);

  it("clears a forced-number source and the mirror that would refill it", async () => {
    // Number Trends was the one forced-number source of six the reset could not reach: the
    // snapshot captured it but nothing restored it, so picks made there stayed forced into
    // every candidate after a clean slate. The DGA strip mirror was the second gap - it
    // writes the neighbour builder's numbers from userSelectedNumbers, which a reset keeps on
    // purpose, so leaving the mirror on let it put the cleared numbers straight back.
    //
    // Both are read back through the app's own serializer rather than hunted for in the DOM:
    // force an autosave, inspect it, and compare before and after.
    await mount();
    await act(async () => { window.dispatchEvent(new Event("pagehide")); });
    const saved = JSON.parse(window.localStorage.getItem("app:autosave:v1")!);
    expect(saved).toHaveProperty("trendSelectedNumbers");

    // plant the two settings in the saved session and let the app restore them
    saved.trendSelectedNumbers = [7, 13];
    saved.mirrorDgaStripToPreviousNeighbour = true;
    window.localStorage.setItem("app:autosave:v1", JSON.stringify(saved));
    await act(async () => { root.unmount(); });
    container.remove();

    await mount();
    await act(async () => { window.dispatchEvent(new Event("pagehide")); });
    const restored = JSON.parse(window.localStorage.getItem("app:autosave:v1")!);
    expect(restored.trendSelectedNumbers, "the planted session should have restored").toEqual([7, 13]);
    expect(restored.mirrorDgaStripToPreviousNeighbour).toBe(true);

    await act(async () => { resetButton().click(); });
    await act(async () => { window.dispatchEvent(new Event("pagehide")); });
    const afterReset = JSON.parse(window.localStorage.getItem("app:autosave:v1")!);

    expect(afterReset.trendSelectedNumbers, "Number Trends picks must not survive a clean slate").toEqual([]);
    expect(afterReset.mirrorDgaStripToPreviousNeighbour, "the mirror must go back off").toBe(false);
  }, 300000);
});
