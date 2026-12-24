// Landing pages on your own site (213, docs/landing-sites-plan.md), in a real browser against the whole app: the local
// stack and `next dev`, signed in as one test user. With no pages the first screen shows its four ways; with pages the
// list shows where each one is live; Publish opens its dialog of three choices; Publishing shows its three ways and
// each of its sheets (custom domain, website integration, an embed, the developer step) opens.
// No page errors and nothing spilling out of its box, at 1440px and 1024px, in light and dark. A live page's plain
// copy opens with its stylesheet and only absolute addresses.
//   POSTGREST_BIN=… CHROMIUM_PATH=… node scripts/landing-sites-check.ts   (SHOTS=dir saves screenshots)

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
const REGISTRAR_WAIT_MS = 10_000;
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
const SECRET = "landing-sites-check-secrets-key-long-1234";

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

const stack = spawn(process.execPath, ["scripts/local-stack.mjs"], { env: { ...process.env, LOCAL_OUT: out, LOCAL_PORT: String(port), LOCAL_DB: `claritia_sites_${process.pid}`, PGOPTIONS: "-c client_min_messages=warning" }, stdio: ["ignore", "ignore", "inherit"], detached: true });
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
const open = async (where: string, waitFor: string) => {
  errors.length = 0;
  await page.goto(`${base}${where}`);
  await page.getByText(waitFor).first().waitFor({ timeout: PAGE_WAIT_MS });
  await page.waitForTimeout(SETTLE_MS);
};
const views = ["light", "dark"].flatMap((theme) => [OPEN_WIDTH, FOLDED_WIDTH].map((width) => ({ theme, width })));
/** Opens Audiences at every width and theme, checks it, and saves a picture named `name`. */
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

try {
  await page.goto(`${base}/`);
  await until(async () => (await q(`select 1 from workspace_members where user_id = $1`, [st.user.id])).length > 0, PAGE_WAIT_MS, "the workspace");
  const ws = (await q(`select workspace_id from workspace_members where user_id = $1`, [st.user.id]))[0].workspace_id as string;
  await q(`update workspaces set named = true, name = 'Acme', booking_slug = 'acme' where id = $1`, [ws]);

  // No pages yet: the first screen with its four ways.
  await everyView("start", "/pages", "Create your first page");

  // Pages that live in different places.
  const doc = (heading: string) => JSON.stringify({ v: 1, blocks: [{ id: "h1", type: "hero", heading, line: "Join teams who fill their calendar with the right people.", button: "Get started", link: "" }] });
  const pages: [string, string, string, string | null][] = [
    ["Webinar: booking that books itself", "webinar-jan", "domain", "go.acme.io/webinar-jan"],
    ["Free scheduling audit", "audit-check", "path", "acme.io/audit"],
    ["Partner program", "partners-check", "wordpress", "acme.io/partners"],
    ["Pricing calculator", "pricing-check", "embed", "acme.io/pricing"],
  ];
  await inOrder(pages, async ([name, slug, target, url]) => {
    await q(
      `insert into landing_pages (workspace_id, name, slug, doc, published, status, published_at, target, target_url) values ($1, $2, $3, $4::jsonb, $4::jsonb, 'live', now(), $5, $6)`,
      [ws, name, slug, doc(name), target, url],
    );
  });
  const draft = (await q(`insert into landing_pages (workspace_id, name, slug, doc) values ($1, 'Spring launch', 'spring-check', $2::jsonb) returning id`, [ws, doc("Spring is when teams book more")]))[0].id as string;

  await everyView("list", "/pages", "Free scheduling audit", async () => {
    check((await page.getByText("Embedded on").count()) > 0, "the list has a Live on column");
    check((await page.getByText("acme.io/audit").count()) > 0, "the list shows where a page lives");
  });
  await everyView("sites", "/pages/sites", "Website integration", async () => {
    check((await page.getByText("Claritia domain").count()) > 0 && (await page.getByText("Custom domain").count()) > 0, "Publishing shows its three ways");
    check((await page.getByText("Pages are published at").count()) > 0, "Publishing says where pages are live");
  });

  // Each sheet, in light and dark: its picture, no page errors and nothing spilling.
  const sheets: [string, string, string, (() => Promise<void>)?][] = [
    ["sheet-domain", "/pages/sites?card=domain", "Connect custom domain", async () => void (await page.getByPlaceholder("go.acme.com").fill("go.namecheap.com"))],
    ["sheet-integration", "/pages/sites?card=integration", "Choose your website platform", async () => (await page.getByRole("button", { name: "Select your website platform" }).click(), void (await page.getByRole("option", { name: /Webflow/ }).click()))],
    ["sheet-embed", "/pages/sites?card=integration", "Choose your website platform", async () => {
      await page.getByRole("button", { name: "Select your website platform" }).click();
      await page.getByRole("option", { name: /Framer/ }).click();
      await page.getByRole("button", { name: "Continue with Framer" }).click();
    }],
    ["sheet-wordpress", "/pages/sites?card=builders&connect=wordpress", "Application Password"],
    ["sheet-developer", "/pages/sites?card=path", "Send setup instructions to your developer"],
  ];
  await inOrder(["light", "dark"], async (theme) => {
    await page.evaluate((t) => localStorage.setItem("claritia:theme", t), theme);
    await page.setViewportSize({ width: OPEN_WIDTH, height: HEIGHT });
    await inOrder(sheets, async ([name, path, waitFor, act]) => {
      if (!(await tried(() => open(path, waitFor), `${name} opens (${theme})`))) return void (await shot(`${name}-${theme}-failed`));
      if (act) await tried(act, `${name} works (${theme})`);
      await page.waitForTimeout(SETTLE_MS);
      // The registrar lookup goes out to rdap.org: wait for it, and note (not fail) when it can't be reached.
      if (name === "sheet-domain") {
        let shown = "shown";
        try {
          await page.getByText("Registered with").waitFor({ timeout: REGISTRAR_WAIT_MS });
        } catch {
          shown = "not shown (rdap.org didn't respond)";
        }
        console.log(`note the registrar row is ${shown} (${theme})`);
      }
      check(errors.length === 0, `${name} has no page errors (${theme})${errors.length ? `: ${errors[0]}` : ""}`);
      const spilled = await spills();
      check(spilled.length === 0, `${name} has nothing spilling (${theme})${spilled.length ? `: ${spilled.slice(0, SHOWN_SPILLS).join(" | ")}` : ""}`);
      await shot(`${name}-${theme}`);
    });
  });

  // Publish opens its page with three choices.
  await page.evaluate(() => localStorage.setItem("claritia:theme", "light"));
  await page.setViewportSize({ width: OPEN_WIDTH, height: HEIGHT });
  await inOrder(["light", "dark"], async (theme) => {
    await page.evaluate((t) => localStorage.setItem("claritia:theme", t), theme);
    if (!(await tried(() => open(`/pages/${draft}`, "Spring is when teams book more"), `the editor opens (${theme})`))) return;
    await page.getByRole("button", { name: "Publish", exact: true }).first().click();
    await page.waitForTimeout(SETTLE_MS);
    check((await page.getByText("Custom domain").count()) > 0 && (await page.getByText("Website integration").count()) > 0, `Publish shows its choices (${theme})`);
    check(errors.length === 0, `the Publish page has no page errors (${theme})${errors.length ? `: ${errors[0]}` : ""}`);
    await shot(`publish-${theme}-1440`);
    if (await tried(() => page.getByRole("radio", { name: "Website integration" }).click(), `Website integration can be selected (${theme})`)) {
      await page.waitForTimeout(SETTLE_MS);
      check((await page.getByText("Embed code").count()) > 0, `Website integration shows its ways (${theme})`);
      await shot(`publish-site-${theme}-1440`);
    }
  });

  // A live page's plain copy: a whole document, its stylesheet, and no address that starts with "/".
  const html = await (await fetch(`${base}/l/audit-check/html`)).text();
  check(html.includes("<!doctype html") || html.includes("<!DOCTYPE html"), "the plain copy is a whole page");
  check(html.includes('name="claritia-page"'), "the plain copy carries the page's mark");
  // The stylesheet's address. Matches 'href="https://app.x.com/pages/site.css?v=1"'; not 'href="/app.css"'.
  // https://regex101.com/?regex=href%3D%22(%5B%5E%22%5D*site%5C.css%5B%5E%22%5D*)%22
  const css = /href="([^"]*site\.css[^"]*)"/.exec(html)?.[1] ?? "";
  check(css.startsWith("http"), "the plain copy's stylesheet has a full address");
  // An address on the same host only. Matches 'src="/_next/a.js"'; not 'src="//cdn.x.com/a.js"' or 'src="https://x"'.
  // https://regex101.com/?regex=(%3F%3Asrc%7Chref)%3D%22%5C%2F%5B%5E%2F%5D
  check(!/(?:src|href)="\/[^/]/.test(html), "the plain copy has no address that starts with /");
  // The scheme and host. Matches 'https://app.x.com' in 'https://app.x.com/pages/site.css'; not 'pages/site.css'.
  // https://regex101.com/?regex=%5Ehttps%3F%3A%5C%2F%5C%2F%5B%5E%2F%5D%2B
  if (css) check((await fetch(css.replace(/^https?:\/\/[^/]+/, base))).ok, "the stylesheet opens");
} catch (e) {
  check(false, `the run finished: ${(e as Error).message}`);
} finally {
  await browser.close();
  await db.end();
  stop();
}
console.log(failures.length ? `\n${failures.length} failed` : "\nall passed");
process.exit(failures.length ? 1 : 0);
