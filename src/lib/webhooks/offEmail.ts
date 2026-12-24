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
  const why = v.off_reason === "gone" ? "The endpoint returned 410 Gone, which means it no longer accepts webhooks." : "The last 20 deliveries failed.";
  const subject = `Webhook disabled: ${v.host}`;
  const html = page(
    `<p style="margin:0 0 6px;font-size:18px;font-weight:600">A webhook was disabled</p>` +
      `<p style="margin:0 0 12px">${esc(v.workspace)} stopped sending to ${esc(name)}. ${esc(why)}</p>` +
      (v.last_error ? `<p style="margin:0 0 12px;color:#666666">Last response: ${esc(v.last_error)}</p>` : "") +
      `<p style="margin:0 0 18px">Correct the endpoint, then enable it again. Deliveries from the last 30 days can be resent.</p>` +
      `<p style="margin:0"><a href="${esc(link)}" style="display:inline-block;background:#333333;color:#ffffff;text-decoration:none;padding:10px 18px;border-radius:6px;font-weight:600">Open Webhooks</a></p>`,
    `${v.host} was disabled`,
  );
  const text = [
    "A webhook was disabled",
    "",
    `${v.workspace} stopped sending to ${name}. ${why}`,
    ...(v.last_error ? ["", `Last response: ${v.last_error}`] : []),
    "",
    "Correct the endpoint, then enable it again. Deliveries from the last 30 days can be resent.",
    "",
    `Open Webhooks: ${link}`,
  ].join("\n");
  return { subject, html, text };
}
