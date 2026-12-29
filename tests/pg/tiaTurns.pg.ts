// What Tia made is never lost or made twice (265): the chat's route and her tasks, on a real database with a fake model
// that fails partway, answers two tabs at once, is cut off, or is asked to send at a time.
import assert from "node:assert/strict";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import { createClient } from "@supabase/supabase-js";
import { readEmailDoc } from "../../src/lib/design/email/doc.ts";
import { seal } from "../../src/lib/seal.ts";
import { ai, block, jwt, q, say, start, stop, team, toolUse } from "./rest.ts";

type Reply = { status: number; body: { error?: string; chat: { id: string; messages: { text: string; made?: { name: string }[] }[]; pending: { token: string; summary: string } | null } } };
let route: { POST: (r: Request) => Promise<Response> };
let runTiaTask: typeof import("../../src/lib/campaigns/tiaTask.ts").runTiaTask;
before(async () => {
  await start();
  route = await import("../../src/app/api/agent/route.ts");
  ({ runTiaTask } = await import("../../src/lib/campaigns/tiaTask.ts"));
});
after(stop);
const post = async (user: string, body: object): Promise<Reply> => {
  const r = await route.POST(new Request("http://x/api/agent", { method: "POST", headers: { authorization: `Bearer ${jwt(user)}`, "content-type": "application/json" }, body: JSON.stringify(body) }));
  return { status: r.status, body: await r.json() };
};
type Asked = { messages: { role: string; content: { type?: string; text?: string }[] | string }[]; system?: unknown };
const answered = (b: Asked) => (b.messages.at(-1)!.content as { type?: string }[])[0]?.type === "tool_result";
const has = (b: Asked, words: string) => JSON.stringify(b).includes(words);
const service = () => createClient(process.env.SUPABASE_URL!, "service", { auth: { persistSession: false } });
const names = async (table: string, plan: string) => (await q(`select title from ${table} where plan_id = $1 order by title`, [plan])).map((r) => r.title);
const kept = async (id: string) => (await q(`select messages from agent_chats where id = $1`, [id]))[0].messages.map((m: { text: string }) => m.text) as string[];

test("the AI failing after she made something: the chat keeps what she made, and the next turn knows", async () => {
  const { ws, ana } = await team();
  ai.answer = (b) => (answered(b) ? { status: 529 } : block([toolUse("create_campaign", { name: "Webinar" })], "tool_use"));
  const a = await post(ana, { workspaceId: ws, message: "Plan a webinar" });
  assert.equal(a.status, 200);
  const last = a.body.chat.messages.at(-1)!;
  assert.match(last.text, /stopped before I finished.*Campaign Webinar/s);
  assert.deepEqual(last.made?.map((m) => m.name), ["Webinar"]);
  let knew = false;
  ai.answer = (b) => {
    knew = has(b, "Campaign Webinar");
    return block([say("Carrying on.")], "end_turn");
  };
  const next = await post(ana, { workspaceId: ws, chatId: a.body.chat.id, message: "continue" });
  assert.equal(knew, true);
  assert.equal(next.body.chat.messages.length, 4);
});

test("the AI failing before anything was done is still an error", async () => {
  const { ws, ana } = await team();
  ai.answer = () => ({ status: 529 });
  assert.ok((await post(ana, { workspaceId: ws, message: "Hi" })).status >= 500);
});

test("two tabs asking in one chat both keep their question and answer", async () => {
  const { ws, ana } = await team();
  ai.answer = () => block([say("first")], "end_turn");
  const id = (await post(ana, { workspaceId: ws, message: "start" })).body.chat.id;
  ai.answer = async (b) => {
    const slow = JSON.stringify(b.messages.at(-1)).includes("slow");
    await new Promise((r) => setTimeout(r, slow ? 500 : 20));
    return block([say(slow ? "slow answer" : "quick answer")], "end_turn");
  };
  await Promise.all(["slow", "quick"].map((x) => post(ana, { workspaceId: ws, chatId: id, message: `${x} question` })));
  assert.deepEqual(await kept(id), ["start", "first", "quick question", "quick answer", "slow question", "slow answer"]);
});

test("a long chat keeps its first messages", async () => {
  const { ws, ana } = await team();
  const old = Array.from({ length: 60 }, (_, i) => ({ role: i % 2 ? "assistant" : "user", text: `m${i}` }));
  const id = (await q(`insert into agent_chats (workspace_id, user_id, messages) values ($1, $2, $3) returning id`, [ws, ana, JSON.stringify(old)]))[0].id;
  ai.answer = () => block([say("ok")], "end_turn");
  await post(ana, { workspaceId: ws, chatId: id, message: "more" });
  const now = await kept(id);
  assert.deepEqual([now.length, now[0]], [62, "m0"]);
});

test("cut off in the middle of a tool call: she says so instead of Done, and the call never runs", async () => {
  const { ws, ana, plan } = await team();
  ai.answer = () => block([toolUse("add_doc", { campaign: plan })], "max_tokens");
  const r = await post(ana, { workspaceId: ws, message: "Write a long doc" });
  assert.match(r.body.chat.messages.at(-1)!.text, /cut off/);
  assert.deepEqual(await names("campaign_docs", plan), []);
});

async function draftEmail(ws: string, name = "Offer") {
  const doc = readEmailDoc({});
  return (await q(`insert into emails (workspace_id, name, subject, html, text, kind, status, doc) values ($1, $2, 'Old', '', '', 'broadcast', 'draft', $3) returning id`, [ws, name, JSON.stringify(doc)]))[0].id as string;
}
/** A team that can send, with one person to send to. */
async function canSend(ws: string, tz: string) {
  const dom = `w${ws.slice(0, 8)}.acme.com`;
  await q(`insert into workspace_billing (workspace_id, plan) values ($1, 'pro')`, [ws]);
  await q(`insert into sending_domains (workspace_id, domain, mail_from, tracking_host, status) values ($1, $2, $3, $4, 'verified')`, [ws, dom, `bounce.${dom}`, `t.${dom}`]);
  await q(`insert into send_settings (workspace_id, from_name, from_email, address, timezone) values ($1, 'Juniper', $2, '14 Elm St', $3)`, [ws, `news@${dom}`, tz]);
  await q(`insert into contacts (workspace_id, email, email_clean, country) values ($1, $2, $2, 'US')`, [ws, `ana@${dom}`]);
}

test("the send card says who, how many and when, in the team's time", async () => {
  const { ws, ana } = await team();
  await canSend(ws, "America/Los_Angeles");
  await draftEmail(ws);
  let asked = "";
  ai.answer = (b) => {
    asked = JSON.stringify(b);
    return block([toolUse("schedule_campaign", { email: "Offer", send_at: "2027-01-05T09:00:00" })], "tool_use");
  };
  const { pending } = (await post(ana, { workspaceId: ws, message: "Send Offer on Jan 5 at 9am" })).body.chat;
  assert.match(asked, /America\/Los_Angeles/);
  assert.match(pending!.summary, /^Schedule Offer · to everyone: 1 person · Tue, Jan 5, 2027, 9:00.AM PST$/);
  const args = (await q(`select pending from agent_chats where workspace_id = $1`, [ws]))[0].pending.args;
  assert.equal(args.send_at, "2027-01-05T17:00:00.000Z");
});

test("Confirm pressed in two tabs runs the action once", async () => {
  const { ws, ana } = await team();
  await canSend(ws, "UTC");
  const email = await draftEmail(ws);
  ai.answer = () => block([toolUse("schedule_campaign", { email: "Offer", send_at: "2027-01-05T09:00:00" })], "tool_use");
  const { id, pending } = (await post(ana, { workspaceId: ws, message: "Send Offer" })).body.chat;
  const both = await Promise.all([1, 2].map(() => post(ana, { workspaceId: ws, chatId: id, confirm: pending!.token })));
  assert.equal(both.filter((r) => /isn't waiting/.test(r.body.chat.messages.at(-1)!.text)).length, 1);
  const said = await kept(id);
  assert.equal(said.length, 3, "one answer is kept, not two");
  assert.match(said[2]!, /scheduled for Tue, Jan 5, 2027, 9:00.AM UTC/);
  assert.equal((await q(`select status from emails where id = $1`, [email]))[0].status, "scheduled");
});

test("changing a scheduled social post takes it off the schedule; the card says what goes out and when", async () => {
  const { ws, ana, plan } = await team("America/Los_Angeles");
  // Stands in for Capybaroar.
  const calls: { mode?: string; publish_at?: string }[] = [];
  const app = http.createServer(async (req, res) => {
    let s = "";
    for await (const c of req) s += c;
    calls.push(JSON.parse(s).params.arguments);
    res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ jsonrpc: "2.0", id: 1, result: { content: [{ type: "text", text: "{}" }] } }));
  });
  await new Promise<void>((r) => app.listen(0, "127.0.0.1", r));
  process.env.CAPYBAROAR_URL = `http://127.0.0.1:${(app.address() as AddressInfo).port}`;
  process.env.SECRETS_KEY = "s".repeat(40);
  const source = (await q(`insert into sources (workspace_id, kind, name) values ($1, 'capybaroar', 'Social') returning id`, [ws]))[0].id;
  await q(`insert into source_secrets (source_id, sealed) values ($1, $2)`, [source, seal(JSON.stringify({ values: { api_key: "k" } }))]);
  await q(`insert into campaign_items (plan_id, workspace_id, kind, title, status, app, ref) values ($1, $2, 'social', 'Launch day', 'scheduled', 'capybaroar', 'p1')`, [plan, ws]);
  ai.answer = (b) => (answered(b) ? block([say("Changed.")], "end_turn") : block([toolUse("social_change", { id: "p1", text: "New words" })], "tool_use"));
  const { id } = (await post(ana, { workspaceId: ws, message: "Reword it" })).body.chat;
  ai.answer = () => block([toolUse("social_schedule", { id: "p1", publish_at: "2027-01-05T09:00:00" })], "tool_use");
  const { pending } = (await post(ana, { workspaceId: ws, chatId: id, message: "Schedule it for Jan 5 at 9am" })).body.chat;
  app.closeAllConnections();
  app.close();
  assert.deepEqual(calls.map((c) => c.mode), ["draft"], "nothing is scheduled until Confirm");
  assert.equal((await q(`select status from campaign_items where plan_id = $1`, [plan]))[0].status, "draft");
  assert.match(pending!.summary, /^Schedule a social post · Launch day · Tue, Jan 5, 2027, 9:00.AM PST$/);
});

test("an email someone changes while Tia writes keeps their change, and hers goes on top of it", async () => {
  const { ws, ana } = await team();
  const id = await draftEmail(ws);
  let writes = 0;
  ai.answer = async (b) => {
    if (has(b, "the assistant inside Claritia")) return answered(b) ? block([say("Changed.")], "end_turn") : block([toolUse("change_email", { email: id, change: "Make it shorter" })], "tool_use");
    if (++writes === 1) await q(`update emails set subject = 'Person subject', draft_rev = draft_rev + 1 where id = $1`, [id]);
    return block([say("ok")], "end_turn");
  };
  await post(ana, { workspaceId: ws, message: "shorten the email" });
  const e = (await q(`select subject, draft_rev from emails where id = $1`, [id]))[0];
  assert.equal(e.subject, "Person subject");
  assert.ok(writes >= 2, "she wrote again on the new draft");
});

async function tiaTask(ws: string, plan: string) {
  return (await q(`insert into campaign_tasks (plan_id, workspace_id, text, assignee) values ($1, $2, 'Write notes', 'tia') returning id`, [plan, ws]))[0].id as string;
}
const makes = (plan: string) => block([toolUse("add_doc", { campaign: plan, title: "Speaker notes", text: "hi" }), toolUse("add_piece", { campaign: plan, kind: "email", title: "Invite" })], "tool_use");
const status = async (id: string) => (await q(`select status, tia_note from campaign_tasks where id = $1`, [id]))[0];

test("a task's retry goes on from what she made instead of making it again", async () => {
  const { ws, plan } = await team();
  const id = await tiaTask(ws, plan);
  // A real model words its calls differently the second time, so only the kept transcript can stop a second copy.
  let calls = 0;
  let fail = true;
  const model = async (b: unknown) => {
    calls++;
    if (!answered(b as Asked)) return makes(plan);
    if (fail) throw new Error("overloaded");
    return block([say("Done: wrote the notes.")], "end_turn");
  };
  await assert.rejects(runTiaTask(service(), ws, id, { model }), /overloaded/);
  fail = false;
  calls = 0;
  const r = await runTiaTask(service(), ws, id, { model, resume: true });
  assert.equal(r.outcome, "review");
  assert.equal(calls, 1);
  assert.deepEqual([await names("campaign_docs", plan), await names("campaign_items", plan)], [["Speaker notes"], ["Invite"]]);
  assert.equal((await q(`select 1 from campaign_task_runs where task_id = $1`, [id])).length, 0);
});

test("a retry while the first run is still going takes the task over, and the first stops", async () => {
  const { ws, plan } = await team();
  const id = await tiaTask(ws, plan);
  let free = () => {};
  const held = new Promise<void>((r) => (free = r));
  let waiting = () => {};
  const reached = new Promise<void>((r) => (waiting = r));
  const slow = async (b: unknown) => {
    if (!answered(b as Asked)) return makes(plan);
    waiting();
    await held;
    return block([toolUse("add_doc", { campaign: plan, title: "Second doc", text: "x" })], "tool_use");
  };
  const first = runTiaTask(service(), ws, id, { model: slow });
  await reached;
  const second = await runTiaTask(service(), ws, id, { model: async () => block([say("Done: finished it.")], "end_turn"), resume: true });
  free();
  assert.deepEqual([(await first).outcome, second.outcome], ["skipped", "review"]);
  assert.deepEqual(await names("campaign_docs", plan), ["Speaker notes"]);
  assert.match((await status(id)).tia_note, /finished it/);
});

test("a task she was cut off on is blocked, not handed over; the next try is told what's made", async () => {
  const { ws, plan } = await team();
  const id = await tiaTask(ws, plan);
  await runTiaTask(service(), ws, id, { model: async (b) => (answered(b as unknown as Asked) ? block([say("And then")], "max_tokens") : makes(plan)) });
  assert.equal((await status(id)).status, "blocked");
  await q(`update campaign_tasks set status = 'todo' where id = $1`, [id]);
  let told = "";
  await runTiaTask(service(), ws, id, { model: async (b) => ((told = JSON.stringify(b)), block([say("Done: all there.")], "end_turn")) });
  assert.match(told, /Already made:.*Speaker notes/);
});
