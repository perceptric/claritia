// Campaigns as projects, the server side (docs/campaigns-notion-plan.md N5 and N6): cleaning a task change, Tia's
// outcome from her last words, the daily check's clock and words, the alert email, ranks for a moved task, and the
// campaign_task_tia job leaving a task blocked (never stuck in Doing) when the app can't run it.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  alertEmail,
  appendToDoc,
  assigneeOf,
  cleanTaskChange,
  dailyDue,
  digestsOf,
  docToText,
  isTiasTodo,
  lateAlerts,
  lateComment,
  localClock,
  looksLikeEmail,
  textToDoc,
  tiaJobKey,
  tiaOutcome,
  tiaTaskPrompt,
  type LatePlan,
} from "../src/lib/campaigns/project.ts";
import { placeRank } from "../src/lib/campaigns/server.ts";
import { campaignTaskTia } from "../worker-intel/jobs/campaigns.ts";
import type { Job } from "../src/lib/jobs.ts";
import type pg from "pg";

const ANA = "11111111-1111-4111-8111-111111111111";
const BEN = "22222222-2222-4222-8222-222222222222";
const PLAN = "33333333-3333-4333-8333-333333333333";
const T1 = "44444444-4444-4444-8444-444444444444";
const T2 = "55555555-5555-4555-8555-555555555555";
const WS = "66666666-6666-4666-8666-666666666666";
const NOT_A_NUMBER = 3;
const REV = 3;
const LINES = 3;
/** 7:41 as minutes past midnight. */
const SEVEN_41 = 461;
const LATE_COUNT = 7;
const PAIR = 2;
const OK = 200;
const SERVER_ERROR = 500;
const BAD_GATEWAY = 502;
const BAD_REQUEST = 400;
const FIRST_TRY = 1;
const LAST_TRY = 3;

test("a task change keeps only what's valid", () => {
  const c = cleanTaskChange({ text: "  Write the invite ", status: "review", assignee: "TIA", due: "2027-01-05", starts_on: "nope", priority: "urgent", labels: ["copy", "copy", " ", NOT_A_NUMBER], waits_on: [T1, "x"], piece: PLAN, extra: 1 });
  assert.deepEqual(c, { text: "Write the invite", status: "review", assignee: "tia", due: "2027-01-05", priority: "urgent", labels: ["copy"], item_id: PLAN, waits_on: [T1] });
  assert.deepEqual(cleanTaskChange({ status: "finished", priority: "medium", due: null, item_id: "" }), { due: null, item_id: null });
});

test("an assignee is tia, a user id, nobody, or left for the caller to look up", () => {
  assert.equal(assigneeOf("tia"), "tia");
  assert.equal(assigneeOf(ANA), ANA);
  assert.equal(assigneeOf("none"), "");
  assert.equal(assigneeOf(""), "");
  assert.equal(assigneeOf("ana@acme.com"), undefined);
  assert.ok(looksLikeEmail("ana@acme.com"));
  assert.ok(!looksLikeEmail("ana@acme"));
  assert.ok(!looksLikeEmail("a b@acme.com"));
});

test("Tia picks up only her tasks still to do, once per change", () => {
  assert.ok(isTiasTodo({ assignee: "tia", status: "todo" }));
  assert.ok(!isTiasTodo({ assignee: "tia", status: "doing" }));
  assert.ok(!isTiasTodo({ assignee: ANA, status: "todo" }));
  assert.equal(tiaJobKey(T1, REV), `task:${T1}:${REV}`);
});

test("plain text goes in as paragraphs and comes back the same", () => {
  const doc = textToDoc("Line one\r\n\nLine three");
  assert.equal(doc.content?.length, LINES);
  assert.equal(docToText(doc), "Line one\n\nLine three");
  assert.equal(docToText(appendToDoc(doc, "More")), "Line one\n\nLine three\nMore");
  assert.equal(docToText(appendToDoc(null, "Only")), "Only");
});

test("Tia's last words say whether she finished or is blocked", () => {
  assert.deepEqual(tiaOutcome("Done: wrote the invite email as a draft."), { status: "review", note: "wrote the invite email as a draft." });
  assert.deepEqual(tiaOutcome("Blocked - needs the speaker's name"), { status: "blocked", note: "needs the speaker's name" });
  assert.deepEqual(tiaOutcome("Can't: no social accounts connected."), { status: "blocked", note: "no social accounts connected." });
  assert.equal(tiaOutcome("I wrote three posts.").status, "review");
  assert.equal(tiaOutcome("Blocked:").note, "I couldn't complete this task.");
  assert.equal(tiaOutcome("").note, "Done. Ready for your review.");
  assert.equal(tiaOutcome("Doneness matters").note, "Doneness matters");
});

test("Tia's task prompt carries the campaign, the task and how to end", () => {
  const p = tiaTaskPrompt(
    { id: PLAN, name: "Spring launch", goal: "300 sign-ups", starts_on: "2027-01-25", ends_on: null, brief: "For founders.", tasks: [{ text: "Select a speaker", status: "todo", assignee: ANA }] },
    { text: "Write the invite", due: "2027-01-10", priority: "high", labels: ["copy"], description: "", piece: { kind: "email", title: "Invite", id: T2 }, comments: ["- Team member: keep it short"] },
    "2027-01-02",
  );
  ["Spring launch", "300 sign-ups", "For founders.", "Select a speaker", "Write the invite (due 2027-01-10)", "Invite (email", "keep it short", "\"Done:\"", "\"Blocked:\"", "never send"].forEach((w) => assert.ok(p.includes(w), w));
});

test("the daily check runs in the hour from 7:40 local, else UTC", () => {
  const at = (iso: string) => new Date(iso);
  assert.equal(dailyDue("UTC", at("2027-01-05T07:40:00Z")), "2027-01-05");
  assert.equal(dailyDue("UTC", at("2027-01-05T08:39:00Z")), "2027-01-05");
  assert.equal(dailyDue("UTC", at("2027-01-05T08:40:00Z")), null);
  assert.equal(dailyDue("UTC", at("2027-01-05T07:39:00Z")), null);
  // New York is UTC-5 in January: 7:45 there is 12:45 UTC.
  assert.equal(dailyDue("America/New_York", at("2027-01-05T12:45:00Z")), "2027-01-05");
  assert.equal(dailyDue("America/New_York", at("2027-01-05T07:45:00Z")), null);
  // Tokyo is UTC+9: 7:50 on the 6th there is 22:50 UTC on the 5th.
  assert.equal(dailyDue("Asia/Tokyo", at("2027-01-05T22:50:00Z")), "2027-01-06");
  assert.deepEqual(localClock("Not/AZone", at("2027-01-05T07:41:00Z")), { date: "2027-01-05", minutes: SEVEN_41 });
  assert.equal(dailyDue(null, at("2027-01-05T07:41:00Z")), "2027-01-05");
});

const LATE: LatePlan = {
  workspace_id: WS,
  plan_id: PLAN,
  name: "Spring launch",
  owner: ANA,
  late: [
    { id: T1, text: "Book the room", assignee: BEN, due: "2026-12-14" },
    { id: T2, text: "Write the invite", assignee: "tia", due: "2026-12-12" },
  ],
};

test("late tasks alert their owner, or the campaign's owner when Tia or nobody has them", () => {
  assert.deepEqual(
    lateAlerts(LATE).map((a) => [a.user_id, a.href]),
    [
      [BEN, `/campaigns/${PLAN}/task/${T1}`],
      [ANA, `/campaigns/${PLAN}/task/${T2}`],
    ],
  );
  assert.deepEqual(lateAlerts({ ...LATE, owner: null, late: [{ id: T1, text: "x", assignee: "", due: "2026-12-01" }] }), []);
});

test("Tia's late comment lists the oldest first, with who has each", () => {
  assert.equal(lateComment(LATE, { [BEN]: "ben" }), "Overdue: Write the invite (due Dec 12, Tia), Book the room (due Dec 14, ben).");
  const many = { ...LATE, late: Array.from({ length: LATE_COUNT }, (_, i) => ({ id: T1, text: `T${i}`, assignee: "", due: `2026-12-0${i + 1}` })) };
  assert.ok(lateComment(many).endsWith(", and 2 more."));
});

test("one alert email per person, from every workspace, with links into the app", () => {
  const groups = [
    { user_id: ANA, workspace_id: WS, email: "ana@acme.com", alerts: [{ kind: "mention" as const, title: "Brief", href: `/campaigns/${PLAN}` }] },
    { user_id: ANA, workspace_id: PLAN, email: "ana@acme.com", alerts: [{ kind: "assigned" as const, title: "Book <the> room", href: `/campaigns/${PLAN}/task/${T1}` }] },
    { user_id: BEN, workspace_id: WS, email: "not-an-email", alerts: [{ kind: "review" as const, title: "x", href: "" }] },
  ];
  const ds = digestsOf(groups);
  assert.equal(ds.length, 1);
  assert.equal(ds[0]!.alerts.length, PAIR);
  const m = alertEmail(ds[0]!, "https://app.tryclaritia.com/");
  assert.equal(m.subject, "2 updates on your campaigns");
  assert.ok(m.html.includes(`href="https://app.tryclaritia.com/campaigns/${PLAN}/task/${T1}"`));
  assert.ok(m.html.includes("Book &lt;the&gt; room"));
  assert.ok(m.text.includes(`https://app.tryclaritia.com/campaigns/${PLAN}`));
  assert.equal(alertEmail({ ...ds[0]!, alerts: [ds[0]!.alerts[1]!] }, "https://x.io").subject, "Assigned to you: Book <the> room");
});

test("a moved task gets a rank between its new neighbours", () => {
  const list = [
    { id: "a", rank: "a0001" },
    { id: "c", rank: "a0003" },
    { id: "b", rank: "a0002" },
  ];
  const after = placeRank(list, { after: "a" })!;
  assert.ok(after > "a0001" && after < "a0002");
  const before = placeRank(list, { before: "a" })!;
  assert.ok(before < "a0001");
  assert.ok(placeRank(list, { top: true })! < "a0001");
  assert.ok(placeRank(list, {})! > "a0003");
  assert.equal(placeRank(list, { after: "zz" }), null);
  // Old rows that share a rank: the task goes after the last one instead of failing.
  const same = [
    { id: "a", rank: "a0" },
    { id: "b", rank: "a0" },
  ];
  assert.ok(placeRank(same, { after: "a" })! > "a0");
});

// The job: a fake app and a fake database ------------------------------------------------------------------------------

const job = (attempts: number, max = LAST_TRY): Job => ({ id: "j1", workspace_id: WS, kind: "campaign_task_tia", key: `task:${T1}:1`, payload: { task_id: T1, rev: 1 }, attempts, max_attempts: max });
const fakePool = () => {
  const writes: unknown[][] = [];
  return { writes, pool: { query: async (_sql: string, params: unknown[]) => (writes.push(params), { rows: [], rowCount: 1 }) } as unknown as pg.Pool };
};
const answer = (status: number, body: object) => (async () => new Response(JSON.stringify(body), { status })) as typeof fetch;
const signal = new AbortController().signal;
const secret = async () => "s3cret";

test("the job asks the app with the shared secret, and a good answer finishes it", async () => {
  const { pool, writes } = fakePool();
  const seen: { url: string; headers: Record<string, string>; body: string }[] = [];
  const f = (async (url: string, init: RequestInit) => (seen.push({ url, headers: init.headers as Record<string, string>, body: String(init.body) }), new Response("{}", { status: OK }))) as unknown as typeof fetch;
  await campaignTaskTia(pool, { base: "https://app.x.io", fetch: f, secret })(job(FIRST_TRY), signal);
  assert.equal(seen[0]!.url, "https://app.x.io/api/campaigns/tasks/run");
  assert.equal(seen[0]!.headers["x-claritia-sync"], "s3cret");
  assert.deepEqual(JSON.parse(seen[0]!.body), { workspaceId: WS, taskId: T1, resume: false });
  await campaignTaskTia(pool, { base: "https://app.x.io", fetch: f, secret })(job(LAST_TRY), signal);
  assert.equal(JSON.parse(seen[1]!.body).resume, true);
  assert.equal(writes.length, 0);
});

test("a server error is tried again, and the last try leaves the task blocked, not in Doing", async () => {
  const { pool, writes } = fakePool();
  await assert.rejects(campaignTaskTia(pool, { base: "https://a.io", fetch: answer(SERVER_ERROR, { error: "boom" }), secret })(job(FIRST_TRY), signal), (e: Error & { retry?: boolean }) => e.retry === true);
  assert.equal(writes.length, 0);
  await assert.rejects(campaignTaskTia(pool, { base: "https://a.io", fetch: answer(BAD_GATEWAY, {}), secret })(job(LAST_TRY), signal));
  assert.equal(writes.length, 1);
  assert.deepEqual(writes[0]!.slice(0, PAIR), [T1, WS]);
});

test("an answer that won't change isn't tried again, and its words become Tia's note", async () => {
  const { pool, writes } = fakePool();
  await assert.rejects(campaignTaskTia(pool, { base: "https://a.io", fetch: answer(BAD_REQUEST, { error: "Task not found." }), secret })(job(FIRST_TRY), signal), (e: Error & { retry?: boolean }) => e.retry === false);
  assert.equal(writes[0]![2], "Task not found.");
});

test("an app that doesn't answer is tried again", async () => {
  const { pool, writes } = fakePool();
  const down = (async () => {
    throw new TypeError("fetch failed");
  }) as typeof fetch;
  await assert.rejects(campaignTaskTia(pool, { base: "https://a.io", fetch: down, secret })(job(FIRST_TRY), signal), (e: Error & { retry?: boolean }) => e.retry === true);
  assert.equal(writes.length, 0);
});
