import { analyzeBucketAwareDrought } from "../lib/bucketAwareDrought";
import type { BucketReachInput } from "../lib/monthlyBucketReach";

self.onmessage = (event: MessageEvent<BucketReachInput>) => {
  try {
    self.postMessage({ result: analyzeBucketAwareDrought(event.data) });
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : "The real-history bucket audit failed. No result was substituted." });
  }
};
