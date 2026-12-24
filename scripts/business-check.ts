// Settings › Business in a real browser against the whole app (docs/tia-business-map-plan.md): the first screen; an import
// followed from the click to its end; suggestions with Confirm, Dismiss, Restore and Confirm all; adding, editing and
// connecting an item; another workspace's map never showing, on the screen or in what Tia reads through the server's
// connection; no page errors and nothing spilling, at 1280px and 390px, in light and dark.
//   POSTGREST_BIN=… CHROMIUM_PATH=… node --conditions=react-server scripts/business-check.ts   (SHOTS=dir saves screenshots)

import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pg from "pg";
import { createClient } from "@supabase/supabase-js";
import pw from "playwright-core";
import { businessContext, businessMap } from "../src/lib/business/server.ts";

const failures: string[] = [];
const check = (ok: boolean, what: string) => {
  if (!ok) failures.push(what);
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
};
const POLL_MS = 500;
const STACK_WAIT_MS = 60_000;
const DEV_WAIT_MS = 90_000;
const PAGE_WAIT_MS = 30_000;
const SETTLE_MS = 700;
const OPEN_WIDTH = 1280;
const PHONE_WIDTH = 390;
const HEIGHT = 900;
/** Two of the page's own checks (READ_POLL_MS in BusinessPage.tsx). */
const READ_CHECKS_MS = 6500;
const SNIPPET = 40;
const SHOWN_SPILLS = 3;
const STACK_PORT_BASE = 55300;
const APP_PORT_BASE = 4300;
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
const SECRET = "business-check-secrets-key-long-123456";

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

const stack = spawn(process.execPath, ["scripts/local-stack.mjs"], { env: { ...process.env, LOCAL_OUT: out, LOCAL_PORT: String(port), LOCAL_DB: `claritia_business_${process.pid}`, PGOPTIONS: "-c client_min_messages=warning" }, stdio: ["ignore", "ignore", "inherit"], detached: true });
kids.push(stack);
stack.on("exit", (code) => {
  if (existsSync(out) || !code) return;
  console.log("FAIL the local stack stopped: is Postgres running, and is PG_ADMIN set");
  process.exit(1);
});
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
const open = async (waitFor: string) => {
  errors.length = 0;
  await page.goto(`${base}/settings/business`);
  await page.getByText(waitFor).first().waitFor({ timeout: PAGE_WAIT_MS });
  await page.waitForTimeout(SETTLE_MS);
};
const views = ["light", "dark"].flatMap((theme) => [OPEN_WIDTH, PHONE_WIDTH].map((width) => ({ theme, width })));
/** Opens the page at every width and theme, checks it, and saves a picture named `name`. */
const everyView = (name: string, waitFor: string, also: () => Promise<void> = async () => {}) =>
  inOrder(views, async ({ theme, width }) => {
    await page.evaluate((t) => localStorage.setItem("claritia:theme", t), theme);
    await page.setViewportSize({ width, height: HEIGHT });
    const where = `${name} (${theme}, ${width}px)`;
    if (!(await tried(() => open(waitFor), `${where} opens`))) return;
    await also();
    // A button past the window's edge is as good as gone, even in a table that scrolls.
    const off = await page.evaluate(() => [...document.querySelectorAll("main td button, main td a, main th")].filter((el) => el.getBoundingClientRect().right > window.innerWidth).map((el) => el.getAttribute("aria-label") ?? el.textContent));
    check(off.length === 0, `${where} keeps every button in view${off.length ? `: ${off.slice(0, SHOWN_SPILLS).join(" | ")}` : ""}`);
    check(errors.length === 0, `${where} has no page errors${errors.length ? `: ${errors[0]}` : ""}`);
    const spilled = await spills();
    check(spilled.length === 0, `${where} has nothing spilling${spilled.length ? `: ${spilled.slice(0, SHOWN_SPILLS).join(" | ")}` : ""}`);
    await shot(`business-${name}-${theme}-${width}`);
  });

try {
  await page.goto(`${base}/`);
  await until(async () => (await q(`select 1 from workspace_members where user_id = $1`, [st.user.id])).length > 0, PAGE_WAIT_MS, "the workspace");
  const ws = (await q(`select workspace_id from workspace_members where user_id = $1`, [st.user.id]))[0].workspace_id as string;
  await q(`update workspaces set named = true, name = 'Rosewood Bakery' where id = $1`, [ws]);
  const other = (await q(`insert into workspaces (id, name) values (gen_random_uuid(), 'Other') returning id`))[0].id as string;
  await q(`select business_suggest($1, 'website', '[{"kind": "offer", "name": "Secret bikes"}]')`, [other]);
  const status = async (name: string) => (await q(`select status from business_items where workspace_id = $1 and name = $2`, [ws, name]))[0]?.status as string | undefined;
  const say = async (text: string) => page.getByText(text, { exact: true }).first().waitFor({ timeout: PAGE_WAIT_MS });

  await everyView("start", "Map your business", async () => {
    check((await page.getByRole("button", { name: "Import from website" }).count()) === 1, "the first screen has one Import from website");
  });

  // Import, clicked for real. The runner's part is played by its own database calls, in its own order: the quick look says
  // the scan is "done" long before the suggestions are in, and the page has to keep waiting.
  const scans: string[] = [];
  await page.route("**/api/forms/scan", async (r) => {
    scans.push((JSON.parse(r.request().postData() ?? "{}") as { url: string }).url);
    const own = (await q(`select brand_kit_id from workspaces where id = $1`, [ws]))[0].brand_kit_id as string | null;
    const id = (await q(`select brand_scan_start($1, $2, $3, $4, null) as id`, [st.user.id, ws, "https://plainsite.example/", own]))[0].id as string;
    await q(`select brand_kit_quick($1, '{"accent": "#222222"}', null)`, [id]);
    await wait(SETTLE_MS);
    await r.fulfill({ json: { kitId: id, reading: true } });
  });
  const progress = page.getByRole("region", { name: "Import progress" });
  const step = async (name: string, state: string, note: string | null = null) => q(`select brand_read_step((select brand_kit_id from workspaces where id = $1), $2, $3, $4)`, [ws, name, state, note]);
  const finish = async () => {
    for (const s of ["colors", "parts", "assets", "voice"]) await step(s, "done");
  };
  await page.evaluate(() => localStorage.setItem("claritia:theme", "light"));
  await page.setViewportSize({ width: OPEN_WIDTH, height: HEIGHT });
  await open("Map your business");
  await page.getByRole("button", { name: "Import from website" }).click();
  await page.getByRole("dialog").getByRole("textbox").fill("plainsite.example");
  await page.getByRole("dialog").getByRole("button", { name: "Import" }).click();
  await progress.waitFor({ timeout: 1000 });
  check(true, "progress shows within a second of Import, before the server answers");
  await wait(READ_CHECKS_MS);
  check(scans.length === 1 && (await progress.count()) === 1, "progress stays after the quick look says done");
  await inOrder(views, async ({ theme, width }) => {
    await page.evaluate((t) => localStorage.setItem("claritia:theme", t), theme);
    await page.setViewportSize({ width, height: HEIGHT });
    await step("site", "running");
    await open("Importing plainsite.example");
    check((await spills()).length === 0 && errors.length === 0, `an import (${theme}, ${width}px) has no errors and nothing spilling`);
    await shot(`business-import-${theme}-${width}`);
  });
  await page.evaluate(() => localStorage.setItem("claritia:theme", "light"));
  await page.setViewportSize({ width: OPEN_WIDTH, height: HEIGHT });
  await finish();
  await step("site", "failed", "This site doesn't let Claritia read it.");
  await open("Map your business");
  // Again from the page, now with a brand: a site that blocks it, then one with nothing, then one that works.
  const importAgain = async () => {
    await page.getByRole("button", { name: "Import from website" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Import" }).click();
    await progress.waitFor({ timeout: 1000 });
  };
  await importAgain();
  await step("site", "failed", "This site doesn't let Claritia read it.");
  await page.getByText("This site doesn't let Claritia read it.").waitFor({ timeout: PAGE_WAIT_MS });
  check((await progress.count()) === 0, "a site that can't be read says why");
  await importAgain();
  await step("site", "running");
  await step("site", "done");
  await finish();
  await page.getByText("No new suggestions from plainsite.example").waitFor({ timeout: PAGE_WAIT_MS });
  await importAgain();
  await step("site", "running");
  await step("site", "done");
  await q(`select business_suggest($1, 'website', '[{"kind": "offer", "name": "First find"}]')`, [ws]);
  await page.getByText("First find").waitFor({ timeout: PAGE_WAIT_MS });
  check((await progress.count()) === 1, "suggestions show as they come in, with no refresh, while the import runs");
  await shot("business-import-finding-light-1280");
  await finish();
  await page.getByText("1 new suggestion from plainsite.example").waitFor({ timeout: PAGE_WAIT_MS });
  check((await progress.count()) === 0, "the import says what it found when it ends");
  await q(`delete from business_items where workspace_id = $1`, [ws]);

  // What a read of the site leaves.
  const site = "https://rosewoodbakery.example";
  const items = [
    { kind: "offer", name: "Wedding cakes", summary: "Three-tier cakes, designed with the couple and delivered on the day.", url: `${site}/weddings`, quote: "Three-tier wedding cakes, designed with you and delivered on the day" },
    { kind: "offer", name: "Baking classes", summary: "Saturday classes for up to eight people.", url: `${site}/`, quote: "Saturday baking classes for up to eight people" },
    { kind: "audience", name: "Engaged couples", summary: "Couples planning a wedding within a year.", url: `${site}/weddings`, quote: "for couples planning their big day" },
    { kind: "problem", name: "Worry about delivery on the day", summary: "", url: `${site}/weddings`, quote: "Never worry about delivery on the day" },
    { kind: "proof", name: "Over 900 wedding cakes delivered", summary: "", url: `${site}/`, quote: "Over 900 wedding cakes delivered on time" },
  ];
  const links = [
    { kind: "is_for", from: "Wedding cakes", to: "Engaged couples", from_kind: "offer", to_kind: "audience" },
    { kind: "solves", from: "Wedding cakes", to: "Worry about delivery on the day", from_kind: "offer", to_kind: "problem" },
    { kind: "backs_up", from: "Over 900 wedding cakes delivered", to: "Wedding cakes", from_kind: "proof", to_kind: "offer" },
  ];
  await q(`select business_suggest($1, 'website', $2, $3)`, [ws, JSON.stringify(items), JSON.stringify(links)]);

  await everyView("review", "Wedding cakes", async () => {
    check((await page.getByText("Secret bikes").count()) === 0, "another workspace's item doesn't show");
    check((await page.getByRole("tab", { name: /To review/ }).innerText()).includes("5"), "To review counts five");
  });

  await page.evaluate(() => localStorage.setItem("claritia:theme", "light"));
  await page.setViewportSize({ width: OPEN_WIDTH, height: HEIGHT });
  await open("Wedding cakes");
  await page.getByRole("button", { name: "Dismiss Baking classes" }).click();
  await until(async () => (await status("Baking classes")) === "dismissed", PAGE_WAIT_MS, "Dismiss");
  await page.getByRole("tab", { name: /Dismissed/ }).click();
  await page.getByRole("button", { name: "Restore Baking classes" }).click();
  await until(async () => (await status("Baking classes")) === "suggested", PAGE_WAIT_MS, "Restore");
  await page.getByRole("tab", { name: /To review/ }).click();
  await page.getByRole("button", { name: "Confirm Wedding cakes" }).click();
  await until(async () => (await status("Wedding cakes")) === "confirmed", PAGE_WAIT_MS, "Confirm");
  await page.getByRole("button", { name: "Confirm all" }).click();
  await until(async () => (await status("Baking classes")) === "confirmed", PAGE_WAIT_MS, "Confirm all");
  check((await q(`select 1 from business_links where workspace_id = $1 and status = 'confirmed'`, [ws])).length === 3, "confirming the items confirmed their links");
  check(true, "Confirm, Dismiss, Restore and Confirm all work");

  // A new item from the menu, then its description and a connection in the sheet.
  await page.getByRole("button", { name: "New", exact: true }).click();
  await page.getByRole("menuitem", { name: "Offer" }).click();
  await page.getByRole("dialog").getByRole("textbox").fill("Birthday cakes");
  await page.getByRole("dialog").getByRole("button", { name: "Add" }).click();
  const sheet = page.locator("[data-sheet]");
  await sheet.waitFor({ timeout: PAGE_WAIT_MS });
  await sheet.locator("textarea").fill("Made to order in two days.");
  await sheet.getByRole("checkbox", { name: "Engaged couples" }).click();
  await page.waitForTimeout(SETTLE_MS);
  await shot("business-sheet-light-1280");
  await sheet.getByRole("button", { name: "Save" }).click();
  await until(async () => (await q(`select 1 from business_links l join business_items i on i.id = l.from_item where i.workspace_id = $1 and i.name = 'Birthday cakes' and i.summary <> '' and l.status = 'confirmed'`, [ws])).length === 1, PAGE_WAIT_MS, "the new item's connection");
  check(true, "a new item saves with its description and connection");
  await sheet.waitFor({ state: "detached", timeout: PAGE_WAIT_MS });

  // Someone else changes an item while its sheet is open: the save is refused and the sheet stays.
  await page.getByRole("button", { name: "Edit Baking classes" }).click();
  await sheet.waitFor();
  await q(`update business_items set summary = 'Changed elsewhere.' where workspace_id = $1 and name = 'Baking classes'`, [ws]);
  await sheet.getByLabel("Name").fill("Bread classes");
  await sheet.getByRole("button", { name: "Save" }).click();
  await page.getByText(/Someone changed this item/).first().waitFor({ timeout: PAGE_WAIT_MS });
  check((await status("Baking classes")) === "confirmed" && (await sheet.count()) === 1, "a save over someone else's change is refused");
  await page.keyboard.press("Escape");

  await everyView("confirmed", "Birthday cakes");
  await say("Wedding cakes");
  await inOrder(views, async ({ theme, width }) => {
    await page.evaluate((t) => localStorage.setItem("claritia:theme", t), theme);
    await page.setViewportSize({ width, height: HEIGHT });
    await open("Wedding cakes");
    await page.getByText("Wedding cakes", { exact: true }).first().click();
    await sheet.waitFor({ timeout: PAGE_WAIT_MS });
    await page.waitForTimeout(SETTLE_MS);
    const spilled = await spills();
    check(spilled.length === 0 && errors.length === 0, `an open item (${theme}, ${width}px) has no errors and nothing spilling${[...spilled, ...errors].slice(0, SHOWN_SPILLS).join(" | ")}`);
    await shot(`business-item-${theme}-${width}`);
  });

  // What Tia reads, through the same full-access connection the app uses.
  const server = createClient(st.env.SUPABASE_URL!, st.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
  await q(`select business_suggest($1, 'tia', '[{"kind": "goal", "name": "Unconfirmed goal"}]')`, [ws]);
  const [mine, theirs] = [await businessContext(server, ws), await businessContext(server, other)];
  console.log(`\n${mine}\n`);
  check(/Wedding cakes: Three-tier .* \(is for Engaged couples; solves Worry about delivery on the day\)/.test(mine), "Tia reads the confirmed items and how they connect");
  check(!mine.includes("Secret bikes") && !theirs.includes("Wedding cakes"), "Tia never reads another workspace's map");
  check(!mine.includes("Unconfirmed goal"), "Tia isn't given a suggestion as a fact");
  check((await businessMap(server, other)).items.length === 1, "the other workspace has its own map");
  const { error } = await server.from("business_items").update({ status: "confirmed" }).eq("workspace_id", ws).eq("status", "suggested");
  check(/Only a person/.test(error?.message ?? ""), "the server's own connection can't confirm an item");
} catch (e) {
  check(false, `the run finished: ${(e as Error).message}`);
  await shot("business-failed");
} finally {
  await browser.close();
  await db.end();
  stop();
}
console.log(failures.length ? `\n${failures.length} failed` : "\nall passed");
process.exit(failures.length ? 1 : 0);
