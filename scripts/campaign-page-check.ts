// A campaign's own page (docs/campaign-page-plan.md) in a real browser against the whole app: the local stack and
// `next dev`, signed in as one test user. A draft's four tabs and a sent campaign's Performance and Recipients open
// with no page errors and nothing spilling out of its box, at 1440px and 1024px, in light and dark; a subject typed on
// Overview is saved on the draft; Edit filter opens the filter; the Recipients tab lists who got the sent one.
//   POSTGREST_BIN=… CHROMIUM_PATH=… node scripts/campaign-page-check.ts   (SHOTS=dir saves screenshots)

import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pg from "pg";
import pw from "playwright-core";
import { sampleEmail } from "../tests/fixtures/emailSample.ts";

const failures: string[] = [];
const check = (ok: boolean, what: string) => {
  if (!ok) failures.push(what);
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
};
const POLL_MS = 500;
const STACK_WAIT_MS = 240_000;
const DEV_WAIT_MS = 300_000;
const PAGE_WAIT_MS = 60_000;
const SAVE_WAIT_MS = 15_000;
const SETTLE_MS = 3000;
const OPEN_WIDTH = 1440;
const FOLDED_WIDTH = 1024;
const HEIGHT = 900;
const PEOPLE = 12;
const OPENERS = 7;
const CLICKERS = 3;
const SNIPPET = 40;
const SHOWN_SPILLS = 3;
const STACK_PORT_BASE = 54800;
const APP_PORT_BASE = 3800;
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
const SECRET = "campaign-page-check-secrets-key-long-1234";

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

const stack = spawn(process.execPath, ["scripts/local-stack.mjs"], { env: { ...process.env, LOCAL_OUT: out, LOCAL_PORT: String(port), LOCAL_DB: `claritia_campaign_${process.pid}`, PGOPTIONS: "-c client_min_messages=warning" }, stdio: ["ignore", "ignore", "inherit"], detached: true });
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
const page = await browser.newPage({ viewport: { width: OPEN_WIDTH, height: HEIGHT } });
const errors: string[] = [];
page.on("pageerror", (e) => errors.push(e.message));
await page.goto(base);
await page.evaluate(([k, v]) => localStorage.setItem(k, v), [st.storageKey, JSON.stringify(st.session)]);
const shot = async (name: string) => (SHOTS ? void (await page.screenshot({ path: join(SHOTS, `${name}.png`) })) : undefined);
/** No button or text runs past the right edge of its card. A box that scrolls sideways on its own is fine. */
const spills = () =>
  page.evaluate(() =>
    [...document.querySelectorAll("main button, main a, main h1, main h2, main h3, main span, main label")]
      .filter((el) => {
        if (el.closest(".overflow-x-auto")) return false;
        const r = el.getBoundingClientRect();
        const box = el.closest("section, [class*=rounded]")?.getBoundingClientRect();
        return r.width > 0 && box && r.right > box.right + 1;
      })
      .map((el) => (el.textContent ?? "").slice(0, SNIPPET)),
  );
const open = async (path: string) => {
  errors.length = 0;
  await page.goto(`${base}${path}`);
  // Design is the full-window editor (docs/email-editor-framer.md).
  await page.locator("[data-campaign-tab], [data-email] iframe").first().waitFor({ timeout: PAGE_WAIT_MS });
  await page.waitForTimeout(SETTLE_MS);
};

try {
  await page.goto(`${base}/`);
  await until(async () => (await q(`select 1 from workspace_members where user_id = $1`, [st.user.id])).length > 0, PAGE_WAIT_MS, "the workspace");
  const ws = (await q(`select workspace_id from workspace_members where user_id = $1`, [st.user.id]))[0].workspace_id as string;
  await q(`update workspaces set named = true, name = 'Acme' where id = $1`, [ws]);
  await q(`insert into sending_domains (workspace_id, domain, mail_from, tracking_host, status, verified_at) values ($1, 'acme.io', 'mail.acme.io', 'links.acme.io', 'verified', now() - interval '60 days')`, [ws]);
  await q(`insert into contacts (workspace_id, email, email_clean, source, created_at) select $1, 'person' || i || '@acme.io', 'person' || i || '@acme.io', 'form', now() - make_interval(days => i) from generate_series(0, $2::int - 1) i`, [ws, PEOPLE]);
  const doc = JSON.stringify(sampleEmail());
  const draft = (await q(`insert into emails (workspace_id, name, kind, subject, html, text, status, doc, from_name, from_email) values ($1, 'March update', 'broadcast', 'Three things worth your time', '', '', 'draft', $2::jsonb, 'Sam at Acme', 'hello@acme.io') returning id`, [ws, doc]))[0].id as string;
  const sent = (await q(`insert into emails (workspace_id, name, kind, subject, html, text, status, doc, send_at, from_name, from_email) values ($1, 'February update', 'broadcast', 'What we made better', '<p>Hi</p>', 'Hi', 'sent', $2::jsonb, now() - interval '3 days', 'Sam at Acme', 'hello@acme.io') returning id`, [ws, doc]))[0].id as string;
  await q(
    `insert into email_messages (workspace_id, email_id, contact_id, to_email, dedupe, status, sent_at, delivered_at, first_open_at, first_click_at)
     select $1, $2, c.id, c.email, 'check:' || c.id, 'delivered', now() - interval '3 days', now() - interval '3 days',
            case when row_number() over (order by c.email) <= $3 then now() - interval '3 days' + make_interval(hours => (row_number() over (order by c.email))::int) end,
            case when row_number() over (order by c.email) <= $4 then now() - interval '3 days' + make_interval(hours => (row_number() over (order by c.email))::int + 1) end
       from contacts c where c.workspace_id = $1`,
    [ws, sent, OPENERS, CLICKERS],
  );

  // Every tab, light and dark, open and folded.
  const tabs = [
    ...["overview", "design", "performance", "recipients"].map((t) => ({ name: `draft-${t}`, path: `/emails/campaigns/${draft}/${t}` })),
    ...["performance", "recipients"].map((t) => ({ name: `sent-${t}`, path: `/emails/campaigns/${sent}/${t}` })),
  ];
  const views = ["light", "dark"].flatMap((theme) => [OPEN_WIDTH, FOLDED_WIDTH].map((width) => ({ theme, width })));
  await inOrder(views, async ({ theme, width }) => {
    await page.evaluate((t) => localStorage.setItem("claritia:theme", t), theme);
    await page.setViewportSize({ width, height: HEIGHT });
    await inOrder(tabs, async (s) => {
      const where = `${s.name} (${theme}, ${width}px)`;
      if (!(await tried(() => open(s.path), `${where} opens`))) return;
      check(errors.length === 0, `${where} has no page errors${errors.length ? `: ${errors[0]}` : ""}`);
      const spilled = await spills();
      check(spilled.length === 0, `${where} has nothing spilling${spilled.length ? `: ${spilled.slice(0, SHOWN_SPILLS).join(" | ")}` : ""}`);
      await shot(`${s.name}-${theme}-${width}`);
    });
  });

  await page.evaluate(() => localStorage.setItem("claritia:theme", "light"));
  await page.setViewportSize({ width: OPEN_WIDTH, height: HEIGHT });

  // A sent campaign opens on Performance; a draft on Overview.
  await open(`/emails/campaigns/${sent}`);
  check((await page.locator("[data-campaign-tab=performance]").count()) === 1, "a sent campaign opens on Performance");
  await open(`/emails/campaigns/${draft}`);
  check((await page.locator("[data-campaign-tab=overview]").count()) === 1, "a draft opens on Overview");

  // The subject typed on Overview is saved on the draft.
  const subject = page.locator("[data-campaign-tab] input[value='Three things worth your time']").first();
  if (await subject.count()) {
    await subject.fill("Three things, and one more");
    const saved = await tried(() => until(async () => (await q(`select subject from emails where id = $1`, [draft]))[0].subject === "Three things, and one more", SAVE_WAIT_MS, "the subject to save"), "a subject typed on Overview is saved");
    if (saved) check(true, "a subject typed on Overview is saved");
  } else check(false, "Overview shows the subject in a field");

  // Design and Overview share the draft: what's typed on one is there at once on the other, by Done and by Back.
  await open(`/emails/campaigns/${draft}/overview`);
  await page.locator("[data-campaign-tab] input[value='Three things, and one more']").first().fill("Typed on Overview");
  await page.getByRole("tab", { name: "Design" }).or(page.getByRole("button", { name: "Design", exact: true })).first().click();
  const settings = page.locator("aside[aria-label='Settings']");
  const inEditor = settings.getByLabel("Subject", { exact: true }).first();
  await inEditor.waitFor({ timeout: PAGE_WAIT_MS });
  check((await inEditor.inputValue().catch(() => inEditor.innerText())) === "Typed on Overview", "a subject typed just before Design opens is in the editor");
  check((await page.locator("[data-email]").count()) === 2, "Design shows the email on desktop and phone");
  check(!(await page.getByRole("navigation", { name: "Main" }).isVisible().catch(() => false)), "the editor has the whole window");
  await shot("draft-editor-1440");
  await inEditor.fill("Typed in the editor");
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await page.locator("[data-campaign-tab=overview]").waitFor({ timeout: PAGE_WAIT_MS });
  check((await page.locator("[data-campaign-tab] input[value='Typed in the editor']").count()) > 0, "Done brings the editor's changes back to Overview");
  await page.getByRole("tab", { name: "Design" }).or(page.getByRole("button", { name: "Design", exact: true })).first().click();
  await inEditor.waitFor({ timeout: PAGE_WAIT_MS });
  await inEditor.fill("Left by Back");
  await page.goBack();
  await page.locator("[data-campaign-tab=overview]").waitFor({ timeout: PAGE_WAIT_MS });
  check((await page.locator("[data-campaign-tab] input[value='Left by Back']").count()) > 0, "the browser's Back brings them too");
  await page.locator("[data-campaign-tab] input[value='Left by Back']").first().fill("And on again");
  await tried(() => until(async () => (await q(`select subject from emails where id = $1`, [draft]))[0].subject === "And on again", SAVE_WAIT_MS, "the subject to save"), "Overview still saves after the editor");

  // An A/B test set on Overview is still there after Design.
  await page.getByRole("switch", { name: "A/B test" }).click();
  await page.getByLabel("Version B subject").fill("Subject B");
  await page.getByRole("tab", { name: "Design" }).or(page.getByRole("button", { name: "Design", exact: true })).first().click();
  await inEditor.waitFor({ timeout: PAGE_WAIT_MS });
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await page.locator("[data-campaign-tab=overview]").waitFor({ timeout: PAGE_WAIT_MS });
  check((await page.getByLabel("Version B subject").inputValue().catch(() => "")) === "Subject B", "an A/B test is still there after Design");
  await page.getByRole("switch", { name: "A/B test" }).click();

  // Half a reply-to stays on the screen and is never saved.
  await page.getByRole("button", { name: "Add address" }).or(page.getByRole("radio", { name: "Add address" })).or(page.getByRole("tab", { name: "Add address" })).first().click();
  await page.getByLabel("Reply-to address").fill("ana@");
  await page.waitForTimeout(SETTLE_MS);
  const replySaved = async () => (await q(`select setup->>'reply_to' r from emails where id = $1`, [draft]))[0].r as string | null;
  check(!(await replySaved()) && (await page.getByText("Check the reply-to address").count()) > 0, "half a reply-to isn't saved, and the checklist names it");
  await page.getByLabel("Reply-to address").fill("ana@acme.io");
  await tried(() => until(async () => (await replySaved()) === "ana@acme.io", SAVE_WAIT_MS, "the reply-to to save"), "a whole reply-to saves");

  // Send needs a physical address, sends only what's on screen, then can be paused, resumed and canceled.
  await open(`/emails/campaigns/${draft}/overview`);
  check((await page.getByText("Add a physical address").count()) > 0, "the checklist asks for a physical address");
  await q(`insert into send_settings (workspace_id, from_name, address, reply_to) values ($1, 'Acme', '14 Elm St', 'team@acme.io') on conflict (workspace_id) do update set address = excluded.address, reply_to = excluded.reply_to`, [ws]);
  await q(`update contacts set country = 'US' where workspace_id = $1`, [ws]);
  // The sample's meeting button has no link, which rightly stops a send.
  const plain = { sections: [{ id: "s1", columns: [{ id: "c1", blocks: [{ id: "b1", type: "text", html: "<p>Three things we made better this month.</p>" }, { id: "b2", type: "footer" }] }] }] };
  await q(`update emails set doc = $2::jsonb, setup = coalesce(setup, '{}') || '{"reply_to": "", "ab": null}' where id = $1`, [draft, JSON.stringify(plain)]);
  await open(`/emails/campaigns/${draft}/overview`);
  check((await page.getByText("Add a physical address").count()) === 0, "with an address it doesn't");
  const sendNow = async () => {
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Send now", exact: true }).click();
  };
  const now = async () => (await q(`select status, subject, reply_to from emails where id = $1`, [draft]))[0] as { status: string; subject: string; reply_to: string };
  // A teammate saves while the page is open: Send stops and shows theirs, and the page still saves after that.
  await q(`update emails set subject = 'From a teammate', draft_rev = draft_rev + 1, updated_by = null where id = $1`, [draft]);
  await sendNow();
  await tried(() => page.locator("[data-campaign-tab] input[value='From a teammate']").waitFor({ timeout: SAVE_WAIT_MS }), "a teammate's change stops Send and shows");
  check((await now()).status === "draft", "and nothing was sent");
  await q(`update emails set subject = 'Theirs again', draft_rev = draft_rev + 1, updated_by = null where id = $1`, [draft]);
  await page.locator("[data-campaign-tab] input[value='From a teammate']").fill("Typed over theirs");
  await tried(() => page.locator("[data-campaign-tab] input[value='Theirs again']").waitFor({ timeout: SAVE_WAIT_MS }), "a refused save shows their copy");
  await page.locator("[data-campaign-tab] input[value='Theirs again']").fill("Mine now");
  await tried(() => until(async () => (await now()).subject === "Mine now", SAVE_WAIT_MS, "the subject to save"), "and the next change saves");
  await sendNow();
  if (await tried(() => page.getByRole("button", { name: "Pause", exact: true }).waitFor({ timeout: PAGE_WAIT_MS }), "a sent campaign has Pause")) {
    check((await now()).reply_to === "hello@acme.io", "Same as from replies to the From address, not the workspace's reply-to");
    await shot("sending-light-1440");
    await page.getByRole("button", { name: "Pause", exact: true }).click();
    await page.getByRole("button", { name: "Resume", exact: true }).waitFor({ timeout: PAGE_WAIT_MS });
    check((await page.getByText("Paused", { exact: true }).count()) > 0, "paused, it says Paused");
    await page.getByRole("button", { name: "Cancel sending", exact: true }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Cancel sending", exact: true }).click();
    await tried(() => page.getByRole("button", { name: "Send test" }).waitFor({ timeout: PAGE_WAIT_MS }), "canceled, it's a draft again");
    check((await now()).status === "draft", "and the draft is back in the database");
  }
  // A test is built like the real send, snippets filled in, and goes from the campaign's sender.
  const snip = (await q(`insert into snippets (workspace_id, name, kind, text) values ($1, 'Sign-off', 'inline', 'See you in March') returning id`, [ws]))[0].id as string;
  await q(`update emails set doc = jsonb_set(doc, '{sections,0,columns,0,blocks,0,html}', to_jsonb($2::text)) where id = $1`, [draft, `<p>{{snippet:${snip}}}</p>`]);
  await open(`/emails/campaigns/${draft}/overview`);
  await page.getByRole("button", { name: "Send test" }).click();
  await tried(() => page.getByText("Test email sent").waitFor({ timeout: PAGE_WAIT_MS }), "a test sends");
  const test = (await q(`select from_email, html from emails where workspace_id = $1 and kind = 'test' order by created_at desc limit 1`, [ws]))[0] as { from_email: string; html: string } | undefined;
  check(test?.from_email === "hello@acme.io" && !!test.html.includes("See you in March"), "a test has the campaign's sender and its snippets");

  // A sent campaign's Overview shows how it went: its status, its list, and nothing left to do.
  await q(`update emails set status = 'sending', audience = jsonb_build_object('lists', jsonb_build_array(gen_random_uuid()), 'everyone', false) where id = $1`, [sent]);
  await open(`/emails/campaigns/${sent}/overview`);
  check((await page.getByText("Sent", { exact: true }).count()) > 0, "a finished campaign says Sent");
  check((await page.getByText("Calculating…").count()) + (await page.getByText("Ready to send").count()) === 0, "its Overview has no count or checklist left over");
  check((await page.getByText("Deleted list").count()) === 1, "and names its list, not Everyone");
  await shot("sent-overview-light-1440");

  // A group's Send opens the campaign.
  await open(`/emails/campaigns/group/ungrouped?pick=${draft}`);
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await tried(() => page.locator("[data-campaign-tab=overview]").waitFor({ timeout: PAGE_WAIT_MS }), "a group's Send opens the campaign");

  // Edit filter opens the filter.
  const edit = page.getByRole("button", { name: "Edit filter" }).first();
  if (await edit.count()) {
    await edit.click();
    await page.waitForTimeout(SETTLE_MS);
    check((await page.getByText("Apply filter").count()) > 0, "Edit filter opens the filter");
    await shot("draft-filter-light-1440");
  } else check(false, "Overview has Edit filter");

  // Recipients lists who got the sent one.
  await open(`/emails/campaigns/${sent}/recipients`);
  check((await page.getByText("person0@acme.io").count()) > 0, "Recipients lists who got it");
} catch (e) {
  await shot("stopped").catch(() => {});
  check(false, `the run finished: ${(e as Error).message}`);
} finally {
  await browser.close();
  await db.end();
  stop();
}
console.log(failures.length ? `\n${failures.length} failed` : "\nall passed");
process.exit(failures.length ? 1 : 0);
