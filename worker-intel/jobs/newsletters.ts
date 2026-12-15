// Newsletters v4, stage K-E (supabase/migrations/204_newsletter_growth_paid.sql):
//   newsletter_notice: writes one email (a referral reward, a gift to claim, a download link, a trial ending) and
//     sends it with newsletter_notice_send.
//   referral_settle: judges referred joins 7 days after they joined. Each address is checked against the throwaway
//     list here (src/lib/email/lists/disposable.txt), then referral_judge counts the friend and gives rewards once.

import { call, JobError, type Handler, type Rpc } from "../../src/lib/jobs.ts";
import { isDisposable } from "../../src/lib/email/address.ts";
import { judged, type DueJoin } from "../../src/lib/newsletters/growth.ts";
import { noticeEmail, readNotice, type NoticeInfo } from "../../src/lib/newsletters/notices.ts";

const BATCH = 500;
const MAX_ROUNDS = 20;

export const newsletterNotice =
  (rpc: Rpc, o: { base: string }): Handler =>
  async (job) => {
    const n = readNotice(job.payload);
    const topic = typeof job.payload.topic_id === "string" ? job.payload.topic_id : null;
    if (!n || !topic) throw new JobError("newsletter_notice needs a notice and a newsletter", { retry: false });
    const contact = typeof job.payload.contact_id === "string" ? job.payload.contact_id : null;
    const info = await call<NoticeInfo | null>(rpc, "newsletter_notice_info", { p_topic: topic, p_contact: contact });
    if (!info) throw new JobError("The newsletter is gone", { retry: false });
    const to = n.kind === "reward_team" ? n.to : null;
    // A reader who was deleted gets nothing.
    if (!to && !info.email) return;
    const mail = noticeEmail(n, info, o.base);
    await call(rpc, "newsletter_notice_send", { p_topic: topic, p_contact: to ? null : contact, p_to: to, p_subject: mail.subject, p_html: mail.html, p_text: mail.text });
  };

/** Judge every referred join that's due, a batch at a time (up to MAX_ROUNDS). Returns how many friends counted. */
export async function settleReferrals(rpc: Rpc, disposable: (email: string) => boolean = isDisposable, round = 0): Promise<number> {
  if (round >= MAX_ROUNDS) return 0;
  const due = await call<DueJoin[]>(rpc, "referral_due", { p_limit: BATCH });
  if (!due.length) return 0;
  const counted = await call<number>(rpc, "referral_judge", { p_rows: judged(due, disposable) });
  return due.length < BATCH ? counted : counted + (await settleReferrals(rpc, disposable, round + 1));
}

export const referralSettle =
  (rpc: Rpc): Handler =>
  async () => {
    await settleReferrals(rpc);
  };
