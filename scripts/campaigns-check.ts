// Campaigns that Tia plans (216, docs/tia-campaigns-plan.md), in a real browser against the whole app: the local stack
// and `next dev`, signed in as one test user. With no campaigns: the first screen. With one: the table, the campaign's
// page (properties, brief, the plan as a table and a calendar, tasks, results counted from tagged form fills) with Tia
// on the right showing what she made as links, Tia's notes, a social piece that asks to connect social accounts, and
// Campaigns › Social accounts against a stand-in for the partner API: the list, Needs reconnect, and a connect that
// comes back with accounts to pick. No page
// errors and nothing spilling out of its box, at 1440px and 1024px, in light and dark.
//   POSTGREST_BIN=… CHROMIUM_PATH=… node scripts/campaigns-check.ts   (SHOTS=dir saves screenshots)

import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pg from "pg";
import { seal } from "../src/lib/seal.ts";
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

// A stand-in for the social partner API: networks, one brand with two accounts, a connect that returns a pick.
const partnerPort = appPort + 1;
const partnerHits: string[] = [];
const partner = createServer((req, res) => {
  const path = (req.url ?? "").replace("/api/partner", "");
  partnerHits.push(`${req.method} ${path}`);
  const send = (body: unknown) => res.writeHead(HTTP_OK, { "content-type": "application/json" }).end(JSON.stringify(body));
  if (path === "/networks") return send({ networks: [{ id: "linkedin", name: "LinkedIn", kind: "profile" }, { id: "x", name: "X", kind: "profile" }, { id: "instagram", name: "Instagram", kind: "profile" }] });
  if (path === "/brands/brand_1") return send({ id: "brand_1", status: "active", channels: [{ id: "ch_1", network: "LinkedIn", name: "Acme", status: "active" }, { id: "ch_2", network: "X", name: "@acme", status: "reconnect" }] });
  if (path === "/brands/brand_1/connect/start") return send({ url: `${base}/campaigns/accounts?cb_status=pick&network=instagram&pick=tok_1` });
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
  page.evaluate(() =>
    [...document.querySelectorAll("main button, main a, main h1, main h2, main h3, main span, main label, aside button, aside span")]
      .filter((el) => {
        if (el.closest(".overflow-x-auto")) return false;
        const r = el.getBoundingClientRect();
        const box = el.closest("section, [class*=rounded]")?.getBoundingClientRect();
        return r.width > 0 && box && r.right > box.right + 1;
      })
      .map((el) => (el.textContent ?? "").slice(0, SNIPPET)),
  );
const open = async (waitFor: string, path = "") => {
  errors.length = 0;
  await page.goto(`${base}/campaigns${path ? `/${path}` : ""}`);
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

const SIGNUPS = 3;
try {
  await page.goto(`${base}/`);
  await until(async () => (await q(`select 1 from workspace_members where user_id = $1`, [st.user.id])).length > 0, PAGE_WAIT_MS, "the workspace");
  const ws = (await q(`select workspace_id from workspace_members where user_id = $1`, [st.user.id]))[0].workspace_id as string;
  await q(`update workspaces set named = true, name = 'Acme' where id = $1`, [ws]);

  // No campaigns yet: the first screen, with Tia beside it.
  await everyView("start", "What are we launching?", async () => {
    check((await page.getByRole("textbox", { name: "Ask Tia" }).count()) === 1, "the first screen is one prompt to Tia");
    check((await page.getByRole("dialog").count()) === 0, "no name box");
    check((await page.getByRole("button", { name: "Connect accounts" }).count()) === 1, "social posts ask to connect accounts");
    check((await page.getByRole("button", { name: "Connect", exact: true }).count()) === 1, "Arrowsterr shows Connect");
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
    ["social", "capybaroar", "X thread, 5 posts", 4, "draft", "tia"],
    ["blog", "arrowsterr", "Which emails bring in leads?", 3, "draft", "tia"],
    ["workflow", "claritia", "Reminders: 1 day and 1 hour before", 16, "ready", "tia"],
    ["email", "claritia", "Replay and slides", 18, "draft", "tia"],
  ] as const;
  await inOrder([...pieces], async ([kind, app, title, days, status, by]) => {
    await q(`insert into campaign_items (plan_id, workspace_id, kind, app, title, goes_out, status, made_by, ref) values ($1, $2, $3, $4, $5, now() + make_interval(days => $6), $7, $8, $9)`, [plan, ws, kind, app, title, days, status, by, app === "claritia" ? "" : "ext-1"]);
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
    check((await page.getByText(`${SIGNUPS} / 300`, { exact: true }).count()) > 0, "the table shows the sign-ups");
  });

  await everyView(
    "campaign",
    "Needs you",
    async () => {
      check((await page.getByText("Newsletter subscribers, Trial sign-ups").count()) > 0, "the audience shows as text");
      check((await page.getByText("X thread, 5 posts").count()) > 0, "the plan lists the pieces");
      check((await page.getByText("Book the speaker").count()) > 0, "the tasks show");
      check((await page.getByText(`of 300 sign-ups`).count()) > 0, "the summary counts tagged fills against the goal");
      check((await page.getByRole("button", { name: "Approve all 4" }).count()) === 1, "Needs you holds the 4 drafts");
      check((await page.getByRole("button", { name: "Goes out" }).count()) + (await page.getByRole("textbox", { name: "Brief" }).count()) === 0, "no editing controls until Edit");
      check((await page.getByRole("link", { name: /LinkedIn announcement/ }).count()) > 0, "Tia's reply shows what she made as a link");
    },
    plan,
  );

  await page.evaluate(() => localStorage.setItem("claritia:theme", "light"));
  await page.setViewportSize({ width: OPEN_WIDTH, height: HEIGHT });
  await open("Needs you", plan);
  await page.getByRole("button", { name: "Change", exact: true }).first().click();
  check((await page.getByRole("textbox", { name: "Ask Tia" }).inputValue()).startsWith('Change "'), "Change hands the piece to Tia");
  await page.getByRole("button", { name: "Approve", exact: true }).first().click();
  await page.getByRole("button", { name: "Approve all 3" }).waitFor({ timeout: PAGE_WAIT_MS });
  const approved = (await q(`select count(*)::int n from campaign_items where plan_id = $1 and status = 'ready'`, [plan]))[0].n as number;
  check(approved === 2, "Approve marks the piece ready");
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await page.getByRole("button", { name: "Pick a day" }).or(page.getByRole("button", { name: "Goes out" })).first().waitFor({ timeout: PAGE_WAIT_MS });
  check((await page.getByRole("textbox", { name: "Brief" }).count()) === 1, "Edit opens the fields");
  await shot("campaign-edit-light-1440");
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await page.getByRole("radio", { name: "Calendar" }).or(page.getByRole("button", { name: "Calendar" })).first().click();
  await page.waitForTimeout(SETTLE_MS);
  check((await page.getByRole("button", { name: /Which emails bring in leads/ }).count()) > 0, "the calendar shows the pieces on their days");
  check(errors.length === 0, `the calendar has no page errors${errors.length ? `: ${errors[0]}` : ""}`);
  await shot("calendar-light-1440");

  await page.getByRole("link", { name: /LinkedIn announcement/ }).first().click();
  await page.getByText("Connect your social accounts in Campaigns › Social accounts").first().waitFor({ timeout: PAGE_WAIT_MS });
  check((await page.getByRole("button", { name: "Connect accounts" }).count()) === 1, "the social piece offers Connect accounts");
  check(page.url().includes(`/campaigns/${plan}/piece/${social}`), "a made link opens the piece in its editor");
  await shot("piece-light-1440");

  await everyView("notes", "300 sign-ups for each webinar", async () => {}, "notes");

  // Social accounts: the workspace's brand is saved, its accounts listed, and a connect comes back with a pick.
  const src = (await q(`insert into sources (workspace_id, kind, name, status) values ($1, 'capybaroar', 'Social accounts', 'active') returning id`, [ws]))[0].id as string;
  await q(`insert into source_secrets (source_id, sealed) values ($1, $2)`, [src, seal(JSON.stringify({ type: "key", values: { api_key: "cbr_brand_test", brand_id: "brand_1" } }), SECRET)]);
  await everyView("accounts", "Social accounts", async () => {
    check((await page.getByText("Needs reconnect").count()) === 1, "an account that lost access says Needs reconnect");
    check((await page.getByRole("button", { name: "Disconnect" }).count()) === 2, "each account can be disconnected");
    check((await page.getByText(/capybaroar/i).count()) === 0, "the tool behind social accounts isn't named");
  }, "accounts");
  await page.getByRole("button", { name: "Instagram" }).first().click();
  await page.getByText("Which Instagram accounts?").waitFor({ timeout: PAGE_WAIT_MS });
  await page.getByRole("checkbox", { name: "acme.studio" }).click();
  check(partnerHits.includes("POST /brands/brand_1/connect/start"), "a network button starts the connect for the workspace's brand");
  check(!page.url().includes("cb_status"), "the address is cleaned after the return");
  await shot("accounts-pick-light-1440");
  await page.getByRole("button", { name: "Connect 1" }).click();
  await until(async () => partnerHits.includes("POST /connect/pick/tok_1"), PAGE_WAIT_MS, "the pick");
  check(errors.length === 0, `the accounts page has no page errors${errors.length ? `: ${errors[0]}` : ""}`);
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
