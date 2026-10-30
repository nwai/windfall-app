import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import DecadeMonthTotal from "../src/components/DecadeMonthTotal";

describe("Decade Bias monthly readout", () => {
  it("labels a real month, total and role split without introducing generation controls", () => {
    const html = renderToStaticMarkup(React.createElement(DecadeMonthTotal, {
      month: "2026-10", count: { main: 8, supp: 2, total: 10 }, label: "1x decade (10-19)",
    }));
    expect(html).toContain("Current-month appearances for 1x decade");
    expect(html).toContain("2026-10"); expect(html).toContain("10 total");
    expect(html).toContain("Mains 8 / Supps 2");
    expect(html).not.toContain("<input"); expect(html).not.toContain("<select");
  });

  it("sits after the boost/punish helper and before Bias, and takes calendar history rather than WFMQYH", () => {
    const source = readFileSync("src/App.tsx", "utf8");
    const block = source.slice(source.indexOf('aria-labelledby="decade-bias-title"'), source.indexOf('aria-labelledby="shape-bucket-quotas-title"'));
    expect(block.indexOf("{helper}")).toBeLessThan(block.indexOf("<DecadeMonthTotal"));
    expect(block.indexOf("<DecadeMonthTotal")).toBeLessThan(block.indexOf("<span>Bias</span>"));
    expect(block).toContain("count={currentMonthDecadeTotals.totals[bucketKey]}");
    expect(source).toContain("countCurrentMonthDecades(history, planningDrawContext.todayIso)");
    expect(block).toContain("Independent of WFMQYH");
    expect(block).toContain("no earlier month is substituted");
  });
});
