// The welcome email after the guided setup (supabase/migrations/169_setup_steps.sql, docs/signup.md): one email to the
// owner who finished it. It opens on the form they just made, drawn in their brand, then what's left to do.

import { emailTokens } from "../design/email/look.ts";
import type { MailParts } from "../forms/notify.ts";
import type { MailLook } from "../mail/brand.ts";
import { bubble, drawForm, first, label, steps, systemMail } from "../mail/kit.ts";
import { isUuid } from "../uuid.ts";

export type WelcomeView = { name: string | null; workspace: string; base: string; form: string | null; look?: MailLook | null };

export function welcomeEmail(v: WelcomeView): MailParts {
  const base = v.base.replace(/\/$/, "");
  const hi = first(v.name);
  const form = v.form && isUuid(v.form) ? `${base}/forms/${v.form}` : null;
  const drawn = form && v.look?.form ? drawForm(v.look.form.body, v.look.form.name, emailTokens(v.look.tokens)).draw : "";
  const next = [
    { title: "Publish your form", line: "Then send the link or add it to your website" },
    { title: "Turn on a follow-up email", line: "So everyone who writes to you hears back right away" },
    { title: "Invite your team", line: "Free on every paid plan" },
  ];
  const links = [form ?? `${base}/forms`, `${base}/emails/automations`, `${base}/settings/team`];
  return systemMail({
    subject: `${v.workspace} is ready`,
    preheader: form ? "Your first form is built. Publish it, and people can reach you today." : "Everything is set up. Your first form is a sentence away.",
    kicker: "Welcome to Claritia",
    title: form ? `${hi ? `${hi}, your` : "Your"} first form is ready` : `${hi ? `${hi}, ` : ""}${v.workspace} is ready`,
    sub: form ? `This is how ${v.workspace} will greet the people who find you. Have a look, change a word or two, and publish it.` : `${v.workspace} has a home on Claritia now. Tell Tia what you'd like to know about your visitors, and she'll build the form.`,
    panel: "mint",
    visual: drawn || bubble("Tell me who you'd like to hear from. I'll write the questions and put them in your colors.", "#ffffff"),
    body: label("From here") + steps(next),
    button: { label: form ? "Open your form" : "Open Claritia", url: links[0]! },
    text: next.map((s, i) => `${i + 1}. ${s.title}: ${links[i]}`),
    foot: "You're receiving this email because you set up a workspace on Claritia.",
  });
}
