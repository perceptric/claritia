// Emails › Performance at any size (249, docs/performance.md), in a real browser against the whole app: the local stack and
// `next dev`, signed in as one test user. No domain, nothing sent, four emails from an app, a quiet period, 27 sends, then
// 130 emails with tabs, a search, an order and pages, a workflow opened, the export, sending paused, and the emails part
// failing on its own with Try again. No page errors and nothing spilling out of its box at 1440, 1024 and 390px, in light
// and dark. Nothing is sent: no worker runs.
//   POSTGREST_BIN=… CHROMIUM_PATH=… node scripts/performance-check.ts   (SHOTS=dir saves screenshots)
//   STACK_JSON=file APP=http://localhost:3400 uses a stack and an app already running, with an empty workspace.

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
const POLL_MS = 250;
const STACK_WAIT_MS = 240_000;
const DEV_WAIT_MS = 300_000;
const PAGE_WAIT_MS = Number(process.env.PAGE_WAIT_MS ?? 60_000);
const SETTLE_MS = 700;
const WIDE = 1440;
const MIDDLE = 1024;
const PHONE = 390;
const HEIGHT = 900;
const SNIPPET = 40;
const PORT_SPREAD = 400;
const SHOTS = process.env.SHOTS;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const inOrder = <T>(items: T[], fn: (item: T) => Promise<void>) => items.reduce(async (prev, item) => (await prev, fn(item)), Promise.resolve());
const until = async (fn: () => Promise<boolean>, ms: number, what: string): Promise<void> => {
  if (await fn().catch(() => false)) return;
  if (ms <= 0) throw new Error(`Timed out: ${what}`);
  await wait(POLL_MS);
  return until(fn, ms - POLL_MS, what);
};

const kids: ChildProcess[] = [];
const stop = () =>
  kids.forEach((k) => {
    try {
      if (k.pid) process.kill(-k.pid, "SIGTERM");
    } catch {}
  });
process.on("exit", stop);

type Stack = { env: Record<string, string>; pg: string; session: object; storageKey: string; user: { id: string } };
const running = process.env.STACK_JSON;
const appPort = 3800 + (process.pid % PORT_SPREAD);
const base = running ? (process.env.APP ?? "http://localhost:3400") : `http://localhost:${appPort}`;
const ownStack = async (): Promise<Stack> => {
  const out = join(tmpdir(), `claritia-stack-${process.pid}.json`);
  kids.push(spawn(process.execPath, ["scripts/local-stack.mjs"], { env: { ...process.env, LOCAL_OUT: out, LOCAL_PORT: String(54800 + (process.pid % PORT_SPREAD)), LOCAL_DB: `claritia_perf_${process.pid}`, PGOPTIONS: "-c client_min_messages=warning" }, stdio: ["ignore", "ignore", "inherit"], detached: true }));
  await until(async () => existsSync(out), STACK_WAIT_MS, "the local stack");
  const made = JSON.parse(readFileSync(out, "utf8")) as Stack;
  rmSync(out, { force: true });
  /** A dev server that stops on its first try gets one more. */
  const startApp = async (tries = 0): Promise<void> => {
    const app = spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev", "-p", String(appPort)], { env: { ...process.env, ...made.env, SECRETS_KEY: "performance-check-secrets-key-123456", APP_URL: base, NEXT_TELEMETRY_DISABLED: "1" }, stdio: ["ignore", "ignore", "ignore"], detached: true });
    kids.push(app);
    let exited = false;
    app.on("exit", () => (exited = true));
    await until(async () => exited || (await fetch(`${base}/emails/analytics`)).ok, DEV_WAIT_MS, "next dev");
    if (exited && tries) throw new Error("next dev stopped");
    return exited ? startApp(tries + 1) : undefined;
  };
  await startApp();
  return made;
};
const st = running ? (JSON.parse(readFileSync(running, "utf8")) as Stack) : await ownStack();

const db = new pg.Client({ connectionString: st.pg });
await db.connect();
const q = async (sql: string, p: unknown[] = []) => (await db.query(sql, p)).rows;
const browser = await pw.chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
const page = await browser.newPage({ viewport: { width: WIDE, height: HEIGHT } });
page.setDefaultTimeout(PAGE_WAIT_MS);
const errors: string[] = [];
page.on("pageerror", (e) => errors.push(e.message));
const button = (name: string | RegExp) => page.getByRole("button", { name, exact: true }).first();
/** A card by its title. */
const card = (title: string) => page.locator("main section, main div").filter({ has: page.getByRole("heading", { name: title, exact: true, level: 2 }) }).last().locator("xpath=..");
const rows = (title: string) => card(title).locator("tbody tr");
const words = async (title: string) => (await card(title).innerText()).replace(/\s+/g, " ");
const strip = async () => (await page.locator("main .grid").first().innerText()).replace(/\s+/g, " ");
/** Buttons, words and tables past the right edge of their box, or of the page. */
const spills = () =>
  page.evaluate(
    (n) =>
      [...document.querySelectorAll("main button, main h2, main table, main td span, main p")]
        .filter((el) => {
          if (el.closest(".overflow-x-auto")) return false;
          const r = el.getBoundingClientRect();
          const box = el.closest("[class*=rounded-xl], [class*=shadow-rest]")?.getBoundingClientRect();
          return r.width > 0 && r.left < innerWidth && ((box && r.right > box.right + 1) || r.right > innerWidth + 1);
        })
        .map((el) => (el.textContent ?? "").slice(0, n)),
    SNIPPET,
  );
const go = async (waitFor: string) => {
  errors.length = 0;
  await page.goto(`${base}/emails/analytics`);
  await page.getByText(waitFor).first().waitFor();
  await page.waitForTimeout(SETTLE_MS);
};
const looks = [
  { theme: "light", width: WIDE },
  { theme: "dark", width: WIDE },
  { theme: "light", width: MIDDLE },
  { theme: "light", width: PHONE },
];
const everyLook = async (name: string, waitFor: string) => {
  await inOrder(looks, async ({ theme, width }) => {
    await page.evaluate((t) => localStorage.setItem("claritia:theme", t), theme);
    await page.setViewportSize({ width, height: HEIGHT });
    await go(waitFor);
    const bad = [...errors, ...(await spills())];
    check(!bad.length, `${name} ${theme} ${width}: no page errors, nothing spilling${bad.length ? ` (${bad.slice(0, 3).join(" | ")})` : ""}`);
    if (SHOTS) await page.screenshot({ path: join(SHOTS, `${`${name} ${theme} ${width}`.replace(/\W+/g, "-")}.png`), fullPage: true });
  });
  await page.evaluate(() => localStorage.setItem("claritia:theme", "light"));
  await page.setViewportSize({ width: WIDE, height: HEIGHT });
  await go(waitFor);
};

try {
  await page.goto(base);
  await page.evaluate(([k, v]) => localStorage.setItem(k, v), [st.storageKey, JSON.stringify(st.session)] as const);
  await page.goto(`${base}/`);
  const member = () => q(`select workspace_id from workspace_members where user_id = $1`, [st.user.id]);
  await until(async () => (await member()).length > 0, PAGE_WAIT_MS, "the workspace");
  const ws = (await member())[0].workspace_id as string;
  await q(`update workspaces set named = true, name = 'Northwind' where id = $1`, [ws]);
  const email = async (name: string, kind: string, subject = name) =>
    (await q(`insert into emails (workspace_id, name, kind, subject, html, text, status, marketing) values ($1, $2, $3, $4, '<p>x</p>', 'x', 'sent', $5) returning id`, [ws, name, kind, subject, kind !== "transactional"]))[0].id as string;
  const send = (id: string, n: number, o: { days?: number; opened?: number; clicked?: number; bounced?: number; tx?: boolean } = {}) =>
    q(
      `insert into email_messages (workspace_id, email_id, to_email, dedupe, status, sent_at, delivered_at, first_open_at, first_click_at, bounced, tx)
       select $1, $2, 'person' || i || '@example.com', gen_random_uuid()::text, case when i <= $7 then 'bounced' else 'delivered' end, now() - $4 * interval '1 day' - i * interval '1 minute',
              case when i > $7 then now() end, case when i > $7 and i <= $7 + $5 then now() end, case when i > $7 and i <= $7 + $6 then now() end, case when i <= $7 then 'hard' end, $8
       from generate_series(1, $3::int) i`,
      [ws, id, n, o.days ?? 0, o.opened ?? 0, o.clicked ?? 0, o.bounced ?? 0, !!o.tx],
    );

  // Nothing yet.
  await everyLook("no domain", "Send from your own domain");
  check((await page.getByRole("radiogroup", { name: "Period" }).count()) === 0, "no period to pick before there's anything to report");
  await button("Add domain").click();
  await page.waitForURL(/\/emails\/domains\/new$/);
  await q(`insert into sending_domains (workspace_id, domain, mail_from, tracking_host, status) values ($1, 'northwind.co', 'bounce.northwind.co', 'links.northwind.co', 'verified')`, [ws]);
  await go("No emails sent yet");
  await button("Open Workflows").click();
  await button("New workflow").waitFor();
  check(true, "with a domain, the next step is Workflows");

  // Four emails an app sent, to someone on no list: what started this.
  await q(`insert into contacts (workspace_id, email, email_clean, source) values ($1, 'ana@example.com', 'ana@example.com', 'api')`, [ws]);
  await send(await email("Client invoice", "transactional"), 4, { tx: true });
  await everyLook("four emails", "Emails sent");
  check(/Contacts 1 .*Emails sent 4 Delivered 4 of 4 Clicked 0 of 4$/i.test((await strip()).trim()), `the numbers say what's known (${await strip()})`);
  check((await rows("Emails sent").count()) === 4, "each of the four is listed");
  check((await card("Emails sent").locator("th").allInnerTexts()).join() === "To,Email,Status,Clicked,Sent", "no column for opens nobody could see");
  await rows("Emails sent").first().click();
  await page.waitForURL(/\/emails\/transactional\/logs\/[0-9a-f-]{36}$/);
  check(true, "a send opens in Logs");

  // A quiet week, the last email a month back.
  await q(`update email_messages set sent_at = sent_at - interval '40 days' where workspace_id = $1`, [ws]);
  await go("No emails in the last 30 days");
  await everyLook("quiet period", "No emails in the last 30 days");
  await button("View 90 days").click();
  await until(async () => (await rows("Emails sent").count()) === 4, PAGE_WAIT_MS, "the longer period");
  check(true, "View 90 days shows them");

  // 27 sends of 3 emails: a table, counts, and the latest 5.
  await send(await email("Holiday hours", "broadcast"), 12, { opened: 7, clicked: 2 });
  await send(await email("Sign-in code", "transactional"), 15, { tx: true, days: 1 });
  await everyLook("27 sends", "Latest sends");
  check((await rows("Emails").count()) === 2 && (await rows("Latest sends").count()) === 5, "a row an email, and the latest five");
  check((await words("Emails")).includes("7 of 12"), "counts in place of rates while there are few");
  check((await page.getByRole("tab", { name: /^Campaigns/ }).count()) === 0, "no tabs or search for two emails");

  // 130 emails, a workflow among them.
  await inOrder(Array.from({ length: 125 }, (_, i) => i), async (i) => {
    const kind = i % 5 ? "broadcast" : "transactional";
    await send(await email(`${kind === "broadcast" ? "Update" : "Notice"} ${i + 1}`, kind), 20 + i, kind === "broadcast" ? { days: 2 + (i % 25), opened: 8 + (i % 9), clicked: 1 + (i % 4) } : { days: 2 + (i % 25), tx: true });
  });
  await send(await email("Old list", "broadcast"), 200, { days: 3, bounced: 30, opened: 20 });
  const wf = (await q(`insert into workflows (workspace_id, name) values ($1, 'Welcome series') returning id`, [ws]))[0].id as string;
  await inOrder(["Welcome to Northwind", "Your first order", "A favor to ask"], async (subject) => {
    const e = await email(`Welcome series: ${subject}`, "journey", subject);
    await q(`insert into workflow_emails (workflow_id, version, step_id, email_id) values ($1, 1, $2, $3)`, [wf, subject.slice(0, 4).trim(), e]);
    await send(e, 90, { opened: 40, clicked: 9 });
  });
  await q(`insert into contacts (workspace_id, email, email_clean, source, created_at) select $1, 'c' || i || '@example.com', 'c' || i || '@example.com', case when i % 3 = 0 then 'form' else 'import' end, now() - (i % 80) * interval '1 day' from generate_series(1, 400) i`, [ws]);
  await everyLook("130 emails", "Welcome series");
  check((await words("Emails")).includes("1–10 of 129"), `ten at a time (${(await words("Emails")).match(/\d+–\d+ of \d+/)?.[0]})`);
  const seen = new Set<string>();
  const readPage = async (): Promise<void> => {
    for (const n of await card("Emails").locator("tbody tr td:first-child .font-medium").allInnerTexts()) seen.add(n);
    const next = card("Emails").getByRole("button", { name: "Next" });
    if (await next.isDisabled()) return;
    const at = (await words("Emails")).match(/\d+–/)![0];
    await next.click();
    await until(async () => (await words("Emails")).match(/\d+–/)![0] !== at && (await card("Emails").locator("table[aria-busy=false]").count()) === 1, PAGE_WAIT_MS, "the next page");
    return readPage();
  };
  await readPage();
  check(seen.size === 129, `every email shows once over the pages (${seen.size})`);
  await page.getByLabel("Search emails").fill("update 7");
  // Update 7 and 70 to 79, but for 71 and 76, which are notices.
  await until(async () => (await rows("Emails").count()) === 9 && (await rows("Emails").allInnerTexts()).every((t) => t.includes("Update 7")), PAGE_WAIT_MS, "the search");
  check(true, "the search finds by name, from its first page");
  await page.getByLabel("Search emails").fill("zebra");
  await page.getByText("No emails match").waitFor();
  if (SHOTS) await page.screenshot({ path: join(SHOTS, "no-match.png") });
  await button("Clear search").click();
  await until(async () => (await words("Emails")).includes("1–10 of 129"), PAGE_WAIT_MS, "the first page");
  check(true, "clearing the search goes back to the first page");
  await page.getByRole("tab", { name: /^Low delivery/ }).click();
  await until(async () => (await rows("Emails").count()) === 1, PAGE_WAIT_MS, "the low delivery tab");
  check((await words("Emails")).includes("Old list"), "Low delivery finds the one with bounces");
  await page.getByRole("tab", { name: /^All/ }).click();
  await button("Sort by Sent").click();
  await until(async () => (await rows("Emails").first().innerText()).includes("Welcome series"), PAGE_WAIT_MS, "the order");
  await page.getByRole("button", { name: "3 emails" }).click();
  await page.getByText("A favor to ask").waitFor();
  check(page.url().endsWith("/emails/analytics"), "a workflow opens its emails in place");
  if (SHOTS) await page.screenshot({ path: join(SHOTS, "workflow-open.png"), fullPage: true });
  const [file] = await Promise.all([page.waitForEvent("download"), button("Export").click()]);
  const csv = readFileSync(await file.path(), "utf8");
  check(csv.split("\n").filter((l) => /^"[^"]+","(campaign|workflow|transactional)"/.test(l)).length === 129, "the export has every email");

  // Sending paused, and the emails part failing alone.
  await q(`insert into send_settings (workspace_id, paused) values ($1, true) on conflict (workspace_id) do update set paused = true`, [ws]);
  await everyLook("paused", "Campaigns and workflows are paused.");
  await page.route("**/rpc/performance_emails", (r) => r.fulfill({ status: 500, contentType: "application/json", body: '{"message":"canceling statement due to statement timeout","code":"57014"}' }));
  await page.goto(`${base}/emails/analytics`);
  await button("Try again").waitFor();
  check((await strip()).includes("Emails sent") && (await page.getByRole("heading", { name: "Contact sources" }).count()) === 1, "when the emails fail, the rest of the report stays");
  if (SHOTS) await page.screenshot({ path: join(SHOTS, "emails-failed.png"), fullPage: true });
  await page.unroute("**/rpc/performance_emails");
  await button("Try again").click();
  await page.getByText("Welcome series").first().waitFor();
  check(true, "Try again brings them back");
} catch (e) {
  if (SHOTS) await page.screenshot({ path: join(SHOTS, "failed.png"), fullPage: true });
  check(false, `the run finished: ${(e as Error).message}`);
} finally {
  await browser.close();
  await db.end();
  stop();
}
console.log(failures.length ? `\n${failures.length} failed` : "\nall passed");
process.exit(failures.length ? 1 : 0);
