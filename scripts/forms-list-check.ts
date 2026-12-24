// Forms (docs/forms-guided.md), in a real browser against the whole app: the local stack and `next dev`, signed in as
// one test user. With no forms the first screen shows its four ways; with forms the list shows each one's answers and
// its own workflow, its tabs count, and a workflow opens from its row; Submissions opens on one funnel; each part of
// Settings is a screen of its own; Share is a page of the form with its places. No page errors and nothing spilling
// out of its box, at 1440px and 1024px, in light and dark.
//   POSTGREST_BIN=… CHROMIUM_PATH=… node scripts/forms-list-check.ts   (SHOTS=dir saves screenshots)

import { spawn, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pg from "pg";
import pw from "playwright-core";
import { importPasted } from "../src/lib/forms/pasteImport.ts";
import { emptyForm, type Form } from "../src/lib/forms/schema.ts";
import { formToPage } from "../src/lib/studio/fromForm.ts";

const failures: string[] = [];
const check = (ok: boolean, what: string) => {
  if (!ok) failures.push(what);
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
};
const POLL_MS = 500;
const STACK_WAIT_MS = 240_000;
const DEV_WAIT_MS = 300_000;
const PAGE_WAIT_MS = 90_000;
const SETTLE_MS = 3000;
const CLICK_MS = 800;
const OPEN_WIDTH = 1440;
const FOLDED_WIDTH = 1024;
const HEIGHT = 900;
const SNIPPET = 40;
const SHOWN_SPILLS = 3;
const STACK_PORT_BASE = 55200;
const APP_PORT_BASE = 4200;
const PORT_SPREAD = 400;
/** Days of numbers seeded, and the day the trend lines turn. */
const SEEDED_DAYS = 30;
const HALF = 15;
/** Views a day: Demo grows, Newsletter falls. */
const DEMO_VIEWS = 20;
const DEMO_GROWTH = 2;
const NEWS_VIEWS = 90;
const NEWS_FALL = 3;
const STARTS_SHARE = 2;
/** Fills: Demo every other day, Newsletter every third day. */
const DEMO_EVERY = 2;
const NEWS_EVERY = 3;
/** Visits that started Demo, in tenths: how many stopped on page 1 and on page 2; how long each took. */
const VISITS = 700;
const TENTHS = 10;
const STOP_FIRST = 6;
const STOP_SECOND = 9;
const PAGES = 3;
const SENT_EVERY = 3;
const SECONDS_EACH = 37;
const SECONDS_SPREAD = 300;
/** The tabs that show one form each. */
const ONE = 1;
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
const SECRET = "forms-list-check-secrets-key-long-12345";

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

const stack = spawn(process.execPath, ["scripts/local-stack.mjs"], { env: { ...process.env, LOCAL_OUT: out, LOCAL_PORT: String(port), LOCAL_DB: `claritia_formslist_${process.pid}`, PGOPTIONS: "-c client_min_messages=warning" }, stdio: ["ignore", "ignore", "inherit"], detached: true });
kids.push(stack);
await until(async () => existsSync(out), STACK_WAIT_MS, "the local stack");
const st = JSON.parse(readFileSync(out, "utf8")) as { env: Record<string, string>; pg: string; session: { access_token: string }; storageKey: string; user: { id: string } };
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
/** No button or text runs past the right edge of its card or dialog. A box that scrolls sideways on its own is fine. */
const spills = () =>
  page.evaluate(() =>
    [...document.querySelectorAll("main button, main a, main h1, main h2, main h3, main span, main label, aside button, aside span, [role=dialog] button, [role=dialog] span")]
      .filter((el) => {
        if (el.closest(".overflow-x-auto")) return false;
        const r = el.getBoundingClientRect();
        const box = el.closest("section, [role=dialog], [class*=rounded]")?.getBoundingClientRect();
        return r.width > 0 && box && r.right > box.right + 1;
      })
      .map((el) => (el.textContent ?? "").slice(0, SNIPPET)),
  );
const open = async (where: string, waitFor: string) => {
  errors.length = 0;
  await page.goto(`${base}${where}`);
  await page.getByText(waitFor).first().waitFor({ timeout: PAGE_WAIT_MS });
  await page.waitForTimeout(SETTLE_MS);
};
const views = ["light", "dark"].flatMap((theme) => [OPEN_WIDTH, FOLDED_WIDTH].map((width) => ({ theme, width })));
/** Opens `path` at every width and theme, checks it, and saves a picture named `name`. */
const everyView = (name: string, path: string, waitFor: string, also: () => Promise<void> = async () => {}) =>
  inOrder(views, async ({ theme, width }) => {
    await page.evaluate((t) => localStorage.setItem("claritia:theme", t), theme);
    await page.setViewportSize({ width, height: HEIGHT });
    const where = `${name} (${theme}, ${width}px)`;
    if (!(await tried(() => open(path, waitFor), `${where} opens`))) return void (await shot(`${name}-${theme}-${width}-failed`));
    await also();
    check(errors.length === 0, `${where} has no page errors${errors.length ? `: ${errors[0]}` : ""}`);
    const spilled = await spills();
    check(spilled.length === 0, `${where} has nothing spilling${spilled.length ? `: ${spilled.slice(0, SHOWN_SPILLS).join(" | ")}` : ""}`);
    await shot(`${name}-${theme}-${width}`);
  });
const count = (text: string) => page.getByText(text).count();

try {
  await page.goto(`${base}/`);
  await until(async () => (await q(`select 1 from workspace_members where user_id = $1`, [st.user.id])).length > 0, PAGE_WAIT_MS, "the workspace");
  const ws = (await q(`select workspace_id from workspace_members where user_id = $1`, [st.user.id]))[0].workspace_id as string;
  await q(`update workspaces set named = true, name = 'Acme', booking_slug = 'acme' where id = $1`, [ws]);

  // No forms yet: the first screen with its four ways.
  await everyView("start", "/forms", "Create your first form", async () => {
    check((await page.locator("[data-first-ways] button, [data-first-ways] a").count()) >= PAGES + 1, "the first screen shows four ways");
    check((await count("Design from your own AI")) > 0 && (await count("Create with Tia")) > 0 && (await count("Start blank")) === 0, "the first screen names its ways");
  });

  // Forms made the way Form Studio saves them, then published.
  const api = async (path: string, body: object) => {
    const r = await fetch(`${base}${path}`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${st.session.access_token}` }, body: JSON.stringify({ workspaceId: ws, ...body }) });
    const j = (await r.json()) as { formId?: string; error?: string };
    if (!r.ok) throw new Error(`${path}: ${j.error ?? r.status}`);
    return j;
  };
  const save = async (name: string, page: { html: string; css: string }, live: boolean) => {
    const { formId } = await api("/api/studio", { mode: "save", name, html: page.html, css: page.css, brand: "", after: { kind: "thanks" } });
    if (live) await api("/api/forms/publish", { id: formId });
    return formId as string;
  };
  const make = (name: string, text: string, live = true) => save(name, importPasted(text), live);
  // Demo has three pages, made the way Form Studio turns an older form into its page.
  const steps = [
    { id: "s1", title: "Your details", fields: [{ id: "a", key: "name", type: "text", label: "Name" }, { id: "b", key: "email", type: "email", label: "Work email", required: true }] },
    { id: "s2", title: "Your company", fields: [{ id: "c", key: "company", type: "text", label: "Company" }, { id: "d", key: "size", type: "choice", label: "Team size", options: [{ id: "o1", label: "1 to 10" }, { id: "o2", label: "11 to 50" }] }] },
    { id: "s3", title: "Other", fields: [{ id: "e", key: "note", type: "textarea", label: "What do you want to see?" }] },
  ];
  const demo = await save("Demo request", formToPage({ ...emptyForm(), title: "Demo request", steps } as unknown as Form), true);
  const news = await make("Newsletter sign-up", "Email");
  const webinar = await make("Webinar registration", "Name\nEmail");
  const partner = await make("Partner application", "Name\nEmail\nWebsite");
  await make("Event feedback", "Name\nHow was it?", false);
  await q(`update forms set status = 'paused' where id = $1`, [partner]);

  // Thirty days of numbers: Demo grows, the newsletter falls.
  const days = Array.from({ length: SEEDED_DAYS }, (_, i) => i);
  await inOrder(days, async (ago) => {
    const demoViews = DEMO_VIEWS + (SEEDED_DAYS - ago) * DEMO_GROWTH;
    const newsViews = Math.max(1, NEWS_VIEWS - (SEEDED_DAYS - ago) * NEWS_FALL);
    await q(
      `insert into form_daily (form_id, workspace_id, day, views, starts) values ($1, $3, (now() at time zone 'UTC')::date - $4::int, $5, $6), ($2, $3, (now() at time zone 'UTC')::date - $4::int, $7, $8)`,
      [demo, news, ws, ago, demoViews, Math.round(demoViews / STARTS_SHARE), newsViews, Math.round(newsViews / STARTS_SHARE)],
    );
  });
  const fill = async (form: string, ago: number, hidden: Record<string, string>) =>
    (
      await q(`insert into submissions (workspace_id, form_id, form_version, idem_key, hidden, "values", created_at) values ($1, $2, 1, $3, $4, $5, now() - make_interval(days => $6)) returning id`, [
        ws,
        form,
        randomUUID(),
        JSON.stringify(hidden),
        JSON.stringify({ email: `p${ago}-${randomUUID()}@acme.io` }),
        ago,
      ])
    )[0].id as string;
  const demoWays: Record<string, string>[] = [
    { page: "https://www.acme.io/pricing?utm_source=ads", channel: "inline" },
    { page: "https://acme.io/blog/booking", channel: "popup" },
    { channel: "link" },
    { channel: "email" },
  ];
  const demoFills = days.filter((d) => d % DEMO_EVERY === 0);
  await inOrder(demoFills, async (ago) => void (await fill(demo, ago, demoWays[(ago / DEMO_EVERY) % demoWays.length]!)));
  await inOrder(
    days.filter((d) => d % NEWS_EVERY === 0 && d > HALF),
    async (ago) => void (await fill(news, ago, { page: "https://acme.io/blog", channel: "slider" })),
  );
  // Visits that started Demo: most stop on the first page, some on the second, the rest reach the third.
  await q(
    `insert into form_field_sessions (form_id, workspace_id, vid, version, started_at, at, day, step, sent)
     select $1, $2, gen_random_uuid()::text, 1, now() - make_interval(secs => $3 + (i % $4)), now(), (now() at time zone 'UTC')::date - (i % $5),
       case when i % $6 < $7 then 0 when i % $6 < $8 then 1 else 2 end, i % $6 >= $8 and i % $9 = 0
     from generate_series(1, $10) i`,
    [demo, ws, SECONDS_EACH, SECONDS_SPREAD, SEEDED_DAYS, TENTHS, STOP_FIRST, STOP_SECOND, SENT_EVERY, VISITS],
  );
  // The webinar form lives on a landing page.
  const doc = JSON.stringify({ v: 1, blocks: [{ id: "h1", type: "hero", heading: "Live: booking that books itself", line: "", button: "", link: "" }, { id: "f1", type: "form", heading: "Save your seat", line: "", formId: webinar }] });
  const lp = (await q(`insert into landing_pages (workspace_id, name, slug, doc, published, status, published_at) values ($1, 'Webinar: January', 'webinar-jan', $2::jsonb, $2::jsonb, 'live', now()) returning id`, [ws, doc]))[0].id as string;
  const signup = await fill(webinar, 1, { page: `${base}/l/webinar-jan`, channel: "inline" });
  await q(`insert into landing_page_signups (page_id, submission_id) values ($1, $2) on conflict do nothing`, [lp, signup]);

  // The list: tabs with counts, where each form lives and its trend; no strip of numbers over it.
  await everyView("list", "/forms", "Demo request", async () => {
    check((await count("Meetings booked")) === 0, "the list opens on its table, with no strip of numbers");
    check((await page.locator("[data-form-row]").count()) === PAGES + 2, "the list shows every form");
    const flows = (await page.locator("[data-form-flow]").allTextContents()).join(" | ");
    check((await page.locator("[data-form-flow]").count()) === PAGES + 2 && flows.includes("2 emails"), `every form has its own workflow in the list (${flows})`);
    check((await page.locator("[data-form-row='Event feedback'] [data-form-flow]").textContent())!.includes("Activates on publish"), "a draft's workflow starts when it's published");
    check((await page.locator("[data-spark], [data-lives]").count()) === 0, "the list has no trend lines");
  });
  // The tabs filter.
  await page.evaluate(() => localStorage.setItem("claritia:theme", "light"));
  await page.setViewportSize({ width: OPEN_WIDTH, height: HEIGHT });
  if (await tried(() => open("/forms", "Demo request"), "the list opens for its tabs")) {
    await page.getByRole("tab", { name: "Drafts" }).first().click();
    await page.waitForTimeout(CLICK_MS);
    check((await page.locator("[data-form-row]").count()) === ONE && (await count("Event feedback")) > 0, "Drafts shows the one draft");
    await page.getByRole("tab", { name: "Paused" }).first().click();
    await page.waitForTimeout(CLICK_MS);
    check((await page.locator("[data-form-row]").count()) === ONE && (await count("Partner application")) > 0, "Paused shows the one paused form");
    await page.getByRole("tab", { name: "All" }).first().click();
    await page.getByPlaceholder("Search").first().fill("webinar");
    await page.waitForTimeout(CLICK_MS);
    check((await page.locator("[data-form-row]").count()) === ONE, "search finds one form");
  }

  // The row's workflow opens in Workflows, on this form's own steps.
  if (await tried(() => open("/forms", "Demo request"), "the list opens for its workflows")) {
    await page.locator("[data-form-row='Demo request'] [data-form-flow]").click();
    await page.waitForURL(/\/emails\/automations\/[0-9a-f-]{36}/, { timeout: PAGE_WAIT_MS });
    check(true, "a form's workflow opens from the list");
  }
  const flow = (await q(`select id from workflows where form_id = $1`, [demo]))[0].id as string;
  await everyView("workflow", `/emails/automations/${flow}?from=form`, "Demo request");
  await everyView("workflows", "/emails/automations", "Demo request");

  // Submissions: one funnel, then the answers.
  await everyView("results", `/forms/${demo}?tab=submissions`, "Conversion funnel", async () => {
    const funnel = await page.locator("[data-funnel-step]").evaluateAll((xs) => xs.map((x) => x.getAttribute("data-funnel-step")));
    check(funnel.length === PAGES + 2 && funnel[0] === "Viewed" && funnel.at(-1) === "Submitted", `Submissions opens on one funnel with each page (${funnel.join(", ")})`);
    check((await count("Time to finish")) + (await count("Ask Tia why")) + (await page.locator("[data-results-card]").count()) === 0, "and no other numbers");
  });
  await everyView("settings", `/forms/${demo}?tab=settings`, "Availability", async () => {
    check((await page.locator("[data-part]").count()) === ONE, "Settings shows one part at a time");
  });

  // Share: a page of the form, by where people will see it.
  await everyView("share", `/forms/${demo}?share=1`, "Copy link", async () => {
    check((await page.locator("[data-share-link]").count()) > 0, "Share opens on the link");
    check((await page.locator("[data-way]").count()) === 4, "Share lists four places");
  });
  await inOrder(["light", "dark"], async (theme) => {
    await page.evaluate((t) => localStorage.setItem("claritia:theme", t), theme);
    await page.setViewportSize({ width: OPEN_WIDTH, height: HEIGHT });
    if (!(await tried(() => open(`/forms/${webinar}?share=1`, "Copy link"), `Share opens (${theme})`))) return;
    const share = page.locator("[data-share-page]");
    await share.locator("[data-way=site]").click();
    await page.waitForTimeout(CLICK_MS);
    check((await share.locator("[data-embed-code]").count()) > 0, `In a page shows its code (${theme})`);
    check((await share.locator("[data-live-on]").count()) > 0, `In a page says where the form is live (${theme})`);
    await shot(`share-site-${theme}-1440`);
    await share.locator("[data-way=popup]").click();
    await page.waitForTimeout(CLICK_MS);
    check((await share.getByText("Display mode").count()) > 0, `Popup shows its choices (${theme})`);
    await shot(`share-popup-${theme}-1440`);
    await share.locator("[data-way=link]").click();
    await page.waitForTimeout(CLICK_MS);
    await shot(`share-link-${theme}-1440`);
    await share.getByRole("button", { name: "More options" }).click();
    await page.getByRole("menuitem", { name: /^Landing page/ }).click();
    await page.waitForTimeout(CLICK_MS);
    check((await share.locator("[data-landing-page]").getByText("Webinar: January").count()) > 0, `Landing page lists the page that holds the form (${theme})`);
    check((await share.getByRole("button", { name: "New page" }).count()) > 0, `Landing page offers New page (${theme})`);
    await shot(`share-pages-${theme}-1440`);
    check(errors.length === 0, `the Share page has no page errors (${theme})${errors.length ? `: ${errors[0]}` : ""}`);
    const spilled = await spills();
    check(spilled.length === 0, `the Share page has nothing spilling (${theme})${spilled.length ? `: ${spilled.slice(0, SHOWN_SPILLS).join(" | ")}` : ""}`);
  });
} catch (e) {
  check(false, `the run finished: ${(e as Error).message}`);
} finally {
  await browser.close();
  await db.end();
  stop();
}
console.log(failures.length ? `\n${failures.length} failed` : "\nall passed");
process.exit(failures.length ? 1 : 0);
