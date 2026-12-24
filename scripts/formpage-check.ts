// The form page in a real browser (docs/form-ui-plan.md step 1), with a fake database and server
// (scripts/formpage/entry.tsx): one header for a Form Studio form and an older form. A Studio form reaches
// Share, Submissions and Settings and comes back to the Studio; a published form whose saved copy comes back with its
// keys reordered reads Live with nothing to publish; small asks open as pop-ups; an edit in the Studio turns the button into
// Publish changes, which from another tab goes to Build and publishes through the Studio; a change in Share after
// that saves without "changed in another window".
//   CHROMIUM_PATH=… node scripts/formpage-check.ts   (SHOTS=dir saves screenshots)

import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { build } from "esbuild";
import postcss from "postcss";
import tailwind from "@tailwindcss/postcss";
import pw from "playwright-core";
import { checkForm, emptyForm, type Form } from "../src/lib/forms/schema.ts";
import { pageForm } from "../src/lib/studio/page.ts";
import { templateById } from "../src/lib/forms/gallery/catalog.ts";
import { styleCssById } from "../src/lib/studio/styleCss.ts";
import { templateDraft } from "../src/lib/studio/templatePage.ts";
import { brandFonts, readableCssText } from "../src/lib/studio/readable.ts";
import fx from "./studio/fixtures.json" with { type: "json" };

const failures: string[] = [];
const check = (ok: boolean, what: string) => {
  if (!ok) failures.push(what);
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
};

// The two forms, made by the real code: a Studio page (draft.page) and a form made before the Studio, which moves
// into the Studio the first time it opens.
const html = /<form_html>([\s\S]*?)<\/form_html>/.exec(fx.reply)![1]!;
// Its CSS as the Studio tunes it before it goes live (the brand's fonts, readable colors), so it opens unchanged.
const tuned = readableCssText(brandFonts("", fx.brand), fx.brand);
const made = checkForm(pageForm({ html, css: tuned, brand: fx.brand, after: { kind: "thanks", url: "", meeting: "", routes: [] } as never, title: "Daily check-in" }).form, { custom: [] });
const olds = checkForm({ ...emptyForm(), title: "Book a demo", submit: { label: "Book my demo" }, steps: [{ id: "s1", title: "You", fields: [{ id: "em", key: "email", type: "email", label: "Work email", required: true }] }] }, { custom: [] });
if (!("form" in made) || !("form" in olds)) throw new Error("the fixtures don't pass the form checker");
const row = (id: string, name: string, draft: Form) => ({ id, workspace_id: "00000000-0000-4000-8000-000000000001", name, status: "live", version: 1, draft, draft_rev: 4, brand_kit_id: "k1", live_kit_id: "k1", kind: "built", published_at: new Date().toISOString() });
// A template used in the website's Poster style: no brand of its own, the style as its look.
const styledForm = templateDraft(templateById("agency.project-inquiry")!, styleCssById("poster"));
const FIX = { studio: row("aaaaaaaa-0000-4000-8000-000000000001", "Daily check-in", made.form), old: row("bbbbbbbb-0000-4000-8000-000000000002", "Book a demo", olds.form), styled: { ...row("dddddddd-0000-4000-8000-000000000004", "Project inquiry", styledForm), brand_kit_id: null, live_kit_id: null }, brand: fx.brand };

const root = new URL("..", import.meta.url).pathname;
// Studio.tsx imports "./studio" (studio.ts beside it); esbuild would pick Studio.tsx itself by a case-blind match.
const exactStudio = { name: "exact-studio", setup(b: { onResolve: (o: { filter: RegExp }, f: (a: { importer: string }) => { path: string } | undefined) => void }) { b.onResolve({ filter: /^\.\/studio$/ }, (a) => (a.importer.endsWith("/studio/Studio.tsx") ? { path: `${root}src/components/app/forms/studio/studio.ts` } : undefined)); } };
const bundle = await build({ entryPoints: [`${root}scripts/formpage/entry.tsx`], bundle: true, write: false, format: "esm", jsx: "automatic", alias: { "@": `${root}src` }, define: { "process.env.NODE_ENV": '"development"', "process.env": "{}" }, logLevel: "error", plugins: [exactStudio] });
const js = bundle.outputFiles[0]!.contents;
const globals = `${root}src/app/globals.css`;
const css = (await postcss([tailwind()]).process(readFileSync(globals, "utf8"), { from: globals })).css;
const server = createServer((req, res) => {
  if (req.url?.startsWith("/app.css")) return void res.writeHead(200, { "content-type": "text/css" }).end(css);
  if (req.url?.startsWith("/app.js")) return void res.writeHead(200, { "content-type": "text/javascript" }).end(js);
  // The form's embed script, as Share's preview loads it: nothing to run here.
  if (req.url?.split("?")[0]?.endsWith(".js")) return void res.writeHead(200, { "content-type": "text/javascript" }).end("");
  res.writeHead(200, { "content-type": "text/html" }).end(`<!doctype html><link rel="stylesheet" href="/app.css"><body style="margin:0"><div id="root"></div><script>window.FIX=${JSON.stringify(FIX).replace(/</g, "\\u003c")}</script><script type="module" src="/app.js"></script></body>`);
});
await new Promise<void>((r) => server.listen(0, r));
const base = `http://localhost:${(server.address() as { port: number }).port}`;
const browser = await pw.chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
const shots = process.env.SHOTS;

try {
  const page = await browser.newPage({ viewport: { width: 1360, height: 860 } });
  page.setDefaultTimeout(8000);
  page.on("pageerror", (e) => check(false, `no page errors (${e.message}${process.env.STACK ? ` ${e.stack}` : ""})`));
  const shot = (name: string) => (shots ? page.screenshot({ path: `${shots}/${name}.png` }) : Promise.resolve());
  const action = page.locator("[data-form-action]");
  const tab = (name: string) => page.locator("header").first().getByRole("tab", { name: new RegExp(`^${name}`) });
  const studioReady = () => page.waitForFunction(() => !!document.querySelector("[data-studio-host]")?.shadowRoot?.getElementById("topSteps"), null, { timeout: 15000 });
  const share = () => tab("Share").click();
  /** Live with nothing to publish: no black button. */
  const live = (timeout = 15000) => page.waitForFunction(() => !document.querySelector("[data-form-action]") && !!document.querySelector("[data-form-state]")?.textContent?.includes("Live"), null, { timeout });
  // Share is a page of the form under its header: a way is picked on the left (docs/forms-guided.md).
  const way = (name: string) => page.locator(`[data-way="${name}"]`).click();
  const onShare = async () => (await page.locator("[data-share-page]").count()) === 1;
  const moreWay = async (name: string) => {
    await page.getByRole("button", { name: "More options" }).click();
    await page.getByRole("menuitem", { name: new RegExp(`^${name}`) }).click();
  };
  /** Publish: the button lists what changes for visitors, and the list's own button publishes. */
  const publish = async () => {
    await action.click();
    await page.locator("[data-publish-now]").click();
  };
  const $s = (sel: string) => page.locator(`[data-studio-host] ${sel}`);

  // ── A Form Studio form ──
  await page.goto(`${base}/?form=studio`);
  await studioReady();
  await page.waitForTimeout(600);
  await shot("1-studio");
  check((await page.locator("header").first().getByRole("tab").allTextContents()).map((x) => x.replace(/\d+/, "").trim()).join() === "Build,Logic,Share,Submissions,Settings", "a Studio form has five tabs in the order the work goes: sending to tools is in Settings");
  const said = [await action.count(), await page.locator("header").first().getByText("Live", { exact: true }).count()];
  check(said[0] === 0 && said[1] === 1, `published and unchanged (its saved copy comes back with the keys reordered): Live, with nothing to publish (${said.join(", ")})`);
  check((await $s("#publish").count()) === 0 && (await $s("#backBtn").count()) === 0, "the Studio draws no Publish or back button of its own");

  for (const [t, at] of [["Share", "share"], ["Submissions", "submissions"], ["Settings", "settings"]]) {
    await tab(t).click();
    await page.waitForTimeout(250);
    check((await tab(t).getAttribute("aria-selected")) === "true" && new URL(page.url()).searchParams.get("tab") === at, `${t} opens from a Studio form, with its address`);
  }
  await share();
  await page.waitForTimeout(250);
  check((await onShare()) && (await page.getByRole("button", { name: "Copy link" }).isVisible()) && (await page.locator("[data-way]").count()) === 4, "Share opens from a Studio form on Send a link, one of four places");
  await shot("2-settings");
  await way("site");
  const steps = await page.locator("[data-embed-steps] li").allTextContents();
  check(steps.length === 3 && steps[0]!.includes("claritia-form") && steps[2]!.includes("test response"), `In a page: Webflow's steps, the code inside the one that pastes it, then a test (${steps.length})`);
  await way("popup");
  await page.getByRole("button", { name: "Trigger" }).click();
  await page.getByRole("option", { name: "Exit intent" }).click();
  check((await page.locator("[data-embed-code]").textContent())!.includes("exit"), "As a popup: when it opens goes into the code");
  await way("qr");
  await page.locator("[role=img][aria-label^='QR code'] svg").waitFor();
  check(await page.getByRole("button", { name: "Download PNG" }).isEnabled(), "a QR code: the code on a card, with its downloads");
  await tab("Build").click();
  await studioReady();
  check(true, "Build brings the Studio back");

  // An edit in the Studio, typed right on the form: the button says Publish changes.
  const heading = $s("h1, h2").filter({ hasText: "Daily check-in" }).first();
  await heading.click();
  await heading.click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("Morning check-in");
  await page.keyboard.press("Enter");
  // Preview sits beside Publish in the page's header; again goes back to the editor.
  await page.locator("[data-form-preview]").click();
  check((await $s("#restartBtn").isVisible()) && ((await page.locator("[data-form-preview]").textContent()) ?? "").includes("Back to editor"), "Preview in the header shows the form on the whole Studio (with Restart), and turns into Back to editor");
  await page.locator("[data-form-preview]").click();
  await page.waitForFunction(() => document.querySelector("[data-form-action]")?.textContent?.trim() === "Publish changes");
  check(await page.getByText("Unpublished changes").isVisible(), "an edit in the Studio: Changes not live, and Publish changes");

  // Share › Code: all of it in one block, then the form's HTML, its own CSS and the brand's stylesheet.
  await share();
  check((await page.getByRole("button", { name: "Personal link", exact: true }).count()) === 0 && (await page.getByRole("button", { name: "Own form", exact: true }).count()) === 0, "Share has no Personal link or Own form");
  await moreWay("HTML and CSS");
  const codeShown = () => page.locator("pre").last().textContent();
  const both = (await codeShown()) ?? "";
  check(both.startsWith("<style>") && both.includes("</style>") && both.includes("data-cl-") && /check-in/.test(both), "Embed HTML opens on HTML + CSS: the stylesheets, then the form's HTML");
  await page.getByRole("radio", { name: "HTML", exact: true }).click();
  check(/check-in/.test((await codeShown()) ?? "") && ((await codeShown()) ?? "").includes("data-cl-") && !((await codeShown()) ?? "").includes("<style>"), "HTML is the form's HTML, as it's saved");
  await page.getByRole("radio", { name: "Brand CSS" }).click();
  check(((await codeShown()) ?? "").length > 20 && !((await codeShown()) ?? "").includes("<section"), "and the brand's stylesheet");
  await page.getByRole("radio", { name: "CSS", exact: true }).click();
  check(await page.getByRole("button", { name: "Copy code" }).isVisible(), "each with Copy code");

  // Publish changes from another tab goes to Build and publishes through the Studio.
  await tab("Submissions").click();
  await page.waitForTimeout(250);
  await publish();
  await live();
  const calls = await page.evaluate(() => (window as unknown as { calls: { path: string; body: Record<string, unknown> }[] }).calls);
  const save = calls.find((c) => c.path === "/api/studio" && c.body.mode === "save");
  check(!!save && String(save.body.html).includes("Morning check-in") && calls.some((c) => c.path === "/api/forms/publish"), "Publish changes from Submissions went to Build and published the Studio's page");
  check((await tab("Build").getAttribute("aria-selected")) === "true", "it publishes from Build");
  await shot("3-published");

  // After the Studio wrote the draft on the server, a change on Share saves without "changed in another window".
  await tab("Settings").click();
  await share();
  await way("link");
  await page.getByLabel("Title").fill("Check in with Finch");
  await page.getByLabel("Title").blur();
  await page.waitForFunction(() => (window as unknown as { rpcs: [string][] }).rpcs.some(([f]) => f === "form_save"), null, { timeout: 5000 });
  await page.waitForTimeout(400);
  const saved = await page.evaluate(() => (window as unknown as { db: { forms: Record<string, { draft: { share?: { title?: string }; page?: { html: string } } }> } }).db.forms["aaaaaaaa-0000-4000-8000-000000000001"]!.draft);
  check(saved.share?.title === "Check in with Finch" && !!saved.page?.html.includes("Morning check-in"), "the Share change saved on top of the Studio's new page");
  check(!(await page.getByText("changed in another window").isVisible()), "no 'changed in another window'");
  check((await action.textContent())?.trim() === "Publish changes", "a Share change is a change to publish");
  await tab("Settings").click();
  await publish();
  await live(10000);
  check((await tab("Settings").getAttribute("aria-selected")) === "true" && (await tab("Build").getAttribute("aria-selected")) !== "true", "a settings-only change publishes where it is, without opening the Studio");

  // ── A form made before the Studio: it moves into the Studio when it opens ──
  await page.goto(`${base}/?form=old`);
  await tab("Build").waitFor();
  await studioReady();
  await page.waitForTimeout(400);
  await shot("4-old");
  check(await page.evaluate(() => (window as unknown as { calls: { path: string; body: { mode?: string } }[] }).calls.some((c) => c.path === "/api/studio" && c.body.mode === "convert")), "an older form is turned into a Studio page when it opens");
  check((await $s("#topSteps").count()) === 1, "its Build is Form Studio");
  check((await action.textContent())?.trim() === "Publish changes", "its new page isn't live until it's published");

  // ── A template in a website style: the Studio keeps the style as its look ──
  await page.goto(`${base}/?form=styled`);
  await tab("Build").waitFor();
  await studioReady();
  await page.waitForTimeout(600);
  await shot("4a-styled");
  await $s("#designBtn").click();
  // Look is a row of pictures (docs/forms-redesign-plan.md B7): the style in use is among them, picked.
  const look = (await $s('#themeCard .lkt[aria-pressed="true"]').getAttribute("aria-label")) ?? "";
  check(look === "Poster theme", "a styled form opens in the Studio with its style as the look");
  const stage = await page.evaluate(() => {
    const outer = document.querySelector("[data-studio-host]")!.shadowRoot!;
    const inner = outer.getElementById("host")?.shadowRoot;
    const pg = inner?.querySelector(".page");
    return pg ? getComputedStyle(pg).backgroundColor : "";
  });
  check(stage === "rgb(255, 255, 255)", `the Studio's preview wears the style: Poster's own white fills the box (${stage})`);
  // The chat saves as the page closes: it keeps the style and no brand.
  await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
  await page.waitForTimeout(200);
  const kept = await page.evaluate(() => (window as unknown as { calls: { path: string; body: { mode?: string; chat?: { brandId?: string; body?: { style?: string } } } }[] }).calls.filter((c) => c.body.mode === "chat-save").map((c) => c.body.chat));
  check(kept.some((c) => c?.body?.style === "poster" && !c.brandId), "its chat keeps the style, with no brand");

  // ── New form: Form Studio before the form exists ──
  await page.goto(`${base}/?form=new`);
  await studioReady();
  await page.waitForTimeout(400);
  await shot("4b-new");
  check((await page.getByLabel("Form name").inputValue()) === "New form" && (await page.getByText("Draft", { exact: true }).isVisible()), "New form: the same header, named New form, Draft");
  check((await tab("Submissions").count()) === 0, "its tabs wait until the form exists");
  check((await action.textContent())?.trim() === "Publish" && (await action.isDisabled()), "Go live waits until there's a form to publish");
  await page.goto(`${base}/?form=old`);
  await tab("Build").waitFor();

  // ── Submissions: one funnel, then the answers and spam ──
  await page.goto(`${base}/?form=studio&answers=1`);
  await tab("Submissions").click();
  await page.locator("tbody tr").first().waitFor();
  const longName = await page.getByText("a-very-long-address").first().evaluate((e) => [e.getBoundingClientRect().right, e.closest("td")!.getBoundingClientRect().right]);
  check(longName[0]! <= longName[1]!, `a long email wraps inside its column (${longName.map(Math.round).join(" of ")})`);
  const funnel = (await page.locator("[data-funnel-step]").allTextContents()).map((x) => x.replace(/\s+/g, " ").trim());
  check(funnel.length >= 3 && funnel[0]!.startsWith("42") && funnel[0]!.endsWith("Viewed") && funnel.at(-1)!.startsWith("11") && funnel.at(-1)!.endsWith("Submitted"), `Submissions opens on one funnel, from opened to sent (${funnel.join(" | ")})`);
  check((await page.locator("[data-results-headline], [data-results-card], [data-results-tip]").count()) === 0, "and no other numbers");
  await shot("4-results");
  await page.getByRole("radio", { name: /^Spam/ }).click();
  await page.getByRole("button", { name: "Spam protection" }).click();
  check((await tab("Settings").getAttribute("aria-selected")) === "true" && (await page.locator("[data-part]").getAttribute("data-part")) === "junk", "no spam: a button leads to Spam in Settings");
  // Settings: each part is a screen of its own, and Emails opens the form's workflow.
  for (const [name, part] of [["Availability", "open"], ["Integrations", "tools"], ["Consent", "consent"], ["Ads", "ads"], ["Data", "answers"]] as const) {
    await page.getByRole("navigation", { name: "Settings sections" }).getByRole("button", { name }).click();
    const parts = await page.locator("[data-part]").evaluateAll((xs) => xs.map((x) => x.getAttribute("data-part")));
    check(parts.join() === part, `Settings › ${name} is a screen of its own (${parts.join(", ")})`);
    await shot(`4-settings-${part}`);
  }
  await page.getByRole("button", { name: "Emails", exact: true }).click();
  check(await page.evaluate(() => JSON.stringify((window as unknown as { nav: unknown[][] }).nav.at(-1)) === JSON.stringify(["workflows", "flow-1", "from=form"])), "Emails opens the form's own workflow");
  // The more menu: names only, and a copy brings its workflow.
  await page.getByRole("button", { name: "More", exact: true }).click();
  await page.getByRole("menuitem", { name: "Design from your own AI" }).click();
  check(await page.getByRole("dialog", { name: "Design from your own AI" }).waitFor({ timeout: 3000 }).then(() => true, () => false), "the form's menu offers Design from your own AI");
  await page.keyboard.press("Escape");
  await page.getByRole("dialog", { name: "Design from your own AI" }).waitFor({ state: "hidden" });
  await page.getByRole("button", { name: "More", exact: true }).click();
  const more = (await page.getByRole("menuitem").allTextContents()).map((x) => x.trim());
  check(["Form check", "View live form", "Duplicate", "Pause form", "Delete form"].every((x) => more.some((y) => y.startsWith(x))) && more.every((x) => x.length < 26), `the more menu holds names only (${more.join(", ")})`);
  // Delete asks in a pop-up in the middle of the window. Escape leaves it, with the page as it was.
  await page.getByRole("menuitem", { name: "Delete form" }).click();
  const pop = page.locator("[data-popup]").getByRole("dialog");
  await pop.waitFor();
  await page.waitForTimeout(350);
  const at = (await pop.boundingBox())!;
  const view = page.viewportSize()!;
  check(at.width === 400 && Math.abs(at.x + at.width / 2 - view.width / 2) < 9 && Math.abs(at.y + at.height / 2 - view.height / 2) < 9, `Delete asks in a pop-up in the middle (${JSON.stringify(at)})`);
  await shot("4-popup-delete");
  for (let i = 0; i < 4; i++) await page.keyboard.press("Tab");
  check(await pop.evaluate((el) => el.contains(document.activeElement)), "Tab stays in the pop-up");
  await page.keyboard.press("Escape");
  await pop.waitFor({ state: "detached" });
  check((await tab("Submissions").count()) === 1 && (await page.locator("main[data-page][inert]").count()) === 0, "Escape leaves it, and the page works again");
  await page.waitForTimeout(250);
  check((await page.locator("[data-popup], .popup-card").count()) === 0, "nothing of it stays behind");
  await page.getByRole("button", { name: "More", exact: true }).click();
  await page.getByRole("menuitem", { name: "Duplicate" }).click();
  await page.waitForFunction(() => (window as unknown as { rpcs: [string, Record<string, unknown>][] }).rpcs.some(([f, a]) => f === "form_flow_copy" && a.p_to === "new-form"));
  check(true, "Make a copy copies the form's workflow too");
  await page.goto(`${base}/?form=studio`);
  await tab("Submissions").click();
  await page.locator("[data-results-empty]").waitFor();
  await page.locator("[data-results-empty]").getByRole("button").nth(1).click();
  check((await page.locator("[data-share-page]").getAttribute("data-share-page")) === "site", "before the first answer, a way to get one opens Share on it");

  // ── Sync: a lead joins an email tool's list (docs/integrations-plan.md step 1) ──
  await tab("Settings").click();
  await page.getByRole("button", { name: "Integrations" }).click();
  const setUp = async (name: string) => {
    const find = page.getByLabel("Search tools");
    await find.fill(name);
    await page.getByRole("button", { name: `Set up ${name}` }).first().click();
    await find.fill("");
  };
  await setUp("Mailchimp");
  await page.getByRole("button", { name: "Audience" }).click();
  await page.getByRole("option", { name: "Webinar guests" }).click();
  await page.getByRole("button", { name: "Add leads to Mailchimp" }).click();
  await page.getByText("Subscribe", { exact: true }).waitFor();
  const dest = () => page.evaluate(() => (window as unknown as { db: { dests: { config: { list?: { id: string }; tags?: string[]; rules?: { consent: boolean } } }[] } }).db.dests[0]?.config);
  check((await dest())?.list?.id === "aud2", "Sync: an email tool takes the audience selected");
  await page.getByLabel("Add a tag").fill("Webinar");
  await page.getByLabel("Add a tag").press("Enter");
  await page.waitForFunction(() => (window as unknown as { db: { dests: { config: { tags?: string[] } }[] } }).db.dests[0]?.config.tags?.includes("Webinar"));
  check(true, "Sync: tags are added");
  check((await dest())?.rules?.consent === true, "Sync: a new list subscribes only people who ticked consent");
  await page.getByRole("radio", { name: "Everyone" }).or(page.getByRole("button", { name: "Everyone" })).first().click();
  await page.waitForFunction(() => (window as unknown as { db: { dests: { config: { rules?: { consent: boolean } } }[] } }).db.dests[0]?.config.rules?.consent === false);
  check(true, "Sync: Subscribe Everyone is saved");
  await shot("4c-sync-list");

  // ── Sync: a row per fill in Google Sheets and Airtable (step 2) ──
  type Dests = { db: { dests: { source_id: string; config: { target?: { id: string; url?: string } } }[] } };
  const target = (src: string) => page.evaluate((s) => (window as unknown as Dests).db.dests.find((d) => d.source_id === s)?.config.target ?? null, src);
  const GS = "cccccccc-0000-4000-8000-000000000004";
  await setUp("Google Sheets");
  await page.getByRole("button", { name: "Send rows to a new sheet" }).click();
  await page.getByRole("link", { name: "Open" }).waitFor();
  check((await target(GS))?.id === "NEWSHEET", "Sync: a new Google Sheet takes the rows");
  check((await page.getByRole("link", { name: "Open" }).getAttribute("href"))?.includes("NEWSHEET") === true, "Sync: Open goes to the sheet");
  await page.getByLabel("Sheet link").fill("https://docs.google.com/spreadsheets/d/OLDSHEET/edit");
  await page.getByRole("button", { name: "Use", exact: true }).click();
  await page.getByText("Team leads 2026 with a long name that has to wrap on a phone").waitFor();
  check((await target(GS))?.id === "OLDSHEET", "Sync: a pasted sheet link takes the rows instead");
  check((await page.getByLabel("Sheet link").inputValue()) === "", "Sync: the link box clears");
  await shot("4d-sync-sheet");
  await setUp("Airtable");
  await page.getByRole("button", { name: "Table", exact: true }).click();
  await page.getByRole("option", { name: "CRM / Events" }).click();
  await page.getByRole("button", { name: "Turn off" }).waitFor();
  check((await target("cccccccc-0000-4000-8000-000000000005"))?.id === "app1/tbl2", "Sync: Airtable takes the table selected");
  check((await page.getByRole("link", { name: "Open" }).getAttribute("href")) === "https://airtable.com/app1/tbl2", "Sync: Open goes to the table");
  // PostgreSQL: a table named from the form, made by the server; a bad name shows the server's words.
  const PGS = "cccccccc-0000-4000-8000-000000000006";
  await setUp("PostgreSQL");
  const tableBox = page.getByLabel("Table name");
  check(/^[a-z][a-z0-9_]*_fills$/.test(await tableBox.inputValue()), `Sync: PostgreSQL suggests a table from the form's name (${await tableBox.inputValue()})`);
  await tableBox.fill("demo leads");
  await page.getByRole("button", { name: "Send rows to PostgreSQL" }).click();
  await page.getByText("Use letters, digits and _ for the table name.").waitFor();
  check(!(await target(PGS)), "Sync: a bad table name saves nothing");
  await tableBox.fill("demo_leads");
  await page.getByRole("button", { name: "Send rows to PostgreSQL" }).click();
  await page.getByText("demo_leads", { exact: true }).waitFor();
  check((await target(PGS))?.id === "demo_leads", "Sync: PostgreSQL takes the table named");
  await shot("4f-sync-postgres");
  // Excel Online: pick a workbook, or paste a shared one's link.
  const XL = "cccccccc-0000-4000-8000-000000000007";
  await setUp("Excel Online");
  await page.getByRole("button", { name: "Workbook", exact: true }).click();
  await page.getByRole("option", { name: "Leads 2026" }).click();
  await page.getByRole("button", { name: "Turn off" }).waitFor();
  check((await target(XL))?.id === "b!d!01A", "Sync: Excel takes the workbook selected");
  await page.getByLabel("Workbook link").fill("https://acme.sharepoint.com/:x:/s/sales/EAbc");
  await page.getByRole("button", { name: "Use", exact: true }).click();
  await page.waitForFunction((s) => (window as unknown as { db: { dests: { source_id: string; config: { target?: { id: string } } }[] } }).db.dests.find((d) => d.source_id === s)?.config.target?.id === "b!d!01B", XL);
  check(true, "Sync: Excel takes a pasted workbook link instead");
  await page.getByRole("button", { name: "Workbook", exact: true }).filter({ hasText: "Shared pipeline" }).waitFor();
  check(true, "Sync: the picker shows a linked workbook that isn't in its list");
  await shot("4g-sync-excel");
  await page.setViewportSize({ width: 390, height: 800 });
  await page.getByRole("button", { name: "Change Google Sheets" }).first().click();
  await page.getByText("Team leads 2026 with a long name that has to wrap on a phone").waitFor();
  const spill: string[] = [];
  for (const l of [page.getByText("Team leads 2026 with a long name that has to wrap on a phone"), page.getByRole("link", { name: "Open" }), page.getByLabel("Sheet link"), page.getByRole("button", { name: "Use", exact: true }), page.getByRole("button", { name: "New sheet" }), page.getByRole("button", { name: "Turn off" })]) {
    const b = await l.boundingBox();
    if (!b || b.x < 0 || b.x + b.width > 391) spill.push(String(l));
  }
  check(spill.length === 0, `Sync: nothing runs off a phone screen (${spill.join(" | ")})`);
  await shot("4e-sync-sheet-phone");
  await page.setViewportSize({ width: 1280, height: 860 });

  // ── Phone width: the tabs move under the name ──
  await page.setViewportSize({ width: 390, height: 800 });
  await page.waitForTimeout(200);
  await shot("5-phone");
  const nameBox = await page.getByLabel("Form name").boundingBox();
  const tabBox = await tab("Build").boundingBox();
  const moreBox = await page.getByRole("button", { name: "More", exact: true }).boundingBox();
  check(!!nameBox && !!tabBox && tabBox.y > nameBox.y + nameBox.height - 1, "on a phone the tabs sit under the name");
  check(!!moreBox && moreBox.x + moreBox.width <= 390, "the more menu stays on the screen");
  const all = await page.locator("header").first().getByRole("tab").evaluateAll((xs) => xs.map((x) => x.getBoundingClientRect()).map((r) => [r.left, r.right]));
  check(all.length === 5 && all.every(([l, r]) => l! >= 0 && r! <= 390), `all five tabs fit on a phone (${all.map((x) => x.map(Math.round).join("-")).join(", ")})`);
} catch (e) {
  check(false, `ran to the end (${(e as Error).message})`);
  if (process.env.STACK) {
    const pg = browser.contexts()[0]?.pages()[0];
    if (pg) {
      console.log("button:", await pg.locator("[data-form-action]").textContent().catch(() => "?"), "url:", pg.url());
      console.log("calls:", JSON.stringify(await pg.evaluate(() => (window as unknown as { calls: { path: string; body: { mode?: string } }[] }).calls.map((c) => `${c.path}${c.body.mode ? `:${c.body.mode}` : ""}`).slice(-15))));
      if (shots) await pg.screenshot({ path: `${shots}/fail.png` });
    }
  }
} finally {
  await browser.close();
  server.close();
}
if (failures.length) {
  console.log(`\n${failures.length} failed`);
  process.exit(1);
}
console.log("formpage-check: all passed");
