// What would stop an email from sending, per block, while it's edited: the same stops the send enforces
// (src/lib/emails/sendCheck.ts), each with the block it's about so Check can pick it. Pure; runs in the browser.

import { sendCheck } from "../../emails/sendCheck.ts";
import type { Block, EmailDoc } from "./doc.ts";
import { safeHref } from "./html.ts";

// A link typed without its https:// gets one when the email is read, so it isn't a stop.
const asSent = (url: string) => safeHref(url) ?? url;
const linksAsSent = (b: Block): Block => {
  if (b.type === "social") return { ...b, links: b.links.map((l) => ({ ...l, url: asSent(l.url) })) };
  return "url" in b && b.url ? { ...b, url: asSent(b.url) } : b;
};

export function editStops(doc: EmailDoc, subject: string): { text: string; id: string | null }[] {
  const only = (blocks: Block[], preheader: string): EmailDoc => ({ ...doc, settings: { ...doc.settings, preheader }, sections: [{ id: "s", stackOnPhone: true, columns: [{ id: "c", width: 100, blocks }] }] });
  return [
    ...sendCheck(only([], doc.settings.preheader), subject).stops.map((text) => ({ text, id: null })),
    ...doc.sections.flatMap((s) => s.columns.flatMap((c) => c.blocks.flatMap((b) => sendCheck(only([linksAsSent(b)], ""), "").stops.map((text) => ({ text, id: b.id }))))),
  ];
}
