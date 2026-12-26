// Campaigns that Tia plans (216, docs/tia-campaigns-plan.md), in a real browser against the whole app: the local stack
// and `next dev`, signed in as one test user. With no campaigns: the first screen. With one: the table, the campaign's
// page (properties, brief, the plan as a table and a calendar, tasks, results counted from tagged form fills) with Tia
// on the right showing what she made as links, Tia's notes, a social piece that asks to connect social accounts,
// Social › Accounts against a stand-in for the partner API (the list, Needs reconnect, and a connect that comes back
// with accounts to pick), and Social's Calendar, Posts, a post, Inbox and Analytics against a stand-in for the v1 API
// (docs/social-plan.md). No page
// errors and nothing spilling out of its box, at 1440px and 1024px, in light and dark.
//   POSTGREST_BIN=… CHROMIUM_PATH=… node scripts/campaigns-check.ts   (SHOTS=dir saves screenshots)

import { randomUUID } from "node:crypto";
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pg from "pg";
import { composeEmail, readComposeSpec } from "../src/lib/design/email/compose.ts";
import { seal } from "../src/lib/seal.ts";
import { SAMPLES } from "./email-writer/samples.ts";
import pw from "playwright-core";

const failures: string[] = [];
const check = (ok: boolean, what: string) => {
  if (!ok) failures.push(what);
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
};
const POLL_MS = 500;
const HTTP_OK = 200;
const HTTP_NOT_FOUND = 404;
const STACK_WAIT_MS = 240_000;
const DEV_WAIT_MS = 300_000;
const PAGE_WAIT_MS = 60_000;
const SETTLE_MS = 3000;
const OPEN_WIDTH = 1440;
const FOLDED_WIDTH = 1024;
const HEIGHT = 900;
const SNIPPET = 40;
const SHOWN_SPILLS = 3;
const STACK_PORT_BASE = 54800;
const APP_PORT_BASE = 3800;
const PORT_SPREAD = 400;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Runs `fn` on each item one after another (the browser does one thing at a time). */
const inOrder = <T>(items: T[], fn: (item: T) => Promise<void>) =>
  items.reduce(async (prev, item) => {
    await prev;
    await fn(item);
  }, Promise.resolve());
/** Whether `fn` finished, with a failed check naming `what` when it didn't. */
const tried = async (fn: () => Promise<unknown>, what: string) => {
  try {
    await fn();
    return true;
  } catch (e) {
    check(false, `${what}: ${(e as Error).message}`);
    return false;
  }
};
const until = async (fn: () => Promise<boolean>, ms: number, what: string): Promise<void> => {
  const done = await (async () => {
    try {
      return await fn();
    } catch {
      return false;
    }
  })();
  if (done) return;
  if (ms <= 0) throw new Error(`Timed out: ${what}`);
  await wait(POLL_MS);
  return until(fn, ms - POLL_MS, what);
};
const SHOTS = process.env.SHOTS;
const SECRET = "campaigns-check-secrets-key-long-1234567";

const out = join(tmpdir(), `claritia-stack-${process.pid}.json`);
const port = STACK_PORT_BASE + (process.pid % PORT_SPREAD);
const appPort = APP_PORT_BASE + (process.pid % PORT_SPREAD);
const kids: ChildProcess[] = [];
const stop = () =>
  kids.forEach((k) => {
    try {
      if (k.pid) process.kill(-k.pid, "SIGTERM");
    } catch {}
  });
process.on("exit", stop);

const stack = spawn(process.execPath, ["scripts/local-stack.mjs"], { env: { ...process.env, LOCAL_OUT: out, LOCAL_PORT: String(port), LOCAL_DB: `claritia_campaigns_${process.pid}`, PGOPTIONS: "-c client_min_messages=warning" }, stdio: ["ignore", "ignore", "inherit"], detached: true });
kids.push(stack);
await until(async () => existsSync(out), STACK_WAIT_MS, "the local stack");
const st = JSON.parse(readFileSync(out, "utf8")) as { env: Record<string, string>; pg: string; session: object; storageKey: string; user: { id: string } };
rmSync(out, { force: true });
const base = `http://localhost:${appPort}`;

// A stand-in for the social partner API (networks, one brand with two accounts, a connect that returns a pick) and the
// brand's v1 API (its accounts, a week of posts, the next free slot, analytics and the inbox).
const partnerPort = appPort + 1;
const partnerHits: string[] = [];
const POST_ID = "0f6f3c4e-2a51-4f0e-9a43-6d1c5d0c2a11";
const HOUR_MS = 3_600_000;
const soon = (hours: number) => new Date(Date.now() + hours * HOUR_MS).toISOString();
const V1_CHANNELS = [
  { id: "ch_1", network: "linkedin", network_name: "LinkedIn", name: "Acme", username: null, status: "active", character_limit: 3000, needs_media: false, thread: false },
  { id: "ch_2", network: "x", network_name: "X", name: "@acme", username: "acme", status: "active", character_limit: 280, needs_media: false, thread: true },
];
const V1_POSTS = [
  { id: POST_ID, status: "draft", text: "Most teams can't say which channel brought the lead. Here's the 3-step check we use.", publish_at: soon(2), media_ids: [], thread: [], channels: [{ channel_id: "ch_1", status: "draft" }] },
  { id: "post_2", status: "scheduled", text: "Last-click gets the credit. The first touch did the work.", publish_at: soon(3), media_ids: [], thread: [], channels: [{ channel_id: "ch_2", status: "scheduled" }] },
  { id: "post_3", status: "failed", text: "Why your dashboard and your bank account disagree.", publish_at: soon(-30), media_ids: [], thread: [], channels: [{ channel_id: "ch_2", status: "failed", error: "X signed out. Reconnect @acme." }] },
];
const V1_ITEM = { id: "msg_1", channel_id: "ch_1", thread_id: "urn:li:1", kind: "comment", author_name: "Priya N.", author_handle: null, author_avatar_url: null, url: null, text: "Will the replay be up for people in APAC?", created_at: soon(-1), from_us: false, liked: false, hidden: false, status: "open" };
/** Set once the checks move on to a workspace with no accounts. */
let empty = false;
const v1 = (path: string, method: string): unknown => {
  if (path === "/channels") return { channels: empty ? [] : V1_CHANNELS };
  if (path.startsWith("/posts?")) return { posts: empty ? [] : V1_POSTS };
  if (path === `/posts/${POST_ID}` && method === "GET") return { post: V1_POSTS[0] };
  if (path === "/queue") return { publish_at: soon(5) };
  if (path.startsWith("/analytics") && empty) return { analytics: { current: { posts: 0, reach: 0, engagements: 0, engagement_rate: 0, posts_with_results: 0 }, previous: { posts: 0, reach: 0, engagements: 0, engagement_rate: 0, posts_with_results: 0 }, best_times: [], top_posts: [] } };
  if (path.startsWith("/analytics")) return { analytics: { current: { posts: 12, reach: 18420, engagements: 760, engagement_rate: 0.041, posts_with_results: 10 }, previous: { posts: 9, reach: 15100, engagements: 610, engagement_rate: 0.04, posts_with_results: 8 }, best_times: [{ weekday: "Tue", hour: 9 }], top_posts: [{ id: "post_9", channel_id: "ch_1", published_at: soon(-48), text: "We turned off paid social for 2 weeks. Here's what happened.", url: null, engagements: 412, engagement_rate: 0.068 }] } };
  if (path.startsWith("/inbox/thread")) return { post: { text: "We turned off paid social for 2 weeks.", url: null }, items: [V1_ITEM] };
  if (path.startsWith("/inbox?") && empty) return { threads: [], open_count: 0, errors: {} };
  if (path.startsWith("/inbox?")) return { threads: [{ channel_id: "ch_1", thread_id: "urn:li:1", last: V1_ITEM, count: 1, open_count: 1 }], open_count: 1, errors: {} };
  return null;
};
const partner = createServer((req, res) => {
  const send = (body: unknown) => res.writeHead(HTTP_OK, { "content-type": "application/json" }).end(JSON.stringify(body));
  if ((req.url ?? "").startsWith("/api/v1")) {
    const path = (req.url ?? "").replace("/api/v1", "");
    partnerHits.push(`${req.method} v1${path}`);
    const body = v1(path, req.method ?? "GET");
    return body ? send(body) : res.writeHead(HTTP_NOT_FOUND, { "content-type": "application/json" }).end(JSON.stringify({ error: { code: "not_found", message: "Not found" } }));
  }
  const path = (req.url ?? "").replace("/api/partner", "");
  partnerHits.push(`${req.method} ${path}`);
  if (path === "/networks") return send({ networks: [{ id: "linkedin", name: "LinkedIn", kind: "profile" }, { id: "x", name: "X", kind: "profile" }, { id: "instagram", name: "Instagram", kind: "profile" }] });
  if (path === "/brands/brand_1" && empty) return send({ id: "brand_1", status: "active", channels: [] });
  if (path === "/brands/brand_1") return send({ id: "brand_1", status: "active", channels: [{ id: "ch_1", network: "LinkedIn", name: "Acme", status: "active" }, { id: "ch_2", network: "X", name: "@acme", status: "reconnect" }] });
  if (path === "/brands/brand_1/connect/start") return send({ url: `${base}/social/accounts?cb_status=pick&network=instagram&pick=tok_1` });
  if (path === "/connect/pick/tok_1" && req.method === "GET") return send({ network: "instagram", options: [{ id: "ig_1", name: "acme.studio" }, { id: "ig_2", name: "acme.events" }] });
  if (path === "/connect/pick/tok_1") return send({ channels: [{ id: "ch_3", network: "Instagram", name: "acme.studio", status: "active" }] });
  return res.writeHead(HTTP_NOT_FOUND, { "content-type": "application/json" }).end(JSON.stringify({ error: { code: "not_found", message: "Not found" } }));
}).listen(partnerPort);
/** Starts `next dev` and waits for it; a dev server that stops on its first try gets one more. */
const startApp = async (tries = 0): Promise<void> => {
  const app = spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev", "-p", String(appPort)], { env: { ...process.env, ...st.env, SECRETS_KEY: SECRET, APP_URL: base, CAPYBAROAR_URL: `http://localhost:${partnerPort}`, CAPYBAROAR_PARTNER_KEY: "cb_partner_test", NEXT_TELEMETRY_DISABLED: "1" }, stdio: ["ignore", "ignore", "ignore"], detached: true });
  kids.push(app);
  let exited = false;
  app.on("exit", () => (exited = true));
  try {
    await until(async () => exited || (await fetch(`${base}/forms`)).ok, DEV_WAIT_MS, "next dev");
  } catch (e) {
    if (tries) throw e;
  }
  if (!exited) return;
  if (tries) throw new Error("next dev stopped");
  return startApp(tries + 1);
};
await startApp();

const db = new pg.Client({ connectionString: st.pg });
await db.connect();
const q = async (sql: string, p: unknown[] = []) => (await db.query(sql, p)).rows;
const browser = await pw.chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
const page = await browser.newPage({ viewport: { width: OPEN_WIDTH, height: HEIGHT } });
const errors: string[] = [];
page.on("pageerror", (e) => errors.push(e.message));
await page.goto(base);
await page.evaluate(([k, v]) => localStorage.setItem(k, v), [st.storageKey, JSON.stringify(st.session)]);
const shot = async (name: string) => (SHOTS ? void (await page.screenshot({ path: join(SHOTS, `${name}.png`) })) : undefined);
/** No button or text runs past the right edge of its card. A box that scrolls sideways on its own is fine. */
const spills = () =>
  page.evaluate((cut) =>
    [...document.querySelectorAll("main button, main a, main h1, main h2, main h3, main span, main label, aside button, aside span")]
      .filter((el) => {
        if (el.closest(".overflow-x-auto")) return false;
        const r = el.getBoundingClientRect();
        const box = el.closest("section, [class*=rounded]")?.getBoundingClientRect();
        return r.width > 0 && box && r.right > box.right + 1;
      })
      .map((el) => (el.textContent ?? "").slice(0, cut)),
    SNIPPET,
  );
/** Opens a Campaigns page, or any page when `path` starts with a slash. */
const open = async (waitFor: string, path = "") => {
  errors.length = 0;
  await page.goto(path.startsWith("/") ? `${base}${path}` : `${base}/campaigns${path ? `/${path}` : ""}`);
  await page.getByText(waitFor).first().waitFor({ timeout: PAGE_WAIT_MS });
  await page.waitForTimeout(SETTLE_MS);
};
const views = ["light", "dark"].flatMap((theme) => [OPEN_WIDTH, FOLDED_WIDTH].map((width) => ({ theme, width })));
/** Opens a Campaigns page at every width and theme, checks it, and saves a picture named `name`. */
const everyView = (name: string, waitFor: string, also: () => Promise<void> = async () => {}, path = "") =>
  inOrder(views, async ({ theme, width }) => {
    await page.evaluate((t) => localStorage.setItem("claritia:theme", t), theme);
    await page.setViewportSize({ width, height: HEIGHT });
    const where = `${name} (${theme}, ${width}px)`;
    if (!(await tried(() => open(waitFor, path), `${where} opens`))) return;
    await also();
    check(errors.length === 0, `${where} has no page errors${errors.length ? `: ${errors[0]}` : ""}`);
    const spilled = await spills();
    check(spilled.length === 0, `${where} has nothing spilling${spilled.length ? `: ${spilled.slice(0, SHOWN_SPILLS).join(" | ")}` : ""}`);
    await shot(`${name}-${theme}-${width}`);
  });

try {
  await page.goto(`${base}/`);
  await until(async () => (await q(`select 1 from workspace_members where user_id = $1`, [st.user.id])).length > 0, PAGE_WAIT_MS, "the workspace");
  const ws = (await q(`select workspace_id from workspace_members where user_id = $1`, [st.user.id]))[0].workspace_id as string;
  await q(`update workspaces set named = true, name = 'Acme' where id = $1`, [ws]);

  // No campaigns yet: the first screen, with Tia beside it.
  await everyView("start", "Plan your next campaign", async () => {
    check((await page.getByRole("textbox", { name: "Ask Tia" }).count()) === 1, "Tia sits beside the first screen");
    check((await page.getByRole("dialog").count()) === 0, "no name box");
    check((await page.getByRole("button", { name: "Social accounts" }).count()) === 0, "social accounts live in Social now");
    check((await page.getByText(/Blog posts|Arrowsterr/).count()) === 0, "no blog posts or Arrowsterr");
    check((await page.getByText(/capybaroar/i).count()) === 0, "the tool behind social accounts isn't named");
  });

  // A campaign Tia planned: pieces in three apps, tasks, a chat with what she made, and tagged form fills.
  const plan = (
    await q(
      `insert into campaign_plans (workspace_id, name, status, starts_on, ends_on, goal, goal_count, brief, tag, audience, channels, made_by)
       values ($1, 'Attribution Webinar', 'planning', current_date, current_date + 20, 'sign-ups', 300,
               'A live webinar on how a small team can see which emails and posts bring in leads.', 'webinar-dec',
               '["Newsletter subscribers","Trial sign-ups"]', '{email,linkedin,x,blog}', 'tia') returning id`,
      [ws],
    )
  )[0].id as string;
  const pieces = [
    ["form", "claritia", "Webinar sign-up", 0, "live", "tia"],
    ["email", "claritia", "Invite: see which emails bring leads", 1, "scheduled", "person"],
    ["social", "capybaroar", "LinkedIn announcement", 1, "draft", "tia"],
    ["social", "capybaroar", "X thread, 5 posts", 4, "draft", "tia", POST_ID],
    ["blog", "arrowsterr", "Which emails bring in leads?", 3, "draft", "tia"],
    ["workflow", "claritia", "Reminders: 1 day and 1 hour before", 16, "ready", "tia"],
    ["email", "claritia", "Replay and slides", 18, "draft", "tia"],
  ] as const;
  // The LinkedIn piece isn't made yet (no post), so it opens in the piece editor; the X thread is a post in Social.
  await inOrder([...pieces], async ([kind, app, title, days, status, by, ref]) => {
    await q(`insert into campaign_items (plan_id, workspace_id, kind, app, title, goes_out, status, made_by, ref) values ($1, $2, $3, $4, $5, now() + make_interval(days => $6), $7, $8, $9)`, [plan, ws, kind, app, title, days, status, by, ref ?? (kind === "email" ? randomUUID() : app === "arrowsterr" ? "ext-1" : "")]);
  });
  await q(`insert into campaign_tasks (plan_id, workspace_id, text, done) values ($1, $2, 'Book the speaker', true), ($1, $2, 'Approve the invite email', false)`, [plan, ws]);
  const social = (await q(`select id from campaign_items where plan_id = $1 and title = 'LinkedIn announcement'`, [plan]))[0].id as string;
  const made = [{ verb: "Made", kind: "Campaign", name: "Attribution Webinar", href: `/campaigns/${plan}` }, { verb: "Made", kind: "Social post", name: "LinkedIn announcement", href: `/campaigns/${plan}/piece/${social}` }];
  await q(`insert into agent_chats (workspace_id, user_id, plan_id, title, messages) values ($1, $2, $3, 'Plan the webinar', $4)`, [ws, st.user.id, plan, JSON.stringify([{ role: "user", text: "Plan a webinar on Dec 10 with 300 sign-ups" }, { role: "assistant", text: "Here's the plan: 7 pieces on one calendar.", made }])]);
  const form = (await q(`insert into forms (workspace_id, name) values ($1, 'Webinar sign-up') returning id`, [ws]))[0].id as string;
  await q(`insert into submissions (workspace_id, form_id, form_version, idem_key, hidden) select $1, $2, 1, gen_random_uuid()::text, jsonb_build_object('utm_campaign', 'webinar-dec', 'utm_source', s) from unnest(array['email','email','linkedin']) s`, [ws, form]);
  await q(`insert into tia_notes (workspace_id, kind, text) values ($1, 'goal', '300 sign-ups for each webinar')`, [ws]);

  await everyView("list", "Attribution Webinar", async () => {
    check((await page.getByText("Planning").count()) > 0, "the table shows the status");
    check((await page.getByText(" of 300", { exact: true }).count()) > 0 && (await page.getByRole("meter", { name: "Goal progress" }).count()) > 0, "the table shows the way toward the goal");
    check((await page.getByRole("button", { name: "Open in Social" }).count()) > 0, "Action items send social drafts to Social");
    check((await page.getByRole("tablist", { name: "Views" }).count()) === 1, "the home has saved views");
    check((await page.getByRole("button", { name: "All tasks" }).count()) === 1, "the home opens All tasks");
  });

  await everyView(
    "campaign",
    "Action items",
    async () => {
      check((await page.getByRole("button", { name: "2 audiences" }).count()) === 1, "the facts line counts the audiences");
      check((await page.getByRole("tab", { name: /Pieces/ }).count()) === 1 && (await page.getByRole("tab", { name: /Activity/ }).count()) === 1, "the campaign has its tabs");
      check((await page.getByText("3 / 300").count()) > 0 && (await page.getByRole("meter", { name: "Goal progress" }).count()) > 0, "the goal bar counts tagged fills against the goal");
      check((await page.getByText("Where it stands").count()) === 0, "no summary panel");
      check((await page.getByRole("button", { name: "Approve all 4" }).count()) === 1, "Action items hold the drafts");
      check((await page.getByRole("button", { name: "Open in Social" }).count()) === 1, "a social draft can be opened in Social");
      check((await page.getByRole("region", { name: "Brief" }).locator("dt, dd").count()) > 0, "the brief reads as a card");
    },
    plan,
  );

  await page.evaluate(() => localStorage.setItem("claritia:theme", "light"));
  await page.setViewportSize({ width: OPEN_WIDTH, height: HEIGHT });
  await open("Action items", plan);
  await page.getByRole("button", { name: "2 audiences" }).click();
  check((await page.getByRole("textbox", { name: "Audience" }).inputValue()) === "Newsletter subscribers, Trial sign-ups", "the facts line opens the audiences by name");
  await page.getByRole("group", { name: "Channels" }).getByRole("button", { name: "Threads" }).click();
  await shot("campaign-details-light-1440");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await until(async () => ((await q(`select channels from campaign_plans where id = $1`, [plan]))[0].channels as string[]).includes("threads"), PAGE_WAIT_MS, "the channels to save");
  await page.getByRole("button", { name: "Change", exact: true }).first().click();
  check((await page.getByRole("textbox", { name: "Ask Tia" }).inputValue()).startsWith('Change "'), "Change hands the piece to Tia");
  check((await page.getByRole("link", { name: /LinkedIn announcement/ }).count()) > 0, "her chat opens, and her reply shows what she made as a link");
  await page.getByRole("button", { name: "Approve", exact: true }).first().click();
  await page.getByRole("button", { name: "Approve all 3" }).waitFor({ timeout: PAGE_WAIT_MS });
  const readyCount = async () => (await q(`select count(*)::int n from campaign_items where plan_id = $1 and status = 'ready'`, [plan]))[0].n as number;
  check(await tried(() => until(async () => (await readyCount()) === 2, PAGE_WAIT_MS, "the approval to save"), "Approve saves"), "Approve marks the piece ready");
  await page.getByRole("tab", { name: /Tasks/ }).click();
  await page.getByText("Book the speaker").first().waitFor({ timeout: PAGE_WAIT_MS });
  check((await page.getByText("Approve the invite email").count()) > 0, "the Tasks tab lists the tasks");
  await shot("campaign-tasks-light-1440");
  await page.getByText("Approve the invite email").first().click();
  await tried(() => page.getByRole("dialog").getByRole("region", { name: "Comments" }).first().waitFor({ timeout: PAGE_WAIT_MS }), "a task opens in a peek");
  check(page.url().includes("/task/"), "the peek has its own address");
  await shot("task-peek-light-1440");
  await page.keyboard.press("Escape");
  await page.getByRole("tab", { name: /Docs/ }).click();
  await page.waitForTimeout(SETTLE_MS);
  check(errors.length === 0, `the Docs tab has no page errors${errors.length ? `: ${errors[0]}` : ""}`);
  await shot("campaign-docs-light-1440");
  await page.getByRole("tab", { name: /Pieces/ }).click();
  await page.waitForTimeout(SETTLE_MS);
  check((await page.getByText("X thread, 5 posts").count()) > 0, "the Pieces tab lists the pieces");
  await shot("campaign-pieces-light-1440");
  await page.getByRole("tab", { name: /Calendar/ }).click();
  await page.waitForTimeout(SETTLE_MS);
  check((await page.getByRole("button", { name: /Which emails bring in leads/ }).count()) > 0, "the calendar shows the pieces on their days");
  check((await page.getByRole("tab", { name: "Campaign", exact: true }).count()) + (await page.getByRole("radio", { name: "Campaign", exact: true }).count()) + (await page.getByRole("button", { name: "Campaign", exact: true }).count()) > 0, "it opens on the campaign's own weeks");
  check(errors.length === 0, `the calendar has no page errors${errors.length ? `: ${errors[0]}` : ""}`);
  await shot("calendar-light-1440");
  await page.getByRole("tab", { name: /Overview/ }).click();
  await page.waitForTimeout(SETTLE_MS);
  await page.getByRole("button", { name: /^Notifications/ }).click();
  await page.waitForTimeout(SETTLE_MS);
  check(errors.length === 0, `the alerts bell opens without errors${errors.length ? `: ${errors[0]}` : ""}`);
  await shot("alerts-light-1440");
  await page.keyboard.press("Escape");
  await everyView("all-tasks", "My tasks", async () => {
    await page.getByRole("tablist", { name: "Views" }).getByRole("tab", { name: "All tasks" }).click();
    await tried(() => page.getByText("Approve the invite email").first().waitFor({ timeout: PAGE_WAIT_MS }), "the All tasks view lists every task");
  }, "tasks");

  await page.evaluate(() => localStorage.setItem("claritia:theme", "light"));
  await page.setViewportSize({ width: OPEN_WIDTH, height: HEIGHT });
  await open("Action items", plan);
  await page.getByRole("button", { name: "LinkedIn announcement" }).first().click();
  await page.getByText("Connect your social accounts in Social › Accounts").first().waitFor({ timeout: PAGE_WAIT_MS });
  check((await page.getByRole("button", { name: "Connect accounts" }).count()) === 1, "the social piece offers Connect accounts");
  check(page.url().includes(`/campaigns/${plan}/piece/${social}`), "a piece opens in its editor");
  await shot("piece-light-1440");

  // A campaign Tia is at work on (docs/tia-works-plan.md): one old task with three emails and a note full of marks, one
  // she's on, one she's stuck on, and pieces nobody has written.
  const audit = (await q(`insert into campaign_plans (workspace_id, name, status, starts_on, ends_on, goal, brief, tag, channels, made_by, owner_id) values ($1, 'Marketing audit offer', 'planning', current_date, current_date + 20, 'orders', $2, 'audit', '{email,linkedin}', 'tia', $3) returning id`, [ws, [
    "Who it's for: marketing leaders and founders at B2B teams who can't say what their marketing brings in.",
    "The one thing they should do: order the marketing audit.",
    "The offer: a $490 audit of ads, website, emails and tracking. It comes off the first month for anyone who hires us.",
    "The idea: most teams know what they spent. Few know what it brought in.",
    "Proof to use: the findings page from the last audit, with the client's name removed.",
    "Tone: plain, friendly, sure of itself.",
  ].join("\n"), st.user.id]))[0].id as string;
  await q(`insert into brand_kits (workspace_id, name, tokens) values ($1, 'Northline', $2)`, [ws, JSON.stringify({ text: "#111b33", muted: "#52607a", background: "#ffffff", accent: "#1f49d6", buttonBg: "#1f49d6", buttonText: "#ffffff" })]);
  await q(`update auth.users set raw_user_meta_data = coalesce(raw_user_meta_data, '{}') || '{"picture":"https://photos.example/none.jpg"}' where id = $1`, [st.user.id]);
  const auditPiece = async (kind: string, title: string, day: number, status = "idea", ref = "") => (await q(`insert into campaign_items (plan_id, workspace_id, kind, app, title, goes_out, status, made_by, ref) values ($1, $2, $3, $4, $5, date_trunc('day', now()) + make_interval(days => $6, hours => 9), $7, 'tia', $8) returning id`, [audit, ws, kind, kind === "social" ? "capybaroar" : "claritia", title, day, status, ref]))[0].id as string;
  const mails: { kind: string; name: string; href: string }[] = [];
  await inOrder([["audit-offer", "Email 1: Marketing is your edge now", 4], ["audit-week", "Email 2: What happens in the week", 7], ["audit-choice", "Email 3: Do it yourself or hand it over", 11]] as [string, string, number][], async ([key, title, day]) => {
    const spec = readComposeSpec(SAMPLES[key]!);
    if ("error" in spec) throw new Error(spec.error);
    const id = (await q(`insert into emails (workspace_id, name, subject, preheader, html, text, kind, status, doc) values ($1, $2, $3, '', '', '', 'broadcast', 'draft', $4) returning id`, [ws, title, SAMPLES[key]!.subject, JSON.stringify(composeEmail(spec))]))[0].id as string;
    mails.push({ kind: "Email", name: title, href: `/emails/campaigns/${id}` });
    await auditPiece("email", title, day, "draft", id);
  });
  await auditPiece("form", "Audit order form", 2);
  const onIt = await auditPiece("email", "Email 4: Last call", 14);
  const stuckOn = await auditPiece("social", "LinkedIn: The audit in one picture", 5);
  await auditPiece("social", "LinkedIn: What we find most often", 9);
  await auditPiece("social", "LinkedIn: Last week to order", 13);
  const note = "I wrote three emails.\n\n- **Email 1 (Tue 29 Dec):** the offer\n\nCheck: the page the buttons open, northline.example/audit\nCheck: the price, $490\nMade: Email Email 1: Marketing is your edge now";
  const tia = (text: string, status: string, note = "", made: unknown[] = [], piece: string | null = null) => q(`insert into campaign_tasks (plan_id, workspace_id, text, assignee, status, tia_note, tia_made, item_id) values ($1, $2, $3, 'tia', $4, $5, $6, $7)`, [audit, ws, text, status, note, JSON.stringify(made), piece]);
  await tia("Write the three emails", "review", note, mails);
  await tia("Write Email 4: Last call", "doing", "", [], onIt);
  await tia("Write LinkedIn: The audit in one picture", "blocked", "I need a LinkedIn account connected in Social.", [], stuckOn);
  // Everyone has their own photo: the one they sign in with.
  await page.route("https://photos.example/**", (r) => r.fulfill({ path: "public/email/photos/designer-smiling-desk.jpg" }));
  await everyView("tia-work", "Tia wrote 3 emails", async () => {
    const work = page.getByRole("region", { name: "Work by Tia" });
    await tried(() => work.locator("iframe").nth(2).waitFor({ timeout: PAGE_WAIT_MS }), "each email she wrote is drawn");
    check((await work.getByRole("button", { name: "Approve", exact: true }).count()) === 3, "each has Approve");
    check((await work.getByRole("list", { name: "To check" }).getByRole("listitem").count()) === 2, "what to check is a short list");
    check((await page.getByText(/\*\*|Email Email|Made:/).count()) === 0, "no raw marks and no doubled word");
    check((await page.locator("[data-piece]").filter({ hasText: "Email 1" }).count()) === 0, "a draft in her card isn't listed again");
    check((await page.getByText("3 of 8 written").count()) === 1, "the count is of what's written");
    check((await page.locator("[data-piece]").filter({ hasText: "Email 4" }).getByRole("status").innerText()).includes("Tia is writing"), "a piece she's on says so");
    check((await page.locator("[data-piece]").filter({ hasText: "one picture" }).getByRole("button", { name: "Help Tia" }).count()) === 1, "a piece she's stuck on says what she needs");
    check((await page.getByRole("button", { name: "Write all 3" }).count()) === 1, "Write all holds only what nobody is writing");
    check((await page.getByRole("region", { name: "Brief" }).locator("dt").allInnerTexts()).join() === "Audience,Call to action,Offer,Message,Proof,Tone", "each line of the brief has its short name");
    check(await page.getByRole("group", { name: "Campaign details" }).locator("img").first().evaluate((i) => (i as HTMLImageElement).naturalWidth > 0), "the owner shows with their own photo");
  }, audit);
  await page.evaluate(() => localStorage.setItem("claritia:theme", "light"));
  await page.setViewportSize({ width: OPEN_WIDTH, height: HEIGHT });
  await open("Tia wrote 3 emails", audit);
  const auditTasks = async (where: string) => (await q(`select count(*)::int n from campaign_tasks where plan_id = $1 and ${where}`, [audit]))[0].n as number;
  const brief = page.getByRole("region", { name: "Brief" });
  await brief.getByRole("button", { name: "Edit" }).click();
  await brief.locator(".doc-prose p").last().click();
  await page.keyboard.press("End");
  await page.keyboard.type(" Never pushy.");
  await shot("brief-edit-light-1440");
  await brief.getByRole("button", { name: "Done" }).click();
  await tried(() => brief.locator("dd").filter({ hasText: "Never pushy." }).waitFor({ timeout: PAGE_WAIT_MS }), "Done shows what was typed");
  check(await tried(() => until(async () => (await q(`select count(*)::int n from campaign_plans where id = $1 and brief like '%Never pushy.'`, [audit]))[0].n === 1, PAGE_WAIT_MS, "the brief"), "the brief"), "and it's saved");
  await page.getByRole("button", { name: "Write all 3" }).click();
  check(await tried(() => until(async () => (await auditTasks("assignee = 'tia' and item_id is not null and status = 'todo'")) === 3, PAGE_WAIT_MS, "her three tasks"), "Write all"), "Write all gives Tia one task per piece");
  await tried(() => page.getByText("Tia is writing").nth(3).waitFor({ timeout: PAGE_WAIT_MS }), "all four say Tia is writing");
  await page.getByRole("region", { name: "Work by Tia" }).getByRole("button", { name: "Approve all 3" }).click();
  check(await tried(() => until(async () => (await auditTasks("text = 'Write the three emails' and status = 'done'")) === 1, PAGE_WAIT_MS, "the task to finish"), "Approve all"), "approving every draft finishes her task");
  check((await q(`select count(*)::int n from campaign_items where plan_id = $1 and status = 'ready'`, [audit]))[0].n === 3, "and the three pieces are ready");
  await page.getByRole("region", { name: "Work by Tia" }).waitFor({ state: "detached", timeout: PAGE_WAIT_MS });
  await shot("tia-work-after-light-1440");
  await page.getByRole("button", { name: "Help Tia" }).click();
  await page.getByRole("button", { name: "Try again" }).waitFor({ timeout: PAGE_WAIT_MS });
  await page.waitForTimeout(SETTLE_MS);
  await shot("tia-help-light-1440");
  await page.getByRole("button", { name: "Try again" }).click();
  check(await tried(() => until(async () => (await q(`select count(*)::int n from jobs where kind = 'campaign_task_tia' and payload->>'task_id' = (select id::text from campaign_tasks where plan_id = $1 and item_id = $2)`, [audit, stuckOn]))[0].n === 1, PAGE_WAIT_MS, "her job"), "Try again"), "Try again gives the task back to Tia");

  await everyView("notes", "300 sign-ups for each webinar", async () => {}, "notes");

  // Social accounts: the workspace's brand is saved, its accounts listed, and a connect comes back with a pick.
  const src = (await q(`insert into sources (workspace_id, kind, name, status) values ($1, 'capybaroar', 'Social accounts', 'active') returning id`, [ws]))[0].id as string;
  await q(`insert into source_secrets (source_id, sealed) values ($1, $2)`, [src, seal(JSON.stringify({ type: "key", values: { api_key: "cbr_brand_test", brand_id: "brand_1" } }), SECRET)]);
  await everyView("accounts", "Add an account", async () => {
    check(page.url().includes("/social/accounts"), "the old Campaigns address opens Social › Accounts");
    check((await page.getByText("Reconnection required").count()) === 1, "an account that lost access says Needs reconnect");
    check((await page.getByRole("button", { name: "Disconnect" }).count()) === 2, "each account can be disconnected");
    check((await page.getByText(/capybaroar/i).count()) === 0, "the tool behind social accounts isn't named");
  }, "accounts");
  await page.getByRole("button", { name: "Instagram" }).first().click();
  await page.getByText("Choose Instagram accounts").waitFor({ timeout: PAGE_WAIT_MS });
  await page.getByRole("checkbox", { name: "acme.studio" }).click();
  check(partnerHits.includes("POST /brands/brand_1/connect/start"), "a network button starts the connect for the workspace's brand");
  check(!page.url().includes("cb_status"), "the address is cleaned after the return");
  await shot("accounts-pick-light-1440");
  await page.getByRole("button", { name: "Connect 1" }).click();
  await until(async () => partnerHits.includes("POST /connect/pick/tok_1"), PAGE_WAIT_MS, "the pick");
  check(errors.length === 0, `the accounts page has no page errors${errors.length ? `: ${errors[0]}` : ""}`);

  // Social, against the v1 stand-in: the week, the list, one post, the inbox and the numbers.
  await everyView("social-calendar", "Approve 1", async () => {
    check((await page.getByRole("button", { name: "Approve 1", exact: true }).count()) === 1, "the calendar offers to approve the draft");
    check((await page.getByText(/capybaroar/i).count()) === 0, "the tool behind Social isn't named");
  }, "/social");
  await everyView("social-posts", "Why your dashboard and your bank account disagree.", async () => {
    check((await page.getByText("X signed out. Reconnect @acme.").count()) === 1, "a failed post says why");
    check((await page.getByRole("button", { name: "Try again" }).count()) === 1, "a failed post can go out again");
  }, "/social/posts");
  await everyView("social-post", "Send date", async () => {
    check((await page.getByRole("textbox", { name: "Post" }).inputValue()).startsWith("Most teams"), "the editor holds the post");
    check((await page.getByText("X thread, 5 posts").count()) + (await page.getByText("Attribution Webinar").count()) > 0, "the post shows its campaign");
  }, `/social/post/${POST_ID}`);
  await everyView("social-inbox", "Will the replay be up for people in APAC?", async () => {
    check((await page.getByRole("button", { name: "Write with Tia" }).count()) === 1, "Tia can write the reply");
  }, "/social/inbox");
  await everyView("social-analytics", "Social sign-ups", async () => {
    check((await page.getByText("18,420").count()) >= 1, "the reach shows");
    check((await page.getByText("Tue 9:00").count()) === 1, "the best time shows");
  }, "/social/analytics");

  // Tia's chat box: the Claude model picker, attach and send.
  await everyView("chat", "Assign a task to Tia", async () => {
    check((await page.getByRole("button", { name: "Attach a file" }).count()) === 1, "the chat box can attach a file");
    check((await page.getByRole("button", { name: "Send", exact: true }).isDisabled()), "Send waits for words");
    await page.getByRole("button", { name: "Model" }).click();
    await page.waitForTimeout(SETTLE_MS);
    const names = await page.getByRole("option").allTextContents();
    check(["Opus 5.5", "Sonnet 5.5", "Haiku 5.5"].every((n) => names.some((o) => o.includes(n))), "the model menu lists Opus, Sonnet and Haiku");
    check((await page.getByRole("img", { name: "Claude" }).count()) > 0, "the menu shows Claude's logo");
    await shot(`chat-models-${await page.evaluate(() => localStorage.getItem("claritia:theme"))}-${page.viewportSize()?.width}`);
    await page.keyboard.press("Escape");
  }, "/chat");

  // TOUR=1 saves a picture of every sidebar page, in light and dark at 1440px, to look over the whole app.
  if (process.env.TOUR) {
    const TOUR_PAGES = ["/chat", "/campaigns", "/social", "/social/posts", "/social/inbox", "/social/analytics", "/social/accounts", "/emails/audiences", "/emails/campaigns", "/emails/analytics", "/emails/automations", "/forms", "/pages", "/pages/sites", "/ads", "/apps", "/settings"];
    await page.setViewportSize({ width: OPEN_WIDTH, height: HEIGHT });
    await inOrder(["light", "dark"].flatMap((theme) => TOUR_PAGES.map((path) => ({ theme, path }))), async ({ theme, path }) => {
      await page.evaluate((t) => localStorage.setItem("claritia:theme", t), theme);
      await page.goto(`${base}${path}`);
      await page.waitForTimeout(SETTLE_MS);
      await shot(`tour-${theme}-${path.slice(1).replace(/\//g, "-")}`);
    });
  }

  // No accounts: each page still shows itself, under one line to connect an account.
  empty = true;
  const bare: [string, string][] = [["calendar", "/social"], ["posts", "/social/posts"], ["inbox", "/social/inbox"], ["analytics", "/social/analytics"], ["post", "/social/post/new"]];
  await inOrder(bare, ([name, path]) =>
    everyView(`social-none-${name}`, "Connect an account to get started.", async () => {
      check((await page.getByRole("button", { name: "Connect an account" }).count()) === 1, `${name} offers to connect an account`);
      check((await page.getByRole("button", { name: "New post" }).count()) === 0, `${name} hides New post with no accounts`);
      check((await page.getByText("Post to every network from one calendar").count()) === 0, `${name} shows its own screen`);
      check((await page.getByText("Reach").count()) + (await page.getByRole("tab").count()) === 0, `${name} shows no data or tabs`);
    }, path),
  );
} catch (e) {
  check(false, `the check ran: ${(e as Error).message}`);
} finally {
  await browser.close();
  partner.close();
  await db.end();
  stop();
}
console.log(failures.length ? `${failures.length} failed` : "all passed");
process.exit(failures.length ? 1 : 0);
