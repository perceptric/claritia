// Wave 7 (docs/b2b-forms.md): 98 forms B2B teams win customers with. Each ends on the team's own calendar, comes with
// its follow-up email as a draft, wears a quiet style, and every calculator gives the right answer.
import assert from "node:assert/strict";
import { test } from "node:test";
import { templateById, templateTheme, TEMPLATES } from "../src/lib/forms/gallery/catalog.ts";
import { templateForm } from "../src/lib/forms/gallery/convert.ts";
import { kindOf } from "../src/lib/forms/gallery/kinds.ts";
import { kitWorkflows } from "../src/lib/forms/gallery/kit.ts";
import { nextStep } from "../src/lib/forms/gallery/nextStep.ts";
import { WAVE7 } from "../src/lib/forms/gallery/templates/jobKit.ts";
import { themeById } from "../src/lib/forms/gallery/themes.ts";
import { allFields, checkForm, withCalcs, type Form } from "../src/lib/forms/schema.ts";
import { formToPage } from "../src/lib/studio/fromForm.ts";
import { templateParts } from "../src/lib/forms/gallery/convert.ts";

const NEW = TEMPLATES.filter((t) => t.added === WAVE7);
const formOf = (id: string): Form => {
  const r = checkForm(templateForm(templateById(id)!));
  assert.ok("form" in r, "errors" in r ? r.errors.join("; ") : "");
  return (r as { form: Form }).form;
};
const run = (id: string, by: Record<string, unknown>) => {
  const form = formOf(id);
  const fields = allFields(form);
  const at = (k: string) => fields.find((f) => f.key.replace(/^q\./, "") === k) ?? assert.fail(`${id} has no ${k}`);
  const out = withCalcs(form, Object.fromEntries(Object.entries(by).map(([k, v]) => [at(k).id, v])));
  return (key: string) => out[at(key).id];
};

test("98 forms: 35 for software, 26 for agencies, 19 for consulting, 18 for IT", () => {
  const n = (i: string) => NEW.filter((t) => t.industry === i).length;
  assert.deepEqual([NEW.length, n("saas"), n("agency"), n("consulting"), n("it")], [98, 35, 26, 19, 18]);
});

test("the special forms are used: at least nine kinds, and no kind takes over", () => {
  const kinds = new Map<string, number>();
  for (const t of NEW) kinds.set(kindOf(t), (kinds.get(kindOf(t)) ?? 0) + 1);
  assert.ok(kinds.size >= 9, [...kinds].join(" "));
  assert.ok((kinds.get("classic") ?? 0) <= 20, `${kinds.get("classic")} classic`);
});

/** The four quiet styles drawn for them: white, hairlines and one dark color each. */
const QUIET = ["corporate", "graphite", "advisory", "slate"];
test("every one wears one of the four quiet styles, and all four are worn", () => {
  for (const t of NEW) assert.ok(QUIET.includes(t.theme ?? "") && templateTheme(t) === t.theme, `${t.id} in ${t.theme}`);
  assert.equal(new Set(NEW.map((t) => t.theme)).size, 4);
  // A dark color each, never a bright one: at most 45% of the way from gray to its purest, and dark enough for white words.
  for (const id of QUIET) {
    const c = [1, 3, 5].map((i) => parseInt(themeById(id).accent.slice(i, i + 2), 16));
    assert.ok(Math.max(...c) <= 112 && Math.max(...c) - Math.min(...c) <= 80, `${id} is a quiet color`);
  }
});

test("the words are a company's own: no first person buttons, short intros, results in one line", () => {
  for (const t of NEW) {
    assert.ok(!/\b(my|me)\b/i.test(t.schema.submit), `${t.id}: ${t.schema.submit}`);
    assert.ok((t.schema.intro ?? "").length <= 80, `${t.id}: ${t.schema.intro}`);
    assert.ok((t.schema.end.title ?? "").length <= 40 && (t.schema.end.text ?? "").length <= 95, `${t.id}: ${t.schema.end.text}`);
    for (const p of t.schema.pages) for (const f of p.fields) assert.ok(f.label.length <= 50 && !f.label.endsWith("?"), `${t.id}: ${f.label}`);
  }
});

/** Buying steps that aren't a talk: they're answered in writing. */
const WRITTEN = new Set(["saas.pay-by-invoice-request", "saas.procurement-questions", "saas.current-contract-end-date"]);
test("each ends on a calendar button and comes with its follow-up as a draft", () => {
  for (const t of NEW) {
    if (!WRITTEN.has(t.id)) {
      assert.match(nextStep(t) ?? "", /^Book a (time|demo)$/, t.id);
      const { form, shape } = templateParts(t);
      const r = checkForm(form) as { form: Form };
      assert.match(formToPage(r.form, shape).html, /data-cl-cta>Book a (time|demo)</, t.id);
    }
    if (t.id !== "saas.pay-by-invoice-request" && t.id !== "saas.procurement-questions") assert.ok(kitWorkflows(t).length, `${t.id} has a follow-up`);
    assert.ok(allFields(formOf(t.id)).find((f) => f.key === "email")?.required, `${t.id} asks for the email`);
  }
  assert.equal(nextStep(templateById("saas.demo-for-a-buying-committee")!), "Book a demo");
});

test("software calculators give the right answer", () => {
  // 15 minutes, 10 times a week, 8 people, half of it gone: 10 hours a week, 43 a month, at $50.
  const h = run("saas.hours-saved-calculator", { mins: 15, times: 10, people: 8, share: 50, cost: 50 });
  assert.deepEqual([h("hours"), h("total")], [43, 25800]);
  // 1,000 records a week at 3 minutes, 5% wrong and 20 minutes to fix: 4 minutes each, 3,467 hours.
  const d = run("saas.manual-data-entry-cost-calculator", { records: 1000, mins: 3, wrong: 5, fix: 20, cost: 30 });
  assert.deepEqual([d("hours"), d("total")], [3467, 104010]);
  // Boxes left empty count as nothing.
  const s = run("saas.software-stack-cost-calculator", { crm: 500, mail: 100, people: 10 });
  assert.deepEqual([s("year"), s("each")], [7200, 720]);
  const b = run("saas.build-or-buy-calculator", { devs: 2, pay: 10000, months: 6, keep: 20, buy: 30000 });
  assert.deepEqual([b("build"), b("bought"), b("total")], [192000, 90000, 102000]);
  assert.equal(run("saas.build-or-buy-calculator", { devs: 1, pay: 5000, months: 1, keep: 5, buy: 195000 })("total"), 0, "never a saving below zero");
  assert.equal(run("saas.annual-billing-savings-calculator", { price: "Team, $29 per seat", seats: 10 })("total"), 580);
  // 30,000 contacts on Growth: 5,000 over, $4 for each thousand. No growth, no change.
  const u = run("saas.usage-bill-estimator", { base: "Growth, $149 with 25,000 contacts", contacts: 30000, grow: 0 });
  assert.deepEqual([u("room"), u("bill"), u("later")], [25000, 169, 169]);
  const t = run("saas.support-ticket-savings-calculator", { tickets: 1000, mins: 12, cost: 25, share: 30 });
  assert.deepEqual([t("hours"), t("total")], [60, 18000]);
  // 1,000 customers losing 5% a month is 460 in a year; at 3% it's 306.
  const c = run("saas.customer-churn-cost-calculator", { customers: 1000, price: 100, churn: 5, goal: 3 });
  assert.deepEqual([c("lost"), c("gone"), c("total")], [460, 552000, 184800]);
  assert.equal(run("saas.customer-churn-cost-calculator", { customers: 1000, price: 100, churn: 2, goal: 5 })("total"), 0, "a goal above today's rate saves nothing");
  const x = run("saas.unused-license-calculator", { paid: 120, active: 85, price: 30 });
  assert.deepEqual([x("idle"), x("total")], [35, 12600]);
  // 10, 18 and 25% by size, from the larger of today and next year.
  for (const [now, later, off, total] of [[40, 40, 0, 960], [40, 50, 10, 864], [200, 100, 18, 3936], [100, 500, 25, 1800]]) {
    const v = run("saas.volume-discount-request", { now, later, price: "Team, $24 per seat" });
    assert.deepEqual([v("off"), v("total")], [off, total], `${now} to ${later}`);
  }
});

test("agency calculators give the right answer", () => {
  assert.equal(run("agency.retainer-cost-calculator", { hours: 40, rate: "Specialists, $110 per hour", channels: ["Paid search", "SEO"], term: "12 months, 10% discount" })("total"), 4950);
  assert.equal(run("agency.retainer-cost-calculator", { hours: 40, rate: "Specialists, $110 per hour", term: "Month to month" })("total"), 4400, "no channels is fine");
  const v = run("agency.video-production-cost-calculator", { mins: 2, days: 1, crew: "Small crew, $2,400 per day", anim: "Titles and captions", cuts: 3 });
  assert.deepEqual([v("shoot"), v("post"), v("total")], [2400, 2760, 5160]);
  assert.equal(run("agency.brand-identity-cost-calculator", { size: "Up to 50 employees", parts: ["Brand guidelines", "Stationery"], rounds: 3, mark: "Completed" })("total"), 9400);
  const w = run("agency.content-writing-cost-calculator", { pieces: 4, length: "About 1,500 words", depth: "Desk research", speed: "Two weeks" });
  assert.deepEqual([w("each"), w("total")], [525, 2100]);
  const l = run("agency.cost-per-lead-calculator", { spend: 5000, clicks: 2000, rate: 5, good: 40 });
  assert.deepEqual([l("leads"), l("cpl"), l("total")], [100, 50, 125]);
  const g = run("agency.ad-spend-for-a-lead-goal-calculator", { goal: 100, cpc: 3.5, rate: 4 });
  assert.deepEqual([g("clicks"), g("total"), g("daily")], [2500, 8750, 292]);
  const h = run("agency.agency-or-in-house-calculator", { hires: 2, salary: 80000, extra: 25, fee: 10000 });
  assert.deepEqual([h("team"), h("agency"), h("total")], [200000, 120000, 80000]);
  const p = run("agency.podcast-production-quote", { eps: 4, len: 60, edit: "Audio cleanup", extras: ["Show notes"] });
  assert.deepEqual([p("each"), p("total")], [210, 840]);
  assert.equal(run("agency.conversion-review-request", { visits: 20000, rate: 2, value: 50 })("total"), 10000);
});

test("consulting calculators give the right answer", () => {
  const f = run("consulting.consulting-fee-calculator", { weeks: 6, days: 2, team: "One consultant, $1,400 per day", trips: 2, travel: "Domestic" });
  assert.deepEqual([f("fee"), f("total")], [16800, 18100]);
  // $60,000 for $10,000 a month after 3 months, a fifth of it at risk: $8,000, paid back in month 11.
  const p = run("consulting.project-payback-calculator", { cost: 60000, gain: 10000, wait: 3, risk: 20 });
  assert.deepEqual([p("safe"), p("months"), p("total")], [8000, 11, 204000]);
  const b = run("consulting.cost-of-a-bad-hire-calculator", { salary: 60000, months: 6, lost: 50, hours: 10 });
  assert.deepEqual([b("wasted"), b("manager"), b("total")], [15000, 4500, 19500]);
  const m = run("consulting.meeting-cost-calculator", { people: 8, mins: 60, times: 4, cost: 50 });
  assert.deepEqual([m("each"), m("hours"), m("total")], [400, 384, 19200]);
});

test("IT calculators give the right answer", () => {
  const d = run("it.downtime-cost-calculator", { people: 50, cost: 40, stop: 50, sales: 1000, hours: 4, times: 2 });
  assert.deepEqual([d("hour"), d("each"), d("total")], [2000, 8000, 16000]);
  const o = run("it.in-house-or-outsourced-it-calculator", { staff: 1, salary: 80000, extra: 25, tools: 5000, users: 50, fee: "Business hours, $95 per user" });
  assert.deepEqual([o("inside"), o("outside"), o("total")], [105000, 57000, 48000]);
  const c = run("it.cloud-cost-estimator", { servers: 4, size: "Medium, $140 per month", store: 1000, traffic: 500, copies: "Daily, 30-day retention", commit: "None" });
  assert.deepEqual([c("base"), c("total")], [640, 781]);
  const r = run("it.device-replacement-budget-calculator", { laptops: 40, desktops: 10, lap: 1200, desk: 900, life: 4, late: 5 });
  assert.deepEqual([r("count"), r("total"), r("catch")], [13, 14250, 6000]);
  const k = run("it.backup-cost-calculator", { data: 2000, grow: 50, places: "Two", keep: "1 year", speed: "Within one day" });
  assert.deepEqual([k("total"), k("later")], [372, 468]);
});

test("a scorecard's results cover every score, with a gap to the top band that good answers reach", () => {
  for (const t of NEW.filter((x) => x.schema.end.score)) {
    const top = t.schema.pages.flatMap((p) => p.fields).reduce((n, f) => n + (f.points ? Math.max(...f.points) : 0), 0);
    const bands = t.schema.end.score!.map((b) => b.min);
    assert.equal(Math.min(...bands), 0, t.id);
    assert.ok(Math.max(...bands) <= top * 0.85 && Math.max(...bands) >= top * 0.55, `${t.id}: ${bands} of ${top}`);
  }
});
