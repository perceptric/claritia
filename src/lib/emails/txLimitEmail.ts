// The email to a paid workspace's owners when its transactional sends reach 80% or 100% of the month's limit
// (199_transactional_v2.sql, docs/transactional-newsletter-v4-plan.md T9). Sends keep going either way.

import { esc, page, type MailParts } from "../forms/notify.ts";

export type TxLimitView = { workspace: string; sends: number; cap: number; share: number; link: string };

export function txLimitEmail(v: TxLimitView): MailParts {
  const n = (x: number) => x.toLocaleString("en-US");
  const full = v.share >= 100;
  const subject = (full ? `${v.workspace} used all its transactional sends this month` : `${v.workspace} used ${v.share}% of its transactional sends`).slice(0, 200);
  const line = full
    ? `${v.workspace} has sent ${n(v.sends)} transactional emails this month, its plan's ${n(v.cap)}. They keep going out, and sends past the limit are billed at the overage price.`
    : `${v.workspace} has sent ${n(v.sends)} of its plan's ${n(v.cap)} transactional emails this month.`;
  const html = page(
    `<p style="margin:0 0 6px;font-size:18px;font-weight:600">${esc(full ? "Transactional limit reached" : `${v.share}% of transactional sends used`)}</p>` +
      `<p style="margin:0 0 18px">${esc(line)}</p>` +
      `<p style="margin:0"><a href="${esc(v.link)}" style="display:inline-block;background:#333333;color:#ffffff;text-decoration:none;padding:10px 18px;border-radius:6px;font-weight:600">See billing</a></p>`,
    line,
  );
  return { subject, html, text: `${line}\n\nSee billing: ${v.link}` };
}
