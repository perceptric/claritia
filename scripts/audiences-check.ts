// Audiences as one table (215, docs/audiences-table-plan.md), in a real browser against the whole app: the local stack
// and `next dev`, signed in as one test user. With no people yet (a list made, nobody in it) the start screen shows its
// four cards and no toolbar. With people: the table shows Everyone, a folder's line with its list, Static and Live, and
// the ready-made views; a click opens a list on its own page (Add people, Overview and Ads audiences, Export CSV), a
// segment shows its rules with Change with Tia, Everyone shows the numbers strip and stars, a ready-made view lists only
// its people, and a click on a person opens their panel. No page errors and nothing spilling out of its box, at 1440px
// and 1024px, in light and dark.
//   POSTGREST_BIN=… CHROMIUM_PATH=… node scripts/audiences-check.ts   (SHOTS=dir saves screenshots)

import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pg from "pg";
import pw from "playwright-core";

const failures: string[] = [];
const check = (ok: boolean, what: string) => {
  if (!ok) failures.push(what);
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
};
const POLL_MS = 500;
const STACK_WAIT_MS = 240_000;
const DEV_WAIT_MS = 300_000;
const PAGE_WAIT_MS = 60_000;
const SETTLE_MS = 3000;
const OPEN_WIDTH = 1440;
const FOLDED_WIDTH = 1024;
const HEIGHT = 900;
const PEOPLE = 14;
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
const SECRET = "audiences-check-secrets-key-long-123456";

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

const stack = spawn(process.execPath, ["scripts/local-stack.mjs"], { env: { ...process.env, LOCAL_OUT: out, LOCAL_PORT: String(port), LOCAL_DB: `claritia_audiences_${process.pid}`, PGOPTIONS: "-c client_min_messages=warning" }, stdio: ["ignore", "ignore", "inherit"], detached: true });
kids.push(stack);
await until(async () => existsSync(out), STACK_WAIT_MS, "the local stack");
const st = JSON.parse(readFileSync(out, "utf8")) as { env: Record<string, string>; pg: string; session: object; storageKey: string; user: { id: string } };
rmSync(out, { force: true });
const base = `http://localhost:${appPort}`;
/** Starts `next dev` and waits for it; a dev server that stops on its first try gets one more. */
const startApp = async (tries = 0): Promise<void> => {
  const app = spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev", "-p", String(appPort)], { env: { ...process.env, ...st.env, SECRETS_KEY: SECRET, APP_URL: base, NEXT_TELEMETRY_DISABLED: "1" }, stdio: ["ignore", "ignore", "ignore"], detached: true });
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
const open = async (waitFor: string, path = "audiences") => {
  errors.length = 0;
  await page.goto(`${base}/emails/${path}`);
  await page.getByText(waitFor).first().waitFor({ timeout: PAGE_WAIT_MS });
  await page.waitForTimeout(SETTLE_MS);
};
const views = ["light", "dark"].flatMap((theme) => [OPEN_WIDTH, FOLDED_WIDTH].map((width) => ({ theme, width })));
/** Opens Audiences at every width and theme, checks it, and saves a picture named `name`. */
const everyView = (name: string, waitFor: string, also: () => Promise<void> = async () => {}, path = "audiences") =>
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
  const customers = (await q(`insert into lists (workspace_id, name) values ($1, 'Customers') returning id`, [ws]))[0].id as string;

  // No people yet, one empty list: the start screen, with no toolbar.
  await everyView("start", "Add your first people");
  check((await page.getByText("Import a file").count()) > 0 && (await page.getByText("Connect a form").count()) > 0 && (await page.getByText("Connect an app").count()) > 0 && (await page.getByText("Add by hand").count()) > 0, "the start screen shows its four cards");
  check((await page.locator("main input[type=search], main input[placeholder^='Search']").count()) === 0, "the start screen has no search box");

  // People with emails, opens, a form and a meeting.
  await q(
    `insert into contacts (workspace_id, email, email_clean, first_name, last_name, source, created_at)
     select $1, 'person' || i || '@acme.io', 'person' || i || '@acme.io', (array['Ana','Ben','Cy','Dee','Eve','Finn','Gus'])[1 + i % 7], 'Moss', 'form', now() - make_interval(days => i * 4)
       from generate_series(0, $2::int - 1) i`,
    [ws, PEOPLE],
  );
  await q(`insert into consents (workspace_id, contact_id, channel, basis, status, source) select $1, id, 'email', 'opt_in', 'granted', 'form' from contacts where workspace_id = $1 and email <> 'person3@acme.io'`, [ws]);
  await q(`insert into suppressions (workspace_id, email_clean, reason, source, at) values ($1, 'person3@acme.io', 'unsubscribed', 'email', now() - interval '2 days')`, [ws]);
  await q(`insert into list_members (list_id, contact_id, workspace_id) select $1, id, $2 from contacts where workspace_id = $2 and email in ('person0@acme.io', 'person1@acme.io')`, [customers, ws]);
  const mails = await q(`insert into emails (workspace_id, name, kind, subject, html, text, status) select $1, n, 'broadcast', n, '', '', 'sent' from unnest(array['Spring update','Summer update','Fall update']) n returning id`, [ws]);
  await inOrder(mails, async (m) => {
    await q(
      `insert into email_messages (workspace_id, email_id, contact_id, to_email, dedupe, status, sent_at, delivered_at, first_open_at, first_click_at)
       select $1, $2::uuid, c.id, c.email, gen_random_uuid()::text, 'delivered', now() - interval '20 days', now() - interval '20 days',
              case when (hashtext(c.email || $2::uuid::text) & 3) <> 0 and c.email <> 'person5@acme.io' then now() - interval '10 days' end,
              case when (hashtext(c.email || $2::uuid::text) & 7) = 0 and c.email <> 'person5@acme.io' then now() - interval '10 days' end
         from contacts c where c.workspace_id = $1 and c.email <> 'person13@acme.io'`,
      [ws, m.id],
    );
  });
  await q(`update email_messages set first_open_at = now() - interval '5 days' where workspace_id = $1 and to_email = 'person0@acme.io'`, [ws]);
  const form = (await q(`insert into forms (workspace_id, name) values ($1, 'Demo request') returning id`, [ws]))[0].id as string;
  await q(`insert into form_submissions (workspace_id, form_id, contact_id, answers) select $1, $2, id, '{}' from contacts where workspace_id = $1 and email in ('person0@acme.io', 'person2@acme.io')`, [ws, form]);
  const type = (await q(`insert into meeting_types (workspace_id, slug, name, kind, settings) values ($1, 'intro', 'Intro call', 'one', '{}') returning id`, [ws]))[0].id as string;
  await q(
    `insert into meetings (workspace_id, type_id, hosts, contact_id, guest_email, start_at, end_at, block_start, block_end, source, token_hash, status)
     select $1, $2, array[$3::uuid], id, email, now() + interval '1 day', now() + interval '1 day 30 minutes', now() + interval '1 day', now() + interval '1 day 30 minutes', 'page', gen_random_uuid()::text, 'booked'
       from contacts where workspace_id = $1 and email = 'person0@acme.io'`,
    [ws, type, st.user.id],
  );

  // A folder holding the list, a segment, and the list sent to a Meta ad account.
  const folder = (await q(`insert into audience_folders (workspace_id, name) values ($1, 'Clients') returning id`, [ws]))[0].id as string;
  await q(`update lists set folder_id = $1 where id = $2`, [folder, customers]);
  const vip = (await q(`insert into tags (workspace_id, name) values ($1, 'vip') returning id`, [ws]))[0].id as string;
  await q(`insert into contact_tags (workspace_id, contact_id, tag_id) select $1, id, $2 from contacts where workspace_id = $1 and email = 'person0@acme.io'`, [ws, vip]);
  const rule = { groups: [{ match: "all", exclude: false, conds: [{ kind: "tag", op: "is", tag: vip }] }] };
  const segment = (await q(`insert into segments (workspace_id, name, rule) values ($1, 'Tagged vip', $2) returning id`, [ws, rule]))[0].id as string;
  await q(`insert into workspace_billing (workspace_id, plan) values ($1, 'pro') on conflict (workspace_id) do update set plan = 'pro'`, [ws]);
  const source = (await q(`insert into sources (workspace_id, kind, name) values ($1, 'meta_ads', 'Meta') returning id`, [ws]))[0].id as string;
  await q(`insert into ad_accounts (workspace_id, source_id, platform, account_id, name) values ($1, $2, 'meta_ads', '123', 'Acme ads')`, [ws, source]);
  await q(`insert into ad_audiences (workspace_id, list_id, source_id, platform, account_id, status, sent, synced_at) values ($1, $2, $3, 'meta_ads', '123', 'ready', 2, now())`, [ws, customers, source]);

  // The table: Everyone, the folder's line with its list, Static and Live, and the ready-made views.
  await everyView("table", "Ready-made", async () => {
    check((await page.locator("[data-audience='Everyone']").count()) === 1, "Everyone is the first row");
    check((await page.getByText("Clients").count()) > 0, "the folder's line shows");
    check((await page.getByText("Static").count()) > 0 && (await page.getByText("Live").count()) > 0, "Static and Live show");
    check((await page.getByText("Opened in 30 days").count()) > 0 && (await page.getByText("Never opened").count()) > 0, "the ready-made views show");
  });

  // Everyone: the numbers strip and stars.
  await everyView(
    "everyone",
    "person0@acme.io",
    async () => {
      check((await page.getByText("Subscribed").count()) > 0, "the numbers strip shows Subscribed");
      check((await page.locator("[aria-label$='of 5']").count()) > 0, "stars show in the table");
      check((await page.getByText("+0 in 30 days").count()) === 0, "no +0 in 30 days");
    },
    "audiences/everyone",
  );

  // A list on its own page, with its Ads audiences tab.
  await everyView(
    "list",
    "person0@acme.io",
    async () => {
      check((await page.getByRole("button", { name: "Add people" }).count()) === 1, "a list has one Add people");
      check((await page.getByRole("button", { name: "Export CSV" }).count()) === 1, "a list has Export CSV");
      check((await page.getByText("person4@acme.io").count()) === 0, "a list shows only its people");
    },
    `audiences/list/${customers}`,
  );
  await everyView(
    "segment",
    "person0@acme.io",
    async () => {
      check((await page.getByRole("button", { name: "Change with Tia" }).count()) === 1, "a segment has Change with Tia");
      check((await page.getByText("vip").count()) > 0, "a segment shows its rule in words");
    },
    `audiences/segment/${segment}`,
  );

  await page.evaluate(() => localStorage.setItem("claritia:theme", "light"));
  await page.setViewportSize({ width: OPEN_WIDTH, height: HEIGHT });

  // A click in the table opens the list; its Ads audiences tab shows the Meta account.
  await open("Ready-made");
  await page.locator("[data-audience='Customers'] a").first().click();
  await page.getByRole("button", { name: "Add people" }).waitFor({ timeout: PAGE_WAIT_MS });
  check(page.url().includes(`/audiences/list/${customers}`), "a click on a row opens its page");
  check((await page.getByRole("button", { name: "Clients" }).count()) === 1, "the path names the folder");
  await page.getByRole("tab", { name: /Ads audiences/ }).click();
  await page.waitForTimeout(SETTLE_MS);
  check((await page.getByText("Acme ads").count()) > 0, "the Ads audiences tab shows the ad account");
  check((await page.getByText("Not connected").count()) > 0, "a platform not connected says so");
  check(errors.length === 0, `the Ads audiences tab has no page errors${errors.length ? `: ${errors[0]}` : ""}`);
  await shot("list-ads-light-1440");

  // A ready-made view lists only its people.
  await open("person5@acme.io", "audiences/ready/never_opened");
  check((await page.getByText("person0@acme.io").count()) === 0, "Never opened lists only who never opened");
  await shot("ready-never-light-1440");

  // One person's panel.
  await inOrder(views, async ({ theme, width }) => {
    await page.evaluate((t) => localStorage.setItem("claritia:theme", t), theme);
    await page.setViewportSize({ width, height: HEIGHT });
    const where = `person panel (${theme}, ${width}px)`;
    if (!(await tried(() => open("person0@acme.io", "audiences/everyone"), `${where} opens`))) return;
    await page.getByText("person0@acme.io").first().click();
    const shown = await tried(() => page.getByRole("button", { name: "Edit" }).first().waitFor({ timeout: PAGE_WAIT_MS }), `${where} shows Edit`);
    if (!shown) return;
    await page.waitForTimeout(SETTLE_MS);
    check((await page.getByText("Very active").count()) + (await page.getByText("Active").count()) > 0, `${where} shows how active they are`);
    check((await page.getByText("Customers").count()) > 0, `${where} shows their list`);
    check(errors.length === 0, `${where} has no page errors${errors.length ? `: ${errors[0]}` : ""}`);
    await shot(`person-${theme}-${width}`);
  });
  await page.keyboard.press("Escape");
  await page.waitForTimeout(SETTLE_MS);
  check((await page.getByRole("button", { name: "Edit" }).count()) === 0, "Escape closes the person panel");
} catch (e) {
  check(false, `the run finished: ${(e as Error).message}`);
} finally {
  await browser.close();
  await db.end();
  stop();
}
console.log(failures.length ? `\n${failures.length} failed` : "\nall passed");
process.exit(failures.length ? 1 : 0);
