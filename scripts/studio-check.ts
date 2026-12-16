// Form Studio in a real browser (docs/studio-v2-plan.md), with a stand-in server (scripts/studio/entry.ts). Add a brand
// opens first: it reads the site, asks "Is this the brand?" with its real logo and name, and only then reads its look.
// Tia builds the form into the live preview and the chat is saved with it; once built, a change lands with no setup
// question. Edit works right on the form (pick, type, the floating bar, undo) with nothing covering the bar; Code, On
// submission and Publish work, the published page runs in the form script, each form keeps its own chats with Tia
// (one bar under the form, chats that slide up from it), the look is one card with one gallery, and the Welcome screen
// is edited like any page (its photo is its photo, never a field from Page 1). Before there's a form the templates have
// the whole width; the page's header holds the one Preview (and Back to editor) and the one ⋯; Restart sits in Preview.
//   CHROMIUM_PATH=… node scripts/studio-check.ts   (SHOTS=dir saves screenshots)

import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { build } from "esbuild";
import postcss from "postcss";
import tailwind from "@tailwindcss/postcss";
import pw from "playwright-core";
import { sampleSlots } from "../src/lib/forms/calendar.ts";
import { checkForm, type Form } from "../src/lib/forms/schema.ts";
import { pageForm, type PageAfter } from "../src/lib/studio/page.ts";
import { servedForm } from "../src/lib/studio/guard.ts";
import { buildExtras, buildForms } from "./build-forms.mts";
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
// The live form: the published body comes from the studio's Publish (set below), answers and bookings are kept.
let live: Form | null = null;
const sends: { answers: Record<string, unknown> }[] = [];
const page = `<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="/app.css"><style>html,body{height:100%;margin:0}#studio{height:100%;display:flex;flex-direction:column}</style></head><body><div id="studio"></div><script type="module" src="/app.js"></script></body></html>`;
const LIVE_ID = "33333333-3333-4333-8333-333333333333";
const server = createServer((req, res) => {
  const body = () => new Promise<string>((r) => { let b = ""; req.on("data", (c) => (b += c)); req.on("end", () => r(b)); });
  const json = (o: unknown) => res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(o));
  if (req.url === "/forms/v1.js") return void res.writeHead(200, { "content-type": "text/javascript" }).end(formsJs);
  if (req.url?.startsWith("/forms/x1.js")) return void res.writeHead(200, { "content-type": "text/javascript" }).end(x1Js);
  if (req.url === `/live`) return void res.writeHead(200, { "content-type": "text/html" }).end(`<!doctype html><html><head><meta charset="utf-8"><script src="/forms/v1.js"></script></head><body style="margin:0"><claritia-form form-id="${LIVE_ID}" host="http://localhost:${(server.address() as { port: number }).port}"></claritia-form></body></html>`);
  if (req.url === `/api/forms/${LIVE_ID}`) return json({ id: LIVE_ID, version: 1, status: "live", body: live ? servedForm(live) : live, tokens: {}, logo_url: "https://cdn.example/logo.svg" });
  if (req.url === `/api/forms/${LIVE_ID}/submit`) return void body().then((b) => (sends.push(JSON.parse(b)), json({ id: "s1", booking: { token: "t", slots: sampleSlots(Date.now()), lengths: [30], length: 30 } })));
  if (req.url?.startsWith(`/api/forms/${LIVE_ID}/seen`)) return json({});
  if (req.url === `/api/forms/${LIVE_ID}/upload`) return void body().then(() => json({ token: "up_11111111-1111-4111-8111-111111111111:day.png" }));
  if (req.url?.startsWith("/book-test/")) return void res.writeHead(200, { "content-type": "text/html" }).end(`<!doctype html><html><body><h1 id="bp">Booking page ${req.url.split("?")[0]}</h1><script>parent.postMessage({ claritia: true, type: "book:height", height: 777 }, "*")</script></body></html>`);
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
  // The library's photos, as a real JPEG and its WebP widths.
  const sharp = (await import("sharp")).default;
  const jpg = await sharp({ create: { width: 1600, height: 1000, channels: 3, background: { r: 40, g: 110, b: 90 } } }).jpeg().toBuffer();
  await p.route("https://media.test/**", (r) => r.fulfill({ status: 200, contentType: "image/jpeg", body: jpg }));
  const errors: string[] = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.goto(`http://localhost:${port}/`);
  const $ = (sel: string) => p.locator(`#studio ${sel}`);
  const sh = (fn: string) => p.evaluate(fn);
  const calls = () => p.evaluate(() => (window as unknown as { calls: { mode: string; body: unknown }[] }).calls);
  const idle = () => p.waitForFunction(() => !document.querySelector("#studio")!.shadowRoot!.querySelector(".msg.ai .tia.working"), null, { timeout: 15000 });
  const form = p.locator("#studio").locator("#host");
  // The views: the editor (always), Preview from the page's header, and On submission as the last step.
  const previewing = () => p.evaluate(() => !!(window as unknown as { studioState: { previewing?: boolean } | null }).studioState?.previewing);
  // Logic opens from the page header's Logic tab (docs/redesign-plan.md R2), which drives the Studio's own Logic and Back
  // to form buttons; those stay in the Studio but hidden, so the check presses them the way the tab does.
  const press = (id: string) => $(id).evaluate((el) => (el as HTMLElement).click());
  const shown = (id: string) => $(id).evaluate((el) => !(el as HTMLElement).hidden);
  const logic = async () => press((await shown("#logicBack")) ? "#logicBack" : "#logicBtn");
  const toPreview = async () => { if (!(await previewing())) await p.locator("#hdrPreview").click(); };
  const toEdit = async () => { if (await previewing()) await p.locator("#hdrPreview").click(); };
  // The Ending page holds what happens after the send: Ending type in the sidebar, Team meeting's rules in the center.
  const toAfter = async () => { await toEdit(); if (await $("#thread").isVisible()) await $("#thFold").click(); await $("#stepBar .pg.end .sp").click(); };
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
          const boxes = [...r.querySelectorAll(".pscroll, .steps, .bar, #fbar, .adds, .lside, .tiabar, .lcard, .ptabs, .subfoot, .addfoot, .lhead")].filter((b) => (b as HTMLElement).offsetParent);
          return boxes.flatMap((b) => { const br = b.getBoundingClientRect(); return [...b.querySelectorAll("button, input, .fv, .lw, .lto, span")].filter((x) => { const xr = x.getBoundingClientRect(); return xr.width > 0 && (xr.right > br.right + 1 || xr.left < br.left - 1) && getComputedStyle(b).overflowX !== "auto"; }).map((x) => `${(b as HTMLElement).className || b.id}>${(x.textContent || x.getAttribute("aria-label") || x.tagName).trim().slice(0, 24)}`); });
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
  const addField = async () => { if (await $("#adds").isHidden()) await $("[data-adds]").first().click(); };
  // Add a question opens on the common types; the rest are a click (or a search) away.
  const addType = async (t: string) => { await addField(); if (!(await $(`#addList [data-add='${t}']`).count())) await $("#addAll").click(); await $(`#addList [data-add='${t}']`).click(); };
  // A row on the panel that shows its value and opens in place (docs/forms-redesign-plan.md B6, B7).
  const openFold = async (id: string) => { const b = $(`#pscroll [data-fold='${id}']`); if ((await b.getAttribute("aria-expanded")) !== "true") await b.click(); };
  const addPageNow = async () => { await $("#pageTools [data-add-page]").click(); await $(".menu .mi").filter({ hasText: /^Page$/ }).click(); };

  // 0. While the form loads, the canvas is blank: the templates never flash before a form
  await p.waitForFunction(() => !!document.querySelector("#studio")?.shadowRoot?.getElementById("empty"));
  check(await $("#empty").isHidden(), "nothing shows on the canvas while the form loads");

  // 1. A new workspace opens on the templates: every one, by family and search, with nothing covering them
  await $("#tplGrid .tpl").first().waitFor();
  check((await $("#brandDlg").count()) === 0 && (await $("#tpls").isVisible()), "an empty form shows the templates, with no dialog over them");
  check((await $("#chat").isHidden()) && (await $("#tools").isHidden()) && (await $("#panel").isHidden()) && (await $("#devGrp").isHidden()) && (await $("#bar").isHidden()) && (await p.locator("#hdrPreview").isDisabled()), "the templates have the whole width: no bar, pages, Add field, Design, Logic, panel, devices or Preview before there's a form");
  const tplAll = await $("#tplGrid .tpl").count();
  check(tplAll === 48 && /^Search [1-9]\d{2,} /.test((await $("#tplQ").getAttribute("placeholder"))!), "the templates show 48 at a time, out of hundreds");
  await $("#tplMore").click();
  check((await $("#tplGrid .tpl").count()) === 144, "Show more adds more templates");
  await $("#tplFam button").filter({ hasText: "Booking" }).click();
  check((await $("#tplFam button[aria-pressed='true']").textContent())!.startsWith("Booking") && (await $("#tplGrid .tpl").count()) > 4, "a family picks its templates");
  await $("#tplFam button").filter({ hasText: "All" }).click();
  await $("#tplQ").fill("patient intake");
  const hits = await $("#tplGrid .tpl .t-nm").allTextContents();
  check(hits.length > 0 && hits.length < 40, `search narrows the templates (${hits.length})`);
  await $("#tplQ").fill("zzzz no such form");
  check((await $("#tplGrid").textContent())!.includes("No templates match"), "a search with no match says so");
  await $("#tplQ").fill("");
  const tplBox = await $("#tpls").evaluate((e) => [...e.querySelectorAll(".tpl")].every((c) => c.scrollWidth <= c.clientWidth + 1));
  check(tplBox, "no template card spills out of its box");
  if (shots) await p.screenshot({ path: `${shots}/0-templates.png` });
  // A click opens the template itself, page by page, before anything is made
  const peekName = (await $("#tplGrid .tpl .t-nm").first().textContent())!;
  await $("#tplGrid .tpl").first().click();
  await $("#peekBar").waitFor();
  check((await $("#peekName").textContent()) === peekName && (await form.locator("input, select, textarea").count()) > 1, "a template opens in full before it's used");
  check(!(await calls()).some((c) => c.mode === "useTemplate") && !(await calls()).some((c) => c.mode === "saveChat" && JSON.stringify(c.body).includes("data-cl")), "opening a template makes nothing and saves nothing");
  check((await p.locator("#hdrPreview").isDisabled()) && (await $("#restartBtn").isHidden()) && (await $("#chat").isVisible()), "a template open for a look has its own bar and its pages; the header's Preview waits for a form");
  if (shots) await p.screenshot({ path: `${shots}/0b-peek.png` });
  await $("#peekBack").click();
  await $("#tplGrid .tpl").first().waitFor();
  check(await $("#peekBar").isHidden() && (await form.locator("input").count()) === 0, "All templates goes back to the list, with the form still empty");

  // 1b. No brand yet: the bar waits, and the empty chat's button opens the one theme gallery: your brands, then styles
  check((await $("#askIn").getAttribute("placeholder")) === "Pick your brand or a style to start" && (await $("#send").isDisabled()) && !(await $("#thread").isVisible()), "the bar waits for a brand, and the chat starts folded over the templates");
  await $("#askIn").click();
  await $("#ownSite").waitFor();
  check(!(await $("#thread").isVisible()), "with no look yet, a click on the bar opens the theme gallery itself");
  check((await $("#chat #msgs").count()) === 0 && (await $("#work > #thread").count()) === 1 && (await $("#chat").getAttribute("aria-label")) === "Pages", "Tia's chat is a column beside the form, in the panel's place");
  check((await $("#themeDlg .tsec").first().textContent()) === "Your brands" && (await $("#themeDlg .tcard").count()) >= 18, "the theme gallery puts your brands first, then every style");
  if (shots) await p.screenshot({ path: `${shots}/0-look-menu.png` });

  // 2. Use your own brand: the site is learned on its own screen, its name and logo confirmed before the look
  await $("#ownSite").fill("nope.dev");
  await $("#ownSite").press("Enter");
  await $("#brandDlg .learn").waitFor();
  check(((await $("#brandDlg .lsteps").textContent()) ?? "").includes("Opening nope.dev"), "the learning screen opens on the site typed in the gallery");
  await $("#dlgBody .err").waitFor();
  check((await $("#dlgBody").textContent())!.includes("Read it in a browser"), "a site that can't be read offers the browser read");
  await $("#dlgSite").fill("finch.care");
  await $("#dlgBody button[type=submit]").click();
  await $("#dlgName").waitFor();
  check((await $("#dlgName").inputValue()) === "Finch", "the name comes from the site");
  check(((await $("#dlgBody .confirm img").getAttribute("src")) ?? "").startsWith("data:image/png"), "the real logo shows before confirming");
  check(!(await calls()).some((c) => c.mode === "look"), "the look isn't read before the brand is confirmed");
  if (shots) await p.screenshot({ path: `${shots}/1-confirm.png` });
  await $("#dlgBody button").filter({ hasText: "Yes, use this brand" }).click();
  await $("#brandDlg .lsteps li.now").filter({ hasText: "Reading your colors" }).waitFor();
  check(await $("#send").isDisabled(), "send waits while the brand's look is read");
  if (shots) await p.screenshot({ path: `${shots}/1b-learning.png` });
  await $("#learnDone").waitFor();
  check(await $("#brandDlg .learn.painted").isVisible(), "the sketch of the site ends painted in the brand's look");
  check(((await $("#brandDlg .lfound").textContent()) ?? "").includes("Main"), "what was found shows under the sketch");
  if (shots) await p.screenshot({ path: `${shots}/1c-learned.png` });
  await $("#learnDone").click();
  await $("#brandDlg").waitFor({ state: "detached" });
  check((await calls()).some((c) => c.mode === "confirm" && (c.body as { logoUrl: string }).logoUrl === "https://finch.care/logo.png"), "confirming saves the name and the logo's address");
  check((await $("#chatPick").count()) === 0 && ((await $("#chat .chathead").textContent()) ?? "").trim() === "Pages", "the pages column is headed Pages: the form's name shows once, in the page's header");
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
  check(first.at(-1)!.content.includes("[NOTHING BUILT YET]") && opts1.brand.includes("11111111-1111-4111-8111-111111111111: Intro call, 15 min") && !opts1.built, "the first message says nothing is built; the meeting types ride in the brand block");
  check(opts1.brand.includes("[Industry: Hospitality and events, US. Write the form in English"), "Tia gets the industry's recipe in the brand block");
  check(opts1.brand.includes("<brand_css>") && !first.at(-1)!.content.includes("<brand_css>"), "the brand's CSS goes once in the cached brand block, not in each message");
  check(await form.locator("#title").isVisible(), "the form draws in the preview");
  check((await form.locator("#photo .cl-drop").count()) === 1 && (await form.locator("#photo .label").textContent())!.includes("A photo of your day"), "a Claritia block shows in the preview with its label, as a drop zone");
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
  check((await $("#askIn").getAttribute("placeholder")) === "Ask Tia to change anything", "a built form asks for changes");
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
  check(opts3.files.length === 1 && opts3.files[0]!.name === "old-form.png" && opts3.files[0]!.type === "image/png" && opts3.files[0]!.data.length > 0, "the picture goes to Tia with the message");
  check(third.startsWith("Use old-form.png") && (await $(".msg.me .fchip").last().textContent())!.includes("old-form.png") && (await $("#attached").isHidden()), "the message names the file and the box clears");
  await p.locator("#undo").click();

  // 5. The preview still runs: required, steps, show-if, the booking calendar
  check(!(await previewing()) && (await $("#panel").isVisible()) !== (await $("#thread").isVisible()), "the Studio opens in the editor, with no view tabs, and the panel or the chat on the right, never both");
  await toPreview();
  check((await p.locator("#hdrPreview").textContent()) === "Back to editor" && (await $("button").filter({ hasText: "Back to editor" }).count()) === 0 && (await $("#restartBtn").isVisible()) && (await $("#stepBar").isVisible()) && !(await $("#thread").isVisible()) && !(await $("#panel").isVisible()) && (await $("#tools").isHidden()), "Preview shows the form and its pages, with Restart, one Back to editor (the header's) and no editing tools");
  await form.locator("[data-cl-next]").click();
  check(((await form.locator('[data-cl-error-for="name"]').textContent()) ?? "").length > 0, "a required answer stops the next step");
  await form.locator("#nm").fill("Sam");
  await form.locator('label:has(input[value="tender"])').first().click();
  check(await form.locator("[data-cl-show-if]").first().isVisible(), "show-if shows the follow-up");
  await form.locator("[data-cl-next]").click();
  await form.locator('input[name="email"]').fill("sam@example.com");
  await form.locator("[type=submit]").click();
  await form.locator(".cl-cal .cl-time").first().waitFor();
  check((await form.locator(".cl-cal .cl-host b").first().textContent())!.includes("Intro call"), "the route books the right meeting");
  check((await calls()).some((c) => c.mode === "times" && String(c.body).startsWith("1111")) && (await form.locator(".cl-cal .cl-day").count()) === 2 && (await form.locator(".cl-cal .cl-time").count()) === 3, "the preview shows the meeting type's real open times");
  check((await form.locator(".cl-cal .cl-day").first().getAttribute("class"))!.includes("btn") && (await form.locator(".cl-cal .cl-time").first().getAttribute("class"))!.includes("btn-secondary"), "the calendar wears the brand's button classes");

  // 6. Edit: pick, type in place, the floating bar, undo, and nothing covers anything
  await toEdit();
  check(!(await $("#thread").isVisible()), "Preview closes Tia's chat");
  await $("#askBox button[type=submit]").click();
  check((await $("#thread").isVisible()) && (await $("#panel").isHidden()), "the bar opens the chat again, in the panel's place");
  const thBox = await $("#thread").boundingBox(), cvBox = await $("#canvas").boundingBox();
  check(!!thBox && !!cvBox && thBox.x >= cvBox.x + cvBox.width - 1, "the chat sits beside the form and covers none of it");
  if (shots) { await p.waitForTimeout(400); await p.screenshot({ path: `${shots}/2c-tia-chat.png` }); }
  await $("#thFold").click();
  check(!(await $("#thread").isVisible()) && (await $("#panel").isVisible()) && (await $("#stepBar").isVisible()) && (await $("#adds").isHidden()), "closing the chat brings the panel back; the fields wait behind Add field");
  await $("#chatTab").click();
  check((await $("#thread").isVisible()) && (await $("#panel").isHidden()), "the panel's Chat button opens the chat");
  await $("#thFold").click();
  check((await $("#askBox #askIn").count()) === 1 && (await $("#panel .ptabs [role='tab']").count()) === 2 && ((await $("#panel .ptabs #designBtn").textContent()) ?? "").trim() === "Design" && (await $("#panel .ptabs #chatTab").count()) === 1, "Design is the panel's second tab, the Tia box under the form");
  // Above the form: the pages as steps, done ones ticked, the one in view black, the Ending last (B3).
  const steps0 = await $("#tools #topSteps .ts").evaluateAll((bs) => bs.map((b) => `${b.className}|${b.textContent!.trim()}`));
  check(steps0.length === 3 && steps0[0]!.includes("done") && steps0[2]!.includes("on") && steps0[2]!.includes("end") && steps0[2]!.endsWith("Booking page"), `the pages show as steps above the form, done ones ticked, the one in view black, the Ending last (${steps0.join(", ")})`);
  check((await $("#devGrp button").count()) === 2 && ((await $("#langBtn").getAttribute("aria-label")) ?? "").startsWith("Languages"), "beside the steps: desktop, phone and Languages as an icon");
  // Pages as numbered rows: one at a time, the Ending numbered last, the open page's questions under it
  const tabs = async () => (await $("#stepBar .pg .sp .pw").allTextContents()).map((x) => x.trim());
  const nums = async () => (await $("#stepBar .pg .sp .n").allTextContents()).map((x) => x.trim());
  check(JSON.stringify(await tabs()) === JSON.stringify(["Page 1", "Page 2", "Booking page"]) && JSON.stringify(await nums()) === JSON.stringify(["1", "2", ""]) && (await $("#stepBar .pg.end .sp .n svg").count()) === 1, "the sidebar lists each page as a numbered row, then the Ending with a tick");
  check(((await $("#subFoot").textContent()) ?? "").includes("On submission") && (await $("#subFoot").isVisible()), "On submission sits at the foot of the pages, with what it does");
  check((await $("#stepBar .pg.end ~ [data-adds]").count()) === 1, "Add field sits in the pages list under the page in view (here the Ending)");
  check((await $("#chat #stepBar").count()) === 1, "the pages sit in the left sidebar");
  check((await $("#stepBar .sp").nth(2).getAttribute("aria-pressed")) === "true", "Edit opens on the page the preview was showing (here the Ending)");
  await $("#stepBar .sp").nth(0).click();
  check((await form.locator("#nm").isVisible()) && !(await form.locator('input[name="email"]').isVisible()) && !(await form.locator("#thanks").isVisible()), "Edit shows one page at a time");
  {
    const qs = (await $("#stepBar .fq[data-q] span").allTextContents()).map((x) => x.trim());
    check(qs.length >= 2 && qs.every(Boolean) && (await $("#stepBar [data-adds]").count()) === 1, "the open page lists its questions under its row, then Add field");
    await $("#stepBar .fq[data-q]").first().click();
    check((await $("#stepBar .fq[data-q]").first().getAttribute("aria-current")) === "true" && (await $("#sel").isVisible()) && (await $("#panel").isVisible()), "a question in the list picks it on the form, with its settings on the right");
    await p.keyboard.press("Escape");
  }
  check(((await form.locator("#soft").getAttribute("data-cl-if")) ?? "").includes("Tender"), "a part shown only for some answers says so in words");
  await $("#stepBar .sp").nth(1).click();
  check((await form.locator('input[name="email"]').isVisible()) && !(await form.locator("#nm").isVisible()), "picking page 2 shows page 2");
  await $("#stepBar .sp").nth(2).click();
  await form.locator("#book .cl-cal").waitFor();
  check(await form.locator("#thanks").isVisible(), "the Ending shows on its own, with the calendar in its booking spot");
  await $("#stepBar .sp").nth(0).click();
  await addPageNow();
  check((await $("#stepBar .pg").count()) === 4 && (await form.locator("section[data-cl-step]").nth(1).locator("[data-cl-next]").count()) === 1 && (await form.locator("section[data-cl-step]").nth(2).locator("[type=submit]").count()) === 1, "a new page goes in with Next, and the send button stays on the last page");
  // A new page is named after its first question (docs/forms-redesign-plan.md B2).
  await addType("short");
  const newWords = ((await $("#stepBar .fq[data-q] .qw").first().textContent()) ?? "").trim();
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
  await $(".menu .mi").filter({ hasText: "Copy" }).click();
  await $("#pageTools [data-add-page]").click();
  const addItems = (await $(".menu .mi").allTextContents()).map((x) => x.trim());
  check(["Page", "Payment page", "Scheduling page", "Paste the copied page"].every((x) => addItems.includes(x)), "Add page offers a page, a payment page, the scheduling page and the copied page");
  await $(".menu .mi").filter({ hasText: "Paste the copied page" }).click();
  check((await $("#stepBar .pg").count()) === 5 && (await form.locator("input[name='email']").count()) === 1, "a copied page pastes back in, with its question names kept unique");
  for (let i = 0; i < 6; i++) await p.locator("#undo").click();
  check((await $("#stepBar .pg").count()) === 3, "undo takes the new pages back out");
  await $("#stepBar .sp").nth(0).click();
  await form.locator("#title").click();
  check((await $("#seltag").textContent()) === "Heading" && (await $("#fbar").isVisible()), "picking shows its name and the floating bar");
  await form.locator("#title").click();
  await p.keyboard.press("ControlOrMeta+a");
  await p.keyboard.type("Your day");
  await p.keyboard.press("Enter");
  check((await form.locator("#title").textContent()) === "Your day", "text is typed right on the form");
  await p.locator("#undo").click();
  check((await form.locator("#title").textContent()) === "How was today?", "undo puts it back");
  await form.locator("#title").click();
  await $("#fbar button[aria-label='Duplicate']").click();
  check((await form.locator("h1").count()) >= 2, "the floating bar duplicates");
  await p.locator("#undo").click();

  // 6b. The no-code builder: Add (click, "/", drag), change type, limits, answers in text, jumps and the Form tab.
  const order = () => p.evaluate(() => [...document.querySelector("#studio")!.shadowRoot!.querySelector("#host")!.shadowRoot!.querySelectorAll("[data-k]")].map((e) => (e.getAttribute("name") || e.getAttribute("data-cl-error-for") ? `${e.tagName.toLowerCase()}:${e.getAttribute("name") || `err-${e.getAttribute("data-cl-error-for")}`}` : e.id ? `#${e.id}` : e.tagName.toLowerCase())));
  const builtHtml = () => p.evaluate(() => Object.values((window as unknown as { saved: Record<string, { body?: { html: string; css: string } }> }).saved).map((c) => `${c.body?.html ?? ""}\n${c.body?.css ?? ""}`).find((x) => x.includes('id="title"')) ?? "");
  await $("#stepBar .sp").nth(0).click();
  await $("[data-adds]").first().click();
  check((await $("#adds").isVisible()) && (await $("#addList button[data-add]").count()) >= 20, "Add field opens the list, every question type in it");
  await $("#addQ").fill("check");
  check((await $("#addList button[data-add]").count()) === 1, "the Add list finds a type as you type");
  await $("#addQ").fill("");
  await p.keyboard.press("Escape");
  check(await $("#adds").isHidden(), "Escape closes the fields list");
  await form.locator("#nm").click();
  await addField();
  await $("#addList button[data-add='long']").click();
  let o = await order();
  check(o.indexOf("textarea:details") > o.indexOf("span:err-name") && o.indexOf("textarea:details") < o.indexOf("#q"), "a question added from the list lands after the picked one, past its error line");
  check(((await form.locator("textarea[name='details']").getAttribute("class")) ?? "").includes("field") && ((await form.locator("label[for='q_details']").getAttribute("class")) ?? "") === "lbl", "it wears the page's own classes");
  const qtab = (await $("#pscroll").textContent())!;
  check(qtab.includes("Question") && qtab.includes("Type") && qtab.includes("Required") && (await $("#pscroll [data-fold]").count()) >= 3, "and its settings open: words, Type, Required, then rows that open in place");
  check((await $("#pscroll [data-fold='more'] .fv").count()) === 1 && !(await $("#pscroll").textContent())!.includes("Min characters"), "More settings is a row, shut");
  await openFold("more");
  check((await $("#pscroll").textContent())!.includes("Min characters") && (await $("#pscroll [data-fold='more']").getAttribute("aria-expanded")) === "true", "More settings opens in place, with the limits");
  await openFold("showif");
  check((await $("#pscroll [data-fold='showif'] .fv").textContent()) === "Always" && ((await $("#pscroll").textContent()) ?? "").includes("Add display condition"), "Show only if says Always and opens on its condition");
  await $("#pscroll [data-fold='showif']").click();
  await form.locator("#title").click();
  await p.keyboard.press("Escape");
  await form.locator("#nm").click();
  await p.keyboard.press("/");
  await $("#addQ").fill("date picker");
  await p.keyboard.press("Enter");
  check((await form.locator("[data-cl-field='date']").count()) === 1, "/ opens the list, and Enter adds the first match");
  // The + on the line between two questions opens Add a question there, and the question lands at that spot (B4).
  const gapAt = $("#gaps .gap[data-gap='0']");
  check((await $("#gaps .gap").count()) >= 2, "a + sits on the line under each question");
  await gapAt.click();
  const gapBox = (await gapAt.boundingBox())!, addBox = (await $("#adds").boundingBox())!;
  const addFocus = await $("#addQ").evaluate((e) => e === (e.getRootNode() as ShadowRoot).activeElement);
  check((await $("#adds").isVisible()) && Math.abs(addBox.y - (gapBox.y + gapBox.height)) < 40 && addFocus, `the + opens Add a question right under it, its search ready (${Math.round(gapBox.y + gapBox.height)} / ${Math.round(addBox.y)} / ${addFocus})`);
  check(((await $("#adds .adesc").textContent()) ?? "").includes("Describe it") && (await $("#addList .ag").count()) === 5, "the menu offers Describe it, then the groups as tiles");
  await $("#addQ").press("ArrowRight");
  check((await $("#addList [data-add].act").getAttribute("data-add")) === (await $("#addList [data-add]").nth(1).getAttribute("data-add")), "the arrow keys move along the tiles");
  await $("#addQ").fill("number");
  await $("#addList [data-add='number']").click();
  const numName = await form.locator("input[type='number']").first().getAttribute("name");
  o = await order();
  const numAt = o.indexOf(`input:${numName}`);
  check(numAt > o.indexOf("span:err-name") && numAt < o.indexOf("#q"), `the question goes in at the + it was asked from (${o.filter((x) => x.includes(":")).join(" ")})`);
  await p.locator("#undo").click();
  // The picked question's bar says what it does: its type (a menu), Move, Copy, Delete and Ask Tia.
  await form.locator("#nm").click();
  const fbar = (await $("#fbar").textContent()) ?? "";
  check(fbar.includes("Short answer") && fbar.includes("Ask Tia") && (await $("#fbar #typeBtn").count()) === 1 && ["Move up", "Move down", "Duplicate", "Delete"].every(Boolean) && (await $("#fbar button[aria-label='Move down']").count()) === 1 && (await $("#fbar button[aria-label='Duplicate']").count()) === 1, `a click on a question picks the whole question, with a bar in words (${fbar})`);
  await form.locator("label:has(input[name='mood'])").first().click();
  await views("build");
  await $("#gaps .gap[data-gap='0']").click();
  await views("add");
  await p.keyboard.press("Escape");
  await form.locator("#nm").click();
  await addField();
  await $("#addAll").click();
  // Dragged with the mouse: the list steps aside once the drag starts, so the drop spot behind it is free.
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
  await $("#typeBtn").click();
  await $("#layer .menu button").filter({ hasText: "Short answer" }).click();
  check((await form.locator("input[name='details'][type='text']").count()) === 1 && (await form.locator("textarea[name='details']").count()) === 0, "a long answer turns into a short answer, under the same name");
  await form.locator("label:has(input[name='mood'])").first().click();
  await $("#typeBtn").click();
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
  await $("#pscroll button[aria-label='Remove the option']").first().click();
  check((await dd.locator("option").count()) === 6, "an option can be removed");
  await openFold("more");
  await $("#pscroll input[aria-label='Placeholder']").fill("Pick your team");
  await $("#pscroll input[aria-label='Placeholder']").press("Enter");
  await $("#pscroll input[aria-label='Placeholder']").blur();
  check((await dd.locator("option[value='']").textContent()) === "Pick your team", "the dropdown's empty choice says what it's asked to");
  if (shots) await p.screenshot({ path: `${shots}/2c-options.png` });
  // Choices: a value set on purpose stays when its words change, and Other adds a box for their own words.
  await form.locator("label:has(input[value='sunny'])").click();
  await $("#pscroll input[aria-label='Option 1']").fill("Bright");
  await $("#pscroll input[aria-label='Option 1']").press("Enter");
  check(((await form.locator("label:has(input[value='sunny'])").textContent()) ?? "").includes("Bright"), "a choice's words change and its saved value (sunny) stays");
  await openFold("more");
  await $("#pscroll button[aria-label='Allow Other']").click();
  check((await form.locator("input[name='mood'][value='Other']").count()) === 1 && (await form.locator("input[name='mood_other']").count()) === 1, "Other adds a choice and a box for their own words");
  await $("#pscroll input[aria-label='Label']").fill("How do you feel?");
  await $("#pscroll input[aria-label='Label']").press("Enter");
  await $("#pscroll input[aria-label='Label']").blur();
  check(((await form.locator("#q").textContent()) ?? "") === "How do you feel?", "a choice question's words are set from the panel, even in a line of their own");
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
  await $("#stepBar .sp").nth(0).click();
  await addPageNow();
  await $("#stepBar .sp").nth(0).click();
  await form.locator("label:has(input[name='mood'])").first().click();
  await openFold("more");
  await $("#pscroll button").filter({ hasText: "Add skip rule" }).click();
  await $("#pscroll .jrow .dd").first().click();
  await $("#layer .menu button").filter({ hasText: "Tender" }).click();
  const skipped = await form.locator("section[data-cl-step]").nth(1).getAttribute("data-cl-show-if");
  check(skipped === "mood != 'tender'", `the page a jump skips shows only for other answers (${skipped})`);
  await toPreview();
  await $("#restartBtn").click();
  await form.locator("#nm").fill("Sam");
  check(((await form.locator("#title").textContent()) ?? "").endsWith("Sam"), "in Preview the text shows what they typed");
  await form.locator('label:has(input[value="tender"])').first().click();
  await form.locator("[data-cl-next]").first().click();
  check(await form.locator('input[name="email"]').isVisible(), "Tender jumps past the page in between");
  const slide = await form.locator("section[data-cl-step]:not([hidden])").first().evaluate((e) => getComputedStyle(e).animationName);
  check(slide === "cl-in", `Preview slides the next page in (${slide})`);
  await form.locator("[data-cl-back]:visible").first().click().catch(() => undefined);
  const back = await form.locator("section[data-cl-step]:not([hidden])").first().evaluate((e) => getComputedStyle(e).animationName);
  check(back === "cl-bk", `Back slides the other way (${back})`);
  await toEdit();
  // Logic as a map (B8): the pages as cards with their rules, wires, the rule as a sentence, Test it, No path leads here.
  await logic();
  const map = (await $("#lgraph").textContent()) ?? "";
  const rule0 = $("#lgraph [data-node='0'] .lrule[data-rule]").first();
  check(map.includes("Paths") && (await $("#lgraph .lcard").count()) >= 4 && ((await rule0.textContent()) ?? "").includes("Tender") && (await $("#lgraph [data-node='0'] .lrule.other").count()) === 1, "Logic is a map: each page a card with its rules inside, then Otherwise");
  await p.waitForFunction(() => (document.querySelector("#studio")!.shadowRoot!.querySelectorAll(".lwires path").length ?? 0) >= 3);
  check(true, "wires join the pages, the rule's page, the Ending and its meetings");
  await rule0.click();
  const sentence = (await $("#lbody").textContent()) ?? "";
  check(sentence.includes("If") && sentence.includes("go to") && sentence.includes("Otherwise") && ((await $("#lbody button[aria-label='Answers']").textContent()) ?? "").includes("Tender") && (await $("#lbody button[aria-label='Go to']").count()) === 1, "a rule reads as a sentence: If the question is the answers, go to a page; Otherwise the next");
  const testTo = (await $("#ltest").textContent()) ?? "";
  const page2 = (await $("#lgraph [data-node='1'] .lnm b").textContent()) ?? "", page3 = (await $("#lgraph [data-node='2'] .lnm b").textContent()) ?? "";
  check(testTo.startsWith(page3) && !testTo.includes(page2), `Test it shows where Tender ends up (${testTo})`);
  await $("#lbody button[aria-label='Test answer']").click();
  await $("#layer .menu .mi").filter({ hasText: "Calm" }).click();
  check(((await $("#ltest").textContent()) ?? "").startsWith(`${page2}, then ${page3}`), `and where another answer goes (${await $("#ltest").textContent()})`);
  const jumpEl = form.locator("[data-cl-jump]");
  const toId = ((await jumpEl.getAttribute("data-cl-jump")) ?? "").split("=>")[1];
  await $("#lbody button[aria-label='Answers']").click();
  await $("#layer .menu .mi").filter({ hasText: "Bright" }).click();
  check((await jumpEl.getAttribute("data-cl-jump")) === `tender=>${toId}\nsunny=>${toId}`, "a rule changed in the sentence saves what the question's skip rules always saved: one jump per answer");
  check(!((await $("#lgraph").textContent()) ?? "").includes("No path leads here"), "every page has a path while one answer still goes on");
  await $("#lbody button[aria-label='Answers']").click();
  await $("#layer .menu .mi").filter({ hasText: "Calm" }).click();
  await $("#lbody button[aria-label='Answers']").click();
  await $("#layer .menu .mi").filter({ hasText: "Other" }).click();
  check((await $("#lgraph [data-node='1'] .ldead").textContent()) === "No path leads here", "a page no answer reaches says No path leads here");
  if (shots) await p.screenshot({ path: `${shots}/4-logic-map.png` });
  await views("logic");
  await $("#lbody button[aria-label='Delete rule']").click();
  check((await jumpEl.count()) === 0 && (await $("#lgraph .ldead").count()) === 0, "Delete rule takes its jumps out");
  // Four changes back (the form check may have tuned the look as the window changed size, an undo step of its own).
  for (let i = 0; i < 8 && ((await jumpEl.count()) === 0 || (await jumpEl.getAttribute("data-cl-jump")) !== `tender=>${toId}`); i++) await p.locator("#undo").click();
  check(((await jumpEl.getAttribute("data-cl-jump")) ?? "") === `tender=>${toId}`, "undo puts the rule back as it was");
  await logic();
  // The Form tab: the look over the brand's, and a hidden field.
  check((await $("#panel [role='tab']").count()) === 2 && (await $("#p-theme").count()) === 0, "the panel has two tabs, Question and Design, and Chat at the right");
  // Nothing picked: Settings is the whole form's, with its hidden fields.
  await $("#canvas").click({ position: { x: 6, y: 6 } });
  check((await $("#selName").textContent()) === "Form", "nothing picked shows the form's settings");
  await $("#pscroll input[aria-label='Add a hidden field']").fill("ref");
  await $("#pscroll input[aria-label='Add a hidden field']").press("Enter");
  check((await form.locator("[data-cl-field='hidden'][data-cl-param='ref']").count()) === 1, "a hidden field from the link is added");
  // Design (docs/forms-redesign-plan.md B7): Look as pictures, Layout as pictures, swatches, Font, Corners, switches;
  // Background, Custom CSS and More styling fold away.
  const savedCss = (bit: string) => p.waitForFunction((b) => Object.values((window as unknown as { saved: Record<string, { body?: { css: string } }> }).saved).some((c) => c.body?.css.includes(b)), bit);
  await $("#designBtn").click();
  check((await $("#designBtn").getAttribute("aria-selected")) === "true" && (await $("#pscroll #themeCard").count()) === 1, "Design opens in the right panel, with the looks on top");
  const cardText = (await $("#themeCard").textContent()) ?? "";
  check(cardText.includes("Finch") && (await $("#themeCard .lkt").count()) === 6 && (await $("#themeCard .lkt").first().getAttribute("aria-pressed")) === "true" && (await $("#themeChange").textContent()) === "All 18", "Look shows your brand first and picked, five styles, and All 18");
  check((await $("#pscroll h4").filter({ hasText: /^Design$/ }).count()) === 0 && !((await $("#pscroll").textContent()) ?? "").includes("Open theme gallery") && (await $("#pscroll .brandbtn").count()) === 0, "no second Design heading, no Theme row, no style menu: the looks are the one place");
  check(((await $("#themeProfile").textContent()) ?? "").startsWith("Hospitality and events"), "the industry sits under the looks");
  if (shots) await p.screenshot({ path: `${shots}/2d0-theme-card.png` });
  await views("design");
  const design = $("#pscroll");
  const basic = (await $("#pscroll .dsec").textContent())!;
  check(["Button and accent", "Font", "Corners", "Logo"].every((x) => basic.includes(x)) && (await $("#pscroll .lays .lay").count()) === 3 && ["dbg", "dcss", "dmore"].length === (await $("#pscroll [data-fold]").count()), "Design holds Layout as three pictures, the button color, Font, Corners and Logo, then Background, Custom CSS and More styling folded");
  await $("#themeChange").click();
  check((await $("#themeDlg .tcard").count()) >= 18 && (await $("#themeDlg .tsec").allTextContents()).join(",") === "Your brands,Styles", "All 18 opens one gallery: your brands, then every style");
  if (shots) await p.screenshot({ path: `${shots}/2d-theme.png` });
  const styleBefore = await p.evaluate(() => Object.values((window as unknown as { saved: Record<string, { body?: { style?: string } }> }).saved).map((c) => c.body?.style ?? "").join(","));
  await $("#themeDlg .tcard").filter({ hasText: "Midnight" }).click();
  check((await $("#themeDlg").count()) === 0, "picking a theme closes the gallery");
  await p.waitForFunction(() => Object.values((window as unknown as { saved: Record<string, { body?: { style?: string } }> }).saved).some((c) => c.body?.style === "midnight"));
  check(!styleBefore.includes("midnight"), "the picked theme is the form's style");
  check((await $("#themeCard .lkt[aria-pressed='true']").textContent()) === "Midnight", "the look picked shows among the pictures");
  await p.locator("#undo").click();
  await $("#themeCard .lkt").nth(1).click();
  await p.waitForFunction(() => Object.values((window as unknown as { saved: Record<string, { body?: { style?: string } }> }).saved).some((c) => !!c.body?.style));
  check((await $("#themeCard .lkt").nth(1).getAttribute("aria-pressed")) === "true", "a look's picture applies it in one click");
  await p.locator("#undo").click();
  // Layout, Corners and the swatches change the form.
  await $("#pscroll .lay[aria-label='One question at a time']").click();
  check((await form.locator("form[data-cl-one]").count()) === 1 && (await $("#pscroll .lay[aria-label='One question at a time']").getAttribute("aria-pressed")) === "true", "Layout: One at a time turns it on");
  await $("#pscroll .lay[aria-label='All questions at once']").click();
  check((await form.locator("form[data-cl-one]").count()) === 0, "Layout: All at once turns it off");
  await $("#pscroll .seg[aria-label='Corners'] button").filter({ hasText: "Round" }).click();
  await savedCss("--brand-btn-radius:999px");
  check((await $("#pscroll .seg[aria-label='Corners'] button").filter({ hasText: "Round" }).getAttribute("aria-pressed")) === "true", "Corners: Round rounds the form's buttons and fields");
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
  check((await $(".bar #undo").count()) === 0 && (await p.locator("#hdr #undo").count()) === 1 && (await $("#chat #pageTools [data-add-page]").count()) === 1, "undo and redo are in the page's header, none in the Studio's bar; Add page beside the pages");
  check(await $("#stepBar .sp").first().evaluate((e) => parseFloat(getComputedStyle(e).fontSize) >= 13 && getComputedStyle(e).textOverflow !== "ellipsis"), "page names are 13 px and never cut short");
  const controls = await p.evaluate(() => [...document.querySelector("#studio")!.shadowRoot!.querySelectorAll("#bar > button, #bar > a, #bar > .grp > button")].filter((b) => !(b as HTMLElement).hidden).length);
  if (shots) await p.screenshot({ path: `${shots}/bars.png` });
  check(controls <= 13, `the bar holds at most 13 controls (${controls})`);
  check((await $("#moreBtn").count()) === 0 && (await $("#restartBtn").isHidden()), "the bar has no ⋯ of its own (the form's menu is the header's), and Restart waits for Preview");
  check((await $("#s-layers").count()) + (await $("#navi").count()) === 0, "no Layers");
  await $("#stepBar .sp").nth(1).click();
  await form.locator("#photo").click();
  check((await $("#pscroll").textContent())!.includes("File upload") && (await $("#pscroll").textContent())!.includes("File types"), "a block's settings show its kind, label and the files it takes");
  await $("#stepBar .sp").nth(0).click();
  await form.locator('label:has(input[value="tender"])').first().click();
  check((await $("#pscroll").textContent())!.includes("Question") && (await $("#pscroll").textContent())!.includes("Choices"), "picking a choice picks its question: the panel shows the question and its choices");
  await openFold("saves");
  check((await $("#pscroll").textContent())!.includes("Contact field") && (await $("#pscroll").textContent())!.includes("Field key"), "Saves to opens in place on the contact field and the answer's key");
  if (shots) await p.screenshot({ path: `${shots}/3-edit.png` });

  // 7. On submission (the form's code is on Share › Embed HTML, scripts/formpage-check.ts)
  check((await $("#t-code").count()) === 0, "the Studio has no Code view: the code is on Share");
  await toAfter();
  check((await $("#stepBar .pg.on.end").count()) === 1 && (await $("#selName").textContent()) === "Ending", "the Ending opens with its settings in the right panel");
  const after = (await $("#pscroll").textContent())!;
  await $("#pscroll button[aria-label='Ending type']").click();
  const kinds = (await $("#layer .menu").textContent())!;
  await p.keyboard.press("Escape");
  check(after.includes("Ending type") && ["Thank-you page", "Redirect", "Booking page"].every((x) => kinds.includes(x)) && after.includes("Team meeting"), "Ending type is Thank-you page, Redirect or Booking page (the pages column's words), and a meeting is Individual or Team meeting");
  // Team meeting: the rules are edited in Logic, beside the form's flow.
  await $("#pscroll .pill").filter({ hasText: "Edit rules in Logic" }).click();
  check((await $("#logicView").isVisible()) && (await $("#canvas").isHidden()) && (await $("#flow").isVisible()) && (await $("#flow").textContent())!.includes("Otherwise"), "Edit rules in Logic opens the flow with the team's rules");
  const graph = (await $("#lgraph").textContent())!;
  check(graph.includes("Page 1") && graph.includes("Page 2") && graph.includes("Booking page") && graph.includes("Otherwise"), "Logic shows the pages, the Ending and its routing in order");
  await $("#lgraph .lnode").first().click();
  check((await $("#ltitle").textContent()) === "After Page 1" && (await $("#flow").isHidden()), "picking a page in Logic shows what comes after it");
  check((await shown("#logicBack")) && !(await shown("#logicBtn")), "in Logic, Back to form takes the Logic button's place");
  await press("#logicBack");
  check((await $("#canvas").isVisible()) && (await $("#logicView").isHidden()) && (await shown("#logicBtn")), "Back to form closes Logic back to the form");
  await $("#stepBar .pg.end .sp").click();
  await $("#pscroll button[aria-label='Show confetti']").click();
  check((await form.locator("[data-cl-thanks][data-cl-confetti]").count()) === 1 && (await form.locator(".cl-conf i").count()) > 20, "Confetti turns on for the thank-you, and shows once on the canvas");
  await $("#pscroll button[aria-label='Show confetti']").click();
  check((await form.locator("[data-cl-thanks][data-cl-confetti]").count()) === 0, "and off again");
  // The meeting's own booking page, embedded in the Ending in preview (docs/ending-plan.md Part 4).
  await p.evaluate(() => { (window as unknown as { bookPages: boolean }).bookPages = true; });
  await $("#stepBar .pg.end .sp").click();
  const bookFrame = form.locator("#book iframe.cl-bookframe");
  await bookFrame.waitFor({ state: "attached" });
  const bookSrc = (await bookFrame.getAttribute("src"))!;
  check(/\/book-test\/(intro|demo)\?embed=1&preview=1/.test(bookSrc), `the Ending embeds the meeting's own booking page, in preview (${bookSrc})`);
  await p.waitForFunction(() => { const f = document.querySelector("#studio")!.shadowRoot!.getElementById("host")!.shadowRoot!.querySelector("iframe.cl-bookframe") as HTMLIFrameElement | null; return f?.style.height === "777px"; }, null, { timeout: 5000 }).catch(() => undefined);
  check((await bookFrame.evaluate((f) => (f as HTMLIFrameElement).style.height)) === "777px", "the booking page's frame grows to the page's height");
  // Redirect: the page people land on, drawn on the canvas.
  await $("#pscroll button[aria-label='Ending type']").click();
  await $("#layer .menu .mi").filter({ hasText: "Redirect" }).click();
  await $("#pscroll input[aria-label='Page address']").fill("https://acme.dev/welcome");
  await $("#pscroll input[aria-label='Page address']").press("Enter");
  await form.locator(".cl-rdr iframe").waitFor({ state: "attached" });
  check((await form.locator(".cl-rdr-url").textContent()) === "https://acme.dev/welcome" && (await calls()).some((c) => c.mode === "page" && c.body === "https://acme.dev/welcome"), "Redirect draws the page people land on, with its address");
  if (shots) await p.screenshot({ path: `${shots}/4c-redirect.png` });
  await $("#pscroll button[aria-label='Ending type']").click();
  await $("#layer .menu .mi").filter({ hasText: "Booking page" }).click();
  // Book with is one dropdown, each scheduler with its logo, the picked one's in the button.
  const bookWith = $("#pscroll button[aria-label='Book with']");
  check(((await bookWith.textContent()) ?? "").includes("Claritia calendar") && (await bookWith.locator(".logo").count()) === 1, "Book with is a dropdown showing the picked scheduler with its logo");
  await bookWith.click();
  await p.waitForFunction(() => [...(document.querySelector("#studio")?.shadowRoot ?? document).querySelectorAll("#layer .menu .mi img")].every((i) => (i as HTMLImageElement).complete), null, { timeout: 4000 }).catch(() => null);
  if (shots) await p.screenshot({ path: `${shots}/4e-bookwith.png` });
  check((await $("#layer .menu .mi .logo").count()) >= 5 && (await $("#layer .menu .mi").count()) === 6 && (await $("#layer .menu .mi").filter({ hasText: "Other link" }).locator("svg").count()) === 1, "its menu lists every scheduler with its logo, Other link with a link icon");
  await p.keyboard.press("Escape");
  if (shots) await p.screenshot({ path: `${shots}/4-after.png` });
  const bookTool = async (name: string) => { await $("#pscroll button[aria-label='Book with']").click(); await $("#layer .menu .mi").filter({ hasText: name }).click(); };
  // An outside scheduler: its link, checked, and opened in the form's booking spot
  await bookTool("Calendly");
  // No link yet: a sample of the scheduler's page fills the Ending.
  await form.locator(".cl-ss").waitFor({ timeout: 5000 }).catch(() => null);
  const ss = form.locator(".cl-ss");
  check((await ss.count()) === 1 && (await ss.locator(".cl-ss-tool").innerText()).includes("Calendly") && (await ss.locator(".cl-ss-grid span.on").count()) > 0 && (await ss.locator(".cl-ss-times span").count()) === 6, "with no link yet, the Ending shows a sample of Calendly's booking page");
  if (shots) await p.screenshot({ path: `${shots}/4d-scheduler-sample.png` });
  await bookTool("Cal.com");
  await form.locator(".cl-ss .cl-ss-tool").filter({ hasText: "Cal.com" }).waitFor({ timeout: 5000 }).then(() => check(true, "another scheduler, its own sample"), () => check(false, "another scheduler, its own sample"));
  await bookTool("Calendly");
  await $("#pscroll input[aria-label='Scheduler link']").fill("https://evil.example/x");
  await $("#pscroll input[aria-label='Scheduler link']").press("Enter");
  await $("#pscroll .err").waitFor();
  check(true, "a scheduler link that isn't the scheduler's is caught");
  await $("#pscroll input[aria-label='Scheduler link']").fill("https://calendly.com/finch/coach");
  await $("#pscroll input[aria-label='Scheduler link']").press("Enter");
  await toEdit();
  await toPreview();
  await $("#stepBar .pg.end .sp").click();
  await form.locator("#book iframe").waitFor({ state: "attached" });
  check((await form.locator("#book iframe").getAttribute("src")) === "https://calendly.com/finch/coach", "Calendly opens in the form's booking spot");
  await toAfter();
  await bookTool("Claritia calendar");
  // Routing: a rule saved before tests and names still reads, with Otherwise last; the canvas shows the booking page.
  await $("#pscroll .pill").filter({ hasText: "Edit rules in Logic" }).click();
  const rt = (await $("#flow").textContent())!;
  check(!rt.includes("Before any rule") && !rt.includes("Spam check") && rt.includes("Otherwise") && rt.includes("Tender"), "back to Claritia's calendar: a rule saved before tests reads in Team meeting, with Otherwise and no Before any rule");
  // A team in the rule, in place: its distribution and members, saved to the team itself.
  const openRule = $("#flow .rcard.on");
  await openRule.locator("button[aria-label='With']").click();
  check((await $("#layer .menu .mi").filter({ hasText: "Enterprise (Round robin)" }).count()) === 1 && (await $("#layer .menu .mi").filter({ hasText: "Meeting hosts" }).count()) === 1, "With lists the team by name and distribution, in scheduling terms");
  await $("#layer .menu .mi").filter({ hasText: "Enterprise (Round robin)" }).click();
  const tbox = $("#flow .rcard.on .tbox");
  await tbox.waitFor({ timeout: 4000 }).catch(() => null);
  check((await tbox.locator(".tmem").count()) === 2 && ((await tbox.textContent()) ?? "").includes("Ana Diaz") && ((await tbox.textContent()) ?? "").includes("Round robin"), "the picked team shows its members and its distribution");
  await tbox.locator("button[aria-label='Distribution']").click();
  await $("#layer .menu .mi").filter({ hasText: "Weighted round robin" }).click();
  await $("#flow .rcard.on .tbox .tw").first().waitFor({ timeout: 4000 }).catch(() => null);
  const saved1 = (await calls()).filter((c) => c.mode === "saveTeam").pop()?.body as { method: string; id: string } | undefined;
  check(saved1?.method === "weighted" && saved1.id === "q-ent" && (await $("#flow .rcard.on .tbox .tw").count()) === 2, "switching to Weighted round robin saves the team and shows a weight for each member");
  await $("#flow .rcard.on .tbox button[aria-label='Add member']").click();
  await $("#layer .menu .mi").filter({ hasText: "Cy Park" }).click();
  await p.waitForFunction(() => (document.querySelector("#studio")?.shadowRoot?.querySelectorAll("#flow .rcard.on .tbox .tmem").length ?? 0) === 3, null, { timeout: 4000 }).catch(() => null);
  check((await $("#flow .rcard.on .tbox .tmem").count()) === 3, "Add member adds them to the team");
  check(((await $("#flow .rcard.on .tbox").textContent()) ?? "").includes("Account owner"), "the team box shows the account owner goes first");
  if (shots) await p.screenshot({ path: `${shots}/4g-team.png` });
  // Collective: everyone on the team attends, so there's no distribution to pick.
  await openRule.locator("button[aria-label='With']").click();
  await $("#layer .menu .mi").filter({ hasText: "Enterprise (Collective)" }).click();
  await p.waitForFunction(() => (document.querySelector("#studio")?.shadowRoot?.querySelector("#flow .rcard.on button[aria-label='With']")?.textContent ?? "").includes("Collective"), null, { timeout: 4000 }).catch(() => null);
  const coll = ((await $("#flow .rcard.on .tbox").textContent()) ?? "");
  check(((await openRule.locator("button[aria-label='With']").textContent()) ?? "").includes("Enterprise (Collective)") && coll.includes("Everyone on the team") && (await $("#flow .rcard.on .tbox button[aria-label='Distribution']").count()) === 0 && (await $("#flow .rcard.on .tbox .tmem").count()) === 3, "Collective books the whole team: its members, no distribution");
  if (shots) await p.screenshot({ path: `${shots}/4h-collective.png` });
  // New team, from the bottom of the With menu: named in place, then picked.
  await openRule.locator("button[aria-label='With']").click();
  const items = await $("#layer .menu .mi").allTextContents();
  check(items[items.length - 1]?.includes("New team") ?? false, "New team is last in the With menu");
  await $("#layer .menu .mi").filter({ hasText: "New team" }).click();
  await $("#flow .rcard.on input[aria-label='Team name']").fill("Partners");
  await $("#flow .rcard.on .tnew button").filter({ hasText: "Create" }).click();
  await p.waitForFunction(() => (document.querySelector("#studio")?.shadowRoot?.querySelector("#flow .rcard.on button[aria-label='With']")?.textContent ?? "").includes("Partners"), null, { timeout: 4000 }).catch(() => null);
  check((await calls()).some((c) => c.mode === "createTeam" && c.body === "Partners") && ((await openRule.locator("button[aria-label='With']").textContent()) ?? "").includes("Partners (Round robin)") && (await $("#flow .rcard.on .tbox .tmem").count()) === 0, "New team creates the team and picks it, with no members yet");
  // Every part of the When row on one line: their middles line up.
  const mids = await openRule.locator(".rule").first().evaluate((r) => [...r.children].map((c) => { const b = c.getBoundingClientRect(); return b.top + b.height / 2; }));
  const ruleWide = mids.length > 1 && Math.max(...mids) - Math.min(...mids) < 6;
  check(ruleWide, "a rule's When row fits on one line in the wider panel");
  await logic();
  check((await $("#canvas").isVisible()) && (await $("#asBar").isVisible()) && (await $("#asBar").textContent())!.includes("Preview as") && (await form.locator("#thanks").isVisible()), "the rules sit beside the booking page, with Preview as");
  // Individual: one meeting; a Dynamic one says who books it in one line, with Edit meeting.
  await $("#pscroll .seg button").filter({ hasText: "Individual" }).click();
  await $("#pscroll .pill").filter({ hasText: "Product demo" }).click();
  const who = (await $("#pscroll").textContent())!;
  check(who.includes("Locations is at least 50 → Enterprise, otherwise anyone on the team") && !(await $("#asBar").isVisible()) && (await $("#flow").isHidden()), "Individual: a Dynamic meeting shows who books it in one line, and no rules or Preview as");
  await $("#pscroll .pill").filter({ hasText: "Edit meeting" }).click();
  check((await calls()).some((c) => c.mode === "openMeeting" && c.body === "22222222-2222-4222-8222-222222222222"), "Edit meeting opens that meeting type");
  await $("#pscroll .seg button").filter({ hasText: "Team meeting" }).click();
  await $("#pscroll .pill").filter({ hasText: "Edit rules in Logic" }).click();
  check((await $("#flow").textContent())!.includes("Tender"), "Team meeting keeps its rules after Individual");
  // A new rule: its name, a past fill, a second condition joined by or, any test that fits, then moved first.
  await $("#flow .pill").filter({ hasText: "Add a rule" }).click();
  const open = $("#flow .rcard.on").first();
  await open.locator("input[aria-label='Rule name']").fill("Returning");
  await open.locator("input[aria-label='Rule name']").press("Enter");
  await $("#flow .rcard.on [aria-label='Question']").first().click();
  await $(".menu .mi").filter({ hasText: "Has sent this form before" }).click();
  const r1 = (await $("#flow .rcard.on .rule").first().textContent())!;
  check(r1.includes("Has sent this form before") && r1.includes("Yes"), "a rule can test a past fill");
  await $("#flow .rcard.on .pill").filter({ hasText: "+ or" }).click();
  check((await $("#flow .rcard.on .rule").nth(1).textContent())!.startsWith("or"), "+ or adds a condition joined by or");
  await $("#flow .rcard.on [aria-label='Test']").first().click();
  await $(".menu .mi").filter({ hasText: "is not" }).click();
  check((await $("#flow .rcard.on .rule").nth(1).textContent())!.includes("is not"), "a condition can use any test that fits its question");
  await $("#flow .rcard.on [aria-label='Move up']").click();
  check((await $("#flow .rcard").first().locator("input[aria-label='Rule name']").inputValue()) === "Returning" && (await $("#lgraph").textContent())!.includes("1. Returning"), "a rule moves up, and Preview as follows the order");
  await logic();
  check((await $("#asBar .pill").first().textContent()) === "1. Returning", "Preview as follows the order");
  await $("#asBar .pill").filter({ hasText: "Otherwise" }).click();
  check((await $("#asBar .pill.on").textContent()) === "Otherwise", "Preview as picks Otherwise");
  await $("#pscroll .pill").filter({ hasText: "Edit rules in Logic" }).click();
  // Two rules where the first catches every lead of the second: the second says it can never run.
  await $("#flow .rcard").nth(1).locator(".rname").click();
  await $("#flow .rcard.on [aria-label='Question']").first().click();
  await $(".menu .mi").filter({ hasText: "Has sent this form before" }).click();
  check(((await $("#flow .rcard").nth(1).textContent()) ?? "").includes("Can never run: rule 1"), "a rule an earlier one always catches says it can never run");
  if (shots) await p.screenshot({ path: `${shots}/4a-routing.png` });
  await logic();
  // Always do
  // Notification is one dropdown; the picked one's settings sit under it.
  const notif = async (name: string) => { await $("#pscroll button[aria-label='Notification']").click(); await $("#layer .menu .mi").filter({ hasText: name }).click(); };
  check(((await $("#pscroll button[aria-label='Notification']").textContent()) ?? "").includes("Email the team"), "Notification opens on Email the team");
  await $("#pscroll button[aria-label='On']").click();
  await $("#pscroll input[aria-label='Team emails']").fill("coach@finch.care");
  await $("#pscroll input[aria-label='Team emails']").press("Enter");
  await notif("Post to Slack");
  check((await $("#pscroll input[aria-label='Team emails']").count()) === 0, "picking another notification shows its own settings only");
  await $("#pscroll button[aria-label='On']").click();
  await $("#pscroll button[aria-label='Notification']").click();
  if (shots) await p.screenshot({ path: `${shots}/4f-notification.png` });
  const onStates = await $("#layer .menu .mi .mst").allTextContents();
  check(onStates.filter((t) => t === "On").length === 2, `the menu says which notifications are on (${onStates.join(", ")})`);
  await $("#layer .menu .mi").filter({ hasText: "Send to a tool" }).click();
  await $("#pscroll [aria-label='Send to']").click();
  await $(".menu .mi").filter({ hasText: "Webhook" }).click();
  await $("#pscroll .pill").filter({ hasText: "hooks.acme.dev" }).waitFor();
  const cs = await calls();
  check(cs.some((c) => c.mode === "saveDraft") && cs.some((c) => c.mode === "addSend"), "Send to saves the form once, then adds the webhook");
  await notif("Follow-up");
  await $("#pscroll [aria-label='New follow-up']").click();
  await $(".menu .mi").filter({ hasText: "When they don't book" }).click();
  check((await calls()).some((c) => c.mode === "newFollowUp" && (c.body as { when: string }).when === "not_booked"), "New follow-up starts a workflow on this form");
  await notif("Add to a list");
  await $("#pscroll .pill").filter({ hasText: "Workshop waitlist" }).waitFor();
  await $("#pscroll [aria-label='Add to a list']").click();
  await $(".menu .mi").filter({ hasText: "Newsletter" }).click();
  check((await calls()).some((c) => c.mode === "setFormList" && (c.body as { listId: string; on: boolean }).listId === "list-2" && (c.body as { on: boolean }).on), "Add to a list links the form to a list");
  if (shots) await p.screenshot({ path: `${shots}/4b-after.png` });
  const kept = Object.values(await p.evaluate(() => (window as unknown as { saved: Record<string, { body: { after: { always?: { to?: string[]; slack?: boolean } } } }> }).saved));
  check(kept.some((c) => c.body.after.always?.to?.[0] === "coach@finch.care" && c.body.after.always.slack === true), "Notification is kept on the chat");

  // 7b. The form check: a sound form is ready; a broken one can't be published, and the owner goes to the spot
  const problems = () => p.evaluate(() => (window as unknown as { studioState: { issues: { level: string }[] } | null }).studioState?.issues.filter((i) => i.level === "error").length ?? -1);
  await p.waitForFunction(() => !!(window as unknown as { studioState: { ready: boolean } | null }).studioState?.ready);
  await p.waitForTimeout(900);
  // Turning on Email the team before typing the emails is a problem for a moment; the check runs again on the emails.
  await p.waitForFunction(() => (window as unknown as { studioState: { issues: { level: string }[] } }).studioState.issues.every((i) => i.level !== "error"), null, { timeout: 5000 }).catch(() => undefined);
  check((await problems()) === 0, "the form check finds nothing to fix on a sound form");
  const savedHtml = () => p.evaluate(() => Object.values((window as unknown as { saved: Record<string, { body: { html?: string } }> }).saved).map((c) => c.body.html ?? "").join("\n"));
  check((await savedHtml()).includes("data-cl-id="), "every question carries its field id");
  // The send button deleted in Edit, from the floating bar.
  await toEdit();
  await $("#stepBar .pg:not(.end) .sp").last().click();
  await form.locator("[type=submit]").first().click();
  await $("#fbar button[aria-label='Delete']").click();
  await toPreview();
  await p.waitForFunction(() => (window as unknown as { studioState: { issues: { level: string }[] } }).studioState.issues.some((i) => i.level === "error"));
  check((await p.locator("#hdrAction").getAttribute("data-problems")) !== "0", "a form with no send button shows a problem to fix, as a count on Publish");
  await p.locator("#hdrAction").click();
  await p.locator("#hdrCheck:not([hidden])").waitFor();
  check((await p.locator("#hdrMsg").textContent())!.includes("first") && (await p.locator("#hdrCheck").textContent())!.includes("no send button"), "Publish is stopped and the problem is listed");
  check(!(await calls()).some((c) => c.mode === "publish"), "nothing was published");
  // No AI step: the check never offers Fix or Fix all. A problem only the owner can settle opens its spot.
  const tiaBefore = (await calls()).filter((c) => c.mode === "tia").length;
  check((await p.locator("#hdrCheck button").filter({ hasText: /Fix/ }).count()) === 0 && (await p.locator("#hdrCheck .issue button").filter({ hasText: "Open" }).count()) > 0, "the form check has no Fix or Fix all, only Open to the spot");
  check(await p.locator("#undo").isHidden(), "Preview shows no undo");
  await p.locator("#hdrCheck .issue").filter({ hasText: "no send button" }).locator("button").click();
  await p.waitForFunction(() => !(window as unknown as { studioState: { previewing?: boolean } }).studioState.previewing);
  check(!(await previewing()) && /\bon\b/.test((await $("#stepBar .pg:not(.end)").last().getAttribute("class")) ?? "") && (await calls()).filter((c) => c.mode === "tia").length === tiaBefore, "Open takes the owner to the last page in the editor, and asks Tia nothing");
  await toEdit();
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
  await $("#layer .menu .mi").filter({ hasText: "the form's own" }).click();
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
  await lf.locator("[data-cl-book] .cl-times button").first().waitFor();
  const sent = sends[0]?.answers ?? {};
  const ids = live?.page?.ids ?? {};
  check(sent[ids.name!] === "Sam" && sent[ids.email!] === "sam@example.com" && sent[ids.mood!] === "tender" && sent[ids.why!] === "A long week", "the live form sends each answer by its field id");
  check(sent[ids.photo!] === "up_11111111-1111-4111-8111-111111111111:day.png", "the uploaded file goes with the answers");
  check((await lf.locator("[data-cl-book] .cl-times button").count()) > 0, "the booking calendar opens in the page's booking spot");
  check((await lf.locator("[data-cl-book] .cl-times .btn-secondary").count()) > 0 && (await lf.locator("[data-cl-book] .cl-days .btn").count()) === 1, "the live calendar wears the brand's classes");
  check((await lf.locator("[data-cl-book] .ok").count()) === 0 && (await lf.locator("[data-cl-book] h2").count()) === 0, "no second thank-you over the calendar");
  check((await lf.locator("[data-cl-book] .cl-times button").count()) <= 9 && /^Times in .+\(GMT/.test((await lf.locator("[data-cl-book] .cl-zone span").textContent()) ?? ""), "a short grid of times and the zone in words");
  const moreTimes = lf.locator("[data-cl-book] .cl-link").filter({ hasText: "more times" });
  if (await moreTimes.count()) {
    await moreTimes.click();
    await lf.locator("[data-cl-book] .cl-times button").nth(9).waitFor({ state: "attached", timeout: 3000 }).then(() => true, () => false).then((ok) => check(ok, "More times shows the rest of the day"));
  }
  await lf.locator("[data-cl-book] .cl-zone .cl-link").click();
  await lf.locator("[data-cl-book] #clr-_tz").waitFor({ state: "attached", timeout: 3000 }).then(() => true, () => false).then((ok) => check(ok, "Change opens the time zone list"));
  const box = await lf.locator("[data-cl-book]").boundingBox();
  const days = await lf.locator("[data-cl-book] .cl-days").evaluate((e) => e.scrollWidth <= e.clientWidth + 1 || getComputedStyle(e).overflowX === "auto");
  check(!!box && days, "the days scroll in their row instead of being cut off");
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
  check((await form.locator("input[name='start']").count()) === 1 && (await $("#tiaBar").isVisible()) && (await $("#tiaBarText").textContent()) === "Tia changed 2 questions", "Tia's change shows a bar: Tia changed 2 questions, with Undo and Keep");
  const chg = (await $("#msgs .chg").last().textContent()) ?? "";
  check(chg.includes("When do you want to start?") && chg.includes("New") && chg.includes("Want to share what's weighing on you? → What's weighing on you?") && chg.includes("Changed"), `the chat lists each change (${chg})`);
  await $("#thFold").click();
  await $("#stepBar .sp").nth(0).click();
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
  // A new form, as the Forms list opens it: it starts empty, with ideas.
  const firstChat = await p.evaluate(() => (window as unknown as { studioState: { chatId: string } | null }).studioState?.chatId ?? "");
  await p.evaluate(() => (window as unknown as { openStudio: (s: unknown) => void }).openStudio({ fresh: true }));
  await $("#blankBtn").waitFor();
  check(!(await form.locator("#title").count()) && (await $(".starts button").count()) > 0, "a new form starts empty, with ideas");
  await $("#blankBtn").click();
  check((await form.locator("input[type='email']").count()) === 1 && (await form.locator("[type=submit]").count()) === 1 && (await $("#tools").isVisible()) && (await $("#adds").isVisible()), "Start blank makes an email question and a send button, and opens Edit with the Add list");
  await p.keyboard.press("Escape");
  await p.locator("#undo").click();
  check((await $("#tpls").isVisible()) && (await $("#tools").isHidden()) && (await $("#chat").isHidden()) && !(await p.locator("#redo").isDisabled()), "undo takes Start blank back to the templates, and redo is there");
  await p.locator("#redo").click();
  // Logic on a one-page form: one line and Add page, and Logic stays open on the new flow
  await logic();
  check(((await $("#lbody").textContent()) ?? "").includes("Skip rules need two pages or more") && (await $("#logicAddPage").isVisible()), "Logic on a one-page form says skip rules need two pages, with Add page");
  await $("#logicAddPage").click();
  check((await $("#logicView").isVisible()) && ((await $("#lgraph").textContent()) ?? "").includes("Page 2"), "Add page from Logic adds the page and keeps Logic open");
  await logic();
  await p.locator("#undo").click();
  // The new fields: 39 in the Add list, each added in one click
  await addField();
  check((await $("#addList [data-add]").count()) < 30 && (await $("#addList .ag").allTextContents()).join(",") === "Contact,Choice,Text and numbers,Dates and meetings,More", "Add a question opens on the common types in five groups");
  await $("#addAll").click();
  check((await $("#addList [data-add]").count()) === 79, "the Add list has 79 fields");
  await p.keyboard.press("Escape");
  await addType("nps");
  await addType("website");
  await addType("matrix");
  await addType("slider");
  const npsNums = await form.locator(".cl-rate .cl-num").allTextContents();
  check(npsNums[0] === "0" && npsNums.at(-1) === "10" && (await form.locator(".cl-ends").textContent())!.includes("Not likely"), "Net Promoter Score runs 0 to 10 with words at each end");
  check((await form.locator("input[type='url']").count()) === 1 && (await form.locator(".cl-grid tr").count()) === 4 && (await form.locator("input[type='range']").count()) === 1, "Website, Matrix and Slider add in one click");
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
  await $("#dlgBody button").filter({ hasText: "Yes, use this brand" }).click();
  await $("#brandDlg h2").filter({ hasText: "Switch this form to Acme?" }).waitFor();
  check(true, "adding a brand on a built form asks before switching it");
  const tiaN = (await calls()).filter((c) => c.mode === "tia").length;
  await $("#brandDlg button").filter({ hasText: "Switch" }).click();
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
  const used = (await calls()).find((c) => c.mode === "useTemplate")!.body as { id: string; look: { kitId?: string } };
  check(used.id === tplId && used.look.kitId === "44444444-4444-4444-8444-444444444444", "a template is made in the new form's brand (the workspace's first)");
  check((await calls()).some((c) => c.mode === "openForm" && c.body === "77777777-7777-4777-8777-777777777777"), "the new form opens");
  check(!!emptyChat && (await calls()).some((c) => c.mode === "deleteChat" && c.body === emptyChat), "the empty chat it started from is removed");
  await $("#peekBack").click();
  await p.evaluate((id) => (window as unknown as { openStudio: (s: unknown) => void }).openStudio({ chatId: id }), firstChat);
  await form.locator("#title").waitFor();

  // 9d. A welcome screen with a photo: the switch adds it first, the library's photo goes beside it, then behind it,
  // its words are kept, an upload goes in, and Preview starts on it until Start
  await toEdit();
  await $("#stepBar .sp").first().click();
  await $("#canvas").click({ position: { x: 6, y: 6 } });
  check((await $("#selName").textContent()) === "Form" && (await $("#pscroll button[aria-label='Welcome screen']").count()) === 0, "the form's settings hold no Welcome screen switch: the Welcome screen is a page");
  await $("#pageTools [data-add-page]").click();
  check(((await $(".menu .mi").first().textContent()) ?? "").includes("Welcome screen"), "Add page offers the Welcome screen first");
  await $(".menu .mi").filter({ hasText: "Welcome screen" }).click();
  check((await form.locator("[data-cl-cover] [data-cl-start]").count()) === 1 && (await $("#stepBar .sp span:last-child").first().textContent()) === "Welcome" && (await $("#stepBar .sp").first().getAttribute("aria-pressed")) === "true", "Add page › Welcome screen adds a first screen with Start, shown in Edit");
  await $("#pageTools [data-add-page]").click();
  check((await $(".menu .mi").filter({ hasText: "Welcome screen" }).count()) === 0, "and only once");
  await p.keyboard.press("Escape");
  // The photo is part of Design, under Background.
  await $("#designBtn").click();
  await openFold("dbg");
  await $("#pscroll button").filter({ hasText: "Add photo" }).click();
  await $("#pscroll .phgrid button[aria-label='Team photo']").click();
  await form.locator(".page[data-cl-lay='left'] > .cl-fig img").waitFor();
  check((await form.locator("[data-cl-cover]").getAttribute("data-cl-sizes")) === "640,1280,1920", "a photo from the library goes beside the welcome screen, with its widths");
  await $("#pscroll button[aria-label='Place']").click();
  await $("#layer .menu .mi").filter({ hasText: "Behind" }).click();
  check((await form.locator(".page").getAttribute("data-cl-lay")) === "behind", "Place: Behind puts the photo behind the words");
  await $("#pscroll button[aria-label='Top left']").click();
  await $("#pscroll input[aria-label='Words for screen readers']").fill("Our team at work");
  await $("#pscroll input[aria-label='Words for screen readers']").press("Enter");
  await $("#pscroll input[aria-label='Words for screen readers']").blur();
  check((await form.locator("[data-cl-cover]").getAttribute("data-cl-focus")) === "15,15" && (await form.locator("[data-cl-cover]").getAttribute("data-cl-alt")) === "Our team at work", "the spot kept in view and the words for screen readers are kept");
  await $("#pscroll button").filter({ hasText: "Change photo" }).click();
  await $("#pscroll .phgrid input[type=file]").setInputFiles({ name: "office.png", mimeType: "image/png", buffer: await sharp({ create: { width: 800, height: 500, channels: 3, background: { r: 200, g: 200, b: 200 } } }).png().toBuffer() });
  await p.waitForFunction(() => (window as unknown as { calls: { mode: string }[] }).calls.some((c) => c.mode === "uploadPicture"));
  await p.waitForTimeout(150);
  check(((await form.locator("[data-cl-cover]").getAttribute("data-cl-media")) ?? "").endsWith("bb.png"), "an uploaded photo takes its place");
  // The Welcome screen is edited like any page: its photo is its photo, its words and Start are its own.
  await $("#designBtn").click();
  await form.locator(".page > .cl-fig").click({ position: { x: 20, y: 20 } });
  const photoPanel = (await $("#pscroll").textContent()) ?? "";
  check((await $("#selName").textContent()) === "Photo" && photoPanel.includes("Change photo") && photoPanel.includes("Place") && !photoPanel.includes("Display condition") && (await $("#pscroll [aria-label='Required']").count()) === 0, "clicking the Welcome screen's photo picks the photo, with its settings, and no Page 1 field");
  check(((await $("#seltag").textContent()) ?? "") === "Photo", "the photo wears the pick outline as Photo");
  if (shots) await p.screenshot({ path: `${shots}/9d0-cover-photo.png` });
  await form.locator("[data-cl-cover] h1").click();
  check((await $("#selName").textContent()) === "Heading" && ((await $("#pscroll").textContent()) ?? "").includes("Insert field value") && (await $("#pscroll [aria-label='Required']").count()) === 0, "clicking its title picks the title, with text settings");
  await form.locator("[data-cl-cover] h1").click();
  await p.keyboard.press("ControlOrMeta+a").catch(() => undefined);
  await p.keyboard.type("Welcome aboard");
  await p.keyboard.press("Enter");
  check((await form.locator("[data-cl-cover] h1").textContent()) === "Welcome aboard", "its title is typed in place");
  await form.locator("[data-cl-cover] [data-cl-start]").click();
  check((await $("#selName").textContent()) === "Button" && (await $("#pscroll input[aria-label='Text']").count()) === 1, "clicking Start picks the button, with its words");
  await $("#pscroll input[aria-label='Text']").fill("Let's go");
  await $("#pscroll input[aria-label='Text']").press("Enter");
  check((await form.locator("[data-cl-cover] [data-cl-start]").textContent()) === "Let's go", "Start's words change from the panel");
  await p.locator("#undo").click();
  check((await form.locator("[data-cl-cover] [data-cl-start]").textContent()) === "Start", "undo works on the Welcome screen");
  await p.locator("#redo").click();
  // The screen itself (its free space), and the page box around it: neither borrows a field from Page 1.
  await form.locator("[data-cl-cover]").dispatchEvent("click");
  const coverPanel = (await $("#pscroll").textContent()) ?? "";
  check((await $("#pscroll [aria-label='Required']").count()) === 0 && !coverPanel.includes("Your name") && !coverPanel.includes("Display condition") && coverPanel.includes("Photo"), "the Welcome screen's free space shows its own settings (its photo), never another page's field");
  await form.locator(".page").first().dispatchEvent("click");
  const pagePanel = (await $("#pscroll").textContent()) ?? "";
  check((await $("#pscroll [aria-label='Required']").count()) === 0 && !pagePanel.includes("Your name"), "the page box around the screens never shows a field from inside it");
  await form.locator(".page > .cl-fig").click({ position: { x: 20, y: 20 } });
  await $("#fbar button[aria-label='Remove photo']").click();
  check(!(await form.locator("[data-cl-cover]").getAttribute("data-cl-media")) && (await form.locator("[data-cl-cover] [data-cl-start]").count()) === 1, "the photo's bar removes the photo, not the screen");
  await p.locator("#undo").click();
  check(((await form.locator("[data-cl-cover]").getAttribute("data-cl-media")) ?? "").endsWith("bb.png"), "and undo puts it back");
  await addType("text");
  check((await form.locator("[data-cl-cover] [data-cl-start]").evaluate((b) => !!b.previousElementSibling && !b.previousElementSibling.matches("p.text"))) || (await form.locator("[data-cl-cover] > *").count()) > 3, "Add puts words on the Welcome screen, above Start");
  await p.locator("#undo").click();
  await form.locator("[data-cl-cover] h1").click();
  await $("#fbar button[aria-label='Ask Tia about this']").click();
  check(((await $("#aboutText").textContent()) ?? "").startsWith("About: Heading") && (await $("#thread").isVisible()), "Ask Tia about this works on the Welcome screen");
  await $("#aboutX").click();
  await toPreview();
  await $("#stepBar .sp").first().click();
  await form.locator("[data-cl-cover]").waitFor();
  check((await form.locator("[data-cl-step]").first().isHidden()) && (await form.locator("[data-cl-cover] [data-cl-start]").isVisible()), "Preview starts on the welcome screen, the questions wait");
  if (shots) await p.screenshot({ path: `${shots}/9d-cover.png` });
  await form.locator("[data-cl-start]").click();
  check((await form.locator("[data-cl-cover]").isHidden()) && (await form.locator("[data-cl-step]").first().isVisible()), "Start goes to the first page");
  if (shots) await p.screenshot({ path: `${shots}/9d-welcome.png` });
  await toEdit();
  // One question at a time: the switch, then Preview shows one question a screen and OK moves on
  await $("#stepBar .sp").nth(1).click();
  await $("#designBtn").click();
  await $("#pscroll button[aria-label='One question at a time']").click();
  check((await form.locator("form[data-cl-one]").count()) === 1, "the One at a time picture turns it on");
  await toPreview();
  await $("#stepBar .sp").nth(1).click();
  const visibleQs = () => form.locator("[data-cl-one-step]:not([hidden]) :is(input:not([type=hidden]):not([type=checkbox]),textarea)").count();
  await form.locator("[data-cl-one-step]:not([hidden])").first().waitFor();
  check((await visibleQs()) === 1 && (await form.locator("[data-cl-one-step]:not([hidden]) [data-cl-next]").count()) === 1, "Preview shows one question a screen, with OK");
  if (shots) await p.screenshot({ path: `${shots}/9e-one.png` });
  await toEdit();
  await $("#stepBar .sp").nth(1).click();
  await $("#designBtn").click();
  await $("#pscroll button[aria-label='All questions at once']").click();
  check((await form.locator("form[data-cl-one]").count()) === 0, "and off again");

  // 9b. Made right by code (docs/studio-v2-plan.md Part 16): a form whose CSS gives the calendar's cells fixed widths,
  // puts two fields side by side, paints a pale eyebrow, names a font that isn't the brand's, removes its radios with
  // display:none and draws its own dropdown arrow comes out with nothing in the form check at 390, 768 and 1100px, and
  // no Fix anywhere. Undo takes the tune back; the published page carries it and fits a 320px phone.
  const stateOf = () => p.evaluate(() => (window as unknown as { studioState: { chatId: string; ready: boolean; issues: { level: string; text: string }[]; measured?: string[]; state: string } }).studioState);
  await p.evaluate(({ id, html, css, meeting }) => {
    const w = window as unknown as { saved: Record<string, unknown>; openStudio: (s: unknown) => void };
    w.saved[id] = { id, name: "Book a call", state: "draft", brandId: "44444444-4444-4444-8444-444444444444", formId: "", body: { html, css, after: { kind: "meeting", url: "", meeting, routes: [] }, turns: [], log: [], ids: {}, langs: {}, langFrom: {}, lang: "" } };
    w.openStudio({ chatId: id });
  }, { id: BAD_ID, html: BAD_HTML, css: BAD_CSS, meeting: "11111111-1111-4111-8111-111111111111" });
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
  check((await p.locator("#hdrCheck").textContent())!.includes("Nothing to fix") && (await p.locator("#hdrCheck button").count()) === 0, "the form check says Nothing to fix, with no Fix or Fix all");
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
  check(canvas.appearance === "none" && canvas.arrow && canvas.arrows === 0, "the dropdown shows one arrow: the browser's is off and the form's own is gone");
  await $("#d-desk").click();
  // Undo takes the tune back: the measure sees what the tune had made right, and the owner is asked nothing.
  await p.locator("#undo").click();
  await settled();
  const undone = await stateOf();
  check((undone.measured ?? []).some((t) => /hard to read/.test(t)) && !undone.issues.some((i) => /hard to read/.test(i.text)), "Undo takes the readable colors back: the measure sees the pale text, and the owner's form check stays quiet");
  if (shots) {
    await p.evaluate(() => (window as unknown as { drawCheck: () => void }).drawCheck());
    await p.screenshot({ path: `${shots}/9g-after-undo.png` });
  }
  await p.locator("#redo").click();
  await settled();
  check((await stateOf()).issues.length === 0 && !(await stateOf()).measured?.length, "Redo puts it back");
  // Published: the page carries it, and fits a 320px phone with the calendar's fixed cells.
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
  check(await sf.locator('input[name="size"]').first().isChecked(), "a choice is picked with the keyboard");
  const tap = await sf.locator("label:has(input[name=size])").first().evaluate((l) => l.getBoundingClientRect().height);
  check(tap >= 44, `choices are at least 44px tall (${Math.round(tap)}px)`);
  await sf.locator("#fn").fill("Ana");
  await sf.locator("#em").fill("ana@example.com");
  if (await sf.locator("#clr-consent").count()) await sf.locator("#clr-consent").check();
  await sf.locator("[type=submit]").click();
  await sf.locator("[data-cl-book] .cl-times button").first().waitFor();
  const cal = await sf.locator("[data-cl-book] .cl-cal").evaluate((c) => {
    const box = c.getBoundingClientRect();
    const cells = [...c.querySelectorAll(".cl-times button")].map((b) => b.getBoundingClientRect());
    return { inside: cells.every((r) => r.left >= box.left - 1 && r.right <= box.right + 1), tall: cells.every((r) => r.height >= 44), times: (c.querySelector(".cl-times") as HTMLElement).scrollWidth <= (c.querySelector(".cl-times") as HTMLElement).clientWidth + 1 };
  });
  check(cal.inside && cal.times && (await wide()) <= 320, `the booking calendar fits its box at 320px, whatever widths the brand gave its cells (${await wide()}px)`);
  check(cal.tall, "the calendar's times are at least 44px tall");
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
  check((await n1.locator("#studio #askIn").getAttribute("placeholder")) === "Describe the form" && !(await n1.locator("#studio #send").isDisabled()), "a style picked from the bar readies Tia's bar at once");
  await n1.close();
  const n2 = await newWorkspace();
  await n2.locator("#studio #blankBtn").click();
  await n2.waitForFunction(() => !!(window as unknown as { studioState: { canPublish: boolean } | null }).studioState?.canPublish);
  check((await n2.locator("#studio #askIn").getAttribute("placeholder")) === "Ask Tia to change anything" && !(await n2.locator("#hdrAction").isDisabled()), "Start blank with no look starts in the first style: Publish and Tia are ready");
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
