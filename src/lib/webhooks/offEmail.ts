// The email to a workspace's owners when one of its webhook endpoints is turned off (206's webhook_done): it answered
// 410 Gone, or 20 sends in a row failed.

import { esc, page, type MailParts } from "../forms/notify.ts";

export type OffInfo = {
  id: string;
  workspace_id: string;
  host: string;
  description: string | null;
  active: boolean;
  off_reason: "gone" | "failing" | null;
  last_error: string | null;
  workspace: string;
  to: string[];
};

export function webhookOffEmail(v: OffInfo, base: string): MailParts {
  const link = `${base.replace(/\/$/, "")}/settings/webhooks`;
  const name = v.description ? `${v.description} (${v.host})` : v.host;
  const why = v.off_reason === "gone" ? "It answered 410 Gone, which means the address no longer takes webhooks." : "Its last 20 sends failed.";
  const subject = `Webhook turned off: ${v.host}`;
  const html = page(
    `<p style="margin:0 0 6px;font-size:18px;font-weight:600">A webhook was turned off</p>` +
      `<p style="margin:0 0 12px">${esc(v.workspace)} stopped sending to ${esc(name)}. ${esc(why)}</p>` +
      (v.last_error ? `<p style="margin:0 0 12px;color:#666666">Last answer: ${esc(v.last_error)}</p>` : "") +
      `<p style="margin:0 0 18px">Fix the address, then turn it back on. Sends from the last 30 days can be sent again.</p>` +
      `<p style="margin:0"><a href="${esc(link)}" style="display:inline-block;background:#333333;color:#ffffff;text-decoration:none;padding:10px 18px;border-radius:6px;font-weight:600">Open Webhooks</a></p>`,
    `${v.host} was turned off`,
  );
  const text = [
    "A webhook was turned off",
    "",
    `${v.workspace} stopped sending to ${name}. ${why}`,
    ...(v.last_error ? ["", `Last answer: ${v.last_error}`] : []),
    "",
    "Fix the address, then turn it back on. Sends from the last 30 days can be sent again.",
    "",
    `Open Webhooks: ${link}`,
  ].join("\n");
  return { subject, html, text };
}
