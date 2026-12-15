// The redesign (docs/redesign-plan.md, R3) in a real browser against the whole app: the local stack and `next dev`,
// signed in as one test user. Every sidebar page opens with no page errors and nothing spilling out of its box, at the
// open sidebar (1440px) and the folded one (1024px), in light and dark. A new workspace shows each tool's first screen
// with its tile drawing; with people in it, Audiences shows them, and a search that finds no one shows the nomatch
// drawing.
//   POSTGREST_BIN=… CHROMIUM_PATH=… node scripts/redesign-check.ts   (SHOTS=dir saves screenshots)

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
const SETTLE_MS = 2500;
const OPEN_WIDTH = 1440;
const FOLDED_WIDTH = 1024;
const HEIGHT = 900;
const PEOPLE = 12;
const SNIPPET = 40;
const SHOWN_SPILLS = 3;
const STACK_PORT_BASE = 54400;
const APP_PORT_BASE = 3400;
const PORT_SPREAD = 400;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Runs `fn` on each item one after another (the browser does one thing at a time). */
const inOrder = <T>(items: T[], fn: (item: T) => Promise<void>) => items.reduce((prev, item) => prev.then(() => fn(item)), Promise.resolve());
const until = async (fn: () => Promise<boolean>, ms: number, what: string): Promise<void> => {
  if (await fn().catch(() => false)) return;
  if (ms <= 0) throw new Error(`Timed out: ${what}`);
  await wait(POLL_MS);
  return until(fn, ms - POLL_MS, what);
};
const SHOTS = process.env.SHOTS;
const SECRET = "redesign-check-secrets-key-long-enough-1234";

/** Each sidebar page, and whether a new workspace shows its first screen with a drawing there. */
const SCREENS: { name: string; path: string; drawing: boolean }[] = [
  { name: "chat", path: "/chat", drawing: true },
  { name: "audiences", path: "/emails/audiences", drawing: true },
  { name: "campaigns", path: "/emails/campaigns", drawing: true },
  { name: "performance", path: "/emails/analytics", drawing: true },
  // A new workspace already holds the Meetings folder of workflows, so Workflows is never empty.
  { name: "workflows", path: "/emails/automations", drawing: false },
  { name: "forms", path: "/forms", drawing: true },
  { name: "meeting-types", path: "/scheduling/types", drawing: true },
  { name: "upcoming", path: "/scheduling/upcoming", drawing: true },
  { name: "availability", path: "/scheduling/availability", drawing: false },
  { name: "booking-page", path: "/scheduling/booking", drawing: false },
  { name: "links", path: "/scheduling/links", drawing: true },
  { name: "landing-pages", path: "/pages", drawing: true },
  { name: "ads", path: "/ads", drawing: true },
  { name: "apps", path: "/apps", drawing: false },
  { name: "settings", path: "/settings", drawing: false },
];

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

const stack = spawn(process.execPath, ["scripts/local-stack.mjs"], { env: { ...process.env, LOCAL_OUT: out, LOCAL_PORT: String(port), LOCAL_DB: `claritia_redesign_${process.pid}`, PGOPTIONS: "-c client_min_messages=warning" }, stdio: ["ignore", "ignore", "inherit"], detached: true });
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
  await until(async () => exited || (await fetch(`${base}/forms`)).ok, DEV_WAIT_MS, "next dev").catch((e: Error) => {
    if (tries) throw e;
  });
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
/** No button or text runs past the right edge of its card. A table that scrolls sideways in its own box is fine. */
const spills = () =>
  page.evaluate(() =>
    [...document.querySelectorAll("main button, main a, main h1, main h2, main h3, main span")]
      .filter((el) => {
        if (el.closest(".overflow-x-auto, .overflow-auto")) return false;
        const r = el.getBoundingClientRect();
        const box = el.closest("section, [class*=rounded]")?.getBoundingClientRect();
        return r.width > 0 && box && r.right > box.right + 1;
      })
      .map((el) => (el.textContent ?? "").slice(0, SNIPPET)),
  );
const open = async (path: string) => {
  errors.length = 0;
  await page.goto(`${base}${path}`);
  await page.locator("main").first().waitFor({ timeout: PAGE_WAIT_MS });
  await page.waitForTimeout(SETTLE_MS);
};

try {
  await page.goto(`${base}/`);
  await until(async () => (await q(`select 1 from workspace_members where user_id = $1`, [st.user.id])).length > 0, PAGE_WAIT_MS, "the workspace");
  const ws = (await q(`select workspace_id from workspace_members where user_id = $1`, [st.user.id]))[0].workspace_id as string;
  await q(`update workspaces set named = true, name = 'Acme' where id = $1`, [ws]);

  // A new workspace: each tool's first screen, light and dark, open and folded.
  const views = ["light", "dark"].flatMap((theme) => [OPEN_WIDTH, FOLDED_WIDTH].map((width) => ({ theme, width })));
  await inOrder(views, async ({ theme, width }) => {
    await page.evaluate((t) => localStorage.setItem("claritia:theme", t), theme);
    await page.setViewportSize({ width, height: HEIGHT });
    await inOrder(SCREENS, async (s) => {
      const where = `${s.name} (${theme}, ${width}px)`;
      const opened = await open(s.path).then(
        () => true,
        (e: Error) => (check(false, `${where} opens: ${e.message}`), false),
      );
      if (!opened) return;
      check(errors.length === 0, `${where} has no page errors${errors.length ? `: ${errors[0]}` : ""}`);
      const spilled = await spills();
      check(spilled.length === 0, `${where} has nothing spilling${spilled.length ? `: ${spilled.slice(0, SHOWN_SPILLS).join(" | ")}` : ""}`);
      if (s.drawing && theme === "light" && width === OPEN_WIDTH) check((await page.locator("main svg[data-drawing]").count()) > 0, `${s.name} first screen shows its drawing`);
      await shot(`empty-${s.name}-${theme}-${width}`);
    });
  });

  // With people: Audiences lists them, and a search that finds no one shows the nomatch drawing.
  await q(`insert into contacts (workspace_id, email, email_clean, source, created_at) select $1, 'person' || i || '@acme.io', 'person' || i || '@acme.io', 'form', now() - make_interval(days => i) from generate_series(0, $2::int - 1) i`, [ws, PEOPLE]);
  await page.evaluate(() => localStorage.setItem("claritia:theme", "light"));
  await page.setViewportSize({ width: OPEN_WIDTH, height: HEIGHT });
  await open("/emails/audiences");
  await until(async () => (await page.getByText("person0@acme.io").count()) > 0, PAGE_WAIT_MS, "the people list");
  check(true, "Audiences lists people");
  check((await page.locator("main svg[data-drawing]").count()) === 0, "Audiences with people shows no drawing");
  await shot("full-audiences");
  const search = page.locator("main input[type=search], main input[placeholder*=Search i]").first();
  if (await search.count()) {
    await search.fill("nobody-matches-this");
    await until(async () => (await page.locator('main svg[data-drawing="nomatch"]').count()) > 0, PAGE_WAIT_MS, "the nomatch drawing");
    check(true, "a search with no results shows the nomatch drawing");
    await shot("nomatch-audiences");
  } else check(false, "Audiences has a search box");
} catch (e) {
  check(false, `the run finished: ${(e as Error).message}`);
} finally {
  await browser.close();
  await db.end();
  stop();
}
console.log(failures.length ? `\n${failures.length} failed` : "\nall passed");
process.exit(failures.length ? 1 : 0);
