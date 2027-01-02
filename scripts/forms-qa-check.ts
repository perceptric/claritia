// The daily form check in a real browser against the real database (docs/form-builder.md Part 10). A small server
// stands in for the app: the hosted form page, the form script and the public routes (the same acceptFill the app
// runs). Deliveries are sent by the same deliver code the intel worker runs, against fake receivers. Cases: a
// two-step form with a webhook passes every step; a form whose Slack hook was removed fails with the reason; the
// check's fills are tests and never count as leads. Then the same for forms as visitors get them, Studio pages: in
// pages, one question at a time, every kind of question, an end on another site, a slow script, a send that has to be
// tried again, and pages that really are broken, which must fail.
//   PG_URL=… CHROMIUM_PATH=… node scripts/forms-qa-check.ts

import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import pg from "pg";
import type { SupabaseClient } from "@supabase/supabase-js";
import { buildExtras, buildForms } from "./build-forms.mts";
import { checkForm, type Form } from "../src/lib/forms/schema.ts";
import { studioPublic } from "../src/lib/studio/liveForm.ts";
import { servedForm } from "../src/lib/studio/guard.ts";
import { DEFAULT_BRAND_CSS } from "../src/lib/studio/brandDefault.ts";
import { pageForm } from "../src/lib/studio/page.ts";
import { acceptFill, qaOk, type Incoming } from "../src/lib/forms/submit.ts";
import { allRegions, usesRegions } from "../src/lib/forms/regions.ts";
import { TEMPLATES } from "../src/lib/forms/templates.ts";
import { seal } from "../src/lib/seal.ts";
import type { Job } from "../src/lib/jobs.ts";
import { pgRpc } from "../worker-intel/rpc.ts";
import { deliverOnce } from "../worker-intel/jobs/deliver.ts";
import { ctxFor } from "../worker-intel/jobs/ctx.ts";
import { handleFormQa } from "../worker/formQa.ts";

process.env.SECRETS_KEY ||= "test-secrets-key-that-is-long-enough-1234";
const url = process.env.PG_URL;
if (!url) throw new Error("PG_URL is not set");
const pool = new pg.Pool({ connectionString: url, max: 6 });
const q = async (sql: string, p: unknown[] = []) => (await pool.query(sql, p)).rows;
const rpc = pgRpc(pool);
const failures: string[] = [];
const check = (ok: boolean, what: string) => {
  if (!ok) failures.push(what);
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
};

const WS = crypto.randomUUID();
const USER = crypto.randomUUID();
await q(`insert into workspaces (id, name) values ($1, 'forms qa check')`, [WS]);
// Slack destinations are on Starter and up (171_plan_locks.sql).
await q(`insert into workspace_billing (workspace_id, plan) values ($1, 'starter') on conflict (workspace_id) do update set plan = 'starter'`, [WS]);
await q(`insert into auth.users (id, email) values ($1, 'qa-check@t.io')`, [USER]);
await q(`insert into workspace_members (workspace_id, user_id, role) values ($1, $2, 'owner')`, [WS, USER]);
await q(`insert into team_domains (workspace_id, own_domains) values ($1, '{acme.com}') on conflict (workspace_id) do update set own_domains = excluded.own_domains`, [WS]);

async function live(template: string, dest: { kind: "webhook" | "slack"; url: string; name: string }, change?: (f: Form) => void) {
  const body = TEMPLATES.find((t) => t.key === template)!.form();
  change?.(body);
  return publish(template, body, dest);
}
async function publish(name: string, body: unknown, dest: { kind: "webhook" | "slack"; url: string; name: string }) {
  const r = checkForm(body);
  if ("errors" in r) throw new Error(r.errors.join(" "));
  const id = (await q(`insert into forms (workspace_id, name, draft) values ($1, $2, $3) returning id`, [WS, name, r.form]))[0].id as string;
  await q(`select form_publish($1, $2, $3)`, [id, USER, r.form]);
  await q(`select form_destination_save($1, $2, null, $3, null, $4, '{}', 'upsert', $5)`, [USER, id, dest.kind, dest.name, seal(JSON.stringify({ url: dest.url, secret: "s" }))]);
  return id;
}
const good = await live("event", { kind: "webhook", url: "https://hooks.acme.com/in", name: "CRM webhook" });
const broken = await live("partner", { kind: "slack", url: "https://hooks.slack.com/services/T/B/gone", name: "Slack" });
// Picks in a shuffled order, a dropdown with scores and a calc: the check picks by label and leaves the calc alone.
const shuffled = await live("demo", { kind: "webhook", url: "https://hooks.acme.com/in", name: "CRM webhook" }, (f) => {
  for (const x of f.steps[0].fields) if (x.type === "choice") x.shuffle = true;
});
const priced = await live("quote", { kind: "webhook", url: "https://hooks.acme.com/in", name: "CRM webhook" });

// Studio pages, as visitors get every form today (/api/forms/<id>: studioPublic, then servedForm).
const studio = new Set<string>();
const hook = { kind: "webhook" as const, url: "https://hooks.acme.com/in", name: "CRM webhook" };
const asPage = async (id: string) => (studio.add(id), id);
const page = async (name: string, html: string, after: { kind: "thanks" | "page"; url?: string } = { kind: "thanks" }) => asPage(await publish(name, pageForm({ html, css: "", brand: DEFAULT_BRAND_CSS, after, title: name }).form, hook));
const q1 = (label: string, input: string) => `<div class="q"><label class="label">${label} ${input}</label></div>`;
const EMAIL = `<div class="q"><label class="label" for="em">Email</label><input class="field" id="em" name="email" type="email" required data-cl-save="email"><p class="error" data-cl-error-for="email"></p></div>`;
const block = (type: string, attrs = "") => `<div class="q"><div data-cl-field="${type}" data-cl-name="b_${type}" data-cl-label="A ${type}" data-cl-required ${attrs}></div></div>`;
const LIST = `data-cl-options="a::Apples|b::Bread"`;
const GRID = `data-cl-rows="r1::Speed|r2::Price" data-cl-cols="c1::Good|c2::Bad"`;
const THANKS = `<section data-cl-thanks hidden><h2 class="heading">Thank you</h2></section>`;
const SEND = `<div class="nav"><button class="btn" type="submit">Send</button></div>`;
const wrap = (form: string, attrs = "", cover = "") => `<div class="page">${cover}<form id="form"${attrs}>${form}</form>${THANKS}</div>`;
const COVER = `<section data-cl-cover><h1 class="heading">Hello</h1><button class="btn" type="button" data-cl-start>Start</button></section>`;
const RADIOS = `<fieldset class="q"><legend class="label">Plan</legend><label class="choice"><input type="radio" name="plan" value="small" required> Small</label><label class="choice"><input type="radio" name="plan" value="big"> Big</label></fieldset>`;
const DROP = `<div class="q"><label class="label" for="sz">Size</label><select class="field" id="sz" name="size" required><option value="">Choose one</option><option value="1-10">1-10</option><option value="11-100">11-100</option></select></div>`;

const studios: [string, string][] = [];
for (const t of ["event", "partner", "demo", "quote"]) studios.push([`the ${t} template`, await asPage(await live(t, hook))]);
studios.push(
  // The second page shows only for "big", which the check doesn't pick; the third always does.
  ["pages with one skipped by an answer", await page("Pages", wrap(`<section data-cl-step>${RADIOS}${DROP}<div class="nav"><button type="button" data-cl-next>Next</button></div></section><section data-cl-step data-cl-show-if="plan == 'big'">${q1("Team", `<input name="team" required>`)}<div class="nav"><button type="button" data-cl-back>Back</button><button type="button" data-cl-next>Next</button></div></section><section data-cl-step>${EMAIL}<div class="nav"><button type="button" data-cl-back>Back</button><button type="submit">Send</button></div></section>`, "", COVER))],
  ["one question at a time", await page("One", wrap(`${RADIOS}${RADIOS.replaceAll('"plan"', '"pace"').replace("Plan", "Pace")}${DROP}${EMAIL}${SEND}`, " data-cl-one", COVER))],
  ["an email with a code to type", await page("Code", wrap(`${EMAIL.replace("data-cl-save", "data-cl-verify data-cl-save")}${SEND}`))],
  ["an end on another site", await page("Away", wrap(`${EMAIL}${SEND}`), { kind: "page", url: "https://acme.com/thanks" })],
  ["limits on what can be typed", await page("Limits", wrap(`${q1("Guests", `<input name="guests" type="number" min="20" max="90" required>`)}${q1("Seats", `<input name="seats" type="number" max="4" required>`)}${q1("Code name", `<input name="nick" maxlength="8" required>`)}${q1("Story", `<textarea name="story" minlength="60" required></textarea>`)}${EMAIL}${SEND}`))],
  ["choices drawn over hidden boxes", await page("Cards", wrap(`<style>.choice input{position:absolute;width:0;height:0;opacity:0}</style>${RADIOS}<label class="check"><input type="checkbox" name="agree" required style="display:none"> I agree to the terms</label>${EMAIL}${SEND}`))],
);
const KINDS: [string, string?][] = [["phone"], ["address"], ["date"], ["birth"], ["time"], ["daterange"], ["rating"], ["rating", `data-cl-style="faces"`], ["rating", `data-cl-style="numbers" data-cl-scale="10"`], ["country"], ["grid", GRID], ["ranking", LIST], ["list", LIST], ["list", `data-cl-multi ${LIST}`], ["list", `data-cl-multi data-cl-tiles ${LIST}`], ["group", `data-cl-fields="Name::text|Kind::choice::x;y"`], ["sum", LIST], ["range", `data-cl-min="5" data-cl-max="50"`], ["table", GRID], ["slots", GRID], ["products", `${LIST} data-cl-prices="5|3"`], ["amount", `data-cl-amounts="10|25"`], ["duration"], ["rich"], ["draw"], ["signature"], ["file"]];
studios.push(["every kind of question", await page("Kinds", wrap(`${KINDS.map(([k, a], i) => block(k, a).replace(`b_${k}`, `b_${k}${i}`)).join("")}${EMAIL}${SEND}`))]);
const hiccup = await page("Hiccup", wrap(`${EMAIL}${SEND}`));
const slow = await page("Slow", wrap(`${DROP}${EMAIL}${SEND}`));
studios.push(["a send that has to be tried again", hiccup], ["a slow second script", slow]);
// Broken for a visitor: the button that should move on isn't there, and a server that refuses the send.
const stuck = await page("Stuck", wrap(`<section data-cl-step>${EMAIL}</section><section data-cl-step>${q1("Name", `<input name="name" required>`)}${SEND}</section>`));
const refused = await page("Refused", wrap(`${EMAIL}${SEND}`));
// A recording can't be made without a microphone: no check in place of one that always fails.
const voice = await page("Voice", wrap(`${block("record")}${EMAIL}${SEND}`));
let tries = 0;

// The receivers: the webhook answers 200; the removed Slack hook answers 404 no_service.
const received: string[] = [];
const fetcher: typeof fetch = async (input) => {
  const u = String(input);
  if (u.includes("hooks.slack.com")) return new Response("no_service", { status: 404 });
  received.push(u);
  return new Response("ok");
};
// The intel worker's part: send queued deliveries every 300 ms.
let sending = true;
const sender = (async () => {
  while (sending) {
    for (const r of await q(`select id from deliveries where workspace_id = $1 and status in ('queued', 'retrying')`, [WS]))
      await deliverOnce(rpc, { run: { rpc, clean: (w) => ctxFor(pool, w), sleep: async () => {} }, fetcher, resolve: (async () => [{ address: "93.184.216.34", family: 4 }]) as never }, r.id, false).catch(() => undefined);
    await new Promise((r) => setTimeout(r, 300));
  }
})();

const x1Js = await buildExtras();
const code = Buffer.from(await buildForms(x1Js));
async function handle(req: IncomingMessage, res: ServerResponse) {
  const u = new URL(req.url!, "http://localhost");
  const send = (status: number, body: unknown) => res.writeHead(status, { "content-type": "application/json", "access-control-allow-origin": "*" }).end(JSON.stringify(body));
  if (u.pathname === "/forms/v1.js") return void res.writeHead(200, { "content-type": "text/javascript" }).end(code);
  if (u.pathname === "/forms/x1.js" && req.headers.referer?.includes(slow)) await new Promise((r) => setTimeout(r, 2500));
  if (u.pathname === "/forms/x1.js") return void res.writeHead(200, { "content-type": "text/javascript" }).end(x1Js);
  const page = /^\/f\/([0-9a-f-]{36})$/.exec(u.pathname);
  if (page) return void res.writeHead(200, { "content-type": "text/html" }).end(`<!doctype html><title>Form</title><main><claritia-form form-id="${page[1]}"></claritia-form></main><script src="/forms/v1.js"></script>`);
  const m = /^\/api\/forms\/([0-9a-f-]{36})(\/submit|\/upload)?$/.exec(u.pathname);
  if (!m) return void res.writeHead(404).end();
  const f0 = (await q(`select form_public($1) as f`, [m[1]]))[0].f;
  const f = studio.has(m[1]) ? studioPublic(f0) : f0;
  if (m[2] === "/upload") {
    req.resume();
    const field = f.body.steps[0].fields.find((x: { type: string }) => x.type === "file" || x.type === "signature");
    const up = (await q(`select form_upload_add($1, $2, $3, 'test.pdf', 'application/pdf', 10) as id`, [m[1], field.id, `${WS}/${m[1]}/${crypto.randomUUID()}`]))[0].id;
    return send(200, { token: `up_${up}:test.pdf` });
  }
  if (!m[2]) return send(200, { ...f, body: servedForm(f.body), older: undefined, codes: { email: true }, workspace_id: undefined, strict: true, ...(usesRegions(f.body) ? { regions: allRegions() } : {}) });
  let body = "";
  for await (const ch of req) body += ch;
  const raw = JSON.parse(body) as Incoming;
  if (m[1] === hiccup && !tries++) return send(503, { error: "Try again in a moment." });
  if (m[1] === refused) return send(410, { error: "This form isn't accepting submissions." });
  const r = await acceptFill(rpc, f, raw, await ctxFor(pool, WS), { test: qaOk(m[1], raw.qa, process.env.SECRETS_KEY) });
  return send(r.status, r.body);
}
const server = createServer((req, res) => void handle(req, res).catch(() => res.writeHead(500).end()));
await new Promise<void>((r) => server.listen(0, r));
const appUrl = `http://localhost:${(server.address() as { port: number }).port}`;
const sb = { rpc } as unknown as SupabaseClient;
const job = (form: string) => ({ id: crypto.randomUUID(), workspace_id: WS, kind: "form_qa", key: form, payload: { form_id: form }, attempts: 1, max_attempts: 2 }) as Job;
const opts = { appUrl, secret: process.env.SECRETS_KEY!, chromiumPath: process.env.CHROMIUM_PATH, deliverMs: 10_000, pollMs: 300, actMs: 6000 };

try {
  check((await handleFormQa(sb, job(good), opts)) === "passed", "a two-step form with a webhook passes the check");
  const c = (await q(`select status, steps, submission_id from form_checks where form_id = $1`, [good]))[0];
  check(JSON.stringify(c.steps.map((s: { name: string; ok: boolean }) => [s.name, s.ok])) === JSON.stringify([["The form loads", true], ["The submission is accepted", true], ["The submission reached Claritia", true], ["Sent to CRM webhook", true]]), "the check keeps each step");
  const s = (await q(`select test, "values" from submissions where id = $1`, [c.submission_id]))[0];
  check(s?.test === true && String(s.values.email).startsWith("qa+") && String(s.values.email).endsWith("@acme.com"), "the check's fill is a test from the workspace's own domain");
  check(received.length === 1, "the destination got the check's fill once");

  check((await handleFormQa(sb, job(broken), opts)) === "failed", "a form whose Slack hook was removed fails the check");
  const b = (await q(`select status, error, steps from form_checks where form_id = $1`, [broken]))[0];
  check(b.status === "failed" && /removed/.test(b.error), `the failure says why (${b.error})`);
  check(b.steps.find((x: { name: string }) => x.name === "The submission is accepted")?.ok === true, "the listbox and website fields were filled like a visitor would");
  check((await handleFormQa(sb, job(shuffled), opts)) === "passed", "shuffled picks are selected by their label");
  check((await handleFormQa(sb, job(priced), opts)) === "passed", "a form with a calc and a priced dropdown passes the check");
  const pv = (await q(`select "values" from submissions where form_id = $1 and test`, [priced]))[0]?.values ?? {};
  check(typeof pv["q.estimate"] === "number" && pv["q.estimate"] > 0, `the check's fill has the server's total (${pv["q.estimate"]})`);

  // As visitors get them, four at a time.
  const left = [...studios];
  await Promise.all([1, 2, 3, 4].map(async () => {
    for (let s = left.shift(); s; s = left.shift()) {
      const got = await handleFormQa(sb, job(s[1]), opts);
      const row = (await q(`select error from form_checks where form_id = $1`, [s[1]]))[0];
      check(got === "passed", `a Studio page passes the check: ${s[0]}${row?.error ? ` (${row.error})` : ""}`);
    }
  }));
  const kinds = (await q(`select "values" from submissions s join forms f on f.id = s.form_id where f.name = 'Kinds' and s.test`))[0]?.values ?? {};
  check(Object.keys(kinds).length >= KINDS.length + 1, `every kind of question was answered (${Object.keys(kinds).length} of ${KINDS.length + 1})`);
  for (const [id, why] of [[stuck, /no button/], [refused, /isn't accepting/]] as const) {
    check((await handleFormQa(sb, job(id), opts)) === "failed", "a Studio page that's broken for a visitor fails the check");
    const e = (await q(`select error from form_checks where form_id = $1`, [id]))[0]?.error ?? "";
    check(why.test(e), `the failure says why (${e})`);
  }
  check((await handleFormQa(sb, job(voice), opts)) === "skipped", "a form that needs a recording isn't checked");

  const c2 = await pool.connect();
  let list: { id: string; fills: number; check: string }[];
  try {
    await c2.query(`select set_config('request.jwt.claim.sub', $1, false)`, [USER]);
    list = (await c2.query(`select forms_list($1) as l`, [WS])).rows[0].l;
    await c2.query(`select set_config('request.jwt.claim.sub', '', false)`);
  } finally {
    c2.release();
  }
  check(list.length === 4 + studios.length + 3 && list.every((r) => r.fills === 0) && list.find((r) => r.id === good)?.check === "passed" && list.find((r) => r.id === broken)?.check === "failed" && list.find((r) => r.id === priced)?.check === "passed", "check submissions never count as leads, and the list shows each form's last check");

  await q(`update forms set status = 'paused' where id = $1`, [good]);
  check((await handleFormQa(sb, job(good), opts)) === "skipped", "a paused form isn't checked");
} finally {
  sending = false;
  await sender;
  server.close();
  await pool.end();
}
if (failures.length) {
  console.error(`${failures.length} form QA check(s) failed`);
  process.exit(1);
}
console.log("All form QA checks passed");
