// Connect your app without a database (docs/connect-your-app.md): every ready-made email is one Publish takes, the
// prompt names every event and detail, a tick needs the real event with every detail, and a wrong name finds the right one.

import assert from "node:assert/strict";
import { test } from "node:test";
import { eventSnippet, SNIPPET_LANGS } from "../src/lib/api/snippets.ts";
import { checkEvent } from "../src/lib/workflows/apiEvents.ts";
import { cleanBody, problems } from "../src/lib/workflows/check.ts";
import { arrived, filledKeys, lookUp, readAdded } from "../src/lib/workflows/connect/arrive.ts";
import { closestEvent, expectedEvents, isQuiet, progressOf, strayEvents, type AppFlow, type Seen } from "../src/lib/workflows/connect/events.ts";
import { appBody, appUrl } from "../src/lib/workflows/connect/make.ts";
import { connectPrompt, developerPack, eventCall, fixPrompt, renamePrompt } from "../src/lib/workflows/connect/prompt.ts";
import { APP_EMAILS, APP_KINDS, everyEmail, FIRST_PICKS, ownEmail } from "../src/lib/workflows/connect/sets.ts";
import { detailsOf } from "../src/lib/workflows/tx.ts";

const APP = { name: "Acme", url: "https://app.acme.com" };
const URL_ = "https://app.tryclaritia.com";
const flow = (id: string, status: AppFlow["status"] = "draft"): AppFlow => {
  const e = everyEmail().find((x) => x.id === id)!;
  return { id, name: e.name, status, body: cleanBody(appBody(e, APP)) };
};
const AT = Date.parse("2026-12-26T12:00:00Z");
const ago = (days: number) => new Date(AT - days * 86_400_000).toISOString();
const seen = (name: string, keys: string[] = [], more: Partial<Seen> = {}): Seen => ({ name, first_at: ago(1), last_at: ago(0), days: 1, keys, missing: [], contact_at: null, known: true, code_at: null, code_file: null, ...more });

test("every ready-made email can be published as it is, and its details are the ones its words use", () => {
  for (const e of everyEmail()) {
    const b = appBody(e, APP);
    assert.deepEqual(problems(cleanBody(b)), [], e.id);
    const used = detailsOf(b);
    assert.deepEqual(used.map((d) => d.key).sort(), e.details.map((d) => d.key).sort(), `${e.id}: details`);
    if (!e.series) assert.deepEqual(used.filter((d) => d.required).map((d) => d.key).sort(), e.details.filter((d) => !d.optional).map((d) => d.key).sort(), `${e.id}: required`);
  }
  for (const k of APP_KINDS) assert.ok(FIRST_PICKS[k].every((id) => APP_EMAILS[k].some((e) => e.id === id)), k);
});

test("without the app's address its button is left to fill in, and Publish says so", () => {
  const b = cleanBody(appBody(everyEmail().find((e) => e.id === "welcome")!, { name: "Acme", url: "" }));
  assert.match(problems(b)[0]!.text, /https:\/\/ link/);
  assert.deepEqual([appUrl("app.acme.com"), appUrl("https://app.acme.com/"), appUrl(""), appUrl("acme"), appUrl("http://acme.com")], ["https://app.acme.com", "https://app.acme.com", "", null, null]);
});

test("setup tips: four emails, each after a wait and skipped once setup is finished", () => {
  const b = cleanBody(appBody(everyEmail().find((e) => e.id === "tips")!, APP));
  assert.deepEqual(b.steps.map((s) => s.kind), Array(4).fill(["wait", "branch", "email"]).flat());
  assert.equal(b.tx, undefined);
  const ends = b.steps[1]!;
  assert.ok(ends.kind === "branch" && ends.yes[0]!.kind === "exit" && ends.conds[0]!.field === "contact.f.setup_finished");
});

test("an own email: its name makes the event, and its words are left to write", () => {
  const e = ownEmail("Export ready!")!;
  assert.equal(e.event, "export_ready");
  assert.match(problems(cleanBody(appBody(e, APP)))[0]!.text, /^Fill in/);
  assert.equal(ownEmail(" !! "), null);
});

test("the events to send: one name once with both workflows' details, and the one that ends setup tips last", () => {
  const list = expectedEvents([flow("welcome"), flow("tips"), flow("reset")]);
  assert.deepEqual(list.map((e) => e.event), ["account_created", "password_reset", "setup_finished"]);
  assert.deepEqual(list.map((e) => e.marketing), [true, false, false]);
  assert.equal(list[0]!.flows.length, 2);
  assert.deepEqual(list[1]!.details, [{ key: "reset_link", required: true }, { key: "name", required: false }]);
});

test("the prompt has every event, detail and rule, and every example call is one the API takes", () => {
  const list = expectedEvents(everyEmail().map((e) => flow(e.id)));
  const p = connectPrompt(list, `${URL_}/`);
  for (const e of list) {
    assert.ok(p.includes(`. ${e.event}\n`), e.event);
    for (const d of e.details) assert.ok(p.includes(d.key), d.key);
    const call = checkEvent(eventCall(e), null);
    assert.ok("event" in call && call.event === e.event, e.event);
    for (const l of SNIPPET_LANGS) assert.ok(eventSnippet(l.id, URL_, eventCall(e)).includes(e.event));
  }
  assert.match(p, /Wait for my OK/);
  assert.ok(p.includes(`${URL_}/api/v1/events/added`) && !p.includes("com//"));
  assert.ok(!/clr_/.test(p + developerPack(list, URL_, "node")), "never a key");
  assert.match(p, /"consent": "opt_in"/);
  assert.ok(!/consent/.test(connectPrompt(expectedEvents([flow("reset")]), URL_)), "only for emails that need it");
});

test("a tick needs the real event with every detail; what a developer says is only Code added", () => {
  const list = expectedEvents([flow("reset"), flow("receipt"), flow("order"), flow("tips")]);
  const rows = progressOf(list, [
    seen("password_reset", ["reset_link"]),
    seen("payment_received", ["amount"]),
    seen("order_placed", [], { first_at: null, last_at: null, days: 0, code_at: ago(0), code_file: "src/checkout.ts" }),
    seen("account_created", ["name"]),
  ], AT);
  assert.deepEqual(rows.map((r) => [r.event, r.state, r.missing]), [
    ["password_reset", "working", []],
    ["payment_received", "missing", ["receipt_link"]],
    ["order_placed", "added", []],
    ["account_created", "missing", ["add_contact"]],
    ["setup_finished", "none", []],
  ]);
  assert.match(fixPrompt("payment_received", ["receipt_link"]), /without "receipt_link"[\s\S]*full https/);
  assert.match(fixPrompt("account_created", ["add_contact"]), /"add_contact": true[\s\S]*agreed/);
});

test("a wrong name finds the right one, and a different one finds none", () => {
  const known = ["password_reset", "account_created", "order_placed", "order_refunded", "payment_received"];
  for (const [typed, meant] of [["passwordReset", "password_reset"], ["reset_password", "password_reset"], ["password-reset", "password_reset"], ["acount_created", "account_created"], ["order_place", "order_placed"], ["page_viewed", null], ["user_deleted", null], ["order_shipped", null]] as const) assert.equal(closestEvent(typed, known), meant, typed);
  const p = progressOf(expectedEvents([flow("reset")]), [], AT);
  assert.deepEqual(strayEvents(p, [seen("passwordReset"), seen("page_viewed"), seen("old", [], { last_at: ago(40) })], AT), [{ name: "passwordReset", meant: "password_reset" }, { name: "page_viewed", meant: null }]);
  const fixed = [seen("passwordReset", [], { last_at: ago(1) }), seen("password_reset", ["reset_link"])];
  assert.deepEqual(strayEvents(progressOf(expectedEvents([flow("reset")]), fixed, AT), fixed, AT), [], "fixed since");
  assert.match(renamePrompt("passwordReset", "password_reset"), /"passwordReset"[\s\S]*"password_reset"/);
});

test("quiet: a regular event that stopped, never a rare or a new one", () => {
  const s = (first: number, last: number, days: number) => ({ first_at: ago(first), last_at: ago(last), days });
  assert.equal(isQuiet(s(30, 5, 25), AT), true, "daily, then 5 days of nothing");
  assert.equal(isQuiet(s(30, 2, 25), AT), false, "a weekend");
  assert.equal(isQuiet(s(100, 20, 6), AT), false, "about every 16 days");
  assert.equal(isQuiet(s(20, 15, 3), AT), false, "too few to tell");
  assert.equal(isQuiet(null, AT), false);
});

test("what a call carried: names of filled details only, and the list of added code is checked", () => {
  assert.deepEqual(filledKeys({ properties: { a: "x", b: "", c: null, d: { e: 1 }, f: 0 }, fields: { g: "y" } }), ["g", "a", "f"]);
  assert.deepEqual(readAdded([{ event: "a", file: " src/a.ts " }, "b"]), [{ event: "a", file: "src/a.ts" }, { event: "b", file: "" }]);
  for (const bad of [null, [], {}, [{ file: "x" }], [{ event: "has space" }]]) assert.equal(readAdded(bad), null);
});

test("noting an event never fails the app's call, whatever the database says", async () => {
  const call = { event: "password_reset", properties: {}, fields: {}, addContact: false };
  const quiet = console.error;
  console.error = () => {};
  try {
    const down = { rpc: () => Promise.reject(new Error("down")), from: () => { throw new Error("down"); } } as never;
    await arrived(down, "ws", call, { known: true });
    assert.deepEqual(await lookUp(down, "ws", call), { known: false, waits: false, closest: null }, "the call's own answer stands");
    await arrived({ rpc: async () => ({ error: { message: "function not found" } }) } as never, "ws", call, { known: true });
  } finally {
    console.error = quiet;
  }
});
