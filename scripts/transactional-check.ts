// Emails › Transactional and Emails › Domains (231, 232, docs/transactional-build.md), in a real browser against the
// whole app: the local stack and `next dev`, signed in as one test user. First screens, then adding a domain, making an
// email, its settings, a key made in the API sheet and real calls with it (one, scheduled, a batch, missing data, a
// domain that isn't ready), the logs with hidden data and Send again, the pause banner and Resume, and a domain in its
// 72 hours. No page errors and nothing spilling out of its box at 1440, 1024 and 390px, in light and dark. Nothing is
// sent: no worker runs.
//   POSTGREST_BIN=… CHROMIUM_PATH=… node scripts/transactional-check.ts   (SHOTS=dir saves screenshots)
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
const RETRY_MAX_S = 20;
const SECOND_MS = 1000;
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
  kids.push(spawn(process.execPath, ["scripts/local-stack.mjs"], { env: { ...process.env, LOCAL_OUT: out, LOCAL_PORT: String(54800 + (process.pid % PORT_SPREAD)), LOCAL_DB: `claritia_tx_${process.pid}`, PGOPTIONS: "-c client_min_messages=warning" }, stdio: ["ignore", "ignore", "inherit"], detached: true }));
  await until(async () => existsSync(out), STACK_WAIT_MS, "the local stack");
  const made = JSON.parse(readFileSync(out, "utf8")) as Stack;
  rmSync(out, { force: true });
  /** A dev server that stops on its first try gets one more. */
  const startApp = async (tries = 0): Promise<void> => {
    const app = spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev", "-p", String(appPort)], { env: { ...process.env, ...made.env, SECRETS_KEY: "transactional-check-secrets-key-123456", APP_URL: base, NEXT_TELEMETRY_DISABLED: "1" }, stdio: ["ignore", "ignore", "ignore"], detached: true });
    kids.push(app);
    let exited = false;
    app.on("exit", () => (exited = true));
    await until(async () => exited || (await fetch(`${base}/emails/transactional`)).ok, DEV_WAIT_MS, "next dev");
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
const sheet = () => page.getByRole("dialog").last();
const shot = async (name: string) => (SHOTS ? void (await page.screenshot({ path: join(SHOTS, `${name}.png`) })) : undefined);
/** Buttons and words past the right edge of their box, or of the page. A box that scrolls sideways is fine. */
const spills = () =>
  page.evaluate(
    (n) =>
      [...document.querySelectorAll("main button, main a, main h1, main h2, main h3, main label, aside button, aside code, [role=dialog] button, [role=dialog] label")]
        .filter((el) => {
          if (el.closest(".overflow-x-auto, .overflow-auto, pre, [data-email-canvas]")) return false;
          const r = el.getBoundingClientRect();
          const box = el.closest("section, [class*=rounded]")?.getBoundingClientRect();
          return r.width > 0 && r.left < innerWidth && ((box && r.right > box.right + 1) || r.right > innerWidth + 1);
        })
        .map((el) => (el.textContent ?? "").slice(0, n)),
    SNIPPET,
  );
const go = async (path: string, waitFor: string) => {
  errors.length = 0;
  await page.goto(`${base}/emails/${path}`);
  await page.getByText(waitFor).first().waitFor();
  await page.waitForTimeout(SETTLE_MS);
};
const clean = async (where: string) => {
  const spilled = await spills();
  check(!errors.length && !spilled.length, `${where}: no page errors, nothing spilling${[...errors, ...spilled].length ? ` (${[...errors, ...spilled].slice(0, 3).join(" | ")})` : ""}`);
  await shot(where.replace(/\W+/g, "-"));
};
const looks = [
  { theme: "light", width: WIDE },
  { theme: "dark", width: WIDE },
  { theme: "light", width: MIDDLE },
  { theme: "light", width: PHONE },
  { theme: "dark", width: PHONE },
];
const everyLook = (name: string, path: string, waitFor: string) =>
  inOrder(looks, async ({ theme, width }) => {
    await page.evaluate((t) => localStorage.setItem("claritia:theme", t), theme);
    await page.setViewportSize({ width, height: HEIGHT });
    await go(path, waitFor);
    await clean(`${name} ${theme} ${width}`);
  }).then(async () => {
    await page.evaluate(() => localStorage.setItem("claritia:theme", "light"));
    await page.setViewportSize({ width: WIDE, height: HEIGHT });
  });
const records = (domain: string, gone: string[] = []) =>
  JSON.stringify(
    [
      ["dkim1", "CNAME", `abc1._domainkey.${domain}`, "abc1.dkim.amazonses.com"],
      ["mx", "MX", `bounce.${domain}`, "10 feedback-smtp.us-east-2.amazonses.com"],
      ["spf", "TXT", `bounce.${domain}`, "v=spf1 include:amazonses.com ~all"],
      ["dmarc", "TXT", `_dmarc.${domain}`, `v=DMARC1; p=none; rua=mailto:dmarc@${domain}`],
    ].map(([key, type, name, value]) => ({ key, type, name, value, status: gone.includes(key!) ? "waiting" : "verified" })),
  );

try {
  await page.goto(base);
  await page.evaluate(([k, v]) => localStorage.setItem(k, v), [st.storageKey, JSON.stringify(st.session)] as const);
  await page.goto(`${base}/`);
  const member = () => q(`select workspace_id from workspace_members where user_id = $1`, [st.user.id]);
  await until(async () => (await member()).length > 0, PAGE_WAIT_MS, "the workspace");
  const ws = (await member())[0].workspace_id as string;
  await q(`update workspaces set named = true, name = 'Northwind' where id = $1`, [ws]);

  await go("transactional", "Send emails from your app");
  await clean("first screen");
  await page.goto(`${base}/settings/sending`);
  await page.getByText("Send from your own domain").waitFor();
  check(page.url().endsWith("/emails/domains"), "Settings › Sending opens Emails › Domains");

  // A domain, added in the page, then as the worker's check leaves it.
  await button("Add domain").click();
  await sheet().getByRole("textbox").fill("mail.northwind.co");
  await clean("add domain, step 1");
  await sheet().getByRole("button", { name: "Continue" }).click();
  await page.waitForURL(/\/emails\/domains\/new\/[0-9a-f-]{36}$/);
  check(true, "a new domain goes on to its records, at an address of its own");
  await q(`update sending_domains set records = $2 where workspace_id = $1`, [ws, records("mail.northwind.co", ["dkim1", "mx", "spf", "dmarc"])]);
  await page.getByText("abc1._domainkey").first().waitFor();
  await clean("add domain, step 2");
  await sheet().getByRole("button", { name: "Records added" }).click();
  await page.getByText("Verifying your records").or(page.getByText("Waiting for DNS")).first().waitFor();
  check((await q(`select 1 from jobs where workspace_id = $1 and kind = 'domain_check'`, [ws])).length > 0, "I added them asks for a check now");
  await clean("add domain, step 3");
  await sheet().getByRole("button", { name: "Done" }).click();
  await page.waitForURL(/\/emails\/domains\/[0-9a-f-]{36}$/);
  check(true, "Done opens the domain's page");
  await q(`update sending_domains set status = 'verified', tx_ready = true, provider = 'ses', provider_id = 'p1', records = $2, checked_at = now(), verified_at = now() where workspace_id = $1`, [ws, records("mail.northwind.co")]);
  await q(`insert into sending_domains (workspace_id, domain, mail_from, tracking_host, status, tx_ready, records, provider, provider_id, checked_at) values ($1, 'northwind.shop', 'bounce.northwind.shop', 'links.northwind.shop', 'pending', true, $2, 'ses', 'p2', now()), ($1, 'billing.northwind.co', 'bounce.billing.northwind.co', 'links.billing.northwind.co', 'pending', false, $3, 'ses', 'p3', now())`, [ws, records("northwind.shop", ["dmarc"]), records("billing.northwind.co", ["dkim1", "mx", "spf", "dmarc"])]);
  await q(`insert into send_settings (workspace_id, from_name, from_email) values ($1, 'Northwind', 'hello@mail.northwind.co') on conflict (workspace_id) do update set from_name = 'Northwind', from_email = 'hello@mail.northwind.co'`, [ws]);

  // An email, made in the page: it opens in the editor.
  const make = async (name: string) => {
    await page.goto(`${base}/emails/transactional`);
    await button("New email").click();
    await sheet().getByRole("textbox").fill(name);
    await sheet().getByRole("button", { name: "Create" }).click();
    await page.waitForURL(/\/emails\/transactional\/[0-9a-f-]{36}$/);
    const id = page.url().split("/").pop()!;
    await q(`update emails set subject = 'Order {{order}}', doc = jsonb_set(doc, '{sections,0,columns,0,blocks,0,text}', '"Thanks, {{name}}"') where id = $1`, [id]);
    return id;
  };
  const receipt = await make("Order receipt");
  await go(`transactional/${receipt}`, "Order receipt");
  check((await page.getByRole("button", { name: "Duplicate" }).count()) === 0, "one email's editor has no Duplicate");
  await button("Settings").click();
  await page.getByText("Missing from sample data:").waitFor();
  check((await sheet().getByText("order", { exact: true }).count()) === 1 && (await sheet().getByText("name", { exact: true }).count()) === 1, "Settings names the data the sample is missing");
  await sheet().getByLabel("Sample data").fill('{ "name": "Ana", "order": "1042" }');
  await sheet().getByLabel("Name", { exact: true }).fill("Northwind Orders");
  await sheet().getByLabel("Reply-to address").fill("help@northwind.co");
  await sheet().getByLabel("Name", { exact: true }).focus();
  const saved = async () => (await q(`select sample_data, from_name, reply_to from emails where id = $1`, [receipt]))[0];
  await until(async () => (await saved()).sample_data?.order === "1042" && (await saved()).from_name === "Northwind Orders" && (await saved()).reply_to === "help@northwind.co", PAGE_WAIT_MS, "the settings to save");
  check(true, "sample data, the name and the reply address save as you leave each field");
  await page.getByText("Missing from sample data:").waitFor({ state: "detached" });
  await clean("editor with settings");

  // A key made in the API sheet, and real calls with it.
  await page.keyboard.press("Escape");
  await button("API").click();
  await button("New key").click();
  await sheet().getByLabel("Name").fill("Store server");
  await button("Create key").click();
  const key = ((await sheet().locator("code").first().textContent()) ?? "").trim();
  check(key.length > 20 && (await q(`select scopes from api_keys where workspace_id = $1`, [ws]))[0].scopes.join() === "emails:send", "the API sheet makes a key that can only send");
  await button("Done").click();
  await sheet().getByRole("button", { name: "Schedule" }).click();
  check(((await sheet().locator("pre").textContent()) ?? "").includes("scheduled_at"), "Schedule adds its line to the code");
  await clean("API sheet");
  type Answer = { status: number; body: { id?: string; data?: { id: string }[]; code?: string; error?: unknown } };
  const api = async (path: string, body: unknown): Promise<Answer> => {
    const r = await fetch(`${base}/api/v1/emails/${path}`, { method: "POST", headers: { authorization: `Bearer ${key}`, "content-type": "application/json" }, body: JSON.stringify(body) });
    // A trial sends a few at a time: wait as long as the answer says, as an app would.
    const after = Number(r.headers.get("retry-after"));
    if (r.status === 429 && after > 0 && after <= RETRY_MAX_S) return wait(after * SECOND_MS).then(() => api(path, body));
    return { status: r.status, body: (await r.json()) as Answer["body"] };
  };
  const data = { name: "Ana", order: "1042" };
  const one = await api("send", { email: "order-receipt", to: "ana@example.com", data, tags: [{ name: "store", value: "portland" }] });
  const later = await api("send", { email: "order-receipt", to: "leo@example.com", data, scheduled_at: new Date(Date.now() + 7_200_000).toISOString() });
  const batch = await api("send-batch", { emails: ["sam@example.com", "kai@example.com"].map((to) => ({ email: "order-receipt", to, data })) });
  const bad = await api("send", { email: "order-receipt", to: "ana@example.com", data: { name: "Ana" } });
  check(one.status < 300 && later.status < 300 && batch.status < 300, `the API takes one email, a scheduled one and a batch (${one.status}, ${later.status}, ${batch.status})`);
  check(bad.status === 400 && JSON.stringify(bad.body).includes("order"), `a send without the data it needs is refused by name (${bad.status} ${JSON.stringify(bad.body).slice(0, 160)})`);
  const rows = await q(`select to_email, status, tx, vars from email_messages where workspace_id = $1`, [ws]);
  check(rows.length === 4 && rows.every((r) => r.tx && r.status === "queued"), "all four wait to go out");

  // An email whose data is hidden.
  const code = await make("Sign-in code");
  await go(`transactional/${code}`, "Sign-in code");
  await button("Settings").click();
  await page.getByRole("switch", { name: "Hide data in Logs" }).click();
  await until(async () => (await q(`select hide_data from emails where id = $1`, [code]))[0].hide_data === true, PAGE_WAIT_MS, "Hide data to save");
  const hidden = await api("send", { email: "sign-in-code", to: "ana@example.com", data: { name: "Ana", order: "482913" } });
  await q(`update email_messages set status = 'delivered', sent_at = now(), delivered_at = now() where workspace_id = $1 and to_email in ('ana@example.com', 'sam@example.com')`, [ws]);

  // Logs: every send, one opened, Send again.
  await go("transactional/logs", "kai@example.com");
  check((await page.getByText("Scheduled", { exact: true }).count()) === 1, "the scheduled send says so");
  await page.getByLabel("Search by address").fill("leo");
  await page.getByText("kai@example.com").waitFor({ state: "detached" });
  check((await page.getByText("leo@example.com").count()) === 1, "Search by address narrows the list");
  await page.goto(`${base}/emails/transactional/logs/${one.body.id}`);
  await sheet().getByText("Delivered").first().waitFor();
  await sheet().getByText("store: portland").waitFor();
  check((await sheet().locator("pre").textContent())?.includes("1042") === true, "a send shows its data");
  await clean("one send");
  await button("Resend").click();
  await until(async () => (await q(`select count(*)::int n from email_messages where workspace_id = $1 and to_email = 'ana@example.com' and email_id = $2`, [ws, receipt]))[0].n === 2, PAGE_WAIT_MS, "Send again to queue it");
  check(true, "Send again queues it once more");
  await page.goto(`${base}/emails/transactional/logs/${hidden.body.id}`);
  await sheet().getByText("Hidden", { exact: true }).waitFor();
  check((await button("Resend").count()) === 0 && !(await sheet().innerText()).includes("482913"), "a send with hidden data shows none of it, and no Send again");

  // A scheduled send can be canceled from its row.
  await page.goto(`${base}/emails/transactional/logs/${later.body.id}`);
  await button("Cancel email").click();
  await page.getByRole("dialog", { name: "Cancel scheduled email" }).getByRole("button", { name: "Cancel email" }).click();
  await sheet().getByText("Canceled").first().waitFor();
  check((await q(`select skip_reason from email_messages where id = $1`, [later.body.id]))[0].skip_reason === "canceled", "a scheduled send can be canceled");
  await clean("a canceled send");

  // An email from a domain that isn't ready: a tag, a line, and the API's refusal.
  const invoice = await make("Invoice");
  await go(`transactional/${invoice}`, "Invoice");
  await button("Settings").click();
  await page.getByLabel("Sending domain").first().click();
  await page.getByRole("option", { name: /billing\.northwind\.co/ }).or(page.getByRole("menuitem", { name: /billing\.northwind\.co/ })).first().click();
  await page.getByText("isn't verified, so this email can't be sent yet.").waitFor();
  check(true, "picking a domain that isn't ready says the email can't send yet");
  const refused = await api("send", { email: "invoice", to: "ana@example.com", data });
  check(refused.status >= 400 && JSON.stringify(refused.body).includes("domain"), "the API refuses it and names the domain");

  // Campaigns paused: transactional goes on, and the owner resumes them.
  await q(`update send_settings set paused = true, paused_reason = '4.3% of emails bounced' where workspace_id = $1`, [ws]);
  await go("transactional", "Transactional emails aren't affected.");
  await button("View details").click();
  await sheet().getByText("4.3% of emails bounced").waitFor();
  await sheet().getByText("Rises to 2,000 next week").waitFor();
  await clean("sending limits");
  await button("Resume").click();
  await page.getByRole("dialog", { name: "Resume campaigns" }).getByRole("button", { name: "Resume" }).click();
  await until(async () => !(await q(`select paused from send_settings where workspace_id = $1`, [ws]))[0].paused, PAGE_WAIT_MS, "campaigns to resume");
  check(true, "the owner resumes campaigns from Sending limits");

  // A ready domain that lost a record: 72 hours, said on the list and its page.
  await q(`update sending_domains set records = $2, failing_since = now() - interval '5 hours' where workspace_id = $1 and domain = 'mail.northwind.co'`, [ws, records("mail.northwind.co", ["spf"])]);
  await go("domains", "Needs DMARC");
  check((await page.getByText(/^Fix by /).count()) === 2, "a domain that lost a record says by when to fix it");
  await button("mail.northwind.co").click();
  await page.getByText("The SPF record is missing.").waitFor();
  const lost = page.url().split("/").pop()!;
  check((await page.getByText("Order receipt").count()) === 1, "a domain lists the emails it sends");
  check((await api("send", { email: "order-receipt", to: "pat@example.com", data })).status < 300, "its emails keep sending meanwhile");

  await everyLook("list", "transactional", "Order receipt");
  await everyLook("logs", "transactional/logs", "kai@example.com");
  await everyLook("editor", `transactional/${invoice}`, "isn't verified, so this email");
  await everyLook("domains", "domains", "Needs DMARC");
  await everyLook("domain", `domains/${lost}`, "The SPF record is missing.");

  // Removing: a domain and an email.
  await go("domains", "northwind.shop");
  await button("northwind.shop").click();
  await button("More for northwind.shop").click();
  await page.getByRole("menuitem", { name: "Remove" }).click();
  await sheet().getByRole("button", { name: "Remove" }).click();
  await until(async () => (await q(`select 1 from sending_domains where domain = 'northwind.shop'`)).length === 0, PAGE_WAIT_MS, "the domain to go");
  await go("transactional", "Sign-in code");
  await button("More for Sign-in code").click();
  await page.getByRole("menuitem", { name: "Remove" }).click();
  await sheet().getByRole("button", { name: "Remove" }).click();
  await page.getByRole("button", { name: "Sign-in code", exact: true }).waitFor({ state: "detached" });
  check((await api("send", { email: "sign-in-code", to: "ana@example.com", data })).status === 404, "a removed email can't be sent");
} catch (e) {
  await shot("failed");
  check(false, `the run finished: ${(e as Error).message}`);
} finally {
  await browser.close();
  await db.end();
  stop();
}
console.log(failures.length ? `\n${failures.length} failed` : "\nall passed");
process.exit(failures.length ? 1 : 0);
