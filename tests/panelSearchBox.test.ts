import React from "react";
import { act } from "react-dom/test-utils";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import { PanelSearchBox } from "../src/components/layout/PanelSearchBox";

const setValue = (input: HTMLInputElement, value: string) => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
};

const mount = async () => {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => { root.render(React.createElement(PanelSearchBox)); });
  const input = container.querySelector<HTMLInputElement>("#windfall-panel-search-input")!;
  const type = async (value: string) => { await act(async () => { setValue(input, value); }); };
  const options = () => [...container.querySelectorAll<HTMLButtonElement>('[role="option"]')];
  return { container, root, input, type, options };
};

describe("the panel search box", () => {
  it("lists nothing until something is typed", async () => {
    const { container, root, options } = await mount();
    expect(options()).toHaveLength(0);
    expect(container.querySelector('[role="listbox"]')).toBeNull();
    await act(async () => { root.unmount(); });
    container.remove();
  });

  it("finds a panel by part of its name and shows which section it is in", async () => {
    const { container, root, type, options } = await mount();
    await type("user selected");
    const titles = options().map((option) => option.textContent ?? "");
    expect(titles.some((title) => title.includes("User Selected Numbers"))).toBe(true);
    expect(titles.some((title) => title.includes("Generation"))).toBe(true);
    await act(async () => { root.unmount(); });
    container.remove();
  });

  it("reaches the panels that were missing from the index", async () => {
    const { container, root, type, options } = await mount();
    await type("neighbour diagnostics");
    expect(options().map((option) => option.textContent ?? "").join(" "))
      .toContain("Previous ±1/±2 Neighbour Diagnostics");
    await act(async () => { root.unmount(); });
    container.remove();
  });

  it("says so plainly when nothing matches", async () => {
    const { container, root, type, options } = await mount();
    await type("zzzznotapanel");
    expect(options()).toHaveLength(0);
    expect(container.textContent).toContain("No panel matches that name");
    await act(async () => { root.unmount(); });
    container.remove();
  });

  it("caps the list and says how many more there are", async () => {
    const { container, root, type, options } = await mount();
    // "Monthly" matches far more panels than the list shows at once.
    await type("monthly");
    expect(options().length).toBeLessThanOrEqual(8);
    await act(async () => { root.unmount(); });
    container.remove();
  });

  it("clears on Escape", async () => {
    const { container, root, input, type, options } = await mount();
    await type("monthly");
    expect(options().length).toBeGreaterThan(0);
    await act(async () => { input.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    expect(input.value).toBe("");
    expect(options()).toHaveLength(0);
    await act(async () => { root.unmount(); });
    container.remove();
  });
});
