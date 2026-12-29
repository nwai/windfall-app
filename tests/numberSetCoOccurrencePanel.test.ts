import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { NumberSetCoOccurrencePanel } from "../src/components/NumberSetCoOccurrencePanel";
import { buildCoOccurrenceReport } from "../src/lib/numberSetCoOccurrence";
import type { Draw } from "../src/types";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const history: Draw[] = readFileSync(resolve(process.cwd(), "src/windfall_history_lottolyzer.csv"), "utf8")
  .trim().split("\n").slice(1)
  .map((line) => {
    const f = line.split(",");
    return { date: f[0], main: f.slice(1, 7).map(Number), supp: f.slice(7, 9).map(Number) };
  })
  .filter((d) => [...d.main, ...d.supp].every((n) => Number.isInteger(n) && n >= 1 && n <= 45));

/**
 * A triple the committed history has never held, found in the history rather than
 * written down here. {18,32,34} was the standing choice and is expected to appear
 * about 1.6 times in a history this long, so a future draw would have turned the
 * "Never" assertions below into failures about the wrong thing.
 */
const neverDrawnTriple = (rows: Draw[]): number[] => {
  const eights = rows.map((row) => new Set([...row.main, ...row.supp]));
  for (let a = 1; a <= 45; a += 1) {
    for (let b = a + 1; b <= 45; b += 1) {
      for (let c = b + 1; c <= 45; c += 1) {
        if (!eights.some((eight) => eight.has(a) && eight.has(b) && eight.has(c))) return [a, b, c];
      }
    }
  }
  throw new Error("every triple has been drawn, which cannot happen for this history size");
};

let root: Root;
let container: HTMLDivElement;

beforeEach(() => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

const render = () => act(async () => root.render(React.createElement(NumberSetCoOccurrencePanel, { history })));
const numberButton = (n: number) => container.querySelector<HTMLButtonElement>(`[aria-label="Number ${n}"]`);
const choose = async (numbers: number[]) => {
  for (const n of numbers) await act(async () => numberButton(n)!.click());
};
const text = () => container.textContent ?? "";

describe("number set co-occurrence panel", () => {
  it("offers every number from 1 to 45 and starts with nothing chosen", async () => {
    await render();
    // aria-pressed marks the number buttons; the section and its help button also
    // carry labels beginning "Number ", so a prefix selector would overcount by two
    expect(container.querySelectorAll("button[aria-pressed]")).toHaveLength(45);
    expect(text()).toContain("Nothing chosen yet");
    expect(text()).toContain("Choose at least 2 numbers");
  });

  it("counts a chosen pair and shows the exact expectation beside it", async () => {
    await render();
    await choose([19, 35]);
    expect(numberButton(19)?.getAttribute("aria-pressed")).toBe("true");
    expect(text()).toContain("Chosen: 19, 35");
    // Derived from the committed history rather than pinned, so adding a draw does not
    // fail this: the point is that the expectation is shown, and is the right one.
    const pairAllEight = (history.length * 8 * 7) / (45 * 44);
    const pairMains = (history.length * 6 * 5) / (45 * 44);
    expect(text()).toContain(pairAllEight.toFixed(2));
    expect(text()).toContain(pairMains.toFixed(2));
    expect(text()).toContain("Ordinary");
  });

  it("tells a never-drawn set how ordinary that is, rather than leaving a bare zero", async () => {
    await render();
    await choose(neverDrawnTriple(history));
    expect(text()).toContain("Never");
    expect(text()).toContain("ordinary outcome");
    // Derived like the pair above. Pinned at 1.61 this read correctly at 408 and 409
    // draws and would have broken on the next one, which is the slowest kind of brittle
    // test to notice.
    const tripleAllEight = (history.length * 8 * 7 * 6) / (45 * 44 * 43);
    expect(text()).toContain(tripleAllEight.toFixed(2));
  });

  it("never shows a count without the figure that makes it readable", async () => {
    await render();
    for (const set of [[19, 35], neverDrawnTriple(history), [11, 29, 37], [1, 2, 3, 4, 5, 6]]) {
      await act(async () => container.querySelector<HTMLButtonElement>("button")!.closest("section") && null);
      await choose(set);
      const shown = text();
      expect(shown, set.join(",")).toContain("Chance expects");
      expect(shown, set.join(",")).toMatch(/chance|fair machine/i);
      // clear for the next set
      const clear = [...container.querySelectorAll("button")].find((b) => b.textContent === "Clear");
      await act(async () => (clear as HTMLButtonElement).click());
    }
  });

  it("breaks a set of three into its pairs, and leaves a pair whole", async () => {
    await render();
    await choose([17, 31, 33]);
    expect(text()).toContain("Its pairs");
    expect(text()).toContain("A set can be rare while every pair inside it is ordinary");
    const clear = [...container.querySelectorAll("button")].find((b) => b.textContent === "Clear");
    await act(async () => (clear as HTMLButtonElement).click());
    await choose([17, 31]);
    expect(text()).not.toContain("Its pairs");
  });

  it("stops at eight numbers, the whole of a draw, and says why", async () => {
    await render();
    await choose([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(text()).toContain("8 is the most there can be, because a draw holds eight numbers");
    expect(numberButton(9)?.disabled).toBe(true);
    await act(async () => numberButton(9)!.click());
    expect(text()).toContain("Chosen: 1, 2, 3, 4, 5, 6, 7, 8");
  });

  it("marks the mains card as impossible for a set of eight rather than showing a bare zero", async () => {
    await render();
    await choose([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(text()).toContain("Cannot happen");
    expect(text()).toContain("only six main numbers");
    expect(text()).toContain("arithmetic rather than a result");
  });

  it("answers an eight-number set with a waiting time instead of a share of sets", async () => {
    await render();
    await choose([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(text()).toContain("all but certain");
    expect(text()).toMatch(/years of draws/);
  });

  it("removes a number when it is tapped again, and Clear empties the set", async () => {
    await render();
    await choose([19, 35]);
    await choose([35]);
    expect(text()).toContain("Chosen: 19");
    const clear = [...container.querySelectorAll("button")].find((b) => b.textContent === "Clear");
    await act(async () => (clear as HTMLButtonElement).click());
    expect(text()).toContain("Nothing chosen yet");
  });

  it("puts the comparison against every other set of that size in front of the user", async () => {
    await render();
    await choose([17, 31, 33]);
    expect(text()).toContain("have never been drawn together");
    expect(text()).toContain("14,190");
    // The never-together count moves as draws are added, so compare against what the
    // module computes for this same history rather than against a pinned number.
    const { distribution } = buildCoOccurrenceReport([17, 31, 33], history);
    expect(distribution.neverTogether).toBeGreaterThan(0);
    expect(text()).toContain(distribution.neverTogether.toLocaleString());
  });

  it("can show the draws behind a count", async () => {
    // Derived from the committed history, not pinned: Kono records a draw three times a
    // week, and this pair gained one the moment 28 December was added. The count in the
    // button and the dates behind it both come from the history the panel is reading.
    const pair = [19, 35];
    const { eight } = buildCoOccurrenceReport(pair, history);
    const matching = history.filter((d) => pair.every((n) => [...d.main, ...d.supp].includes(n)));
    expect(matching).toHaveLength(eight.together);
    expect(matching.length).toBeGreaterThan(0);

    await render();
    await choose(pair);
    const reveal = [...container.querySelectorAll("button")]
      .find((b) => b.textContent?.includes(`Show the ${eight.together} draws`));
    expect(reveal).toBeTruthy();
    await act(async () => (reveal as HTMLButtonElement).click());
    for (const drawn of matching) expect(text()).toContain(drawn.date);
  });
});
