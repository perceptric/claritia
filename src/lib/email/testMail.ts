// The first test email from a sending address (src/app/api/email/test/route.ts). It goes through the whole send
// pipeline, so receiving it proves the address, the tracked link and the unsubscribe link.

import type { MailParts } from "../forms/notify.ts";
import { checks, systemMail } from "../mail/kit.ts";

export function testEmail(from: string, site: string): MailParts {
  return systemMail({
    subject: "Your emails are ready to go out",
    preheader: `This one came from ${from}.`,
    kicker: "Test email",
    title: "It arrived. So will the next one.",
    sub: `This email came from ${from}, the same way your real ones will. The next one could be a welcome, a thank-you or good news for someone.`,
    panel: "mint",
    visual: checks([
      { text: `Sent from ${from}`, ok: true },
      { text: "Delivered to your inbox", ok: true },
      { text: "Clicks counted, starting with the button below", ok: true },
      { text: "Unsubscribe link in the footer", ok: true },
    ]),
    body: "",
    button: { label: "Write your first email", url: `${site}/emails/automations` },
    foot: "You're receiving this email because you sent yourself a test from Claritia.",
  });
}
