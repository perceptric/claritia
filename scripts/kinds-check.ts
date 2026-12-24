// The twelve kinds of form (docs/form-templates.md) sent in a real browser: templates of each kind, on one page and in
// pages, are filled the way a visitor would and sent. The server's own check has to take every answer, each question
// that has to be answered has to have one, and Submissions has to say it in words.
//   node scripts/kinds-check.ts          three templates of each kind
// Then once more with only what has to be answered, so nothing optional left blank stops a send.
//   ONLY=saas.feature-vote STEPS=1 node …      one template, with what each page says
//   EACH=99 SHARD=1/4 node scripts/kinds-check.ts   a quarter of all of them
import { createServer } from "node:http";
import { chromium, type Page } from "playwright-core";
import { TEMPLATES } from "../src/lib/forms/gallery/catalog.ts";
import { kindOf, TEMPLATE_KINDS } from "../src/lib/forms/gallery/kinds.ts";
import { withPages } from "../src/lib/forms/gallery/pages.ts";
import { answerText, fillColumns } from "../src/lib/forms/results.ts";
import { checkAnswers } from "../src/lib/forms/values.ts";
import { formEmbedCode } from "../src/lib/share/embed.ts";
import { templateTheme } from "../src/lib/forms/gallery/catalog.ts";
import { styleCssById } from "../src/lib/studio/styleCss.ts";
import { templateDraft } from "../src/lib/studio/templatePage.ts";
import { buildExtras, buildForms } from "./build-forms.mts";

const EACH = Number(process.env.EACH ?? 3);
const [part, parts] = (process.env.SHARD ?? "1/1").split("/").map(Number) as [number, number];
const only = process.env.ONLY?.split(",");
const jobs = TEMPLATE_KINDS.flatMap((k) => TEMPLATES.filter((t) => kindOf(t) === k.id && (!only || only.includes(t.id))).slice(0, EACH))
  .flatMap((t) => (["one", "multi"] as const).flatMap((way) => [true, false].map((full) => ({ t, way, full }))))
  .filter((_, i) => i % parts === part - 1)
  .map((x) => ({ ...x, draft: templateDraft(withPages(x.t, x.way), styleCssById(templateTheme(x.t))) }));

const x1 = await buildExtras();
const js = await buildForms(x1);
const formId = (i: number) => `${String(i).padStart(8, "0")}-0000-4000-8000-000000000000`;
const sent = new Map<number, { answers: Record<string, unknown> }>();
let base = "";
const server = createServer((req, res) => {
  const u = req.url ?? "";
  const json = (b: unknown) => res.writeHead(200, { "content-type": "application/json", "access-control-allow-origin": "*" }).end(JSON.stringify(b));
  if (u.startsWith("/forms/")) return void res.writeHead(200, { "content-type": "text/javascript" }).end(u.includes("x1") ? x1 : js);
  const at = Number(/\/(\d{8})-0000/.exec(u)?.[1] ?? -1);
  let raw = "";
  req.on("data", (c) => (raw += c));
  req.on("end", () => {
    if (/\/upload$/.test(u)) return json({ token: "up_11111111-1111-4111-8111-111111111111:photo.png" });
    if (/\/submit$/.test(u)) return sent.set(at, JSON.parse(raw)), json({ id: "sub1" });
    if (u === `/api/forms/${formId(at)}`) return json({ id: formId(at), version: 1, status: "live", body: jobs[at]!.draft, logo_url: null });
    if (u.startsWith("/api/")) return json({});
    res.writeHead(200, { "content-type": "text/html" }).end(`<!doctype html><body>${formEmbedCode(base, formId(at), { mode: "inline" })}</body>`);
  });
});
await new Promise<void>((r) => server.listen(0, r));
base = `http://localhost:${(server.address() as { port: number }).port}`;
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/opt/pw-browsers/chromium" });

/** Answers everything on the screen that has no answer yet, or only what has to be answered. Runs in the page. */
const fill = (full: boolean) => {
  const root = document.querySelector("claritia-form")!.shadowRoot!;
  const must = (e: Element) => {
    const q = e.closest("[data-cl-field]") ?? e.closest(".q, .check");
    return !!q && (q.hasAttribute("data-cl-required") || !!q.querySelector("[required]") || !!q.querySelector(".rq"));
  };
  const shows = (e: Element) => !!(e as HTMLElement).getClientRects().length && (full || must(e));
  const all = <T extends HTMLElement>(s: string) => [...root.querySelectorAll<T>(s)].filter(shows);
  const say = (e: HTMLElement, v: string) => {
    const proto = e instanceof HTMLTextAreaElement ? HTMLTextAreaElement : e instanceof HTMLSelectElement ? HTMLSelectElement : HTMLInputElement;
    Object.getOwnPropertyDescriptor(proto.prototype, "value")!.set!.call(e, v);
    for (const type of ["input", "change", "blur"]) e.dispatchEvent(new Event(type, { bubbles: true }));
  };
  const once = (e: Element) => (e.hasAttribute("data-done") ? false : (e.setAttribute("data-done", ""), true));
  // One smiley or thumb, one amount, one of the first item.
  for (const g of all(".xf")) if (!g.querySelector("[aria-checked=true]")) (g.lastElementChild as HTMLElement).click();
  for (const g of all(".xb[role=radiogroup]")) if (!g.querySelector("[aria-checked=true]")) (g.firstElementChild as HTMLElement).click();
  for (const g of all(".xq")) {
    const more = g.querySelector<HTMLElement>("button[aria-label^='One more']");
    const first = g.querySelector<HTMLInputElement>("input")!;
    if (Number(first.value) > 0) continue;
    if (more) more.click();
    else say(first, "100");
  }
  const names = new Set<string>();
  for (const x of all<HTMLInputElement>("input[type=radio]")) names.add(x.name);
  for (const n of names) {
    const group = [...root.querySelectorAll<HTMLInputElement>("input[type=radio]")].filter((x) => x.name === n);
    if (!group.some((x) => x.checked)) group.find(shows)?.click(); // one may hide as another is picked
  }
  for (const g of all(".choices, .xt")) if (g.querySelector("[type=checkbox]") && !g.querySelector("[type=checkbox]:checked")) g.querySelector<HTMLInputElement>("[type=checkbox]")!.click();
  for (const x of all<HTMLInputElement>(".check input[type=checkbox], .choice input[type=checkbox]")) if (!x.closest(".choices") && !x.checked) x.click();
  for (const s of root.querySelectorAll<HTMLSelectElement>("select")) if (!s.value && (shows(s) || shows(s.parentElement!))) say(s, [...s.options].find((o) => o.value)?.value ?? "");
  for (const x of all<HTMLInputElement>("input[type=range]")) if (once(x)) say(x, String(Math.min(Number(x.max), Number(x.value) + Number(x.step || 1))));
  for (const x of all<HTMLInputElement | HTMLTextAreaElement>("input, textarea")) {
    if (x.value || /^(radio|checkbox|range|file|hidden|submit)$/.test(x.type) || x.closest(".xq, .xw, .ls") || x.getAttribute("aria-label") === "Other amount") continue;
    const auto = x.getAttribute("autocomplete") ?? "";
    const n = (x as HTMLInputElement).min || (x as HTMLInputElement).max ? String(Math.max(Number((x as HTMLInputElement).min || 1), 1)) : "5";
    say(x, { email: "sam@example.com", tel: "+1 415 555 0134", url: "https://example.com", date: "2027-03-04", time: "10:30", number: n }[x.type as string] ?? (auto === "postal-code" ? "94110" : auto === "bday-year" ? "1990" : /decimal|numeric/.test(x.inputMode) ? "5" : "Test"));
  }
};

let failed = 0;
async function send(page: Page, i: number): Promise<string[]> {
  const { t, way, full, draft } = jobs[i]!;
  const bad: string[] = [];
  const errors: string[] = [];
  const hear = (e: Error) => errors.push(e.message);
  page.on("pageerror", hear);
  await page.goto(`${base}/${formId(i)}`);
  const f = page.locator("claritia-form");
  await f.locator(".page .btn").first().waitFor({ state: "attached" });
  const thanks = f.locator("[data-cl-thanks]:not([hidden])");
  for (let step = 0; step < 14 && !sent.has(i); step++) {
    // Three times, as an answer can show another question.
    for (let pass = 0; pass < 3; pass++) {
      await page.evaluate(fill, full);
      await page.waitForTimeout(30);
    }
    for (const c of await f.locator("canvas:visible").all()) {
      if (await c.getAttribute("data-done")) continue;
      await c.scrollIntoViewIfNeeded();
      const b = (await c.boundingBox())!;
      await page.mouse.move(b.x + 20, b.y + 20);
      await page.mouse.down();
      await page.mouse.move(b.x + 120, b.y + 50, { steps: 6 });
      await page.mouse.up();
      await c.evaluate((e) => e.setAttribute("data-done", "1"));
      await page.waitForTimeout(700);
    }
    for (const x of await f.locator("input[type=file]:not([data-done])").all()) {
      await x.setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: Buffer.from("iVBORw0KGgo=", "base64") }).catch(() => undefined);
      await x.evaluate((e) => e.setAttribute("data-done", "1")).catch(() => undefined);
      await page.waitForTimeout(150);
    }
    // The button that goes on: Start, Next or send.
    await f.locator("[data-cl-next]:visible, [type=submit]:visible, [data-cl-start]:visible").first().click();
    await page.waitForTimeout(120);
    if (process.env.STEPS) console.log(`  ${t.id} step ${step}: ${await f.evaluate((e) => (e.shadowRoot!.querySelector(".page") as HTMLElement).innerText.replace(/\s+/g, " ").slice(0, 260))}`);
  }
  page.off("pageerror", hear);
  bad.push(...errors);
  const s = sent.get(i);
  if (!s) return [...bad, `didn't send: ${(await f.locator(".error:visible").evaluateAll((xs) => xs.filter((x) => x.textContent).map((x) => `${x.getAttribute("data-cl-error-for") ?? ""} ${x.textContent}`))).slice(0, 3).join(" ")}`];
  if (!(await thanks.waitFor({ timeout: 3000 }).then(() => true, () => false)) && draft.after?.end.kind !== "redirect") bad.push("no thank-you");
  const r = checkAnswers(draft, s.answers, { today: new Date().toISOString().slice(0, 10) });
  for (const [id, why] of Object.entries(r.errors)) bad.push(`the server refuses ${id}: ${why}`);
  const cols = fillColumns([{ version: 1, body: draft }]);
  for (const [key, v] of Object.entries(r.values)) {
    const words = answerText(cols.find((c) => c.key === key), v);
    if (!words.trim() || /\[object|undefined|NaN|null/.test(words)) bad.push(`Submissions says "${words}" for ${key}`);
  }
  if (process.env.SAY) console.log(`${t.id} (${kindOf(t)}, ${way}${full ? "" : ", only what it needs"}): ${Object.entries(r.values).map(([k, v]) => `${cols.find((c) => c.key === k)?.label}: ${answerText(cols.find((c) => c.key === k), v)}`).join(" | ")}`);
  // Every kind of question on the form that a visitor sees came back with an answer.
  const types = new Set(draft.steps.flatMap((x) => x.fields).filter((x) => ["products", "sum", "range", "table", "slots", "group", "signature", "ranking"].includes(x.type)).map((x) => x.type));
  const back = new Set(draft.steps.flatMap((x) => x.fields).filter((x) => r.values[x.key] !== undefined).map((x) => x.type));
  if (full) for (const x of types) if (!back.has(x) && !(x === "ranking")) bad.push(`no answer came back from its ${x} question`);
  return bad;
}

const left = jobs.map((_, i) => i);
await Promise.all(
  Array.from({ length: 3 }, async () => {
    const page = await browser.newPage({ viewport: { width: 900, height: 900 }, reducedMotion: "reduce" });
    await page.route((u) => u.host !== new URL(base).host, (r) => r.abort());
    page.setDefaultTimeout(6000);
    for (let i = left.shift(); i !== undefined; i = left.shift()) {
      const { t, way, full } = jobs[i]!;
      const bad = await send(page, i).catch((e: Error) => [e.message.split("\n")[0]!]);
      if (bad.length) failed++;
      if (bad.length || EACH <= 3) console.log(`${bad.length ? "FAIL" : "ok"} ${kindOf(t)}: ${t.id}, ${way === "one" ? "one page" : "in pages"}${full ? "" : ", only what it needs"}${bad.length ? ` · ${bad.slice(0, 4).join("; ")}` : ""}`);
    }
  }),
);

// Next on a page with items to pick or points to give: it waits, and says why beside the question.
if (part === 1) {
  const page = await browser.newPage({ viewport: { width: 900, height: 900 }, reducedMotion: "reduce" });
  await page.route((u) => u.host !== new URL(base).host, (r) => r.abort());
  const say = (ok: boolean, what: string) => (ok || failed++, console.log(`${ok ? "ok" : "FAIL"} ${what}`));
  const f = page.locator("claritia-form");
  const open = async (id: string) => (await page.goto(`${base}/${formId(jobs.push({ t: TEMPLATES[0]!, way: "multi", full: true, draft: templateDraft(withPages(TEMPLATES.find((t) => t.id === id)!, "multi"), "") }) - 1)}`), f.locator("[data-cl-next]:visible").waitFor());
  const next = async () => (await f.locator("[data-cl-next]:visible").click(), page.waitForTimeout(150));
  await open("nonprofit.gala-tickets");
  await next();
  say((await f.getByText("This field is required.").count()) === 1 && (await f.getByText("One seat").isVisible()), "an order's Next waits for an item, and says so");
  await f.getByLabel("One more One seat").click();
  await next();
  say(!(await f.getByText("One seat").isVisible()), "with an item selected, Next goes on");
  await open("saas.feature-vote");
  await f.locator(".xq input").first().fill("90");
  await f.locator(".xq input").first().press("Tab");
  await next();
  say(await f.getByText("The points add up to 100 (now 90).").isVisible(), "points that don't add up are said before Next goes on");
  // A form saved when a slider's step was named like a page: the slider shows, and Next goes page by page.
  const old = JSON.parse(JSON.stringify(templateDraft(withPages(TEMPLATES.find((t) => t.id === "real_estate.buyer-inquiry")!, "multi"), ""))) as (typeof jobs)[0]["draft"];
  old.page!.html = old.page!.html.replaceAll("data-cl-every=", "data-cl-step=");
  await page.goto(`${base}/${formId(jobs.push({ t: TEMPLATES[0]!, way: "multi", full: true, draft: old }) - 1)}`);
  await f.locator("[data-cl-next]:visible").waitFor();
  say(/data-cl-field="range"[^>]*data-cl-step=/.test(old.page!.html) && (await f.getByText("Price range ($ thousands)").isVisible()), "a form saved before shows its slider");
  // A signature on a slow connection: every stroke stays, and the one being drawn while another saves is kept.
  let uploads = 0;
  await page.route(/\/upload$/, async (r) => (uploads++, await new Promise((d) => setTimeout(d, 400)), r.fulfill({ json: { token: "up_11111111-1111-4111-8111-111111111111:signature.png" } })));
  await page.goto(`${base}/${formId(jobs.push({ t: TEMPLATES[0]!, way: "one", full: true, draft: templateDraft(withPages(TEMPLATES.find((t) => t.id === "real_estate.move-out-inspection")!, "one"), "") }) - 1)}`);
  const pads = f.locator("canvas");
  await pads.nth(1).waitFor();
  const ink = () => pads.evaluateAll((cs) => (cs as HTMLCanvasElement[]).map((c) => c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data.reduce((n, v, i) => n + (i % 4 === 3 && v ? 1 : 0), 0)));
  const stroke = async (n: number, from: number, slow = 0) => {
    await pads.nth(n).scrollIntoViewIfNeeded();
    const b = (await pads.nth(n).boundingBox())!;
    await page.mouse.move(b.x + from, b.y + 20);
    await page.mouse.down();
    for (let i = 1; i <= 10; i++) {
      await page.mouse.move(b.x + from + i * 8, b.y + 20 + (i % 2) * 20);
      if (slow) await page.waitForTimeout(slow);
    }
    await page.mouse.up();
  };
  // How many boxes say Signed, once nothing is saving.
  const signed = async (n: number) => {
    await page.waitForFunction((n) => {
      const says = [...document.querySelector("claritia-form")!.shadowRoot!.querySelectorAll("canvas")].map((c) => c.parentElement!.textContent ?? "");
      return !says.some((x) => x.includes("Saving")) && says.filter((x) => x.includes("Signed")).length === n;
    }, n, { timeout: 8000 }).catch(() => undefined);
    return (await f.getByText("Signed", { exact: true }).count()) === n;
  };
  // Sent with nothing signed first, so the fields say they're needed: signing clears that and keeps the ink.
  await f.locator("[type=submit]:visible").click();
  await stroke(0, 20);
  await signed(1);
  const one = (await ink())[0]!;
  await stroke(0, 160);
  await page.waitForTimeout(100);
  await stroke(1, 20, 90);
  const both = await signed(2);
  const [first, second] = (await ink()) as [number, number];
  say(one > 100 && first > one * 1.7, "a signature keeps every stroke after it saves");
  say(second > one * 0.9 && both && uploads === 3, "a second signature isn't cut short when the first one saves");
  await f.getByRole("button", { name: "Clear" }).first().click();
  say((await ink())[0] === 0 && (await signed(1)), "Clear empties one signature and leaves the other");
  // Sent right after the last stroke: Send waits for it, and what goes is the newest picture.
  let last = "";
  await page.unroute(/\/upload$/);
  await page.route(/\/upload$/, async (r) => (await new Promise((d) => setTimeout(d, 400)), r.fulfill({ json: { token: (last = `up_11111111-1111-4111-8111-1111111111${10 + ++uploads}:signature.png`) } })));
  const at = jobs.push({ t: TEMPLATES[0]!, way: "one", full: true, draft: templateDraft(withPages(TEMPLATES.find((t) => t.id === "personal.shared-house-agreement")!, "one"), "") }) - 1;
  await page.goto(`${base}/${formId(at)}`);
  await pads.first().waitFor();
  await page.evaluate(fill, true);
  await stroke(0, 20);
  await signed(1);
  await stroke(0, 160);
  await f.locator("[type=submit]:visible").click();
  await f.locator("[data-cl-thanks]:not([hidden])").waitFor();
  say(!!last && Object.values(sent.get(at)!.answers).includes(last), "Send waits for a signature that's still saving");
  await page.close();
}
await browser.close();
server.close();
console.log(failed ? `${failed} of ${jobs.length} failed` : `${sent.size} forms sent and read back, all good`);
process.exit(failed ? 1 : 0);
