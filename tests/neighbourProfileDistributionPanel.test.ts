import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import NeighbourProfileDistributionPanel from "../src/components/candidates/NeighbourProfileDistributionPanel";
import {
  buildNeighbourProfileCloud,
  buildNeighbourProfileQuotaPlan,
} from "../src/lib/latestNeighbourProfileQuotas";
import type { Draw } from "../src/types";

let container: HTMLDivElement, root: Root | undefined;
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(async () => { await act(async () => root?.unmount()); root = undefined; container?.remove(); });

const history: Draw[] = [
  { date: "2026-06-01", main: [1, 2, 3, 4, 10, 20], supp: [30, 40] },
  { date: "2026-06-03", main: [6, 7, 8, 13, 14, 15], supp: [16, 17] },
  { date: "2026-06-05", main: [5, 9, 11, 19, 21, 29], supp: [23, 24] },
];
const field = Array.from({ length: 45 }, (_, i) => i + 1);
const cloud = buildNeighbourProfileCloud([...history[2].main, ...history[2].supp]);
const plan = (requested: number, available: number[] = field) => buildNeighbourProfileQuotaPlan(
  requested, history, { countScope: "mains", cloud, availableNumbers: available },
);

async function mount(props: Partial<React.ComponentProps<typeof NeighbourProfileDistributionPanel>> = {}) {
  container = document.createElement("div"); document.body.append(container); root = createRoot(container);
  await act(async () => root!.render(React.createElement(NeighbourProfileDistributionPanel, {
    enabled: true, onEnabledChange: () => {}, countScope: "mains", onCountScopeChange: () => {},
    plan: plan(12), requested: 12, ...props,
  })));
}

describe("neighbour profile distribution panel", () => {
  it("shows the observed counts and the allocation that follows from them", async () => {
    await mount();
    const rows = [...container.querySelectorAll("tbody tr")];
    expect(rows.length).toBeGreaterThan(0);
    const allocated = rows.reduce((sum, row) => sum + Number(row.children[4].textContent), 0);
    expect(allocated).toBe(12);
    const observed = rows.reduce((sum, row) => sum + Number(row.children[2].textContent), 0);
    expect(observed).toBe(2);
    expect(container.querySelector('[role="status"]')!.textContent).toContain("2 draw transitions");
    expect(container.textContent).toContain("the six played numbers");
  });

  it("states the scope in the summary and offers both bases, plus None", async () => {
    await mount();
    const scope = container.querySelector<HTMLSelectElement>('[aria-label="Neighbour profile scope"]')!;
    // None is the shipped choice and means no counting basis has been picked, so matching
    // stays inert rather than defaulting to the six played numbers unasked.
    expect([...scope.options].map(option => option.value)).toEqual(["none", "mains", "all8"]);
    expect(scope.value).toBe("mains");
    expect(scope.disabled).toBe(false);
  });

  it("says nothing is matched while Counted over is None", async () => {
    await mount({ countScope: "none" });
    expect(container.textContent).toContain("Counted over is None, so nothing is matched");
    expect(container.querySelector("table")).toBeNull();
  });

  it("names an unreachable profile instead of quietly allocating fewer", async () => {
    const narrowed = plan(12, field.filter(n => !cloud.pm2.has(n)));
    await mount({ plan: narrowed, requested: 12 });
    expect(narrowed.droppedProfiles.size).toBeGreaterThan(0);
    expect(container.textContent).toContain("unreachable from the current pool");
    expect(container.textContent).toContain("not reachable");
    expect(container.querySelector('[role="alert"]')!.textContent).toContain("could not be allocated");
  });

  it("explains why it is unavailable rather than showing an empty table", async () => {
    await mount({ disabledReason: "Separate counts are set, and they name a single profile." });
    expect(container.querySelector("table")).toBeNull();
    expect(container.textContent).toContain("they name a single profile");
    expect(container.querySelector<HTMLInputElement>('input[type="checkbox"]')!.disabled).toBe(true);
  });

  it("says so when there is no usable latest draw", async () => {
    await mount({ plan: null });
    expect(container.querySelector("table")).toBeNull();
    expect(container.textContent).toContain("No usable latest real draw");
  });

  it("carries the construction-not-prediction wording in its help", async () => {
    await mount();
    expect(container.textContent).toContain("not the chance it happens next");
    expect(container.textContent).toContain("does not improve");
  });
});
