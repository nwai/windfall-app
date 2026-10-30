import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppWorkflowNav } from "../src/components/layout/AppWorkflowNav";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root, container: HTMLDivElement;
beforeEach(() => {
  vi.useFakeTimers(); vi.setSystemTime(new Date("2026-10-23T09:29:58Z"));
  container = document.createElement("div"); document.body.append(container); root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount()); container.remove();
  vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers();
});
const timer = () => container.querySelector('[role="timer"]')!;

describe("Shortcut bar entry-close timer", () => {
  it("ticks in place and advances after Friday closing without rerendering the navigation parent", async () => {
    let parentRenders = 0;
    function Parent() { parentRenders++; return React.createElement(AppWorkflowNav); }
    await act(async () => root.render(React.createElement(Parent)));
    expect(timer().textContent).toBe("00:00:00:02 AEST");
    expect(timer().getAttribute("aria-live")).toBe("off");
    expect(container.querySelectorAll('nav a[href^="#workflow-"]')).toHaveLength(6);
    await act(async () => { vi.advanceTimersByTime(1000); });
    expect(timer().textContent).toBe("00:00:00:01 AEST");
    await act(async () => { vi.advanceTimersByTime(1000); });
    expect(timer().textContent).toBe("03:00:00:00 AEST");
    expect(parentRenders).toBe(1);
    expect(vi.getTimerCount()).toBe(1);
    await act(async () => root.render(null));
    expect(vi.getTimerCount()).toBe(0);
  });
  it("resynchronises to the real device clock after focus or visibility changes", async () => {
    await act(async () => root.render(React.createElement(AppWorkflowNav)));
    vi.setSystemTime(new Date("2026-10-26T10:00:00Z"));
    await act(async () => { window.dispatchEvent(new Event("focus")); });
    expect(timer().textContent).toBe("01:23:30:00 AEST");
    vi.setSystemTime(new Date("2026-10-28T09:29:59Z"));
    await act(async () => { document.dispatchEvent(new Event("visibilitychange")); });
    expect(timer().textContent).toBe("00:00:00:01 AEST");
  });
  it("provides keyboard-accessible deadline and device-clock details", async () => {
    await act(async () => root.render(React.createElement(AppWorkflowNav)));
    const help = container.querySelector<HTMLButtonElement>('button[aria-label="About next draw entry-close countdown"]')!;
    expect(help).toBeTruthy();
    await act(async () => { help.focus(); help.click(); });
    expect(document.body.textContent).toContain("days:hours:minutes:seconds");
    expect(document.body.textContent).toContain("8:30 pm Melbourne during daylight saving");
    expect(document.body.textContent).toContain("independently of loaded history and WFMQYH");
    expect(document.body.querySelector('time')?.dateTime).toBe("2026-10-23T09:30:00.000Z");
  });
  it("keeps sticky panel offsets aligned with responsive navigation height and restores on unmount", async () => {
    let resize: ResizeObserverCallback | undefined, height = 96;
    const disconnect = vi.fn();
    vi.stubGlobal("ResizeObserver", class {
      constructor(callback: ResizeObserverCallback) { resize = callback; }
      observe() {} disconnect = disconnect;
    });
    vi.spyOn(HTMLElement.prototype,"getBoundingClientRect").mockImplementation(() => ({height}) as DOMRect);
    document.documentElement.style.setProperty("--wf-workflow-nav-height","50px");
    await act(async () => root.render(React.createElement(AppWorkflowNav)));
    expect(document.documentElement.style.getPropertyValue("--wf-workflow-nav-height")).toBe("96px");
    height = 104;
    await act(async () => { resize!([],{} as ResizeObserver); });
    expect(document.documentElement.style.getPropertyValue("--wf-workflow-nav-height")).toBe("104px");
    await act(async () => root.render(null));
    expect(disconnect).toHaveBeenCalledOnce();
    expect(document.documentElement.style.getPropertyValue("--wf-workflow-nav-height")).toBe("50px");
    document.documentElement.style.removeProperty("--wf-workflow-nav-height");
  });
});
