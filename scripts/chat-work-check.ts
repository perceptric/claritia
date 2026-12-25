// What Tia made, beside the chat, in a real browser with a made-up server (scripts/chat-work/entry.tsx): asking for a form
// opens the real form on the left with the chat on the right, a change redraws it, an email takes its place, the menu goes
// back, Edit opens the editor, Confirm turns it to Published, older chats' addresses open in the app, and a phone and a
// narrow window keep the chat in view. Light and dark.
//   CHROMIUM_PATH=… node scripts/chat-work-check.ts   (SHOTS=dir saves screenshots)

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
const bundle = await build({ entryPoints: [`${root}scripts/chat-work/entry.tsx`], bundle: true, write: false, format: "esm", jsx: "automatic", alias: { "@": `${root}src` }, define: { "process.env.NODE_ENV": '"development"', "process.env": "{}" }, logLevel: "error" });
const js = bundle.outputFiles[0]!.contents;
const globals = `${root}src/app/globals.css`;
const css = (await postcss([tailwind()]).process(readFileSync(globals, "utf8"), { from: globals })).css;
const server = createServer((req, res) => {
  if (req.url === "/app.css") return void res.writeHead(200, { "content-type": "text/css" }).end(css);
  if (req.url === "/app.js") return void res.writeHead(200, { "content-type": "text/javascript" }).end(js);
  if (req.url?.startsWith("/forms/x1.js")) return void res.writeHead(200, { "content-type": "text/javascript" }).end("");
  res.writeHead(200, { "content-type": "text/html" }).end(`<!doctype html><link rel="stylesheet" href="/app.css"><body style="margin:0"><div id="root"></div><script type="module" src="/app.js"></script></body>`);
});
await new Promise<void>((r) => server.listen(0, r));
const base = `http://localhost:${(server.address() as { port: number }).port}`;
const browser = await pw.chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
const shots = process.env.SHOTS;
const F = "80e9f9aa-d3f3-43a4-80b5-416f26709236";
const E = "22222222-2222-4222-8222-222222222222";

type Call = { method: string; path: string; body: { message?: string; page?: { route: string; id: string; title: string } } };
async function open(tag: string, query = "", width = 1440, height = 900) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: shots ? 2 : 1 });
  page.on("pageerror", (e) => check(false, `${tag}: no page errors (${e.message})`));
  await page.goto(`${base}/?${query}`);
  const box = page.getByRole("textbox", { name: "Ask Tia" });
  await box.waitFor();
  return {
    page,
    ask: async (words: string) => (await box.fill(words), await box.press("Enter")),
    shot: async (name: string) => void (shots && (await page.waitForTimeout(400), await page.screenshot({ path: `${shots}/work-${tag.replace(" ", "-")}-${name}.png` }))),
    ok: (v: boolean, what: string) => check(v, `${tag}: ${what}`),
    nav: () => page.evaluate(() => (window as unknown as { nav: unknown[][] }).nav),
    asked: () => page.evaluate(() => (window as unknown as { calls: Call[] }).calls.filter((c) => c.body.message).at(-1)!.body),
    spills: () => page.evaluate(() => document.documentElement.scrollWidth > innerWidth || [...document.querySelectorAll("main header, main form, main [data-chat-work]")].some((el) => el.scrollWidth > el.clientWidth + 1)),
  };
}
const shows = (l: pw.Locator, ms = 3000) => l.waitFor({ timeout: ms }).then(() => true, () => false);
const gone = (l: pw.Locator, ms = 3000) => l.waitFor({ state: "hidden", timeout: ms }).then(() => true, () => false);

async function wide(tag: string, query: string) {
  const { page, ask, shot, ok, nav, asked, spills } = await open(tag, query);
  const form = page.getByRole("region", { name: "Form preview" });
  const mail = page.getByRole("region", { name: "Email preview" });
  const chat = page.getByRole("textbox", { name: "Ask Tia" });
  await ask("Can you cook a form? Book a Demo form?");
  ok(await shows(form.getByRole("button", { name: "Book my demo" })), "the form Tia made opens by itself, drawn for real");
  const [a, b] = [(await form.boundingBox())!, (await chat.boundingBox())!];
  ok(a.x + a.width <= b.x && a.width > b.width, "it's on the left, wider than the chat on its right");
  ok(await form.getByText("Draft").isVisible(), "it says Draft");
  ok((await page.locator("main").getByText("app.tryclaritia.com").count()) === 0, "no raw address in the chat");
  const last = (await page.getByText("Want me to publish it?").boundingBox())!;
  ok(last.y > 60 && last.y < b.y, "the end of the reply is in view");
  ok(await chat.evaluate((el) => el === document.activeElement), "the box keeps the focus");
  ok(!(await spills()), "nothing runs past its box");
  await shot("form");
  await ask("Make the button green");
  ok(await shows(form.getByRole("button", { name: "Reserve my demo" })), "a change shows in the form at once");
  const p = (await asked()).page!;
  ok(p.route === "forms" && p.id === F && p.title === "Book a Demo", "Tia is told which form is open");
  await ask("Now write the confirmation email");
  ok(await shows(mail.getByText("Your demo is booked")), "an email takes its place, with its subject");
  await page.waitForTimeout(100);
  const [card, box] = [(await page.locator(`main a[href="/emails/campaigns/${E}"]`).boundingBox())!, (await page.locator("main form").last().boundingBox())!];
  ok(card.y + card.height < box.y - 8, "the card is clear of the box");
  await shot("email");
  await mail.getByRole("button", { name: "Created in this chat" }).click();
  await page.getByRole("option", { name: /Book a Demo/ }).click();
  ok(await shows(form.getByRole("button", { name: "Reserve my demo" })), "the menu goes back to the form");
  await ask("Yes, publish it");
  await page.getByRole("button", { name: "Confirm" }).click();
  ok(await shows(form.getByText("Published")), "Confirm turns it to Published");
  await form.getByRole("button", { name: "Close preview" }).click();
  ok(await gone(form), "Close gives the chat the page back");
  await page.locator(`main a[href="/emails/campaigns/${E}"]`).click();
  ok(await shows(mail), "a card opens it again");
  await mail.getByRole("button", { name: "Edit" }).click();
  ok(String((await nav()).at(-1)) === `emails,campaigns/${E}/design`, "Edit opens the email's Design");
  await page.close();
}

async function old() {
  const { page, shot, ok, nav } = await open("old chat", "old=1&at=00000000-0000-4000-8000-000000000001");
  const form = page.getByRole("region", { name: "Form preview" });
  ok(await shows(page.getByRole("link", { name: "Open form" })), "the raw address is now Open form");
  ok(!(await form.isVisible()), "an old chat opens as it was, with nothing over it");
  const card = page.locator(`main a[href="/forms/${F}"]`).last();
  await card.click();
  ok(await shows(form.getByRole("heading", { name: "Book a Demo", exact: true })), "its form opens beside it, by its real name");
  ok((await shows(card.getByText("Book a Demo"))) && (await page.getByRole("button", { name: "Exclude Book a Demo" }).isVisible()), "the card and the box take its name too");
  await shot("open");
  await page.getByRole("link", { name: "Open form" }).click();
  ok(String((await nav()).at(-1)) === `forms,${F}`, "Open form goes to its editor, in the app");
  await page.close();
}

async function narrow(tag: string, width: number) {
  const { page, ask, shot, ok, spills } = await open(tag, "", width, 844);
  const form = page.getByRole("region", { name: "Form preview" });
  await ask("Can you cook a form?");
  const card = page.locator(`main a[href="/forms/${F}"]`);
  ok(await shows(card), "the form is a card under the reply");
  ok(!(await form.isVisible()), "it doesn't cover the reply by itself");
  await shot("card");
  await card.click();
  ok(await shows(form.getByRole("button", { name: "Book my demo" })), "a tap opens it");
  ok(!(await spills()), "nothing runs past its box");
  await shot("open");
  await form.getByRole("button", { name: "Close preview" }).click();
  ok(await shows(page.getByRole("textbox", { name: "Ask Tia" })), "Close goes back to the chat");
  await page.close();
}

async function missing() {
  const { page, ask, ok } = await open("deleted", "gone=1");
  await ask("Can you cook a form?");
  ok(await shows(page.getByText("This form no longer exists.")), "a form that's gone says so");
  await page.close();
}

await Promise.all([wide("light", ""), wide("dark", "dark=1"), old(), narrow("phone", 390), narrow("tablet", 1024), missing()]);
await browser.close();
server.close();
if (failures.length) {
  console.error(`\n${failures.length} failed`);
  process.exit(1);
}
console.log("\nThe chat shows what Tia made.");
