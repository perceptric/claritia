// Email round 3, E1 and E2, in a real browser (docs/email-unify-plan.md; scripts/emails/entry.tsx): the import panel's
// padding and checkbox, Everyone's columns, sorting, editing in place, the Columns menu, the nomatch search and Add
// contact (the table of audiences is in audiences-check.ts); the
// automation editor's deleted-form trigger, problems in words on the cards, the Delay's number fields and time picker.
//   node scripts/emails-check.ts   (SHOTS=<dir> saves screenshots)

import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { build } from "esbuild";
import postcss from "postcss";
import tailwind from "@tailwindcss/postcss";
import pw from "playwright-core";

const failures: string[] = [];
const check = (ok: boolean, what: string) => {
  if (!ok) failures.push(what);
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
};

const root = new URL("..", import.meta.url).pathname;
const bundle = await build({ entryPoints: [`${root}scripts/emails/entry.tsx`], bundle: true, write: false, format: "esm", jsx: "automatic", logLevel: "error", define: { "process.env.NODE_ENV": '"production"' }, alias: { "server-only": `${root}scripts/email-canvas/empty.ts` }, tsconfig: `${root}tsconfig.json` });
const js = bundle.outputFiles[0]!.contents;
const globals = `${root}src/app/globals.css`;
const css = (await postcss([tailwind()]).process(readFileSync(globals, "utf8"), { from: globals })).css;
const page = `<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="/app.css"><style>html,body,#root{height:100%;margin:0}</style></head><body class="bg-paper"><div id="root"></div><script type="module" src="/app.js"></script></body></html>`;
const server = createServer((req, res) => {
  if (req.url?.startsWith("/app.css")) return void res.writeHead(200, { "content-type": "text/css" }).end(css);
  if (req.url?.startsWith("/app.js")) return void res.writeHead(200, { "content-type": "text/javascript" }).end(js);
  res.writeHead(200, { "content-type": "text/html" }).end(page);
});
await new Promise<void>((r) => server.listen(0, r));
const base = `http://localhost:${(server.address() as { port: number }).port}`;
const browser = await pw.chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/opt/pw-browsers/chromium" });
const shots = process.env.SHOTS;
/** The one list in scripts/emails/entry.tsx. */
const LIST = "11111111-1111-4111-8111-111111111111";
type Call = { fn: string; body: Record<string, unknown> };

try {
  // Audiences ------------------------------------------------------------------------------------------------------
  const ctx = await browser.newContext({ viewport: { width: 1360, height: 860 } });
  let p = await ctx.newPage();
  p.on("pageerror", (e) => check(false, `no page errors (${e.message})`));
  const calls = () => p.evaluate(() => (window as unknown as { calls: Call[] }).calls);
  await p.goto(`${base}/?view=audiences`);
  await p.locator("tr[data-person]").first().waitFor();
  const heads = await p.locator("thead th").allInnerTexts();
  check(["Contact", "Status", "Added"].every((h) => heads.some((x) => x.trim().startsWith(h))), `the table opens with its columns (${heads.map((h) => h.trim()).filter(Boolean).join(", ")})`);
  check((await p.locator('input[type="checkbox"]').count()) === 0, "no browser checkboxes on the page");
  // Columns menu.
  await p.getByRole("button", { name: "Columns" }).click();
  await p.getByRole("checkbox", { name: "Phone" }).click();
  await p.getByRole("checkbox", { name: "Title" }).click();
  check((await p.getByRole("menuitem", { name: "Manage fields" }).count()) === 1, "the Columns menu ends with Manage fields");
  await p.keyboard.press("Escape");
  const heads2 = (await p.locator("thead th").allInnerTexts()).map((h) => h.trim());
  check(heads2.some((h) => h.startsWith("Phone")) && heads2.some((h) => h.startsWith("Title")), "Columns shows Phone and Title");
  check((await p.locator('tr[data-person="lee@acme.com"]').innerText()).includes("+1 415 555 0142"), "phone shows in its own column");
  await p.reload();
  await p.locator("tr[data-person]").first().waitFor();
  check((await p.locator("thead th").allInnerTexts()).some((h) => h.trim().startsWith("Title")), "the columns selected are kept after a reload");
  // Sorting.
  await p.locator("thead button", { hasText: "Contact" }).click();
  await p.waitForTimeout(200);
  const names = await p.locator("tr[data-person]").evaluateAll((rows) => rows.map((r) => r.querySelector("td button:not([role=checkbox])")?.textContent ?? ""));
  check(names.join(",") === "Ana Diaz,Lee Park,Ortiz", `Name sorts A to Z by first name with empty last (${names.join(",")})`);
  const sorted = (await calls()).filter((c) => c.fn === "audience_people").at(-1)!;
  check(sorted.body.p_sort === "first" && sorted.body.p_desc === false, "the sort goes to the database");
  // Edit in place.
  await p.locator('tr[data-person="ben@ortiz.dev"] [data-edit-cell="title"]').click();
  await p.keyboard.type("Founder");
  await p.keyboard.press("Enter");
  await p.waitForTimeout(250);
  const upd = (await calls()).filter((c) => c.fn === "audience_person_update").at(-1);
  check(!!upd && (upd.body.p_patch as Record<string, string>).title === "Founder", "Enter saves the title");
  check((await p.locator('tr[data-person="ben@ortiz.dev"] [data-edit-cell="title"]').innerText()) === "Founder", "the new title shows in the row");
  await p.locator('tr[data-person="lee@acme.com"] [data-edit-cell="phone"]').click();
  await p.keyboard.type("999");
  await p.keyboard.press("Escape");
  check((await p.locator('tr[data-person="lee@acme.com"] [data-edit-cell="phone"]').innerText()) === "+1 415 555 0142", "Escape leaves without saving");
  // Search by phone.
  await p.getByLabel("Search contacts").fill("(415) 555");
  await p.waitForTimeout(300);
  check((await p.locator("tr[data-person]").count()) === 1, "search finds a person by phone");
  await p.getByLabel("Search contacts").fill("nobody-matches-this");
  await p.getByText("No matches", { exact: true }).waitFor();
  check((await p.locator("tr[data-person]").count()) === 0, "a search with no results says so");
  if (shots) await p.screenshot({ path: `${shots}/emails-audiences-nomatch.png` });
  await p.getByRole("button", { name: "Clear filters" }).click();
  // Add person.
  await p.getByRole("button", { name: "Add contact" }).click();
  const sheet = p.getByRole("dialog");
  await sheet.getByLabel("First name").fill("Mai");
  await sheet.getByLabel("Last name").fill("Tran");
  await sheet.getByLabel("Email").fill("mai@lotus.vn");
  await sheet.getByLabel("Country").fill("vn");
  await sheet.getByRole("checkbox", { name: "This contact consented to receive email" }).click();
  if (shots) await p.screenshot({ path: `${shots}/emails-add-person.png` });
  await sheet.getByRole("button", { name: "Add contact" }).click();
  await p.waitForTimeout(300);
  const imp = (await calls()).filter((c) => c.fn === "import").at(-1);
  const row = (imp?.body.rows as Record<string, string>[] | undefined)?.[0];
  check(!!row && row.email === "mai@lotus.vn" && row.country === "VN" && imp!.body.consent === true && imp!.body.listId === null, "Add person sends one person with consent and no list");
  check((await p.getByRole("status").innerText()).includes("Contact added"), "a line says the person was added");
  check((await p.locator('tr[data-person="mai@lotus.vn"]').count()) === 1, "the new person shows in the table");
  // Edit sheet from the email.
  await p.locator('tr[data-person="ana@northwind.io"] td button', { hasText: "Ana Diaz" }).click();
  await p.getByRole("dialog").getByRole("button", { name: "Edit" }).click();
  await p.getByRole("dialog").getByLabel("Country").fill("1x");
  await p.getByRole("dialog").getByRole("button", { name: "Save" }).click();
  check((await p.getByRole("dialog").getByRole("alert").innerText()).includes("two-letter"), "a country that isn't a code says so");
  await p.getByRole("dialog").getByRole("button", { name: "Back" }).click();
  if (shots) await p.screenshot({ path: `${shots}/emails-audiences.png` });

  // Import panel: padding and its checkbox.
  await p.goto(`${base}/?view=audiences&page=audiences/list/${LIST}`);
  await p.getByRole("button", { name: "Add contacts" }).click();
  await p.getByRole("menuitem", { name: "Import CSV" }).click();
  const imSheet = p.getByRole("dialog");
  // Measured once the panel has finished sliding in.
  await p.waitForTimeout(600);
  const panel = await imSheet.boundingBox();
  const drop = await imSheet.locator("button", { hasText: "Drop a CSV file here" }).boundingBox();
  check(!!panel && !!drop && drop.x - panel.x >= 16 && panel.x + panel.width - (drop.x + drop.width) >= 16, `the drop area sits inside the panel's padding (${drop && panel ? Math.round(drop.x - panel.x) : "?"} px)`);
  const consent = imSheet.getByRole("checkbox", { name: "These contacts consented to receive email" });
  const cb = await consent.boundingBox();
  check(!!cb && !!panel && cb.x - panel.x >= 16, `the consent checkbox sits inside the padding (${cb && panel ? Math.round(cb.x - panel.x) : JSON.stringify(cb)} px)`);
  await consent.click();
  check((await consent.getAttribute("aria-checked")) === "true", "the consent checkbox ticks");
  if (shots) await p.screenshot({ path: `${shots}/emails-import.png` });
  await p.close();

  // Automation editor -----------------------------------------------------------------------------------------------
  p = await ctx.newPage();
  p.on("pageerror", (e) => check(false, `no page errors (${e.message})`));
  await p.goto(`${base}/?view=flow`);
  await p.getByText("Trigger").first().waitFor();
  const trig = p.locator("button", { hasText: "Form submitted" }).first();
  check((await trig.innerText()).includes("The trigger form was deleted. Select a form."), "the trigger card says its form was deleted");
  check((await p.getByRole("alert").innerText()).includes("was deleted"), "the trigger panel says it too");
  check((await p.getByText("Deleted form", { exact: true }).count()) === 1, `the deleted form shows as its own chip (${await p.getByText("Deleted form").count()})`);
  check((await p.locator("[data-publish]").getAttribute("data-publish")) === "off", "Publish stays off");
  await p.getByRole("button", { name: "Remove deleted form" }).click();
  await p.getByRole("button", { name: "Contact us", pressed: false }).click();
  check((await p.getByText("was deleted").count()) === 0, "picking a form clears the problem");
  const trigger = await p.evaluate(() => (window as unknown as { body: { trigger: { forms: string[] } } }).body.trigger.forms);
  check(JSON.stringify(trigger) === '["f1"]', `the trigger holds the selected form only (${JSON.stringify(trigger)})`);
  // Problems in words on the cards, no counts.
  const delayCard = p.locator("button", { hasText: "Delay" }).first();
  check((await delayCard.innerText()).includes("Set the wait time"), "the Delay card says what's wrong in words");
  check((await p.locator("button span", { hasText: /^\d+$/ }).count()) === 0, "no bare problem counts on the cards");
  // Re-entry number field.
  await p.getByRole("button", { name: "More days" }).click();
  const gap = await p.evaluate(() => (window as unknown as { body: { entry: { gapDays: number } } }).body.entry.gapDays);
  check(gap === 31, `+ adds a day to Re-entry (${gap})`);
  // The Delay's fields.
  await delayCard.click();
  check((await p.locator('input[type="number"], input[type="time"]').count()) === 0, "no browser number or time boxes");
  await p.getByRole("button", { name: "More days" }).click();
  await p.getByRole("button", { name: "More days" }).click();
  await p.getByRole("button", { name: "Less days" }).click();
  const days = await p.evaluate(() => (window as unknown as { body: { steps: { days: number }[] } }).body.steps[0]!.days);
  check(days === 1, `− and + set the days (${days})`);
  check((await delayCard.innerText()).includes("Set the wait time") === false, "the problem goes once there's a wait");
  await p.getByRole("button", { name: "At", exact: true }).click();
  const opts = await p.getByRole("option").allInnerTexts();
  check(opts[0] === "Any time" && opts.length === 97 && opts.includes("9:15 AM"), `At lists Any time and every 15 minutes (${opts.length})`);
  await p.getByRole("option", { name: "9:15 AM", exact: true }).click();
  const at = await p.evaluate(() => (window as unknown as { body: { steps: { at?: string }[] } }).body.steps[0]!.at);
  check(at === "09:15", `the time is kept as 09:15 (${at})`);
  // Typing into the number field.
  const daysBox = p.getByRole("textbox", { name: "Days" });
  await daysBox.fill("400");
  const capped = await p.evaluate(() => (window as unknown as { body: { steps: { days: number }[] } }).body.steps[0]!.days);
  check(capped === 365, `typing keeps days at most 365 (${capped})`);
  if (shots) await p.screenshot({ path: `${shots}/emails-delay.png` });

  // E3: the email step and its copy on the Emails canvas.
  const steps = () => p.evaluate(() => (window as unknown as { body: { steps: { id: string; email?: { subject: string; doc?: unknown }; approved?: boolean }[] } }).body.steps);
  const m1 = (await steps()).find((s) => s.id === "m1")!;
  check(m1.email!.subject === "From the canvas" && !!m1.email!.doc, `the canvas's newer words come into the draft (${m1.email!.subject})`);
  await p.locator("button", { hasText: "From the canvas" }).first().click();
  check((await p.getByRole("button", { name: "Open full editor" }).count()) === 1, "the email step has Open full editor");
  const subj = p.locator("aside").getByRole("textbox", { name: "Subject" });
  await subj.fill("Thanks again");
  await p.waitForTimeout(1300);
  const saves = (await p.evaluate(() => (window as unknown as { calls: { fn: string; body: Record<string, unknown> }[] }).calls)).filter((c) => c.fn === "email_draft_save");
  check(saves.some((c) => c.body.p_id === "copy-m1" && c.body.p_subject === "Thanks again"), "a subject typed here reaches the copy");
  await p.getByRole("button", { name: "Open full editor" }).click();
  const edit = (await p.evaluate(() => (window as unknown as { calls: { fn: string; body: Record<string, unknown> }[] }).calls)).find((c) => c.fn === "edit_email");
  check(edit?.body.copy === "copy-m1", "Open full editor opens that email's copy");
  await p.close();
} finally {
  await browser.close();
  server.close();
}
if (failures.length) {
  console.log(`\n${failures.length} failed`);
  process.exit(1);
}
console.log("\nall passed");
