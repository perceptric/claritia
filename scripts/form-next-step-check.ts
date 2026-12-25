// Save and finish later and the thank-you's button, in a real browser, in the real forms/v1.js (docs/forms-next-step.md).
// A small server stands in for the form's read, its saves and its send. The flaky cases are the point: a save the
// server drops keeps every answer and tries again, a link that has run out opens an empty form that still works, and
// a page number from an older version of the form opens the nearest page there is. SHOTS=<folder> saves pictures.
//   node scripts/form-next-step-check.ts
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
const draft = (id: string) => templateDraft(templateById(id)!, styleCssById(templateTheme(templateById(id)!)));
const linked = (f: Form): Form => ({ ...f, page: { ...f.page!, html: f.page!.html.replace("data-cl-cta>", 'data-cl-cta href="https://acme.com/book" target="_blank" rel="noopener noreferrer">') } });
const oneByOne = (f: Form): Form => ({ ...f, page: { ...f.page!, html: f.page!.html.replace("<form ", "<form data-cl-one ") } });
const id = (n: number) => `${String(n).padStart(8, "0")}-0000-4000-8000-000000000000`;
const FORMS: Record<string, Form> = {
  [id(1)]: draft("insurance.auto-quote"),
  [id(2)]: linked(draft("saas.demo-request")),
  [id(3)]: draft("saas.demo-request"),
  [id(4)]: oneByOne(draft("insurance.auto-quote")),
  [id(5)]: { ...draft("insurance.auto-quote"), resume: undefined },
  [id(6)]: draft("education.summer-camp"),
};

const x1 = await buildExtras();
const js = await buildForms(x1);
type Saved = { email: string; answers: Record<string, unknown>; step: number; page: string };
const saved = new Map<string, Saved>();
let drop = 0;
let sends = 0;
const server = createServer((req, res) => {
  const json = (b: unknown, status = 200) => res.writeHead(status, { "content-type": "application/json", "access-control-allow-origin": "*" }).end(JSON.stringify(b));
  const u = new URL(req.url ?? "/", "http://x");
  if (u.pathname.startsWith("/forms/")) return void res.writeHead(200, { "content-type": "text/javascript" }).end(u.pathname.includes("x1") ? x1 : js);
  const form = /([0-9]{8}-0000-4000-8000-0{12})/.exec(u.pathname)?.[1] ?? "";
  if (u.pathname.endsWith("/resume")) {
    if (req.method === "GET") {
      const d = saved.get(u.searchParams.get("t") ?? "");
      return void (d ? json({ answers: d.answers, step: d.step }) : json({ error: "This link has run out." }, 404));
    }
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      if (drop-- > 0) return void json({ error: "Try again in a moment." }, 503);
      saved.set("t".repeat(32), JSON.parse(raw) as Saved);
      json({ ok: true });
    });
    return;
  }
  if (u.pathname.includes("/submit")) return void req.resume().on("end", () => (sends++, json({ id: "sub1" })));
  if (u.pathname.startsWith("/api/forms/") && FORMS[form] && req.method === "GET") return void json({ id: form, version: 1, status: "live", body: FORMS[form], tokens: {}, logo_url: null });
  if (u.pathname.startsWith("/api/")) return void json({});
  if (form) return void res.writeHead(200, { "content-type": "text/html" }).end(`<!doctype html><meta name="viewport" content="width=device-width"><body style="margin:0"><script src="/forms/v1.js" async></script><claritia-form form-id="${form}"></claritia-form>`);
  res.writeHead(404).end();
});
await new Promise<void>((r) => server.listen(0, r));
const origin = `http://localhost:${(server.address() as { port: number }).port}`;
const browser = await pw.chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/opt/pw-browsers/chromium" });
const shot = async (page: pw.Page, name: string) => void (process.env.SHOTS && (await page.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: true })));
try {
  const page = await browser.newPage({ viewport: { width: 1100, height: 900 }, locale: "en-US" });
  page.setDefaultTimeout(8000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const f = page.locator("claritia-form");
  const go = async (n: number, q = "") => {
    await page.goto(`${origin}/${id(n)}${q}`);
    await f.locator("[data-cl-step]:not([hidden])").first().waitFor();
  };
  const next = () => f.locator("[data-cl-step]:not([hidden]) [data-cl-next]").click();
  const title = async () => (await f.locator("[data-cl-step]:not([hidden]) h2").first().textContent())?.trim();
  const later = f.getByRole("button", { name: "Save and continue later" });

  // Two pages in, then saved.
  await go(1);
  check(await later.isVisible(), "a long form offers Save and finish later");
  await f.getByLabel(/Number of drivers/).first().fill("2");
  await f.getByLabel("Married", { exact: true }).check({ force: true }).catch(async () => f.locator("input[type=radio][name^=marital]").first().check({ force: true }));
  const married = await f.locator("input[type=radio]:checked").first().getAttribute("value");
  await next();
  await f.getByLabel(/Year, make and model/).first().fill("2019 Honda Civic");
  check((await title()) === "Vehicles", "on the second page");
  await later.click();
  await shot(page, "later-ask");
  const mail = f.getByLabel("Your email", { exact: true });
  check(await mail.evaluate((e) => e === (e.getRootNode() as ShadowRoot).activeElement), "its email box takes the focus");
  await mail.fill("not an email");
  await f.getByRole("button", { name: "Send link" }).click();
  check(await f.getByText("Enter a valid email address.").isVisible() && saved.size === 0, "a wrong email says so and saves nothing");
  // The connection drops: nothing typed is lost, and the same button works the second time.
  await page.route("**/resume", (r) => r.abort("connectionreset"), { times: 1 });
  await mail.fill("maya@example.com");
  await f.getByRole("button", { name: "Send link" }).click();
  await f.getByText("Your progress couldn't be saved. Try again.").waitFor();
  // Then the server is busy.
  drop = 1;
  await mail.press("Enter");
  await f.getByText("Your progress couldn't be saved. Try again.").waitFor();
  await page.waitForFunction(() => !document.querySelector("claritia-form")!.shadowRoot!.querySelector<HTMLButtonElement>(".cl-later button")!.disabled);
  check((await mail.inputValue()) === "maya@example.com" && (await f.getByLabel(/Year, make and model/).first().inputValue()) === "2019 Honda Civic" && saved.size === 0, "a dropped save keeps the email and every answer");
  await mail.press("Enter");
  await f.getByText("A link to continue later has been sent to your email.").waitFor();
  const kept = [...saved.values()][0]!;
  check(kept.step === 1 && kept.email === "maya@example.com" && Object.values(kept.answers).includes("2019 Honda Civic"), "the next try saves the answers and the page");
  check(!Object.values(kept.answers).includes("maya@example.com") && sends === 0, "Enter in its email box never sends the form or becomes an answer");

  // Back from the email.
  const link = `?clr_resume=${"t".repeat(32)}`;
  await go(1, link);
  check((await title()) === "Vehicles", "the link opens the page they stopped on");
  check((await f.getByLabel(/Year, make and model/).first().inputValue()) === "2019 Honda Civic", "with what they typed");
  await f.locator("[data-cl-step]:not([hidden]) [data-cl-back]").click();
  check((await f.getByLabel(/Number of drivers/).first().inputValue()) === "2" && (await f.locator("input[type=radio]:checked").first().getAttribute("value")) === married, "and what they picked a page earlier");

  // A page number the form no longer has.
  saved.set("t".repeat(32), { ...kept, step: 60 });
  await go(1, link);
  check(!!(await title()) && (await f.locator("[data-cl-step]:not([hidden])").count()) === 1, "a page the form no longer has opens the nearest one");
  // A page these answers skip (Claims, with no claims).
  const claims = FORMS[id(1)]!.steps.flatMap((s) => s.fields).find((x) => /claims or accidents in/.test(x.label))!.id;
  saved.set("t".repeat(32), { ...kept, step: 2, answers: { ...kept.answers, [claims]: "No" } });
  await go(1, link);
  check((await title()) === "Vehicles", "a page these answers skip opens the one before it");

  // A link that has run out.
  await go(1, `?clr_resume=${"z".repeat(32)}`);
  check((await title()) === "Drivers" && (await f.getByLabel(/Number of drivers/).first().inputValue()) === "", "a link that has run out opens the form from the start");

  // Blocks: a date of birth, on a form with a welcome screen.
  const camp = FORMS[id(6)]!;
  const born = camp.steps.flatMap((s) => s.fields).find((x) => x.ui === "birth");
  if (born) {
    saved.set("t".repeat(32), { ...kept, step: 0, answers: { [born.id]: "2015-03-09" } });
    await go(6, link);
    const year = f.getByLabel("Year").first();
    await year.waitFor();
    check((await year.inputValue()) === "2015", "a date of birth comes back into its three boxes");
  } else check(false, "the camp form asks a date of birth");

  // One question at a time.
  saved.set("t".repeat(32), { ...kept, step: 3 });
  await page.goto(`${origin}/${id(4)}${link}`);
  await f.locator("[data-cl-one-step]:not([hidden])").first().waitFor();
  check((await f.locator("[data-cl-one-step]").evaluateAll((x) => x.findIndex((e) => !(e as HTMLElement).hidden))) === 3, "one question at a time opens on the same question");
  check(await later.isVisible(), "and still offers to save");

  await go(5);
  check(!(await later.isVisible()), "a form with it off doesn't offer it");

  // The thank-you's button.
  const fillDemo = async () => {
    await f.locator("[data-cl-step]:not([hidden]) input[type=radio]").first().check({ force: true });
    await next();
    await f.getByLabel(/First name/).fill("Maya");
    await f.getByLabel(/email/i).first().fill("maya@northwind.dev");
    await f.getByLabel(/Company/).first().fill("Northwind");
    await f.locator("[data-cl-step]:not([hidden]) [type=submit]").click();
    await f.locator("[data-cl-thanks]:not([hidden])").waitFor();
  };
  await go(2);
  check((await f.locator("[data-cl-step]:not([hidden]) input").first().getAttribute("type")) === "radio", "a demo request opens on an easy pick");
  await fillDemo();
  const cta = f.getByRole("link", { name: "Book a time" });
  check((await cta.isVisible()) && (await cta.getAttribute("href")) === "https://acme.com/book", "the thank-you has the Book a time button, to the team's page");
  check(((await cta.boundingBox())?.height ?? 0) >= 44, "tall enough to tap");
  check(!(await later.isVisible()), "nothing to save once it's sent");
  await shot(page, "thanks-button");
  await go(3);
  await fillDemo();
  check((await f.locator("[data-cl-cta]").count()) === 1 && !(await f.locator("[data-cl-cta]").isVisible()), "with no link yet, visitors never see it");
  await shot(page, "thanks-no-link");

  // A phone.
  await page.setViewportSize({ width: 390, height: 844 });
  await go(1);
  await later.click();
  const wide = await page.evaluate(() => document.documentElement.scrollWidth);
  check(wide <= 390, `the email box fits a phone (${wide}px)`);
  await shot(page, "later-phone");
  check(!errors.length, `no errors on the page ${errors.join(" | ")}`);
} finally {
  await browser.close();
  server.close();
}
console.log(failures.length ? `\n${failures.length} failed` : "\nAll good");
process.exit(failures.length ? 1 : 0);
