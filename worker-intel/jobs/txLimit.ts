// tx_limit_note on claritia-intel (199_transactional_v2.sql, docs/transactional-newsletter-v4-plan.md T9): one email
// to a paid workspace's owners when its transactional sends reach 80% or 100% of the month's limit. The job's key
// (month and share) makes it once a month for each share. A "not now" from the provider goes back to the queue; a
// send with no clear answer is never tried again, so nobody gets it twice.

import { outcomeOf } from "../../src/lib/email/provider.ts";
import { call, JobError, type Handler, type Rpc } from "../../src/lib/jobs.ts";
import { mime, validAddress } from "../../src/lib/meetings/emails.ts";
import { txLimitEmail } from "../../src/lib/emails/txLimitEmail.ts";
import { isUuid } from "../../src/lib/uuid.ts";
import type { InviteOpts } from "./team.ts";

type Info = { workspace: string; plan: string; sends: number; cap: number; owners: string[] };
const RETRY_S = 120;
const FULL = 100;
const NEAR = 80;

export const txLimitNote =
  (rpc: Rpc, o: InviteOpts): Handler =>
  async (job) => {
    const ws = job.workspace_id ?? "";
    if (!isUuid(ws)) throw new JobError("tx_limit_note needs a workspace", { retry: false });
    const share = Number(job.payload.share) >= FULL ? FULL : NEAR;
    const info = await call<Info | null>(rpc, "tx_limit_note_info", { p_ws: ws });
    const owners = (info?.owners ?? []).filter(validAddress);
    if (!info || !owners.length || info.plan === "free") return;
    if (!o.mailer) throw new JobError("Resend isn't set up on the worker (RESEND_API_KEY).", { retry: false });
    const parts = txLimitEmail({ workspace: info.workspace, sends: info.sends, cap: info.cap, share, link: `${o.base.replace(/\/$/, "")}/settings/billing` });
    for (const to of owners) {
      try {
        const raw = mime({ from: { name: "Claritia", email: o.from }, to, replyTo: null, subject: parts.subject, html: parts.html, text: parts.text });
        await o.mailer.send({ from: o.from, to, raw, tags: { tx_limit: `${share}` } });
      } catch (e) {
        const out = outcomeOf(e);
        if (out === "later" || out === "retry") throw new JobError("The email provider said not now; trying again", { retryAfterS: RETRY_S });
        if (out === "unknown") return;
        throw new JobError(e instanceof Error ? e.message : "The limit email failed", { retry: false });
      }
    }
  };
