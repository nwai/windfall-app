import { describe, expect, it } from "vitest";

import type { Draw } from "../types";
import { analyzeDgaAutoSuppJournal } from "./dgaAutoSuppJournalAudit";
import { buildPredictionJournalEntry } from "./predictionJournal";

const draw = (date: string, main: number[], supp: number[]): Draw => ({ date, main, supp });

describe("analyzeDgaAutoSuppJournal", () => {
  it("keeps the user-selected journal sample separate and scores available real targets", () => {
    const history = [
      draw("6/24/26", [10, 11, 12, 13, 14, 15], [16, 17]),
      draw("6/26/26", [1, 7, 12, 14, 22, 34], [3, 45]),
    ];
    const setupSnapshot = {
      windowEnabled: true,
      windowMode: "H",
      customDrawCount: 13,
      selectedRatios: [],
      knobs: {},
      userSelectedNumbers: [1, 2, 3, 4, 5, 6, 7, 8],
      dgaSuggestedMainNumbers: [1, 2, 4, 6, 7, 8],
      dgaSuggestedSuppNumbers: [3, 5],
      dgaSuggestedSuppPair: [3, 5],
    } as any;
    const entry = buildPredictionJournalEntry({
      id: "auto-supp-journal-audit",
      now: "2026-06-24T10:30:00.000Z",
      latestDraw: history[0],
      targetKind: "nextDraw",
      inputs: { numbers: [1, 2, 4, 6, 7, 8, 3, 5] },
      setupSnapshot,
      reviewStatus: "reviewedByUser",
    });

    const result = analyzeDgaAutoSuppJournal([entry], history);

    expect(result).toMatchObject({
      capturedEntries: 1,
      scoredEntries: 1,
      pendingEntries: 0,
      zeroHits: 0,
      oneHit: 1,
      twoHits: 0,
      meanHits: 1,
    });
    expect(result.rows[0]).toMatchObject({
      predictedSupp: [3, 5],
      actualSupp: [3, 45],
      hits: 1,
      availableSupps: 1,
      expectedRandomHits: 0.25,
    });
    for (const inputMode of ["shortlist", "playedGames"] as const) {
      const modeAudit = analyzeDgaAutoSuppJournal([{ ...entry, inputMode }], history);
      expect(modeAudit.scoredEntries).toBe(1);
      expect(modeAudit.invalidEntries).toBe(0);
      expect(modeAudit.rows[0].hits).toBe(1);
    }
    const malformed = {
      ...entry,
      provenance: {
        ...entry.provenance!,
        dgaAutoSupps: { ...entry.provenance!.dgaAutoSupps!, mainNumbers: [1, 2, 4, 6, 7, 8, 8] },
      },
    };
    expect(analyzeDgaAutoSuppJournal([malformed], history).invalidEntries).toBe(1);
    expect(analyzeDgaAutoSuppJournal([entry], history.slice(1))).toMatchObject({ invalidEntries: 1, pendingEntries: 0 });
  });
  it("separates no-role-opportunity outcomes and sorts actual dates across month boundaries", () => {
    const history=[draw("9/28/26",[10,11,12,13,14,15],[16,17]),draw("9/30/26",[10,11,12,13,14,15],[30,45]),draw("10/2/26",[10,11,12,13,14,15],[3,5])];
    const setup={dgaSuggestedMainNumbers:[1,2,4,6,7,8],dgaSuggestedSuppNumbers:[3,5],dgaSuggestedSuppPair:[3,5]} as any;
    const first=buildPredictionJournalEntry({id:"sept",now:"2026-09-29T01:00:00Z",latestDraw:history[0],targetKind:"nextDraw",inputs:{numbers:[1,2,4,6,7,8,3,5]},setupSnapshot:setup,reviewStatus:"reviewedByUser"});
    const second=buildPredictionJournalEntry({id:"oct",now:"2026-10-01T01:00:00Z",latestDraw:history[1],targetKind:"nextDraw",inputs:{numbers:[1,2,4,6,7,8,3,5]},setupSnapshot:setup,reviewStatus:"reviewedByUser"});
    const audit=analyzeDgaAutoSuppJournal([first,second],history);
    expect(audit.rows.map(row=>row.entryId)).toEqual(["oct","sept"]);
    expect(audit.noOpportunityEntries).toBe(1); expect(audit.bothAvailableEntries).toBe(1);
    expect(audit.rows[1]).toMatchObject({hits:0,availableSupps:0,expectedRandomHits:0});
    expect(audit.reviewedPreCloseEntries).toBe(2);
    expect(analyzeDgaAutoSuppJournal([{...second,reviewedAt:"2026-10-02T09:30:00Z"}],history).reviewedPreCloseEntries).toBe(0);
    expect(analyzeDgaAutoSuppJournal([{...second,reviewStatus:"notReviewed"}],history).reviewedPreCloseEntries).toBe(0);
    expect(analyzeDgaAutoSuppJournal([{...second,archivedAt:"2026-10-03T00:00:00Z"}],history).reviewedPreCloseEntries).toBe(0);
    expect(analyzeDgaAutoSuppJournal([],history).meanHits).toBeNull();
  });
});
