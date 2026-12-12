// Home, Apps › Move from another tool, Analytics, Transactional and Ask Tia in a real browser against the whole app
// (docs/audienceful-gaps-plan.md G7 to G10): the local stack (scripts/local-stack.mjs) and `next dev`, signed in as one
// test user. Each page opens, nothing spills at 375 and 1440 wide, Home works in dark, and a question to Tia is
// answered and kept (without a model key the answer says so).
//   POSTGREST_BIN=… CHROMIUM_PATH=… node scripts/growth-check.ts   (SHOTS=dir saves screenshots)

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
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const until = async (fn: () => Promise<boolean>, ms: number, what: string) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await fn().catch(() => false)) return;
    await wait(500);
  }
  throw new Error(`Timed out: ${what}`);
};
const SHOTS = process.env.SHOTS;
const SECRET = "screens-check-secrets-key-long-enough-1234";

const out = join(tmpdir(), `claritia-stack-${process.pid}.json`);
const port = 54400 + (process.pid % 400);
const appPort = 3400 + (process.pid % 400);
const kids: ChildProcess[] = [];
const stop = () =>
  kids.forEach((k) => {
    try {
      if (k.pid) process.kill(-k.pid, "SIGTERM");
    } catch {}
  });
process.on("exit", stop);

const stack = spawn(process.execPath, ["scripts/local-stack.mjs"], { env: { ...process.env, LOCAL_OUT: out, LOCAL_PORT: String(port), LOCAL_DB: `claritia_growth_${process.pid}`, PGOPTIONS: "-c client_min_messages=warning" }, stdio: ["ignore", "ignore", "inherit"], detached: true });
kids.push(stack);
await until(async () => existsSync(out), 240_000, "the local stack");
const st = JSON.parse(readFileSync(out, "utf8")) as { env: Record<string, string>; pg: string; session: object; storageKey: string; user: { id: string } };
rmSync(out, { force: true });
const base = `http://localhost:${appPort}`;
for (let tries = 0; ; tries++) {
  const app = spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev", "-p", String(appPort)], { env: { ...process.env, ...st.env, SECRETS_KEY: SECRET, APP_URL: base, NEXT_TELEMETRY_DISABLED: "1" }, stdio: ["ignore", "ignore", "ignore"], detached: true });
  kids.push(app);
  let exited = false;
  app.on("exit", () => (exited = true));
  try {
    await until(async () => exited || (await fetch(`${base}/forms`)).ok, 300_000, "next dev");
  } catch (e) {
    if (tries) throw e;
  }
  if (!exited) break;
  if (tries) throw new Error("next dev stopped");
}

const db = new pg.Client({ connectionString: st.pg });
await db.connect();
const q = async (sql: string, p: unknown[] = []) => (await db.query(sql, p)).rows;
const browser = await pw.chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors: string[] = [];
page.on("pageerror", (e) => errors.push(e.message));
await page.goto(base);
await page.evaluate(([k, v]) => localStorage.setItem(k, v), [st.storageKey, JSON.stringify(st.session)]);
const shot = async (name: string, p = page) => (SHOTS ? void (await p.screenshot({ path: join(SHOTS, `${name}.png`), fullPage: true })) : undefined);
/** No button or text runs past the right edge of its card. A table that scrolls sideways in its own box is fine. */
const spills = () =>
  page.evaluate(() =>
    [...document.querySelectorAll("main button, main a, main h1, main h2, main h3, main span")]
      .filter((el) => {
        if (el.closest(".overflow-x-auto")) return false;
        const r = el.getBoundingClientRect();
        const box = el.closest("section, [class*=rounded]")?.getBoundingClientRect();
        return r.width > 0 && box && r.right > box.right + 1;
      })
      .map((el) => (el.textContent ?? "").slice(0, 40)),
  );

try {
  // The first visit makes the workspace; it's named here so the guided setup doesn't show.
  await page.goto(`${base}/forms`);
  await until(async () => (await q(`select 1 from workspace_members where user_id = $1`, [st.user.id])).length > 0, 60_000, "the workspace");
  const [{ workspace_id: ws }] = await q(`select workspace_id from workspace_members where user_id = $1`, [st.user.id]);
  await q(`update workspaces set named = true, name = 'Acme' where id = $1`, [ws]);
  // A little history for Analytics and Home.
  const list = (await q(`insert into lists (workspace_id, name) values ($1, 'Customers') returning id`, [ws]))[0].id;
  const email = (await q(`insert into emails (workspace_id, name, kind, subject, html, text, status) values ($1, 'Spring sale', 'broadcast', 'Spring', '<p>x</p>', 'x', 'sent') returning id`, [ws]))[0].id;
  for (let i = 0; i < 6; i++) {
    const c = (await q(`insert into contacts (workspace_id, email, email_clean, source, created_at) values ($1, $2, $2, 'form', now() - $3::interval) returning id`, [ws, `p${i}@acme.io`, `${i * 3} days`]))[0].id;
    await q(`insert into list_members (list_id, contact_id, workspace_id, added_at) values ($1, $2, $3, now() - $4::interval)`, [list, c, ws, `${i * 3} days`]);
    await q(`insert into email_messages (workspace_id, email_id, contact_id, to_email, dedupe, status, sent_at, first_open_at, first_click_at) values ($1, $2, $3, $4, $5, 'sent', now() - interval '2 days', case when $6 then now() end, case when $7 then now() end)`, [ws, email, c, `p${i}@acme.io`, `d${i}`, i % 2 === 0, i === 0]);
  }

  const pages: { name: string; path: string; ready: string }[] = [
    { name: "home", path: "/home", ready: "This week" },
    { name: "analytics", path: "/emails/analytics", ready: "People on your lists" },
    { name: "transactional", path: "/emails/transactional", ready: "Transactional" },
    { name: "apps", path: "/apps", ready: "Move from another tool" },
  ];
  for (const p of pages) {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${base}${p.path}`);
    await page.getByText(p.ready).first().waitFor({ timeout: 60_000 });
    check(true, `${p.name} opens`);
    for (const width of [375, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.waitForTimeout(500);
      const out = await spills();
      check(out.length === 0, `nothing spills on ${p.name} at ${width}px (${out.join(", ")})`);
      await shot(`${p.name}-${width}`);
    }
  }
  await page.setViewportSize({ width: 1440, height: 900 });

  // Analytics counts what was made above.
  await page.goto(`${base}/emails/analytics`);
  await page.getByText("Best emails").waitFor({ timeout: 30_000 });
  check(await page.getByText("Spring sale").first().isVisible(), "Analytics lists the best email");

  // Move from another tool: the three tools, each with Connect.
  await page.goto(`${base}/apps`);
  await page.getByRole("button", { name: /Move from another tool/ }).click();
  for (const t of ["Mailchimp", "Kit", "beehiiv"]) check(await page.getByText(t, { exact: true }).first().isVisible(), `Move shows ${t}`);
  check((await page.getByRole("button", { name: "Connect" }).count()) === 3, "each tool has Connect");
  await page.getByRole("button", { name: "Connect" }).nth(1).click();
  check(await page.getByLabel("API secret").isVisible().catch(() => false), "Kit asks for its API secret");
  await shot("move-kit");

  // Ask Tia: the pill opens the panel; a question is answered and kept.
  await page.goto(`${base}/home`);
  await page.getByText("This week").waitFor({ timeout: 30_000 });
  await page.getByRole("button", { name: "Ask Tia anything" }).click();
  const panel = page.getByRole("complementary", { name: "Ask Tia" });
  await panel.waitFor({ timeout: 10_000 });
  await panel.getByRole("textbox", { name: "Ask Tia" }).fill("How did my last email do?");
  await panel.getByRole("textbox", { name: "Ask Tia" }).press("Enter");
  await until(async () => (await q(`select 1 from agent_chats where workspace_id = $1 and jsonb_array_length(messages) = 2`, [ws])).length > 0, 60_000, "the chat to be kept");
  await panel.getByText(/AI isn't set up|%|sent/).first().waitFor({ timeout: 30_000 });
  check(true, "Tia answers and the chat is kept");
  for (const width of [375, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForTimeout(400);
    const box = await panel.boundingBox();
    check(!!box && box.x + box.width <= width + 1, `the Tia panel fits at ${width}px`);
    await shot(`tia-${width}`);
  }
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 1440, height: 900 });

  // Home in dark.
  await page.evaluate(() => localStorage.setItem("claritia:theme", "dark"));
  await page.goto(`${base}/home`);
  await page.getByText("This week").waitFor({ timeout: 30_000 });
  check((await page.evaluate(() => document.documentElement.dataset.theme)) === "dark", "dark mode is on");
  for (const width of [375, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForTimeout(500);
    const out = await spills();
    check(out.length === 0, `nothing spills on Home in dark at ${width}px (${out.join(", ")})`);
    await shot(`home-dark-${width}`);
  }
  check(errors.length === 0, `no errors on the page (${errors.join(" | ").slice(0, 300)})`);
} catch (e) {
  failures.push(String(e));
  console.log(`FAIL ${e}`);
  await shot("failure");
} finally {
  await browser.close();
  await db.end();
  stop();
}
console.log(failures.length ? `\n${failures.length} failed` : "\nall passed");
process.exit(failures.length ? 1 : 0);
