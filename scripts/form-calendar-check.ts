// The team's own calendar on the thank-you, in a real browser, in the real forms/v1.js (docs/forms-calendar.md). A
// page stands in for Calendly and Cal.com. The flaky cases are the point: a calendar that won't load still leaves its
// link, a message from another site never moves the frame, and the calendar loads only once the form is sent.
// SHOTS=<folder> saves pictures.   node scripts/form-calendar-check.ts
import { createServer } from "node:http";
import pw from "playwright-core";
import { templateById, templateTheme } from "../src/lib/forms/gallery/catalog.ts";
import type { Form } from "../src/lib/forms/schema.ts";
import { styleCssById } from "../src/lib/studio/styleCss.ts";
import { templateDraft } from "../src/lib/studio/templatePage.ts";
import { buildExtras, buildForms } from "./build-forms.mts";

const failures: string[] = [];
const check = (ok: boolean, what: string) => {
  if (!ok) failures.push(what);
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
};
const draft = templateDraft(templateById("saas.demo-request")!, styleCssById(templateTheme(templateById("saas.demo-request")!)));
const withCal = (url: string): Form => ({ ...draft, page: { ...draft.page!, html: draft.page!.html.replace(/(<a[^>]*data-cl-cta>[^<]*<\/a>)/, `$1<div data-cl-calendar="${url}"></div>`) } });
const id = (n: number) => `${String(n).padStart(8, "0")}-0000-4000-8000-000000000000`;
const FORMS: Record<string, Form> = { [id(1)]: withCal("https://calendly.com/acme/demo"), [id(2)]: withCal("https://cal.com/acme/demo"), [id(3)]: withCal("https://evil.dev/x") };

const x1 = await buildExtras();
const js = await buildForms(x1);
let drop = 0;
const server = createServer((req, res) => {
  const json = (b: unknown, status = 200) => res.writeHead(status, { "content-type": "application/json", "access-control-allow-origin": "*" }).end(JSON.stringify(b));
  const u = new URL(req.url ?? "/", "http://x");
  if (u.pathname.startsWith("/forms/")) return void res.writeHead(200, { "content-type": "text/javascript" }).end(u.pathname.includes("x1") ? x1 : js);
  const form = /([0-9]{8}-0000-4000-8000-0{12})/.exec(u.pathname)?.[1] ?? "";
  if (u.pathname.includes("/submit")) return void req.resume().on("end", () => (drop-- > 0 ? json({ error: "Check the form and try again." }, 400) : json({ id: "sub1" })));
  if (u.pathname.startsWith("/api/forms/") && FORMS[form] && req.method === "GET") return void json({ id: form, version: 1, status: "live", body: FORMS[form], tokens: {}, logo_url: null });
  if (u.pathname.startsWith("/api/")) return void json({});
  if (form) return void res.writeHead(200, { "content-type": "text/html" }).end(`<!doctype html><meta name="viewport" content="width=device-width"><body style="margin:0"><script src="/forms/v1.js" async></script><claritia-form form-id="${form}"></claritia-form>`);
  res.writeHead(404).end();
});
await new Promise<void>((r) => server.listen(0, r));
const origin = `http://localhost:${(server.address() as { port: number }).port}`;
const browser = await pw.chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/opt/pw-browsers/chromium" });
const shot = async (page: pw.Page, name: string) => void (process.env.SHOTS && (await page.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: true })));
/** A month to pick from, with who it thinks is booking, that says how tall it is as Calendly does. */
const MONTH = `<!doctype html><body style="margin:0;font:14px system-ui;padding:24px;background:#fff"><b>30 minute demo</b><p id="who"></p><div style="display:grid;grid-template-columns:repeat(7,1fr);gap:6px;max-width:420px">${Array.from({ length: 28 }, (_, i) => `<button style="height:40px;border:1px solid #dbe2ea;border-radius:20px;background:#fff">${i + 1}</button>`).join("")}</div><script>const q=new URLSearchParams(location.search);who.textContent=q.get("name")+", "+q.get("email");parent.postMessage({event:"calendly.page_height",payload:{height:"812px"}},"*")</script>`;
try {
  const page = await browser.newPage({ viewport: { width: 1100, height: 900 }, locale: "en-US" });
  page.setDefaultTimeout(8000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const asked: string[] = [];
  let down = false;
  await page.route(/https:\/\/(calendly|cal)\.com\//, (r) => (asked.push(r.request().url()), down ? r.abort("connectionrefused") : r.fulfill({ contentType: "text/html", body: MONTH })));
  const f = page.locator("claritia-form");
  const send = async (n: number) => {
    await page.goto(`${origin}/${id(n)}`);
    await f.locator("[data-cl-step]:not([hidden]) input[type=radio]").first().check({ force: true });
    await f.locator("[data-cl-step]:not([hidden]) [data-cl-next]").click();
    await f.getByLabel(/First name/).fill("Maya");
    await f.getByLabel(/Last name/).fill("Okafor").catch(() => {});
    await f.getByLabel(/email/i).first().fill("maya+eu@northwind.dev");
    await f.getByLabel(/Company/).first().fill("Northwind");
    check(asked.length === 0, "no calendar loads before the form is sent");
    await f.locator("[data-cl-step]:not([hidden]) [type=submit]").click();
  };
  const done = () => f.locator("[data-cl-thanks]:not([hidden])").waitFor();
  const frame = f.locator("[data-cl-calendar] iframe");

  // The server refuses the first send: no calendar over an answer that never went in.
  drop = 1;
  await send(1);
  await page.waitForTimeout(400);
  check((await frame.count()) === 0 && asked.length === 0, "a send that was refused shows no calendar");
  await f.locator("[data-cl-step]:not([hidden]) [type=submit]").click();
  await done();
  await frame.waitFor();
  const url = new URL(asked[0]!);
  check(url.searchParams.get("email") === "maya+eu@northwind.dev" && /^Maya/.test(url.searchParams.get("name") ?? ""), "the calendar opens with their name and email filled in");
  check(asked.length === 1, "it loads once");
  await page.waitForFunction(() => document.querySelector("claritia-form")!.shadowRoot!.querySelector<HTMLIFrameElement>("[data-cl-calendar] iframe")!.style.height === "812px");
  check(true, "and is as tall as Calendly says, with nothing to scroll inside");
  await page.evaluate(() => window.postMessage({ event: "calendly.page_height", payload: { height: "2999px" } }, "*"));
  await page.waitForTimeout(150);
  check((await frame.evaluate((e) => (e as HTMLElement).style.height)) === "812px", "a message from the page itself never changes it");
  check(!(await f.locator("[data-cl-cta]").isVisible()), "the button with no link stays out of the way");
  const out = f.getByRole("link", { name: "Open the calendar in a new tab" });
  check((await out.getAttribute("href"))!.startsWith("https://calendly.com/acme/demo?name=Maya") && !/embed/.test((await out.getAttribute("href"))!), "a link under it opens the same calendar in a tab");
  await shot(page, "calendar");
  await page.setViewportSize({ width: 390, height: 844 });
  check((await page.evaluate(() => document.documentElement.scrollWidth)) <= 390 && (await frame.boundingBox())!.width >= 280, "it fits a phone");
  await shot(page, "calendar-phone");
  await page.setViewportSize({ width: 1100, height: 900 });

  // The calendar's site is down, or the browser blocks frames: the link is there.
  asked.length = 0;
  down = true;
  await send(2);
  await done();
  check(await out.isVisible(), "a calendar that won't load leaves its link");
  check(!new URL(asked[0]!).searchParams.has("embed"), "Cal.com loads as a page, so it never waits for its script");

  // A page made before the check, with an address nobody checked.
  asked.length = 0;
  await send(3);
  await done();
  check((await frame.count()) === 0 && (await f.locator("[data-cl-calendar]").evaluate((e) => (e as HTMLElement).offsetHeight)) === 0, "an address that isn't a calendar draws nothing");
  check(!errors.length, `no errors on the page ${errors.join(" | ")}`);
} finally {
  await browser.close();
  server.close();
}
console.log(failures.length ? `\n${failures.length} failed` : "\nAll good");
process.exit(failures.length ? 1 : 0);
