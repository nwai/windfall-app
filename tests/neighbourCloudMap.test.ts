import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import NeighbourCloudMap from "../src/components/NeighbourCloudMap";
import type { Draw } from "../src/types";

let container: HTMLDivElement, root: Root | undefined;
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(async () => { await act(async () => root?.unmount()); root = undefined; container?.remove(); });

// Latest draw: mains 10,20,30,40,1,2 and supps 3,4.
//   ±1 cloud = 1,2,3,4,5,9,11,19,21,29,31,39,41
//   ±2 cloud = 1,2,3,4,5,6,8,12,18,22,28,32,38,42
//   union    = 13 + 14 - 5 = 22 numbers; both = 1,2,3,4,5
const latest: Draw = { date: "11/27/26", main: [10, 20, 30, 40, 1, 2], supp: [3, 4] };

const markup = (props: Partial<React.ComponentProps<typeof NeighbourCloudMap>> = {}) =>
  renderToStaticMarkup(React.createElement(NeighbourCloudMap, { latestDraw: latest, ...props }));

const kindOf = (html: string, value: number): string | null => {
  // Each swatch holds the number then its kind label.
  const re = new RegExp(`data-kind="([a-zA-Z0-9]+)"[^>]*>(?:(?!</(?:button|span)>).)*?__value">${value}<`, "s");
  const m = html.match(re);
  return m ? m[1] : null;
};

async function mount(props: Partial<React.ComponentProps<typeof NeighbourCloudMap>> = {}) {
  container = document.createElement("div"); document.body.append(container); root = createRoot(container);
  await act(async () => root!.render(React.createElement(NeighbourCloudMap, { latestDraw: latest, ...props })));
}

describe("NeighbourCloudMap", () => {
  it("marks the drawn numbers as the anchors, mains apart from supplementaries", async () => {
    const html = markup();
    for (const main of [10, 20, 30, 40]) expect(kindOf(html, main)).toBe("drawnMain");
    expect(kindOf(html, 3)).toBe("drawnSupp");
    expect(kindOf(html, 4)).toBe("drawnSupp");
  });

  it("marks every other number by the distance it actually sits at", async () => {
    const html = markup();
    expect(kindOf(html, 9)).toBe("pm1");    // one below 10
    expect(kindOf(html, 11)).toBe("pm1");   // one above 10
    expect(kindOf(html, 8)).toBe("pm2");    // two below 10
    expect(kindOf(html, 12)).toBe("pm2");   // two above 10
    expect(kindOf(html, 5)).toBe("both");   // +1 of 4 and +2 of 3
    expect(kindOf(html, 7)).toBe("none");   // three from 10, five from 2
    expect(kindOf(html, 45)).toBe("none");
  });

  it("covers the whole field exactly once, 1 to 45", async () => {
    const html = markup();
    for (let value = 1; value <= 45; value += 1) {
      expect(kindOf(html, value), `number ${value}`).not.toBeNull();
    }
    const occurrences = (html.match(/neighbour-cloud-map__value/g) ?? []).length;
    expect(occurrences).toBe(45);
  });

  it("reports the cloud size and the user's holding against it", async () => {
    const html = markup({ selectedNumbers: [9, 11, 8, 7, 45, 5] });
    expect(html).toContain("Cloud 22 of 45");
    // 9 and 11 are ±1, 8 is ±2, 5 is both, 7 and 45 are outside.
    expect(html).toContain("your 6: 4 in cloud");
    expect(html).toContain("±1 2, ±2 1, both 1");
    expect(html).toContain("2 outside");
    // The drawn numbers and the supplementaries are the coloured pair; the cloud counts are not.
    expect(html).toContain('class="neighbour-cloud-map__mains">1, 2, 10, 20, 30, 40<');
    expect(html).toContain('class="neighbour-cloud-map__supps">3, 4<');
  });

  it("gives every cell a reason in its own words for hover and screen readers", async () => {
    const html = markup();
    expect(html).toContain("9 is −1 from 10 in the latest draw");
    expect(html).toContain("three or more away from every number in the latest draw");
    expect(html).toContain("a supplementary in the latest draw");
  });

  it("says a marker is not a reason to prefer or avoid a number", async () => {
    const html = markup();
    expect(html).toContain("Orientation only");
    expect(html).toContain("at about the rate chance alone predicts");
    expect(html).toContain("not evidence that a number is more likely or less likely");
  });

  it("lets a number be toggled, and leaves an excluded number untoggleable", async () => {
    const onToggleNumber = vi.fn();
    await mount({ onToggleNumber, selectedNumbers: [9], excludedNumbers: [11] });
    const buttons = [...container.querySelectorAll("button.neighbour-cloud-map__swatch")];
    const nine = buttons.find(b => b.textContent?.startsWith("9"))!;
    await act(async () => (nine as HTMLButtonElement).click());
    expect(onToggleNumber).toHaveBeenCalledWith(9);
    expect(nine.getAttribute("aria-pressed")).toBe("true");
    // 11 is excluded, so it renders as plain text with no button to press.
    expect(buttons.some(b => b.textContent?.startsWith("11"))).toBe(false);
    const eleven = [...container.querySelectorAll("span.neighbour-cloud-map__swatch")]
      .find(s => s.textContent?.startsWith("11"))!;
    expect(eleven.getAttribute("data-excluded")).toBe("true");
  });

  it("renders read-only with no toggle handler, and says so when there is no draw", async () => {
    await mount({});
    expect(container.querySelectorAll("button.neighbour-cloud-map__swatch")).toHaveLength(0);
    const empty = renderToStaticMarkup(React.createElement(NeighbourCloudMap, { latestDraw: null }));
    expect(empty).toContain("no neighbour map to show");
    expect(empty).not.toContain("neighbour-cloud-map__grid");
  });

  it("lays the field out with terminal digits as columns", async () => {
    await mount({});
    const headers = [...container.querySelectorAll("thead th")].map(th => th.textContent);
    expect(headers).toEqual(["Tens", "1", "2", "3", "4", "5", "6", "7", "8", "9", "0"]);
    const firstRow = container.querySelectorAll("tbody tr")[0];
    expect(firstRow.querySelector("th")?.textContent).toBe("1–10");
    const lastRow = container.querySelectorAll("tbody tr")[4];
    expect(lastRow.querySelector("th")?.textContent).toBe("41–45");
    // The short final row leaves the five unused cells genuinely empty.
    expect(lastRow.querySelectorAll(".neighbour-cloud-map__cell--empty")).toHaveLength(5);
  });
});

describe("NeighbourCloudMap monthly terminal record", () => {
  // Two November draws so the table is hand-countable:
  //   11/02: 1,11,2,3,4,5 + 6,7      -> terminal 1 twice
  //   11/04: 21,31,41,12,13,14 + 15,16 -> terminal 1 three times
  const history: Draw[] = [
    { date: "11/02/26", main: [1, 11, 2, 3, 4, 5], supp: [6, 7] },
    { date: "11/04/26", main: [21, 31, 41, 12, 13, 14], supp: [15, 16] },
  ];

  const mountMonth = async () => {
    container = document.createElement("div"); document.body.append(container); root = createRoot(container);
    await act(async () => root!.render(React.createElement(NeighbourCloudMap, { latestDraw: latest, history })));
    return container.querySelector(".neighbour-cloud-map__month")!;
  };

  it("sits beside the field map rather than under it, sharing one layout row", async () => {
    const month = await mountMonth();
    expect(month).not.toBeNull();
    const layout = container.querySelector(".neighbour-cloud-map__layout")!;
    const children = [...layout.children];
    expect(children.filter(node => node.tagName === "TABLE")).toHaveLength(1);
    expect(layout.contains(month)).toBe(true);

    // Side by side is a layout promise, so it is asserted rather than left to a screenshot.
    // Wrapping is what previously relocated the table below the map once it grew too wide.
    const css = readFileSync(resolve(process.cwd(), "src/components/NeighbourCloudMap.css"), "utf8");
    const layoutBlock = css.slice(css.indexOf(".neighbour-cloud-map__layout {"));
    const layoutRule = layoutBlock.slice(0, layoutBlock.indexOf("}"));
    // A grid, so the two tables share a row and align however long each heading runs. Flex only
    // aligned their tops while the headings happened to be the same height.
    expect(layoutRule).toContain("display: grid;");
    expect(layoutRule).toContain("grid-template-columns: max-content minmax(0, 1fr);");
    expect(layoutRule).toContain("grid-template-rows: auto auto;");
    expect(layoutRule).not.toContain("flex-wrap: wrap;");
    // Nothing may put the tables on separate rows or let a column collapse.
    expect(css).not.toMatch(/@media[^{]*\{[^}]*\.neighbour-cloud-map__layout[^}]*grid-template-columns:\s*(?:1fr|minmax\(0, 1fr\));?\s*\n/);
    expect(css).toMatch(/\.neighbour-cloud-map__grid \{[^}]*grid-column: 1/);
    const monthRule = css.slice(css.indexOf(".neighbour-cloud-map__month {"));
    const monthDecls = monthRule.slice(0, monthRule.indexOf("}"));
    expect(monthDecls).toContain("grid-column: 2;");
    expect(monthDecls).toContain("overflow-x: auto;");
    // Each table gets exactly one heading above it, in the grid's first row.
    expect(css).toMatch(/\.neighbour-cloud-map__summary \{[^}]*grid-column: 1/);
    expect(css).toMatch(/\.neighbour-cloud-map__month-title \{[^}]*grid-column: 2/);
    // The terminal column stays put while the rest scrolls, so a row keeps its family.
    expect(css).toMatch(/__month-digit,\s*\n\.neighbour-cloud-map__month-corner \{[^}]*position: sticky/);
    // The field map keeps its own shape: the monthly record no longer rides in its table.
    expect(container.querySelector(".neighbour-cloud-map__grid tfoot")).toBeNull();
    // The heading now sits in the layout's own heading row, beside the map's summary, so that the
    // one long summary line no longer leaves the two tables starting at different heights.
    const layoutChildren = [...container.querySelector(".neighbour-cloud-map__layout")!.children];
    expect(layoutChildren).toHaveLength(4);
    expect(layoutChildren[0].classList.contains("neighbour-cloud-map__summary")).toBe(true);
    expect(layoutChildren[1].classList.contains("neighbour-cloud-map__month-title")).toBe(true);
    expect(layoutChildren[2].classList.contains("neighbour-cloud-map__grid")).toBe(true);
    expect(layoutChildren[3]).toBe(month);
    expect(layoutChildren[1].textContent).toContain("Terminal families in 2026-11");
    expect(layoutChildren[1].textContent).toContain("2 draws so far");
    // Split into two short lines: one long line set this column's width and squeezed the table.
    const lines = [...layoutChildren[0].querySelectorAll(".neighbour-cloud-map__summary-line")];
    expect(lines).toHaveLength(2);
    expect(lines[0].textContent).toContain("Drawn");
    expect(lines[0].textContent).toContain("supps");
    expect(lines[1].textContent).toContain("Cloud 22 of 45");
    expect(lines[0].querySelector(".neighbour-cloud-map__mains")!.textContent).toBe("1, 2, 10, 20, 30, 40");
    expect(lines[0].querySelector(".neighbour-cloud-map__supps")!.textContent).toBe("3, 4");
  });

  it("gives each terminal family a row, in the map's column order, and each draw a column", async () => {
    const month = await mountMonth();
    const rows = [...month.querySelectorAll("tbody tr")];
    expect(rows).toHaveLength(10);
    expect(rows.map(r => r.querySelector("th")!.textContent)).toEqual(
      ["1/5", "2/5", "3/5", "4/5", "5/5", "6/4", "7/4", "8/4", "9/4", "0/4"],
    );
    // Columns are the month's draws, labelled by day, oldest first.
    const days = [...month.querySelectorAll("thead .neighbour-cloud-map__month-day")].map(n => n.textContent);
    expect(days).toEqual(["2", "4"]);
    expect(rows[0].querySelectorAll(".neighbour-cloud-map__month-slot")).toHaveLength(2);
  });

  it("holds the appearance count per draw, and stays blank where a family did not appear", async () => {
    const month = await mountMonth();
    const rows = [...month.querySelectorAll("tbody tr")];
    const slots = (index: number) => [...rows[index].querySelectorAll(".neighbour-cloud-map__month-slot")]
      .map(n => [n.textContent, n.getAttribute("data-appearances")]);
    expect(slots(0)).toEqual([["2", "2"], ["3", "2"]]);   // terminal 1: 1,11 then 21,31,41
    expect(slots(5)).toEqual([["1", "1"], ["1", "1"]]);   // terminal 6: 6 then 16
    expect(slots(7)).toEqual([["", "0"], ["", "0"]]);     // terminal 8 absent from both
  });

  it("shows the month total beside that family's own fair share", async () => {
    const month = await mountMonth();
    const rows = [...month.querySelectorAll("tbody tr")];
    const seen = rows.map(r => r.querySelector(".neighbour-cloud-map__month-seen")!.textContent);
    const fair = rows.map(r => r.querySelector(".neighbour-cloud-map__month-fair")!.textContent);
    expect(seen[0]).toBe("5");      // terminal 1 over the two draws
    expect(fair[0]).toBe("1.8");    // a family of five: 2 x 8 x 5 / 45
    expect(fair[5]).toBe("1.4");    // a family of four: 2 x 8 x 4 / 45
    expect(seen[7]).toBe("0");
    // Only two family sizes exist on the field, so only two fair shares should appear.
    expect(new Set(fair).size).toBe(2);
    // Every slot dealt this month is accounted for exactly once.
    expect(seen.reduce((sum, value) => sum + Number(value), 0)).toBe(2 * 8);
    expect(["Seen", "Fair"].every(h => month.textContent!.includes(h))).toBe(true);
  });

  it("carries the record and its refusal to forecast on each family's row", async () => {
    const month = await mountMonth();
    const head = month.querySelector("tbody .neighbour-cloud-map__month-digit")!;
    const label = head.getAttribute("aria-label") ?? "";
    expect(label).toContain("Terminal 1 (1, 11, 21, 31, 41)");
    expect(label).toContain("5 appearances in 2 draws this month");
    expect(label).toContain("against 1.8 expected for a family of 5");
    expect(label).toContain("appeared 2026-11-02 x2, 2026-11-04 x3");
    expect(label).toContain("not a forecast");
    expect(head.getAttribute("title")).toBe(label);
    // A single cell says which family, which draw and how many, for a screen reader.
    const slot = month.querySelector(".neighbour-cloud-map__month-slot")!;
    expect(slot.getAttribute("aria-label")).toBe("Terminal 1 on 2026-11-02: 2 appearances");
  });

  it("draws the drift path over the range fair draws wander across", async () => {
    const month = await mountMonth();
    const sparks = [...month.querySelectorAll("svg.neighbour-cloud-map__drift")];
    expect(sparks).toHaveLength(10);
    const first = sparks[0];
    // The funnel, the zero line, the path and the closing marker must all be present: a bare
    // line with no band would read as a trend rather than as wandering.
    expect(first.querySelector("polygon.neighbour-cloud-map__drift-band")).not.toBeNull();
    expect(first.querySelector("line.neighbour-cloud-map__drift-zero")).not.toBeNull();
    const path = first.querySelector("polyline.neighbour-cloud-map__drift-path")!;
    expect((path.getAttribute("points") ?? "").trim().split(/\s+/)).toHaveLength(2);
    // Every draw gets its own tick and dot, because a month is separate draws not a curve.
    expect(first.querySelectorAll("line.neighbour-cloud-map__drift-tick")).toHaveLength(2);
    expect(first.querySelectorAll("circle")).toHaveLength(2);
    expect(first.querySelectorAll("circle.neighbour-cloud-map__drift-dot")).toHaveLength(1);
    expect(first.querySelectorAll("circle.neighbour-cloud-map__drift-end")).toHaveLength(1);
    // Each dot names its own draw, the gap at that point, and what the family did in it.
    const titles = [...first.querySelectorAll("circle title")].map(n => n.textContent);
    expect(titles[0]).toBe("2026-11-02: +1.1 against fair (2 this draw)");
    // The closing dot also names the direction, so the line's colour is never the only way to
    // read whether the family is strengthening or weakening.
    expect(titles[1]).toBe("2026-11-04: +3.2 against fair (3 this draw); rising across the month so far");
    const absent = [...sparks[7].querySelectorAll("circle title")].map(n => n.textContent);
    expect(absent[0]).toBe("2026-11-02: \u22120.7 against fair (absent)");
    // The band widens left to right, because a fair process wanders further as draws accumulate.
    const band = (first.querySelector("polygon")!.getAttribute("points") ?? "").trim().split(/\s+/);
    const yOf = (point: string) => Number(point.split(",")[1]);
    expect(yOf(band[1])).toBeLessThan(yOf(band[0]));
    // The decoration is hidden from screen readers; the row header carries the words instead.
    expect(first.getAttribute("aria-hidden")).toBe("true");
  });

  it("colours the line by direction of travel, and by how far it moved against fair wander", async () => {
    const month = await mountMonth();
    const sparks = [...month.querySelectorAll("svg.neighbour-cloud-map__drift")];
    const slopeOf = (index: number) =>
      sparks[index].querySelector("polyline.neighbour-cloud-map__drift-path")!.getAttribute("data-slope");

    const slopes = sparks.map((_, index) => slopeOf(index)).filter(Boolean) as string[];
    expect(slopes.length).toBeGreaterThan(0);
    // Every line declares one of the three directions, never nothing.
    expect(slopes.every(value => /^(up|down)-(soft|mid|strong)$|^level$/.test(value))).toBe(true);
    // A family that gained ground reads up, one that lost ground reads down.
    expect(slopeOf(0)).toMatch(/^up-/);
    expect(slopes.some(value => value.startsWith("down-"))).toBe(true);
    // Depth of shade is the move against the funnel, so the strong tone is not handed out for
    // a line that only wandered as much as chance does.
    expect(slopes.some(value => value.endsWith("-soft") || value.endsWith("-mid"))).toBe(true);
  });

  it("draws a part-run month across its real width instead of stretching it", async () => {
    const month = await mountMonth();
    const sparks = [...month.querySelectorAll("svg.neighbour-cloud-map__drift")];
    const first = sparks[0];
    const points = (first.querySelector("polyline.neighbour-cloud-map__drift-path")!.getAttribute("points") ?? "")
      .trim().split(/\s+/).map(point => Number(point.split(",")[0]));

    // Two draws of a thirteen-draw month occupy the left edge. Stretching them over the full
    // width made a single segment look like a month's worth of movement.
    expect(points).toHaveLength(2);
    expect(points[0]).toBeCloseTo(1, 1);
    expect(points[1]).toBeLessThan(40);
    // And nothing is drawn past the last real draw: the space to its right is the month still
    // to run, not a projection of it.
    const band = (first.querySelector("polygon")!.getAttribute("points") ?? "")
      .trim().split(/\s+/).map(point => Number(point.split(",")[0]));
    expect(Math.max(...band)).toBeCloseTo(Math.max(...points), 1);
  });

  it("states the closing gap in standard deviations and flags one that is genuinely extreme", async () => {
    const month = await mountMonth();
    const sds = [...month.querySelectorAll(".neighbour-cloud-map__month-sd")];
    expect(sds).toHaveLength(10);
    // Terminal 1 ran 5 appearances in 2 draws, which is outside the fair-wander range.
    expect(sds[0].textContent).toBe("+2.80");
    expect(sds[0].getAttribute("data-outside")).toBe("true");
    // Terminal 6 appeared once in each draw, which is ordinary and carries no flag.
    expect(sds[5].getAttribute("data-outside")).toBeNull();
    // A family that never appeared sits below fair, so its figure is negative.
    expect(sds[7].textContent?.startsWith("\u2212")).toBe(true);
    expect(month.textContent).toContain("Against fair");
  });

  it("keeps the summary out of the column's width, so the monthly table gets the room", async () => {
    const css = readFileSync(resolve(process.cwd(), "src/components/NeighbourCloudMap.css"), "utf8");
    const start = css.indexOf(".neighbour-cloud-map__summary {");
    const rule = css.slice(start, css.indexOf("}", start));
    // The field map alone must decide column one's width. A summary that contributes its own
    // max-content width squeezes the table beside it, which is what it did.
    expect(rule).toContain("width: 0;");
    expect(rule).toContain("min-width: 100%;");
    expect(rule).toContain("grid-column: 1;");
  });

  it("colours drawn numbers red and supplementaries green, from the app-wide tokens", async () => {
    const css = readFileSync(resolve(process.cwd(), "src/components/NeighbourCloudMap.css"), "utf8");
    const root = readFileSync(resolve(process.cwd(), "src/index.css"), "utf8");
    // Defined once, app-wide, so the rest of Windfall can converge on the same pair.
    expect(root).toMatch(/--wf-main-number:\s*#c62828/);
    expect(root).toMatch(/--wf-supp-number:\s*#2e7d32/);
    expect(root).toMatch(/--wf-main-number-soft:\s*#fae7e6/);
    expect(root).toMatch(/--wf-supp-number-soft:\s*#e3f0e6/);
    expect(css).toMatch(/__mains \{[^}]*var\(--wf-main-number/);
    expect(css).toMatch(/__supps \{[^}]*var\(--wf-supp-number/);
    // The map's drawn cells use the same pair, and no drawn-cell rule is left on the old blue.
    // Blue elsewhere is fine: it marks a 2+ appearance slot and the ahead end of a drift path,
    // neither of which says anything about mains or supplementaries.
    const drawnRules = css.split("}").filter(rule => /data-kind="drawn(Main|Supp)"/.test(rule));
    expect(drawnRules).toHaveLength(4);
    for (const rule of drawnRules) {
      expect(rule).toMatch(/var\(--wf-(main|supp)-number/);
      expect(rule).not.toContain("#1d4ed8");
      // A drawn cell is tinted, never flooded: a solid fill forces pale text and the number
      // stops reading like the rest of the table.
      expect(rule).toMatch(/background: var\(--wf-(main|supp)-number-soft/);
      expect(rule).not.toMatch(/background: var\(--wf-(main|supp)-number,/);
      expect(rule).not.toContain("color: #ffffff");
    }

    // Red and green is the common colour-blind pair, so the words must carry the meaning too.
    const html = markup();
    expect(html).toContain("Drawn");
    expect(html).toContain("supps");
    expect(html).toContain(">drawn<");
    expect(html).toContain(">supp<");
  });

  it("keeps the month slots square against the row height the drift chart sets", async () => {
    const css = readFileSync(resolve(process.cwd(), "src/components/NeighbourCloudMap.css"), "utf8");
    const tsx = readFileSync(resolve(process.cwd(), "src/components/NeighbourCloudMap.tsx"), "utf8");
    const cell = css.match(/--neighbour-month-cell:\s*(\d+)px/);
    const drift = tsx.match(/const DRIFT_HEIGHT = (\d+);/);
    expect(cell).not.toBeNull();
    expect(drift).not.toBeNull();
    // The drift sparkline is the tallest cell in its row, so every other cell stretches to it.
    // If these two part company the slots render as tall rectangles instead of squares.
    expect(Number(cell![1])).toBe(Number(drift![1]));
    // Width, min-width and height all come from the one value, so none can be squeezed alone.
    const start = css.indexOf(".neighbour-cloud-map__month-slot {");
    const slot = css.slice(start, css.indexOf("}", start));
    for (const property of ["width", "min-width", "height"]) {
      expect(slot).toContain(`${property}: var(--neighbour-month-cell);`);
    }
    // A squeezed table is what produced the rectangles, so the block scrolls instead.
    expect(css).toMatch(/\.neighbour-cloud-map__month \{[^}]*overflow-x: auto/);
    // No rule anywhere may give a month slot a fixed pixel size that ignores the shared value.
    const slotRules = css.split("}").filter(rule => rule.includes("__month-slot"));
    expect(slotRules.length).toBeGreaterThan(0);
    for (const rule of slotRules) {
      expect(rule).not.toMatch(/(?:^|[\s;])(?:min-)?(?:width|height):\s*[\d.]+px/);
    }
  });

  it("explains the unequal families and the regression effect beneath the map", async () => {
    await mountMonth();
    const text = container.textContent ?? "";
    expect(text).toContain("one row per terminal family, one");
    expect(text).toContain("terminals 1 to 5 hold five numbers each");
    expect(text).toContain("not comparable between rows without Fair beside it");
    expect(text).toContain("cool off by the same amount in shuffled draw order");
    expect(text).toContain("regression to the mean rather than a trend");
    expect(text).toContain("over the\n        shaded range that fair draws themselves wander across".replace(/\s+/g, " "));
    expect(text).toContain("two standard deviations, widening");
    expect(text).toContain("Each draw has its own tick and dot, oldest on the left");
    expect(text).toContain("a rising line on its own would look like strength it does not have");
  });

  it("leaves the monthly record out entirely when no history is supplied", async () => {
    container = document.createElement("div"); document.body.append(container); root = createRoot(container);
    await act(async () => root!.render(React.createElement(NeighbourCloudMap, { latestDraw: latest })));
    expect(container.querySelector(".neighbour-cloud-map__month")).toBeNull();
    expect(container.querySelector(".neighbour-cloud-map__grid")).not.toBeNull();
    expect(container.textContent).not.toContain("Terminal families in");
  });
});
