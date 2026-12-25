// The invite email (supabase/migrations/133_signup.sql, docs/signup.md): who invited whom to which workspace, and the
// sign-in link. Joining is signing in with the invited email, so the email says which address to use.

import type { MailParts } from "../forms/notify.ts";
import { esc, first, FONT, iconTile, INK, label, MUTED, note, photoCard, row, systemMail, table } from "../mail/kit.ts";

export type InviteView = { workspace: string; inviter: string; email: string; link: string; photo?: string | null };

/** The inviter's own photo, from their Google sign-in. Only a full https address is shown. */
const photoOf = (v: InviteView) => (v.photo && /^https:\/\/[^\s"'<>]+$/.test(v.photo) ? v.photo : "");

export function inviteEmail(v: InviteView): MailParts {
  const photo = photoOf(v);
  const who = v.inviter.includes("@") ? v.inviter : first(v.inviter);
  const note1 = `Sign in with ${v.email} to join. The invite works for 30 days.`;
  const things = [
    { icon: "list", name: "Forms", line: "That turn visitors into people you can talk to" },
    { icon: "chat", name: "Emails and workflows", line: "That reply right away and follow up on time" },
    { icon: "target", name: "Campaigns", line: "Planned together, with Tia doing the heavy lifting" },
  ];
  return systemMail({
    subject: `${v.inviter} invited you to ${v.workspace} on Claritia`,
    preheader: `Your seat at ${v.workspace} is ready.`,
    kicker: "Your invitation",
    title: `${who} saved you a seat at ${v.workspace}`,
    sub: `${v.inviter} would like you on the team. You'll share the same forms, emails and answers, so good ideas don't wait in anyone's inbox.`,
    panel: "sky",
    visual: photoCard("team.jpg", v.workspace, `Invited by ${v.inviter}`),
    body:
      (photo ? `${table(`<tr><td width="52" valign="middle"><img src="${esc(photo)}" width="40" height="40" alt="" style="display:block;border:0;width:40px;height:40px;border-radius:20px"></td><td valign="middle" style="font-family:${FONT}"><div style="font-size:14px;line-height:20px;font-weight:600;color:${INK}">${esc(v.inviter)}</div><div style="font-size:13px;line-height:19px;color:${MUTED}">Reply to this email to reach them</div></td></tr>`)}<div style="height:22px;font-size:0;line-height:0">&nbsp;</div>` : "") +
      label("What you'll work on together") +
      table(things.map((t) => row({ tile: iconTile(t.icon), name: t.name, line: t.line })).join("")),
    button: { label: `Join ${v.workspace}`, url: v.link },
    after: note(esc(note1)),
    text: [note1],
    foot: `You're receiving this email because ${v.inviter} invited this address. If you weren't expecting it, you can ignore it.`,
  });
}
