// The parts of a health form in a real browser, in the real forms/v1.js (docs/healthcare-forms-plan.md, Part 3): a
// date of birth typed with the keyboard, the guardian it opens under 18 and closes again, None of these clearing the
// rest, a medication row that is sent, an unfinished date that says what's wrong, no opt-in on a patient's form, the
// copy to download after the send, and nothing wider than a 390px phone on any care template. A small server stands
// in for the form's read and records the send. SHOTS=<folder> saves pictures.
//   node scripts/health-forms-check.ts
import { createServer } from "node:http";
import pw from "playwright-core";
import { templateTheme, TEMPLATES } from "../src/lib/forms/gallery/catalog.ts";
import { withPages } from "../src/lib/forms/gallery/pages.ts";
import type { Form } from "../src/lib/forms/schema.ts";
import { styleCssById } from "../src/lib/studio/styleCss.ts";
import { templateDraft } from "../src/lib/studio/templatePage.ts";
import { buildExtras, buildForms } from "./build-forms.mts";

const failures: string[] = [];
const check = (ok: boolean, what: string) => {
  if (!ok) failures.push(what);
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
};
const care = TEMPLATES.filter((t) => t.industry === "healthcare" || t.industry === "wellness");
const forms = new Map<string, Form>();
const idOf = (tpl: string) => `${String(care.findIndex((t) => t.id === tpl)).padStart(8, "0")}-0000-4000-8000-000000000000`;
for (const t of care) forms.set(idOf(t.id), templateDraft(withPages(t, "one"), styleCssById(templateTheme(t))));

const x1 = await buildExtras();
const js = await buildForms(x1);
const sent: unknown[] = [];
const COPY = `/api/forms/${idOf("healthcare.new-patient-basics")}/copy/${"0".repeat(8)}-0000-4000-8000-${"0".repeat(12)}?k=${"k".repeat(20)}`;
const server = createServer((req, res) => {
  const json = (b: unknown) => res.writeHead(200, { "content-type": "application/json", "access-control-allow-origin": "*" }).end(JSON.stringify(b));
  const u = req.url ?? "";
  if (u.startsWith("/forms/")) return res.writeHead(200, { "content-type": "text/javascript" }).end(u.includes("x1") ? x1 : js);
  const id = /([0-9]{8}-0000-4000-8000-0{12})/.exec(u)?.[1] ?? "";
  if (u.includes("/submit")) {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => (sent.push(JSON.parse(raw || "{}")), json({ id: "sub1", copy: COPY })));
    return;
  }
  if (u.startsWith(`/api/forms/${id}`) && id) return json({ id, version: 1, status: "live", body: forms.get(id), tokens: {}, logo_url: null });
  if (u.startsWith("/api/")) return json({});
  if (id) return res.writeHead(200, { "content-type": "text/html" }).end(`<!doctype html><meta name="viewport" content="width=device-width"><body style="margin:0"><script src="/forms/v1.js" async></script><claritia-form form-id="${id}" host="${origin}"></claritia-form>`);
  res.writeHead(404).end();
});
await new Promise<void>((r) => server.listen(0, r));
const origin = `http://localhost:${(server.address() as { port: number }).port}`;
const browser = await pw.chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/opt/pw-browsers/chromium" });
const year = new Date().getFullYear();
try {
  const page = await browser.newPage({ viewport: { width: 1100, height: 900 }, locale: "en-US" });
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const f = page.locator("claritia-form");
  const open = async (tpl: string) => {
    await page.goto(`${origin}/${idOf(tpl)}`);
    await f.locator("[data-cl-cover] [data-cl-start], input").first().waitFor();
    if (await f.locator("[data-cl-cover]:not([hidden]) [data-cl-start]").isVisible()) await f.locator("[data-cl-start]").click();
  };

  const words = async () => (await f.evaluate((e) => (e as HTMLElement).shadowRoot?.textContent ?? "")) || "";
  await open("healthcare.patient-intake");
  const [month, day, yr] = ["Month", "Day", "Year"].map((n) => f.getByRole("group", { name: /^Date of birth/ }).first().getByLabel(n)) as [pw.Locator, pw.Locator, pw.Locator];
  await month.waitFor();
  const guardian = f.getByLabel(/Parent or guardian's name/);
  check(!(await guardian.isVisible()), "the guardian isn't asked for before a date of birth");
  await month.focus();
  await page.keyboard.type("3");
  await page.keyboard.press("Tab");
  await page.keyboard.type("9");
  await page.keyboard.press("Tab");
  await page.keyboard.type(String(year - 8));
  await guardian.waitFor({ timeout: 3000 }).catch(() => {});
  check(await guardian.isVisible(), "a child's date of birth, typed with Tab between the boxes, asks for the guardian");
  await yr.fill("1984");
  check(!(await guardian.isVisible()), "an adult's takes the guardian away again");
  check((await month.getAttribute("autocomplete")) === "bday-month", "the browser can fill the date of birth");
  const box = (n: string) => f.locator(`input[type=checkbox][value="${n}"]`).first();
  await box("Asthma or COPD").check({ force: true });
  await box("Stroke").check({ force: true });
  await box("None of these").check({ force: true });
  check(!(await box("Asthma or COPD").isChecked()) && !(await box("Stroke").isChecked()) && (await box("None of these").isChecked()), "None of these clears the others");
  await box("Diabetes").check({ force: true });
  check((await box("Diabetes").isChecked()) && !(await box("None of these").isChecked()), "another tick clears None of these");
  await f.locator("[type=submit]").last().click();
  await page.waitForTimeout(400);
  check(sent.length === 0, "an unfinished form isn't sent");
  check(!/unsubscribe/i.test(await words()), "a patient's form has no marketing opt-in");

  // A medication row, opened by Yes.
  await f.locator('input[data-cl-key="q.takes_medications"]').check({ force: true });
  await f.getByLabel("Name", { exact: true }).first().waitFor({ timeout: 3000 }).catch(() => {});
  check(await f.getByLabel("Dose").first().isVisible(), "Yes to medications opens a row for each");

  // The shortest patient form, filled and sent.
  await open("wellness.consent-waiver");
  await f.locator("input").first().waitFor();
  check(errors.length === 0, `no script errors (${errors.join("; ")})`);

  await open("healthcare.new-patient-basics");
  await f.getByLabel(/First name/).fill("Ana");
  await f.getByLabel(/Last name/).fill("Diaz");
  await f.getByLabel(/^Email/).fill("ana@example.com");
  await f.getByLabel("Month").fill("2");
  await f.getByLabel("Year").fill("1985");
  await f.getByLabel(/Reason for your visit/).fill("Checkup");
  await f.locator("[type=submit]").last().click();
  await page.waitForTimeout(500);
  check(sent.length === 0 && /four-digit year/i.test(await words()), "a date of birth with no day isn't sent, and says what's missing");
  await f.getByLabel("Day").fill("29");
  await f.locator("[type=submit]").last().click();
  await page.waitForTimeout(500);
  check(sent.length === 0, "February 29 in a year without one isn't sent");
  await f.getByLabel("Year").fill("1984");
  await f.locator("[type=submit]").last().click();
  await page.waitForTimeout(800);
  check(sent.length === 1 && JSON.stringify(sent[0]).includes("1984-02-29"), "a real date of birth is sent as 1984-02-29");
  check((await f.locator("a.cl-copy").getAttribute("href").catch(() => "")) === `${origin}${COPY}`, "the copy is there to download after the send");

  // Every care template on a phone.
  const small = await browser.newContext({ viewport: { width: 390, height: 800 }, locale: "en-US" });
  const wide: string[] = [];
  const queue = [...care];
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      const p = await small.newPage();
      p.on("pageerror", (e) => wide.push(e.message));
      for (let t = queue.shift(); t; t = queue.shift()) {
        await p.goto(`${origin}/${idOf(t.id)}`);
        await p.locator("claritia-form input, claritia-form [data-cl-start]").first().waitFor({ state: "attached" });
        const start = p.locator("claritia-form [data-cl-cover]:not([hidden]) [data-cl-start]");
        if (await start.isVisible()) await start.click();
        await p.waitForTimeout(250);
        const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        if (over > 0) wide.push(`${t.id} by ${over}px`);
        if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/${t.id}.png`, fullPage: true });
      }
    }),
  );
  check(wide.length === 0, `all ${care.length} care templates fit a phone (${wide.join(", ")})`);
} finally {
  await browser.close();
  server.close();
}
if (failures.length) {
  console.log(`\n${failures.length} failed`);
  process.exit(1);
}
console.log("\nAll good");
