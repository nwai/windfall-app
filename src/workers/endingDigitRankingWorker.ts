import { predictNextEndingDigitSequence, type EndingDigitSequencePrediction, type PredictNextEndingDigitSequenceOptions } from "../lib/endingDigitSequences";
import type { Draw } from "../types";

export interface EndingDigitRankingRequest {
  draws: Draw[];
  options: PredictNextEndingDigitSequenceOptions;
}

export type EndingDigitRankingResponse = { result: EndingDigitSequencePrediction } | { failed: true };

self.onmessage = ({ data }: MessageEvent<EndingDigitRankingRequest>) => {
  const { draws, options } = data;
  let response: EndingDigitRankingResponse;
  try {
    response = { result: predictNextEndingDigitSequence(draws, options) };
  } catch {
    response = { failed: true };
  }
  self.postMessage(response);
};
