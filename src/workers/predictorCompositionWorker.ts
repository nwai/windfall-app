import { previewPredictorComposition, type PredictorCompositionInput } from "../lib/predictorComposition";

self.onmessage = (event: MessageEvent<{ input: PredictorCompositionInput; forced: number[]; excluded: number[] }>) => {
  try { self.postMessage({ plan: previewPredictorComposition(event.data.input, event.data.forced, event.data.excluded) }); }
  catch (error) { self.postMessage({ error: error instanceof Error ? error.message : "Unable to verify composition plan." }); }
};
