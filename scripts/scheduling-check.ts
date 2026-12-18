// Scheduling in three pages (docs/scheduling-simplify-plan.md Part B) in a real browser: the sidebar's three items,
// Meetings with its Show dropdown, Meeting types with the Kind dropdown, the New dialog, the one editor's sections, the
// booking page sheet, Availability as one page, and the old addresses. Light and dark, no page errors, nothing spilling.
//   POSTGREST_BIN=… CHROMIUM_PATH=… node scripts/scheduling-check.ts   (SHOTS=dir saves screenshots)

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
const HEIGHT = 900;
const SNIPPET = 40;
const STACK_PORT_BASE = 54800;
const APP_PORT_BASE = 3800;
const PORT_SPREAD = 400;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const inOrder = <T>(items: T[], fn: (item: T) => Promise<void>) => items.reduce((prev, item) => prev.then(() => fn(item)), Promise.resolve());
const until = async (fn: () => Promise<boolean>, ms: number, what: string): Promise<void> => {
  if (await fn().catch(() => false)) return;
  if (ms <= 0) throw new Error(`Timed out: ${what}`);
  await wait(POLL_MS);
  return until(fn, ms - POLL_MS, what);
};
const SHOTS = process.env.SHOTS;
const SECRET = "scheduling-check-secrets-key-long-enough-1234";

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

const stack = spawn(process.execPath, ["scripts/local-stack.mjs"], { env: { ...process.env, LOCAL_OUT: out, LOCAL_PORT: String(port), LOCAL_DB: `claritia_sched_${process.pid}`, PGOPTIONS: "-c client_min_messages=warning" }, stdio: ["ignore", "ignore", "inherit"], detached: true });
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
  const user = st.user.id;
  const acc = (await q(`insert into calendar_accounts (workspace_id, user_id, provider, account_email) values ($1, $2, 'fake', 'me@acme.com') returning id`, [ws, user]))[0].id;
  await q(`insert into calendar_lists (account_id, calendar_id, name, busy, write) values ($1, 'primary', 'Work', true, true)`, [acc]);
  const allDay = Object.fromEntries(["mon", "tue", "wed", "thu", "fri", "sat", "sun"].map((d) => [d, [["09:00", "17:00"]]]));
  await q(`insert into availability (workspace_id, user_id, tz, weekly, overrides) values ($1, $2, 'UTC', $3, '[]')`, [ws, user, allDay]);
  await q(`insert into booking_profiles (workspace_id, user_id, slug, name) values ($1, $2, 'sam', 'Sam Lee') on conflict do nothing`, [ws, user]);
  const settings = { lengths: [30], location: { kind: "google_meet" }, bufferBefore: 0, bufferAfter: 0, notice: 60, window: 7, perDay: 0, perWeek: 0, step: 30, rrMode: "flexible", seats: 1, reschedule: "same_host", reminders: [60], noShowFollowUp: true, confirmation: { kind: "message" }, questions: [] };
  const typeId = (await q(`insert into meeting_types (workspace_id, slug, name, kind, hosts, settings) values ($1, 'intro', 'Intro call', 'one', $2, $3) returning id`, [ws, JSON.stringify([{ user_id: user }]), settings]))[0].id as string;

  await inOrder(["light", "dark"], async (theme) => {
    await page.evaluate((t) => localStorage.setItem("claritia:theme", t), theme);
    const tag = (s: string) => `${s} (${theme})`;
    // The sidebar holds the three pages.
    await open("/scheduling/types");
    const items = await page.locator("nav a, nav button").allTextContents();
    check(["Meetings", "Meeting types", "Availability"].every((l) => items.some((t) => t.trim() === l)) && !items.some((t) => /Links and polls|Booking page|Upcoming/.test(t.trim())), tag("the sidebar has Meetings, Meeting types and Availability"));
    await page.getByText("Intro call").first().waitFor({ timeout: PAGE_WAIT_MS });
    check(await page.getByRole("button", { name: "Kind" }).isVisible(), tag("Meeting types has a Kind dropdown"));
    check(await page.getByRole("button", { name: /Your booking page/ }).isVisible(), tag("the booking page opens from the header"));
    check(!(await spills()).length, tag("Meeting types: nothing spills"));
    await shot(`types-${theme}`);

    // The row menu holds the sharing.
    await page.locator("tr", { hasText: "Intro call" }).getByRole("button", { name: /More|Actions/ }).first().click();
    const menu = await page.getByRole("menuitem").allTextContents();
    check(["One-time link", "Poll", "Suggest times by email", "Embed on a website"].every((l) => menu.some((t) => t.includes(l))) && !menu.some((t) => t.includes("All settings")), tag("the row menu holds sharing and no All settings"));
    await shot(`types-menu-${theme}`);
    await page.keyboard.press("Escape");

    // New: a short dialog, then the panel.
    await page.getByRole("button", { name: /New meeting type/ }).first().click();
    await page.getByRole("dialog").waitFor({ timeout: 10_000 });
    check(await page.getByRole("button", { name: "Length" }).isVisible(), tag("New asks for a length"));
    check(await page.getByRole("button", { name: "Who takes it" }).isVisible(), tag("New asks who takes it"));
    await shot(`types-new-${theme}`);
    await page.getByLabel("Name").fill("Demo");
    await page.getByRole("dialog").getByRole("button", { name: "Create" }).click();
    await until(async () => new URL(page.url()).pathname === "/scheduling/types/new", 10_000, "the new panel");
    await page.waitForTimeout(SETTLE_MS);
    const sections = await page.locator("button[aria-expanded]").allTextContents();
    check(["Basics", "When", "Who", "Questions", "After booking", "Emails"].every((l) => sections.some((t) => t.includes(l))), tag("the editor has Basics, When, Who, Questions, After booking and Emails"));
    await shot(`types-panel-${theme}`);

    // One type's panel.
    await open(`/scheduling/types/${typeId}`);
    await shot(`type-panel-${theme}`);
    check(!errors.length, tag(`a type's panel has no page errors ${errors.join(" | ")}`));

    // The booking page sheet, also from its old address.
    await open("/scheduling/booking");
    check(new URL(page.url()).pathname === "/scheduling/types/booking", tag("the old booking page address opens the sheet"));
    check(await page.getByText("Your booking page").first().isVisible(), tag("the booking page sheet shows"));
    // Nothing (the sidebar included) is drawn over the sheet: the top element at its left edge belongs to it.
    const covered = await page.evaluate(() => {
      const at = document.elementFromPoint(40, 300);
      return !at || !at.closest(".fixed.inset-0");
    });
    check(!covered, tag("the sidebar is not drawn over the booking page sheet"));
    await shot(`booking-sheet-${theme}`);

    // Links and polls under Kind, also from its old address.
    await open("/scheduling/links");
    check(new URL(page.url()).pathname === "/scheduling/types/links", tag("the old links address opens Meeting types"));
    check(await page.getByRole("button", { name: "Kind" }).isVisible(), tag("links keep the Kind dropdown"));
    await shot(`links-${theme}`);

    // Meetings with Show.
    await open("/scheduling/upcoming");
    check(await page.getByRole("button", { name: "Show" }).isVisible(), tag("Meetings has a Show dropdown"));
    check(await page.getByRole("button", { name: "Next week" }).isVisible(), tag("Meetings opens on the calendar"));
    check(!(await page.getByPlaceholder("Ask Tia anything").count()), tag("no Ask Tia box at the foot of the page"));
    await page.getByRole("button", { name: "Next week" }).click();
    check(await page.getByRole("button", { name: "Today" }).isVisible(), tag("Next week moves the calendar and shows Today"));
    await page.getByRole("button", { name: "Today" }).click();
    check(!(await spills()).length, tag("Meetings: nothing spills"));
    await shot(`meetings-${theme}`);

    // Availability, one page; old tabs scroll to their part, the team tab opens Settings › Team.
    await open("/scheduling/availability");
    check(await page.getByText("Weekly hours").first().isVisible().catch(() => false) || (await page.getByRole("button", { name: "Schedule" }).isVisible()), tag("Availability shows the weekly hours"));
    check(await page.getByText("Days off and other hours").first().isVisible(), tag("Availability shows days off on the same page"));
    check(!(await page.getByRole("tab").count()), tag("Availability has no tabs"));
    check(!(await spills()).length, tag("Availability: nothing spills"));
    await shot(`availability-${theme}`);
    await open("/scheduling/availability/team");
    check(new URL(page.url()).pathname.startsWith("/settings"), tag("the old team tab opens Settings"));
    await shot(`settings-team-${theme}`);
    check(!errors.length, tag(`no page errors ${errors.join(" | ")}`));
  });
} catch (e) {
  failures.push(String(e));
  console.log(`FAIL ${String(e)}`);
} finally {
  await browser.close();
  await db.end();
  stop();
}
console.log(failures.length ? `\n${failures.length} failed` : "\nall passed");
process.exit(failures.length ? 1 : 0);
