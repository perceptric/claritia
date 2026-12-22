// The template gallery in a real browser (docs/form-templates.md), with a fake database and server
// (scripts/templates/entry.tsx): a template opened from the website keeps the style picked there; a card opens in its
// own style; the style menu, a workspace brand and Plain each change the preview; Use template asks for the look
// shown; and the cards show the form itself, its real questions, with no drawing or page color around it.
//   CHROMIUM_PATH=… node scripts/templates-check.ts   (SHOTS=dir saves screenshots)

import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { build } from "esbuild";
import postcss from "postcss";
import tailwind from "@tailwindcss/postcss";
import pw from "playwright-core";
import { templateById, templateSlug, templateTheme, TEMPLATES } from "../src/lib/forms/gallery/catalog.ts";
import { themeById } from "../src/lib/forms/gallery/themes.ts";
import { styleColors } from "../src/lib/studio/styleCss.ts";
import { buildExtras } from "./build-forms.mts";

const failures: string[] = [];
const check = (ok: boolean, what: string) => {
  if (!ok) failures.push(what);
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
};
const rgb = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`;
};

const root = new URL("..", import.meta.url).pathname;
const bundle = await build({ entryPoints: [`${root}scripts/templates/entry.tsx`], bundle: true, write: false, format: "esm", jsx: "automatic", alias: { "@": `${root}src` }, define: { "process.env.NODE_ENV": '"development"' }, logLevel: "error" });
const js = bundle.outputFiles[0]!.contents;
const globals = `${root}src/app/globals.css`;
const css = (await postcss([tailwind()]).process(readFileSync(globals, "utf8"), { from: globals })).css;
// The form script's second part: dropdowns on the previews.
const x1Js = await buildExtras();
const server = createServer((req, res) => {
  if (req.url?.startsWith("/forms/x1.js")) return void res.writeHead(200, { "content-type": "text/javascript" }).end(x1Js);
  if (req.url?.startsWith("/app.css")) return void res.writeHead(200, { "content-type": "text/css" }).end(css);
  if (req.url?.startsWith("/app.js")) return void res.writeHead(200, { "content-type": "text/javascript" }).end(js);
  res.writeHead(200, { "content-type": "text/html" }).end(`<!doctype html><link rel="stylesheet" href="/app.css"><body style="margin:0"><div id="root"></div><script type="module" src="/app.js"></script></body>`);
});
await new Promise<void>((r) => server.listen(0, r));
const base = `http://localhost:${(server.address() as { port: number }).port}`;
const browser = await pw.chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
const shots = process.env.SHOTS;

const inquiry = templateById("agency.project-inquiry")!;
// A template whose own style isn't Poster, for the card's own style.
const other = TEMPLATES.find((t) => templateTheme(t) === "midnight")!;

try {
  const page = await browser.newPage({ viewport: { width: 1360, height: 900 } });
  page.on("pageerror", (e) => check(false, `no page errors (${e.message})`));
  const shot = (name: string) => (shots ? page.screenshot({ path: `${shots}/${name}.png` }) : Promise.resolve());
  const sheet = page.getByRole("dialog", { name: inquiry.name });
  /** The preview's stage color, once the form has drawn. */
  const stage = async () => {
    await page.waitForFunction(() => !!document.querySelector("claritia-form")?.shadowRoot?.querySelector(".page"), null, { timeout: 10000 });
    await page.waitForTimeout(150);
    return page.evaluate(() => getComputedStyle(document.querySelector("claritia-form")!.shadowRoot!.querySelector(".page")!).backgroundColor);
  };
  /** The preview's send button color: a style shows in its button, with no page color around the form. */
  const button = async () => {
    await stage();
    return page.evaluate(() => getComputedStyle(document.querySelector("claritia-form")!.shadowRoot!.querySelector(".btn, button[type=submit]")!).backgroundColor);
  };
  const used = () => page.evaluate(() => (window as unknown as { calls: { path: string; body: Record<string, unknown> }[] }).calls.filter((c) => c.path === "/api/forms/templates").map((c) => c.body).at(-1));

  // ── From the website: Poster picked there ──
  await page.goto(`${base}/forms/templates/${templateSlug(inquiry)}?theme=poster`);
  await sheet.waitFor();
  check((await page.getByRole("button", { name: "Look", exact: true }).textContent())?.includes("Poster style") === true, "the style picked on the website is the look");
  check((await button()) === rgb(styleColors(themeById("poster")).accent), "the preview wears Poster");
  check((await stage()) === rgb(themeById("poster").card), "the form fills the preview in its own color, with no stage color around it");
  await shot("1-poster");
  await page.getByRole("button", { name: "Use form template" }).click();
  await page.waitForFunction(() => (window as unknown as { nav: unknown[] }).nav.length > 0);
  const a = await used();
  check(a?.theme === "poster" && !a.kitId && !a.plain, `Use template asks for Poster (${JSON.stringify(a)})`);

  // ── The style menu: another style ──
  await page.goto(`${base}/forms/templates/${templateSlug(inquiry)}?theme=poster`);
  await sheet.waitFor();
  await page.getByRole("button", { name: "Look", exact: true }).click();
  await page.getByRole("option", { name: /^Midnight/ }).click();
  check((await button()) === rgb(styleColors(themeById("midnight")).accent), "a style from the menu changes the preview");
  check(page.url().includes("theme=midnight"), "the address keeps the style");
  // ── A workspace brand, then Plain ──
  await page.getByRole("button", { name: "Look" }).click();
  await page.getByRole("option", { name: "acme.com" }).click();
  check((await stage()) === "rgb(204, 251, 241)", "a brand changes the preview to the brand's look");
  await page.getByRole("button", { name: "Use form template" }).click();
  await page.waitForFunction(() => (window as unknown as { nav: unknown[] }).nav.length > 0);
  const b = await used();
  check(b?.kitId === "11111111-1111-4111-8111-111111111111" && !b.theme, `Use template asks for the brand (${JSON.stringify(b)})`);
  await page.goto(`${base}/forms/templates/${templateSlug(inquiry)}`);
  await sheet.waitFor();
  await page.getByRole("button", { name: "Look" }).click();
  await page.getByRole("option", { name: "Plain" }).click();
  check((await stage()) === "rgb(255, 255, 255)", "Plain shows Claritia's plain look");
  await page.getByRole("button", { name: "Use form template" }).click();
  await page.waitForFunction(() => (window as unknown as { nav: unknown[] }).nav.length > 0);
  check((await used())?.plain === true, "Use template asks for plain");
  // Back to the style: one click on its chip.
  await page.goto(`${base}/forms/templates/${templateSlug(inquiry)}`);
  await sheet.waitFor();
  await page.getByRole("button", { name: "Look" }).click();
  await page.getByRole("option", { name: "Plain" }).click();
  await page.getByRole("button", { name: "Look" }).click();
  await page.getByRole("option", { name: `${themeById(templateTheme(inquiry)).name} style` }).click();
  check((await button()) === rgb(styleColors(themeById(templateTheme(inquiry))).accent), "the Look menu brings the style back");

  // ── From the gallery: a card opens in its own style ──
  await page.goto(`${base}/forms/templates`);
  await page.getByPlaceholder(/^Search/).fill(other.name);
  await page.getByRole("button", { name: `Preview ${other.name}`, exact: true }).first().click();
  await page.getByRole("dialog", { name: other.name }).waitFor();
  check((await button()) === rgb(styleColors(themeById("midnight")).accent), `a card opens in its own style, as the card shows (${other.name})`);
  await shot("2-card");
  const arts = await page.evaluate(() => [...document.querySelectorAll("img, [style]")].map((n) => (n as HTMLImageElement).src || (n as HTMLElement).style.backgroundImage || "").filter((s) => s.includes("form-art")));
  check(arts.length === 0, `the cards have no drawings (${arts.length})`);

  // A full name shows as first and last name, as its form asks it.
  const first = other.schema.pages[0]!.fields.find((f) => f.kind !== "hidden" && f.kind !== "statement" && f.kind !== "calc")!;
  const firstQ = first.kind === "name" && first.map === "name" ? "First name" : first.label;
  await page.keyboard.press("Escape");
  check(((await page.getByRole("button", { name: `Preview ${other.name}`, exact: true }).first().textContent()) ?? "").includes(firstQ), `a card shows the form as it opens (${firstQ})`);
  // Forms show no pictures (docs/diverse-forms-plan.md): no card has one, and a template with a welcome screen opens on
  // its words.
  await page.goto(`${base}/forms/templates`);
  await page.getByRole("button", { name: /^Preview / }).first().waitFor();
  check((await page.locator("button[aria-label^='Preview '] img").count()) === 0, "no card shows a picture");
  const welcome = TEMPLATES.find((x) => x.schema.cover)!;
  await page.getByPlaceholder(/^Search/).fill(welcome.name);
  await page.getByRole("button", { name: `Preview ${welcome.name}`, exact: true }).first().click();
  await page.waitForFunction(() => !!document.querySelector("claritia-form")?.shadowRoot?.querySelector("[data-cl-cover]:not([hidden]) [data-cl-start]"), null, { timeout: 10000 });
  check((await page.locator("claritia-form").evaluate((f) => f.shadowRoot!.querySelectorAll("img:not([data-cl-logo]),figure").length)) === 0, `it opens on its welcome screen, with no picture (${welcome.name})`);
  if (shots) await page.screenshot({ path: `${shots}/4-welcome-open.png` });
  // One page or multi-page in the sheet: Multi-page splits the form and Use template asks for it.
  const contact = templateById("general.contact-us")!;
  await page.goto(`${base}/forms/templates/${templateSlug(contact)}`);
  const pagesSheet = page.getByRole("dialog", { name: contact.name });
  await pagesSheet.waitFor();
  await pagesSheet.getByRole("radio", { name: "Multi-page" }).click();
  check((await pagesSheet.getByRole("list", { name: "Page list" }).locator("li").count()) === 2, "Multi-page splits the form in two");
  check(page.url().includes("pages=multi"), "the address keeps the pages");
  await stage();
  const bar = await page.evaluate(() => {
    const root = document.querySelector("claritia-form")!.shadowRoot!;
    const h = root.querySelector<HTMLElement>("[data-cl-step]:not([hidden]) > h2.heading")!;
    return { name: h.textContent, page: getComputedStyle(h).getPropertyValue("--cl-page"), pages: getComputedStyle(root.querySelector("[data-cl-progress]")!).getPropertyValue("--cl-pages") };
  });
  check(bar.name === "Your details" && bar.page === "1" && bar.pages === "2", `the form names its page and counts them (${JSON.stringify(bar)})`);
  await pagesSheet.getByRole("button", { name: "Use form template" }).click();
  await page.waitForFunction(() => (window as unknown as { nav: unknown[] }).nav.length > 0);
  check((await used())?.pages === "multi", "Use template asks for the pages shown");

  // ── The switch over the cards: every card changes, the pick is kept, and a card opens the way it shows ──
  await page.evaluate(() => localStorage.clear());
  await page.goto(`${base}/forms/templates`);
  const cards = page.locator("button[aria-label^='Preview ']");
  await cards.first().waitFor();
  /** The cards in view: how many show a progress bar, their heights, and any that spill. */
  const look = () =>
    cards.evaluateAll((els) => {
      const top = (els as HTMLElement[]).slice(0, 24);
      return { bars: top.filter((e) => (e.querySelector(".fc-bar") as HTMLElement).offsetHeight > 0).length, heights: [...new Set(top.map((e) => (e.querySelector(".fc") as HTMLElement).offsetHeight))], spill: top.filter((e) => e.scrollWidth > e.clientWidth + 1).length, n: top.length };
    });
  const grid = page.getByRole("radiogroup", { name: "Pages" });
  const one = await look();
  check(one.bars === 0 && one.heights.length === 1 && !one.spill, `the cards start on one page, all one height (${JSON.stringify(one)})`);
  await shot("6-one-page");
  await grid.getByRole("radio", { name: "Multi-page" }).click();
  const multi = await look();
  check(multi.bars === multi.n && multi.heights.length === 1 && !multi.spill, `Multi-page changes every card (${JSON.stringify(multi)})`);
  check(page.url().endsWith("?pages=multi"), "the address keeps the switch");
  await shot("7-multi-page");
  const name = (await cards.first().getAttribute("aria-label"))!.replace("Preview ", "");
  await cards.first().click();
  await page.getByRole("dialog", { name }).waitFor();
  check((await page.getByRole("list", { name: "Page list" }).locator("li").count()) > 1 && page.url().includes("pages=multi"), `a card opens the way it shows (${name})`);
  await page.goto(`${base}/forms/templates`);
  await cards.first().waitFor();
  check((await look()).bars === multi.n && (await page.getByRole("button", { name: "Layout", exact: true }).count()) === 0, "the pick is kept for next time, and the Layout menu is gone");
  await grid.getByRole("radio", { name: "One page" }).click();
  // The filters over the grid are dropdowns: a pick narrows the grid and its button counts it.
  await page.goto(`${base}/forms/templates`);
  const total = Number(((await page.getByText(/^[\d,]+ form templates$/).textContent()) ?? "").split(" ")[0]!.replace(",", ""));
  await page.getByRole("button", { name: "Features", exact: true }).click();
  await page.getByRole("option", { name: "Calculator" }).click();
  await page.keyboard.press("Escape");
  const after = Number(((await page.getByText(/^[\d,]+ form templates$/).textContent()) ?? "").split(" ")[0]!.replace(",", ""));
  check(after > 0 && after < total, `a Features pick narrows the grid (${total} to ${after})`);
  check(((await page.getByRole("button", { name: "Features", exact: true }).textContent()) ?? "").includes("1"), "the Features button counts its pick");
  // The Kind menu shows one kind of form, in the shape its form has.
  await page.goto(`${base}/forms/templates`);
  await page.getByRole("button", { name: "Kind", exact: true }).click();
  await page.getByRole("option", { name: "Time grid" }).click();
  await page.keyboard.press("Escape");
  const kinds = await page.evaluate(() => [document.querySelectorAll(".fc").length, document.querySelectorAll(".fc-k-times").length]);
  check(kinds[0]! > 5 && kinds[0] === kinds[1], `a Kind pick shows only that kind (${kinds.join(" of ")})`);
  if (shots) {
    await page.getByRole("button", { name: "Length", exact: true }).click();
    await page.screenshot({ path: `${shots}/5-dropdowns.png`, clip: { x: 300, y: 50, width: 700, height: 330 } });
  }
} finally {
  await browser.close();
  server.close();
}
if (failures.length) {
  console.log(`\ntemplates-check: ${failures.length} failed`);
  process.exit(1);
}
console.log("\ntemplates-check: all passed");
