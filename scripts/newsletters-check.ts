// Newsletters in a real browser against the whole app (docs/newsletter-plan.md): the local stack
// (scripts/local-stack.mjs) and `next dev`, signed in as one test user. The first screen, a new newsletter, its page,
// Settings, the Welcome workflow, New issue onto the canvas, then a sent issue on the public archive, signup and
// double opt-in, growth on the page, a narrow screen and dark mode.
//   POSTGREST_BIN=… CHROMIUM_PATH=… node scripts/newsletters-check.ts   (SHOTS=dir saves screenshots)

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

const stack = spawn(process.execPath, ["scripts/local-stack.mjs"], { env: { ...process.env, LOCAL_OUT: out, LOCAL_PORT: String(port), LOCAL_DB: `claritia_news_${process.pid}`, PGOPTIONS: "-c client_min_messages=warning" }, stdio: ["ignore", "ignore", "inherit"], detached: true });
kids.push(stack);
await until(async () => existsSync(out), 240_000, "the local stack");
const st = JSON.parse(readFileSync(out, "utf8")) as { env: Record<string, string>; pg: string; session: object; storageKey: string; user: { id: string } };
rmSync(out, { force: true });
const base = `http://localhost:${appPort}`;
for (let tries = 0; ; tries++) {
  const app = spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev", "-p", String(appPort)], { env: { ...process.env, ...st.env, SECRETS_KEY: "screens-check-secrets-key-long-enough-1234", APP_URL: base, NEXT_TELEMETRY_DISABLED: "1" }, stdio: ["ignore", "ignore", "ignore"], detached: true });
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
/** No button or text runs past the right edge of its card. */
const spills = () =>
  page.evaluate(() =>
    [...document.querySelectorAll("main button, main a, main h1, main h2, main h3, main span")]
      .filter((el) => {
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
  await q(`update workspaces set named = true, name = 'Acme' where id in (select workspace_id from workspace_members where user_id = $1)`, [st.user.id]);
  await page.goto(`${base}/forms`);
  await page.waitForTimeout(3000);
  const nav = page.getByRole("navigation", { name: "Main" });
  await until(async () => (await nav.getByRole("link", { name: "Newsletters", exact: true }).count()) > 0 || (await nav.getByRole("button", { name: "Email" }).count()) > 0, 60_000, "the sidebar");
  if (!(await nav.getByRole("link", { name: "Newsletters", exact: true }).isVisible().catch(() => false))) await nav.getByRole("button", { name: "Email" }).first().click().catch(() => {});
  await nav.getByRole("link", { name: "Newsletters", exact: true }).click();
  await until(async () => new URL(page.url()).pathname === "/emails/newsletters", 30_000, "Newsletters to open");
  await page.getByText("Send a newsletter.").waitFor({ timeout: 60_000 });
  check(true, "Newsletters is in the sidebar and opens its first screen");
  await shot("1-first-screen");

  await page.getByRole("button", { name: "New newsletter" }).click();
  await page.getByRole("dialog").getByRole("textbox").fill("Field Notes");
  await page.getByRole("dialog").getByRole("button", { name: "Create" }).click();
  await until(async () => /^\/emails\/newsletters\/[0-9a-f-]{36}$/.test(new URL(page.url()).pathname), 30_000, "the new newsletter to open");
  const topic = new URL(page.url()).pathname.split("/").pop()!;
  await page.getByRole("button", { name: "New issue" }).waitFor({ timeout: 30_000 });
  const pub = (await q(`select slug, list_id, group_id from publications where topic_id = $1`, [topic]))[0];
  check(pub?.slug === "field-notes" && !!pub.list_id && !!pub.group_id, "New newsletter makes the newsletter with its list and group");
  await page.getByText("No issues sent yet").waitFor({ timeout: 30_000 });
  check((await page.getByText("Subscribers", { exact: true }).count()) > 0, "its page shows the numbers, the signup form and the Welcome workflow");
  check((await page.locator("pre").first().textContent())?.includes(`/n/field-notes/subscribe`) === true, "the signup form posts to the newsletter");
  await shot("2-newsletter-empty");

  // Settings: description and double opt-in.
  await page.getByRole("button", { name: "Settings" }).click();
  const sheet = page.getByRole("dialog");
  await sheet.getByLabel("Description").fill("Notes from the field, every Friday.");
  await sheet.getByRole("switch", { name: "Double opt-in" }).click();
  await shot("3-settings");
  await sheet.getByRole("button", { name: "Save" }).click();
  await until(async () => (await q(`select double_opt_in, description from publications where topic_id = $1`, [topic]))[0]?.double_opt_in === true, 30_000, "settings to save");
  check(true, "Settings saves the description and double opt-in");

  // Welcome workflow.
  await page.getByText("Welcome workflow").locator("..").getByRole("button", { name: "Add" }).click();
  await until(async () => new URL(page.url()).pathname.startsWith("/emails/automations/"), 60_000, "the Welcome workflow to open");
  const wf = (await q(`select w.id, w.draft from workflows w join publications p on p.welcome_workflow = w.id where p.topic_id = $1`, [topic]))[0];
  check(wf?.draft?.trigger?.kind === "list" && wf.draft.trigger.lists[0] === pub.list_id, "Add makes the Welcome workflow on the newsletter's list and opens it");
  await page.waitForTimeout(2500);
  await shot("4-welcome-workflow");

  // New issue onto the canvas.
  await page.goto(`${base}/emails/newsletters/${topic}`);
  await page.getByRole("button", { name: "New issue" }).click();
  await until(async () => new URL(page.url()).pathname === `/emails/campaigns/group/${pub.group_id}`, 60_000, "the canvas to open");
  const issue = (await q(`select id, name, topic_id from emails where group_id = $1`, [pub.group_id]))[0];
  check(issue?.name === "Issue 1" && issue.topic_id === topic, "New issue opens Issue 1 on the canvas, on the newsletter's topic");
  await page.waitForTimeout(4000);
  await shot("5-canvas");

  // Send it by hand in the database: two subscribers, one message each, one opened.
  const ws = (await q(`select workspace_id from publications where topic_id = $1`, [topic]))[0].workspace_id;
  const html = `<html><head><title>x</title></head><body><!--clr-web--><div><a href="{{web_url|x}}">View in browser</a></div><!--/clr-web--><h1>Spring at the farm</h1><p>Hi {{first_name|reader}}, the beans are up.</p><a href="{{unsubscribe_url}}">Unsubscribe</a></body></html>`;
  await q(`update emails set subject = 'Spring at the farm', preheader = 'The beans are up', html = $2, status = 'sent' where id = $1`, [issue.id, html]);
  const people = await Promise.all(["ana", "ben"].map(async (n) => (await q(`insert into contacts (workspace_id, email, email_clean, first_name) values ($1, $2, $2, $3) returning id`, [ws, `${n}@farm.test`, n]))[0].id as string));
  await Promise.all(people.map((c) => q(`insert into subscriptions (workspace_id, contact_id, topic_id, status) values ($1, $2, $3, 'subscribed')`, [ws, c, topic])));
  await Promise.all(people.map((c, i) => q(`insert into email_messages (workspace_id, email_id, contact_id, to_email, dedupe, status, sent_at, first_open_at) values ($1, $2, $3, $4, $5, 'sent', now(), $6)`, [ws, issue.id, c, i ? "ben@farm.test" : "ana@farm.test", `${issue.id}:${c}`, i ? null : new Date()])));

  await page.goto(`${base}/emails/newsletters/${topic}`);
  await page.getByText("Spring at the farm").first().waitFor({ timeout: 30_000 });
  const row = page.locator("tr", { hasText: "Spring at the farm" });
  check((await row.textContent())?.includes("50%") === true, "the issue shows in the table with its open rate");
  check((await spills()).length === 0, `nothing spills out of its box (${(await spills()).join(", ")})`);
  await shot("6-newsletter-with-issue");

  // The public archive.
  const pubPage = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const home = await pubPage.goto(`${base}/n/field-notes`);
  check(home?.status() === 200 && (await pubPage.getByText("Spring at the farm").count()) === 1, "the archive home lists the sent issue");
  check(!(await pubPage.content()).includes("ana@farm.test"), "the archive shows nobody's address");
  await shot("7-archive-home", pubPage);
  await pubPage.getByText("Spring at the farm").click();
  await pubPage.waitForLoadState();
  const issuePathname = new URL(pubPage.url()).pathname;
  check(issuePathname === `/n/field-notes/spring-at-the-farm-${issue.id.slice(0, 8)}`, "the issue opens at its own address");
  const body = await pubPage.content();
  check(body.includes("Hi reader") && !body.includes("View in browser") && !body.includes("{{"), "the issue page shows the issue as written, with no reader's values");
  check(body.includes(`<link rel="canonical"`) && body.includes(`og:title`), "the issue page has search tags");
  await shot("8-archive-issue", pubPage);
  check((await pubPage.goto(`${base}/n/field-notes/old-subject-${issue.id.slice(0, 8)}`))?.url().endsWith(issuePathname) === true, "an old address moves to the current one");

  // Hide it from the page.
  await row.getByRole("switch").click();
  await until(async () => (await q(`select archive_hidden from emails where id = $1`, [issue.id]))[0].archive_hidden === true, 20_000, "the issue to hide");
  check((await pubPage.goto(`${base}${issuePathname}`))?.status() === 404, "a hidden issue is a 404 at once, even in a browser that saw it");
  await row.getByRole("switch").click();
  await until(async () => (await q(`select archive_hidden from emails where id = $1`, [issue.id]))[0].archive_hidden === false, 20_000, "the issue to show");

  // Signup from the archive with double opt-in on: nobody joins until the click.
  await pubPage.goto(`${base}/n/field-notes`);
  await pubPage.getByLabel("Email address").fill("cy@gmail.com");
  await pubPage.getByRole("button", { name: "Subscribe" }).click();
  await pubPage.getByText("Check your inbox").waitFor({ timeout: 30_000 });
  const cy = await q(`select s.status from contacts c left join subscriptions s on s.contact_id = c.id and s.topic_id = $1 where c.email_clean = 'cy@gmail.com'`, [topic]);
  check(cy.length === 1 && cy[0].status == null, "a signup with double opt-in waits for the click");
  const token = (await q(`select token from newsletter_pending where topic_id = $1`, [topic]))[0].token as string;
  const sent = await q(`select e.subject from email_messages m join emails e on e.id = m.email_id where m.to_email = 'cy@gmail.com'`);
  check(sent.length === 1 && sent[0].subject.startsWith("Confirm your subscription"), "the confirm email is queued once");
  await shot("9-check-inbox", pubPage);
  await pubPage.goto(`${base}/n/confirm/${token}`);
  check((await q(`select 1 from subscriptions where topic_id = $1 and status = 'subscribed'`, [topic])).length === 2, "opening the confirm link changes nothing");
  await shot("10-confirm", pubPage);
  await pubPage.getByRole("button", { name: "Confirm" }).click();
  await pubPage.getByText("You're subscribed").waitFor({ timeout: 30_000 });
  check((await q(`select 1 from subscriptions where topic_id = $1 and status = 'subscribed'`, [topic])).length === 3, "Confirm subscribes them");
  const bad = await fetch(`${base}/n/field-notes/subscribe`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: "x@mailinator.com" }) });
  check(bad.status === 400, "a throwaway address is refused");
  const bot = await fetch(`${base}/n/field-notes/subscribe`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: "email=bot%40gmail.com&website=spam" });
  check(bot.status === 200 && (await q(`select 1 from contacts where email_clean = 'bot@gmail.com'`)).length === 0, "a bot that fills the hidden field adds nobody");

  // Growth on the page, then a narrow screen and dark mode.
  await page.reload();
  await page.getByText("Where they came from").waitFor({ timeout: 30_000 });
  check((await page.getByText("Archive page").count()) > 0, "sources show the archive signup");
  await shot("11-growth");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(800);
  check((await spills()).length === 0, `nothing spills on a phone (${(await spills()).join(", ")})`);
  await shot("12-phone");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "dark" });
  await page.evaluate(() => document.documentElement.classList.add("dark"));
  await page.waitForTimeout(500);
  await shot("13-dark");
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
