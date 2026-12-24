// Templates in a real browser (docs/templates-page.md), with a fake database and server (scripts/templates/entry.tsx).
// Forms: a template opened from the website keeps the style picked there, on the old address too; a card opens in its
// own style; the style menu, a workspace brand and Plain each change the preview; Use template asks for the look
// shown; and the cards show the form itself, its real questions, with no drawing or page color around it. Then the page
// itself: the two sections, the list on the left with its counts, the starter kits, the filters, the search, more
// cards as it's scrolled, and a phone.
//   CHROMIUM_PATH=… node scripts/templates-check.ts   (SHOTS=dir saves screenshots)

import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { build } from "esbuild";
import postcss from "postcss";
import tailwind from "@tailwindcss/postcss";
import pw from "playwright-core";
import { templateById, templateSlug, templateTheme, TEMPLATES } from "../src/lib/forms/gallery/catalog.ts";
import { KITS } from "../src/lib/forms/gallery/kits.ts";
import { EMAIL_TEMPLATES } from "../src/lib/design/email/gallery/catalog.ts";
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
const bundle = await build({ entryPoints: [`${root}scripts/templates/entry.tsx`], bundle: true, write: false, format: "esm", jsx: "automatic", alias: { "@": `${root}src` }, define: { "process.env.NODE_ENV": '"development"', "process.env": "{}" }, logLevel: "error" });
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
  check(page.url().includes(`/templates/forms/${templateSlug(inquiry)}?theme=poster`), "the website's old address opens in Templates, with its style");
  check((await page.getByRole("button", { name: "Style", exact: true }).textContent())?.includes("Poster style") === true, "the style selected on the website is the style");
  check((await button()) === rgb(styleColors(themeById("poster")).accent), "the preview wears Poster");
  check((await stage()) === rgb(themeById("poster").card), "the form fills the preview in its own color, with no stage color around it");
  await shot("1-poster");
  await page.getByRole("button", { name: "Use template" }).click();
  await page.waitForFunction(() => (window as unknown as { nav: unknown[] }).nav.length > 0);
  const a = await used();
  check(a?.theme === "poster" && !a.kitId && !a.plain, `Use template asks for Poster (${JSON.stringify(a)})`);

  // ── Design from your own AI, over the template: closing it leaves the template open ──
  await page.goto(`${base}/templates/forms/${templateSlug(inquiry)}`);
  await sheet.waitFor();
  await sheet.getByRole("button", { name: "Design from your own AI" }).click();
  const own = page.getByRole("dialog", { name: "Design from your own AI" });
  await own.waitFor();
  await page.waitForTimeout(300);
  await shot("1b-own-ai");
  await page.keyboard.press("Escape");
  await own.waitFor({ state: "hidden" });
  check(await sheet.isVisible(), "a template offers Design from your own AI, and closing it leaves the template open");
  await sheet.getByRole("button", { name: "Design from your own AI" }).click();
  await own.getByRole("button", { name: "Cursor", exact: true }).click();
  await page.getByText("Connect Cursor").first().waitFor();
  await page.waitForTimeout(400);
  await shot("1c-own-steps");
  await page.keyboard.press("Escape");
  await page.getByText("Connect Cursor").first().waitFor({ state: "hidden" });
  check(await sheet.isVisible(), "an assistant's steps open over the template and close back to it");
  await page.goto(`${base}/templates/forms`);
  const heads = page.getByRole("button", { name: /^(Design from your own AI|Create with Tia)$/ });
  await heads.first().waitFor();
  check((await heads.allTextContents()).map((x) => x.trim()).join() === "Design from your own AI,Create with Tia", "Templates offers your own AI, then Tia");
  await shot("1d-gallery");

  // ── The style menu: another style ──
  await page.goto(`${base}/templates/forms/${templateSlug(inquiry)}?theme=poster`);
  await sheet.waitFor();
  await page.getByRole("button", { name: "Style", exact: true }).click();
  await page.getByRole("option", { name: /^Midnight/ }).click();
  check((await button()) === rgb(styleColors(themeById("midnight")).accent), "a style from the menu changes the preview");
  check(page.url().includes("theme=midnight"), "the address keeps the style");
  // ── A workspace brand, then Plain ──
  await page.getByRole("button", { name: "Style", exact: true }).click();
  await page.getByRole("option", { name: "acme.com" }).click();
  check((await stage()) === "rgb(204, 251, 241)", "a brand changes the preview to the brand's look");
  await page.getByRole("button", { name: "Use template" }).click();
  await page.waitForFunction(() => (window as unknown as { nav: unknown[] }).nav.length > 0);
  const b = await used();
  check(b?.kitId === "11111111-1111-4111-8111-111111111111" && !b.theme, `Use template asks for the brand (${JSON.stringify(b)})`);
  await page.goto(`${base}/templates/forms/${templateSlug(inquiry)}`);
  await sheet.waitFor();
  await page.getByRole("button", { name: "Style", exact: true }).click();
  await page.getByRole("option", { name: "Default" }).click();
  check((await stage()) === "rgb(255, 255, 255)", "Plain shows Claritia's plain look");
  await page.getByRole("button", { name: "Use template" }).click();
  await page.waitForFunction(() => (window as unknown as { nav: unknown[] }).nav.length > 0);
  check((await used())?.plain === true, "Use template asks for plain");
  // Back to the style: one click on its chip.
  await page.goto(`${base}/templates/forms/${templateSlug(inquiry)}`);
  await sheet.waitFor();
  await page.getByRole("button", { name: "Style", exact: true }).click();
  await page.getByRole("option", { name: "Default" }).click();
  await page.getByRole("button", { name: "Style", exact: true }).click();
  await page.getByRole("option", { name: `${themeById(templateTheme(inquiry)).name} style` }).click();
  check((await button()) === rgb(styleColors(themeById(templateTheme(inquiry))).accent), "the Style menu brings the style back");

  // ── From the gallery: a card opens in its own style ──
  await page.goto(`${base}/templates/forms`);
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
  await page.goto(`${base}/templates/forms`);
  await page.getByRole("button", { name: /^Preview / }).first().waitFor();
  check((await page.locator("button[aria-label^='Preview '] img").count()) === 0, "no card shows an image");
  const welcome = TEMPLATES.find((x) => x.schema.cover)!;
  await page.getByPlaceholder(/^Search/).fill(welcome.name);
  await page.getByRole("button", { name: `Preview ${welcome.name}`, exact: true }).first().click();
  await page.waitForFunction(() => !!document.querySelector("claritia-form")?.shadowRoot?.querySelector("[data-cl-cover]:not([hidden]) [data-cl-start]"), null, { timeout: 10000 });
  check((await page.locator("claritia-form").evaluate((f) => f.shadowRoot!.querySelectorAll("img:not([data-cl-logo]),figure").length)) === 0, `it opens on its welcome screen, with no image (${welcome.name})`);
  if (shots) await page.screenshot({ path: `${shots}/4-welcome-open.png` });
  // One page or multi-page in the sheet: Multi-page splits the form and Use template asks for it.
  const contact = templateById("general.contact-us")!;
  await page.goto(`${base}/templates/forms/${templateSlug(contact)}`);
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
  check(bar.name === "Your message" && bar.page === "1" && bar.pages === "2", `the form names its page and counts them (${JSON.stringify(bar)})`);
  // Customize with Tia: a suggestion fills her box, and sending makes the form with the request kept for her.
  const tia = pagesSheet.getByRole("region", { name: "Tia" });
  check(/Every part of this form can be adjusted by asking Tia/.test(await tia.innerText()), "Tia says every part of the form can be adjusted by asking her");
  check(await tia.getByRole("button", { name: "Send" }).isDisabled(), "an empty request can't be sent");
  await tia.getByRole("button", { name: "Translate the form into Spanish" }).click();
  check((await tia.getByRole("textbox").inputValue()) === "Translate the form into Spanish", "a suggestion fills her box");
  if (shots) await page.screenshot({ path: `${shots}/tia.png` });
  await tia.getByRole("textbox").press("Enter");
  await page.waitForFunction(() => (window as unknown as { nav: string[][] }).nav.some((n) => n[0] === "forms" && n[1] === "f1"));
  check((await page.evaluate(() => sessionStorage.getItem("clr-first-ask:f1"))) === "Translate the form into Spanish", "sending makes the form and keeps the request for Tia");
  await page.evaluate(() => { sessionStorage.clear(); (window as unknown as { nav: unknown[]; calls: unknown[] }).nav.length = 0; (window as unknown as { calls: unknown[] }).calls.length = 0; });
  await page.goto(`${base}/templates/forms/${templateSlug(contact)}?pages=multi`);
  await pagesSheet.waitFor();
  await pagesSheet.getByRole("button", { name: "Use template" }).click();
  await page.waitForFunction(() => (window as unknown as { nav: unknown[] }).nav.length > 0);
  check((await used())?.pages === "multi", "Use template asks for the pages shown");

  // ── The switch over the cards: every card changes, the pick is kept, and a card opens the way it shows ──
  await page.evaluate(() => localStorage.clear());
  await page.goto(`${base}/templates/forms`);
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
  check(page.url().endsWith("/templates/forms?pages=multi"), "the address keeps the switch");
  await shot("7-multi-page");
  const name = (await cards.first().getAttribute("aria-label"))!.replace("Preview ", "");
  await cards.first().click();
  await page.getByRole("dialog", { name }).waitFor();
  check((await page.getByRole("list", { name: "Page list" }).locator("li").count()) > 1 && page.url().includes("pages=multi"), `a card opens the way it shows (${name})`);
  await page.goto(`${base}/templates/forms`);
  await cards.first().waitFor();
  check((await look()).bars === multi.n && (await page.getByRole("button", { name: "Layout", exact: true }).count()) === 0, "the pick is kept for next time, and the Layout menu no longer exists");
  await grid.getByRole("radio", { name: "One page" }).click();
  // Behind Filters are dropdowns: a pick narrows the cards and its button counts it.
  const count = async () => Number((await page.getByRole("status").first().textContent())!.replace(",", ""));
  const choice = (key: string) => page.locator(`[data-choice="${key}"]`);
  await page.goto(`${base}/templates/forms`);
  await cards.first().waitFor();
  const total = await count();
  check(total === TEMPLATES.length, `it opens on every template (${total})`);
  await page.getByRole("button", { name: "Filters", exact: true }).click();
  await page.getByRole("button", { name: "Features", exact: true }).click();
  await page.getByRole("option", { name: "Calculator" }).click();
  await page.keyboard.press("Escape");
  const after = await count();
  check(after > 0 && after < total, `a Features pick narrows the cards (${total} to ${after})`);
  check(((await page.getByRole("button", { name: "Features", exact: true }).textContent()) ?? "").includes("1") && ((await page.getByRole("button", { name: /^Filters/ }).textContent()) ?? "").includes("1"), "the Features and Filters buttons count the pick");
  await page.getByRole("button", { name: "Clear", exact: true }).click();
  check((await count()) === total, "Clear shows them all again");
  // The Kind menu shows one kind of form, in the shape its form has.
  await page.getByRole("button", { name: "Format", exact: true }).click();
  await page.getByRole("option", { name: "Availability grid" }).click();
  await page.keyboard.press("Escape");
  const kinds = await page.evaluate(() => [document.querySelectorAll(".fc").length, document.querySelectorAll(".fc-k-times").length]);
  check(kinds[0]! > 5 && kinds[0] === kinds[1], `a Kind pick shows only that kind (${kinds.join(" of ")})`);

  // ── The list on the left: a category opens into its smaller groups, beside an industry ──
  await page.goto(`${base}/templates/forms`);
  await cards.first().waitFor();
  const says = async (key: string) => Number((await choice(key).locator("span").last().textContent())!.replace(",", ""));
  const booking = await says("family:booking");
  await choice("family:booking").click();
  check((await count()) === booking && page.url().includes("family=booking"), `a category shows as many as it says (${booking})`);
  const inside = page.locator('[data-choice^="category:"]');
  check((await inside.count()) > 1, `the selected category opens into its smaller groups (${await inside.count()})`);
  const first1 = (await inside.first().getAttribute("data-choice"))!;
  const says1 = await says(first1);
  await choice(first1).click();
  check((await count()) === says1 && says1 < booking, `a smaller group narrows it (${booking} to ${says1})`);
  await choice(first1).click();
  check((await count()) === booking, "selected again, it goes back to its category");
  const estate = await says("industry:real_estate");
  await choice("industry:real_estate").click();
  check((await count()) === estate && estate < booking, `an industry narrows the category (${estate})`);
  check((await page.getByRole("heading", { level: 2 }).textContent())?.startsWith("Booking, Real estate") === true, "the heading says what's shown");
  await shot("8-list");
  await choice("all").click();
  check((await count()) === total && page.url().endsWith("/templates/forms"), "All templates clears the picks and the address");

  // ── Starter kits: all of them, one open, and its forms ──
  await choice("kits").click();
  const kitCards = page.locator("button[aria-label^='Open ']");
  check((await kitCards.count()) === KITS.length, `Starter kits shows every kit (${await kitCards.count()})`);
  await kitCards.first().click();
  const kitPage = page.getByRole("dialog", { name: KITS[0]!.name });
  check(await kitPage.getByRole("button", { name: "Design from your own AI" }).isVisible(), "a kit offers Design from your own AI");
  await kitPage.waitFor();
  check((await kitPage.getByRole("list", { name: "Included forms" }).getByRole("button").count()) === KITS[0]!.templates.length, "a kit lists its forms");
  await shot("9-kit");
  await kitPage.getByRole("button", { name: /^Preview / }).first().click();
  await page.getByRole("dialog", { name: templateById(KITS[0]!.templates[0]!)!.name }).waitFor();
  await page.keyboard.press("Escape");
  await kitPage.waitFor();
  await kitPage.getByRole("button", { name: `Add ${KITS[0]!.templates.length} forms` }).click();
  await page.waitForFunction(() => (window as unknown as { nav: string[][] }).nav.some((n) => n[0] === "forms"));
  check(await page.evaluate((id) => (window as unknown as { calls: { path: string; body: { kit?: string } }[] }).calls.some((c) => c.path === "/api/forms/templates/kit" && c.body.kit === id), KITS[0]!.id), "Add makes the whole kit");

  // ── The search, and no match ──
  await page.goto(`${base}/templates/forms`);
  await cards.first().waitFor();
  await page.getByPlaceholder("Search form templates").fill("zebra crossing permit");
  await page.getByText("No matches").waitFor();
  await page.getByRole("button", { name: "Contact us", exact: true }).waitFor({ timeout: 5000 });
  check((await page.getByLabel("Form description").inputValue()) === "zebra crossing permit", "with no match, the words become a description to build from, with the closest template beside it");
  await page.getByRole("button", { name: "Clear filters" }).click();
  check((await count()) === total, "Clear filters brings them all back");

  // ── More cards as it's scrolled ──
  const before = await cards.count();
  await page.locator("[data-page-body]").evaluate((el) => el.scrollTo(0, el.scrollHeight));
  await page.waitForFunction((n) => document.querySelectorAll("button[aria-label^='Preview ']").length > n, before);
  check(before < total, `the cards come in as it's scrolled (${before}, then ${await cards.count()})`);

  // ── The two sections ──
  await page.getByRole("tab", { name: "Emails" }).click();
  await page.getByRole("button", { name: "Preview Monthly newsletter", exact: true }).waitFor();
  check(page.url().endsWith("/templates/emails") && (await count()) === EMAIL_TEMPLATES.length, `Emails shows every email (${EMAIL_TEMPLATES.length})`);
  const offers = await says("use:offers");
  await choice("use:offers").click();
  check((await count()) === offers && page.url().endsWith("?use=offers"), `a use case shows as many as it says (${offers})`);
  await page.locator("iframe").first().waitFor();
  await shot("10-emails");
  await cards.first().click();
  const email = page.getByRole("dialog");
  await email.getByRole("button", { name: "Use template" }).waitFor();
  check(/\/templates\/emails\/[a-z0-9-]+$/.test(page.url()), "an open email has its own address");
  await page.keyboard.press("Escape");
  await email.waitFor({ state: "detached" });
  check((await count()) === offers, "Escape goes back to the picks");
  await page.goto(`${base}/emails/templates/open-house`);
  await page.getByRole("dialog", { name: "Open house" }).waitFor();
  check(page.url().endsWith("/templates/emails/open-house"), "the old address of an email opens it here");
  await page.goBack();

  // ── A phone: the list becomes two menus, and nothing runs off the side ──
  await page.setViewportSize({ width: 390, height: 844 });
  for (const at of ["forms", "emails", "forms?view=kits", `forms/${templateSlug(inquiry)}`, "emails/open-house"]) {
    await page.goto(`${base}/templates/${at}`);
    await page.getByRole(at.includes("/") ? "dialog" : "tab").first().waitFor();
    await page.waitForTimeout(300);
    const wide = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>("[data-page-body], [data-wizard] *")].filter((e) => e.scrollWidth > e.clientWidth + 1 && ["auto", "scroll"].includes(getComputedStyle(e).overflowX)).length);
    check(wide === 0, `nothing runs off the side at 390 px (${at})`);
    if (shots) await page.screenshot({ path: `${shots}/phone-${at.replace(/\W+/g, "-")}.png` });
  }
  await page.goto(`${base}/templates/forms`);
  await cards.first().waitFor();
  await page.getByRole("button", { name: "Category", exact: true }).click();
  await page.getByRole("option", { name: /^Events/ }).click();
  check(page.url().includes("family=events") && ((await page.getByRole("button", { name: "Category", exact: true }).textContent()) ?? "").includes("Events"), "on a phone the Category menu picks a category");
} finally {
  await browser.close();
  server.close();
}
if (failures.length) {
  console.log(`\ntemplates-check: ${failures.length} failed`);
  process.exit(1);
}
console.log("\ntemplates-check: all passed");
