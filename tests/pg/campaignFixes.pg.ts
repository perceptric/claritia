// What a campaign's tasks keep doing (265_campaign_tia_fixes.sql), on a real database: a task that waited on a deleted
// one, or belonged to someone who left, can still be changed; a template keeps subtasks, descriptions, what waits on what
// and its times across a clock change, and gives Tia her tasks; late is late where the team is; a chat keeps every turn.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import pg from "pg";

const url = process.env.PG_URL;
if (!url) throw new Error("PG_URL is not set");
const pool = new pg.Pool({ connectionString: url, max: 4 });
after(() => pool.end());
const q = async (sql: string, p: unknown[] = []) => (await pool.query(sql, p)).rows;

async function setup(tz = "UTC") {
  const [ws, ana, ben] = [randomUUID(), randomUUID(), randomUUID()];
  await q(`insert into workspaces (id, name) values ($1, 'Juniper')`, [ws]);
  await q(`insert into auth.users (id, email) values ($1, $2), ($3, $4)`, [ana, `${ana}@t.io`, ben, `${ben}@t.io`]);
  await q(`insert into workspace_members (workspace_id, user_id, role) values ($1, $2, 'owner'), ($1, $3, 'member')`, [ws, ana, ben]);
  await q(`insert into send_settings (workspace_id, timezone) values ($1, $2)`, [ws, tz]);
  const plan = (await q(`insert into campaign_plans (workspace_id, name, status, starts_on, owner_id) values ($1, 'Launch', 'running', '2027-02-01', $2) returning id`, [ws, ana]))[0].id as string;
  const task = async (text: string, more: Record<string, unknown> = {}) => {
    const row = { plan_id: plan, workspace_id: ws, text, ...more };
    const names = Object.keys(row);
    return (await q(`insert into campaign_tasks (${names.join(", ")}) values (${names.map((_, i) => "$" + (i + 1)).join(", ")}) returning id`, Object.values(row)))[0].id as string;
  };
  return { ws, ana, ben, plan, task };
}
const taskRow = async (id: string) => (await q(`select text, status, assignee, waits_on from campaign_tasks where id = $1`, [id]))[0];

test("deleting a task frees the ones that waited on it, and keeps what else they wait on", async () => {
  const { task } = await setup();
  const [a, b] = [await task("A"), await task("B")];
  const c = await task("C", { waits_on: [a, b] });
  await q(`delete from campaign_tasks where id = $1`, [a]);
  await q(`update campaign_tasks set status = 'done', text = 'C2' where id = $1`, [c]);
  assert.equal((await taskRow(c)).status, "done");
  assert.deepEqual((await taskRow(c)).waits_on, [b]);
});

test("a campaign with waiting tasks, and a workspace with assigned ones, can still be deleted", async () => {
  const { plan, ben, task } = await setup();
  await task("B", { waits_on: [await task("A", { assignee: ben })] });
  await q(`delete from campaign_plans where id = $1`, [plan]);
  assert.equal((await q(`select 1 from campaign_tasks where plan_id = $1`, [plan])).length, 0);
  const other = await setup();
  await other.task("A", { assignee: other.ben });
  await q(`delete from workspaces where id = $1`, [other.ws]);
  assert.equal((await q(`select 1 from campaign_tasks where workspace_id = $1`, [other.ws])).length, 0);
});

test("someone who leaves is taken off their open tasks; a finished one still says who did it and can be reopened", async () => {
  const { ws, ben, task } = await setup();
  const [open, done] = [await task("Open", { assignee: ben }), await task("Done", { assignee: ben, status: "done" })];
  await q(`delete from workspace_members where workspace_id = $1 and user_id = $2`, [ws, ben]);
  await q(`update campaign_tasks set status = 'done' where id = $1`, [open]);
  await q(`update campaign_tasks set status = 'todo' where id = $1`, [done]);
  assert.equal((await taskRow(open)).assignee, "");
  assert.equal((await taskRow(done)).assignee, ben);
  await assert.rejects(q(`update campaign_tasks set assignee = $2 where id = $1`, [open, ben]), /someone on the team/);
});

test("a template keeps subtasks, descriptions, pieces and what waits on what, and Tia gets her tasks", async () => {
  const { ws, ben, plan, task } = await setup("America/New_York");
  const piece = (await q(`insert into campaign_items (plan_id, workspace_id, kind, title, goes_out) values ($1, $2, 'email', 'Invite', '2027-02-02 09:00 America/New_York') returning id`, [plan, ws]))[0].id;
  const doc = { type: "doc", content: [{ type: "paragraph" }] };
  const write = await task("Write it", { assignee: "tia", doc, item_id: piece, due: "2027-02-03" });
  await task("Check facts", { parent_id: write, assignee: ben });
  await task("Send it", { waits_on: [write] });
  const tpl = (await q(`select campaign_template_save($1, 'T') id`, [plan]))[0].id;
  const jobs = () => q(`select key, payload->>'task_id' task, max_attempts from jobs where workspace_id = $1 and kind = 'campaign_task_tia'`, [ws]);
  assert.deepEqual(await jobs(), [], "a template itself starts nothing");
  const made = (await q(`select campaign_from_template($1, '2027-04-01', 'N') id`, [tpl]))[0].id;
  const rows = await q(
    `select t.id, t.text, t.assignee, t.doc, t.due::text, t.rev, p.text as parent, i.title as piece,
       (select array_agg(w.text) from campaign_tasks w where w.id = any(t.waits_on) and w.plan_id = t.plan_id) as waits
     from campaign_tasks t left join campaign_tasks p on p.id = t.parent_id and p.plan_id = t.plan_id
     left join campaign_items i on i.id = t.item_id and i.plan_id = t.plan_id where t.plan_id = $1 order by t.text`,
    [made],
  );
  assert.deepEqual(
    rows.map((r) => [r.text, r.assignee, r.parent, r.piece, r.waits]),
    [["Check facts", "", "Write it", null, null], ["Send it", "", null, null, ["Write it"]], ["Write it", "tia", null, "Invite", null]],
  );
  assert.deepEqual([rows[2].doc, rows[2].due], [doc, "2027-04-03"]);
  assert.deepEqual(await jobs(), [{ key: `task:${rows[2].id}:${rows[2].rev}`, task: rows[2].id, max_attempts: 3 }]);
});

test("a template's times stay the same across a clock change", async () => {
  const { ws, plan } = await setup("America/New_York");
  await q(`insert into campaign_items (plan_id, workspace_id, kind, title, goes_out) values ($1, $2, 'email', 'Invite', '2027-02-02 09:00 America/New_York')`, [plan, ws]);
  const tpl = (await q(`select campaign_template_save($1, 'T') id`, [plan]))[0].id;
  const made = (await q(`select campaign_from_template($1, '2027-04-01', 'N') id`, [tpl]))[0].id;
  assert.equal((await q(`select (goes_out at time zone 'America/New_York')::text t from campaign_items where plan_id = $1`, [made]))[0].t, "2027-04-02 09:00:00");
});

test("late is by the team's own day", async () => {
  // Two zones 26 hours apart: their dates always differ, so this due date is late in one of them alone.
  const [east, west] = [await setup("Pacific/Kiritimati"), await setup("Etc/GMT+12")];
  const due = (await q(`select (now() at time zone 'Etc/GMT+12')::date::text d`))[0].d;
  await east.task("T", { due });
  await west.task("T", { due });
  const late = async (s: typeof east) => [
    (await q(`select campaign_page($1, $2) p`, [s.ws, s.plan]))[0].p.needs.late.length,
    (await q(`select campaigns_home($1) h`, [s.ws]))[0].h[0].late_tasks,
    (await q(`select campaigns_late() l`))[0].l.filter((x: { plan_id: string }) => x.plan_id === s.plan).length,
  ];
  assert.deepEqual([await late(east), await late(west)], [[1, 1, 1], [0, 0, 0]]);
});

test("a chat's turns are added: another tab's stays, the same turn is replaced, and only the card it saw goes", async () => {
  const { ws, ana } = await setup();
  const m = (text: string, turn: string) => ({ role: "user", text, turn });
  const id = (await q(`insert into agent_chats (workspace_id, user_id, messages, pending) values ($1, $2, $3, '{"token":"old"}') returning id`, [ws, ana, JSON.stringify([m("start", "t0")])]))[0].id;
  const put = async (turn: string, messages: object[], pending: object | null) =>
    (await q(`select agent_chat_turn($1, $2, $3, $4, 'old') c`, [id, turn, JSON.stringify(messages), pending && JSON.stringify(pending)]))[0].c;
  await put("slow", [m("slow", "slow"), m("so far", "slow")], null);
  await put("quick", [m("quick", "quick")], { token: "new" });
  const c = await put("slow", [m("slow", "slow"), m("done", "slow")], null);
  assert.deepEqual(c.messages.map((x: { text: string }) => x.text), ["start", "quick", "slow", "done"]);
  assert.equal(c.pending.token, "new", "the other tab's card is still waiting");
  assert.equal((await q(`select agent_chat_turn($1, 'x', '[]') c`, [randomUUID()]))[0].c, null);
});
