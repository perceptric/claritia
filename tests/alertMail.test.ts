// The campaign alert emails (src/lib/campaigns/alertMail.ts): one per campaign Tia finished on, drawn from what she
// made, and one per person for the rest.
import assert from "node:assert/strict";
import { test } from "node:test";
import { alertEmail, countWords, digestsOf, madeOf, sentences, worksArgs, type AlertGroup, type AlertRow } from "../src/lib/campaigns/alertMail.ts";
import { noteWords } from "../src/lib/campaigns/note.ts";
import { samples } from "../scripts/alert-previews.ts";

const BASE = "https://app.tryclaritia.com/";
const [ANA, PLAN, PLAN2, T1, WS] = ["1", "3", "4", "5", "6"].map((d) => `${d.repeat(8)}-${d.repeat(4)}-4${d.repeat(3)}-8${d.repeat(3)}-${d.repeat(12)}`) as [string, string, string, string, string];
const draw = (name: string) => {
  const { works, ...d } = samples[name]!;
  return alertEmail(d, BASE, works);
};
const review = (plan: string, title: string): AlertRow => ({ kind: "review", title, href: `/campaigns/${plan}/task/${T1}`, plan: { id: plan, name: `Campaign ${plan[0]}` }, task: { status: "review", tia: true, note: "Done", made: [] } });

test("mentions and assignments go in one email per person, from every workspace, with links that open them", () => {
  const groups: AlertGroup[] = [
    { user_id: ANA, workspace_id: "w1", email: "ana@acme.com", alerts: [{ kind: "mention", title: "Launch brief", href: `/campaigns/${PLAN}` }] },
    { user_id: ANA, workspace_id: "w2", email: "ana@acme.com", alerts: [{ kind: "assigned", title: "Book <the> room", href: `/campaigns/${PLAN}/task/${T1}` }] },
    { user_id: "x", workspace_id: "w1", email: "", alerts: [{ kind: "mention", title: "No address", href: "" }] },
  ];
  const ds = digestsOf(groups);
  assert.equal(ds.length, 1);
  const m = alertEmail(ds[0]!, BASE);
  assert.equal(m.subject, "2 updates on your campaigns");
  assert.ok(m.html.includes(`href="https://app.tryclaritia.com/campaigns/${PLAN}/task/${T1}"`));
  assert.ok(m.html.includes("Book &lt;the&gt; room"));
  assert.equal(alertEmail({ ...ds[0]!, alerts: [ds[0]!.alerts[1]!] }, "https://x.io").subject, "Assigned to you: Book <the> room");
});

test("each campaign Tia finished on gets its own email, apart from the person's other alerts", () => {
  const ds = digestsOf([{ user_id: ANA, workspace_id: WS, email: "ana@acme.com", alerts: [review(PLAN, "A"), review(PLAN2, "B"), review(PLAN, "C"), { kind: "assigned", title: "D", href: "" }] }]);
  assert.deepEqual(ds.map((d) => [d.plan?.id ?? null, d.alerts.map((a) => a.title)]), [[PLAN, ["A", "C"]], [PLAN2, ["B"]], [null, ["D"]]]);
});

test("an alert from before the update, with no campaign on it, still sends", () => {
  const [d] = digestsOf([{ user_id: ANA, workspace_id: WS, email: "ana@acme.com", alerts: [{ kind: "review", title: "Write the invite", href: "/campaigns/x" }] }]);
  assert.equal(alertEmail(d!, BASE).subject, "Completed by Tia, ready for review: Write the invite");
});

test("the email says what was made, shows it in the team's brand, and links each piece", () => {
  const m = draw("01-campaign");
  assert.equal(m.subject, "Ready for review: three emails, a form and a social post for Spring product webinar");
  for (const x of ["Your place at the webinar is confirmed", "#3450d1", "events-sponsor-inquiry-welcome.jpg", "Form, 4 questions", "Email, Tue, Mar 2, 10:00", "/email/tia.png", "Please check the speaker&#39;s title"]) assert.ok(m.html.includes(x), x);
  // Her own list of what she made and her markdown don't show.
  assert.doesNotMatch(m.html, /Made: |\*\*/);
  assert.match(draw("02-form").html, /Save your place[\s\S]*Work email[\s\S]*Company[\s\S]*Sign up/);
  assert.match(draw("03-with-input").html, /Needs your input[\s\S]*Confirm the speaker/);
  assert.equal(draw("04-input-only").subject, "Your input needed: Spring product webinar");
});

test("every email has one button, a text copy, no question in its titles and nothing left over", () => {
  for (const name of Object.keys(samples)) {
    const m = draw(name);
    assert.equal((m.html.match(/bgcolor="#333333"/g) ?? []).length, 1, name);
    assert.doesNotMatch(m.html + m.text + m.subject, /undefined|NaN|null|\{\{|·|gradient/, name);
    assert.doesNotMatch(m.subject + (/<h1[^>]*>([^<]*)/.exec(m.html)?.[1] ?? ""), /\?/, name);
    assert.ok(m.text.includes("https://app.tryclaritia.com/campaigns"), name);
  }
});

test("with no pictures, or with broken ones, the email still goes", () => {
  const { works, ...d } = samples["01-campaign"]!;
  assert.match(alertEmail(d, BASE, null).html, /Webinar sign-up/);
  const broken = { ...works!, timezone: "Nowhere/Else", emails: works!.emails.map((e) => ({ ...e, doc: "x", preheader: null })), forms: works!.forms.map((f) => ({ ...f, draft: { steps: [null, { fields: "x" }] } })), kits: [{ id: "k", tokens: { buttonBg: '"><script>' }, logo_url: null }] };
  const m = alertEmail(d, BASE, broken);
  assert.doesNotMatch(m.html, /<script/);
  assert.match(m.html, /Mar 2, 3:00\sPM UTC/);
});

test("a calendar piece for an email she also made shows once, and only real work is counted", () => {
  const { works, ...d } = samples["02-form"]!;
  const task = d.alerts[0]!.task!;
  const piece = { ...works!.items[0]!, ref: works!.forms[0]!.id };
  const made = [...task.made, { kind: "Form", name: "Webinar sign-up", href: `/campaigns/${d.plan!.id}/piece/${piece.id}` }, { kind: "Campaign", name: "x", href: `/campaigns/${d.plan!.id}` }];
  const twice = { ...d, alerts: [{ ...d.alerts[0]!, task: { ...task, made } }] };
  assert.equal(madeOf(twice.alerts).length, 2);
  assert.deepEqual(worksArgs(twice).p_items, [piece.id]);
  assert.match(alertEmail(twice, BASE, { ...works!, items: [piece] }).subject, /: a form for /);
});

test("the words", () => {
  assert.equal(countWords(["Email"]), "An email");
  assert.equal(countWords(["Email", "Email", "Form", "Other"]), "Two emails, a form and another piece");
  assert.equal(countWords([]), "");
  assert.equal(noteWords("See [the form](https://a.b/c) at https://x.y/z\n- **One**\nMade: Form x"), "See the form at\nOne");
  assert.equal(sentences("One. Two two two.", 8), "One.");
});
