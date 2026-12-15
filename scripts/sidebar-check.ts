// The sidebar and where the app opens, in a real browser against the whole app: the local stack and `next dev`, signed
// in as one test user. The app opens on Email › Campaigns; Email and Scheduling start shut and open only when clicked,
// on the open sidebar (1440px) and the folded one (1024px), in light and dark.
//   POSTGREST_BIN=… CHROMIUM_PATH=… node scripts/sidebar-check.ts   (SHOTS=dir saves screenshots)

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

const stack = spawn(process.execPath, ["scripts/local-stack.mjs"], { env: { ...process.env, LOCAL_OUT: out, LOCAL_PORT: String(port), LOCAL_DB: `claritia_side_${process.pid}`, PGOPTIONS: "-c client_min_messages=warning" }, stdio: ["ignore", "ignore", "inherit"], detached: true });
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

const items = (label: string) => page.locator("nav[aria-label=Main] a, nav[aria-label=Main] button").filter({ hasText: new RegExp(`^${label}$`) }).first();
const section = (name: string) => page.locator(`nav[aria-label=Main] button[aria-expanded]`).filter({ has: page.locator(`text=${name}`) }).first();
try {
  await page.goto(`${base}/`);
  await until(async () => new URL(page.url()).pathname === "/emails/campaigns", 60_000, "the app to open on Email › Campaigns");
  check(true, "the app opens on Email › Campaigns");
  await until(async () => (await q(`select 1 from workspace_members where user_id = $1`, [st.user.id])).length > 0, 60_000, "the workspace");
  await q(`update workspaces set named = true, name = 'Acme' where id in (select workspace_id from workspace_members where user_id = $1)`, [st.user.id]);
  await page.evaluate(() => localStorage.removeItem("claritia:nav-open"));
  for (const theme of ["light", "dark"]) {
    await page.evaluate((t) => localStorage.setItem("claritia:theme", t), theme);
    await page.evaluate(() => localStorage.removeItem("claritia:nav-open"));
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${base}/forms`);
    await page.locator("nav[aria-label=Main]").waitFor({ timeout: 60_000 });
    await page.waitForTimeout(1200);
    const emailRow = page.locator("nav[aria-label=Main] button[aria-expanded]").nth(0);
    const schedRow = page.locator("nav[aria-label=Main] button[aria-expanded]").nth(1);
    check((await emailRow.getAttribute("aria-expanded")) === "false" && (await schedRow.getAttribute("aria-expanded")) === "false", `both rows start shut (${theme})`);
    check(!(await items("Campaigns").isVisible()) && !(await items("Meeting types").isVisible()), `their pages are hidden until clicked (${theme})`);
    await shot(`${theme}-shut-1440`);
    await emailRow.click();
    await page.waitForTimeout(300);
    check(await items("Campaigns").isVisible(), `a click on Email opens its pages (${theme})`);
    check(!(await items("Meeting types").isVisible()), `Scheduling stays shut (${theme})`);
    await shot(`${theme}-email-open-1440`);
    await emailRow.click();
    await page.waitForTimeout(300);
    check(!(await items("Campaigns").isVisible()), `a second click shuts Email (${theme})`);
    // Folded: the row is one icon, and its pages stay hidden until it's clicked.
    await page.setViewportSize({ width: 1024, height: 800 });
    await page.mouse.move(900, 400);
    await page.goto(`${base}/emails/campaigns`);
    await page.locator("nav[aria-label=Main]").waitFor({ timeout: 60_000 });
    await page.mouse.move(900, 400);
    await page.waitForTimeout(1200);
    const rows = page.locator("nav[aria-label=Main] button[aria-expanded]");
    check((await rows.count()) === 2 && (await rows.nth(0).getAttribute("aria-label")) === "Email", `folded, Email is one icon (${theme})`);
    check(!(await page.locator('nav[aria-label=Main] [title="Campaigns"]').isVisible()), `folded, Email's pages are hidden (${theme})`);
    await shot(`${theme}-folded-1024`);
    await page.mouse.move(900, 400);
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
