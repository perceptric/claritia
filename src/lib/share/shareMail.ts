// Share › Email › Send the link (docs/sharing-plan.md): the email itself. The form drawn small in the team's brand, the
// sender's own note over it, and the link as a button.

import type { MailParts } from "../forms/notify.ts";
import { brandMail, brandText, lookTokens, type MailLook } from "../mail/brand.ts";
import { drawForm } from "../mail/kit.ts";

/** The subject is the form's name unless one is given. `sender` signs it when it's known. */
export function shareEmail(o: { name: string; link: string; message: string; button: string; subject?: string; sender?: string; look?: MailLook | null }): MailParts {
  const t = lookTokens(o.look);
  const note = o.message.trim();
  const drawn = o.look?.form ? drawForm(o.look.form.body, o.name, t).draw : "";
  return brandMail({
    look: o.look,
    subject: (o.subject ?? "").replace(/[\r\n]+/g, " ").trim().slice(0, 200) || o.name,
    preheader: note.split("\n")[0]?.slice(0, 120) || o.name,
    sender: o.sender ?? "",
    title: o.name,
    inner: (note ? brandText(note.split(/\n{2,}/), t) : "") + (drawn ? `<div style="height:${note ? 24 : 12}px;font-size:0;line-height:0">&nbsp;</div><a href="${o.link.replace(/"/g, "&quot;")}" style="text-decoration:none">${drawn}</a>` : ""),
    button: { label: o.button, url: o.link },
    text: [o.name, "", ...(note ? [note, ""] : []), `${o.button}: ${o.link}`],
  });
}
