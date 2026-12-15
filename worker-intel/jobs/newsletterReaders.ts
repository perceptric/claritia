// Newsletter readers (docs/transactional-newsletter-v4-plan.md K7, supabase/migrations/201): the daily cold check.
// newsletter_cold_due queues one newsletter_cold job a newsletter a day; each marks readers cold who haven't opened
// or clicked in the newsletter's window and unsubscribes the ones a win-back didn't bring back in 21 days.

import { call, JobError, type Handler, type Rpc } from "../../src/lib/jobs.ts";
import { isUuid } from "../../src/lib/uuid.ts";

type ColdResult = { marked: number; unsubscribed: number } | null;

export const newsletterCold =
  (rpc: Rpc): Handler =>
  async (job) => {
    const topic = typeof job.payload.topic === "string" ? job.payload.topic : "";
    if (!isUuid(topic)) throw new JobError("newsletter_cold needs a topic", { retry: false });
    await call<ColdResult>(rpc, "newsletter_cold_mark", { p_topic: topic });
  };

/** Queues the day's cold checks; returns how many it queued. */
export const newsletterColdDue = async (rpc: Rpc) => Number((await call<number | null>(rpc, "newsletter_cold_due", {})) ?? 0);
