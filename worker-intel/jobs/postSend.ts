// Post sends on claritia-intel (supabase/migrations/207_post_tests_zones.sql, docs/v4-kc.md):
//   send_slot: one UTC offset's readers of a post sent in each reader's time zone go now (post_slot_go). A slot that
//              already went does nothing, so a retry never sends twice.
//   post_resend: the resend to people who didn't open, counted at send time (post_resend_go). Runs once.

import { call, JobError, type Handler, type Rpc } from "../../src/lib/jobs.ts";
import { isUuid } from "../../src/lib/uuid.ts";

const MAX_OFFSET = 840;
const MIN_OFFSET = -720;

export const sendSlot = (rpc: Rpc): Handler => async (job) => {
  const email = typeof job.payload.email === "string" && isUuid(job.payload.email) ? job.payload.email : null;
  const offset = typeof job.payload.offset === "number" && Number.isInteger(job.payload.offset) ? job.payload.offset : null;
  if (!email || offset === null || offset < MIN_OFFSET || offset > MAX_OFFSET) throw new JobError("send_slot needs an email and an offset", { retry: false });
  await call(rpc, "post_slot_go", { p_email: email, p_offset: offset });
};

export const postResend = (rpc: Rpc): Handler => async (job) => {
  const email = typeof job.payload.email === "string" && isUuid(job.payload.email) ? job.payload.email : null;
  if (!email) throw new JobError("post_resend needs an email", { retry: false });
  await call(rpc, "post_resend_go", { p_resend: email });
};
