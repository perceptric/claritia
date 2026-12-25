// The 98 B2B forms (docs/b2b-forms.md) in a real browser, in the real forms/v1.js: every page of each draws with no
// error and nothing past its edge, on a computer and a phone. SHOTS=<folder> saves a picture of each, ONLY=<id,id>
// checks a few.   node scripts/b2b-forms-check.ts
import { createServer } from "node:http";
import pw from "playwright-core";
import { TEMPLATES, templateTheme } from "../src/lib/forms/gallery/catalog.ts";
import { WAVE7 } from "../src/lib/forms/gallery/templates/jobKit.ts";
import { styleCssById } from "../src/lib/studio/styleCss.ts";
import { templateDraft } from "../src/lib/studio/templatePage.ts";
import { buildExtras, buildForms } from "./build-forms.mts";

const only = new Set((process.env.ONLY ?? "").split(",").filter(Boolean));
const list = TEMPLATES.filter((t) => (only.size ? only.has(t.id) : t.added === WAVE7));
const forms = list.map((t) => templateDraft(t, styleCssById(templateTheme(t))));
const x1 = await buildExtras();
const js = await buildForms(x1);
const server = createServer((req, res) => {
  const u = new URL(req.url ?? "/", "http://x");
  const json = (b: unknown) => res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(b));
  if (u.pathname.startsWith("/forms/")) return void res.writeHead(200, { "content-type": "text/javascript" }).end(u.pathname.includes("x1") ? x1 : js);
  const n = Number(/([0-9]{8})-0000-4000-8000-0{12}/.exec(u.pathname)?.[1] ?? -1);
  if (u.pathname.startsWith("/api/forms/") && forms[n] && req.method === "GET") return void json({ id: u.pathname.split("/")[3], version: 1, status: "live", body: forms[n], tokens: {}, logo_url: null });
  if (u.pathname.startsWith("/api/")) return void json({});
  if (forms[n]) return void res.writeHead(200, { "content-type": "text/html" }).end(`<!doctype html><meta name="viewport" content="width=device-width"><body style="margin:0"><script src="/forms/v1.js" async></script><claritia-form form-id="${u.pathname.slice(1)}"></claritia-form>`);
  res.writeHead(404).end();
});
await new Promise<void>((r) => server.listen(0, r));
const origin = `http://localhost:${(server.address() as { port: number }).port}`;
const browser = await pw.chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/opt/pw-browsers/chromium" });
const bad: string[] = [];
let next = 0;
async function work() {
  const ctx = await browser.newContext({ viewport: { width: 1000, height: 800 }, locale: "en-US" });
  // Fonts come from the web: without them a form shows its fallback, so a picture may differ a little.
  const page = await ctx.newPage();
  page.on("pageerror", (e) => bad.push(`${list[now]?.id}: ${e.message}`));
  let now = 0;
  while (next < list.length) {
    now = next++;
    const t = list[now]!;
    await page.setViewportSize({ width: 1000, height: 800 });
    await page.goto(`${origin}/${String(now).padStart(8, "0")}-0000-4000-8000-000000000000`, { waitUntil: "domcontentloaded" });
    await page.locator("claritia-form form").waitFor({ timeout: 10000 });
    // Every page of the form at once.
    await page.evaluate(() => document.querySelector("claritia-form")!.shadowRoot!.querySelectorAll<HTMLElement>("[data-cl-step]").forEach((s) => (s.hidden = false)));
    await page.waitForTimeout(120);
    const top = () =>
      page.evaluate(() => {
        for (const i of document.querySelector("claritia-form")!.shadowRoot!.querySelectorAll<HTMLInputElement>("input[type=range]")) {
          i.value = i.max;
          i.dispatchEvent(new Event("input", { bubbles: true }));
        }
      });
    const wide = () =>
      page.evaluate(() => {
        const root = document.querySelector("claritia-form")!.shadowRoot!;
        const over: string[] = [];
        if (document.documentElement.scrollWidth > innerWidth) over.push(`page ${document.documentElement.scrollWidth}`);
        // A result stays inside its box even at the top of every slider.
        for (const o of root.querySelectorAll<HTMLElement>(".price output")) if (o.scrollWidth > o.clientWidth + 1) over.push(`result ${o.textContent}`);
        for (const b of root.querySelectorAll<HTMLElement>("button,label,legend,h1,h2,p,output,b")) {
          const r = b.getBoundingClientRect();
          if (r.width && (r.right > innerWidth + 1 || r.left < -1) && !b.closest(".tw,.gr,[style*=overflow],table") && getComputedStyle(b).position !== "absolute") over.push(b.textContent!.trim().slice(0, 40));
        }
        return over.slice(0, 3);
      });
    const a = await wide();
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${t.id}.png`, fullPage: true });
    await top();
    await page.waitForTimeout(60);
    a.push(...(await wide()));
    await page.setViewportSize({ width: 375, height: 800 });
    await page.waitForTimeout(60);
    const b = await wide();
    if (process.env.SHOTS && only.size) await page.screenshot({ path: `${process.env.SHOTS}/${t.id}-phone.png`, fullPage: true });
    if (a.length) bad.push(`${t.id} (computer): ${a.join(" | ")}`);
    if (b.length) bad.push(`${t.id} (phone): ${b.join(" | ")}`);
  }
  await ctx.close();
}
try {
  await Promise.all([work(), work(), work(), work()]);
} finally {
  await browser.close();
  server.close();
}
console.log(bad.length ? `${bad.join("\n")}\n\n${bad.length} problems` : `${list.length} forms draw on a computer and a phone, every page of each`);
process.exit(bad.length ? 1 : 0);
