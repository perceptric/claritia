// Newsletters v3 in a real browser against the whole app (docs/newsletter-v3-plan.md): the local stack
// (scripts/local-stack.mjs) and `next dev`, signed in as one test user. A new newsletter opens on its own menu; every
// tab (Home, Posts, Subscribers, Stats, Grow, Website, Settings) loads at 375, 768 and 1440px in light and dark with
// nothing spilling out of its box; New post opens the writer; Website saves the question after signup; Settings saves
// the name; the public site and the upgrade page answer.
//   POSTGREST_BIN=… CHROMIUM_PATH=… node scripts/newsletters-v3-check.ts   (SHOTS=dir saves screenshots)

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

const stack = spawn(process.execPath, ["scripts/local-stack.mjs"], { env: { ...process.env, LOCAL_OUT: out, LOCAL_PORT: String(port), LOCAL_DB: `claritia_nl3_${process.pid}`, PGOPTIONS: "-c client_min_messages=warning" }, stdio: ["ignore", "ignore", "inherit"], detached: true });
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
        const box = el.closest("section, [class*=shadow-rest]")?.getBoundingClientRect();
        return r.width > 0 && box && r.right > box.right + 1;
      })
      .map((el) => (el.textContent ?? "").slice(0, 40)),
  );

try {
  await page.goto(`${base}/forms`);
  await until(async () => (await q(`select 1 from workspace_members where user_id = $1`, [st.user.id])).length > 0, 60_000, "the workspace");
  await q(`update workspaces set named = true, name = 'Acme' where id in (select workspace_id from workspace_members where user_id = $1)`, [st.user.id]);
  await page.goto(`${base}/emails/newsletters`);
  await page.getByRole("button", { name: "New newsletter" }).first().click({ timeout: 60_000 });
  await page.getByRole("dialog").getByRole("textbox").fill("Field Notes");
  await page.getByRole("dialog").getByRole("button", { name: "Create" }).click();
  await until(async () => /^\/emails\/newsletters\/[0-9a-f-]{36}$/.test(new URL(page.url()).pathname), 30_000, "the new newsletter to open");
  const topic = new URL(page.url()).pathname.split("/").pop()!;
  const menu = page.getByRole("navigation", { name: "Field Notes" });
  await menu.waitFor({ timeout: 30_000 });
  const labels = ["Home", "Posts", "Subscribers", "Stats", "Grow", "Website", "Settings"];
  const shown = (await menu.getByRole("button").allTextContents()).map((t) => t.replace(/[0-9,]+$/, "").trim());
  check(labels.every((l) => shown.includes(l)), `the newsletter has its own menu (${shown.join(", ")})`);

  const tabs = ["home", "posts", "subscribers", "stats", "grow", "website", "settings"];
  const open = async (tab: string) => {
    await page.goto(`${base}/emails/newsletters/${topic}${tab === "home" ? "" : `/${tab}`}`);
    await menu.waitFor({ timeout: 30_000 });
    await page.waitForTimeout(1500);
  };
  const sweep = async (theme: string) => {
    for (const tab of tabs) {
      await open(tab);
      const current = await menu.locator('[aria-current="page"]').textContent();
      check((current ?? "").startsWith(labels[tabs.indexOf(tab)]!), `${tab} opens with its menu item lit (${theme})`);
      for (const width of [375, 768, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        await page.waitForTimeout(400);
        const out = await spills();
        check(out.length === 0, `${tab}: nothing spills at ${width}px in ${theme} (${out.join(", ")})`);
        if (width !== 768) await shot(`${theme}-${tab}-${width}`);
      }
      await page.setViewportSize({ width: 1440, height: 900 });
    }
  };
  await sweep("light");

  // Website: the question after signup saves.
  await open("website");
  await page.getByRole("switch", { name: "Ask a question after signup" }).click();
  await page.getByLabel("Question", { exact: true }).fill("What do you grow?");
  await page.getByLabel("Answer 1", { exact: true }).fill("Vegetables");
  await page.getByLabel("Answer 2", { exact: true }).fill("Flowers");
  await page.getByRole("button", { name: "Save" }).last().click();
  await until(async () => (await q(`select signup_question from publications where topic_id = $1`, [topic]))[0]?.signup_question?.q === "What do you grow?", 15_000, "the question to save");
  check(true, "Website saves the question after signup");

  // Settings: the name saves.
  await open("settings");
  await page.getByLabel("Name", { exact: true }).fill("Field Notes Weekly");
  await page.getByRole("button", { name: "Save" }).first().click();
  await until(async () => (await q(`select name from topics where id = $1`, [topic]))[0]?.name === "Field Notes Weekly", 15_000, "the name to save");
  check(true, "Settings saves the name");

  // New post opens the writer.
  await open("posts");
  await page.getByRole("button", { name: "New post" }).first().click();
  await until(async () => new URL(page.url()).pathname.includes(`/newsletters/${topic}/write/`), 30_000, "the writer to open");
  await page.getByLabel("Title", { exact: true }).waitFor({ timeout: 30_000 });
  await page.getByLabel("Title", { exact: true }).fill("Spring at the farm");
  check(true, "New post opens the writer");
  await shot("writer-1440");
  await page.setViewportSize({ width: 375, height: 900 });
  await page.waitForTimeout(400);
  await shot("writer-375");
  await page.setViewportSize({ width: 1440, height: 900 });

  // The public site and the upgrade page answer (paid is off, so the upgrade page is a note, never a server error).
  const home = await fetch(`${base}/n/field-notes`);
  check(home.status === 200, `the public site answers (${home.status})`);
  const upgrade = await fetch(`${base}/n/field-notes/upgrade`, { redirect: "manual" });
  check(upgrade.status < 500, `the upgrade page answers without a server error (${upgrade.status})`);

  // Dark, the way the app's own moon button does it.
  await page.evaluate(() => localStorage.setItem("claritia:theme", "dark"));
  await open("home");
  check((await page.evaluate(() => document.documentElement.dataset.theme)) === "dark", "dark mode is on");
  await sweep("dark");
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
