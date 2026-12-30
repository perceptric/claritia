// The whole app in a real browser, from a brand-new account to live work: the local stack (scripts/local-stack.mjs)
// and `next dev`, signed in as one test user. Setting up the team, the sidebar (src/lib/nav.ts), a form from a template
// and one started blank that go live, take a fill and make a contact, Audiences with those contacts, a workflow from
// blank to live with a test contact, a one-time email, and where old addresses open. Each screen's own details are in
// its own check (studio-check.ts, audiences-check.ts, automation-check.ts, templates-check.ts).
//   POSTGREST_BIN=… CHROMIUM_PATH=… node scripts/screens-check.ts
// scripts/test-db.sh runs it when both are set.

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

const out = join(tmpdir(), `claritia-stack-${process.pid}.json`);
const port = 54400 + (process.pid % 400);
const appPort = 3400 + (process.pid % 400);
const kids: ChildProcess[] = [];
const stop = () =>
  kids.forEach((k) => {
    try {
      // Each child leads its own process group, so next dev's server goes with it.
      if (k.pid) process.kill(-k.pid, "SIGTERM");
    } catch {}
  });
process.on("exit", stop);

const stack = spawn(process.execPath, ["scripts/local-stack.mjs"], { env: { ...process.env, LOCAL_OUT: out, LOCAL_PORT: String(port), LOCAL_DB: `claritia_screens_${process.pid}`, PGOPTIONS: "-c client_min_messages=warning" }, stdio: ["ignore", "ignore", "inherit"], detached: true });
kids.push(stack);
await until(async () => existsSync(out), 180_000, "the local stack");
const st = JSON.parse(readFileSync(out, "utf8")) as { env: Record<string, string>; pg: string; session: object; storageKey: string };
rmSync(out, { force: true });
const base = `http://localhost:${appPort}`;
// `next dev` can stop once on its first start to show a notice; it's started again when that happens.
for (let tries = 0; ; tries++) {
  const app = spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev", "-p", String(appPort)], { env: { ...process.env, ...st.env, SECRETS_KEY: "screens-check-secrets-key-long-enough-1234", APP_URL: base, NEXT_TELEMETRY_DISABLED: "1" }, stdio: ["ignore", "ignore", "ignore"], detached: true });
  kids.push(app);
  let exited = false;
  app.on("exit", () => (exited = true));
  try {
    await until(async () => exited || (await fetch(`${base}/forms`)).ok, 240_000, "next dev");
  } catch (e) {
    if (tries) throw e;
  }
  if (!exited) break;
  if (tries) throw new Error("next dev stopped");
}

const db = new pg.Client({ connectionString: st.pg });
await db.connect();
const browser = await pw.chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors: string[] = [];
page.on("pageerror", (e) => errors.push(e.message));
await page.goto(base);
await page.evaluate(([k, v]) => localStorage.setItem(k, v), [st.storageKey, JSON.stringify(st.session)]);

const APP_MS = 60_000;
const SAVE_MS = 30_000;
const path = () => new URL(page.url()).pathname;
const main = page.getByRole("main").first();
const title = (name: string) => page.getByRole("heading", { level: 1, name, exact: true }).waitFor({ timeout: APP_MS });
const one = async (sql: string, p: unknown[] = []) => (await db.query(sql, p)).rows[0];

/** Fills a live form as a visitor, and waits for the contact it makes. */
const fill = async (id: string, email: string, values: Record<string, string>) => {
  // Its own context: a visitor isn't signed in.
  const visitor = await browser.newContext();
  const p = await visitor.newPage();
  p.on("pageerror", (e) => errors.push(`form: ${e.message}`));
  await p.goto(`${base}/f/${id}`);
  for (const [label, v] of Object.entries(values)) await p.getByRole("textbox", { name: new RegExp(`^${label}`) }).fill(v);
  // A fill sent faster than a person could is held as spam.
  await wait(3000);
  await p.getByRole("button", { name: /^Submit/ }).click();
  // The first send waits on next dev compiling the route.
  await until(async () => !!(await one(`select 1 from submissions s join contacts c on c.id = s.contact_id where s.form_id = $1 and c.email_clean = $2 and not s.spam`, [id, email])), 90_000, `the submission from ${email} to make a contact`);
  await visitor.close();
};
const publishForm = async (name: string) => {
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await page.getByRole("button", { name: "Publish now" }).click();
  // The first publish waits on next dev compiling the publish route.
  await until(async () => (await one(`select status from forms where name = $1`, [name]))?.status === "live", APP_MS, `${name} to go live`);
  return (await one(`select id from forms where name = $1`, [name])).id as string;
};

try {
  // A new account sets up its team first, wherever it came in.
  await page.goto(`${base}/nope`);
  await page.getByRole("heading", { name: "Set up your team" }).waitFor({ timeout: APP_MS });
  await page.getByRole("textbox", { name: "Team name" }).fill("Acme");
  await page.getByRole("textbox", { name: "Website" }).fill("");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("heading", { name: "Select your tools" }).waitFor({ timeout: APP_MS });
  const ws = (await one(`select workspace_id from workspace_members limit 1`)).workspace_id as string;
  check((await one(`select name from workspaces where id = $1`, [ws])).name === "Acme", "setup names the team and goes on to its tools");

  const tools = page.getByRole("textbox", { name: "Search tools" });
  const clear = await tools.evaluate((el) => el.getBoundingClientRect().left + parseFloat(getComputedStyle(el).paddingLeft) - el.parentElement!.querySelector("svg")!.getBoundingClientRect().right);
  check(clear > 0, `the tools search has its words clear of its icon (${clear} px)`);
  // The rest can be skipped, and looking at the templates opens the app.
  const step = (h: string) => page.getByRole("heading", { name: h }).waitFor({ timeout: APP_MS });
  await page.getByRole("button", { name: "Skip for now" }).click();
  await step("Enter your sending domain");
  await page.getByRole("button", { name: "Set up later" }).click();
  await step("Choose your first form");
  await page.getByRole("button", { name: "View all templates" }).click();
  await title("Templates");
  check(path() === "/templates/forms", "setup ends in the app, on the form templates");

  // The app opens on Chat; an unknown address lands there too.
  await page.goto(`${base}/nope`);
  await title("New chat");
  check(path() === "/chat", "an unknown address opens Chat");
  const nav = page.getByRole("navigation", { name: "Main" });
  const items = await Promise.all(["Campaigns", "Forms", "Emails", "Identity", "Social", "Blog", "Audiences", "Templates"].map((n) => nav.getByRole("link", { name: n, exact: true }).or(nav.getByRole("button", { name: n, exact: true })).count()));
  const gone = await Promise.all(["Contacts", "Enrichment", "Routing", "Scheduling", "Ads"].map((n) => nav.getByText(n, { exact: true }).count()));
  check(items.every((n) => n === 1) && gone.every((n) => n === 0), `the sidebar has its eight parts and none of the removed ones (${items.join()} / ${gone.join()})`);

  // Forms with none yet, then one from a template.
  await page.goto(`${base}/forms`);
  await page.getByRole("heading", { name: "Create your first form" }).waitFor({ timeout: APP_MS });
  check(true, "an empty workspace opens Forms on the first screen");
  await page.getByRole("button", { name: "New form" }).click();
  await page.getByRole("menuitem", { name: "Create with Tia" }).click();
  await page.getByRole("button", { name: /^Beta program application/ }).click({ timeout: APP_MS });
  await page.getByRole("button", { name: "Use this template" }).click();
  await until(async () => /^\/forms\/[0-9a-f-]{36}$/.test(path()), APP_MS, "the template to open as a new form");
  check(!!(await one(`select 1 from forms where id = $1 and name = 'Beta program application' and status = 'draft'`, [path().split("/")[2]])), "a template opens as a new draft");
  const name = page.getByRole("textbox", { name: "Form name" });
  await name.fill("Beta");
  await name.press("Enter");
  await until(async () => (await one(`select name from forms where id = $1`, [path().split("/")[2]]))?.name === "Beta", SAVE_MS, "the new name to save");
  check(true, "a form is renamed from its title");

  // Start blank: a question added by click, undone and brought back, then live.
  await page.goto(`${base}/forms/new`);
  await page.getByRole("button", { name: "Start blank" }).click({ timeout: APP_MS });
  const asked = main.getByRole("textbox", { name: "Full name", exact: true });
  await page.getByRole("option", { name: "Full name" }).click();
  await asked.waitFor();
  await page.getByRole("button", { name: "Undo" }).click();
  await asked.waitFor({ state: "detached" });
  await page.getByRole("button", { name: "Redo" }).click();
  await asked.waitFor();
  check(true, "a question is added by click, and Undo and Redo work");
  await name.fill("Hand built");
  await name.press("Enter");
  const blank = await publishForm("Hand built");
  await wait(1000);
  check(path() === `/forms/${blank}`, `a form started blank goes live, at its own address (${path()})`);
  await page.keyboard.press("Control+k");
  await page.getByRole("option", { name: /^New form/ }).click();
  await page.getByRole("button", { name: "Start blank" }).waitFor({ timeout: APP_MS });
  check(path() === "/forms/new", "New form picked from there starts another");
  await page.goBack();
  await until(async () => path() === `/forms/${blank}`, APP_MS, "Back to open the form just made");
  await page.reload();
  await name.waitFor({ timeout: APP_MS });
  await wait(3000);
  check((await name.inputValue()) === "Hand built" && (await asked.count()) === 1, "a reload opens it again");
  await fill(blank, "bo@acme.com", { "Work email": "bo@acme.com", "Full name": "Bo Lee" });
  check(true, "a submission on it makes a contact");
  await page.goto(`${base}/forms`);
  const row = page.getByRole("row", { name: /Hand built/ }).first();
  await row.waitFor({ timeout: APP_MS });
  check((await row.innerText()).includes("Live") && (await page.getByRole("row", { name: /Beta/ }).first().innerText()).includes("Draft"), "Forms lists both, one live and one a draft");
  await page.goto(`${base}/forms/${blank}?tab=submissions`);
  await main.getByText("bo@acme.com").first().waitFor({ timeout: APP_MS });
  check(true, "the form's Submissions shows it");

  // Audiences: the contact, and who filled a form.
  await page.goto(`${base}/emails/audiences/everyone`);
  await page.locator("tr[data-person='bo@acme.com']").waitFor({ timeout: APP_MS });
  await page.goto(`${base}/emails/audiences/ready/filled`);
  await page.locator("tr[data-person='bo@acme.com']").waitFor({ timeout: APP_MS });
  check(true, "Audiences has the contact, in Everyone and in Filled a form");

  // Workflows: a new one with a delay goes live, and a contact can be tested through it.
  await page.goto(`${base}/emails/automations`);
  await page.getByRole("button", { name: "New workflow" }).first().click({ timeout: APP_MS });
  const start = page.getByRole("dialog", { name: "Choose a trigger" });
  await start.getByRole("radio", { name: /^Form submitted/ }).click();
  await start.getByRole("button", { name: "Continue" }).click();
  await until(async () => /^\/(emails\/automations|workflows)\/[0-9a-f-]{36}$/.test(path()), SAVE_MS, "the new workflow to open");
  const wf = path().split("/").pop()!;
  const live = page.getByRole("button", { name: "Publish", exact: true });
  await page.getByRole("button", { name: "Add a step" }).last().click({ timeout: APP_MS });
  await page.getByRole("menuitem", { name: /^Delay/ }).click();
  await until(async () => (await one(`select draft->'steps'->0->>'kind' k from workflows where id = $1`, [wf]))?.k === "wait", SAVE_MS, "the step to save to the draft");
  check(true, "a step added to a workflow saves to the draft");
  await live.first().click();
  await page.getByRole("dialog").getByRole("button", { name: "Publish", exact: true }).click();
  await until(async () => (await one(`select live_version v from workflows where id = $1`, [wf]))?.v === 1, SAVE_MS, "the workflow to go live");
  check(true, "a workflow goes live");
  await page.getByRole("radio", { name: "Test" }).click();
  await page.getByRole("textbox", { name: "Test with" }).fill("bo@acme");
  await page.locator("[data-step-test]").getByRole("button", { name: /Bo/ }).first().click();
  await page.getByRole("button", { name: /^Delay/ }).first().click();
  await page.locator("[data-test-result]").getByText(/^Bo.* continues /).waitFor({ timeout: APP_MS });
  check(true, "Test follows a contact through the workflow");

  // A one-time email starts in Workflows too.
  await page.goto(`${base}/emails/automations`);
  await page.getByRole("button", { name: "New workflow" }).first().click({ timeout: APP_MS });
  await start.getByRole("radio", { name: /^One-time email/ }).click();
  await start.getByRole("button", { name: "Start blank" }).click();
  await until(async () => /^\/emails\/campaigns\/[0-9a-f-]{36}/.test(path()), SAVE_MS, "the new email to open");
  check((await one(`select count(*)::int n from emails where id = $1 and status = 'draft'`, [path().split("/")[3]])).n === 1, "a one-time email starts as a draft");

  // Old addresses open where their work moved (resolveRoute in src/lib/nav.ts).
  const moved: [string, string, string][] = [
    ["contacts", "/emails/audiences", "Audiences"],
    ["routing", "/emails/automations", "Workflows"],
    ["scheduling", "/emails/automations", "Workflows"],
    ["reports", "/emails/automations", "Workflows"],
    ["analytics", "/emails/analytics", "Performance"],
    ["visitors", "/identity", "Identity"],
    ["integrations", "/apps", "Apps"],
    ["enrichment", "/chat", "New chat"],
  ];
  for (const [from, to, h] of moved) {
    await page.goto(`${base}/${from}`);
    await title(h);
    check(path() === to, `/${from} opens ${to} (${path()})`);
  }

  // SHOTS_DIR=<folder> keeps a picture of every section in light and dark, for a person to look over.
  if (process.env.SHOTS_DIR) {
    for (const theme of ["light", "dark"]) {
      await page.evaluate((t) => localStorage.setItem("claritia:theme", t), theme);
      for (const r of ["chat", "campaigns", "forms", "emails/automations", "emails/analytics", "emails/domains", "identity", "social", "blog", "emails/audiences", "templates/forms", "apps", "settings"]) {
        await page.goto(`${base}/${r}`);
        await page.locator("h1").first().waitFor({ timeout: 60_000 });
        await page.waitForTimeout(1500);
        await page.screenshot({ path: join(process.env.SHOTS_DIR, `${r.replace(/\//g, "-")}-${theme}.png`) });
      }
    }
    await page.evaluate(() => localStorage.setItem("claritia:theme", "light"));
  }

  check(!errors.length, `no page errors (${errors.slice(0, 3).join(" | ")})`);
} catch (e) {
  failures.push((e as Error).message);
  console.log(`FAIL ${(e as Error).message}`);
  // SHOT_ON_FAIL=<file.png> keeps a picture of the page where it stopped.
  if (process.env.SHOT_ON_FAIL) {
    const open = browser.contexts().flatMap((c) => c.pages());
    for (const [i, p] of open.entries()) await p.screenshot({ path: i ? process.env.SHOT_ON_FAIL.replace(/\.png$/, `-${i}.png`) : process.env.SHOT_ON_FAIL }).catch(() => {});
  }
} finally {
  await browser.close();
  await db.end();
  stop();
}
if (failures.length) {
  console.error(`${failures.length} screen check(s) failed`);
  process.exit(1);
}
console.log("All screen checks passed");
process.exit(0);
