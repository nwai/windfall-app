import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { UserSelectedNumbersPanel } from "../src/components/UserSelectedNumbersPanel";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let container: HTMLDivElement;

beforeEach(() => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  try { localStorage.clear(); } catch { /* privacy modes */ }
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

type Props = Partial<React.ComponentProps<typeof UserSelectedNumbersPanel>>;

const render = (props: Props = {}) => act(async () => root.render(
  React.createElement(UserSelectedNumbersPanel, {
    userSelectedNumbers: [],
    setUserSelectedNumbers: () => {},
    persistKey: `test-${Math.random()}`,
    ...props,
  } as React.ComponentProps<typeof UserSelectedNumbersPanel>),
));

const checkbox = (label: string): HTMLInputElement | undefined => [...container.querySelectorAll("label")]
  .find((element) => element.textContent?.includes(label))
  ?.querySelector("input[type=checkbox]") as HTMLInputElement | undefined;

const budget = () => container.querySelector('[data-testid="user-selected-forced-budget"]');

describe("Force selected checkbox", () => {
  it("sits beside Exclude unselected", async () => {
    await render({ userSelectedNumbers: [3, 9], onToggleAutoExclude: () => {}, onToggleForceSelected: () => {} });
    expect(checkbox("Exclude unselected")).toBeTruthy();
    expect(checkbox("Force selected")).toBeTruthy();
    // Same row, so it reads as the pair of switches it is.
    const row = checkbox("Exclude unselected")!.closest("div");
    expect(row?.contains(checkbox("Force selected")!)).toBe(true);
  });

  it("is disabled until something is selected", async () => {
    await render({ userSelectedNumbers: [], onToggleForceSelected: () => {} });
    expect(checkbox("Force selected")!.disabled).toBe(true);
    expect(budget()).toBeNull();
  });

  it("is enabled once a number is selected", async () => {
    await render({ userSelectedNumbers: [3], onToggleForceSelected: () => {} });
    expect(checkbox("Force selected")!.disabled).toBe(false);
    expect(budget()).toBeTruthy();
  });

  it("reports the switch to the caller", async () => {
    const onToggleForceSelected = vi.fn();
    await render({ userSelectedNumbers: [3, 9], onToggleForceSelected });
    await act(async () => checkbox("Force selected")!.click());
    expect(onToggleForceSelected).toHaveBeenCalledWith(true);
  });

  it("is independent of the exclusion switch: both can be on at once", async () => {
    await render({
      userSelectedNumbers: [3, 9], autoExcludeUnselected: true, forceSelected: true,
      onToggleAutoExclude: () => {}, onToggleForceSelected: () => {},
      pooledForcedNumbers: [3, 9],
    });
    expect(checkbox("Exclude unselected")!.checked).toBe(true);
    expect(checkbox("Force selected")!.checked).toBe(true);
  });

  it("turns itself off when the last selection goes", async () => {
    const onToggleForceSelected = vi.fn();
    await render({ userSelectedNumbers: [3], forceSelected: true, onToggleForceSelected });
    onToggleForceSelected.mockClear();
    await render({ userSelectedNumbers: [], forceSelected: true, onToggleForceSelected });
    expect(onToggleForceSelected).toHaveBeenCalledWith(false);
  });
});

describe("the forced-slot readout", () => {
  it("counts every panel's forced numbers, not only this one's", async () => {
    await render({
      userSelectedNumbers: [3, 9], forceSelected: true, onToggleForceSelected: () => {},
      pooledForcedNumbers: [3, 9, 30, 31, 32],
      otherForcedHolders: [{ label: "Hot vs Cold", count: 3 }],
    });
    expect(budget()!.textContent).toContain("5 of 8 forced");
    expect(budget()!.textContent).toContain("This panel is holding 2");
    expect(budget()!.textContent).toContain("Hot vs Cold 3");
  });

  it("says what ticking it would add, while it is off", async () => {
    await render({
      userSelectedNumbers: [3, 9, 20], forceSelected: false, onToggleForceSelected: () => {},
      pooledForcedNumbers: [30, 31],
    });
    expect(budget()!.textContent).toContain("2 of 8 forced");
    expect(budget()!.textContent).toContain("would add 3");
  });

  it("warns, and says what to do, when the pool cannot fit", async () => {
    await render({
      userSelectedNumbers: [1, 2, 3, 4, 5, 6, 7, 8, 9], forceSelected: true, onToggleForceSelected: () => {},
      pooledForcedNumbers: [1, 2, 3, 4, 5, 6, 7, 8, 9],
    });
    expect(budget()!.textContent).toContain("9 of 8 forced");
    expect(budget()!.textContent).toContain("generation will refuse");
    expect(budget()!.textContent).toContain("Deselect 1");
  });

  it("does not warn when the slots are exactly full", async () => {
    await render({
      userSelectedNumbers: [1, 2, 3, 4, 5, 6, 7, 8], forceSelected: true, onToggleForceSelected: () => {},
      pooledForcedNumbers: [1, 2, 3, 4, 5, 6, 7, 8],
    });
    expect(budget()!.textContent).toContain("8 of 8 forced");
    expect(budget()!.textContent).not.toContain("generation will refuse");
  });

  it("says when an exclusion is keeping a selected number out of the forced pool", async () => {
    await render({
      userSelectedNumbers: [3, 9, 20], forceSelected: true, onToggleForceSelected: () => {},
      excludedNumbers: [9], pooledForcedNumbers: [3, 20],
    });
    expect(budget()!.textContent).toContain("1 selected number is excluded elsewhere");
    expect(budget()!.textContent).toContain("This panel is holding 2");
  });
});
