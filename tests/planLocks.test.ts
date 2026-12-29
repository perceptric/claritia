// Plan locks (docs/pricing.md Part 4; src/lib/plans.ts, src/lib/planGate.ts, 171_plan_locks.sql): which plan each
// feature is on, the one line that says so (the same words in the app and the database), the plan read that retries a
// hiccup and lets the work through when it can't tell, links and polls that close on a lower plan, deliveries that
// skip instead of sending, publishing that holds signatures and payments, and routing that drops its rules below Pro,
// on a database that answers slowly or not at all.
import assert from "node:assert/strict";
process.env.SECRETS_KEY ||= "test-secrets-key-that-is-long-enough-1234";
import { readFileSync } from "node:fs";
import { dbWords } from "../src/lib/dbWords.ts";
import { test } from "node:test";
import { CATALOG } from "../src/lib/sources/catalog.ts";
import { sendDelivery, type Taken } from "../src/lib/delivery/send.ts";
import { seal } from "../src/lib/seal.ts";
import { formFeatures, publishLocks } from "../src/lib/forms/planLocks.ts";
import { checkForm, emptyForm, type Form } from "../src/lib/forms/schema.ts";
import type { Rpc } from "../src/lib/jobs.ts";
import { forgetPlan, lockFor, planCached, planLets, planRefusal, readPlan } from "../src/lib/planGate.ts";
import { allows, CRM_TOOLS, FEATURES, lockLine, planFor, toolFeature, type Feature } from "../src/lib/plans.ts";
import { route, rulesOff } from "../src/lib/router/server.ts";
import { emptyBody, type RouterBody } from "../src/lib/router/types.ts";

const WS = "0192f3a1-0000-7000-8000-000000000001";
const now = () => Promise.resolve();

/** A database whose workspace_plan answers from `script` in turn (an Error throws), then the last one for good. */
function planDb(script: (string | { error: string } | Error)[]) {
  let i = 0;
  const calls: string[] = [];
  const rpc: Rpc = async (fn) => {
    calls.push(fn);
    if (fn !== "workspace_plan") return { data: null, error: { message: `unexpected ${fn}` } };
    const step = script[Math.min(i++, script.length - 1)]!;
    if (step instanceof Error) throw step;
    return typeof step === "string" ? { data: step, error: null } : { data: null, error: { message: step.error } };
  };
  return { rpc, calls: () => calls.length };
}

// Which plan --------------------------------------------------------------------------------------------------------

test("each lock sits on the plan docs/pricing.md names", () => {
  const on = (f: Feature) => FEATURES[f];
  assert.deepEqual([on("signatures"), on("form_payments"), on("crm")], ["growth", "growth", "growth"]);
  assert.equal(on("routing"), "pro");
  assert.equal(on("partial"), "pro", "seeing where people stop is on Pro and up");
  assert.equal(on("salesforce"), "scale");
  for (const f of Object.keys(FEATURES) as Feature[]) {
    assert.equal(allows("trial", f), allows("pro", f), `the trial is Pro: ${f}`);
    assert.equal(allows("free", f), false, `Free has nothing that's locked: ${f}`);
  }
  assert.equal(allows("growth", "crm"), true);
  assert.equal(allows("starter", "crm"), true, "old Starter workspaces are Growth");
  assert.equal(allows("growth", "routing"), false);
  assert.equal(allows("pro", "routing"), true);
  assert.equal(allows("team", "routing"), true, "old Team workspaces keep Pro's features");
  assert.equal(allows("pro", "salesforce"), false);
  assert.equal(allows("scale", "salesforce"), true);
  assert.equal(allows("business", "salesforce"), true, "old Business workspaces are Scale");
  assert.equal(planFor("routing").name, "Pro");
});

test("the line says where the feature is, in plain words", () => {
  assert.equal(lockLine("routing"), "Conditional routing is on Pro and up.");
  assert.equal(lockLine("salesforce"), "Salesforce is on Scale.");
  assert.equal(lockLine("crm"), "CRM sync is on Growth and up.");
});

test("the database says the same line, holds the same plans and names the same CRMs (259_free_plan.sql)", () => {
  const sql = readFileSync(new URL("../supabase/migrations/259_free_plan.sql", import.meta.url), "utf8");
  const rank = { growth: 1, pro: 2, scale: 3 } as const;
  for (const f of ["crm", "signatures", "form_payments", "routing", "salesforce"] as Feature[]) {
    assert.ok([...sql.matchAll(/when '(\w+)' then '([^']+)'/g)].some((m) => m[1] === f && dbWords(m[2]!) === lockLine(f)), `plan_line says ${lockLine(f)}`);
    assert.match(sql, new RegExp(`when '${f}' then ${rank[FEATURES[f] as keyof typeof rank]}\\b`), `plan_feature_rank holds ${f} on ${FEATURES[f]}`);
  }
  const inSql = /p_kind in \(([^)]+)\) then 'crm'/.exec(sql)![1]!.match(/\w+/g)!;
  assert.deepEqual([...inSql].sort(), [...CRM_TOOLS].sort());
  assert.deepEqual(CATALOG.filter((e) => e.group === "crm" && e.kind !== "salesforce").map((e) => e.kind).sort(), [...CRM_TOOLS].sort(), "a CRM added to Apps is added here too");
});

test("only CRMs need a plan", () => {
  assert.equal(toolFeature("hubspot"), "crm");
  assert.equal(toolFeature("salesforce"), "salesforce");
  for (const k of ["google_sheets", "slack", "airtable", "notion", "monday_work", "api", null]) assert.equal(toolFeature(k), null, `${k} is on every plan`);
});

test("a database refusal reads back as its line; other errors don't", () => {
  assert.equal(planRefusal("Signatures are on Growth and up."), "Signatures are on Growth and up.");
  assert.equal(planRefusal("ERROR: Salesforce is on Scale."), "Salesforce is on Scale.");
  assert.equal(planRefusal("duplicate key value violates unique constraint"), null);
  assert.equal(planRefusal(null), null);
});

// Reading the plan ----------------------------------------------------------------------------------------------------

test("flaky: a plan read that times out twice is tried again with growing waits, then holds the line", async () => {
  const waits: number[] = [];
  const db = planDb([{ error: "canceling statement due to statement timeout" }, new Error("fetch failed"), "free"]);
  assert.equal(await readPlan(db.rpc, WS, { wait: async (ms) => void waits.push(ms) }), "free");
  assert.equal(db.calls(), 3);
  assert.deepEqual(waits, [150, 450], "growing waits");
  assert.equal(await lockFor(planDb([{ error: "503 Service Unavailable" }, "free"]).rpc, WS, "signatures", { wait: now }), "Signatures are on Growth and up.");
});

test("flaky: a plan that never comes back lets the work through, and a refusal that isn't a hiccup isn't tried again", async () => {
  const down = planDb([{ error: "connection terminated unexpectedly" }]);
  assert.equal(await readPlan(down.rpc, WS, { wait: now }), null);
  assert.equal(down.calls(), 3, "three tries, then it stops");
  assert.equal(await lockFor(down.rpc, WS, "crm", { wait: now }), null, "unknown lets it run");
  const odd = planDb([{ error: "permission denied for function workspace_plan" }]);
  assert.equal(await readPlan(odd.rpc, WS, { wait: now }), null);
  assert.equal(odd.calls(), 1);
  const before = planDb([{ error: "Could not find the function public.workspace_plan(p_ws) in the schema cache" }]);
  assert.equal(await readPlan(before.rpc, WS, { wait: now }), null, "a database before 120 has no plans: everything stays open");
  assert.equal(planLets(null, "salesforce"), true);
  assert.equal(await lockFor(down.rpc, WS, null), null, "a feature on every plan never reads");
});

test("CRMs: the trial has them, Free doesn't, and Salesforce is on Scale alone", async () => {
  assert.equal(await lockFor(planDb(["trial"]).rpc, WS, "crm"), null);
  assert.equal(await lockFor(planDb(["free"]).rpc, WS, "crm"), "CRM sync is on Growth and up.");
  assert.equal(await lockFor(planDb(["trial"]).rpc, WS, "salesforce"), "Salesforce is on Scale.");
  assert.equal(await lockFor(planDb(["growth"]).rpc, WS, "crm"), null);
});

test("the visitor's path keeps the plan a minute, shares one read, and never keeps a failed one", async () => {
  forgetPlan();
  const db = planDb(["starter"]);
  const [a, b] = await Promise.all([planCached(db.rpc, WS, { now: 1000 }), planCached(db.rpc, WS, { now: 1000 })]);
  assert.deepEqual([a, b, db.calls()], ["starter", "starter", 1]);
  assert.equal(await planCached(db.rpc, WS, { now: 50_000 }), "starter");
  assert.equal(db.calls(), 1);
  await planCached(db.rpc, WS, { now: 70_000 });
  assert.equal(db.calls(), 2, "read again after a minute");
  forgetPlan();
  const flaky = planDb([{ error: "timeout" }, { error: "timeout" }, { error: "timeout" }, "pro"]);
  assert.equal(await planCached(flaky.rpc, WS, { now: 1000, wait: now }), null);
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(await planCached(flaky.rpc, WS, { now: 1001, wait: now }), "pro", "the failed read wasn't kept");
  forgetPlan();
});

// Deliveries -----------------------------------------------------------------------------------------------------------

function taken(kind: Taken["destination"]["kind"]): Taken {
  return {
    delivery: { id: "d1", attempts: 1, external_id: null },
    destination: { id: "x1", workspace_id: WS, kind, source_id: kind === "source" ? "s1" : null, name: kind === "slack" ? "Slack" : "Hook", config: { host: "example.com" }, mode: "upsert" },
    sealed: null,
    submission: { id: "sub1", created_at: "2026-11-19T10:00:00Z", values: { email: "ana@acme.com" }, hidden: {}, test: false, form_version: 1, contact_id: null },
    form: { id: "f1", name: "Demo", body: null },
    contact: null,
  };
}

test("on Free a submission still goes to Slack, one to a CRM is skipped with the line, and the submission itself is never touched", async () => {
  forgetPlan();
  const free = planDb(["free"]);
  const slack = await sendDelivery(taken("slack"), { run: { rpc: free.rpc, clean: async () => ({}) as never }, plan: { wait: now } });
  assert.notEqual(slack.status, "skipped");
  const calls: string[] = [];
  const tool = (plan: string, kind: string): Rpc => async (fn, args) => {
    calls.push(fn);
    if (fn === "workspace_plan") return { data: plan, error: null };
    if (fn === "source_load") return { data: { source: { id: args.p_id, workspace_id: WS, kind, name: kind, status: "active", settings: {}, cursors: {} }, sealed: seal(JSON.stringify({ type: "key", values: { api_key: "k" } })) }, error: null };
    return { data: null, error: { message: `unexpected ${fn}` } };
  };
  assert.deepEqual(await sendDelivery(taken("source"), { run: { rpc: tool("free", "hubspot"), clean: async () => ({}) as never } }), { status: "skipped", reason: "CRM sync is on Growth and up." });
  assert.deepEqual(calls, ["source_load", "workspace_plan"], "nothing is sent");
  forgetPlan();
  // On the trial HubSpot goes on to send, and Salesforce doesn't.
  assert.deepEqual(await sendDelivery(taken("source"), { run: { rpc: tool("trial", "hubspot"), clean: async () => ({}) as never } }), { status: "skipped", reason: "No contact to send." });
  forgetPlan();
  assert.deepEqual(await sendDelivery(taken("source"), { run: { rpc: tool("trial", "salesforce"), clean: async () => ({}) as never } }), { status: "skipped", reason: "Salesforce is on Scale." });
  forgetPlan();
  // Salesforce on Starter: the tool is read, then the plan says no before anything is sent.
  assert.deepEqual(await sendDelivery(taken("source"), { run: { rpc: tool("starter", "salesforce"), clean: async () => ({}) as never } }), { status: "skipped", reason: "Salesforce is on Scale." });
  forgetPlan();
  // HubSpot on Starter goes on to send (here: no contact on the fill, so nothing to send, as before).
  assert.deepEqual(await sendDelivery(taken("source"), { run: { rpc: tool("starter", "hubspot"), clean: async () => ({}) as never } }), { status: "skipped", reason: "No contact to send." });
  forgetPlan();
});

test("flaky: a delivery whose plan can't be read is sent as before", async () => {
  forgetPlan();
  const down = planDb([{ error: "timeout" }]);
  const r = await sendDelivery(taken("slack"), { run: { rpc: down.rpc, clean: async () => ({}) as never }, plan: { wait: now } });
  assert.notEqual(r.status, "skipped", "not skipped for the plan");
  forgetPlan();
});

// Publishing ----------------------------------------------------------------------------------------------------------

function formWith(fields: { type: string; extra?: Record<string, unknown> }[]): Form {
  const f = emptyForm();
  const step = f.steps[0]!;
  step.fields = [...step.fields, ...fields.map((x, i) => ({ ...(step.fields[0] ?? {}), id: `x${i}`, key: `x${i}`, label: `X${i}`, type: x.type, required: false, ...(x.extra ?? {}) }))] as never;
  return f;
}

test("a form with a signature or a payment doesn't publish below Starter", () => {
  const signed = formWith([{ type: "signature" }]);
  assert.deepEqual(formFeatures(signed), ["signatures"]);
  assert.deepEqual(publishLocks(signed, "free"), { refuse: ["Signatures are on Growth and up."] });
  assert.deepEqual(publishLocks(signed, "starter").refuse, []);
  const paid = formWith([{ type: "payment", extra: { pay: { amount: 1000, currency: "usd" } } }]);
  assert.deepEqual(publishLocks(paid, "free").refuse, ["Payments on forms are on Growth and up."]);
  assert.deepEqual(publishLocks(signed, null).refuse, [], "a plan that can't be read holds nothing back");
  const plain = checkForm(emptyForm());
  assert.ok(!("errors" in plain) && formFeatures(plain.form).length === 0, "a plain form uses nothing on a higher plan");
});

// Routing -------------------------------------------------------------------------------------------------------------

const A = "0192f3a1-0000-7000-8000-00000000000a";
const B = "0192f3a1-0000-7000-8000-00000000000b";
const rep = (name: string) => ({ name, member: true, tz: "UTC", availability: null, paused_until: null, out_dates: [], calendar_out_until: null, backup: null, cap_day: null, cap_week: null, today: 0, week: 0, meetings_week: 0 });

function routerBody(): RouterBody {
  const b = emptyBody();
  return {
    ...b,
    spam: { ...b.spam, on: false },
    account: { ...b.account, on: false },
    keep: { ...b.keep, on: false },
    queues: [{ id: "q1", name: "Enterprise", method: "rr", strict: false, hoursOnly: false, members: [{ user: A, weight: 1 }] }],
    rules: { on: true, list: [{ id: "r1", name: "Enterprise", match: "all", conds: [{ field: "answer.plan", op: "is", value: "ent" }], queue: "q1" }] },
    fallback: { kind: "user", id: B },
  };
}

/** A routing database: the plan from `plan`, one lead who answered Enterprise, and a committer that writes the pick. */
function routingDb(plan: (string | { error: string })[]) {
  const p = planDb(plan);
  const commits: { user: string | null; rule: string | null }[] = [];
  const rpc: Rpc = async (fn, args) => {
    if (fn === "workspace_plan") return p.rpc(fn, args);
    if (fn === "routing_facts")
      return {
        data: {
          contact: { id: "c1", email: "ana@acme.com", email_clean: "ana@acme.com", email_class: "work", first_name: "Ana", last_name: "Diaz", title: null, country: null, region: null, lifecycle: null, lead_status: null, score: null, score_band: null, fields: {}, route_status: null },
          domain: "acme.com",
          owner: { user: null, crm: null },
          company: null,
          submission: { id: "s1", form_id: "f1", values: { plan: "ent" }, hidden: {} },
          recent: 0,
          reps: { [A]: rep("Ann"), [B]: rep("Ben") },
          counts: {},
          lists: { allow: [], block: [] },
        },
        error: null,
      };
    if (fn === "routing_commit") {
      const d = (args.p as { decision: { kind: string; user?: string; rule?: string }; pick?: { candidates: { user: string }[] } }).decision;
      const owner = (args.p as { pick?: { candidates: { user: string }[] } }).pick?.candidates[0]?.user ?? d.user ?? null;
      commits.push({ user: owner, rule: d.rule ?? null });
      return { data: { status: "ok", id: `run${commits.length}`, owner }, error: null };
    }
    return { data: null, error: { message: `Could not find the function public.${fn}` } };
  };
  return { rpc, commits, planCalls: p.calls };
}

const routeOnce = (db: ReturnType<typeof routingDb>) => route(db.rpc, { ws: WS, contact: "c1", key: `k-${Math.random()}`, reason: "form", live: { version: 1, body: routerBody() }, plan: { wait: now } });

test("on Pro a lead routes by its answer; on Starter the rules don't run and the lead takes the default", async () => {
  forgetPlan();
  const pro = routingDb(["pro"]);
  const a = await routeOnce(pro);
  assert.equal(a.status, "ok");
  assert.deepEqual(pro.commits, [{ user: A, rule: "r1" }], "Enterprise answer, Enterprise team");
  forgetPlan();
  const starter = routingDb(["starter"]);
  const b = await routeOnce(starter);
  assert.equal(b.status, "ok");
  assert.equal(starter.commits[0]!.user, B, "everyone takes the default path");
  assert.equal(starter.commits[0]!.rule, null);
  forgetPlan();
});

test("flaky: routing whose plan read hiccups twice still holds the plan; one that can't be read routes as set", async () => {
  forgetPlan();
  const flaky = routingDb([{ error: "statement timeout" }, { error: "ECONNRESET" }, "free"]);
  await routeOnce(flaky);
  assert.equal(flaky.planCalls(), 3);
  assert.equal(flaky.commits[0]!.user, B, "Free: the default, once the plan came back");
  forgetPlan();
  const down = routingDb([{ error: "connection terminated" }]);
  const r = await routeOnce(down);
  assert.equal(r.status, "ok", "the lead is still routed, never dropped");
  assert.equal(down.commits[0]!.user, A, "the rules run when the plan can't be told");
  forgetPlan();
});

test("rulesOff leaves the rest of the policy as it was", () => {
  const b = routerBody();
  const off = rulesOff(b);
  assert.equal(off.rules.on, false);
  assert.deepEqual(off.rules.list, b.rules.list, "the rules are kept, only not run");
  assert.deepEqual({ ...off, rules: b.rules }, b);
  assert.equal(b.rules.on, true, "the live body isn't changed");
});
