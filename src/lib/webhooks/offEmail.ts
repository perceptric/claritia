// The email to a workspace's owners when one of its webhook endpoints is turned off (206's webhook_done): it answered
// 410 Gone, or 20 sends in a row failed.

import type { MailParts } from "../forms/notify.ts";
import { codeWindow, connection, iconTile, steps, systemMail } from "../mail/kit.ts";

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
  const why = v.off_reason === "gone" ? "The endpoint returned 410 Gone, which means it no longer accepts webhooks." : "The last 20 deliveries failed.";
  const next = [
    { title: "Correct the endpoint", line: "On your side, so it answers with a 2xx status again" },
    { title: "Enable it in Claritia", line: "New events flow from that moment" },
    { title: "Resend what it missed", line: "Deliveries from the last 30 days are kept for you" },
  ];
  return systemMail({
    subject: `Webhook disabled: ${v.host}`,
    preheader: `${why} Nothing from the last 30 days is lost.`,
    kicker: "Webhook disabled",
    title: "One connection needs you. Nothing is lost.",
    sub: `${v.workspace} stopped sending to ${v.host}. ${why} Everything from the last 30 days is kept, ready to send again.`,
    panel: "butter",
    visual: connection({ name: v.workspace, line: "Your events on Claritia", tile: iconTile("swap") }, { name: v.host, line: v.description || "Your endpoint", tile: iconTile("globe") }, { text: "Disabled", tone: "butter" }),
    body: (v.last_error ? codeWindow(v.last_error, "Last response") + `<div style="height:10px;font-size:0;line-height:0">&nbsp;</div>` : "") + steps(next),
    button: { label: "Open Webhooks", url: `${base.replace(/\/$/, "")}/settings/webhooks` },
    text: [...(v.last_error ? [`Last response: ${v.last_error}`, ""] : []), ...next.map((s, i) => `${i + 1}. ${s.title}: ${s.line}`)],
    foot: `You're receiving this email because you own ${v.workspace} on Claritia.`,
  });
}
