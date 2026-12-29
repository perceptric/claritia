// Settings › Billing in a real browser against the whole app (docs/pricing.md): the trial, Free, a plan at today's price
// with extras, and a team that keeps an older price, at 1440 and 390px, light and dark; the confirm says what changes
// before anything is saved; and a CRM shows its plan on Free.
//   POSTGREST_BIN=… CHROMIUM_PATH=… node --conditions=react-server scripts/billing-check.ts   (SHOTS=dir saves screenshots)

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
const STACK_PORT_BASE = 56400;
const APP_PORT_BASE = 5400;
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
const SECRET = "billing-check-secrets-key-long-123456";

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

const stack = spawn(process.execPath, ["scripts/local-stack.mjs"], { env: { ...process.env, LOCAL_OUT: out, LOCAL_PORT: String(port), LOCAL_DB: `claritia_billing_${process.pid}`, PGOPTIONS: "-c client_min_messages=warning" }, stdio: ["ignore", "ignore", "inherit"], detached: true });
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
const main = page.locator("main");
const open = async () => {
  errors.length = 0;
  await page.goto(`${base}/settings/billing`);
  await main.getByText("Compare plans").waitFor({ timeout: PAGE_WAIT_MS });
  await page.waitForTimeout(SETTLE_MS);
};
const everyView = (name: string) =>
  inOrder(["light", "dark"].flatMap((theme) => [WIDE, PHONE_WIDTH].map((width) => ({ theme, width }))), async ({ theme, width }) => {
    await page.evaluate((t) => localStorage.setItem("claritia:theme", t), theme);
    await page.setViewportSize({ width, height: HEIGHT });
    await open();
    const out = await spills();
    const wide = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    check(!out.length && !wide && !errors.length, `${name} (${theme}, ${width}px) fits with no errors ${[...out.slice(0, SHOWN_SPILLS), ...errors].join(" | ")}`);
    await shot(`billing-${name}-${theme}-${width}`);
    if (SHOTS) for (const [part, el] of [["plans", main.locator("[data-plan=pro]")], ["table", main.getByText("Compare plans")]] as const) {
      await el.evaluate((e) => e.scrollIntoView({ block: "start" }));
      await shot(`billing-${name}-${theme}-${width}-${part}`);
    }
  });
const says = async (text: string | RegExp, what: string) => check((await main.getByText(text).count()) > 0, what);

try {
  await page.goto(`${base}/`);
  await until(async () => (await q(`select 1 from workspace_members where user_id = $1`, [st.user.id])).length > 0, PAGE_WAIT_MS, "the workspace");
  const ws = (await q(`select workspace_id from workspace_members where user_id = $1 limit 1`, [st.user.id]))[0].workspace_id as string;
  await q(`update workspaces set named = true, name = 'Rosewood Bakery' where id = $1`, [ws]);
  await q(`insert into workspace_billing (workspace_id, trial_ends_at) values ($1, now() + interval '9 days') on conflict (workspace_id) do update set trial_ends_at = excluded.trial_ends_at`, [ws]);
  await q(`insert into plan_usage (workspace_id, month, submissions, ai_credits, sends) values ($1, plan_month(), 41, 38, 212)`, [ws]);

  await everyView("trial");
  await says("9 days left, then Free", "the trial says it moves to Free");
  await says(/You won.t be charged until/, "a plan picked now keeps its free days");

  await q(`update workspace_billing set trial_ends_at = now() - interval '1 day' where workspace_id = $1`, [ws]);
  await everyView("free");
  await says("Free", "Free is the plan");
  await says("of 500", "with 500 emails a month");
  check((await main.getByText(/paused|Ended/).count()) === 0, "nothing says work has stopped");
  await says("Leads synced to your CRM", "the next plan's features show");
  check((await main.locator("section[data-plan]").count()) === 5, "all five plans show");

  const paid = (plan: string, planCents: number, extras: number, sends: number, credits: number) =>
    q(`update workspace_billing set plan = $2, status = 'active', stripe_customer_id = 'cus_x', stripe_subscription_id = 'sub_x', period_end = now() + interval '20 days', plan_cents = $3, extras_cents = $4, extra_sends = $5, extra_credits = $6 where workspace_id = $1`, [ws, plan, planCents, extras, sends, credits]);
  await paid("pro", 19900, 4200, 20000, 1000);
  await everyView("pro");
  await says("$241/month", "the plan and its extras add up");

  // A team from before December 29: its own price, and more packs than Growth takes now.
  await paid("growth", 4900, 4000, 50000, 0);
  await everyView("kept");
  await says("$89/month", "a team keeps the price it joined at");
  await says("$49", "on its plan's card too");
  await says("$199", "while the others show today's");

  await page.evaluate(() => localStorage.setItem("claritia:theme", "light"));
  await page.setViewportSize({ width: WIDE, height: HEIGHT });
  await open();
  const sent: unknown[] = [];
  await page.route(/api\/billing\/change/, (r) => (sent.push(r.request().postDataJSON()), r.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' })));
  const credits = main.getByRole("textbox", { name: /more AI credits/ }).or(main.getByRole("spinbutton", { name: /more AI credits/ })).first();
  await credits.fill("2");
  await credits.blur();
  await main.getByRole("button", { name: "Save" }).click();
  const box = page.getByRole("dialog");
  await box.waitFor({ timeout: PAGE_WAIT_MS });
  check(/2,000 extra AI credits for \$50\/month/.test((await box.textContent()) ?? "") && !/emails for/.test((await box.textContent()) ?? "") && !sent.length, "the confirm says what changes and its price before anything is saved");
  await shot("billing-confirm-light-1440");
  await box.getByRole("button", { name: "Save" }).click();
  await until(async () => sent.length > 0, PAGE_WAIT_MS, "the save");
  check(JSON.stringify((sent[0] as { packs: unknown }).packs) === '{"10k":5,"credits":2}', "and sends the packs it has with the new ones");
} catch (e) {
  check(false, (e as Error).message);
  await shot("billing-failed");
}
await browser.close();
await db.end();
stop();
console.log(failures.length ? `${failures.length} failed` : "All good");
process.exit(failures.length ? 1 : 0);
