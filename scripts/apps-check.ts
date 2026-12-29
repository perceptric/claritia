// The Apps page in a real browser against the whole app (docs/apps-page.md): the list, shelves and their addresses, search with a
// kind of app, no matches and Escape, the one plan line and which cards keep a tag, Connected with long names and an error,
// an app shown once, Migrate, and nothing jumping while it loads or spilling at 1440, 1024 and 390px, light and dark.
//   POSTGREST_BIN=… CHROMIUM_PATH=… node --conditions=react-server scripts/apps-check.ts   (SHOTS=dir saves screenshots)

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
const STACK_WAIT_MS = 60_000;
const DEV_WAIT_MS = 90_000;
const PAGE_WAIT_MS = 30_000;
const SETTLE_MS = 700;
const OPEN_WIDTH = 1280;
const PHONE_WIDTH = 390;
const HEIGHT = 900;
const SNIPPET = 40;
const SHOWN_SPILLS = 3;
const STACK_PORT_BASE = 55800;
const APP_PORT_BASE = 4800;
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
const SECRET = "apps-check-secrets-key-long-123456";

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

const stack = spawn(process.execPath, ["scripts/local-stack.mjs"], { env: { ...process.env, LOCAL_OUT: out, LOCAL_PORT: String(port), LOCAL_DB: `claritia_apps_${process.pid}`, PGOPTIONS: "-c client_min_messages=warning" }, stdio: ["ignore", "ignore", "inherit"], detached: true });
kids.push(stack);
stack.on("exit", (code) => {
  if (existsSync(out) || !code) return;
  console.log("FAIL the local stack stopped: is Postgres running, and is PG_ADMIN set");
  process.exit(1);
});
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
const page = await browser.newPage({ viewport: { width: OPEN_WIDTH, height: HEIGHT }, deviceScaleFactor: SHOTS ? 2 : 1 });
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
const WIDE = 1440;
const NARROW = 1024;
/** How far the page may move while it loads (Cumulative Layout Shift); 0.1 is where Google calls it poor. */
const SHIFT_MAX = 0.02;
await page.addInitScript(() => {
  const w = window as unknown as { shift: number };
  w.shift = 0;
  new PerformanceObserver((l) => l.getEntries().forEach((e) => ((e as unknown as { hadRecentInput: boolean }).hadRecentInput ? 0 : (w.shift += (e as unknown as { value: number }).value)))).observe({ type: "layout-shift", buffered: true });
});
const list = page.getByRole("navigation", { name: "Apps", exact: true });
const search = page.getByRole("searchbox", { name: "Search apps" });
const card = (name: string) => page.getByRole("button", { name: `About ${name}`, exact: true });
const open = async (path = "/apps") => {
  errors.length = 0;
  await page.goto(`${base}${path}`);
  await search.waitFor({ timeout: PAGE_WAIT_MS });
  await page.locator("[aria-busy=true]").waitFor({ state: "detached", timeout: PAGE_WAIT_MS });
  await page.waitForTimeout(SETTLE_MS);
};
const views = ["light", "dark"].flatMap((theme) => [WIDE, NARROW, PHONE_WIDTH].map((width) => ({ theme, width })));
const everyView = (name: string, path = "/apps") =>
  inOrder(views, async ({ theme, width }) => {
    await page.evaluate((t) => localStorage.setItem("claritia:theme", t), theme);
    await page.setViewportSize({ width, height: HEIGHT });
    const where = `${name} (${theme}, ${width}px)`;
    if (!(await tried(() => open(path), `${where} opens`))) return;
    const out = await spills();
    const shift = await page.evaluate(() => (window as unknown as { shift: number }).shift);
    const wide = await page.evaluate(() => document.querySelector("[data-page-body]")!.scrollWidth > document.querySelector("[data-page-body]")!.clientWidth + 1);
    check(!out.length && !wide && !errors.length, `${where} fits with no errors ${[...out.slice(0, SHOWN_SPILLS), ...errors].join(" | ")}`);
    check(shift <= SHIFT_MAX, `${where} doesn't jump while it loads (${shift.toFixed(3)})`);
    await shot(`apps-${name}-${theme}-${width}`);
  });

try {
  await page.goto(`${base}/`);
  await until(async () => (await q(`select 1 from workspace_members where user_id = $1`, [st.user.id])).length > 0, PAGE_WAIT_MS, "the workspace");
  const ws = (await q(`select workspace_id from workspace_members where user_id = $1 limit 1`, [st.user.id]))[0].workspace_id as string;
  await q(`update workspaces set named = true, name = 'Rosewood Bakery' where id = $1`, [ws]);
  const plan = (p: string) => q(`insert into workspace_billing (workspace_id, plan) values ($1, $2) on conflict (workspace_id) do update set plan = excluded.plan`, [ws, p]);

  // On the trial only Salesforce needs a plan.
  await plan("trial");
  await open();
  check((await page.getByText("CRM sync is on Growth and up.").count()) === 0 && (await page.getByText("Growth", { exact: true }).count()) === 0 && (await page.getByText("Scale", { exact: true }).count()) === 1, "on the trial, only Salesforce has a tag");

  // On Free with nothing connected.
  await q(`update workspace_billing set trial_ends_at = now() - interval '1 day' where workspace_id = $1`, [ws]);
  await everyView("free");
  await page.evaluate(() => localStorage.setItem("claritia:theme", "light"));
  await page.setViewportSize({ width: WIDE, height: HEIGHT });
  await open();
  check((await page.getByText("CRM sync is on Growth and up.").count()) === 1, "the plan is said once");
  check((await page.getByText("Growth", { exact: true }).count()) === 12 && (await page.getByText("Scale", { exact: true }).count()) === 1, "the 12 CRMs on Growth and Salesforce on Scale have a tag");
  const total = Number(await list.getByRole("button", { name: /^All apps/ }).locator("span").last().textContent());
  check((await page.getByRole("button", { name: /^About / }).count()) === total, `all ${total} apps are on the page, once each`);

  await list.getByRole("button", { name: /^CRM/ }).click();
  check(new URL(page.url()).pathname === "/apps/crm" && (await card("Pipedrive").isVisible()) && !(await card("Slack").count()) && !(await card("Mailchimp").count()), "a shelf shows its own apps at its own address");
  await open("/apps/crm");
  check((await card("Pipedrive").isVisible()) && !(await card("Mailchimp").count()), "a shelf's address opens it again");
  await list.getByRole("button", { name: /^Tasks and tickets/ }).click();
  await page.goBack();
  check((await card("Pipedrive").isVisible()) && !(await card("Trello").count()), "Back returns to the shelf before");
  await search.fill("mailch");
  check(await card("Mailchimp").isVisible(), "search looks past the open shelf");
  await search.press("Escape");
  check((await card("Pipedrive").isVisible()) && (await search.inputValue()) === "", "Escape clears the search");
  await search.fill("tickets");
  check((await card("Zendesk").isVisible()) && (await card("Trello").isVisible()), "search finds a kind of app");
  await shot("apps-search-light-1440");
  await search.fill("zzzz");
  check((await page.getByText("No matches").isVisible()) && !(await page.getByText("CRM sync is on Growth and up.").count()), "a search with no match says so, without the plan line");
  await page.waitForTimeout(SETTLE_MS);
  await shot("apps-nomatch-light-1440");
  await page.getByRole("button", { name: "Request app" }).last().click();
  check((await page.locator("input").evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value))).includes("zzzz"), "Request app starts from what was typed");
  await open();
  await card("HubSpot").click();
  await page.getByRole("button", { name: /Upgrade to Growth/ }).waitFor({ timeout: PAGE_WAIT_MS });
  check(true, "an app on a higher plan opens and says which plan");
  await open("/apps/connected");
  check(await page.getByText("No connected apps").isVisible(), "Connected says when there are none");

  // When what's connected can't be read, the page says that, and never that nothing is connected.
  await page.route(/\/sources\?/, (r) => r.fulfill({ status: 500, contentType: "application/json", body: '{"message":"down"}' }));
  await open("/apps/connected");
  check(await page.locator("main").getByRole("alert").first().isVisible(), "a failed read says so");
  check((await page.getByRole("button", { name: "Try again" }).count()) > 0, "a failed read has Try again");
  check((await page.getByText("No connected apps").count()) === 0, "a failed read never says that nothing is connected");
  await page.unroute(/\/sources\?/);

  // On Growth, with long names, an error, and tools picked in setup.
  await plan("growth");
  await q(`insert into sources (workspace_id, kind, name, account, status, last_run_at) values
    ($1, 'hubspot', 'HubSpot', 'Northwind Industries International Holdings (Asia Pacific) - Production portal 1482201938', 'active', now() - interval '4 minutes'),
    ($1, 'mailchimp', 'Mailchimp', 'bartholomew.fitzgerald@northwind-industries-holdings.example.com', 'error', now() - interval '3 days'),
    ($1, 'typeform', 'Typeform', null, 'active', null)`, [ws]);
  await q(`update workspaces set picked_tools = array['attio', 'google_sheets', 'hubspot'] where id = $1`, [ws]);
  await everyView("connected");
  await page.evaluate(() => localStorage.setItem("claritia:theme", "light"));
  await page.setViewportSize({ width: WIDE, height: HEIGHT });
  await open();
  check((await page.getByText("CRM sync is on Growth and up.").count()) === 0, "no plan line on Growth");
  const on = page.getByRole("region", { name: "Connected" });
  check((await on.getByRole("button", { name: "Manage" }).count()) === 2 && (await on.getByRole("button", { name: "Fix" }).count()) === 1, "Connected is on top, with Fix on the broken one");
  check((await card("HubSpot").count()) === 0, "a connected app isn't on its shelf again below");
  check((await page.getByRole("region", { name: "Finish connecting" }).getByRole("button", { name: /^About / }).count()) === 2 && (await card("Attio").count()) === 1, "tools picked in setup are under Finish connecting, once");
  await list.getByRole("button", { name: /^CRM/ }).click();
  check(await card("HubSpot").isVisible(), "a shelf still holds its connected app");
  await card("Pipedrive").hover();
  await shot("apps-shelf-light-1440");
  const connect = card("Pipedrive").locator("..").getByRole("button", { name: "Connect" });
  check(await connect.evaluate((el) => getComputedStyle(el.parentElement!).opacity === "1"), "Connect shows on the card under the pointer");
  await card("Pipedrive").click();
  await page.getByText(/Pipedrive/).first().waitFor();
  check((await page.getByRole("button", { name: "Connect" }).count()) > 0, "an app opens on its connect page");
  await open("/apps/move");
  check((await page.getByRole("heading", { name: "Migrate from another platform" }).isVisible()) && (await page.getByText("beehiiv", { exact: true }).isVisible()), "Migrate opens, from its old address too");
  await shot("apps-migrate-light-1440");
  // A phone picks from a menu.
  await page.setViewportSize({ width: PHONE_WIDTH, height: HEIGHT });
  await open();
  await page.getByRole("button", { name: "Category" }).or(page.getByRole("combobox", { name: "Category" })).first().click();
  await page.getByRole("option", { name: /^Payments and sign-in/ }).click();
  check((await card("Shopify").isVisible()) && !(await card("Pipedrive").count()), "a phone picks a shelf from the menu");
} catch (e) {
  check(false, `the run finished: ${(e as Error).message}`);
  await shot("apps-failed");
} finally {
  await browser.close();
  await db.end();
  stop();
}
console.log(failures.length ? `\n${failures.length} failed` : "\nall passed");
process.exit(failures.length ? 1 : 0);
