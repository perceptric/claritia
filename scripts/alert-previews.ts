// The campaign alert emails (src/lib/campaigns/alertMail.ts) with sample data, for a look before a change ships.
//   node --conditions=react-server scripts/alert-previews.ts   writes email-previews/alert-*.html and .txt (ignored by git)
import { mkdirSync, writeFileSync } from "node:fs";
import { alertEmail, type AlertRow, type Digest, type Works } from "../src/lib/campaigns/alertMail.ts";
import { recipeEmail } from "../src/lib/workflows/recipes/make.ts";
import { WEBINAR } from "../src/lib/workflows/recipes/webinar.ts";

const id = (n: number) => `0f8fad5b-d9cb-469f-a165-7086772895${String(n).padStart(2, "0")}`;
const plan = { id: id(1), name: "Spring product webinar" };
const answers: Record<string, string> = { "Webinar topic": "Planning a quarter in one afternoon", "Event date": "Thursday, March 12", "Start time": "11:00 AM", Speaker: "Dana Whitfield" };
const email = (key: string, n: number) => {
  const e = recipeEmail(WEBINAR.emails.find((x) => x.key === key)!, null, { calendar: "https://example.com" });
  return { id: id(n), name: e.subject, subject: e.subject, preheader: e.preheader, doc: JSON.parse(JSON.stringify(e.doc).replace(/\[([^\]"[{]+)\]/g, (all, k: string) => answers[k] ?? all)) };
};
const kit = { id: id(90), logo_url: null, tokens: { font: "Inter", text: "#1b2440", muted: "#5b6478", background: "#ffffff", inputBg: "#f7f8fc", border: "#d9deea", accent: "#3450d1", buttonBg: "#3450d1", buttonText: "#ffffff", buttonRadius: 8, radius: 8 } };
const field = (label: string, type = "text") => ({ id: label, type, label });
const works: Works = {
  timezone: "America/New_York",
  emails: [email("place", 11), email("tomorrow", 12), email("recording", 13)],
  forms: [{ id: id(21), name: "Webinar sign-up", kit: kit.id, draft: { title: "Save your place", steps: [{ id: "a", fields: [field("Work email", "email"), field("Company"), field("Role"), field("What would you like covered", "textarea")] }], submit: { label: "Sign up" } } }],
  items: [
    { id: id(31), kind: "email", title: "", channel: "email", note: "", ref: id(11), goes_out: "2027-03-02T15:00:00Z" },
    { id: id(32), kind: "email", title: "", channel: "email", note: "", ref: id(12), goes_out: "2027-03-11T14:00:00Z" },
    { id: id(33), kind: "email", title: "", channel: "email", note: "", ref: id(13), goes_out: "2027-03-13T14:00:00Z" },
    { id: id(34), kind: "social", title: "LinkedIn: three reasons to join", channel: "linkedin", note: "", ref: "p1", goes_out: "2027-03-04T14:00:00Z" },
  ],
  kits: [kit],
};
const made = (kind: string, name: string, href: string) => ({ kind, name, href });
const mail = (n: number) => made("Email", works.emails.find((e) => e.id === id(n))!.name, `/emails/campaigns/${id(n)}`);
const task = (n: number, title: string, note: string, list: ReturnType<typeof made>[] = [], kind: AlertRow["kind"] = "review"): AlertRow => ({ kind, title, href: `/campaigns/${plan.id}/task/${id(n)}`, plan, task: { status: kind === "review" ? "review" : "blocked", tia: true, note, made: list } });
const form = made("Form", "Webinar sign-up", `/forms/${id(21)}`);
const digest = (alerts: AlertRow[], p: Digest["plan"] = plan): Digest => ({ user_id: id(80), workspace_id: id(81), email: "dana@example.com", plan: p, alerts });

const emails = task(41, "Write the webinar emails", "I wrote the confirmation, the reminder and the recording email. Please check the speaker's title in the reminder before it goes out.\nMade: Email x", [mail(11), mail(12), mail(13)]);
const signUp = task(42, "Build the sign-up form", "The form asks four questions and joins the webinar list. **Work email** is the only required one.", [form]);
const social = task(43, "Draft a LinkedIn post", "One post for the week before, with the sign-up link.", [made("Social post", "LinkedIn: three reasons to join", `/campaigns/${plan.id}/piece/${id(34)}`)]);
const stuck = task(44, "Confirm the speaker", "I can't reach the speaker's calendar. Ask them for a time, then add it to the brief.", [], "mention");

export const samples: Record<string, Digest & { works: Works | null }> = {
  "01-campaign": { ...digest([emails, signUp, social]), works },
  "02-form": { ...digest([signUp]), works },
  "03-with-input": { ...digest([emails, stuck]), works },
  "04-input-only": { ...digest([stuck]), works },
  "05-no-pictures": { ...digest([{ ...signUp, task: { ...signUp.task!, made: [] } }, { ...social, task: { ...social.task!, made: [] } }]), works: null },
  "06-assigned": { ...digest([{ kind: "assigned", title: "Book the speaker", href: `/campaigns/${plan.id}/task/${id(45)}`, plan }], null), works: null },
  "07-updates": { ...digest([{ kind: "assigned", title: "Book the speaker", href: "/campaigns", plan }, { kind: "approve", title: "Recording email", href: "/campaigns", plan }, { kind: "mention", title: "Launch brief", href: "/campaigns", plan: { id: id(2), name: "Partner launch" } }], null), works: null },
};

if (import.meta.main) {
  mkdirSync("email-previews", { recursive: true });
  for (const [name, { works: w, ...d }] of Object.entries(samples)) {
    const m = alertEmail(d, "https://app.tryclaritia.com", w);
    writeFileSync(`email-previews/alert-${name}.html`, m.html);
    writeFileSync(`email-previews/alert-${name}.txt`, `Subject: ${m.subject}\n\n${m.text}\n`);
  }
  console.log(`Wrote ${Object.keys(samples).length} previews to email-previews/.`);
}
