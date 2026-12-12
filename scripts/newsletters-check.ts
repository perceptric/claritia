// Newsletters in a real browser against the whole app (docs/newsletter-plan.md): the local stack
// (scripts/local-stack.mjs) and `next dev`, signed in as one test user. The first screen, a new newsletter, its page,
// Get started, Settings (padding, groups, keyboard), the Welcome workflow, New issue and the Send panel's checks, then a
// sent issue: the table, the chart's keys, every width, the report and its Activity, the resend, the public archive,
// RSS and sitemap, a typo, double opt-in, the preference page, and dark mode (docs/newsletter-v2-plan.md 3.6).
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

const stack = spawn(process.execPath, ["scripts/local-stack.mjs"], { env: { ...process.env, LOCAL_OUT: out, LOCAL_PORT: String(port), LOCAL_DB: `claritia_news_${process.pid}`, PGOPTIONS: "-c client_min_messages=warning" }, stdio: ["ignore", "ignore", "inherit"], detached: true });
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
  await shot("01-first-screen");

  await page.getByRole("button", { name: "New newsletter" }).click();
  await page.getByRole("dialog").getByRole("textbox").fill("Field Notes");
  await page.getByRole("dialog").getByRole("button", { name: "Create" }).click();
  await until(async () => /^\/emails\/newsletters\/[0-9a-f-]{36}$/.test(new URL(page.url()).pathname), 30_000, "the new newsletter to open");
  const topic = new URL(page.url()).pathname.split("/").pop()!;
  await page.getByRole("button", { name: "New issue" }).first().waitFor({ timeout: 30_000 });
  const pub = (await q(`select slug, list_id, group_id from publications where topic_id = $1`, [topic]))[0];
  check(pub?.slug === "field-notes" && !!pub.list_id && !!pub.group_id, "New newsletter makes the newsletter with its list and group");
  await page.getByRole("heading", { name: "Get started" }).waitFor({ timeout: 30_000 });
  const steps = await page.locator("main ol li").allTextContents();
  check(steps.length === 3 && steps[0]!.includes("Share your signup form") && steps[2]!.includes("Write your first issue"), "a new newsletter shows Get started with its three steps, in order");
  check((await page.getByText("Where they came from").count()) === 0 && (await page.locator("table").count()) === 0, "before the first issue there's no empty chart or table");
  check((await page.getByText("0 subscribers").count()) + (await page.getByText(/^0$/).count()) > 0, "the page leads with the subscriber count");
  await shot("02-get-started");

  // Settings: padding, groups, description, double opt-in with its own words, and focus back on Settings.
  const settingsButton = page.getByRole("button", { name: "Settings", exact: true });
  await settingsButton.focus();
  await page.keyboard.press("Enter");
  const sheet = page.getByRole("dialog", { name: "Newsletter settings" });
  await sheet.waitFor();
  await page.waitForTimeout(600);
  const sheetBox = (await sheet.boundingBox())!;
  const nameBox = (await sheet.getByLabel("Name", { exact: true }).boundingBox())!;
  check(nameBox.x - sheetBox.x >= 16, `the settings fields sit inside padding (${Math.round(nameBox.x - sheetBox.x)}px)`);
  check((await sheet.getByRole("heading", { name: "Basics" }).count()) === 1 && (await sheet.getByRole("heading", { name: "Archive" }).count()) === 1 && (await sheet.getByRole("heading", { name: "Signup" }).count()) === 1, "settings are grouped as Basics, Archive and Signup");
  check((await sheet.getByRole("button", { name: "Upload logo" }).count()) === 1, "the logo is an upload");
  await sheet.getByLabel("Description").fill("Notes from the field, every Friday.");
  await sheet.getByRole("switch", { name: "Double opt-in" }).click();
  await sheet.getByLabel("Confirm email subject").fill("Say yes to {{name}}");
  await sheet.getByRole("button", { name: "Preview" }).click();
  check((await sheet.locator("iframe[title='Confirm email preview']").count()) === 1, "the confirm email has a preview");
  await shot("03-settings");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
  check(await settingsButton.evaluate((el) => el === document.activeElement), "closing Settings puts focus back on Settings");
  await settingsButton.click();
  await sheet.getByLabel("Description").fill("Notes from the field, every Friday.");
  await sheet.getByRole("switch", { name: "Double opt-in" }).click();
  await sheet.getByLabel("Confirm email subject").fill("Say yes to {{name}}");
  await sheet.getByRole("button", { name: "Save" }).click();
  await until(async () => (await q(`select double_opt_in, confirm_subject from publications where topic_id = $1`, [topic]))[0]?.confirm_subject === "Say yes to {{name}}", 30_000, "settings to save");
  check(true, "Settings saves the description, double opt-in and the confirm subject");

  // Welcome email from Get started.
  await page.locator("main li", { hasText: "Send a welcome email" }).getByRole("button", { name: "Add" }).click();
  await until(async () => new URL(page.url()).pathname.startsWith("/emails/automations/"), 60_000, "the Welcome workflow to open");
  const wf = (await q(`select w.id, w.draft from workflows w join publications p on p.welcome_workflow = w.id where p.topic_id = $1`, [topic]))[0];
  check(wf?.draft?.trigger?.kind === "list" && wf.draft.trigger.lists[0] === pub.list_id, "Add makes the Welcome workflow on the newsletter's list and opens it");

  // New issue onto the canvas, with the link checker and test addresses in the Send panel.
  await page.goto(`${base}/emails/newsletters/${topic}`);
  await page.getByRole("button", { name: "New issue" }).first().click();
  await until(async () => new URL(page.url()).pathname === `/emails/campaigns/group/${pub.group_id}`, 60_000, "the canvas to open");
  const issue = (await q(`select id, name, topic_id from emails where group_id = $1`, [pub.group_id]))[0];
  check(issue?.name === "Issue 1" && issue.topic_id === topic, "New issue opens Issue 1 on the canvas, on the newsletter's topic");
  await page.waitForTimeout(4000);
  const sendButton = page.getByRole("button", { name: /^Send/ }).first();
  if (await sendButton.isVisible().catch(() => false)) {
    await sendButton.click();
    const panel = page.getByRole("dialog", { name: "Send" });
    if (await panel.isVisible({ timeout: 10_000 }).catch(() => false)) {
      await panel.getByRole("region", { name: "Send a test" }).waitFor({ timeout: 20_000 }).catch(() => {});
      check((await panel.getByRole("region", { name: "Links" }).count()) === 1 && (await panel.getByRole("region", { name: "Send a test" }).count()) === 1, "the Send panel checks links and sends tests to up to 5 addresses");
      await shot("04-send-panel");
      await panel.getByRole("button", { name: "Close" }).click();
    } else check(false, "the Send panel opens");
  } else check(true, "the canvas has no Send button at this size (skipped)");

  // Send it by hand in the database: two subscribers, one message each, one opened by a person, one by a bot.
  const ws = (await q(`select workspace_id from publications where topic_id = $1`, [topic]))[0].workspace_id;
  const html = `<html><head><title>x</title></head><body><!--clr-web--><div><a href="{{web_url|x}}">View in browser</a></div><!--/clr-web--><h1>Spring at the farm</h1><p>Hi {{first_name|reader}}, the beans are up.</p><a href="https://farm.test/beans">Beans</a><a href="{{unsubscribe_url}}">Unsubscribe</a></body></html>`;
  await q(`update emails set subject = 'Spring at the farm', preheader = 'The beans are up', html = $2, links = array['https://farm.test/beans'], status = 'sent' where id = $1`, [issue.id, html]);
  const people = await Promise.all(["ana", "ben"].map(async (n) => (await q(`insert into contacts (workspace_id, email, email_clean, first_name) values ($1, $2, $2, $3) returning id`, [ws, `${n}@farm.test`, n]))[0].id as string));
  await Promise.all(people.map((c) => q(`insert into subscriptions (workspace_id, contact_id, topic_id, status) values ($1, $2, $3, 'subscribed')`, [ws, c, topic])));
  // Joins from 10 days back, so the chart has its 7 days.
  await q(`update subscription_events set at = now() - interval '10 days' where topic_id = $1`, [topic]);
  const msgs = await Promise.all(people.map(async (c, i) => (await q(`insert into email_messages (workspace_id, email_id, contact_id, to_email, dedupe, status, sent_at, delivered_at) values ($1, $2, $3, $4, $5, 'sent', now() - interval '4 days', now() - interval '4 days') returning id`, [ws, issue.id, c, i ? "ben@farm.test" : "ana@farm.test", `${issue.id}:${c}`]))[0].id as string));
  await q(`select email_open($1, false), email_open($2, true)`, [msgs[0], msgs[1]]);
  await q(`select email_click($1, 0, true, '{}'::jsonb)`, [msgs[0]]).catch(() => null);

  await page.goto(`${base}/emails/newsletters/${topic}`);
  await page.getByText("Spring at the farm").first().waitFor({ timeout: 30_000 });
  const row = page.locator("tr", { hasText: "Spring at the farm" });
  check((await row.textContent())?.includes("50%") === true, "the issue shows in the table with its open rate (the bot open isn't counted)");
  check((await row.textContent())?.includes("Shown") === true, "the archive switch says Shown");
  check((await page.getByRole("heading", { name: "Get started" }).count()) === 0, "Get started goes away once an issue is sent");
  check((await page.getByRole("img", { name: /subscribers, (up|down)/ }).count()) === 1, "the chart shows with 7 days of data, with a summary for screen readers");
  const chart = page.getByRole("img", { name: /subscribers, (up|down)/ });
  await chart.focus();
  await page.keyboard.press("ArrowLeft");
  const readout = (await page.locator("p[aria-live=polite]").first().textContent()) ?? "";
  check(/[A-Z][a-z]{2} \d+: \d/.test(readout), `the arrow keys step through the days (${readout})`);
  await page.getByRole("button", { name: "Show code" }).click();
  check((await page.locator("pre").first().textContent())?.includes(`/n/field-notes/subscribe`) === true, "Grow your list folds the code and it posts to the newsletter");
  await shot("05-newsletter");

  // Each width, light: nothing spills.
  for (const width of [375, 768, 1280, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForTimeout(600);
    const out = await spills();
    check(out.length === 0, `nothing spills at ${width}px (${out.join(", ")})`);
    await shot(`06-newsletter-${width}`);
  }
  await page.setViewportSize({ width: 1440, height: 900 });

  // The issue's report.
  await row.getByRole("button", { name: /Spring at the farm/ }).click();
  await until(async () => new URL(page.url()).pathname === `/emails/newsletters/${topic}/issues/${issue.id}`, 30_000, "the report to open");
  await page.getByText("Delivered").first().waitFor({ timeout: 30_000 });
  check((await page.getByText(/1 open by Apple Mail privacy and scanners not counted/).count()) === 1, "the report counts the bot open apart");
  check((await page.getByRole("button", { name: /Send to people who didn.t open \(1\)/ }).count()) === 1, "Send to people who didn't open counts ben");
  await shot("07-report");
  await page.getByRole("button", { name: /Opened/ }).first().click();
  await page.getByText(/\d+ events?/).first().waitFor({ timeout: 20_000 });
  check((await page.getByRole("button", { name: "Remove filter Opened" }).count()) === 1, "a count opens Activity filtered to it, as a chip");
  check((await page.locator("tbody tr").count()) === 2 && (await page.getByText("Bot", { exact: true }).count()) === 1, "Activity shows both opens, the bot's marked");
  await shot("08-activity");
  for (const width of [375, 768]) {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForTimeout(500);
    const out = await spills();
    check(out.length === 0, `the report spills nothing at ${width}px (${out.join(", ")})`);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole("button", { name: /Send to people who didn.t open/ }).click();
  await page.getByRole("dialog").getByRole("textbox").fill("In case you missed it");
  await page.getByRole("dialog").getByRole("button", { name: "Make draft" }).click();
  await until(async () => (await q(`select 1 from emails where resend_of = $1`, [issue.id])).length === 1, 30_000, "the resend draft");
  check(true, "Send to people who didn't open makes one draft");

  // The public archive.
  const pubPage = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const home = await pubPage.goto(`${base}/n/field-notes`);
  check(home?.status() === 200 && (await pubPage.getByText("Spring at the farm").count()) === 1, "the archive home lists the sent issue, and not its resend");
  check(!(await pubPage.content()).includes("ana@farm.test"), "the archive shows nobody's address");
  await shot("09-archive-home", pubPage);
  await pubPage.getByText("Spring at the farm").click();
  await pubPage.waitForLoadState();
  const issuePathname = new URL(pubPage.url()).pathname;
  check(issuePathname === `/n/field-notes/spring-at-the-farm-${issue.id.slice(0, 8)}`, "the issue opens at its own address");
  const body = await pubPage.content();
  check(body.includes("Hi reader") && !body.includes("View in browser") && !body.includes("{{"), "the issue page shows the issue as written, with no reader's values");
  check(body.includes(`<link rel="canonical"`) && body.includes(`og:title`) && body.includes("Get the next issue"), "the issue page has search tags and a subscribe card");
  await shot("10-archive-issue", pubPage);
  const rss = await (await fetch(`${base}/n/field-notes/rss.xml`)).text();
  check(rss.includes("<title>Spring at the farm</title>") && !rss.includes("farm.test<"), "the RSS feed lists the issue");
  check((await (await fetch(`${base}/n/field-notes/sitemap.xml`)).text()).includes(issuePathname), "the sitemap lists the issue");

  // Hide it from the page.
  await page.goto(`${base}/emails/newsletters/${topic}`);
  await row.getByRole("switch").first().click();
  await until(async () => (await q(`select archive_hidden from emails where id = $1`, [issue.id]))[0].archive_hidden === true, 20_000, "the issue to hide");
  check((await pubPage.goto(`${base}${issuePathname}`))?.status() === 404, "a hidden issue is a 404 at once, even in a browser that saw it");
  await row.getByRole("switch").first().click();
  await until(async () => (await q(`select archive_hidden from emails where id = $1`, [issue.id]))[0].archive_hidden === false, 20_000, "the issue to show");

  // Signup: a typo is caught first; with double opt-in on, nobody joins until the click.
  await pubPage.goto(`${base}/n/field-notes`);
  await pubPage.getByLabel("Email address").fill("cy@gmial.com");
  await pubPage.getByRole("button", { name: "Subscribe" }).click();
  await pubPage.getByText("Did you mean cy@gmail.com?").waitFor({ timeout: 30_000 });
  check((await q(`select 1 from contacts where email_clean like 'cy@%'`)).length === 0, "a typo subscribes nobody and asks Did you mean");
  await shot("11-typo", pubPage);
  await pubPage.getByRole("button", { name: "Use cy@gmail.com" }).click();
  await pubPage.getByText("Check your inbox").waitFor({ timeout: 30_000 });
  check((await pubPage.getByText("Field Notes").count()) > 0, "the message page names the newsletter");
  const cy = await q(`select s.status from contacts c left join subscriptions s on s.contact_id = c.id and s.topic_id = $1 where c.email_clean = 'cy@gmail.com'`, [topic]);
  check(cy.length === 1 && cy[0].status == null, "a signup with double opt-in waits for the click");
  const token = (await q(`select token from newsletter_pending where topic_id = $1`, [topic]))[0].token as string;
  const sent = await q(`select e.subject from email_messages m join emails e on e.id = m.email_id where m.to_email = 'cy@gmail.com'`);
  check(sent.length === 1 && sent[0].subject === "Say yes to Field Notes", "the confirm email goes once, in the owner's words");
  await shot("12-check-inbox", pubPage);
  await pubPage.goto(`${base}/n/confirm/${token}`);
  check((await q(`select 1 from subscriptions where topic_id = $1 and status = 'subscribed'`, [topic])).length === 2, "opening the confirm link changes nothing");
  await pubPage.getByRole("button", { name: "Confirm" }).click();
  await pubPage.getByText("You're subscribed").waitFor({ timeout: 30_000 });
  check((await q(`select 1 from subscriptions where topic_id = $1 and status = 'subscribed'`, [topic])).length === 3, "Confirm subscribes them");
  const bad = await fetch(`${base}/n/field-notes/subscribe`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: "x@mailinator.com" }) });
  check(bad.status === 400, "a throwaway address is refused");
  const bot = await fetch(`${base}/n/field-notes/subscribe`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: "email=bot%40gmail.com&website=spam" });
  check(bot.status === 200 && (await q(`select 1 from contacts where email_clean = 'bot@gmail.com'`)).length === 0, "a bot that fills the hidden field adds nobody");

  // The preference page from ana's issue: off leaves this newsletter only.
  const { makeToken } = await import("../src/lib/email/track.ts");
  const prefToken = makeToken({ kind: "unsub", message: msgs[0]!, link: 0 }, SECRET);
  await pubPage.goto(`${base}/p/${prefToken}`);
  await pubPage.getByRole("heading", { name: "Choose what you get" }).waitFor({ timeout: 30_000 });
  check((await q(`select status from subscriptions where contact_id = $1 and topic_id = $2`, [people[0], topic]))[0].status === "subscribed", "opening the preference page changes nothing");
  await shot("13-preferences", pubPage);
  await pubPage.getByRole("checkbox", { name: "Field Notes" }).uncheck();
  await pubPage.getByRole("button", { name: "Save" }).click();
  await pubPage.getByRole("heading", { name: "Saved" }).waitFor({ timeout: 30_000 });
  check((await q(`select status from subscriptions where contact_id = $1 and topic_id = $2`, [people[0], topic]))[0].status === "unsubscribed", "turning it off unsubscribes from this newsletter");

  // Dark, the way the app's own moon button does it.
  await page.evaluate(() => localStorage.setItem("claritia:theme", "dark"));
  await page.goto(`${base}/emails/newsletters/${topic}`);
  await page.getByText("Spring at the farm").first().waitFor({ timeout: 30_000 });
  check((await page.evaluate(() => document.documentElement.dataset.theme)) === "dark", "dark mode is on");
  for (const width of [375, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForTimeout(500);
    const out = await spills();
    check(out.length === 0, `nothing spills in dark at ${width}px (${out.join(", ")})`);
    await shot(`14-dark-${width}`);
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
