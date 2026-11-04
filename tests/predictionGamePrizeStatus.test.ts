import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { PredictionGamePrizeStatus } from "../src/components/PredictionGamePrizeStatus";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("Per-game prize status controls", () => {
  it("checks calculated qualification without inventing a user report, then prefills a report only after the user opts in", async () => {
    const onReportChange = vi.fn();
    const container = document.createElement("div"); const root = createRoot(container);
    try {
      await act(async () => root.render(React.createElement(PredictionGamePrizeStatus, { index: 0, targetDate: "2026-06-26", onReportChange,
        score: { gameId: "one", numbers: [1,7,8,20,21,22], quantity: 1, mainHits: 1, suppHits: 2, division: "Div6" } })));
      const automatic = container.querySelector<HTMLInputElement>("input[aria-label='Game 1 automatic prize qualification']")!;
      expect(automatic.checked).toBe(true); expect(automatic.disabled).toBe(true);
      expect(onReportChange).not.toHaveBeenCalled();
      await act(async () => (container.querySelector("input[aria-label='Prize reported for game 1']") as HTMLInputElement).click());
      expect(onReportChange).toHaveBeenCalledExactlyOnceWith(true, "Div6");
    } finally { await act(async () => root.unmount()); }
  });
  it("leaves a report's division unknown when no target has arrived", async () => {
    const onReportChange = vi.fn();
    const container = document.createElement("div"); const root = createRoot(container);
    try {
      await act(async () => root.render(React.createElement(PredictionGamePrizeStatus, { index: 0, onReportChange })));
      expect(container.textContent).toContain("pending valid target history");
      await act(async () => (container.querySelector("input[aria-label='Prize reported for game 1']") as HTMLInputElement).click());
      expect(onReportChange).toHaveBeenCalledExactlyOnceWith(true, null);
    } finally { await act(async () => root.unmount()); }
  });
});
