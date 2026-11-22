import { analyzeDgaBlankSpace, type BlankSpaceDepth } from "../lib/dgaBlankSpace";
import type { Draw } from "../types";

export interface BlankSpaceWorkerRequest { history: Draw[]; depth: BlankSpaceDepth; asOfDate: string }
export type BlankSpaceWorkerResponse = { result: ReturnType<typeof analyzeDgaBlankSpace> } | { error: string };

self.onmessage = ({ data }: MessageEvent<BlankSpaceWorkerRequest>) => {
  try { self.postMessage({ result: analyzeDgaBlankSpace(data.history, data) }); }
  catch { self.postMessage({ error: "The blank-space audit could not complete. No result was substituted." }); }
};
