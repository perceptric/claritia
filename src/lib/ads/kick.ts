// The first ads sync, right after an ad account connects (or signs in again), so the Ads page fills in minutes.
// The hourly ads_due (198_ads.sql) queues the daily ones.

import { enqueueJob, type Rpc } from "../jobs.ts";
import { isAdPlatform } from "./types.ts";

export const ADS_SYNC_ATTEMPTS = 5;

export async function queueAdsSync(rpc: Rpc, ws: string, kind: string, sourceId: string): Promise<void> {
  if (!isAdPlatform(kind)) return;
  await enqueueJob(rpc, { workspaceId: ws, kind: "ads_sync", key: sourceId, payload: { source_id: sourceId }, maxAttempts: ADS_SYNC_ATTEMPTS });
}
