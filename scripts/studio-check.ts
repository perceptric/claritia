// Form Studio in a real browser (docs/studio-v2-plan.md), with a stand-in server (scripts/studio/entry.ts). Add a brand
// opens first: it reads the site, shows "Confirm your brand" with its real logo and name, and only then reads its look.
// Tia builds the form into the live preview and the chat is saved with it; once built, a change lands with no setup
// question. Edit works right on the form (pick, type, the floating bar, undo) with nothing covering the bar; Code, On
// submission and Publish work, the published page runs in the form script, each form keeps its own chats with Tia
// (one bar under the form, chats that slide up from it), the look is one card with one gallery, and the Welcome screen
// is edited like any page (never a field from Page 1). Before there's a form the templates have
// the whole width; the page's header holds the one Preview (and Back to editor) and the one ⋯; Restart sits in Preview.
//   CHROMIUM_PATH=… node scripts/studio-check.ts   (SHOTS=dir saves screenshots)

import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { build } from "esbuild";
import postcss from "postcss";
import tailwind from "@tailwindcss/postcss";
import { THEMES } from "../src/lib/forms/gallery/themes.ts";
import { styleCssById } from "../src/lib/studio/styleCss.ts";
import pw from "playwright-core";
import { checkForm, type Form } from "../src/lib/forms/schema.ts";
import { pageForm, type PageAfter } from "../src/lib/studio/page.ts";
import { servedForm } from "../src/lib/studio/guard.ts";
import { buildExtras, buildForms, buildLogos } from "./build-forms.mts";
import { BAD_CSS, BAD_HTML } from "./studio/badForm.ts";

const BAD_ID = "99999999-9999-4999-8999-999999999999";

const failures: string[] = [];
const check = (ok: boolean, what: string) => {
  if (!ok) failures.push(what);
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
};

const root = new URL("..", import.meta.url).pathname;
const bundle = await build({ entryPoints: [`${root}scripts/studio/entry.ts`], bundle: true, write: false, format: "esm", logLevel: "error" });
const js = bundle.outputFiles[0]!.contents;
const globals = `${root}src/app/globals.css`;
const css = (await postcss([tailwind()]).process(readFileSync(globals, "utf8"), { from: globals })).css;
const x1Js = await buildExtras();
const formsJs = await buildForms(x1Js);
const logosJs = await buildLogos();
// The live form: the published body comes from the studio's Publish (set below), answers are kept.
let live: Form | null = null;
const sends: { answers: Record<string, unknown> }[] = [];
const page = `<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="/app.css"><style>html,body{height:100%;margin:0}#studio{height:100%;display:flex;flex-direction:column}</style></head><body><div id="studio"></div><script type="module" src="/app.js"></script></body></html>`;
const LIVE_ID = "33333333-3333-4333-8333-333333333333";
const server = createServer((req, res) => {
  const body = () => new Promise<string>((r) => { let b = ""; req.on("data", (c) => (b += c)); req.on("end", () => r(b)); });
  const json = (o: unknown) => res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(o));
  if (req.url === "/forms/v1.js") return void res.writeHead(200, { "content-type": "text/javascript" }).end(formsJs);
  if (req.url?.startsWith("/forms/x1.js")) return void res.writeHead(200, { "content-type": "text/javascript" }).end(x1Js);
  if (req.url?.startsWith("/forms/logos.js")) return void res.writeHead(200, { "content-type": "text/javascript" }).end(logosJs);
  if (req.url === `/live`) return void res.writeHead(200, { "content-type": "text/html" }).end(`<!doctype html><html><head><meta charset="utf-8"><script src="/forms/v1.js"></script></head><body style="margin:0"><claritia-form form-id="${LIVE_ID}" host="http://localhost:${(server.address() as { port: number }).port}"></claritia-form></body></html>`);
  if (req.url === `/api/forms/${LIVE_ID}`) return json({ id: LIVE_ID, version: 1, status: "live", body: live ? servedForm(live) : live, tokens: {}, logo_url: "https://cdn.example/logo.svg" });
  if (req.url === `/api/forms/${LIVE_ID}/submit`) return void body().then((b) => (sends.push(JSON.parse(b)), json({ id: "s1" })));
  if (req.url?.startsWith(`/api/forms/${LIVE_ID}/seen`)) return json({});
  if (req.url === `/api/forms/${LIVE_ID}/upload`) return void body().then(() => json({ token: "up_11111111-1111-4111-8111-111111111111:day.png" }));
  if (req.url?.startsWith("/app.css")) return void res.writeHead(200, { "content-type": "text/css" }).end(css);
  if (req.url?.startsWith("/app.js")) return void res.writeHead(200, { "content-type": "text/javascript" }).end(js);
  res.writeHead(200, { "content-type": "text/html" }).end(page);
});
await new Promise<void>((r) => server.listen(0, r));
const port = (server.address() as { port: number }).port;
const browser = await pw.chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
const shots = process.env.SHOTS;
try {
  const p = await browser.newPage({ viewport: { width: 1360, height: 860 } });
  const errors: string[] = [];
  p.setDefaultTimeout(8000);
  p.on("pageerror", (e) => errors.push((e.stack ?? e.message).split("\n").slice(0, 5).join(" ")));
  await p.goto(`http://localhost:${port}/`);
  const $ = (sel: string, o?: { hasText: string }) => p.locator(`#studio ${sel}`, o);
  const sh = (fn: string) => p.evaluate(fn);
  const calls = () => p.evaluate(() => (window as unknown as { calls: { mode: string; body: unknown }[] }).calls);
  const idle = () => p.waitForFunction(() => !document.querySelector("#studio")!.shadowRoot!.querySelector(".msg.ai .tia.working"), null, { timeout: 15000 });
  const form = p.locator("#studio").locator("#host");
  // The views: the editor (always), Preview from the page's header, and On submission as the last step.
  const previewing = () => p.evaluate(() => !!(window as unknown as { studioState: { previewing?: boolean } | null }).studioState?.previewing);
  // Logic opens and shuts from the page header's Logic tab, which drives the Studio through its control.
  const logic = () => p.locator("#hdrLogic").click();
  // The pages are chips above the form, the Thank-you page last: a click opens that page, with its questions listed.
  const page = (n: number) => $("#topSteps .ts").nth(n).click();
  const toEnd = () => $("#topSteps .ts").last().click();
  const toPreview = async () => { if (!(await previewing())) await p.locator("#hdrPreview").click(); };
  const toEdit = async () => { if (await previewing()) await p.locator("#hdrPreview").click(); };
  // The Ending page holds what happens after the send: Ending type and its settings in the panel.
  const toAfter = async () => { await toEdit(); if (await $("#thread").isVisible()) await $("#thFold").click(); await toEnd(); };
  // Add field is the last row under the open page in the pages list (docs/redesign-plan.md R2).
  // The editor at 1440 and 1024 wide, light and dark: nothing runs past the edge of its panel, row or bar (CLAUDE.md),
  // and with SHOTS set each is saved.
  const views = async (name: string) => {
    const out: string[] = [];
    for (const width of [1440, 1024]) {
      for (const theme of ["light", "dark"]) {
        await p.setViewportSize({ width, height: 900 });
        await p.evaluate((t) => document.documentElement.setAttribute("data-theme", t), theme);
        await p.waitForTimeout(350);
        const spill = await p.evaluate(() => {
          const r = document.querySelector("#studio")!.shadowRoot!;
          const boxes = [...r.querySelectorAll(".pscroll, .steps, .bar, #fbar, .adds, .lside, .tiabar, .lcard, .ptabs, .guide, .rule")].filter((b) => (b as HTMLElement).offsetParent);
          return boxes.flatMap((b) => { const br = b.getBoundingClientRect(); return [...b.querySelectorAll("button, input, .fv, .why, .dd, span")].filter((x) => { const xr = x.getBoundingClientRect(); return xr.width > 0 && (xr.right > br.right + 1 || xr.left < br.left - 1) && getComputedStyle(b).overflowX !== "auto"; }).map((x) => `${(b as HTMLElement).className || b.id}>${(x.textContent || x.getAttribute("aria-label") || x.tagName).trim().slice(0, 24)}`); });
        });
        out.push(...spill.map((x) => `${width} ${theme}: ${x}`));
        if (shots) await p.screenshot({ path: `${shots}/v-${name}-${width}-${theme}.png` });
      }
    }
    await p.setViewportSize({ width: 1360, height: 860 });
    await p.evaluate(() => document.documentElement.removeAttribute("data-theme"));
    await p.waitForTimeout(200);
    check(out.length === 0, `${name}: nothing runs past its box at 1440 and 1024, light and dark (${[...new Set(out)].slice(0, 6).join("; ")})`);
  };
  const addField = async () => { if (await $("#adds").isHidden()) { await $("#canvas").click({ position: { x: 6, y: 6 } }); await $("#stepBar .pg.on ~ [data-adds]").first().click(); } };
  // Add a question beside the picked one: "/" keeps the pick, so the new question lands after it.
  const addAfter = () => p.keyboard.press("/");
  // Add a question opens on the common types; the rest are a click (or a search) away.
  const addType = async (t: string) => { await addField(); if (!(await $(`#addList [data-add='${t}']`).count())) await $("#addAll").click(); await $(`#addList [data-add='${t}']`).click(); };
  // A row on the panel that shows its value and opens in place (docs/forms-redesign-plan.md B6, B7).
  const openFold = async (id: string) => { const b = $(`#pscroll [data-fold='${id}']`); if ((await b.getAttribute("aria-expanded")) !== "true") await b.click(); };
  const addPageNow = async () => { await $("#pageTools [data-add-page]").click(); await $(".menu .mi").filter({ hasText: /^Page/ }).first().click(); await p.keyboard.press("Escape"); };

  // 0. While the form loads, the canvas is blank: the templates never flash before a form
  await p.waitForFunction(() => !!document.querySelector("#studio")?.shadowRoot?.getElementById("empty"));
  check(await $("#empty").isHidden(), "nothing shows on the canvas while the form loads");

  // 1. A new workspace opens on the templates: every one, by family and search, with nothing covering them
  await $("#tplGrid .tpl").first().waitFor();
  check((await $("#brandDlg").count()) === 0 && (await $("#tpls").isVisible()), "an empty form shows the templates, with no dialog over them");
  check((await $("#tools").isHidden()) && (await $("#panel").isHidden()) && (await $("#devGrp").isHidden()) && (await $("#bar").isHidden()) && (await p.locator("#hdrPreview").isDisabled()), "the templates have the whole width: no bar, pages, Add field, Design, Logic, panel, devices or Preview before there's a form");
  const tplAll = await $("#tplGrid .tpl").count();
  check(tplAll === 48 && /^Search [1-9]\d{2,} /.test((await $("#tplQ").getAttribute("placeholder"))!), "the templates show 48 at a time, out of hundreds");
  await $("#tplMore").click();
  check((await $("#tplGrid .tpl").count()) === 144, "Show more adds more templates");
  const famRow = (t: RegExp) => $(".menu.tplfams .mi").filter({ hasText: t });
  await $("#tplFam").click();
  const booking = Number(await famRow(/^Booking/).locator(".mst").textContent());
  check((await $(".menu.tplfams .mi").count()) > 8 && (await famRow(/^All categories/).getAttribute("aria-checked")) === "true", "the categories are one dropdown, with all of them selected at first");
  await $("#tplFam").click();
  check((await $(".menu.tplfams").count()) === 0, "a second click shuts the categories");
  await $("#tplFam").click();
  await famRow(/^Booking/).click();
  check((await $("#tplFam").textContent())!.trim() === "Booking" && booking > 4 && (await $("#tplGrid .tpl").count()) === Math.min(48, booking), "a category picks its templates, and the dropdown shows its name");
  await $("#tplFam").click();
  await famRow(/^All categories/).click();
  // The Kind menu beside it: one kind of form, each card in that kind's own shape.
  await $("#tplKind").click();
  await famRow(/^Checklist/).click();
  const kindCards = await $("#tplGrid").evaluate((g) => [g.querySelectorAll(".tpl").length, g.querySelectorAll(".tpl .fc-k-checklist .fc-marks").length]);
  check((await $("#tplKind").textContent())!.trim() === "Checklist" && kindCards[0]! > 9 && kindCards[1]! > 5, `a kind picks its forms (${kindCards.join(", ")})`);
  await $("#tplKind").click();
  await famRow(/^All types/).click();
  await $("#tplQ").fill("patient intake");
  const hits = await $("#tplGrid .tpl .t-nm").allTextContents();
  check(hits.length > 0 && hits.length < 40, `search narrows the templates (${hits.length})`);
  await $("#tplQ").fill("zzzz no such form");
  check((await $("#tplGrid").textContent())!.includes("No templates match"), "a search with no match says so");
  await $("#tplQ").fill("");
  const tplBox = await $("#tpls").evaluate((e) => [...e.querySelectorAll(".tpl")].every((c) => c.scrollWidth <= c.clientWidth + 1));
  check(tplBox, "no template card spills out of its box");
  if (shots) await p.screenshot({ path: `${shots}/0-templates.png` });
  // One page or Multi-page: every card changes at once, at the same height, and a card opens the way it shows
  const tplLook = () => $("#tplGrid").evaluate((g) => { const cs = [...g.querySelectorAll<HTMLElement>(".tpl")].slice(0, 12); return { n: cs.length, bars: cs.filter((c) => c.querySelector<HTMLElement>(".fc-bar")!.offsetHeight > 0).length, heights: new Set(cs.map((c) => c.querySelector<HTMLElement>(".fc")!.offsetHeight)).size, pages: cs.filter((c) => /pages$/.test(c.querySelector<HTMLElement>(".t-mt")!.innerText)).length }; });
  const asOne = await tplLook();
  await $("#tplPages button").filter({ hasText: "Multi-page" }).click();
  const asMulti = await tplLook();
  check(asOne.bars === 0 && asOne.pages === 0 && asMulti.bars === asMulti.n && asMulti.pages === asMulti.n && asOne.heights === 1 && asMulti.heights === 1, `the switch changes every card between one page and pages (${JSON.stringify([asOne, asMulti])})`);
  if (shots) await p.screenshot({ path: `${shots}/0-templates-multi.png` });
  await $("#tplGrid .tpl").first().click();
  await $("#peekBar").waitFor();
  check((await form.locator("[data-cl-step]").count()) > 1 && (await form.locator("[data-cl-progress]").count()) === 1, "a card opens in pages when it shows pages");
  if (shots) await p.screenshot({ path: `${shots}/0c-peek-multi.png` });
  await $("#peekBack").click();
  await $("#tplPages button").filter({ hasText: "One page" }).click();
  // An order open for a look works as it will live: an item picked shows in the total beside the questions
  await $("#tplQ").fill("gala tickets");
  await p.waitForTimeout(250);
  await $("#tplGrid .tpl[data-tpl='nonprofit.gala-tickets']").click();
  await $("#peekBar").waitFor();
  const paid = form.locator(".price [data-cl-num]");
  const before = await paid.first().textContent();
  await form.getByLabel("One more One seat").click();
  await form.getByLabel("One more Pair of seats").click();
  check(before === "$0.00" && (await paid.first().textContent()) === "$725.00" && (await form.locator(".xt, .xq").count()) > 0, `an order adds up as its items are selected (${before}, ${await paid.first().textContent()})`);
  await $("#peekBack").click();
  await $("#tplQ").fill("");
  await p.waitForTimeout(250);
  // A click opens the template itself, before anything is made
  const peekName = (await $("#tplGrid .tpl .t-nm").first().textContent())!;
  await $("#tplGrid .tpl").first().click();
  await $("#peekBar").waitFor();
  check((await $("#peekName").textContent()) === peekName && (await form.locator("input, select, textarea").count()) > 1, "a template opens in full before it's used");
  check(!(await calls()).some((c) => c.mode === "useTemplate") && !(await calls()).some((c) => c.mode === "saveChat" && JSON.stringify(c.body).includes("data-cl")), "opening a template makes nothing and saves nothing");
  check((await p.locator("#hdrPreview").isDisabled()) && (await $("#restartBtn").isHidden()) && (await $("#topSteps .ts").first().isVisible()), "a template open for a look has its own bar and its pages; the header's Preview waits for a form");
  if (shots) await p.screenshot({ path: `${shots}/0b-peek.png` });
  await $("#peekBack").click();
  await $("#tplGrid .tpl").first().waitFor();
  check(await $("#peekBar").isHidden() && (await form.locator("input").count()) === 0, "All templates goes back to the list, with the form still empty");

  // 1b. No brand yet: the bar waits, and the empty chat's button opens the one theme gallery: your brands, then styles
  check((await $("#askIn").getAttribute("placeholder")) === "Choose your brand or a theme to begin" && (await $("#send").isDisabled()) && !(await $("#thread").isVisible()), "the bar waits for a brand, and the chat starts folded over the templates");
  await $("#askIn").click();
  await $("#ownSite").waitFor();
  check(!(await $("#thread").isVisible()), "with no look yet, a click on the bar opens the theme gallery itself");
  check((await $("#chat").count()) === 0 && (await $("#work > #thread").count()) === 1, "Tia's chat is a column beside the form, in the panel's place");
  check((await $("#themeDlg .tsec").first().textContent()) === "Your brands" && (await $("#themeDlg .tcard").count()) >= 36, "the theme gallery puts your brands first, then every style");
  if (shots) await p.screenshot({ path: `${shots}/0-look-menu.png` });

  // 2. Use your own brand: the site is learned on its own screen, its name and logo confirmed before the look
  await $("#ownSite").fill("nope.dev");
  await $("#ownSite").press("Enter");
  await $("#brandDlg .learn").waitFor();
  check(((await $("#brandDlg .lsteps").textContent()) ?? "").includes("Opening nope.dev"), "the learning screen opens on the site typed in the gallery");
  await $("#dlgBody .err").waitFor();
  check((await $("#dlgBody").textContent())!.includes("Retry in a browser"), "a site that can't be read offers the browser read");
  await $("#dlgSite").fill("finch.care");
  await $("#dlgBody button[type=submit]").click();
  await $("#dlgName").waitFor();
  check((await $("#dlgName").inputValue()) === "Finch", "the name comes from the site");
  check(((await $("#dlgBody .confirm img").getAttribute("src")) ?? "").startsWith("data:image/png"), "the real logo shows before confirming");
  check(!(await calls()).some((c) => c.mode === "look"), "the look isn't read before the brand is confirmed");
  if (shots) await p.screenshot({ path: `${shots}/1-confirm.png` });
  await $("#dlgBody button").filter({ hasText: "Use this brand" }).click();
  await $("#brandDlg .lsteps li.now").filter({ hasText: "Detecting colors" }).waitFor();
  check(await $("#send").isDisabled(), "send waits while the brand's look is read");
  if (shots) await p.screenshot({ path: `${shots}/1b-learning.png` });
  await $("#learnDone").waitFor();
  check(await $("#brandDlg .learn.painted").isVisible(), "the sketch of the site ends painted in the brand's look");
  check(((await $("#brandDlg .lfound").textContent()) ?? "").includes("Main"), "what was found shows under the sketch");
  if (shots) await p.screenshot({ path: `${shots}/1c-learned.png` });
  await $("#learnDone").click();
  await $("#brandDlg").waitFor({ state: "detached" });
  check((await calls()).some((c) => c.mode === "confirm" && (c.body as { logoUrl: string }).logoUrl === "https://finch.care/logo.png"), "confirming saves the name and the logo's address");
  check((await $("#chatPick").count()) === 0 && (await $("#work > *").count()) === 3, "the screen is the form and one panel (or the chat in its place), with no pages column");
  await p.waitForFunction(() => !document.querySelector("#studio")!.shadowRoot!.getElementById("send")!.hasAttribute("disabled"));
  check((await calls()).some((c) => c.mode === "look"), "the look is read after confirming");
  check((await $("#msgs").textContent())!.includes("soft green"), "what Tia found in the look shows in the chat");
  await $("#askIn").click();
  check((await $("#thread").isVisible()) && (await $("#askIn").getAttribute("placeholder")) === "Describe the form", "once there's a look, the bar is ready and a click opens Tia's chat");
  check((await $(".starts button").first().textContent()) === "A new patient booking form", "an empty chat offers the industry's starting ideas");
  check((await $("#profileBtn").textContent())!.includes("Healthcare and dental in United States, English and Spanish"), "the site's industry, country and languages show under the brand");
  await $("#profileBtn").click();
  await $("#layer .menu .mi").filter({ hasText: "Hospitality and events" }).click();
  check((await $("#profileBtn").textContent())!.startsWith("Hospitality and events") && (await calls()).some((c) => c.mode === "keepProfile" && (c.body as { profile: { industry: string } }).profile.industry === "events"), "one click changes the industry, and it's kept on the brand");
  check((await $(".starts button").first().textContent()) === "An RSVP with a plus-one", "the ideas follow the industry");

  // 3. Tia builds the form; the chat is saved with it
  await $("#askIn").fill("A daily check-in");
  await $("#askIn").press("Enter");
  await idle();
  const first = (await calls()).find((c) => c.mode === "tia")!.body as { content: string }[];
  const opts1 = (await calls()).find((c) => c.mode === "tiaOpts")!.body as { brand: string; built: boolean };
  check(first.at(-1)!.content.includes("[NOTHING BUILT YET]") && !opts1.built, "the first message says nothing is built");
  check(opts1.brand.includes("[Industry: Hospitality and events, US. Write the form in English"), "Tia gets the industry's recipe in the brand block");
  check(opts1.brand.includes("<brand_css>") && !first.at(-1)!.content.includes("<brand_css>"), "the brand's CSS goes once in the cached brand block, not in each message");
  check(await form.locator("#title").isVisible(), "the form draws in the preview");
  check((await form.locator("#photo input[type=file]").count()) === 1 && (await form.locator("#photo .label").textContent())!.includes("A photo of your day"), "a Claritia block shows in the preview with its label, as the live form draws it");
  const logo = await p.evaluate(() => (document.querySelector("#studio")!.shadowRoot!.getElementById("host")!.shadowRoot!.querySelector("img[data-cl-logo]") as HTMLImageElement | null)?.src ?? "");
  check(logo.startsWith("data:image/png"), "the form shows the brand's real logo");
  check((await p.evaluate(() => (window as unknown as { studioState: { name: string } }).studioState.name)) === "Daily check-in", "the chat takes the form's name");
  check((await $(".msg.ai .who").first().textContent())!.includes("Tia") && !(await $("#app").textContent())!.includes("Claude"), "the chat is Tia, and Claude isn't named");
  await p.waitForFunction(() => Object.values((window as unknown as { saved: Record<string, { body?: { html: string } }> }).saved).some((c) => c.body?.html.includes('id="title"')));
  check(true, "the form is saved");
  await p.waitForFunction(() => Object.values((window as unknown as { threads: Record<string, { title: string; messages: unknown[] }[]> }).threads).some((l) => l.some((t) => t.title === "A daily check-in" && t.messages.length === 2)));
  check((await $("#thTitle").textContent()) === "A daily check-in" && (await $("#thWho").textContent()) === "Started by you", "the first message starts a chat on this form, named after it, and it's kept");
  if (shots) await p.screenshot({ path: `${shots}/2-built.png` });

  // 4. Built is built: a change lands with no setup question
  check((await $("#askIn").getAttribute("placeholder")) === "Describe the change you want", "a built form asks for changes");
  await $("#askIn").fill("Call the title How was today?");
  await $("#askIn").press("Enter");
  await idle();
  const second = ((await calls()).filter((c) => c.mode === "tia")[1]!.body as { content: string }[]).at(-1)!.content;
  check(second.includes("[THE FORM IS BUILT]") && ((await calls()).filter((c) => c.mode === "tiaOpts")[1]!.body as { built: boolean }).built, "a change says the form is built, so Tia thinks less");
  const secondTurns = (await calls()).filter((c) => c.mode === "tia")[1]!.body as { role: string; content: string }[];
  check(secondTurns.length === 3 && secondTurns[0]!.content === "A daily check-in" && secondTurns[1]!.content.startsWith("<say>"), "Tia reads the chat so far, rebuilt from its messages");
  check(!/>\s+</.test(/<form_html>([\s\S]*?)<\/form_html>/.exec(second)![1]!), "the form goes to Tia without the spaces between tags");
  check((await form.locator("#title").textContent()) === "How was today?", "Tia's change lands on the form");
  check((await $(".ask").count()) === 0, "no setup question once the form is built");
  check((await $(".did").last().textContent())!.includes("Renamed the title"), "the chat says what changed");

  // 4b. Files for Tia: a picture goes with the message, and shows on it
  await $("#fileIn").setInputFiles({ name: "old-form.png", mimeType: "image/png", buffer: Buffer.from("89504e470d0a1a0a", "hex") });
  check((await $("#attached .fchip").textContent())!.includes("old-form.png"), "an attached file shows under the box");
  await $("#send").click();
  await idle();
  const opts3 = (await calls()).filter((c) => c.mode === "tiaOpts").at(-1)!.body as { files: { name: string; type: string; data: string }[] };
  const third = ((await calls()).filter((c) => c.mode === "tia").at(-1)!.body as { content: string }[]).at(-1)!.content;
  check(opts3.files.length === 1 && opts3.files[0]!.name === "old-form.png" && opts3.files[0]!.type === "image/png" && opts3.files[0]!.data.length > 0, "the image goes to Tia with the message");
  check(third.startsWith("Use old-form.png") && (await $(".msg.me .fchip").last().textContent())!.includes("old-form.png") && (await $("#attached").isHidden()), "the message names the file and the box clears");
  await p.locator("#undo").click();

  // 5. The preview still runs: required, steps, show-if, the thank-you
  check(!(await previewing()) && (await $("#panel").isVisible()) !== (await $("#thread").isVisible()), "the Studio opens in the editor, with no view tabs, and the panel or the chat on the right, never both");
  await toPreview();
  check((await p.locator("#hdrPreview").textContent()) === "Back to editor" && (await $("button").filter({ hasText: "Back to editor" }).count()) === 0 && (await $("#restartBtn").isVisible()) && ((await $("#pvText").textContent()) ?? "").includes("Submissions aren't recorded") && !(await $("#thread").isVisible()) && !(await $("#panel").isVisible()) && (await $("#tools").isHidden()), "Preview says nothing is sent, with Start over, one Back to editor (the header's) and no editing tools");
  await form.locator("[data-cl-next]").click();
  check(((await form.locator('[data-cl-error-for="name"]').textContent()) ?? "").length > 0, "a required answer stops the next step");
  await form.locator("#nm").fill("Sam");
  await form.locator('label:has(input[value="tender"])').first().click();
  check(await form.locator("[data-cl-show-if]").first().isVisible(), "show-if shows the follow-up");
  await form.locator("[data-cl-next]").click();
  await form.locator('input[name="email"]').fill("sam@example.com");
  await form.locator("[type=submit]").click();
  await form.locator("#thanks").waitFor();
  check(await form.locator("#thanks").isVisible(), "the send shows the thank-you");

  // 6. Edit: pick, type in place, the floating bar, undo, and nothing covers anything
  await toEdit();
  check(!(await $("#thread").isVisible()), "Preview closes Tia's chat");
  await $("#askBox button[type=submit]").click();
  check((await $("#thread").isVisible()) && (await $("#panel").isHidden()), "the bar opens the chat again, in the panel's place");
  const thBox = await $("#thread").boundingBox(), cvBox = await $("#canvas").boundingBox();
  check(!!thBox && !!cvBox && thBox.x >= cvBox.x + cvBox.width - 1, "the chat sits beside the form and covers none of it");
  if (shots) { await p.waitForTimeout(400); await p.screenshot({ path: `${shots}/2c-tia-chat.png` }); }
  await $("#thFold").click();
  check(!(await $("#thread").isVisible()) && (await $("#panel").isVisible()) && (await $("#adds").isHidden()), "closing the chat brings the panel back; the question types wait behind Add a question");
  await $("#chatTab").click();
  check((await $("#thread").isVisible()) && (await $("#panel").isHidden()), "the panel's Chat button opens the chat");
  await $("#thFold").click();
  check((await $("#askBox #askIn").count()) === 1 && (await $("#panel .ptabs [role='tab']").allTextContents()).map((x) => x.trim()).join() === "Questions,Design" && (await $("#panel .ptabs #chatTab").count()) === 1, "the panel is Questions and Design, the Tia box under the form");
  // Above the form: the pages as chips, the one in view raised, the Thank-you page last.
  const steps0 = await $("#tools #topSteps .ts").evaluateAll((bs) => bs.map((b) => `${b.className}|${b.textContent!.trim()}`));
  check(steps0.length === 3 && steps0[2]!.includes("on") && steps0[2]!.endsWith("Thank-you page") && !steps0[0]!.includes("on") && (await $("#tools #topSteps .ts .tk svg").count()) === 3, `the pages show as chips with icons above the form, the Thank-you page last and in view (${steps0.join(", ")})`);
  check((await $("#devGrp button").count()) === 2 && (await $("#langBtn").isHidden()), "beside the chips: desktop and phone; languages wait for Preview");
  check((await $("#selName").textContent()) === "Thank-you page" && (await $("#panelBack").isVisible()), "Edit opens on the page the preview was showing, with a way back to the questions");
  await $("#panelBack").click();
  // The panel's Questions: every page as a heading with its questions under it, then Add a question
  const tabs = async () => (await $("#stepBar .pg .sp .pw").allTextContents()).map((x) => x.trim());
  check(JSON.stringify(await tabs()) === JSON.stringify(["Page 1", "Page 2", "Thank-you page"]) && (await $("#panel #stepBar").count()) === 1, "the panel lists each page, then the Thank-you page");
  check((await $("#stepBar [data-adds]").count()) === 2, "each page ends in Add a question");
  // The guide: five steps that say what's next, ticked as they're done, and gone for good with its x.
  const guide = async () => ((await $("#guide").textContent()) ?? "").replace(/\s+/g, " ");
  check((await $("#guide .gst").count()) === 5 && /[1-5] of 5 completed/.test(await guide()) && (await $("#guide [data-guide='pv'].done").count()) === 1 && (await $("#guide [data-guide='pub'].done").count()) === 0, `the guide has five steps, with Fill it in yourself ticked after the preview (${await guide()})`);
  await $("#guide [data-guide='look']").click();
  check((await $("#designBtn").getAttribute("aria-selected")) === "true" && (await $("#themeCard").count()) === 1, "a step of the guide opens the place it names");
  await $("#questionTab").click();
  check((await $("#guide [data-guide='look'].done").count()) === 1, "and it's ticked");
  // The form's own workflow (234): a small card says it has one, and opens it.
  check(((await $("#flowNote").textContent()) ?? "").includes("Form workflow") && ((await $("#flowNote").textContent()) ?? "").includes("Activates when you publish"), "a new form's Build panel says it has its own workflow");
  await $("#flowOpen").click();
  await p.waitForFunction(() => (window as unknown as { calls: { mode: string }[] }).calls.some((c) => c.mode === "openFormWorkflow"));
  check(true, "and opens it");
  // Names only: the panels hold no lines of explanation.
  const lines = () => p.evaluate(() => [...document.querySelector("#studio")!.shadowRoot!.querySelectorAll("#panel .why, #panel .addt small")].filter((x) => (x as HTMLElement).offsetParent && x.textContent!.trim()).length);
  await $("#designBtn").click();
  check((await lines()) === 0, `Look explains nothing under its names (${await lines()})`);
  await $("#questionTab").click();
  // Ideas for Tia sit over her box: two, for things the form doesn't have yet.
  check((await $("#asks .pill:not(#askOwnAi)").count()) === 2, "two ideas for Tia sit over her box");
  await page(0);
  check((await form.locator("#nm").isVisible()) && !(await form.locator('input[name="email"]').isVisible()) && !(await form.locator("#thanks").isVisible()), "Edit shows one page at a time");
  {
    const qs = (await $("#stepBar .fq[data-q] .qw").allTextContents()).map((x) => x.trim());
    check(qs.length >= 2 && qs.every(Boolean) && (await $("#stepBar .fq[data-q] .tk svg").count()) === qs.length, "each question in the list has its words and its kind's icon");
    await $("#stepBar .fq[data-q]").first().click();
    check((await $("#selName").textContent()) === "Edit question" && (await $("#sel").isVisible()) && (await $("#panel").isVisible()), "a question in the list picks it on the form, with its settings on the right");
    await $("#panelBack").click();
    check((await $("#stepBar").isVisible()) && (await $("#sel").isHidden()), "Back returns to the questions with nothing selected");
    // The focus ring is for the keyboard: a click never draws one, even when a key is pressed after it.
    await $("#panelBack").count();
    await $("#designBtn").click();
    await p.keyboard.press("Shift");
    const outline = () => $("#designBtn").evaluate((e) => getComputedStyle(e).outlineStyle);
    const clicked = await outline();
    await p.keyboard.press("Shift+Tab");
    await p.keyboard.press("Tab");
    check(clicked === "none" && (await outline()) === "solid", `the focus ring shows for the keyboard and never after a click (${clicked}, ${await outline()})`);
    await $("#questionTab").click();
  }
  check(((await form.locator("#soft").getAttribute("data-cl-if")) ?? "").includes("Tender"), "a part shown only for some answers says so in words");
  await page(1);
  check((await form.locator('input[name="email"]').isVisible()) && !(await form.locator("#nm").isVisible()), "picking page 2 shows page 2");
  await page(2);
  check(await form.locator("#thanks").isVisible(), "the Ending shows on its own");
  await page(0);
  await addPageNow();
  check((await $("#stepBar .pg").count()) === 4 && (await form.locator("section[data-cl-step]").nth(1).locator("[data-cl-next]").count()) === 1 && (await form.locator("section[data-cl-step]").nth(2).locator("[type=submit]").count()) === 1, "a new page goes in with Next, and the send button stays on the last page");
  // A new page is named after its first question (docs/forms-redesign-plan.md B2).
  await addType("short");
  await $("#panelBack").click();
  const newWords = ((await $("#stepBar .pg.on + .fq[data-q] .qw").textContent()) ?? "").trim();
  check(!!newWords && ((await $("#stepBar .pg.on .pw").textContent()) ?? "").trim() === newWords && (await form.locator("section[data-cl-step]").nth(1).getAttribute("data-cl-page")) === newWords, `a new page takes its first question's words as its name (${newWords})`);
  await p.locator("#undo").click();
  // Drag the new page past the last one: Next and send stay in order.
  await $("#stepBar .pg").nth(1).dragTo($("#stepBar .pg").nth(2));
  check((await form.locator("section[data-cl-step]").nth(2).locator("[type=submit]").count()) === 1 && (await form.locator("section[data-cl-step]").nth(1).locator("[type=submit]").count()) === 0 && (await form.locator("section[data-cl-step]").nth(1).locator('input[name="email"]').count()) === 1, "dragging a page moves it, keeping Next and send in order");
  // The page's ⋯: rename, duplicate, copy and paste, delete.
  await $("#stepBar .pg.on .pm").click();
  await $(".menu .mi").filter({ hasText: "Rename" }).click();
  const renShadow = await $("#stepBar input[aria-label='Page name']").evaluate((e) => getComputedStyle(e).boxShadow);
  check(renShadow === "none", `renaming a page shows one line, the row's, with no second box inside it (${renShadow})`);
  if (shots) await $("#stepBar").screenshot({ path: `${shots}/3b-rename-page.png` });
  await $("#stepBar input[aria-label='Page name']").fill("About you");
  await $("#stepBar input[aria-label='Page name']").press("Enter");
  check((await tabs()).includes("About you"), "a page can be renamed from its menu");
  await $("#stepBar .pg.on .pm").click();
  await $(".menu .mi").filter({ hasText: "Duplicate" }).click();
  check((await $("#stepBar .pg").count()) === 5, "a page can be duplicated");
  await $("#stepBar .pg.on .pm").click();
  await $(".menu .mi").filter({ hasText: "Delete" }).click();
  check((await $("#stepBar .pg").count()) === 4, "and deleted");
  await $("#stepBar .pg.on .pm").click();
  await $(".menu .mi").filter({ hasText: "Copy to another form" }).click();
  await $("#pageTools [data-add-page]").click();
  const addItems = (await $(".menu .mi").allTextContents()).map((x) => x.trim());
  check(["Page", "Payment page", "Paste copied page"].every((x) => addItems.some((y) => y.startsWith(x))), "Add page offers a page, a payment page and the copied page");
  await $(".menu .mi").filter({ hasText: "Paste copied page" }).click();
  check((await $("#stepBar .pg").count()) === 5 && (await form.locator("input[name='email']").count()) === 1, "a copied page pastes back in, with its question names kept unique");
  for (let i = 0; i < 6; i++) await p.locator("#undo").click();
  check((await $("#stepBar .pg").count()) === 3, "undo takes the new pages back out");
  await page(0);
  await form.locator("#title").click();
  check((await $("#selName").textContent()) === "Edit heading" && (await $("#fbar").isVisible()), "picking shows its name in the panel and its tools beside it");
  await form.locator("#title").click();
  await p.keyboard.press("ControlOrMeta+a");
  await p.keyboard.type("Your day");
  await p.keyboard.press("Enter");
  check((await form.locator("#title").textContent()) === "Your day", "text is typed right on the form");
  await p.locator("#undo").click();
  check((await form.locator("#title").textContent()) === "How was today?", "undo puts it back");
  await form.locator("#title").click();
  await $("#fbar button[aria-label='Copy']").click();
  check((await form.locator("h1").count()) >= 2, "the floating bar duplicates");
  await p.locator("#undo").click();

  // 6b. The no-code builder: Add (click, "/", drag), change type, limits, answers in text, jumps and the Form tab.
  const order = () => p.evaluate(() => [...document.querySelector("#studio")!.shadowRoot!.querySelector("#host")!.shadowRoot!.querySelectorAll("[data-k]")].map((e) => (e.getAttribute("name") || e.getAttribute("data-cl-error-for") ? `${e.tagName.toLowerCase()}:${e.getAttribute("name") || `err-${e.getAttribute("data-cl-error-for")}`}` : e.id ? `#${e.id}` : e.tagName.toLowerCase())));
  const builtHtml = () => p.evaluate(() => Object.values((window as unknown as { saved: Record<string, { body?: { html: string; css: string } }> }).saved).map((c) => `${c.body?.html ?? ""}\n${c.body?.css ?? ""}`).find((x) => x.includes('id="title"')) ?? "");
  await page(0);
  await $("[data-adds]").first().click();
  const common = await $("#addList button[data-add]").count();
  check((await $("#adds").isVisible()) && common >= 10 && common <= 16 && (await $("#addList [data-add] small").count()) === 0, `Add a question opens on the common types, by name (${common})`);
  await $("#addAll").click();
  check((await $("#addList button[data-add]").count()) >= 60, "and every type is one click away");
  await $("#addQ").fill("budget");
  check((await $("#addList button[data-add='currency']").count()) === 1 && (await $("#addList button[data-add]").count()) < 6, "a search finds a type by what it's for");
  await $("#addQ").fill("");
  await $("#addQ").press("Escape");
  check(await $("#adds").isHidden(), "Escape closes the fields list");
  await form.locator("#nm").click();
  await addAfter();
  await $("#addList button[data-add='long']").click();
  let o = await order();
  check(o.indexOf("textarea:details") > o.indexOf("span:err-name") && o.indexOf("textarea:details") < o.indexOf("#q"), "a question added from the list lands after the selected one, past its error line");
  check(((await form.locator("textarea[name='details']").getAttribute("class")) ?? "").includes("field") && ((await form.locator("label[for='q_details']").getAttribute("class")) ?? "") === "lbl", "it wears the page's own classes");
  const qtab = (await $("#pscroll").textContent())!;
  check(["Question", "Field type", "Required", "More options"].every((x) => qtab.includes(x)) && (await $("#pscroll [data-fold]").count()) === 1, "and its settings open: the question, Field type and Required, with the rest in one fold");
  check(!qtab.includes("Min characters") && !qtab.includes("Help text") && !qtab.includes("Display condition"), "More options is shut");
  await openFold("more");
  const more = (await $("#pscroll").textContent())!;
  check(["Help text", "Display condition", "Field key", "Min characters"].every((x) => more.includes(x)) && (await $("#pscroll [data-fold='more']").getAttribute("aria-expanded")) === "true", "More options opens in place, with help text, the condition, its name in Results and the limits");
  check(((await $("#pscroll [data-cond] .dd").first().textContent()) ?? "") === "Always visible", "a question starts out always shown");
  await $("#pscroll [data-fold='more']").click();
  await form.locator("#title").click();
  await p.keyboard.press("Escape");
  await form.locator("#nm").click();
  await p.keyboard.press("/");
  await $("#addQ").fill("calendar");
  await p.keyboard.press("Enter");
  check((await form.locator("[data-cl-field='date']").count()) === 1, "/ opens the list, and Enter adds the first match");
  // The + on the line between two questions opens Add a question there, and the question lands at that spot (B4).
  const gapAt = $("#gaps .gap[data-gap='0']");
  check((await $("#gaps .gap").count()) >= 2, "a + sits on the line under each question");
  await gapAt.click();
  await p.waitForTimeout(100);
  const addFocus = await $("#addQ").evaluate((e) => e === (e.getRootNode() as ShadowRoot).activeElement);
  check((await $("#adds").isVisible()) && addFocus, "the + opens Add a question in the panel, its search ready");
  await $("#addQ").press("ArrowDown");
  check((await $("#addList .act").getAttribute("data-add")) === (await $("#addList [data-add]").nth(2).getAttribute("data-add")), "the arrow keys move down the two columns of types");
  check((await $("#addDescribe").count()) === 1, "Tia can write one from a description");
  await $("#addQ").fill("number");
  await $("#addList [data-add='number']").click();
  const numName = await form.locator("input[type='number']").first().getAttribute("name");
  o = await order();
  const numAt = o.indexOf(`input:${numName}`);
  check(numAt > o.indexOf("span:err-name") && numAt < o.indexOf("#q"), `the question goes in at the + it was asked from (${o.filter((x) => x.includes(":")).join(" ")})`);
  await p.locator("#undo").click();
  // The picked question's tools stand beside it: Move, Copy, Delete and Ask Tia. Its kind is in the panel.
  await form.locator("#nm").click();
  const tools = await $("#fbar button").evaluateAll((bs) => bs.map((b) => b.getAttribute("aria-label")));
  check(tools.join() === "Move up,Move down,Copy,Delete,Edit with Tia", `a click on a question picks it, with its tools beside it (${tools.join(", ")})`);
  await form.locator("label:has(input[name='mood'])").first().click();
  await views("build");
  await $("#gaps .gap[data-gap='0']").click();
  await views("add");
  await p.keyboard.press("Escape");
  await form.locator("#nm").click();
  await addAfter();
  await $("#addAll").click();
  // Dragged with the mouse: the list steps aside once the drag starts, so the drop spot behind it is free.
  await $("#addList button[data-add='yesno']").scrollIntoViewIfNeeded();
  const dsrc = (await $("#addList button[data-add='yesno']").boundingBox())!;
  await p.mouse.move(dsrc.x + 10, dsrc.y + 10);
  await p.mouse.down();
  await p.mouse.move(dsrc.x + 30, dsrc.y + 30, { steps: 5 });
  await p.waitForTimeout(80);
  const dtgt = (await form.locator("#q").boundingBox())!;
  await p.mouse.move(dtgt.x + 10, dtgt.y + 2, { steps: 10 });
  await p.mouse.up();
  o = await order();
  check(o.includes("input:yes_no") && o.indexOf("input:yes_no") < o.indexOf("#q"), "a type dragged onto the form lands where it's dropped");
  // Change type keeps the answer's name.
  await form.locator("textarea[name='details']").click();
  await $("#pscroll [aria-label='Field type']").click();
  await $("#layer .menu button").filter({ hasText: "Short answer" }).click();
  check((await form.locator("input[name='details'][type='text']").count()) === 1 && (await form.locator("textarea[name='details']").count()) === 0, "a long answer turns into a short answer, under the same name");
  await form.locator("label:has(input[name='mood'])").first().click();
  await $("#pscroll [aria-label='Field type']").click();
  await $("#layer .menu button").filter({ hasText: "Dropdown" }).click();
  check((await form.locator("select[name='mood'] option").count()) === 4, "a choice turns into a dropdown with the same options");
  await p.locator("#undo").click();
  check((await form.locator("input[name='mood'][type='radio']").count()) === 3, "undo brings the choice back");
  // Limits on an answer.
  await form.locator("#nm").click();
  await openFold("more");
  await $("#pscroll input[aria-label='Max characters']").fill("40");
  await $("#pscroll input[aria-label='Max characters']").press("Enter");
  await $("#pscroll input[aria-label='Max characters']").blur();
  check((await form.locator("#nm").getAttribute("maxlength")) === "40", "the most letters is set on the answer");
  // Options: a dropdown's list is added to, renamed, moved, pasted and trimmed; a renamed option saves what it says.
  await addField();
  await $("#addList button[data-add='dropdown']").click();
  const dd = form.locator("select[name='pick']");
  check((await dd.locator("option").count()) === 4, "a new dropdown comes with three options");
  const ddLook = await dd.evaluate((e) => { const c = getComputedStyle(e); return { app: c.appearance, img: c.backgroundImage.startsWith("url(") }; });
  check(ddLook.app === "none" && ddLook.img, `a dropdown in Edit wears the form's own look, never the browser's (${JSON.stringify(ddLook)})`);
  if (shots) await dd.locator("xpath=..").screenshot({ path: `${shots}/2e-dropdown.png` });
  await $("#pscroll input[aria-label='Option 1']").fill("Small team");
  await $("#pscroll input[aria-label='Option 1']").press("Enter");
  check((await dd.locator("option[value='Small team']").textContent()) === "Small team", "a renamed option saves what it says");
  await $("#pscroll button").filter({ hasText: "Add choice" }).click();
  check((await dd.locator("option").count()) === 5, "Add choice adds one to the dropdown");
  await $("#pscroll .grip").first().press("ArrowDown");
  check((await dd.locator("option").nth(2).getAttribute("value")) === "Small team", "a choice moves down by its grip");
  await $("#pscroll button").filter({ hasText: "Paste a list" }).click();
  await $("#layer .menu textarea").fill("Agency\nSchool");
  await $("#layer .menu button").filter({ hasText: "Add choices" }).click();
  const ddVals = await dd.locator("option").evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value));
  check(ddVals.slice(-2).join(",") === "Agency,School", `a pasted list adds each line in order (${ddVals.join(", ")})`);
  await $("#pscroll button[aria-label='Remove option']").first().click();
  check((await dd.locator("option").count()) === 6, "an option can be removed");
  await openFold("more");
  await $("#pscroll input[aria-label='Placeholder']").fill("Select your team");
  await $("#pscroll input[aria-label='Placeholder']").press("Enter");
  await $("#pscroll input[aria-label='Placeholder']").blur();
  check((await dd.locator("option[value='']").textContent()) === "Select your team", "the dropdown's empty choice says what it's asked to");
  if (shots) await p.screenshot({ path: `${shots}/2c-options.png` });
  // Choices: a value set on purpose stays when its words change, and Other adds a box for their own words.
  await form.locator("label:has(input[value='sunny'])").click();
  await $("#pscroll input[aria-label='Option 1']").fill("Bright");
  await $("#pscroll input[aria-label='Option 1']").press("Enter");
  check(((await form.locator("label:has(input[value='sunny'])").textContent()) ?? "").includes("Bright"), "a choice's words change and its saved value (sunny) stays");
  await openFold("more");
  await $("#pscroll button[aria-label='Include \"Other\"']").click();
  check((await form.locator("input[name='mood'][value='Other']").count()) === 1 && (await form.locator("input[name='mood_other']").count()) === 1, "Other adds a choice and a box for their own words");
  await $("#pscroll input[aria-label='Label']").fill("Rate your satisfaction");
  await $("#pscroll input[aria-label='Label']").press("Enter");
  await $("#pscroll input[aria-label='Label']").blur();
  check(((await form.locator("#q").textContent()) ?? "") === "Rate your satisfaction", "a choice question's words are set from the panel, even in a line of their own");
  // Blocks: a ranking's list and a payment's price.
  await addType("ranking");
  await $("#pscroll button").filter({ hasText: /^Add$/ }).click();
  check(((await form.locator("[data-cl-field='ranking']").getAttribute("data-cl-options")) ?? "").split("|").length === 4, "a ranking's list takes another option");
  await addType("payment");
  await $("#pscroll input[aria-label='Price']").fill("99");
  await $("#pscroll input[aria-label='Price']").press("Enter");
  await $("#pscroll input[aria-label='Price']").blur();
  check((await form.locator("[data-cl-field='payment']").getAttribute("data-cl-amount")) === "99", "a payment's price is set");
  // An answer in a text.
  await form.locator("#title").click();
  await $("#pscroll button").filter({ hasText: "Insert field value" }).click();
  await $("#layer .menu button").filter({ hasText: "{name}" }).click();
  check(((await form.locator("#title").textContent()) ?? "").endsWith("{name}") && (await form.locator("#title").getAttribute("data-cl-pipe")) !== null, "an earlier answer goes into a text as {name}");
  // A jump: three pages, and Tender skips the second.
  await page(0);
  await addPageNow();
  await page(0);
  await form.locator("label:has(input[name='mood'])").first().click();
  await logic();
  await $("#startSkip").click();
  await $("#lbody .rule button[aria-label='Question']").first().click();
  await $("#layer .menu .mi").filter({ hasText: "Rate your satisfaction" }).click();
  const ansBtn = $("#lbody .rule button[aria-label='Answers']").first();
  const startsOn = ((await ansBtn.textContent()) ?? "").trim();
  if (startsOn !== "Tender") for (const a of ["Tender", startsOn]) { await ansBtn.click(); await $("#layer .menu .mi").filter({ hasText: a }).click(); }
  await logic();
  const skipped = await form.locator("section[data-cl-step]").nth(1).getAttribute("data-cl-show-if");
  check(skipped === "mood != 'tender'", `the page a jump skips shows only for other answers (${skipped})`);
  await toPreview();
  await $("#restartBtn").click();
  await form.locator("#nm").fill("Sam");
  check(((await form.locator("#title").textContent()) ?? "").endsWith("Sam"), "in Preview the text shows what they typed");
  await form.locator('label:has(input[value="tender"])').first().click();
  await form.locator("[data-cl-next]").first().click();
  const landed = await form.locator('input[name="email"]').waitFor({ timeout: 3000 }).then(() => true, () => false);
  check(landed, "Tender jumps past the page in between");
  const slide = await form.locator("section[data-cl-step]:not([hidden])").first().evaluate((e) => getComputedStyle(e).animationName);
  check(slide === "cl-in", `Preview slides the next page in (${slide})`);
  await form.locator("[data-cl-back]:visible").first().click();
  const back = await form.locator("section[data-cl-step]:not([hidden])").first().evaluate((e) => getComputedStyle(e).animationName);
  check(back === "cl-bk", `Back slides the other way (${back})`);
  await toEdit();
  // Logic as a map (docs/forms-guided.md): the pages in order, a line out for each rule, the rules as sentences beside
  // it, and Try it, which lights the path of one answer.
  await logic();
  const map = (await $("#lmap").textContent()) ?? "";
  check((await $("#lmap .lcard").count()) === 4 && map.includes("All other answers") && ((await $("#lmap .lpill").textContent()) ?? "").endsWith("is Tender") && (await $("#lmap .lwires path").count()) === 1, `Logic is a map: each page a card, a line out for the rule with its words on it (${map.slice(0, 160)})`);
  const rule0 = $("#lbody .rule").first();
  const sentence = (await rule0.textContent()) ?? "";
  check(sentence.includes("When") && sentence.includes("go to") && sentence.includes("Otherwise: ") && ((await rule0.locator("button[aria-label='Answers']").textContent()) ?? "").includes("Tender"), `a rule reads as a sentence, with what everyone else gets (${sentence})`);
  const names = await $("#lmap .lcard b").allTextContents();
  const trail = async () => (await $("#ltest span").allTextContents()).join(" > ");
  const trying = $("#lbody .ltest .ch[aria-pressed='true']");
  check((await trying.count()) === 1, "a new rule is tried at once");
  await trying.click();
  check((await $("#lmap .lcard.lit").count()) === 0, "nothing is lit while no answer is tried");
  await $("#lbody .ltest .ch").filter({ hasText: "Tender" }).click();
  check((await trail()) === [names[0], names[2], names[3]].join(" > ") && (await $("#lmap .lcard.lit").count()) === 3 && (await $("#lmap .lwires path.lit").count()) === 1, `Try it lights the path Tender takes (${await trail()})`);
  await $("#lbody .ltest .ch").filter({ hasText: "Calm" }).click();
  check((await trail()) === names.join(" > ") && (await $("#lmap .lwires path.lit").count()) === 0, `and the path of another answer (${await trail()})`);
  const jumpEl = form.locator("[data-cl-jump]");
  const toId = ((await jumpEl.getAttribute("data-cl-jump")) ?? "").split("=>")[1];
  const answers = "#lbody .rule button[aria-label='Answers']";
  await $(answers).first().click();
  await $("#layer .menu .mi").filter({ hasText: "Bright" }).click();
  check((await jumpEl.getAttribute("data-cl-jump")) === `tender=>${toId}\nsunny=>${toId}`, "a rule changed in the sentence saves one jump per answer, as it always has");
  // Is not: every answer but the one picked, and back.
  await $("#lbody button[aria-label='Is or is not']").click();
  await $("#layer .menu .mi").filter({ hasText: "is not" }).click();
  const all4 = await $("#lbody .ltest .ch").count();
  check(((await jumpEl.getAttribute("data-cl-jump")) ?? "").split("\n").length === all4 - 1 && ((await $("#lmap .lpill").textContent()) ?? "").includes("is not"), "is not sends every answer but one");
  await $("#lbody button[aria-label='Is or is not']").click();
  await $("#layer .menu .mi").filter({ hasText: /^is$/ }).click();
  check(((await jumpEl.getAttribute("data-cl-jump")) ?? "").split("\n").length === 1, "and is goes back to one");
  // Finish early: straight to the Thank-you page, which skips every page after this one.
  await $("#lbody .rule button[aria-label='Go to']").click();
  await $("#layer .menu .mi").filter({ hasText: "Thank-you page" }).click();
  const skips = await form.locator("section[data-cl-step]").evaluateAll((xs) => xs.map((x) => x.getAttribute("data-cl-show-if") ?? ""));
  check(((await jumpEl.getAttribute("data-cl-jump")) ?? "").endsWith("=>end") && !skips[0] && !!skips[1] && !!skips[2], `a rule can finish the form early (${skips.join(" | ")})`);
  // A required question whose every answer skips the next page: nobody gets there, and the map says so.
  for (let i = 0; i < 4; i++) await p.locator("#undo").click();
  for (const a of (await $("#lbody .ltest .ch").allTextContents())) {
    if (((await $(answers).first().textContent()) ?? "").includes(a)) continue;
    await $(answers).first().click();
    if ((await $("#layer .menu .mi[role='menuitemradio']").count())) { await p.keyboard.press("Escape"); break; }
    await $("#layer .menu .mi").filter({ hasText: a }).click();
  }
  if (shots) await p.screenshot({ path: `${shots}/4-logic-map.png` });
  await views("logic");
  while (await $("#lbody button[aria-label='Delete rule']").count()) await $("#lbody button[aria-label='Delete rule']").first().click();
  check((await jumpEl.count()) === 0 && (await $("#lmap .ldead").count()) === 0, "Delete rule takes its jumps out");
  // Four changes back (the form check may have tuned the look as the window changed size, an undo step of its own).
  for (let i = 0; i < 16 && ((await jumpEl.count()) === 0 || (await jumpEl.getAttribute("data-cl-jump")) !== `tender=>${toId}`); i++) await p.locator("#undo").click();
  check(((await jumpEl.getAttribute("data-cl-jump")) ?? "") === `tender=>${toId}`, "undo puts the rule back as it was");
  await logic();
  // The Form tab: the look over the brand's, and a hidden field.
  check((await $("#panel [role='tab']").count()) === 2 && (await $("#p-theme").count()) === 0, "the panel has two tabs, Questions and Design, and Chat at the right");
  // Nothing picked: Settings is the whole form's, with its hidden fields.
  await $("#canvas").click({ position: { x: 6, y: 6 } });
  check(await $("#stepBar").isVisible(), "nothing selected shows the questions");
  await $("#plinks [data-fold='hidden']").click();
  await $("#plinks input[aria-label='Add a hidden field']").fill("ref");
  await $("#plinks input[aria-label='Add a hidden field']").press("Enter");
  check((await form.locator("[data-cl-field='hidden'][data-cl-param='ref']").count()) === 1, "a hidden field from the link is added");
  // Design (docs/forms-redesign-plan.md B7): Look as pictures, Layout as pictures, swatches, Font, Corners, switches;
  // Background, Custom CSS and More styling fold away.
  const savedCss = (bit: string) => p.waitForFunction((b) => Object.values((window as unknown as { saved: Record<string, { body?: { css: string } }> }).saved).some((c) => c.body?.css.includes(b)), bit);
  await $("#designBtn").click();
  check((await $("#designBtn").getAttribute("aria-selected")) === "true" && (await $("#pscroll #themeCard").count()) === 1, "Design opens in the right panel, with the looks on top");
  const cardText = (await $("#themeCard").textContent()) ?? "";
  check(cardText.includes("Finch") && (await $("#themeCard .lkt").count()) === 6 && (await $("#themeCard .lkt").first().getAttribute("aria-pressed")) === "true" && (await $("#themeChange").textContent()) === `All ${THEMES.length}`, "Look shows your brand first and selected, five styles, and the count of every style");
  check((await $("#pscroll h4").filter({ hasText: /^Design$/ }).count()) === 0 && !((await $("#pscroll").textContent()) ?? "").includes("Open theme gallery") && (await $("#pscroll .brandbtn").count()) === 0, "no second Design heading, no Theme row, no style menu: the looks are the one place");
  check(((await $("#themeProfile").textContent()) ?? "").startsWith("Hospitality and events"), "the industry sits under the looks");
  if (shots) await p.screenshot({ path: `${shots}/2d0-theme-card.png` });
  await views("design");
  const design = $("#pscroll");
  const basic = (await $("#pscroll .dsec").textContent())!;
  check(["Button color", "Font", "Corners", "Submit button", "Logo"].every((x) => basic.includes(x)) && (await $("#pscroll .lays .lay").count()) === 2 && ["dbg", "dcss", "dmore"].length === (await $("#pscroll [data-fold]").count()), "Design holds Layout as two images, the button color, Font, Corners and Logo, then Background, Custom CSS and More styling folded");
  await $("#themeChange").click();
  check((await $("#themeDlg .tcard").count()) >= THEMES.length && (await $("#themeDlg .tsec").allTextContents()).join(",") === "Your brands,Styles,B2B styles", "it opens one gallery: your brands, then every style");
  if (shots) await p.screenshot({ path: `${shots}/2d-theme.png` });
  const styleBefore = await p.evaluate(() => Object.values((window as unknown as { saved: Record<string, { body?: { style?: string } }> }).saved).map((c) => c.body?.style ?? "").join(","));
  await $("#themeDlg .tcard").filter({ hasText: "Midnight" }).click();
  check((await $("#themeDlg").count()) === 0, "picking a theme closes the gallery");
  await p.waitForFunction(() => Object.values((window as unknown as { saved: Record<string, { body?: { style?: string } }> }).saved).some((c) => c.body?.style === "midnight"));
  check(!styleBefore.includes("midnight"), "the selected theme is the form's style");
  check((await $("#themeCard .lkt[aria-pressed='true'] .lkn").textContent()) === "Midnight", "the look selected shows among the images");
  await p.locator("#undo").click();
  await $("#themeCard .lkt").nth(1).click();
  await p.waitForFunction(() => Object.values((window as unknown as { saved: Record<string, { body?: { style?: string } }> }).saved).some((c) => !!c.body?.style));
  check((await $("#themeCard .lkt").nth(1).getAttribute("aria-pressed")) === "true", "a look's image applies it in one click");
  await p.locator("#undo").click();
  // Layout, Corners and the swatches change the form.
  await $("#pscroll .lay[aria-label='One question at a time']").click();
  check((await form.locator("form[data-cl-one]").count()) === 1 && (await $("#pscroll .lay[aria-label='One question at a time']").getAttribute("aria-pressed")) === "true", "Layout: One at a time turns it on");
  await $("#pscroll .lay[aria-label='All questions at once']").click();
  check((await form.locator("form[data-cl-one]").count()) === 0, "Layout: All at once turns it off");
  await $("#pscroll .seg[aria-label='Corners'] button").filter({ hasText: "Radial" }).click();
  await savedCss("--brand-btn-radius:999px");
  check((await $("#pscroll .seg[aria-label='Corners'] button").filter({ hasText: "Radial" }).getAttribute("aria-pressed")) === "true", "Corners: Round rounds the form's buttons and fields");
  await $("#pscroll .seg[aria-label='Corners'] button").filter({ hasText: "Soft" }).click();
  await $("#pscroll button.sw[aria-label='Logo']").click();
  await savedCss(".page .logo{display:none}");
  check(true, "the Logo switch hides the logo");
  await p.locator("#undo").click();
  await openFold("dmore");
  const adv = (await $("#pscroll [data-fold='dmore']").locator("xpath=..").textContent())!;
  check(["Questions", "Answers", "Button text", "Alignment", "Font size", "Form", "Typography", "Inputs", "Choices", "Buttons", "Reset advanced settings"].every((x) => adv.includes(x)), "More styling opens in place: the other colors, alignment, size, then Form, Typography, Inputs, Choices and Buttons");
  await design.locator(".ahead").filter({ hasText: "Buttons" }).click();
  await design.locator("button[aria-label='Button shape']").click();
  await $("#layer .menu .mi").filter({ hasText: "Pill" }).click();
  await savedCss("--brand-btn-radius:999px");
  await design.locator(".pill").filter({ hasText: "Reset advanced settings" }).click();
  await p.waitForFunction(() => !Object.values((window as unknown as { saved: Record<string, { body?: { css: string } }> }).saved).some((c) => c.body?.css.includes("--brand-btn-radius:999px")));
  check(true, "an Advanced change goes into the form's CSS, and Reset takes it out");
  const wrapped = await $("#pscroll").evaluate((box) => [...box.querySelectorAll(".seg")].filter((g) => { const b = [...g.querySelectorAll("button")]; return b.length > 1 && new Set(b.map((x) => Math.round(x.getBoundingClientRect().top))).size > 1; }).length);
  check(wrapped === 0, `no switch in the panel wraps onto two lines (${wrapped})`);
  await $("#pscroll [data-fold='dmore']").click();
  await openFold("dcss");
  check((await $("#pscroll textarea[aria-label='Custom CSS']").count()) === 1, "Custom CSS opens in place");
  await $("#pscroll [data-fold='dcss']").click();
  await $("#pscroll .swatches button[aria-label='blue']").click();
  await savedCss("--brand-primary:#1e6bf0");
  check((await $("#pscroll .swatches button[aria-label='blue']").getAttribute("aria-pressed")) === "true", "a swatch puts the button and accent color in the form's own CSS");
  if (shots) await p.screenshot({ path: `${shots}/2b-builder.png` });
  // Back to the form as it was.
  for (let i = 0; i < 60 && !(await p.locator("#undo").isDisabled()); i++) {
    if (!(await form.locator("[name='details'],[name='yes_no'],[name='pick'],[name='mood_other'],[data-cl-field='date'],[data-cl-field='hidden'],[data-cl-field='ranking'],[data-cl-field='payment']").count()) && !(await form.locator("#title").getAttribute("data-cl-pipe")) && (await form.locator("section[data-cl-step]").count()) === 2 && !(await form.locator("#nm").getAttribute("maxlength")) && ((await form.locator("label:has(input[value='sunny'])").textContent()) ?? "").includes("Sunny") && (await form.locator("#q").textContent()) === "How are you feeling today?") break;
    await p.locator("#undo").click();
  }
  await p.waitForTimeout(1600);
  const backTo = [(await form.locator("section[data-cl-step]").count()) === 2, (await form.locator("#title").textContent()) === "How was today?", !(await builtHtml()).includes("--brand-primary:#1e6bf0"), !(await builtHtml()).includes('name="details"')];
  check(backTo.every(Boolean), `undo takes every builder change back out (${backTo.join(", ")})`);
  const barBox = await $("#mid > #bar").boundingBox();
  const panelBox = await $("#panel").boundingBox();
  check(!!barBox && !!panelBox && (barBox.y + barBox.height <= panelBox.y || barBox.x + barBox.width <= panelBox.x), "the panel sits beside the bar and never covers it");
  // Style like Framer: Width set to Fill takes the whole row; Hover is its own state; a box being typed in has one green ring.
  await form.locator("#title").click();
  const sizeSec = $("#pscroll .sec").filter({ has: p.locator("h4", { hasText: /^Style$/ }) });
  await sizeSec.locator("button[aria-label='Width']").click();
  await $("#layer .menu .mi").filter({ hasText: "Fill" }).click();
  const fills = await p.evaluate(() => { const r = document.querySelector("#studio")!.shadowRoot!.getElementById("host")!.shadowRoot!; const t = r.querySelector("#title") as HTMLElement; const pe = t.parentElement!; const cs = getComputedStyle(pe); const inner = pe.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight); return [Math.round(t.getBoundingClientRect().width), Math.round(inner), getComputedStyle(t).width, (r.querySelector("style")?.textContent || "").match(/#title[^}]*}/)?.[0] ?? ""]; });
  check(Math.abs(Number(fills[0]) - Number(fills[1])) < 2, `Width set to Fill makes it as wide as its row (${fills.join(" / ")})`);
  const panelText = (await $("#pscroll").textContent()) ?? "";
  check((await $("#pscroll [aria-label='Text color']").count()) === 1 && (await $("#pscroll [aria-label='Background']").count()) === 1 && ["Width", "Bold", "Display condition"].every((x) => panelText.includes(x)) && !["Padding", "Margin", "Position", "Transforms", "Transition"].some((x) => panelText.includes(x)), "settings and style share one panel, with only the styles people change");
  await sizeSec.locator("input").first().focus().catch(() => undefined);
  const restShadow = await $("#pscroll .num input").first().evaluate((e) => getComputedStyle(e.parentElement!).boxShadow);
  await $("#pscroll .num input").first().focus();
  const ring = await $("#pscroll .num input").first().evaluate((e) => [getComputedStyle(e).outlineStyle, getComputedStyle(e.parentElement!).boxShadow]);
  check(ring[0] === "none" && ring[1] === restShadow, `a box being typed in keeps its one line: no ring or outline (${ring.join(" / ")})`);
  const spill = await $("#pscroll").evaluate((box) => { const b = box.getBoundingClientRect(); return [...box.querySelectorAll("input, button, .num")].filter((x) => { const r = x.getBoundingClientRect(); return r.width && r.right > b.right + 1; }).length; });
  check(spill === 0, `nothing in the Style panel runs past its edge (${spill})`);
  // A part with others like it: one switch says whether a change styles all of them or only this one.
  await form.locator("label", { has: p.locator("b", { hasText: /^Sunny$/ }) }).first().click({ position: { x: 4, y: 4 } });
  if (!(await $("#pscroll button.sw[aria-label^='Style all ']").count())) await form.locator("label", { has: p.locator("b", { hasText: /^Sunny$/ }) }).first().click({ position: { x: 4, y: 4 } });
  const allSw = $("#pscroll button.sw[aria-label^='Style all ']");
  await allSw.waitFor({ timeout: 4000 }).catch(() => null);
  const swLabel = (await allSw.count()) ? await allSw.getAttribute("aria-label") : "";
  const swBefore = (await allSw.count()) ? await allSw.getAttribute("aria-checked") : "";
  if (await allSw.count()) await allSw.click();
  const swAfter = (await allSw.count()) ? await allSw.getAttribute("aria-checked") : "";
  check(/^Style all \d+ /.test(swLabel ?? "") && !!swBefore && swBefore !== swAfter, `a part like others shows one switch to style all of them or only this one (${swLabel}: ${swBefore} then ${swAfter})`);
  if (await allSw.count()) await allSw.click();
  if (shots) await p.screenshot({ path: `${shots}/style.png` });
  await p.locator("#undo").click();
  check((await $("#publish").count()) + (await $("#checkBtn").count()) + (await $("#shareBtn").count()) + (await $("#backBtn").count()) === 0, "Publish, the check, Share and Back live in the page's header, never in the Studio's bar");
  for (const id of ["d-desk", "d-phone", "langBtn"]) if (!(await $(`#${id}`).getAttribute("data-tip"))) check(false, `${id} has a tooltip`);
  check((await $("#t-edit").count()) + (await $("#t-preview").count()) + (await $("#t-after").count()) + (await $("#addBtn").count()) === 0, "no Preview, Edit and On submission tabs, and no Add button in the bar");
  // The pages, their questions, Add field and Add page in the sidebar; Design over the form; the Tia box under it.
  const canvasBox = await $("#canvas").boundingBox();
  const askBox = await $("#askBox").boundingBox();
  check(!!canvasBox && !!askBox && askBox.y >= canvasBox.y + canvasBox.height - 2, "the Tia box sits under the form");
  check((await $(".bar #undo").count()) === 0 && (await p.locator("#hdr #undo").count()) === 1 && (await $("#tools #pageTools [data-add-page]").count()) === 1, "undo and redo are in the page's header, none in the Studio's bar; Add page beside the pages");
  check(await $("#topSteps .ts").first().evaluate((e) => parseFloat(getComputedStyle(e).fontSize) >= 13 && getComputedStyle(e).textOverflow !== "ellipsis"), "page names are 13 px and never cut short");
  const controls = await p.evaluate(() => [...document.querySelector("#studio")!.shadowRoot!.querySelectorAll("#bar > button, #bar > a, #bar > .grp > button")].filter((b) => !(b as HTMLElement).hidden).length);
  if (shots) await p.screenshot({ path: `${shots}/bars.png` });
  check(controls <= 13, `the bar holds at most 13 controls (${controls})`);
  check((await $("#moreBtn").count()) === 0 && (await $("#restartBtn").isHidden()), "the bar has no ⋯ of its own (the form's menu is the header's), and Restart waits for Preview");
  check((await $("#s-layers").count()) + (await $("#navi").count()) === 0, "no Layers");
  await page(1);
  await form.locator("#photo").click();
  check((await $("#pscroll").textContent())!.includes("File upload") && (await $("#pscroll").textContent())!.includes("File types"), "a block's settings show its kind, label and the files it takes");
  await page(0);
  await form.locator('label:has(input[value="tender"])').first().click();
  check((await $("#pscroll").textContent())!.includes("Question") && (await $("#pscroll").textContent())!.includes("Choices"), "picking a choice picks its question: the panel shows the question and its choices");
  await openFold("more");
  check((await $("#pscroll").textContent())!.includes("Contact field") && (await $("#pscroll input[aria-label='Field key']").count()) === 1, "More options holds the contact field and the answer's name in Results");
  if (shots) await p.screenshot({ path: `${shots}/3-edit.png` });

  // 7. On submission (the form's code is on Share › Embed HTML, scripts/formpage-check.ts)
  check((await $("#t-code").count()) === 0, "the Studio has no Code view: the code is on Share");
  await toAfter();
  check((await $("#topSteps .ts.on").textContent())!.trim() === "Thank-you page" && (await $("#selName").textContent()) === "Thank-you page", "the Thank-you page opens with its settings in the panel");
  const after = (await $("#pscroll").textContent())!;
  check(["Show a message", "Redirect to a URL", "Confirmation email"].every((x) => after.includes(x)) && (await $("#pscroll [role='radio']").count()) === 2, "after sending, people see a message or go to a page of the site");
  const endKind = (name: string) => $("#pscroll [role='radio']").filter({ hasText: name }).click();
  await $("#pscroll input[aria-label='Heading']").fill("All done");
  await $("#pscroll input[aria-label='Heading']").press("Enter");
  check(((await form.locator("#thanks").textContent()) ?? "").includes("All done"), "its heading is written in the panel");
  await p.locator("#undo").click();
  // The next step: a button under the message, off the canvas until it has a link (docs/forms-next-step.md).
  const box = (name: string) => $(`#pscroll input[aria-label='${name}']`);
  await box("Button text").fill("Book a time");
  await box("Button text").press("Tab");
  check((await form.locator("#thanks a[data-cl-cta]").count()) === 1 && !(await form.locator("#thanks a[data-cl-cta]").isVisible()), "a button's words alone show nothing to visitors");
  await box("Button link").fill("acme.dev/book");
  await box("Button link").press("Tab");
  check((await form.locator("#thanks a[data-cl-cta]").getAttribute("href")) === "https://acme.dev/book" && (await form.locator("#thanks a[data-cl-cta]").isVisible()), "with its link, the button shows under the message");
  await box("Button link").fill("not a link");
  await box("Button link").press("Tab");
  check((await form.locator("#thanks a[data-cl-cta]").getAttribute("href")) === "https://acme.dev/book" && (await box("Button link").inputValue()) === "https://acme.dev/book", "an address that isn't one keeps the last good link");
  await box("Button text").fill("");
  await box("Button text").press("Tab");
  check((await form.locator("#thanks a[data-cl-cta]").count()) === 0, "no words, no button");
  // The team's own calendar (docs/forms-calendar.md), from a pasted link or embed code. Its page is a stand-in here.
  await p.route(/calendly\.com|tidycal\.com/, (r) => r.fulfill({ contentType: "text/html", body: "<h1 style='font-family:sans-serif;text-align:center'>Select a time</h1>" }));
  const calendar = form.locator("#thanks [data-cl-calendar]");
  await box("Calendar").fill('<div class="calendly-inline-widget" data-url="https://calendly.com/acme/demo"></div><script src="https://assets.calendly.com/assets/external/widget.js" async></script>');
  await box("Calendar").press("Tab");
  check((await calendar.locator("iframe").count()) === 1 && (await box("Calendar").inputValue()) === "https://calendly.com/acme/demo", "a pasted Calendly embed shows the calendar on the canvas, and the box keeps only its link");
  check((await calendar.locator("iframe").evaluate((f) => getComputedStyle(f).pointerEvents)) === "none", "the canvas only shows it: a click picks it");
  if (shots) await p.screenshot({ path: `${shots}/4b-calendar.png` });
  await box("Calendar").fill("not a link");
  await box("Calendar").press("Tab");
  check((await box("Calendar").inputValue()) === "https://calendly.com/acme/demo" && (await calendar.count()) === 1, "words that aren't a calendar keep the last good one");
  await box("Calendar").fill("");
  await box("Calendar").press("Tab");
  check((await calendar.count()) === 0, "an empty box takes the calendar off");
  await box("Calendar").fill("https://tidycal.com/acme/demo");
  await box("Calendar").press("Tab");
  check((await calendar.count()) === 0 && (await form.locator("#thanks a[data-cl-cta]").getAttribute("href")) === "https://tidycal.com/acme/demo", "a calendar that can't sit in a form opens from the button");
  await box("Button text").fill("");
  await box("Button text").press("Tab");
  await $("#pscroll button[aria-label='Show confetti']").click();
  // It's drawn on the next frame, so wait for it: a busy machine can be asked before it's there.
  await form.locator(".cl-conf i").nth(20).waitFor({ state: "attached", timeout: 3000 }).catch(() => {});
  check((await form.locator("[data-cl-thanks][data-cl-confetti]").count()) === 1 && (await form.locator(".cl-conf i").count()) > 20, "Confetti turns on for the thank-you, and shows once on the canvas");
  await $("#pscroll button[aria-label='Show confetti']").click();
  check((await form.locator("[data-cl-thanks][data-cl-confetti]").count()) === 0, "and off again");
  // Redirect: the page people land on, drawn on the canvas.
  await endKind("Redirect to a URL");
  await $("#pscroll input[aria-label='Page URL']").fill("https://acme.dev/welcome");
  await $("#pscroll input[aria-label='Page URL']").press("Enter");
  await form.locator(".cl-rdr iframe").waitFor({ state: "attached" });
  check((await form.locator(".cl-rdr-url").textContent()) === "https://acme.dev/welcome" && (await calls()).some((c) => c.mode === "page" && c.body === "https://acme.dev/welcome"), "Redirect draws the page people land on, with its address");
  if (shots) await p.screenshot({ path: `${shots}/4c-redirect.png` });
  await endKind("Show a message");
  if (shots) await p.screenshot({ path: `${shots}/4-after.png` });
  // The thank-you email is the form's own workflow's: the panel opens it, once the form is saved.
  const opened = (await calls()).filter((c) => c.mode === "openFormWorkflow").length;
  await $("#openFlow").click();
  await p.waitForFunction((n) => (window as unknown as { calls: { mode: string }[] }).calls.filter((c) => c.mode === "openFormWorkflow").length > n, opened);
  check((await calls()).some((c) => c.mode === "saveDraft") && (await $("#pscroll [aria-label='Notification']").count()) === 0, "Open workflow saves the form and opens its workflow, with no email settings of its own");

  // 7b. The form check: a sound form is ready; a broken one can't be published, and the owner goes to the spot
  const problems = () => p.evaluate(() => (window as unknown as { studioState: { issues: { level: string }[] } | null }).studioState?.issues.filter((i) => i.level === "error").length ?? -1);
  await p.waitForFunction(() => !!(window as unknown as { studioState: { ready: boolean } | null }).studioState?.ready);
  await p.waitForTimeout(900);
  await p.waitForFunction(() => (window as unknown as { studioState: { issues: { level: string }[] } }).studioState.issues.every((i) => i.level !== "error"), null, { timeout: 5000 }).catch(() => undefined);
  check((await problems()) === 0, "the form check finds nothing to fix on a sound form");
  const savedHtml = () => p.evaluate(() => Object.values((window as unknown as { saved: Record<string, { body: { html?: string } }> }).saved).map((c) => c.body.html ?? "").join("\n"));
  check((await savedHtml()).includes("data-cl-id="), "every question carries its field id");
  // The send button deleted in Edit, from the floating bar.
  await toEdit();
  await page((await $("#topSteps .ts").count()) - 2);
  await form.locator("[type=submit]").first().click();
  await $("#fbar button[aria-label='Delete']").click();
  await toPreview();
  await p.waitForFunction(() => (window as unknown as { studioState: { issues: { level: string }[] } }).studioState.issues.some((i) => i.level === "error"));
  check((await p.locator("#hdrAction").getAttribute("data-problems")) !== "0", "a form with no send button shows a problem to fix, as a count on Publish");
  await p.locator("#hdrAction").click();
  await p.locator("#hdrCheck:not([hidden])").waitFor();
  check((await p.locator("#hdrMsg").textContent())!.includes("first") && (await p.locator("#hdrCheck").textContent())!.includes("no submit button"), "Publish is stopped and the problem is listed");
  check(!(await calls()).some((c) => c.mode === "publish"), "nothing was published");
  // No AI step: the check never offers Fix or Fix all. A problem only the owner can settle opens its spot.
  const tiaBefore = (await calls()).filter((c) => c.mode === "tia").length;
  check((await p.locator("#hdrCheck button").filter({ hasText: /Fix/ }).count()) === 0 && (await p.locator("#hdrCheck .issue button").filter({ hasText: "Open" }).count()) > 0, "the form check has no Fix or Fix all, only Open to the spot");
  check(await p.locator("#undo").isHidden(), "Preview shows no undo");
  await p.locator("#hdrCheck .issue").filter({ hasText: "no submit button" }).locator("button").click();
  await p.waitForFunction(() => !(window as unknown as { studioState: { previewing?: boolean } }).studioState.previewing);
  check(!(await previewing()) && /\bon\b/.test((await $("#topSteps .ts").nth(-2).getAttribute("class")) ?? "") && (await calls()).filter((c) => c.mode === "tia").length === tiaBefore, "Open takes the owner to the last page in the editor, and asks Tia nothing");
  await toEdit();
  await p.locator("#undo").click();
  await p.locator("#undo").click();
  await p.locator("#undo").click();
  await p.waitForFunction(() => (window as unknown as { studioState: { issues: { level: string }[] } }).studioState.issues.every((i) => i.level !== "error"));
  check(true, "undo brings the send button back and the problem clears");

  // 7c. Languages: Tia writes the form in French and Arabic; each previews, Arabic right to left
  await toPreview();
  check((await $("#langBtn").getAttribute("data-lang")) === "EN" && ((await $("#langBtn").getAttribute("aria-label")) ?? "").endsWith("EN"), "the form's own language is named on the Languages icon");
  await $("#langBtn").click();
  await $("#layer .menu .mi").filter({ hasText: "French" }).click();
  await p.waitForFunction(() => document.querySelector("#studio")!.shadowRoot!.getElementById("langBtn")!.getAttribute("data-lang") === "FR");
  check((await form.locator("#title").textContent()) === "Comment était ta journée ?", "Tia writes the form in French and it previews");
  const tr = (await calls()).find((c) => c.mode === "translate")!.body as { texts: string[] };
  check(tr.texts.includes("How was today?") && !tr.texts.some((t) => t.includes("<")), "only the words go to Tia for a translation");
  await $("#langBtn").click();
  await $("#layer .menu .mi").filter({ hasText: "Arabic" }).click();
  await p.waitForFunction(() => document.querySelector("#studio")!.shadowRoot!.getElementById("langBtn")!.getAttribute("data-lang") === "AR");
  check((await form.locator(".cl-root").getAttribute("dir")) === "rtl", "Arabic shows right to left");
  await p.waitForTimeout(900);
  check((await problems()) === 0, "both languages pass the form check at all three widths");
  await $("#langBtn").click();
  await $("#layer .menu .mi").filter({ hasText: "(default)" }).click();
  check((await form.locator("#title").textContent()) === "How was today?", "back to the form's own language");

  // 8. Publish, then the live form in the form script
  await toPreview();
  await p.locator("#hdrAction").click();
  await p.waitForFunction(() => document.getElementById("hdrAction")!.textContent === "Share");
  const pub = (await calls()).find((c) => c.mode === "publish")!.body as { html: string; css: string; brand: string; after: PageAfter; name: string };
  check(pub.name === "Daily check-in" && pub.html.includes("data-cl-step") && pub.brand.includes("--finch-mint"), "Publish sends the form's name, page and brand CSS");
  check(Object.keys((pub as unknown as { langs: Record<string, string> }).langs).sort().join() === "ar,fr" && (pub as unknown as { lang: string }).lang === "en", "Publish sends the form's languages");
  await p.locator("#hdrAction").click();
  check((await calls()).some((c) => c.mode === "openShare" && c.body === "33333333-3333-4333-8333-333333333333"), "once live, the one button is Share, for the published form");
  await p.waitForFunction(() => Object.values((window as unknown as { saved: Record<string, { formId: string; state: string }> }).saved).some((c) => c.formId && c.state === "live"));
  check(true, "the chat keeps its published form");
  const made = checkForm(pageForm(pub as Parameters<typeof pageForm>[0]).form);
  check("form" in made, `the published page passes the form checker${"errors" in made ? `: ${made.errors.join("; ")}` : ""}`);
  live = "form" in made ? made.form : null;
  // A French visitor gets French, with a switch; English keeps what was typed.
  const fctx = await browser.newContext({ locale: "fr-FR", viewport: { width: 1100, height: 900 } });
  const fp = await fctx.newPage();
  fp.on("pageerror", (e) => errors.push(`live fr: ${e.message}`));
  await fp.goto(`http://localhost:${port}/live`);
  const ff = fp.locator("claritia-form");
  await ff.locator("#title").waitFor();
  check((await ff.locator("#title").textContent()) === "Comment était ta journée ?" && (await ff.locator(".cl-langs button").count()) === 3, "a French visitor gets the French form, with a language switch");
  await ff.locator("#nm").fill("Camille");
  await ff.locator(".cl-langs button").filter({ hasText: "English" }).click();
  await ff.locator("#title").filter({ hasText: "How was today?" }).waitFor();
  check((await ff.locator("#nm").inputValue()) === "Camille", "switching language keeps what was typed");
  await ff.locator(".cl-langs button").filter({ hasText: "العربية" }).click();
  check((await ff.locator(".cl-root").getAttribute("dir")) === "rtl", "the live form flips right to left in Arabic");
  await ff.locator(".cl-langs button").filter({ hasText: "English" }).click();
  await ff.locator("#nm").fill("");
  await ff.locator("[data-cl-next]").click();
  const desc = (await ff.locator("#nm").getAttribute("aria-describedby")) ?? "";
  const errId = (await ff.locator('[data-cl-error-for="name"]').getAttribute("id")) ?? "-";
  check(desc.includes(errId) && (await ff.locator('[data-cl-error-for="name"]').getAttribute("aria-live")) === "polite", "an error is tied to its question and read out");
  await fctx.close();

  const lp = await browser.newPage({ viewport: { width: 1100, height: 900 } });
  lp.on("pageerror", (e) => errors.push(`live: ${e.message}`));
  await lp.goto(`http://localhost:${port}/live`);
  const lf = lp.locator("claritia-form");
  await lf.locator("#title").waitFor();
  check((await lf.locator("img[data-cl-logo]").getAttribute("src")) === "https://cdn.example/logo.svg", "the live form shows the brand's logo");
  await lf.locator("#nm").fill("Sam");
  await lf.locator('label:has(input[value="tender"])').first().click();
  await lf.locator("#why").fill("A long week");
  await lf.locator("[data-cl-next]").click();
  await lf.locator('input[name="email"]').fill("sam@example.com");
  check((await lf.locator('#photo input[type="file"]').count()) === 1, "the live form draws the file block");
  await lf.locator('#photo input[type="file"]').setInputFiles({ name: "day.png", mimeType: "image/png", buffer: Buffer.from("89504e470d0a1a0a", "hex") });
  await lf.locator("#photo").getByText("day.png").waitFor();
  await lf.locator("#clr-consent").check();
  await lf.locator("[type=submit]").click();
  await lf.locator("#thanks").waitFor();
  const sent = sends[0]?.answers ?? {};
  const ids = live?.page?.ids ?? {};
  check(sent[ids.name!] === "Sam" && sent[ids.email!] === "sam@example.com" && sent[ids.mood!] === "tender" && sent[ids.why!] === "A long week", "the live form sends each answer by its field id");
  check(sent[ids.photo!] === "up_11111111-1111-4111-8111-111111111111:day.png", "the uploaded file goes with the answers");
  check((await lf.locator("#clr-consent").count()) === 1 && (await lf.locator('input[name="company_url"]').count()) === 1, "the live form has the consent line and the spam trap");
  if (shots) await lp.screenshot({ path: `${shots}/5-live.png` });

  // 9. Chats on this form: the chat column's clock lists them in the column, New chat starts one about the same form,
  // and switching keeps the form
  await toEdit();
  check((await $("#askBox #histBtn").count()) === 0, "the bar under the form has no chats menu: chats live in the chat column");
  await $("#askBox button[type=submit]").click();
  await $("#thHist").click();
  const hist = (await $("#thList").textContent()) ?? "";
  check((await $("#thList").isVisible()) && (await $("#msgs").isHidden()) && (await $("#layer .menu").count()) === 0 && hist.includes("A daily check-in") && hist.includes("You, Just now") && !hist.includes("Live"), "the clock lists this form's chats in the chat column, with who started each and when, and no other forms");
  await $("#thNew").click();
  check((await $("#panel").isHidden()), "the chat column and the panel never show together");
  check((await $("#thread").isVisible()) && (await $("#thTitle").textContent()) === "New chat" && (await $("#thWho").textContent()) === "" && (await form.locator("#title").count()) === 1, "New chat starts an empty chat about the same form");
  const tiaFresh = (await calls()).filter((c) => c.mode === "tia").length;
  await $("#askIn").fill("Make the button say Done");
  await $("#askIn").press("Enter");
  await p.waitForFunction((n) => (window as unknown as { calls: { mode: string }[] }).calls.filter((c) => c.mode === "tia").length > n, tiaFresh);
  await idle();
  const fresh = (await calls()).filter((c) => c.mode === "tia")[tiaFresh]!.body as { content: string }[];
  check(fresh.length === 1 && fresh[0]!.content.includes("[THE FORM IS BUILT]") && fresh[0]!.content.includes("<form_html>"), "a new chat starts Tia's memory fresh, but Tia still reads the form as it is");
  await p.waitForFunction(() => Object.values((window as unknown as { threads: Record<string, unknown[]> }).threads).some((l) => l.length === 2));
  await $("#thHist").click();
  check((await $("#thList .thpick").count()) === 2 && ((await $("#thList .thpick").first().textContent()) ?? "").includes("Make the button say Done"), "the new chat is kept, newest first");
  if (shots) await p.screenshot({ path: `${shots}/9-chats.png` });
  await $("#thList .thpick").filter({ hasText: "A daily check-in" }).click();
  check((await $("#thTitle").textContent()) === "A daily check-in" && (await form.locator("#title").textContent()) === "How was today?" && ((await $("#msgs").textContent()) ?? "").includes("A daily check-in"), "switching chats shows that chat and never changes the form");
  await $("#thHist").click();
  await $("#thList button[aria-label='Delete Make the button say Done']").click();
  await p.waitForFunction(() => (window as unknown as { calls: { mode: string }[] }).calls.some((c) => c.mode === "deleteThread"));
  check((await form.locator("#title").count()) === 1 && Object.values(await p.evaluate(() => (window as unknown as { threads: Record<string, unknown[]> }).threads)).some((l) => l.length === 1), "deleting a chat keeps the form and the other chats");
  await p.locator("#undo").click();
  // Tia's changes (B9): a question she adds is marked New, one she changes Changed, until Keep; Undo puts it all back.
  const tiaMark = async () => {
    const n = (await calls()).filter((c) => c.mode === "tia").length;
    await $("#askIn").fill("Ask when they want to start");
    await $("#askIn").press("Enter");
    await p.waitForFunction((k) => (window as unknown as { calls: { mode: string }[] }).calls.filter((c) => c.mode === "tia").length > k, n);
    await idle();
  };
  await tiaMark();
  check((await form.locator("input[name='start']").count()) === 1 && (await $("#tiaBar").isVisible()) && (await $("#tiaBarText").textContent()) === "Tia updated 2 questions", "Tia's change shows a bar: Tia changed 2 questions, with Undo and Keep");
  const chg = (await $("#msgs .chg").last().textContent()) ?? "";
  check(chg.includes("When do you want to start?") && chg.includes("New") && chg.includes("Want to share what's weighing on you? → What's weighing on you?") && chg.includes("Changed"), `the chat lists each change (${chg})`);
  await $("#thFold").click();
  await page(0);
  await p.waitForFunction(() => document.querySelector("#studio")!.shadowRoot!.querySelectorAll("#marks .mark").length === 2);
  check((await $("#marks .mark.new .mtag").textContent()) === "New" && (await $("#marks .mark.changed .mtag").textContent()) === "Changed" && (await $("#tiaBar").isVisible()), "on the form, the new question is marked New and the changed one Changed");
  if (shots) await p.screenshot({ path: `${shots}/5-tia-changes.png` });
  await views("tia");
  await $("#tiaUndo").click();
  check((await form.locator("input[name='start']").count()) === 0 && ((await form.locator("label[for='why']").textContent()) ?? "").startsWith("Want to share") && (await $("#tiaBar").isHidden()) && (await $("#marks .mark").count()) === 0, "Undo puts the form back as it was before Tia's change, in one step");
  await tiaMark();
  await $("#thFold").click();
  await $("#tiaKeep").click();
  check((await form.locator("input[name='start']").count()) === 1 && (await $("#tiaBar").isHidden()) && (await $("#marks .mark").count()) === 0, "Keep keeps the change and clears the marks");
  await p.locator("#undo").click();
  // Someone's own AI assistant changes the form while it's open here: coming back to the window shows it, Undo brings
  // back what was here, and a save from a screen that's behind takes the new page instead of writing over it.
  check(await $("#askOwnAi").isVisible(), "the form offers Design from your own AI beside Tia's ideas");
  await $("#askOwnAi").click();
  check((await calls()).some((c) => c.mode === "ownAi"), "and it opens the pop-up");
  if (shots) await p.screenshot({ path: `${shots}/5b-own-ai.png` });
  const outside = (label: string, at: string) =>
    p.evaluate(([l, t]) => {
      const x = window as unknown as { saved: Record<string, { body: { html: string; css: string } }>; studioState: { chatId: string }; outside?: unknown };
      const b = x.saved[x.studioState.chatId]!.body;
      const d = document.createElement("div");
      d.innerHTML = b.html;
      d.querySelector("label[for='why']")!.textContent = l!;
      x.outside = { html: d.innerHTML, css: b.css, at: t };
    }, [label, at]);
  const whyLabel = async () => ((await form.locator("label[for='why']").textContent()) ?? "").trim();
  const wasLabel = await whyLabel();
  await p.waitForTimeout(1200);
  await outside("Written by an assistant", "2026-12-24T10:00:00Z");
  await p.evaluate(() => window.dispatchEvent(new Event("focus")));
  await p.waitForTimeout(300);
  check((await whyLabel()) === "Written by an assistant", "coming back to the window shows what an AI assistant changed");
  await p.locator("#undo").click();
  check((await whyLabel()) === wasLabel, "Undo brings back the form as it was");
  await p.waitForTimeout(1200);
  await outside("Written again", "2026-12-24T11:00:00Z");
  await p.locator("#redo").click();
  await p.waitForTimeout(1600);
  check((await calls()).some((c) => c.mode === "staleSave") && (await whyLabel()) === "Written again", "a save that's behind takes the assistant's page instead of writing over it");
  await p.locator("#undo").click();
  await p.locator("#undo").click();
  await p.evaluate(() => { delete (window as unknown as { outside?: unknown }).outside; });
  check((await whyLabel()) === wasLabel, "and Undo still goes all the way back");
  // A new form, as the Forms list opens it: it starts empty, with ideas.
  const firstChat = await p.evaluate(() => (window as unknown as { studioState: { chatId: string } | null }).studioState?.chatId ?? "");
  await p.evaluate(() => (window as unknown as { openStudio: (s: unknown) => void }).openStudio({ fresh: true }));
  await $("#blankBtn").waitFor();
  check(!(await form.locator("#title").count()) && (await $(".starts button").count()) > 0, "a new form starts empty, with ideas");
  await $("#blankBtn").click();
  check((await form.locator("input[type='email']").count()) === 1 && (await form.locator("[type=submit]").count()) === 1 && (await $("#tools").isVisible()) && (await $("#adds").isVisible()), "Start blank makes an email question and a send button, and opens Edit with the Add list");
  await p.keyboard.press("Escape");
  await p.locator("#undo").click();
  check((await $("#tpls").isVisible()) && (await $("#tools").isHidden()) && !(await p.locator("#redo").isDisabled()), "undo takes Start blank back to the templates, and redo is there");
  await p.locator("#redo").click();
  // Logic on a one-page form: one line and Add page, and Logic stays open on the new flow
  await logic();
  check(((await $("#lbody").textContent()) ?? "").includes("Requires 3 pages") && (await $("#startSkip").isDisabled()) && (await $("#logicAddPage").isVisible()), "Logic on a one-page form says a skip needs more pages, with Add a page");
  await $("#logicAddPage").click();
  check((await $("#logicView").isVisible()) && ((await $("#lgraph").textContent()) ?? "").includes("Page 2"), "Add page from Logic adds the page and keeps Logic open");
  await logic();
  await p.locator("#undo").click();
  // The new fields: 39 in the Add list, each added in one click
  await addField();
  check((await $("#addList [data-add]").count()) < 30 && (await $("#addList .ag").allTextContents()).join(",") === "Text,Contact,Choices,Numbers and dates,Files", "Add a question opens on the common types in five groups");
  await $("#addAll").click();
  check((await $("#addList [data-add]").count()) === 77, "the Add list has 77 fields");
  await p.keyboard.press("Escape");
  // Current tools and Describe your need (docs/smart-form-fields.md): named for what they are, and a long answer picks up
  // to three contact fields.
  await addType("tools");
  check((await form.locator("[data-cl-tiles] .xtl").count()) === 26 && ((await $("#panel").textContent()) ?? "").includes("Current tools"), "Current tools draws its tiles and is named in the panel");
  await addType("need");
  const filled = $("#panel .sec", { hasText: "Filled by Tia" });
  for (const f of ["Urgency", "Team", "Size", "Use case"]) await filled.locator(`button[aria-label='${f}']`).click();
  check((await form.locator("textarea[data-cl-sort]").getAttribute("data-cl-sort")) === "urgency team size" && (await filled.locator("[aria-checked='true']").count()) === 3, "a long answer fills up to three contact fields");
  if (shots) await p.screenshot({ path: `${shots}/need.png` });
  for (let i = 0; i < 6; i++) await p.locator("#undo").click();
  check((await form.locator("[data-cl-tiles], [data-cl-sort]").count()) === 0, "undo takes both questions back");
  await addType("nps");
  await addType("website");
  await addType("matrix");
  await addType("slider");
  const npsNums = await form.locator("[data-cl-field='rating'] .rn label").allTextContents();
  check(npsNums[0] === "0" && npsNums.at(-1) === "10" && (await form.locator("[data-cl-field='rating']").textContent())!.includes("Not likely"), "Net Promoter Score runs 0 to 10 with words at each end");
  check((await form.locator("input[type='url']").count()) === 1 && (await form.locator("[data-cl-field='grid'] .gd tr").count()) === 4 && (await form.locator("input[type='range']").count()) === 1, "Website, Matrix and Slider add in one click");
  // A dependent dropdown comes with the list it follows; a quiz's score adds up its questions
  await addType("dependent");
  check((await form.locator("select[name='category']").count()) === 1 && (await form.locator("[data-cl-field='list'][data-cl-by='category']").count()) === 1, "a dependent dropdown adds the list it follows");
  await addType("quiz");
  await addType("score");
  const quizName = await form.locator("[data-cl-quiz] input").first().getAttribute("name");
  check((await p.evaluate(() => document.querySelector("#studio")!.shadowRoot!.getElementById("host")!.shadowRoot!.querySelector('[data-cl-field="calc"][data-cl-quiz]')?.getAttribute("data-cl-formula"))) === `{${quizName}}`, "the score adds up the quiz questions");
  await addType("video");
  check((await form.locator(".cl-media").last().textContent())!.includes("Video"), "a video shows where it plays");
  // A long form scrolls to its very end at 100%: the frame keeps its full height.
  const scrolled = await $("#canvas").evaluate((c) => { c.scrollTop = c.scrollHeight; const f = c.querySelector("#frame")!.getBoundingClientRect(); return [c.scrollHeight > c.clientHeight + 40, Math.round(f.bottom - c.getBoundingClientRect().bottom)]; });
  check(scrolled[0] === true && (scrolled[1] as number) <= 24, `a long form scrolls to its end (${scrolled.join(", ")})`);
  await $("#pscroll input[aria-label='Video link']").fill("https://youtu.be/dQw4w9WgXcQ");
  await $("#pscroll input[aria-label='Video link']").press("Enter");
  await $("#pscroll input[aria-label='Video link']").blur();
  check((await form.locator(".cl-media").last().textContent())!.includes("youtu.be"), "its link is set in Settings");
  // Add page: a one-page form becomes two pages, the send button on the last
  await addPageNow();
  check((await form.locator("[data-cl-step]").count()) === 2 && (await $("#stepBar .pg").filter({ hasText: "Page 2" }).count()) === 1, "Add page splits a one-page form into pages");
  const pg1 = form.locator("[data-cl-step]").first(), pg2 = form.locator("[data-cl-step]").last();
  check((await pg1.locator("[data-cl-next]").count()) === 1 && (await pg1.locator("[type=submit]").count()) === 0 && (await pg1.locator("input[type='url']").count()) === 1, "the first page keeps the fields and gets Next");
  check((await pg2.locator("[type=submit]").count()) === 1, "the send button moves to the last page");
  await addPageNow();
  check((await form.locator("[data-cl-step]").count()) === 3, "Add page on a form with pages adds one more");
  if (shots) await p.screenshot({ path: `${shots}/9-pages.png` });
  await p.evaluate((id) => (window as unknown as { openStudio: (s: unknown) => void }).openStudio({ chatId: id }), firstChat);
  await form.locator("#title").waitFor();
  check((await form.locator("#title").textContent()) === "How was today?", "opening the first form again keeps its form");
  await $("#askBox button[type=submit]").click();
  await $("#thHist").click();
  check(((await $("#thList").textContent()) ?? "").includes("A daily check-in") && ((await $("#thList").textContent()) ?? "").includes("Make the button say Done") === false, "and its chats come back with it");
  await $("#thFold").click();

  // 9b. A built form switches brand only when asked, keeps its look until the new one is ready, then Tia moves it
  await toEdit();
  await $("#designBtn").click();
  await $("#themeChange").click();
  await $("#ownSite").fill("acme.dev");
  await $("#ownSite").press("Enter");
  const tiaN = (await calls()).filter((c) => c.mode === "tia").length;
  await $("#dlgBody button").filter({ hasText: "Use this brand" }).click();
  await p.waitForFunction(() => (window as unknown as { switched?: string[] }).switched?.length === 1);
  check((await p.evaluate(() => (window as unknown as { switched: string[] }).switched[0])) === "Finch to Acme", "adding a brand on a built form asks before switching it");
  await p.waitForFunction((n) => (window as unknown as { calls: { mode: string }[] }).calls.filter((c) => c.mode === "tia").length > n, tiaN);
  await idle();
  const sw = ((await calls()).filter((c) => c.mode === "tia")[tiaN]!.body as { content: string }[]).at(-1)!.content;
  check(sw.startsWith("Switch this form to Acme") && sw.includes("[The brand just changed from Finch to Acme."), "Tia moves the form to the new brand in one change");
  await $("#designBtn").click().catch(() => undefined);
  if (!(await $("#themeCard").count())) await $("#designBtn").click();
  check(((await $("#themeCard").textContent()) ?? "").includes("Acme"), "the form is on the new brand");

  // 9c. A template on a new form's empty canvas makes the form in its brand, opens it, and the empty form goes
  await p.evaluate(() => (window as unknown as { openStudio: (s: unknown) => void }).openStudio({ fresh: true }));
  await $("#tplGrid .tpl").first().waitFor();
  const tplId = await $("#tplGrid .tpl").first().getAttribute("data-tpl");
  const emptyChat = await p.evaluate(() => (window as unknown as { studioState: { chatId: string } | null }).studioState?.chatId ?? "");
  await $("#tplGrid .tpl").first().click();
  await $("#peekUse").click();
  await p.waitForFunction(() => (window as unknown as { calls: { mode: string }[] }).calls.some((c) => c.mode === "openForm"));
  const used = (await calls()).find((c) => c.mode === "useTemplate")!.body as { id: string; look: { kitId?: string; pages?: string } };
  check(used.look.pages === "one", "a template is made on one page or in pages, as its card showed it");
  check(used.id === tplId && used.look.kitId === "44444444-4444-4444-8444-444444444444", "a template is made in the new form's brand (the workspace's first)");
  check((await calls()).some((c) => c.mode === "openForm" && c.body === "77777777-7777-4777-8777-777777777777"), "the new form opens");
  check(!!emptyChat && (await calls()).some((c) => c.mode === "deleteChat" && c.body === emptyChat), "the empty chat it started from is removed");
  await $("#peekBack").click();
  await p.evaluate((id) => (window as unknown as { openStudio: (s: unknown) => void }).openStudio({ chatId: id }), firstChat);
  await form.locator("#title").waitFor();

  // 9d. A welcome screen: Add page puts it first, it's edited like any page, and Preview starts on it until Start. Forms
  // show no pictures (docs/diverse-forms-plan.md), so nothing offers one.
  await toEdit();
  await page(0);
  await $("#canvas").click({ position: { x: 6, y: 6 } });
  check((await $("#stepBar").isVisible()) && (await $("#panel button[aria-label='Welcome screen']").count()) === 0, "the form's settings hold no Welcome screen switch: the Welcome screen is a page");
  await $("#pageTools [data-add-page]").click();
  check((await $(".menu .mi").filter({ hasText: "Welcome screen" }).count()) === 1, "Add page offers the Welcome screen while there is none");
  await $(".menu .mi").filter({ hasText: "Welcome screen" }).click();
  check((await form.locator("[data-cl-cover] [data-cl-start]").count()) === 1 && (await $("#topSteps .ts.on").textContent())!.trim() === "Welcome screen", "Add page › Welcome screen adds a first screen with Start, shown in Edit");
  await $("#pageTools [data-add-page]").click();
  check((await $(".menu .mi").filter({ hasText: "Welcome screen" }).count()) === 0, "and only once");
  await p.keyboard.press("Escape");
  await $("#designBtn").click();
  await openFold("dbg");
  const bgPanel = (await $("#pscroll").textContent()) ?? "";
  check(bgPanel.includes("Color") && !/photo|picture/i.test(bgPanel) && (await $("#pscroll input[type=file]").count()) === 0, "Background holds a color and offers no photo");
  // The Welcome screen is edited like any page: its words and Start are its own.
  await $("#designBtn").click();
  await form.locator("[data-cl-cover] h1").click();
  check((await $("#selName").textContent()) === "Edit heading" && ((await $("#pscroll").textContent()) ?? "").includes("Insert field value") && (await $("#pscroll [aria-label='Required']").count()) === 0, "clicking its title picks the title, with text settings");
  await form.locator("[data-cl-cover] h1").click();
  await p.keyboard.press("ControlOrMeta+a").catch(() => undefined);
  await p.keyboard.type("Welcome aboard");
  await p.keyboard.press("Enter");
  check((await form.locator("[data-cl-cover] h1").textContent()) === "Welcome aboard", "its title is typed in place");
  await form.locator("[data-cl-cover] [data-cl-start]").click();
  check((await $("#selName").textContent()) === "Edit button" && (await $("#pscroll input[aria-label='Text']").count()) === 1, "clicking Start picks the button, with its words");
  await $("#pscroll input[aria-label='Text']").fill("Let's go");
  await $("#pscroll input[aria-label='Text']").press("Enter");
  check((await form.locator("[data-cl-cover] [data-cl-start]").textContent()) === "Let's go", "Start's words change from the panel");
  await p.locator("#undo").click();
  check((await form.locator("[data-cl-cover] [data-cl-start]").textContent()) === "Start", "undo works on the Welcome screen");
  await p.locator("#redo").click();
  // The screen itself (its free space), and the page box around it: neither borrows a field from Page 1.
  await form.locator("[data-cl-cover]").dispatchEvent("click");
  const coverPanel = (await $("#pscroll").textContent()) ?? "";
  check((await $("#pscroll [aria-label='Required']").count()) === 0 && !coverPanel.includes("Your name") && !coverPanel.includes("Display condition") && !coverPanel.includes("Photo"), "the Welcome screen's free space never shows another page's field, or a photo");
  await form.locator(".page").first().dispatchEvent("click");
  const pagePanel = (await $("#pscroll").textContent()) ?? "";
  check((await $("#pscroll [aria-label='Required']").count()) === 0 && !pagePanel.includes("Your name"), "the page box around the screens never shows a field from inside it");
  await addType("text");
  check((await form.locator("[data-cl-cover] [data-cl-start]").evaluate((b) => !!b.previousElementSibling && !b.previousElementSibling.matches("p.text"))) || (await form.locator("[data-cl-cover] > *").count()) > 3, "Add puts words on the Welcome screen, above Start");
  await p.locator("#undo").click();
  await form.locator("[data-cl-cover] h1").click();
  await $("#fbar button[aria-label='Edit with Tia']").click();
  check(((await $("#aboutText").textContent()) ?? "").startsWith("About: Heading") && (await $("#thread").isVisible()), "Ask Tia about this works on the Welcome screen");
  await $("#aboutX").click();
  await page(0);
  await toPreview();
  await form.locator("[data-cl-cover]").waitFor();
  check((await form.locator("[data-cl-step]").first().isHidden()) && (await form.locator("[data-cl-cover] [data-cl-start]").isVisible()), "Preview starts on the welcome screen, the questions wait");
  if (shots) await p.screenshot({ path: `${shots}/9d-cover.png` });
  await form.locator("[data-cl-start]").click();
  check((await form.locator("[data-cl-cover]").isHidden()) && (await form.locator("[data-cl-step]").first().isVisible()), "Start goes to the first page");
  if (shots) await p.screenshot({ path: `${shots}/9d-welcome.png` });
  await toEdit();
  // One question at a time: the switch, then Preview shows one question a screen and OK moves on
  await page(1);
  await $("#designBtn").click();
  await $("#pscroll button[aria-label='One question at a time']").click();
  check((await form.locator("form[data-cl-one]").count()) === 1, "the One at a time image turns it on");
  await page(1);
  await toPreview();
  const visibleQs = () => form.locator("[data-cl-one-step]:not([hidden]) :is(input:not([type=hidden]):not([type=checkbox]),textarea)").count();
  await form.locator("[data-cl-one-step]:not([hidden])").first().waitFor();
  check((await visibleQs()) === 1 && (await form.locator("[data-cl-one-step]:not([hidden]) [data-cl-next]").count()) === 1, "Preview shows one question a screen, with OK");
  if (shots) await p.screenshot({ path: `${shots}/9e-one.png` });
  await toEdit();
  await page(1);
  await $("#designBtn").click();
  await $("#pscroll button[aria-label='All questions at once']").click();
  check((await form.locator("form[data-cl-one]").count()) === 0, "and off again");

  // 9a. The parts of a health form (docs/healthcare-forms-plan.md, Part 3): a date of birth and an age rule read in
  // words and set in the panel, None of these added to check boxes and clearing them in Preview, a row's pick and its
  // choices, and the guardian that opens under 18 in Preview.
  const CARE_ID = "88888888-8888-4888-8888-888888888888";
  const CARE = `<div class="page" id="page"><form id="f"><div class="q" id="bq"><div data-cl-field="birth" data-cl-name="born" data-cl-label="Date of birth" id="born"></div></div>
<div class="q" id="gq" data-cl-show-if="born age < 18"><label class="label" for="g">Guardian</label><input class="field" id="g" name="guardian"></div>
<fieldset class="q" id="hq"><legend class="label">Had any of these</legend><div class="choices"><label class="choice"><input type="checkbox" name="had" value="Asthma"> Asthma</label><label class="choice"><input type="checkbox" name="had" value="Stroke"> Stroke</label><label class="choice"><input type="checkbox" name="had" value="Diabetes"> Diabetes</label></div></fieldset>
<div class="q" id="rq"><div data-cl-field="group" data-cl-name="react" data-cl-label="Reactions" data-cl-fields="To::text|How bad::choice::Mild;Severe" id="react"></div></div>
<button type="submit" class="btn" id="send">Send</button></form><section data-cl-thanks hidden class="thanks" id="thanks"><h2 class="heading" id="thx">Thanks</h2></section></div>`;
  // A request made on a template's page (firstAsk.ts): the form, in its style, opens with it already sent to Tia, once.
  const ASK_FORM = "99999999-9999-4999-8999-999999999999";
  const tiaAsks = async () => (await calls()).filter((c) => c.mode === "tia").length;
  const asksBefore = await tiaAsks();
  await p.evaluate(({ id, formId, html, css }) => {
    const w = window as unknown as { saved: Record<string, unknown>; openStudio: (s: unknown) => void };
    w.saved[id] = { id, name: "Tax appointment", state: "draft", brandId: "", formId, body: { html, css: "", style: "paper", styleCss: css, after: { kind: "thanks", url: "", routes: [] }, turns: [], log: [], ids: {}, langs: {}, langFrom: {}, lang: "" } };
    w.openStudio({ formId, ask: "Ask when they want to start" });
  }, { id: "99999999-9999-4999-8999-999999999998", formId: ASK_FORM, html: CARE, css: styleCssById("paper") });
  await $(".msg.me").filter({ hasText: "Ask when they want to start" }).waitFor();
  await idle();
  check((await tiaAsks()) === asksBefore + 1 && (await calls()).filter((c) => c.mode === "asked").length === 1, "a request made on a template's page is sent to Tia once, as the form opens");
  check((await $("#askIn").inputValue()) === "", "and her box is empty again");

  await p.evaluate(({ id, html }) => {
    const w = window as unknown as { saved: Record<string, unknown>; openStudio: (s: unknown) => void };
    w.saved[id] = { id, name: "Care", state: "draft", brandId: "44444444-4444-4444-8444-444444444444", formId: "", body: { html, css: "", after: { kind: "thanks", url: "", routes: [] }, turns: [], log: [], ids: {}, langs: {}, langFrom: {}, lang: "" } };
    w.openStudio({ chatId: id });
  }, { id: CARE_ID, html: CARE });
  await p.waitForFunction((id) => { const s = (window as unknown as { studioState: { chatId: string; ready: boolean } | null }).studioState; return !!s?.ready && s.chatId === id; }, CARE_ID);
  await toEdit();
  const careFold = async (id: string) => { const b = $(`#pscroll [data-fold='${id}']`); if ((await b.getAttribute("aria-expanded")) !== "true") await b.click(); };
  await form.locator("#gq label").click();
  await careFold("more");
  const years = $("#pscroll .cond input[aria-label='Value']");
  check((await years.inputValue()) === "18" && ((await $("#pscroll .cond").textContent()) ?? "").includes("is under"), "its age and its words are in the condition");
  await years.fill("16");
  await years.press("Tab");
  check((await form.locator("#gq").getAttribute("data-cl-show-if")) === "born age < 16", "a new age is saved in the rule");
  await form.locator("#hq legend").click();
  await careFold("more");
  await $("#pscroll button[aria-label='Include \"None of these\"']").click();
  check((await form.locator("#hq input[data-cl-none]").count()) === 1 && (await form.locator("#hq input[data-cl-none]").getAttribute("value")) === "None of these", "Allow None of these adds the choice");
  await form.locator("#rq").click();
  const rowPicks = $("#pscroll textarea[aria-label='Choices for How bad']");
  if (!(await rowPicks.count()) && (await $("#pscroll [data-fold='more']").count())) await careFold("more");
  check((await rowPicks.inputValue()) === "Mild\nSevere", "a row's pick shows its choices");
  await rowPicks.fill("Mild\nModerate\nSevere");
  await rowPicks.blur();
  check((await form.locator("#react").getAttribute("data-cl-fields")) === "To::text|How bad::choice::Mild;Moderate;Severe", "and saves the ones typed");
  if (shots) await p.screenshot({ path: `${shots}/9a-care.png` });
  await toPreview();
  check(await form.locator("#gq").isHidden(), "Preview hides the guardian before a date of birth");
  await form.locator("#born").getByLabel("Month").fill("3");
  await form.locator("#born").getByLabel("Day").fill("9");
  await form.locator("#born").getByLabel("Year").fill(String(new Date().getFullYear() - 8));
  check(await form.locator("#gq").isVisible(), "and asks for one for a child of 7 or 8");
  await form.locator("#hq input[value='Asthma']").check({ force: true });
  await form.locator("#hq input[data-cl-none]").check({ force: true });
  check(!(await form.locator("#hq input[value='Asthma']").isChecked()), "None of these clears the others in Preview");
  await toEdit();

  // 9b. Made right by code (docs/studio-v2-plan.md Part 16): a form whose CSS gives the calendar's cells fixed widths,
  // puts two fields side by side, paints a pale eyebrow, names a font that isn't the brand's, removes its radios with
  // display:none and draws its own dropdown arrow comes out with nothing in the form check at 390, 768 and 1100px, and
  // no Fix anywhere. Undo takes the tune back; the published page carries it and fits a 320px phone.
  const stateOf = () => p.evaluate(() => (window as unknown as { studioState: { chatId: string; ready: boolean; issues: { level: string; text: string }[]; measured?: string[]; state: string } }).studioState);
  await p.evaluate(({ id, html, css }) => {
    const w = window as unknown as { saved: Record<string, unknown>; openStudio: (s: unknown) => void };
    w.saved[id] = { id, name: "Book a call", state: "draft", brandId: "44444444-4444-4444-8444-444444444444", formId: "", body: { html, css, after: { kind: "thanks", url: "", routes: [] }, turns: [], log: [], ids: {}, langs: {}, langFrom: {}, lang: "" } };
    w.openStudio({ chatId: id });
  }, { id: BAD_ID, html: BAD_HTML, css: BAD_CSS });
  await p.waitForFunction((id) => { const s = (window as unknown as { studioState: { chatId: string; ready: boolean } | null }).studioState; return !!s?.ready && s.chatId === id; }, BAD_ID);
  const settled = async () => {
    // The tune lands as its own changes; the check is settled once nothing moves for a moment.
    let last = "", same = 0;
    for (let i = 0; i < 60 && same < 4; i++) { await p.waitForTimeout(400); const now = JSON.stringify(await stateOf()) + (await p.evaluate((id) => (window as unknown as { saved: Record<string, { body: { css: string } }> }).saved[id]?.body.css ?? "", BAD_ID)); same = now === last ? same + 1 : 0; last = now; }
  };
  await settled();
  const badState = await stateOf();
  const badIssues = [...badState.issues.map((i) => i.text), ...(badState.measured ?? [])];
  check(badState.measured !== undefined && badIssues.length === 0, `a form with fixed calendar cells, side-by-side fields, a pale eyebrow, another font and hidden radios has nothing in the form check, and the measure finds nothing at 390, 768 and 1100px${badIssues.length ? `: ${badIssues.join("; ")}` : ""}`);
  const tuned = await p.evaluate((id) => (window as unknown as { saved: Record<string, { body: { css: string } }> }).saved[id]!.body.css, BAD_ID);
  check(tuned.includes("/* claritia: readable */") && /\.eyebrow[^{]*\{color:#[0-9a-f]{6}/.test(tuned) && !/Lobster|Pacifico/.test(tuned), "the pale eyebrow is made readable and the other fonts are the brand's, in the form's own CSS");
  await p.evaluate(() => (window as unknown as { drawCheck: () => void }).drawCheck());
  check((await p.locator("#hdrCheck").textContent())!.includes("No issues found") && (await p.locator("#hdrCheck button").count()) === 0, "the form check says Nothing to fix, with no Fix or Fix all");
  if (shots) await p.screenshot({ path: `${shots}/9f-made-right.png` });
  // In the editor's phone width: no sideways scroll, choices reachable, one arrow on the dropdown.
  await toEdit();
  await $("#d-phone").click();
  await p.waitForTimeout(500);
  const canvas = await form.evaluate((host) => {
    const r = host.shadowRoot!;
    const root = r.querySelector(".cl-root") as HTMLElement;
    const radio = r.querySelector('input[name="size"]') as HTMLInputElement;
    const sel = r.querySelector("select") as HTMLSelectElement;
    const ss = getComputedStyle(sel);
    const arrows = [getComputedStyle(sel.parentElement!, "::after").content, getComputedStyle(sel.parentElement!, "::before").content].filter((c) => c && c !== "none" && c !== "normal").length;
    const row = r.querySelector("#names") as HTMLElement;
    const [a, b] = [...row.querySelectorAll("input")].map((x) => x.getBoundingClientRect());
    return { fits: root.scrollWidth <= root.clientWidth + 1, radio: getComputedStyle(radio).display !== "none" && getComputedStyle(radio).visibility !== "hidden", appearance: ss.appearance, arrow: /svg/.test(ss.backgroundImage), arrows, stacked: !!a && !!b && b.top > a.bottom - 1 };
  });
  check(canvas.fits && canvas.stacked, "on a phone the two fields stack and nothing scrolls sideways");
  check(canvas.radio, "radios a design removed stay there for the keyboard, out of sight");
  check(canvas.appearance === "none" && canvas.arrow && canvas.arrows === 0, "the dropdown shows one arrow: the browser's is off and the form's own no longer exists");
  await $("#d-desk").click();
  // Undo takes the tune back: the measure sees what the tune had made right, and the owner is asked nothing.
  await p.locator("#undo").click();
  await settled();
  const undone = await stateOf();
  check((undone.measured ?? []).some((t) => /low contrast/.test(t)) && !undone.issues.some((i) => /low contrast/.test(i.text)), "Undo takes the readable colors back: the measure sees the pale text, and the owner's form check stays quiet");
  if (shots) {
    await p.evaluate(() => (window as unknown as { drawCheck: () => void }).drawCheck());
    await p.screenshot({ path: `${shots}/9g-after-undo.png` });
  }
  await p.locator("#redo").click();
  await settled();
  check((await stateOf()).issues.length === 0 && !(await stateOf()).measured?.length, "Redo puts it back");
  // Published: the page carries it, and fits a 320px phone.
  await toPreview();
  await p.locator("#hdrAction").click();
  await p.waitForFunction(() => document.getElementById("hdrAction")!.textContent === "Share");
  const badPub = (await calls()).filter((c) => c.mode === "publish").at(-1)!.body as Parameters<typeof pageForm>[0];
  check(badPub.css.includes("/* claritia: readable */"), "Publish sends the readable colors with the form's CSS");
  const badMade = checkForm(pageForm(badPub).form);
  live = "form" in badMade ? badMade.form : null;
  const sp = await browser.newPage({ viewport: { width: 320, height: 760 } });
  sp.on("pageerror", (e) => errors.push(`live 320: ${e.message}`));
  await sp.goto(`http://localhost:${port}/live`);
  const sf = sp.locator("claritia-form");
  await sf.locator("#fn").waitFor();
  const wide = () => sp.evaluate(() => document.documentElement.scrollWidth);
  check((await wide()) <= 320, `the published form fits a 320px phone (${await wide()}px)`);
  await sf.locator(".cl-pick").first().waitFor({ timeout: 5000 }).catch(() => undefined);
  const pick = await sf.locator(".cl-pick").first().evaluate((b) => ({ bg: getComputedStyle(b).backgroundImage, svgs: b.querySelectorAll("svg").length })).catch(() => null);
  check(!!pick && pick.bg === "none" && pick.svgs === 1, "the published dropdown has one arrow");
  await sf.locator('input[name="size"]').first().focus();
  await sp.keyboard.press("Space");
  check(await sf.locator('input[name="size"]').first().isChecked(), "a choice is selected with the keyboard");
  const tap = await sf.locator("label:has(input[name=size])").first().evaluate((l) => l.getBoundingClientRect().height);
  check(tap >= 44, `choices are at least 44px tall (${Math.round(tap)}px)`);
  await sf.locator("#fn").fill("Ana");
  await sf.locator("#em").fill("ana@example.com");
  if (await sf.locator("#clr-consent").count()) await sf.locator("#clr-consent").check();
  await sf.locator("[type=submit]").click();
  await sf.locator("#thanks").waitFor();
  check((await wide()) <= 320, `the thank-you fits a 320px phone (${await wide()}px)`);
  if (shots) await sp.screenshot({ path: `${shots}/9h-live-320.png`, fullPage: true });
  await sp.close();
  await toEdit();
  // The form check closes, as the header's menu does on a click outside it (the Design panel now runs to the top).
  await p.evaluate(() => { document.getElementById("hdrCheck")!.hidden = true; });

  // 10. Delete a brand from the gallery
  await $("#designBtn").click();
  if (!(await $("#themeChange").count())) await $("#designBtn").click();
  await $("#themeChange").click();
  await $("#layer button[aria-label='Delete Finch']").click();
  await $("#layer .mdel button").filter({ hasText: "Delete" }).click();
  check((await calls()).some((c) => c.mode === "delete"), "a brand can be deleted from the gallery");
  // 11. A new workspace with no brand: a style picked from the bar readies Tia at once, and Start blank with no look at
  // all starts in the first style, so it can publish.
  const newWorkspace = async () => {
    const np = await browser.newPage({ viewport: { width: 1360, height: 860 } });
    np.on("pageerror", (e) => errors.push(`fresh: ${e.message}`));
    await np.goto(`http://localhost:${port}/`);
    await np.locator("#studio #tplGrid .tpl").first().waitFor();
    return np;
  };
  const n1 = await newWorkspace();
  await n1.locator("#studio #askIn").click();
  await n1.locator("#studio #themeDlg .tcard").filter({ hasText: "Grove" }).click();
  check((await n1.locator("#studio #askIn").getAttribute("placeholder")) === "Describe the form" && !(await n1.locator("#studio #send").isDisabled()), "a style selected from the bar readies Tia's bar at once");
  await n1.close();
  const n2 = await newWorkspace();
  await n2.locator("#studio #blankBtn").click();
  await n2.waitForFunction(() => !!(window as unknown as { studioState: { canPublish: boolean } | null }).studioState?.canPublish);
  check((await n2.locator("#studio #askIn").getAttribute("placeholder")) === "Describe the change you want" && !(await n2.locator("#hdrAction").isDisabled()), "Start blank with no look starts in the first style: Publish and Tia are ready");
  await n2.close();

  void sh;
  check(errors.length === 0, `no page errors${errors.length ? `: ${errors.join("; ")}` : ""}`);
} finally {
  await browser.close();
  server.close();
}
if (failures.length) {
  console.log(`\n${failures.length} failed`);
  process.exit(1);
}
console.log("\nall passed");
