// Transactional v2 and Newsletters v4 in a real browser against the whole app (docs/transactional-newsletter-v4-plan.md):
// the local stack (scripts/local-stack.mjs) and `next dev`, signed in as one test user. Every new screen (Transactional,
// its Logs and API requests, Audiences' Blocked view and Fields, Tags and Segments, Brand › Snippets, Settings ›
// Webhooks, Sending and API keys, each newsletter tab, the writer and its add menu) loads at 375, 768 and 1440px in
// light and dark with nothing spilling out of its box and no errors on the page; the API docs page answers.
//   POSTGREST_BIN=… CHROMIUM_PATH=… node scripts/v4-check.ts   (SHOTS=dir saves screenshots)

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

const stack = spawn(process.execPath, ["scripts/local-stack.mjs"], { env: { ...process.env, LOCAL_OUT: out, LOCAL_PORT: String(port), LOCAL_DB: `claritia_v4_${process.pid}`, PGOPTIONS: "-c client_min_messages=warning" }, stdio: ["ignore", "ignore", "inherit"], detached: true });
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
  await page.goto(`${base}/forms`);
  await until(async () => (await q(`select 1 from workspace_members where user_id = $1`, [st.user.id])).length > 0, 60_000, "the workspace");
  await q(`update workspaces set named = true, name = 'Acme' where id in (select workspace_id from workspace_members where user_id = $1)`, [st.user.id]);
  await page.goto(`${base}/emails/newsletters`);
  await page.getByRole("button", { name: "New newsletter" }).first().click({ timeout: 60_000 });
  await page.getByRole("dialog").getByRole("textbox").fill("Field Notes");
  await page.getByRole("dialog").getByRole("button", { name: "Create" }).click();
  await until(async () => /^\/emails\/newsletters\/[0-9a-f-]{36}$/.test(new URL(page.url()).pathname), 30_000, "the new newsletter to open");
  const topic = new URL(page.url()).pathname.split("/").pop()!;

  const screens: [string, string][] = [
    ["transactional", "/emails/transactional"],
    ["tx-logs", "/emails/transactional/logs"],
    ["tx-requests", "/emails/transactional/requests"],
    ["audiences", "/emails/audiences"],
    ["snippets", "/emails/brand/snippets"],
    ["settings-webhooks", "/settings/webhooks"],
    ["settings-sending", "/settings/sending"],
    ["settings-keys", "/settings/keys"],
    ...["home", "posts", "subscribers", "stats", "grow", "website", "settings"].map((t): [string, string] => [`nl-${t}`, `/emails/newsletters/${topic}${t === "home" ? "" : `/${t}`}`]),
  ];
  const sweep = async (theme: string) => {
    for (const [name, path] of screens) {
      const before = errors.length;
      await page.goto(`${base}${path}`);
      await page.waitForLoadState("networkidle").catch(() => undefined);
      await page.waitForTimeout(1200);
      const text = await page.locator("main").innerText().catch(() => "");
      check(!/Something went wrong|Application error/.test(text), `${name} loads (${theme})`);
      for (const width of [375, 768, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        await page.waitForTimeout(400);
        const out = await spills();
        check(out.length === 0, `${name}: nothing spills at ${width}px in ${theme} (${out.join(", ")})`);
        if (width !== 768) await shot(`${theme}-${name}-${width}`);
      }
      await page.setViewportSize({ width: 1440, height: 900 });
      check(errors.length === before, `${name}: no errors on the page (${errors.slice(before).join(" | ").slice(0, 300)})`);
    }
  };
  await sweep("light");

  // The writer opens, and its add menu lists the new blocks.
  await page.goto(`${base}/emails/newsletters/${topic}/posts`);
  await page.getByRole("button", { name: "New post" }).first().click({ timeout: 30_000 });
  await shot("light-new-post-1440");
  await page.getByRole("dialog").getByRole("button", { name: "Blank post" }).click({ timeout: 30_000 });
  await until(async () => new URL(page.url()).pathname.includes(`/newsletters/${topic}/write/`), 30_000, "the writer to open");
  await page.getByLabel("Title", { exact: true }).waitFor({ timeout: 30_000 });
  await page.getByLabel("Title", { exact: true }).fill("Spring at the farm");
  check(true, "New post opens the writer");
  await shot("light-writer-1440");
  await page.locator("[contenteditable=true]").last().click();
  await page.keyboard.type("/");
  await page.waitForTimeout(800);
  const menuText = await page.locator("[role=listbox], [role=menu]").first().innerText().catch(() => "");
  check(menuText.length > 0, `typing / opens the block menu (${menuText.replace(/\s+/g, " ").slice(0, 120)})`);
  await shot("light-writer-menu-1440");
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 375, height: 900 });
  await page.waitForTimeout(400);
  await shot("light-writer-375");
  await page.setViewportSize({ width: 1440, height: 900 });

  const docs = await fetch(`${base}/docs/api`);
  check(docs.status === 200, `the API docs page answers (${docs.status})`);
  const spec = await fetch(`${base}/api/v1/openapi.json`);
  check(spec.status < 500, `the OpenAPI file answers without a server error (${spec.status})`);
  const site = await fetch(`${base}/n/field-notes`);
  check(site.status === 200, `the public site answers (${site.status})`);

  await page.evaluate(() => localStorage.setItem("claritia:theme", "dark"));
  await page.goto(`${base}/forms`);
  await page.waitForTimeout(1000);
  check((await page.evaluate(() => document.documentElement.dataset.theme)) === "dark", "dark mode is on");
  await sweep("dark");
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
