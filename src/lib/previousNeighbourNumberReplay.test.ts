import { describe, expect, it } from "vitest";
import type { Draw } from "../types";
import { deriveNextScheduledDrawDateAfterCutoff } from "./nextDrawEvidenceEnsemble";
import { NEIGHBOUR_NUMBER_REPLAY, replayNeighbourNumbers } from "./previousNeighbourNumberReplay";
import { analyzeNeighbourOccurrence } from "./previousNeighbourOccurrenceAudit";

const draw = (date: string, numbers = [1, 2, 3, 4, 5, 6, 7, 8]): Draw => ({
  date, main: numbers.slice(0, 6), supp: numbers.slice(6),
});
const next = deriveNextScheduledDrawDateAfterCutoff;
const nextAfter = (history: Draw[]) => next(history[history.length - 1].date);
const training = () => {
  const history = [draw("2026-01-02")];
  for (let i = 0; i < NEIGHBOUR_NUMBER_REPLAY.warmup; i += 1) history.push(draw(nextAfter(history)));
  return history;
};
const replay = (history: Draw[], cloud: "either" | "pm1" | "pm2" = "either") =>
  replayNeighbourNumbers(analyzeNeighbourOccurrence(history).rows, cloud);

describe("neighbour number ranking replay", () => {
  it("uses a fixed warmup and measures both methods against the same eligible pool", () => {
    const history = training();
    expect(replay(history)).toMatchObject({ trials: [], equalChoiceMean: null });
    history.push(draw(nextAfter(history)));
    const result = replay(history);
    expect(result.trials).toHaveLength(1);
    expect(result.trials[0]).toMatchObject({ cloudSize: 10, actualCloudHits: 8, equalChoiceHits: 6.4, knownDroughts: 8,
      methods: { numberHistory: { hits: 8 }, droughtLength: { hits: 8 } },
    });
    expect(result.summaries[0].comparison.mean).toBeCloseTo(1.6);
    expect(result.summaries[0].comparison.interval95).toBeNull();
    expect(replay(history, "pm1").trials[0].cloudSize).toBe(9);
  });

  it("does not rank using the target outcome or any later result", () => {
    const history = training();
    const target = nextAfter(history);
    const before = replay([...history, draw(target)]).trials[0];
    const after = replay([...history, draw(target, [1, 2, 3, 4, 5, 6, 7, 10]), draw(next(target))]).trials[0];
    const picksOnly = ({ included, tied, tieSlots }: typeof before.methods.numberHistory) => ({ included, tied, tieSlots });
    for (const method of ["numberHistory", "droughtLength"] as const) {
      expect(picksOnly(after.methods[method])).toEqual(picksOnly(before.methods[method]));
      expect(after.methods[method].hits).toBe(7);
    }
    expect(replay([...history, draw(target), draw(next(target))]).trials[0]).toEqual(before);
  });

  it("uses exact fractional credit for tied ranks and resets unknown droughts at gaps", () => {
    const history = training();
    const source = next(nextAfter(history));
    history.push(draw(source, [1, 10, 15, 20, 25, 30, 35, 40]));
    history.push(draw(next(source), [3, 8, 12, 13, 17, 18, 22, 23]));
    const [target] = replay(history, "pm2").trials;
    expect(target).toMatchObject({ cloudSize: 15, actualCloudHits: 8, knownDroughts: 0,
      methods: { droughtLength: { included: [], tieSlots: 8 } },
    });
    expect(target.methods.droughtLength.tied).toHaveLength(15);
    expect(target.methods.droughtLength.hits).toBe(target.equalChoiceHits);
  });
});
