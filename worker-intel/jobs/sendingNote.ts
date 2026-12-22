// sending_note on claritia-intel (231_domain_grace.sql, 232_transactional.sql): one email to the workspace's owners
// when its sending needs them (src/lib/email/sendingNote.ts). A "not now" from the provider goes back to the queue; a
// send with no clear answer is never tried again, so nobody gets it twice.

import { outcomeOf } from "../../src/lib/email/provider.ts";
import { mime, validAddress } from "../../src/lib/email/mime.ts";
import { sendingEmail, type SendingAbout, type SendingInfo } from "../../src/lib/email/sendingNote.ts";
import { call, JobError, type Handler, type Rpc } from "../../src/lib/jobs.ts";
import { isUuid } from "../../src/lib/uuid.ts";
import type { InviteOpts } from "./team.ts";

const RETRY_S = 120;
const ABOUT: readonly string[] = ["domain_failing", "domain_off", "tx_paused", "tx_limit"] satisfies SendingAbout[];

export const sendingNote =
  (rpc: Rpc, o: InviteOpts): Handler =>
  async (job) => {
    const ws = job.workspace_id ?? "";
    const about = String(job.payload.about ?? "");
    if (!isUuid(ws) || !ABOUT.includes(about)) throw new JobError("sending_note needs a workspace and what it's about", { retry: false });
    // Null when it's no longer true: the records are back, or sending was started again.
    const info = await call<SendingInfo | null>(rpc, "sending_note_info", { p_ws: ws, p_payload: job.payload });
    const owners = (info?.owners ?? []).filter((x) => validAddress(x));
    if (!info || !owners.length) return;
    if (!o.mailer) throw new JobError("Email isn't set up on the worker.", { retry: false });
    const parts = sendingEmail(about as SendingAbout, info, { base: o.base, share: Number(job.payload.share) || undefined });
    let went = 0;
    for (const to of owners) {
      try {
        const raw = mime({ from: { name: "Claritia", email: o.from }, to, replyTo: null, subject: parts.subject, html: parts.html, text: parts.text });
        await o.mailer.send({ from: o.from, to, raw, tags: { sending: about } });
        went++;
      } catch (e) {
        const out = outcomeOf(e);
        // Only while nobody has it yet: a retry after the first owner's copy would send theirs again.
        if ((out === "later" || out === "retry") && !went) throw new JobError("The email provider said not now; trying again", { retryAfterS: RETRY_S });
        if (out === "unknown") went++;
      }
    }
    if (!went) throw new JobError("The email to the owners failed", { retry: false });
  };
