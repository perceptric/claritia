// Every email Claritia sends (docs/claritia-emails.md) with sample data, for a look before a change ships. The campaign
// alerts have their own (scripts/alert-previews.ts).
//   node scripts/mail-previews.ts   writes email-previews/*.html and .txt (ignored by git)
import { mkdirSync, writeFileSync } from "node:fs";
import { awayMail, followupMail, formMail, helpMail, limitMail, responsesMail, shareMail, teamMail, trialEndedMail, trialEndingMail, welcomeMail } from "../src/lib/tips/mail.ts";
import { TEMPLATE_COUNT } from "../src/lib/tips/plan.ts";
import { emailMessage } from "../src/lib/alerts.ts";
import { moveEmail } from "../src/lib/email/moveEmail.ts";
import { sendingEmail } from "../src/lib/email/sendingNote.ts";
import { testEmail } from "../src/lib/email/testMail.ts";
import { exportEmail } from "../src/lib/emails/exportMail.ts";
import { alertEmail, codeEmail, contactAlert, replyEmail, resultsEmail, resumeEmail } from "../src/lib/forms/mails.ts";
import type { MailParts } from "../src/lib/forms/notify.ts";
import type { MailLook } from "../src/lib/mail/brand.ts";
import { reconnectNote } from "../src/lib/mailbox/server.ts";
import { developerEmail } from "../src/lib/pages/developerEmail.ts";
import { leadRoutedEmail, slaEmail } from "../src/lib/router/emails.ts";
import { shareEmail } from "../src/lib/share/shareMail.ts";
import { inviteEmail } from "../src/lib/team/invite.ts";
import { welcomeEmail } from "../src/lib/team/welcome.ts";
import { developerMail } from "../src/lib/visitors/developerMail.ts";
import { webhookOffEmail } from "../src/lib/webhooks/offEmail.ts";

const app = "https://app.tryclaritia.com";
const foot = { unsubscribe: `${app}/api/email/tips?t=sample`, settings: `${app}/settings/profile` };

const FORM = "0f8fad5b-d9cb-469f-a165-70867728950e";
/** A customer's own brand and form, as mail_look (246) reads them. */
const look: MailLook = {
  name: "Northwind Studio",
  logo: null,
  tokens: { text: "#14213d", muted: "#5b6478", background: "#ffffff", inputBg: "#f7f8fb", border: "#dfe3ec", accent: "#3450d1", buttonBg: "#3450d1", buttonText: "#ffffff", buttonRadius: 10, radius: 10 },
  form: { name: "Demo request", body: { title: "See it with your own team", steps: [{ fields: [{ type: "text", label: "Work email" }, { type: "select", label: "Team size" }, { type: "textarea", label: "What you'd like to improve" }] }], submit: { label: "Request a demo" } } },
};
const lead = { first_name: "Maya", name: "Maya Chen", email: "maya@harborpine.com", company: "Harbor & Pine" };
const records = [
  { key: "dkim1", type: "CNAME" as const, name: "a1b2._domainkey.northwind.studio", value: "a1b2.dkim.amazonses.com", status: "verified" as const },
  { key: "dkim2", type: "CNAME" as const, name: "c3d4._domainkey.northwind.studio", value: "c3d4.dkim.amazonses.com", status: "waiting" as const },
  { key: "spf", type: "TXT" as const, name: "bounce.northwind.studio", value: "v=spf1 include:amazonses.com ~all", status: "waiting" as const },
  { key: "dmarc", type: "TXT" as const, name: "_dmarc.northwind.studio", value: "v=DMARC1; p=none", status: "verified" as const },
];
const sending = { workspace: "Northwind Studio", owners: ["ana@northwind.studio"], domain: "northwind.studio", until: "2026-12-28T10:00:00Z", records };

const others: Record<string, MailParts> = {
  "form-1-submission": alertEmail({ form: "Demo request", lead, answers: [{ label: "Team size", value: "51 to 200" }, { label: "Start", value: "This quarter" }, { label: "What you'd like to improve", value: "Our quotes take four days to go out, and by then half the clients have picked someone else. I'd love to get that down to one." }], showAnswers: true, subject: "New submission: {{form}} from {{name}}", link: `${app}/forms/${FORM}?tab=results`, owner: "Sam Ortiz" }),
  "form-2-contact": contactAlert({ title: "Renewal in 30 days", workflow: "Renewal check-in", name: "Maya Chen", email: "maya@harborpine.com", company: "Harbor & Pine", link: `${app}/contacts/${FORM}` }),
  "form-3-reply": replyEmail({ reply: { on: true, from: "team", workOnly: false, subject: "Thanks, {{first_name|there}}", body: "Hi {{first_name|there}},\n\nThank you for telling us about your quotes. Four days is a long wait, and it's the kind of thing we help with.\n\nSam will write to you by tomorrow afternoon with two times to talk." }, lead, form: "Demo request", sender: "Northwind Studio", look }),
  "form-4-results": resultsEmail({ form: "Savings calculator", sender: "Northwind Studio", look, outcome: { title: "You could win back a day every week", text: "This is what faster quotes would mean for a team of your size." }, lines: [{ label: "Saved each year", value: "$42,600" }, { label: "Hours back each week", value: "9" }, { label: "Quotes sent a day sooner", value: "3 in 4" }] }),
  "form-5-resume": resumeEmail({ form: "Demo request", sender: "Northwind Studio", link: `${app}/f/${FORM}?clr_resume=x`, look }),
  "form-6-code": codeEmail({ code: "482913", form: "Demo request", look }),
  "form-7-share": shareEmail({ name: "See it with your own team", link: `${app}/f/northwind/demo-request`, message: "Hi all,\nWe opened ten demo spots for January. If quotes are slowing you down, this one's for you.", button: "Open the form", sender: "Ana Lima", look }),
  "form-8-no-brand": codeEmail({ code: "482913", form: "Demo request" }),
  "team-1-welcome": welcomeEmail({ name: "Ana Lima", workspace: "Northwind Studio", base: app, form: FORM, look }),
  "team-2-invite": inviteEmail({ workspace: "Northwind Studio", inviter: "Ana Lima", email: "sam@northwind.studio", link: `${app}/signup?invite=x` }),
  "team-3-mailbox": reconnectNote({ email: "ana@northwind.studio", mailbox: "ana@northwind.studio", provider: "gmail" }, app),
  "team-4-export": exportEmail({ what: "Webinar sign-ups", workspace: "Northwind Studio", rows: 1284, link: `${app}/x` }, 7),
  "team-5-test": testEmail("hello@northwind.studio", app),
  "team-6-new-lead": leadRoutedEmail({ lead: "Maya Chen", company: "Harbor & Pine", from: "Demo request", why: "Company size 51 to 200 goes to Mid-market", link: `${app}/contacts/${FORM}` }),
  "team-7-no-owner": leadRoutedEmail({ lead: "Maya Chen", company: "Harbor & Pine", from: "Demo request", why: "No one was available.", link: `${app}/routing/held`, unassigned: true }),
  "team-8-waiting": slaEmail({ lead: "Maya Chen", company: "Harbor & Pine", left: "12 minutes", share: 0.8, link: `${app}/contacts/${FORM}` }),
  "team-9-late": slaEmail({ lead: "Maya Chen", company: "Harbor & Pine", left: null, link: `${app}/contacts/${FORM}` }),
  "note-1-domain-failing": sendingEmail("domain_failing", sending, { base: app }),
  "note-2-domain-off": sendingEmail("domain_off", sending, { base: app }),
  "note-3-paused": sendingEmail("tx_paused", { ...sending, reason: "9 of the last 200 emails bounced" }, { base: app }),
  "note-4-limit-near": sendingEmail("tx_limit", { ...sending, sends: 8000, cap: 10_000 }, { base: app, share: 80 }),
  "note-5-limit": sendingEmail("tx_limit", { ...sending, sends: 10_000, cap: 10_000 }, { base: app, share: 100 }),
  "note-6-move": moveEmail({ domain: "northwind.studio", records, step: 0, base: app }),
  "note-7-webhook": webhookOffEmail({ id: FORM, workspace_id: FORM, host: "hooks.northwind.studio", description: "Orders", active: false, off_reason: "failing", last_error: "500 Internal Server Error", workspace: "Northwind Studio", to: [] }, app),
  "note-8-tests": emailMessage("Northwind Studio", [{ runId: "r1", test: "Sign up from the pricing page", environment: "Production", source: "schedule", verdict: "app_bug", reason: "The Continue button didn't respond", failedStep: { position: 3, label: "Click Continue" } }], [{ healId: "h1", test: "Request a demo", stepLabel: "Click Send" }]),
  "dev-1-tag": developerMail({ team: "Northwind Studio", from: "ana@northwind.studio", site: "northwind.studio", key: "k3y5a1b2c3", platform: "webflow" }),
  "dev-2-domain": developerEmail({ topic: "domain", team: "Northwind Studio", from: "ana@northwind.studio", origin: app, slug: "x", domain: { hostname: "go.northwind.studio", target: "app.tryclaritia.com" } }),
  "dev-3-page": developerEmail({ topic: "site", team: "Northwind Studio", from: "ana@northwind.studio", origin: app, slug: "spring", platform: "webflow" }),
};

const tips = {
  "01-welcome": welcomeMail(
    {
      name: "Ana Lima",
      workspace: "Northwind Studio",
      steps: [
        { title: "Set up your workspace", done: true },
        { title: "Build your first form", line: "Describe it in a sentence or select a template", done: true },
        { title: "Share it or add it to your site", line: "Send the link or paste it on a page", done: false },
        { title: "Turn on a follow-up email", line: "A workflow writes to every new lead", done: false },
        { title: "Invite your team", line: "Team members who build forms are free", done: false },
      ],
      url: `${app}/forms`,
      form: look,
    },
    foot,
  ),
  "02-form": formMail({ templates: TEMPLATE_COUNT, url: `${app}/forms/new`, templatesUrl: `${app}/templates/forms` }, foot),
  "03-share": shareMail({ form: "Demo request", live: true, link: `${app}/f/northwind/demo-request`, url: `${app}/forms/${FORM}`, look }, foot),
  "04-responses": responsesMail(
    {
      responses: 7,
      live: 2,
      latest: [
        { form: "Demo request", when: "Thu 3:12 PM", who: "Maya Chen", company: "Harbor & Pine" },
        { form: "Demo request", when: "Thu 11:40 AM", who: "leo@fieldnote.co" },
        { form: "Consultation request", when: "Wed 4:05 PM" },
      ],
      url: `${app}/forms`,
    },
    foot,
  ),
  "06-followup": followupMail({ ready: ["Form follow-up", "Welcome series", "Ready for sales"], url: `${app}/emails/automations` }, foot),
  "07-team": teamMail(
    {
      workspace: "Northwind Studio",
      perks: [
        { main: "Build and edit forms together", plan: "Paid plans" },
        { main: "Send leads to your tools", plan: "Every plan" },
      ],
      url: `${app}/settings/team`,
    },
    foot,
  ),
  "08-limit": limitMail(
    {
      used: 212,
      cap: 250,
      ends: "Dec 1",
      cols: ["Free trial", "Growth", "Pro"],
      rows: [
        { label: "Responses", values: ["250", "2,500", "10,000"] },
        { label: "Emails", values: ["1,000", "10,000", "50,000"] },
        { label: "Monthly price", values: ["$0", "$59", "$199"] },
      ],
      pick: 1,
      price: 59,
      yearlyOff: 20,
      url: `${app}/settings/billing`,
    },
    foot,
  ),
  "11-trial-ending": trialEndingMail({ workspace: "Northwind Studio", ends: "Jan 11", url: `${app}/settings/billing` }, foot),
  "12-trial-ended": trialEndedMail({ workspace: "Northwind Studio", url: `${app}/settings/billing` }, foot),
  "09-help": helpMail({ url: `${app}/forms`, sign: null }, foot),
  "10-away": awayMail(
    {
      responses: 14,
      live: 2,
      since: "Nov 2",
      latest: [
        { form: "Demo request", when: "Mon 9:20 AM", who: "Priya Nair", company: "Lumen Works" },
        { form: "Consultation request", when: "Sun 6:48 PM" },
        { form: "Demo request", when: "Fri 2:15 PM" },
      ],
      url: `${app}/forms`,
    },
    foot,
  ),
};

/** Every one of them by name, read by tests/claritiaEmails.test.ts too. */
export const all: [string, MailParts][] = [...Object.entries(tips).map(([k, m]) => [`tips-${k}`, m] as [string, MailParts]), ...Object.entries(others)];

if (import.meta.main) {
  mkdirSync("email-previews", { recursive: true });
  for (const [name, m] of all) {
    writeFileSync(`email-previews/${name}.html`, m.html);
    writeFileSync(`email-previews/${name}.txt`, `Subject: ${m.subject}\n\n${m.text}\n`);
  }
  console.log(`Wrote ${all.length} previews to email-previews/.`);
}
