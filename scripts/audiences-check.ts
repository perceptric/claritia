// Audiences (215, docs/audiences-calm-ui.md), in a real browser against the whole app: the local stack and `next dev`,
// signed in as one test user. With no people yet (a list made, nobody in it) the start screen shows its four cards and
// no toolbar. With people: the table shows Everyone, a folder's line with its list, what each row is, the ready-made
// views and Ads only once a list goes to one; its headers sort it and picking a row moves nothing. A click opens a list
// on its own page (its forms, its check, Add contacts, Export CSV), a segment shows its rules with Edit with Tia,
// Everyone shows its numbers and how active people are, a ready-made view lists only its people, and a click on a person
// opens their panel, where an owner can erase them. No page errors, nothing spilling out of its box and no name over the next column, at 1440px, 1024px
// and on a phone, in light and dark.
//   POSTGREST_BIN=… CHROMIUM_PATH=… node scripts/audiences-check.ts   (SHOTS=dir saves screenshots)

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
const SETTLE_MS = 3000;
const OPEN_WIDTH = 1440;
const FOLDED_WIDTH = 1024;
const PHONE_WIDTH = 390;
const HEIGHT = 900;
const PEOPLE = 14;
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
const SECRET = "audiences-check-secrets-key-long-123456";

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

const stack = spawn(process.execPath, ["scripts/local-stack.mjs"], { env: { ...process.env, LOCAL_OUT: out, LOCAL_PORT: String(port), LOCAL_DB: `claritia_audiences_${process.pid}`, PGOPTIONS: "-c client_min_messages=warning" }, stdio: ["ignore", "ignore", "inherit"], detached: true });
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
type Page = Awaited<ReturnType<typeof browser.newPage>>;
type View = { theme: string; width: number };
/** A signed-in page of its own, with the errors it met. */
const newPage = async ({ theme, width }: View): Promise<{ page: Page; errors: string[] }> => {
  const context = await browser.newContext({ viewport: { width, height: HEIGHT } });
  await context.addInitScript(([k, v, t]) => (localStorage.setItem(k!, v!), localStorage.setItem("claritia:theme", t!)), [st.storageKey, JSON.stringify(st.session), theme]);
  const own = await context.newPage();
  const met: string[] = [];
  own.on("pageerror", (e) => met.push(e.message));
  return { page: own, errors: met };
};
const { page, errors } = await newPage({ theme: "light", width: OPEN_WIDTH });
const shot = async (name: string, on: Page = page) => (SHOTS ? void (await on.screenshot({ path: join(SHOTS, `${name}.png`) })) : undefined);
/** No button or text runs past the right edge of its card. A box that scrolls sideways on its own is fine. */
const spills = (on: Page) =>
  on.evaluate(() =>
    [...document.querySelectorAll("main button, main a, main h1, main h2, main h3, main span, main label, aside button, aside span")]
      .filter((el) => {
        if (el.closest(".overflow-x-auto")) return false;
        const r = el.getBoundingClientRect();
        const box = el.closest("section, [class*=rounded]")?.getBoundingClientRect();
        return r.width > 0 && box && r.right > box.right + 1;
      })
      .map((el) => (el.textContent ?? "").slice(0, SNIPPET)),
  );
/** Names or statuses in the people table that lie over each other. */
const overlaps = (on: Page) =>
  on.evaluate(() =>
    [...document.querySelectorAll("tr[data-person]")]
      .filter((tr) => {
        const name = tr.querySelector("td button:not([role=checkbox])")?.getBoundingClientRect();
        const next = tr.querySelector("td:nth-child(2)")?.getBoundingClientRect();
        return name && next && name.right > next.left + 1;
      })
      .map((tr) => tr.getAttribute("data-person") ?? ""),
  );
const open = async (waitFor: string, path = "audiences", on: Page = page) => {
  await on.goto(`${base}/emails/${path}`);
  await on.getByText(waitFor).first().waitFor({ timeout: PAGE_WAIT_MS });
  await on.waitForTimeout(SETTLE_MS);
};
const VIEWS: View[] = [...["light", "dark"].flatMap((theme) => [OPEN_WIDTH, FOLDED_WIDTH].map((width) => ({ theme, width }))), { theme: "light", width: PHONE_WIDTH }];
/** Opens a page at every width and theme side by side, checks it, and saves a picture named `name`. */
const everyView = (name: string, waitFor: string, also: (on: Page, where: string) => Promise<void> = async () => {}, path = "audiences") =>
  Promise.all(
    VIEWS.map(async (view) => {
      const own = await newPage(view);
      const where = `${name} (${view.theme}, ${view.width}px)`;
      if (await tried(() => open(waitFor, path, own.page), `${where} opens`)) {
        await tried(() => also(own.page, where), where);
        check(own.errors.length === 0, `${where} has no page errors${own.errors.length ? `: ${own.errors[0]}` : ""}`);
        const spilled = await spills(own.page);
        check(spilled.length === 0, `${where} has nothing spilling${spilled.length ? `: ${spilled.slice(0, SHOWN_SPILLS).join(" | ")}` : ""}`);
        const over = await overlaps(own.page);
        check(over.length === 0, `${where} has no name over the next column${over.length ? `: ${over[0]}` : ""}`);
        await shot(`${name}-${view.theme}-${view.width}`, own.page);
      }
      await own.page.context().close();
    }),
  );
/** Picks a row and checks the table stayed where it was. */
const pickStays = async (on: Page, row: string, pick: string, where: string) => {
  const top = async () => (await on.locator("thead").first().boundingBox())?.y ?? 0;
  const before = await top();
  await on.locator(row).first().hover();
  await on.locator(row).first().getByRole("checkbox", { name: pick }).click();
  await on.getByText("1 selected").waitFor({ timeout: PAGE_WAIT_MS });
  const after = await top();
  check(Math.abs(after - before) < 1, `${where} stays put when a row is picked (${before} to ${after})`);
  await on.getByRole("button", { name: "Clear" }).click();
};

try {
  await page.goto(`${base}/`);
  await until(async () => (await q(`select 1 from workspace_members where user_id = $1`, [st.user.id])).length > 0, PAGE_WAIT_MS, "the workspace");
  const ws = (await q(`select workspace_id from workspace_members where user_id = $1`, [st.user.id]))[0].workspace_id as string;
  await q(`update workspaces set named = true, name = 'Acme' where id = $1`, [ws]);
  const customers = (await q(`insert into lists (workspace_id, name) values ($1, 'Customers') returning id`, [ws]))[0].id as string;

  // No people yet, one empty list: the start screen, with no toolbar.
  await everyView("start", "Add your first contacts", async (on, where) => {
    const ways = await Promise.all(["Import a file", "Connect a form", "Connect an app", "Add manually"].map((way) => on.getByText(way).count()));
    check(ways.every((shown) => shown > 0), `${where}: shows its four cards`);
    check((await on.locator("main input[type=search], main input[placeholder^='Search']").count()) === 0, `${where}: has no search box`);
  });

  // People with emails, opens and a form.
  await q(
    `insert into contacts (workspace_id, email, email_clean, first_name, last_name, source, created_at)
     select $1, 'person' || i || '@acme.io', 'person' || i || '@acme.io', (array['Ana','Ben','Cy','Dee','Eve','Finn','Gus'])[1 + i % 7], 'Moss', 'form', now() - make_interval(days => i * 4)
       from generate_series(0, $2::int - 1) i`,
    [ws, PEOPLE],
  );
  await q(`insert into consents (workspace_id, contact_id, channel, basis, status, source) select $1, id, 'email', 'opt_in', 'granted', 'form' from contacts where workspace_id = $1 and email <> 'person3@acme.io'`, [ws]);
  await q(`insert into suppressions (workspace_id, email_clean, reason, source, at) values ($1, 'person3@acme.io', 'unsubscribed', 'email', now() - interval '2 days')`, [ws]);
  await q(`insert into list_members (list_id, contact_id, workspace_id) select $1, id, $2 from contacts where workspace_id = $2 and email in ('person0@acme.io', 'person1@acme.io')`, [customers, ws]);
  await q(`update contacts set first_name = 'Bartholomew', last_name = 'Fitzgerald-Montgomery' where workspace_id = $1 and email = 'person1@acme.io'`, [ws]);
  const mails = await q(`insert into emails (workspace_id, name, kind, subject, html, text, status) select $1, n, 'broadcast', n, '', '', 'sent' from unnest(array['Spring update','Summer update','Fall update']) n returning id`, [ws]);
  await inOrder(mails, async (m) => {
    await q(
      `insert into email_messages (workspace_id, email_id, contact_id, to_email, dedupe, status, sent_at, delivered_at, first_open_at, first_click_at)
       select $1, $2::uuid, c.id, c.email, gen_random_uuid()::text, 'delivered', now() - interval '20 days', now() - interval '20 days',
              case when (hashtext(c.email || $2::uuid::text) & 3) <> 0 and c.email <> 'person5@acme.io' then now() - interval '10 days' end,
              case when (hashtext(c.email || $2::uuid::text) & 7) = 0 and c.email <> 'person5@acme.io' then now() - interval '10 days' end
         from contacts c where c.workspace_id = $1 and c.email <> 'person13@acme.io'`,
      [ws, m.id],
    );
  });
  await q(`update email_messages set first_open_at = now() - interval '5 days' where workspace_id = $1 and to_email = 'person0@acme.io'`, [ws]);
  const form = (await q(`insert into forms (workspace_id, name) values ($1, 'Demo request') returning id`, [ws]))[0].id as string;
  await q(`insert into form_submissions (workspace_id, form_id, contact_id, answers) select $1, $2, id, '{}' from contacts where workspace_id = $1 and email in ('person0@acme.io', 'person2@acme.io')`, [ws, form]);

  // A folder holding the list, a segment, and the list sent to a Meta ad account.
  const folder = (await q(`insert into audience_folders (workspace_id, name) values ($1, 'Clients') returning id`, [ws]))[0].id as string;
  await q(`update lists set folder_id = $1 where id = $2`, [folder, customers]);
  const vip = (await q(`insert into tags (workspace_id, name) values ($1, 'vip') returning id`, [ws]))[0].id as string;
  await q(`insert into contact_tags (workspace_id, contact_id, tag_id) select $1, id, $2 from contacts where workspace_id = $1 and email = 'person0@acme.io'`, [ws, vip]);
  const rule = { groups: [{ match: "all", exclude: false, conds: [{ kind: "tag", op: "is", tag: vip }] }] };
  const segment = (await q(`insert into segments (workspace_id, name, rule) values ($1, 'Tagged vip', $2) returning id`, [ws, rule]))[0].id as string;
  await q(`insert into lists (workspace_id, name) values ($1, 'Webinar')`, [ws]);
  await q(`insert into workspace_billing (workspace_id, plan) values ($1, 'pro') on conflict (workspace_id) do update set plan = 'pro'`, [ws]);
  const source = (await q(`insert into sources (workspace_id, kind, name) values ($1, 'meta_ads', 'Meta') returning id`, [ws]))[0].id as string;
  await q(`insert into ad_accounts (workspace_id, source_id, platform, account_id, name) values ($1, $2, 'meta_ads', '123', 'Acme ads')`, [ws, source]);
  await q(`insert into ad_audiences (workspace_id, list_id, source_id, platform, account_id, status, sent, synced_at) values ($1, $2, $3, 'meta_ads', '123', 'ready', 2, now())`, [ws, customers, source]);

  // The table: Everyone, the folder's line with its list, what each row is, the ready-made views, and Ads.
  await everyView("table", "Prebuilt", async (on, where) => {
    check((await on.locator("tr[data-audience]").first().getAttribute("data-audience")) === "Everyone", `${where}: Everyone is the first row`);
    check((await on.getByText("Clients").count()) > 0, `${where}: the folder's line shows`);
    check((await on.getByText("Opened in 30 days").count()) > 0 && (await on.getByText("Never opened").count()) > 0, `${where}: the ready-made views show`);
    if (where.includes(`${PHONE_WIDTH}px`)) return;
    check((await on.locator("[data-audience='Customers']").innerText()).includes("List") && (await on.locator("[data-audience='Tagged vip']").innerText()).includes("Segment"), `${where}: a row says what it is`);
    check((await on.locator("thead").getByText("Ads").count()) === 1, `${where}: Ads shows, since a list goes to one`);
    await pickStays(on, "[data-audience='Customers']", "Select Customers", where);
  });

  // Everyone: its numbers, and how active people are.
  await everyView(
    "everyone",
    "person0@acme.io",
    async (on, where) => {
      check((await on.getByRole("region", { name: "Metrics" }).getByText("Subscribed", { exact: true }).count()) === 1, `${where}: the numbers show Subscribed`);
      check((await on.locator("tr[data-person]").getByText("Very active").count()) > 0, `${where}: how active people are shows in words`);
      check((await on.getByRole("button", { name: "Export CSV" }).count()) === 1, `${where}: has Export CSV`);
      await pickStays(on, "tr[data-person='person2@acme.io']", "Select Cy Moss", where);
    },
    "audiences/everyone",
  );

  // A list and a segment, each on its own page.
  await everyView(
    "list",
    "person0@acme.io",
    async (on, where) => {
      check((await on.getByRole("button", { name: "Add contacts" }).count()) === 1, `${where}: has one Add contacts`);
      check((await on.getByRole("button", { name: "Export CSV" }).count()) === 1, `${where}: has Export CSV`);
      check((await on.getByText("Submissions from").count()) === 1 && (await on.getByRole("button", { name: "Verify list" }).count()) === 1, `${where}: shows its forms and its check`);
      check((await on.getByText("person4@acme.io").count()) === 0, `${where}: shows only its people`);
    },
    `audiences/list/${customers}`,
  );
  await everyView(
    "segment",
    "person0@acme.io",
    async (on, where) => {
      check((await on.getByRole("button", { name: "Edit with Tia" }).count()) === 1, `${where}: has Edit with Tia`);
      check((await on.getByRole("region", { name: "Rules" }).getByText("vip").count()) > 0, `${where}: shows its rule in words`);
    },
    `audiences/segment/${segment}`,
  );

  // The headers sort the table, both ways, and the … menu holds Imports and Blocked addresses.
  await open("Prebuilt");
  const rows = () => page.locator("tr[data-audience]").evaluateAll((all) => all.map((el) => el.getAttribute("data-audience") ?? "").filter((name) => name.startsWith("Tagged") || name === "Webinar"));
  await page.locator("thead").getByRole("button", { name: /Name/ }).click();
  check((await rows()).join() === "Tagged vip,Webinar", "Name sorts A to Z");
  await page.locator("thead").getByRole("button", { name: /Name/ }).click();
  check((await rows()).join() === "Webinar,Tagged vip", "a second click turns it around");
  await page.getByRole("button", { name: "More for Audiences" }).click();
  check((await page.getByRole("menuitem", { name: "Imports" }).count()) === 1, "the … menu has Imports");
  await page.getByRole("menuitem", { name: "Blocked addresses" }).click();
  await page.getByRole("button", { name: "Block addresses" }).waitFor({ timeout: PAGE_WAIT_MS });
  check(page.url().includes("/audiences/blocked"), "the … menu opens Blocked addresses");

  // A row's … shows when it's pointed at, and by keyboard.
  await open("Prebuilt");
  const menu = page.getByRole("button", { name: "Customers options" });
  const seen = () => menu.evaluate((el) => getComputedStyle(el.parentElement!).opacity);
  check((await seen()) === "0", "a row's menu is out of sight");
  await page.locator("[data-audience='Customers']").hover();
  check((await seen()) === "1", "pointing at the row shows its menu");
  await page.mouse.move(0, 0);
  await page.keyboard.press("Tab");
  await menu.focus();
  check((await seen()) === "1", "reaching it by keyboard shows it too");

  // A click in the table opens the list.
  await page.locator("[data-audience='Customers'] a").first().click();
  await page.getByRole("button", { name: "Add contacts" }).waitFor({ timeout: PAGE_WAIT_MS });
  check(page.url().includes(`/audiences/list/${customers}`), "a click on a row opens its page");
  check((await page.getByRole("button", { name: "Clients" }).count()) === 1, "the path names the folder");

  // A ready-made view lists only its people.
  await open("person5@acme.io", "audiences/ready/never_opened");
  check((await page.getByText("person0@acme.io").count()) === 0, "Never opened lists only who never opened");
  await shot("ready-never-light-1440");

  // One person's panel.
  await everyView(
    "person",
    "person0@acme.io",
    async (on, where) => {
      await on.locator("tr[data-person='person0@acme.io']").getByRole("button", { name: "Ana Moss" }).click();
      const panel = on.getByRole("dialog", { name: "Ana Moss" });
      await panel.getByText("Opened", { exact: false }).first().waitFor({ timeout: PAGE_WAIT_MS });
      check((await panel.getByText(/^(Very active|Active)$/).count()) === 1, `${where}: shows how active they are`);
      check((await panel.getByText("Customers", { exact: true }).count()) === 1, `${where}: shows their list`);
    },
    "audiences/everyone",
  );
  await open("person0@acme.io", "audiences/everyone");
  await page.getByText("person0@acme.io").first().click();
  await page.getByRole("button", { name: "Edit" }).first().waitFor({ timeout: PAGE_WAIT_MS });
  check(errors.length === 0, `no page errors on the way${errors.length ? `: ${errors[0]}` : ""}`);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(SETTLE_MS);
  check((await page.getByRole("button", { name: "Edit" }).count()) === 0, "Escape closes the person panel");

  // An owner erases someone for good: Cancel keeps them, Erase takes them off the table and out of the database.
  const erase = async (answer: "Cancel" | "Erase") => {
    await page.getByText("person5@acme.io").first().click();
    await page.getByRole("button", { name: "Erase" }).first().click();
    const ask = page.getByRole("dialog", { name: /^Erase / });
    await ask.waitFor({ timeout: PAGE_WAIT_MS });
    await shot("erase-light-1440");
    await ask.getByRole("button", { name: answer, exact: true }).click();
    await page.waitForTimeout(SETTLE_MS);
    return (await q(`select 1 from contacts where email = 'person5@acme.io'`)).length;
  };
  check((await erase("Cancel")) === 1, "Cancel erases nobody");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(SETTLE_MS);
  check((await erase("Erase")) === 0 && (await page.getByText("person5@acme.io").count()) === 0, "Erase deletes the person and takes them off the table");
} catch (e) {
  check(false, `the run finished: ${(e as Error).message}`);
} finally {
  await browser.close();
  await db.end();
  stop();
}
console.log(failures.length ? `\n${failures.length} failed` : "\nall passed");
process.exit(failures.length ? 1 : 0);
