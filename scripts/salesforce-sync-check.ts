// The two-way Salesforce sync (220, docs/salesforce-sync-plan.md), in a real browser against the whole app: the local
// stack and `next dev`, signed in as one test user on Business with Salesforce connected. Apps › Salesforce shows Sync
// off; turning it on shows the direction, Sync now and the last runs, and saves the settings. A person linked to a
// Salesforce record shows the Salesforce mark in their panel. No page errors and nothing spilling out of its box, at
// 1440px and 1024px, in light and dark.
//   POSTGREST_BIN=… CHROMIUM_PATH=… node scripts/salesforce-sync-check.ts   (SHOTS=dir saves screenshots)

import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pg from "pg";
import { seal } from "../src/lib/seal.ts";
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
const HEIGHT = 900;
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
const HOUR_MS = 3_600_000;
const EVERY_MIN = 5;
const SECRET = "sfsync-check-secrets-key-long-1234567890";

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

const stack = spawn(process.execPath, ["scripts/local-stack.mjs"], { env: { ...process.env, LOCAL_OUT: out, LOCAL_PORT: String(port), LOCAL_DB: `claritia_sfsync_${process.pid}`, PGOPTIONS: "-c client_min_messages=warning" }, stdio: ["ignore", "ignore", "inherit"], detached: true });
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
    [...document.querySelectorAll("main button, main a, main h1, main h2, main h3, main span, main label, aside button, aside span")]
      .filter((el) => {
        if (el.closest(".overflow-x-auto")) return false;
        const r = el.getBoundingClientRect();
        const box = el.closest("section, [class*=rounded]")?.getBoundingClientRect();
        return r.width > 0 && box && r.right > box.right + 1;
      })
      .map((el) => (el.textContent ?? "").slice(0, SNIPPET)),
  );
const open = async (waitFor: string, path: string) => {
  errors.length = 0;
  await page.goto(`${base}/${path}`);
  await page.getByText(waitFor).first().waitFor({ timeout: PAGE_WAIT_MS });
  await page.waitForTimeout(SETTLE_MS);
};
const views = ["light", "dark"].flatMap((theme) => [OPEN_WIDTH, FOLDED_WIDTH].map((width) => ({ theme, width })));
/** Opens a page at every width and theme, checks it, and saves a picture named `name`. */
const everyView = (name: string, waitFor: string, path: string, also: () => Promise<void> = async () => {}) =>
  inOrder(views, async ({ theme, width }) => {
    await page.evaluate((t) => localStorage.setItem("claritia:theme", t), theme);
    await page.setViewportSize({ width, height: HEIGHT });

    const where = `${name} (${theme}, ${width}px)`;
    if (!(await tried(() => open(waitFor, path), `${where} opens`))) return;
    await also();
    check(errors.length === 0, `${where} has no page errors${errors.length ? `: ${errors[0]}` : ""}`);
    const spilled = await spills();
    check(spilled.length === 0, `${where} has nothing spilling${spilled.length ? `: ${spilled.slice(0, SHOWN_SPILLS).join(" | ")}` : ""}`);
    await shot(`${name}-${theme}-${width}`);
  });


try {
  await page.goto(`${base}/`);
  await until(async () => (await q(`select 1 from workspace_members where user_id = $1`, [st.user.id])).length > 0, PAGE_WAIT_MS, "the workspace");
  const ws = (await q(`select workspace_id from workspace_members where user_id = $1`, [st.user.id]))[0].workspace_id as string;
  await q(`update workspaces set named = true, name = 'Acme' where id = $1`, [ws]);
  await q(`insert into workspace_billing (workspace_id, plan) values ($1, 'business') on conflict (workspace_id) do update set plan = 'business'`, [ws]);
  const creds = { type: "oauth", access: "tok", refresh: "ref", expiresAt: Date.now() + HOUR_MS, extra: { instance_url: "https://acme.my.salesforce.com" } };
  const source = (
    await q(`insert into sources (workspace_id, kind, name, account, settings, status) values ($1, 'salesforce', 'Salesforce', '00D000000000001', $2, 'active') returning id`, [
      ws,
      JSON.stringify({ objects: { contacts: "both", companies: "in", opportunities: "in" }, every_min: EVERY_MIN, push_new: "lifecycle", basis: "legitimate_interest" }),
    ])
  )[0].id as string;
  await q(`insert into source_secrets (source_id, sealed) values ($1, $2)`, [source, seal(JSON.stringify(creds), SECRET)]);
  const person = (await q(`insert into contacts (workspace_id, email, email_clean, first_name, last_name, source) values ($1, 'ana@acme.io', 'ana@acme.io', 'Ana', 'Diaz', 'salesforce') returning id`, [ws]))[0].id as string;
  await q(`insert into source_links (workspace_id, source_id, object, local_id, external_id) values ($1, $2, 'contact', $3, '00Q000000000001')`, [ws, source, person]);
  await q(
    `insert into source_runs (workspace_id, source_id, object, direction, started_at, finished_at, pulled, written, skipped, errors, error)
     values ($1, $2, 'contacts', 'in', now() - interval '6 minutes', now() - interval '6 minutes', 40, 38, 2, 0, null),
            ($1, $2, 'contacts', 'out', now() - interval '6 minutes', now() - interval '6 minutes', 0, 12, 0, 1, null),
            ($1, $2, 'activity', 'out', now() - interval '5 minutes', now() - interval '5 minutes', 9, 9, 0, 0, null)`,
    [ws, source],
  );
  await q(`update sources set last_run_at = now() - interval '5 minutes' where id = $1`, [source]);

  /** Opens Salesforce's sheet from Apps › Connected, where it's the only app. */
  const sheet = async () => {
    await page.getByRole("region", { name: "Connected" }).getByRole("button", { name: "Manage" }).first().click();
    await page.getByRole("switch", { name: "Sync contacts" }).waitFor({ timeout: PAGE_WAIT_MS });
    await page.waitForTimeout(SETTLE_MS);
  };

  // The Apps page: Connected on top with Manage, categories down the side, and cards that open their sheet.
  await everyView("apps-page", "Salesforce", "apps", async () => {
    const list = page.getByRole("region", { name: "Connected" });
    check((await list.getByText("Salesforce").count()) > 0 && (await list.getByRole("button", { name: "Manage" }).count()) > 0, "Connected lists Salesforce with Manage");
    check((await list.getByText(/^Synced /).count()) > 0, "Connected says when it last synced");
    const rail = page.getByRole("navigation", { name: "Categories" });
    if (await rail.isVisible()) {
      await rail.getByRole("button", { name: /^CRMs/ }).click();
      check((await page.getByRole("region", { name: "Email lists" }).count()) === 0 && (await page.getByRole("region", { name: "CRMs" }).count()) === 1, "a category shows only its apps");
      await rail.getByRole("button", { name: /^All apps/ }).click();
    }
  });

  // Sync off: the switch, nothing else.
  await everyView("sync-off", "Salesforce", "apps", async () => {
    await sheet();
    check((await page.getByRole("switch", { name: "Sync contacts" }).getAttribute("aria-checked")) === "false", "Sync starts off");
    check((await page.getByRole("radio", { name: "To Salesforce", exact: true }).count()) === 0, "the direction shows only once Sync is on");
  });

  // Turned on: the settings are saved, and the direction, Sync now and the runs show.
  await open("Salesforce", "apps");
  await sheet();
  await page.getByRole("switch", { name: "Sync contacts" }).click();
  await until(async () => (await q(`select settings->>'sync' s from sources where id = $1`, [source]))[0].s === "true", PAGE_WAIT_MS, "Sync saved");
  const saved = (await q(`select settings from sources where id = $1`, [source]))[0].settings as { direction: string; push_new: string; objects: Record<string, string> };
  check(saved.direction === "both" && saved.push_new === "new" && saved.objects.opportunities === "off" && saved.objects.contacts === "both", "turning Sync on saves both ways, only new people out, no deals");
  await page.getByRole("radio", { name: "To Salesforce", exact: true }).waitFor({ timeout: PAGE_WAIT_MS });
  check((await page.getByText("Contacts imported").count()) > 0 && (await page.getByText("Activity exported").count()) > 0, "the last runs show");
  check((await page.getByText("1 linked").count()) > 0, "the linked count shows");
  await page.getByRole("button", { name: "Sync now" }).click();
  await until(async () => (await q(`select 1 from jobs where workspace_id = $1 and kind = 'crm_sync_in'`, [ws])).length > 0, PAGE_WAIT_MS, "Sync now queued a run");
  check(true, "Sync now queues a run");
  await page.getByText("To Claritia").click();
  await until(async () => (await q(`select settings->>'direction' d from sources where id = $1`, [source]))[0].d === "in", PAGE_WAIT_MS, "the direction saved");
  check(await tried(() => until(async () => (await page.getByText("Activity in Salesforce").count()) === 0, PAGE_WAIT_MS, "activity hidden"), "Into Claritia hides activity"), "Into Claritia hides activity");
  await page.getByText("Two-way").click();
  await until(async () => (await q(`select settings->>'direction' d from sources where id = $1`, [source]))[0].d === "both", PAGE_WAIT_MS, "the direction saved back");

  // New Leads (237): new people alone until the owner picks a list or everyone, with the number first.
  const list = (await q(`insert into lists (workspace_id, name) values ($1, 'Spring fair visitors') returning id`, [ws]))[0].id as string;
  const guest = (await q(`insert into contacts (workspace_id, email, email_clean, source, created_at) values ($1, 'guest@acme.io', 'guest@acme.io', 'import', now() - interval '1 day') returning id`, [ws]))[0].id as string;
  await q(`insert into list_members (list_id, contact_id, workspace_id) values ($1, $2, $3)`, [list, guest, ws]);
  const newLeads = async () => (await q(`select settings->>'push_new' m, settings->>'push_list' l from sources where id = $1`, [source]))[0] as { m: string; l: string | null };
  const pickNew = async (box: string, option: string) => {
    await page.getByRole("button", { name: box, exact: true }).click();
    await page.getByRole("option", { name: option }).click();
  };
  await pickNew("New Leads", "Everyone");
  await page.getByRole("heading", { name: "Send 1 person to Salesforce" }).first().waitFor({ timeout: PAGE_WAIT_MS });
  await page.waitForTimeout(SETTLE_MS);
  await shot("new-leads-confirm");
  await page.getByRole("button", { name: "Cancel" }).click();
  check((await newLeads()).m === "new", "Cancel sends nobody");
  await pickNew("New Leads", "One list");
  await page.getByRole("button", { name: "List", exact: true }).waitFor({ timeout: PAGE_WAIT_MS });
  check((await newLeads()).m === "new", "One list waits for the list");
  await page.waitForTimeout(SETTLE_MS);
  await pickNew("List", "Spring fair visitors");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await until(async () => (await newLeads()).l === list, PAGE_WAIT_MS, "the list saved");
  check((await newLeads()).m === "list", "a picked list saves after its confirm");

  await everyView("sync-on", "Salesforce", "apps", async () => {
    await sheet();
    check((await page.getByText("Two-way").count()) > 0, "the sheet shows the direction");
  });

  // The person's panel shows the Salesforce mark, linking to the record.
  await everyView("person", "ana@acme.io", "emails/audiences/everyone", async () => {
    await page.getByText("ana@acme.io").first().click();
    const mark = page.locator("a[href='https://login.salesforce.com/00Q000000000001']");
    await mark.waitFor({ timeout: PAGE_WAIT_MS });
    await page.waitForTimeout(SETTLE_MS);
    check((await mark.count()) === 1, "the person shows the Salesforce mark");
  });

  // Hygiene (221 to 223): the API meter and daily cap, Fields, Log with Retry, Health, and Possible duplicates.
  const twin = (await q(`insert into contacts (workspace_id, email, email_clean, first_name, last_name, phone, source) values ($1, 'ana.d@acme.io', 'ana.d@acme.io', 'Ana', 'Diaz', '+15550001111', 'salesforce') returning id`, [ws]))[0].id as string;
  await q(`update contacts set phone = '+15550001111' where id = $1`, [person]);
  const [lo, hi] = [person, twin].sort();
  await q(`insert into contact_dupes (workspace_id, a, b, why) values ($1, $2, $3, 'phone')`, [ws, lo, hi]);
  await q(`update sources set settings = settings || jsonb_build_object('api', jsonb_build_object('used', 4200, 'max', 15000, 'at', now())) where id = $1`, [source]);
  await q(
    `insert into sync_log (workspace_id, source_id, direction, object, local_id, external_id, action, fields, error, reason, before, after)
     values ($1, $2, 'in', 'contact', $3, '00Q000000000001', 'update', '{title}', null, null, '{"title":"Sales"}', '{"title":"Head of sales"}'),
            ($1, $2, 'out', 'contact', $3, '00Q000000000001', 'error', '{}', 'FIELD_CUSTOM_VALIDATION_EXCEPTION: Phone is required', 'validation', null, null)`,
    [ws, source, person],
  );
  /** Opens one of the sheet's tabs. */
  const tab = async (name: string) => {
    await sheet();
    await page.getByRole("tab", { name }).click();
    await page.waitForTimeout(SETTLE_MS);
  };

  await everyView("sync-meter", "Salesforce", "apps", async () => {
    await sheet();
    check((await page.getByText("API calls today").count()) > 0, "the API meter shows");
    check((await page.getByRole("button", { name: "Daily limit" }).count()) > 0, "the daily cap shows");
  });

  await everyView("sync-fields", "Salesforce", "apps", async () => {
    await tab("Fields");
    check((await page.getByText("Review before your first sync").count()) === 0, "the first-sync line goes once a sync ran");
    check((await page.getByRole("button", { name: "Job title rule" }).count()) === 1, "each field has its rule");
    check((await page.getByRole("button", { name: "Email rule" }).count()) === 0, "Email is locked");
  });
  await open("Salesforce", "apps");
  await tab("Fields");
  await page.getByRole("button", { name: "Job title rule" }).click();
  await page.getByRole("option", { name: "Claritia always" }).click();
  await until(async () => (await q(`select settings->'fields'->>'title' t from sources where id = $1`, [source]))[0].t === "claritia", PAGE_WAIT_MS, "the rule saved");
  check(true, "a field's rule saves");

  await everyView("sync-log", "Salesforce", "apps", async () => {
    await tab("Log");
    check((await page.getByText("title: Sales → Head of sales").count()) > 0, "the log shows before and after");
    check((await page.getByText("Salesforce rule").count()) > 0, "a failure says why in words");
  });
  await open("Salesforce", "apps");
  await tab("Log");
  await page.getByText("Failed", { exact: true }).click();
  await page.waitForTimeout(SETTLE_MS);
  check((await page.getByText("title: Sales → Head of sales").count()) === 0, "Failed shows only failures");
  await page.getByRole("checkbox").first().click();
  await page.getByRole("button", { name: /^Retry 1/ }).click();
  await until(async () => (await q(`select 1 from jobs where workspace_id = $1 and kind = 'crm_sync_out' and payload ? 'ids'`, [ws])).length > 0, PAGE_WAIT_MS, "Retry queued");
  check(true, "Retry sends the failed rows again");

  await everyView("sync-health", "Salesforce", "apps", async () => {
    await tab("Health");
    check((await page.getByText("Possible duplicates").count()) > 0 && (await page.getByText("Failed in 7 days").count()) > 0, "Health shows its numbers");
  });
  await open("Salesforce", "apps");
  await tab("Health");
  await page.getByRole("button", { name: /Possible duplicates/ }).click();
  await page.getByRole("button", { name: "Merge" }).first().waitFor({ timeout: PAGE_WAIT_MS });
  check(page.url().endsWith("/emails/audiences/ready/duplicates"), "Possible duplicates opens its Audiences view");

  await everyView("dupes", "Possible duplicates", "emails/audiences/ready/duplicates", async () => {
    check((await page.getByText("Same phone").count()) > 0, "a pair says why it matched");
  });
  await open("Possible duplicates", "emails/audiences/ready/duplicates");
  await page.getByRole("button", { name: "Merge" }).first().click();
  await page.getByRole("dialog").getByRole("button", { name: "Merge" }).click();
  await until(async () => (await q(`select 1 from contacts where id = $1 and merged_into is not null`, [hi])).length > 0, PAGE_WAIT_MS, "Merge done");
  check(true, "Merge keeps one person");
} catch (e) {
  await shot("failed").catch(() => null);
  check(false, `the run finished: ${(e as Error).message}`);
} finally {
  await browser.close();
  await db.end();
  stop();
}
console.log(failures.length ? `\n${failures.length} failed` : "\nall passed");
process.exit(failures.length ? 1 : 0);
