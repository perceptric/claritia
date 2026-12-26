// Room for Tia (docs/tia-everywhere.md), in a real browser against the whole app: the local stack and `next dev`, signed
// in as one test user, with social-check's stand-in for the social service. Every page with her box, at five window
// sizes, with it folded, full of words and open: nothing on the page sits under her. Then the Inbox's reply box, a
// note at the bottom, a sheet docked beside the page, and ⌘K's Ask Tia.
//   POSTGREST_BIN=… CHROMIUM_PATH=… node scripts/tia-room-check.ts   (SHOTS=dir saves screenshots)

import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pg from "pg";
import pw, { type Page } from "playwright-core";
import { seal } from "../src/lib/seal.ts";
import { standIn } from "./social/standin.ts";

const failures: string[] = [];
const check = (ok: boolean, what: string) => {
  if (!ok) failures.push(what);
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
};
const POLL_MS = 100;
const STACK_WAIT_MS = 240_000;
const WAIT_MS = 45_000;
const ACT_MS = 10_000;
const SETTLE_MS = 900;
const QUICK_MS = 350;
const SHOTS = process.env.SHOTS;
const SECRET = "tia-room-check-secrets-key-long-1234567";
const PORT_SPREAD = 400;
const port = 56_400 + (process.pid % PORT_SPREAD);
const appPort = 5_600 + (process.pid % PORT_SPREAD) * 2;
const base = `http://localhost:${appPort}`;

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const until = async (fn: () => Promise<boolean> | boolean, ms: number, what: string): Promise<void> => {
  const end = Date.now() + ms;
  for (;;) {
    if (await Promise.resolve().then(fn).catch(() => false)) return;
    if (Date.now() > end) throw new Error(`Timed out: ${what}`);
    await wait(POLL_MS);
  }
};

const kids: ChildProcess[] = [];
process.on("exit", () => {
  for (const k of kids)
    try {
      if (k.pid) process.kill(-k.pid, "SIGTERM");
    } catch {}
});
const out = join(tmpdir(), `claritia-tia-room-${process.pid}.json`);
kids.push(spawn(process.execPath, ["scripts/local-stack.mjs"], { env: { ...process.env, LOCAL_OUT: out, LOCAL_PORT: String(port), LOCAL_DB: `claritia_tia_room_${process.pid}`, PGOPTIONS: "-c client_min_messages=warning" }, stdio: ["ignore", "ignore", "inherit"], detached: true }));
await until(() => existsSync(out), STACK_WAIT_MS, "the local stack");
const st = JSON.parse(readFileSync(out, "utf8")) as { env: Record<string, string>; pg: string; session: object; storageKey: string; user: { id: string } };
rmSync(out, { force: true });
const { state, server } = standIn({ port: appPort + 1, base });
kids.push(spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev", "-p", String(appPort)], { env: { ...process.env, ...st.env, SECRETS_KEY: SECRET, APP_URL: base, CAPYBAROAR_URL: `http://localhost:${appPort + 1}`, CAPYBAROAR_PARTNER_KEY: "cb_partner_test", NEXT_TELEMETRY_DISABLED: "1" }, stdio: ["ignore", "ignore", "inherit"], detached: true }));
await until(async () => (await fetch(`${base}/social`)).ok, STACK_WAIT_MS, "next dev");

const db = new pg.Client({ connectionString: st.pg });
await db.connect();
const q = async (sql: string, p: unknown[] = []) => (await db.query(sql, p)).rows;
const browser = await pw.chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
type Tab = { page: Page; errors: string[] };
const tab = async (width: number, height: number): Promise<Tab> => {
  const page = await (await browser.newContext({ viewport: { width, height }, reducedMotion: "reduce" })).newPage();
  page.setDefaultTimeout(ACT_MS);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(([k, v]) => localStorage.setItem(k!, v!), [st.storageKey, JSON.stringify(st.session)]);
  // A question is asked, and never answered: no model is called.
  await page.route("**/api/agent**", (r) => (r.request().method() === "POST" ? r.abort() : r.continue()));
  return { page, errors };
};
const shot = async (page: Page, name: string) => (SHOTS ? void (await page.screenshot({ path: join(SHOTS, `${name}.png`) })) : undefined);

/** What sits under Tia's box or her open chat, by name: every button, field, picture and line of words in the page. */
const under = () => {
  const seen = (el: Element) => {
    const r = el.getBoundingClientRect();
    let [l, t, right, b] = [r.left, r.top, r.right, r.bottom];
    // Only the part its scrolling boxes show.
    for (let p = el.parentElement; p; p = p.parentElement) {
      const c = getComputedStyle(p);
      if (c.overflowX === "visible" && c.overflowY === "visible") continue;
      const q = p.getBoundingClientRect();
      [l, t, right, b] = [Math.max(l, q.left), Math.max(t, q.top), Math.min(right, q.right), Math.min(b, q.bottom)];
    }
    return [l, t, right, b] as const;
  };
  const hers = [...document.querySelectorAll("[data-tia-foot] form, [data-tia-side]")].filter((e) => e.getBoundingClientRect().width > 0);
  const hit = hers.flatMap((f) => {
    const a = f.getBoundingClientRect();
    return [...document.querySelectorAll("main button, main a, main input, main textarea, main img, main h1, main h2, main h3, main p, main span, main td")]
      .filter((el) => {
        if (f.contains(el) || el.contains(f) || el.closest("[aria-hidden=true], .sr-only")) return false;
        if (!el.matches("button, a, input, textarea, img") && (el.children.length || !el.textContent?.trim())) return false;
        if (getComputedStyle(el).visibility === "hidden") return false;
        const [l, t, right, b] = seen(el);
        return right - l > 1 && b - t > 1 && Math.min(right, a.right) - Math.max(l, a.left) > 3 && Math.min(b, a.bottom) - Math.max(t, a.top) > 3;
      })
      .map((el) => (el.getAttribute("aria-label") || el.textContent?.trim() || el.tagName).slice(0, 30));
  });
  const wide = document.documentElement.scrollWidth > window.innerWidth + 1 ? ["the page scrolls sideways"] : [];
  return { shown: hers.length, hit: [...new Set(hit), ...wide].slice(0, 4) };
};
const clear = async (page: Page, where: string, shown = 1) => {
  const r = await page.evaluate(under);
  check(r.shown === shown && r.hit.length === 0, `${where}${r.shown === shown ? "" : ` (${r.shown} of Tia, not ${shown})`}${r.hit.length ? `: covers ${r.hit.join(" | ")}` : ""}`);
};
const askWithKeys = async (page: Page) => {
  await page.keyboard.press("Control+k");
  await page.waitForTimeout(QUICK_MS);
  await page.keyboard.type("Ask Tia");
  await page.waitForTimeout(QUICK_MS);
  await page.keyboard.press("Enter");
  await page.waitForTimeout(QUICK_MS);
};
const part = async (name: string, width: number, height: number, fn: (page: Page) => Promise<void>) => {
  const { page, errors } = await tab(width, height);
  try {
    await fn(page);
    check(errors.length === 0, `${name} has no page errors${errors.length ? `: ${errors[0]}` : ""}`);
  } catch (e) {
    check(false, `${name} ran: ${(e as Error).message.split("\n").slice(0, 3).join(" ")}`);
    await shot(page, `failed-${name}`);
  } finally {
    await page.context().close();
  }
};

try {
  const first = await tab(1440, 900);
  await first.page.goto(base);
  await until(async () => (await q(`select 1 from workspace_members where user_id = $1`, [st.user.id])).length > 0, WAIT_MS, "the workspace");
  await first.page.context().close();
  const ws = (await q(`select workspace_id from workspace_members where user_id = $1`, [st.user.id]))[0].workspace_id as string;
  await q(`update workspaces set named = true, name = 'Osprey Quay' where id = $1`, [ws]);
  const src = (await q(`insert into sources (workspace_id, kind, name, status) values ($1, 'capybaroar', 'Social accounts', 'active') returning id`, [ws]))[0].id as string;
  await q(`insert into source_secrets (source_id, sealed) values ($1, $2)`, [src, seal(JSON.stringify({ type: "key", values: { api_key: "cbr_brand_test", brand_id: "brand_1" } }), SECRET)]);
  const plan = (await q(`insert into campaign_plans (workspace_id, name, status, tag, made_by) values ($1, 'Winter weddings', 'planning', 'winter-weddings', 'person') returning id`, [ws]))[0].id as string;
  await q(`insert into campaign_tasks (workspace_id, plan_id, text) values ($1, $2, 'Book the photographer')`, [ws, plan]);
  // Enough rows that a list runs under the foot of the window.
  await q(`insert into forms (workspace_id, name, status, version) select $1, 'Book a visit ' || n, 'live', 1 from generate_series(1, 25) n`, [ws]);

  const PAGES = ["/social/inbox", "/social", "/social/posts", "/social/review", "/social/analytics", "/social/accounts", `/social/post/${state.posts[0]!.id}`, "/forms", "/emails/automations", "/emails/transactional", "/emails/analytics", "/emails/domains", "/emails/audiences", "/identity", "/blog", "/templates", "/apps", "/settings", "/skills", "/campaigns", `/campaigns/${plan}`, "/pages"];
  const LONG = "Write a friendly reply to everyone who asked about dates this week, and mention the winter offer.\n".repeat(6);
  // Compile each kind of page once, so the windows below don't wait on one another's first load.
  await part("the first load", 1440, 900, async (page) => {
    for (const path of PAGES) {
      await page.goto(`${base}${path}`);
      await page.locator("main :is(header, h1, h2)").first().waitFor({ timeout: WAIT_MS });
    }
  });
  const sweep = (width: number, height: number) =>
    part(`${width}x${height}`, width, height, async (page) => {
      for (const path of PAGES) {
        const where = `${path.replace(plan, "one")} at ${width}x${height}`;
        await page.goto(`${base}${path}`);
        await page.locator("main :is(header, h1, h2)").first().waitFor({ timeout: WAIT_MS });
        await page.waitForTimeout(SETTLE_MS);
        const box = page.locator("[data-tia-foot] textarea:visible");
        // The Inbox's open conversation has the foot; on a phone it starts on the list, with her box.
        if (await box.count()) {
          await clear(page, `${where}, folded`);
          await box.fill(LONG);
          await page.waitForTimeout(QUICK_MS);
          await clear(page, `${where}, with a long question`);
          await box.fill("Hello");
          await box.press("Enter");
        } else {
          check(path === "/social/inbox", `${where} has her box`);
          await page.getByRole("button", { name: "Ask Tia", exact: true }).click();
        }
        await page.waitForTimeout(QUICK_MS);
        await clear(page, `${where}, open`);
        await shot(page, `${path.slice(1).replaceAll("/", "-")}-${width}x${height}`);
      }
    });
  await Promise.all([[1440, 900], [1440, 620], [1100, 760], [820, 1000], [390, 760]].map(([w, h]) => sweep(w!, h!)));

  await Promise.all([
    part("the Inbox's reply", 1100, 760, async (page) => {
      await page.goto(`${base}/social/inbox`);
      const reply = page.getByLabel("Reply", { exact: true });
      await reply.fill("Yes, three dates in June.");
      await page.getByRole("button", { name: "Ask Tia", exact: true }).click();
      await page.waitForTimeout(QUICK_MS);
      check((await reply.inputValue()) === "Yes, three dates in June.", "a reply half written stays when Tia opens beside it");
      await page.keyboard.press("Escape");
      await askWithKeys(page);
      check((await page.locator("[data-tia-side]").count()) === 1, "⌘K's Ask Tia opens Social's own Tia, not a second one");
    }),
    part("a note", 1440, 760, async (page) => {
      await page.goto(`${base}/social/inbox`);
      await page.getByLabel("Reply", { exact: true }).waitFor();
      await page.getByRole("button", { name: "Done", exact: true }).last().click();
      const note = (await page.getByRole("status").filter({ hasText: "Marked done" }).boundingBox())!;
      const foot = (await page.locator("[data-reply] [data-foot]").boundingBox())!;
      check(note.y + note.height <= foot.y + 1, "a note sits above the reply box");
      await page.getByRole("button", { name: "Undo" }).click();
    }),
    part("a sheet", 1440, 800, async (page) => {
      await page.goto(`${base}/campaigns/${plan}/tasks`);
      const task = page.locator("main").getByText("Book the photographer").first();
      await task.waitFor();
      await askWithKeys(page);
      await clear(page, "a campaign's Tasks, open");
      await task.click();
      await page.waitForTimeout(SETTLE_MS);
      check((await page.locator("[data-tia-side]").count()) === 0 && (await task.isVisible()), "a sheet that takes her room folds her, and the page stays in view");
      await clear(page, "a campaign's Tasks beside a sheet");
      await askWithKeys(page);
      check((await page.locator("[data-tia-side='over']").count()) === 1 && (await page.locator("[data-sheet]").isVisible()), "asked again, she opens beside the sheet");
    }),
    part("the Chat page", 1440, 800, async (page) => {
      await page.goto(`${base}/chat`);
      await page.locator("main textarea").first().waitFor();
      await askWithKeys(page);
      check((await page.locator("[data-tia-side]").count()) === 0 && (await page.evaluate(() => document.activeElement?.getAttribute("aria-label"))) === "Ask Tia", "on Chat, ⌘K's Ask Tia goes to the chat's own box");
    }),
  ]);
} catch (e) {
  check(false, `the check ran: ${(e as Error).message}`);
} finally {
  await browser.close();
  await db.end();
  server.close();
}
console.log(failures.length ? `\n${failures.length} failed` : "\nAll good");
process.exit(failures.length ? 1 : 0);
