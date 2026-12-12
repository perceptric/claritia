// A/B tests (docs/optimize-plan.md O3, supabase/migrations/176_ab_tests.sql): at the end of the wait, pick the winning
// version and send it to the rest. email_ab_pick does it all in one locked step and queues itself again while it waits
// (paused, or warm-up held the test), so this handler only calls it.

import { call, JobError, type Handler, type Rpc } from "../../src/lib/jobs.ts";

export const abPick =
  (rpc: Rpc): Handler =>
  async (job) => {
    const email =
      typeof job.payload.email === "string" ? job.payload.email : null;
    if (!email) throw new JobError("ab_pick needs an email", { retry: false });
    await call(rpc, "email_ab_pick", { p_email: email });
  };
