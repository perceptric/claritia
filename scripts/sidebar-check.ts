// The sidebar in a real browser with a fake server (scripts/sidebar/entry.tsx): Email's and Social's pages beside their
// row on hover and under it on a click, the account menu with the theme and Sign out, the chats' own sidebar on Chat and
// Skills with New chat, Skills and the chats in groups with their names, search, pin, rename and delete, the collapse
// button, the folded sidebar that never opens over the page, and a phone. Light and dark.
//   CHROMIUM_PATH=… node scripts/sidebar-check.ts   (SHOTS=dir saves screenshots)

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
const bundle = await build({ entryPoints: [`${root}scripts/sidebar/entry.tsx`], bundle: true, write: false, format: "esm", jsx: "automatic", alias: { "@": `${root}src` }, define: { "process.env.NODE_ENV": '"development"', "process.env": "{}" }, logLevel: "error" });
const js = bundle.outputFiles[0]!.contents;
const globals = `${root}src/app/globals.css`;
const css = (await postcss([tailwind()]).process(readFileSync(globals, "utf8"), { from: globals })).css;
const server = createServer((req, res) => {
  if (req.url === "/app.css") return void res.writeHead(200, { "content-type": "text/css" }).end(css);
  if (req.url === "/app.js") return void res.writeHead(200, { "content-type": "text/javascript" }).end(js);
  res.writeHead(200, { "content-type": "text/html" }).end(`<!doctype html><link rel="stylesheet" href="/app.css"><body style="margin:0"><div id="root"></div><script type="module" src="/app.js"></script></body>`);
});
await new Promise<void>((r) => server.listen(0, r));
const base = `http://localhost:${(server.address() as { port: number }).port}`;
const browser = await pw.chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
const shots = process.env.SHOTS;

type Call = { method: string; path: string; body: Record<string, unknown> };
async function open(tag: string, query = "", width = 1440, height = 900) {
  const page = await browser.newPage({ viewport: { width, height } });
  page.on("pageerror", (e) => check(false, `${tag}: no page errors (${e.message})`));
  await page.goto(`${base}/?${query}`);
  await page.locator("aside").first().waitFor();
  return {
    page,
    shot: (name: string) => (shots ? page.screenshot({ path: `${shots}/side-${tag}-${name}.png` }) : Promise.resolve()),
    ok: (v: boolean, what: string) => check(v, `${tag}: ${what}`),
    nav: () => page.evaluate(() => (window as unknown as { nav: unknown[][] }).nav),
    calls: () => page.evaluate(() => (window as unknown as { calls: Call[] }).calls),
  };
}
const shows = (l: pw.Locator, ms = 2000) => l.waitFor({ timeout: ms }).then(() => true, () => false);
const gone = (l: pw.Locator, ms = 2000) => l.waitFor({ state: "hidden", timeout: ms }).then(() => true, () => false);

/** Email's and Social's pages, and the account. */
async function pages(tag: string, query: string) {
  const { page, shot, ok, nav } = await open(tag, query);
  const main = page.getByRole("navigation", { name: "Main" });
  const emails = main.getByRole("button", { name: /^Emails?$/ });
  const social = main.getByRole("button", { name: "Social" });
  const fly = page.getByRole("group", { name: /pages$/ });
  await emails.hover();
  ok(await shows(fly), "resting on Emails shows its pages beside it");
  const row = (await emails.boundingBox())!;
  const box = (await fly.boundingBox())!;
  ok(box.x >= row.x + row.width && box.y >= 0 && box.y + box.height <= 900, "the pages open beside the row, inside the window");
  ok((await fly.getByRole("link").count()) >= 3, "every Email page is there");
  await shot("hover");
  // Across the gap to a page: the menu waits for the pointer.
  await page.mouse.move(box.x + 40, box.y + 60, { steps: 8 });
  await page.waitForTimeout(350);
  ok(await fly.isVisible(), "the pages stay while the pointer is on them");
  await fly.getByRole("link").last().click();
  ok((await nav()).at(-1)?.[0] === "emails", "a page opens from the menu");
  ok(await gone(fly), "the menu closes once a page is picked");
  await social.hover();
  ok(await shows(page.getByRole("group", { name: "Social pages" })), "Social shows its own pages");
  await page.mouse.move(1000, 500);
  ok(await gone(fly), "the menu closes when the pointer leaves");
  await emails.click();
  ok((await emails.getAttribute("aria-expanded")) === "true" && (await main.getByRole("link", { name: "Domains" }).isVisible()), "a click opens the pages under the row");
  await page.waitForTimeout(300);
  ok(!(await fly.isVisible()), "opened under the row, they don't show twice");
  await emails.click();
  // The foot of the sidebar: the account and the bell only.
  ok((await page.getByRole("button", { name: /light mode|dark mode|sign out|log out/i }).count()) === 0, "no loose theme or sign-out buttons");
  await page.getByRole("button", { name: "Account" }).click();
  const menu = page.getByRole("menu", { name: "Account" });
  ok((await shows(menu)) && (await menu.getByText("me@acme.com").isVisible()), "Account opens with the email");
  await page.waitForTimeout(300);
  await shot("account");
  const was = await page.evaluate(() => document.documentElement.dataset.theme);
  await menu.getByRole("menuitem", { name: was === "dark" ? "Light mode" : "Dark mode" }).click();
  ok((await page.evaluate(() => document.documentElement.dataset.theme)) !== was, "the theme changes from the menu");
  await menu.getByRole("menuitem", { name: "Sign out" }).click();
  ok((await nav()).at(-1)?.[0] === "signout", "Sign out is in the menu");
  await page.close();
}

/** The chats' sidebar: where it shows, names, groups, search, pin, rename, delete. */
async function chats(tag: string, query: string) {
  const { page, shot, ok, nav, calls } = await open(tag, query);
  const main = page.locator("aside").first();
  const side = page.getByRole("complementary", { name: "Chats sidebar" });
  ok((await side.count()) === 0, "Forms has the main sidebar alone");
  await main.getByRole("link", { name: "Chats" }).click();
  ok((await nav()).at(-1)?.[0] === "chat" && (await shows(side)), "Chats opens the chats' sidebar");
  ok((await main.getByRole("link", { name: "Chats" }).getAttribute("aria-current")) === "page", "Chats is lit");
  const [a, b, c] = [await main.boundingBox(), await side.boundingBox(), await page.locator("main").boundingBox()];
  ok(Math.abs(a!.x + a!.width - b!.x) < 1 && Math.abs(b!.x + b!.width - c!.x) < 1, "it sits between the main sidebar and the page, over neither");
  ok((await side.getByRole("link", { name: "New chat" }).isVisible()) && (await side.getByRole("link", { name: /^Skills/ }).isVisible()), "New chat and Skills are in it");
  ok((await main.locator("a:visible").filter({ hasText: /New chat|Skills/ }).count()) === 0, "and no longer in the main one");
  await side.getByRole("link", { name: /^Skills/ }).click();
  ok((await nav()).at(-1)?.[0] === "skills" && (await side.getByRole("link", { name: /^Skills/ }).getAttribute("aria-current")) === "page", "Skills opens, lit, with the chats still beside it");
  await shot("skills");
  const list = page.getByRole("region", { name: "Chats" });
  ok(await shows(list.getByRole("link", { name: "Increase demo form submissions" })), "a chat without a name gets one for its goal");
  const asked = (await calls()).filter((c) => c.method === "POST" && Array.isArray(c.body.name));
  ok(asked.length === 1 && (asked[0]!.body.name as string[]).length === 1, "only chats without a name are sent to be named, once");
  const heads = await list.locator("p").allInnerTexts();
  ok(heads[0]?.trim() === "Pinned" && heads.at(-1)?.trim() === "Recents" && heads.includes("Email writing") && heads.includes("Form building"), `chats sit in groups, Pinned first and Recents last (${heads.join(", ")})`);
  ok(await list.getByRole("button", { name: "Show 2 more" }).isVisible(), "a long group shows five");
  await shot("chats");
  await list.getByRole("button", { name: "Show 2 more" }).click();
  ok(await shows(list.getByRole("link", { name: "Holiday hours announcement" })), "Show more brings the rest");
  ok(await list.getByRole("img", { name: "Approval required" }).isVisible(), "a chat that waits for approval is marked");
  const menu = async (name: string, item: string) => {
    await list.getByRole("link", { name }).hover();
    await list.getByRole("button", { name: `More for ${name}` }).click();
    await page.getByRole("menuitem", { name: item, exact: true }).click();
  };
  await menu("Renewal notice", "Pin");
  await page.waitForTimeout(200);
  ok((await calls()).some((c) => c.method === "PATCH" && c.body.pinned === true), "Pin is saved");
  ok((await list.locator("ul").first().getByRole("link").count()) === 2, "a pinned chat moves to Pinned");
  await menu("Renewal notice", "Rename");
  await page.getByRole("dialog").getByRole("textbox").fill("Annual renewal notice");
  await page.getByRole("dialog").getByRole("button", { name: "Rename" }).click();
  ok(await shows(list.getByRole("link", { name: "Annual renewal notice" })), "Rename changes the name");
  await menu("Annual renewal notice", "Delete");
  await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
  ok(await gone(list.getByRole("link", { name: "Annual renewal notice" })), "Delete asks, then removes it");
  await page.getByRole("button", { name: "Search chats" }).click();
  await page.getByRole("textbox", { name: "Search chats" }).fill("tax");
  ok((await shows(list.getByRole("link", { name: "Tax intake form with file upload" }))) && (await list.getByRole("link").count()) === 1, "search keeps the chats that match");
  await shot("search");
  await page.keyboard.press("Escape");
  await list.getByRole("link", { name: "Spring launch campaign plan" }).click();
  ok((await nav()).at(-1)?.[0] === "chat", "a chat opens");
  await page.getByRole("link", { name: "New chat" }).first().click();
  ok((await nav()).at(-1)?.[0] === "new-chat", "New chat starts one");
  // Nothing runs past either sidebar.
  ok(await page.evaluate(() => [...document.querySelectorAll("aside")].every((a) => { const r = a.getBoundingClientRect().right; return [...a.querySelectorAll("a, button, p")].every((x) => x.getBoundingClientRect().right <= r + 0.5); })), "nothing runs past the sidebars");
  // A short window: the chats scroll, New chat and Skills stay.
  await page.setViewportSize({ width: 1440, height: 420 });
  await list.getByRole("link").last().scrollIntoViewIfNeeded();
  ok((await side.getByRole("link", { name: "New chat" }).boundingBox())!.y >= 0 && (await list.boundingBox())!.y < 0, "New chat stays put while the chats scroll");
  await page.close();
}

/** The collapse button: folds at once with the pointer still on it, is kept after a reload, and opens the sidebar again. */
async function collapse(tag: string, query: string) {
  const { page, shot, ok } = await open(tag, query);
  const aside = page.locator("aside").first();
  const main = page.locator("main");
  const wide = async () => (await aside.boundingBox())!.width;
  const shut = page.getByRole("button", { name: "Collapse sidebar" });
  const grow = page.getByRole("button", { name: "Expand sidebar" });
  ok((await shut.count()) === 1 && (await shut.getAttribute("aria-expanded")) === "true", "Collapse sidebar is beside the logo");
  const page0 = (await main.boundingBox())!.width;
  await shot("open");
  await shut.click();
  await page.waitForTimeout(700);
  ok((await wide()) < 80, "a click folds it, with the pointer still where the button was");
  ok((await main.boundingBox())!.width > page0 + 130, "the page gets the room");
  await shot("icons");
  await page.mouse.move(900, 500);
  await page.reload();
  await grow.waitFor();
  await page.waitForTimeout(300);
  ok((await wide()) < 80, "it stays collapsed after a reload");
  await page.mouse.move(30, 500);
  await page.waitForTimeout(500);
  ok((await wide()) < 80, "resting on the icons leaves it where it is");
  await grow.click();
  await page.mouse.move(900, 500);
  await page.waitForTimeout(600);
  ok((await wide()) > 200 && Math.abs((await main.boundingBox())!.width - page0) < 2, "a click keeps it open");
  // Form Studio folds it; the button opens it there, and the person's own choice is back after.
  const studio = (on: boolean) => page.evaluate((v) => void window.dispatchEvent(new CustomEvent("claritia:studio", { detail: v })), on);
  await studio(true);
  await page.waitForTimeout(400);
  ok((await wide()) < 80, "Form Studio folds it");
  await grow.click();
  await page.mouse.move(900, 500);
  await page.waitForTimeout(600);
  ok((await wide()) > 200, "the button opens it in Form Studio");
  await studio(false);
  await page.waitForTimeout(400);
  ok((await wide()) > 200, "open again after Form Studio");
  await shut.focus();
  await page.keyboard.press("Enter");
  await page.waitForTimeout(400);
  ok((await wide()) < 80, "the keyboard collapses it");
  await page.keyboard.press("Enter");
  await page.waitForTimeout(400);
  ok((await wide()) > 200, "and opens it");
  await page.close();
}

/** Folded under 1,280px: icons that stay icons, with Emails' and Social's pages beside them. */
async function folded() {
  const { page, shot, ok, nav } = await open("folded", "at=chat", 1100);
  const aside = page.locator("aside").first();
  const side = page.getByRole("complementary", { name: "Chats sidebar" });
  const thin = async () => (await aside.boundingBox())!.width < 80;
  ok(await thin(), "folded to icons");
  ok((await side.boundingBox())!.width > 200, "the chats' sidebar stays open beside the icons");
  await shot("icons");
  await aside.hover();
  await page.waitForTimeout(500);
  ok(await thin(), "it stays folded with the pointer on it");
  const emails = page.getByRole("button", { name: /^Emails?$/ });
  const fly = page.getByRole("group", { name: "Emails pages" });
  await emails.hover();
  ok(await shows(fly), "Emails shows its pages there too");
  const box = (await fly.boundingBox())!;
  await page.mouse.move(box.x + 40, box.y + 60, { steps: 6 });
  await page.waitForTimeout(400);
  ok(await fly.isVisible(), "the pages stay when the pointer leaves the sidebar for them");
  await shot("open");
  await page.mouse.move(900, 500);
  ok(await gone(fly), "and close when it leaves");
  // With no pointer to rest: a click or the keyboard opens them.
  await emails.focus();
  await page.keyboard.press("Enter");
  ok((await shows(fly)) && (await fly.getByRole("link").first().evaluate((x) => x === document.activeElement)), "Enter opens the pages with the first one in focus");
  await page.keyboard.press("Escape");
  ok((await gone(fly)) && (await emails.evaluate((x) => x === document.activeElement)), "Escape goes back to the row");
  await emails.dispatchEvent("click", { detail: 1 });
  ok(await shows(fly), "a tap opens them");
  await page.mouse.click(900, 500);
  ok(await gone(fly), "a click elsewhere closes them");
  await emails.click();
  await fly.getByRole("link", { name: "Domains" }).click();
  ok((await nav()).at(-1)?.[1] === "domains", "and a page opens from them");
  await page.getByRole("button", { name: "Expand sidebar" }).click();
  await page.mouse.move(900, 500);
  await page.waitForTimeout(600);
  ok(!(await thin()) && (await page.locator("main").boundingBox())!.x > 200, "the button keeps it open on a narrower window too");
  await page.close();
}

async function phone() {
  const { page, shot, ok } = await open("phone", "at=chat", 390, 780);
  ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), "nothing runs past the screen");
  ok(!(await page.getByRole("button", { name: /(Collapse|Expand) sidebar/ }).isVisible().catch(() => false)), "no collapse button on a phone");
  ok(!(await page.getByRole("complementary", { name: "Chats sidebar", includeHidden: true }).isVisible()), "no chats' sidebar on a phone");
  ok((await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Skills" }).count()) === 1, "New chat and Skills stay in the top row");
  await shot("top");
  await page.close();
}

async function empty() {
  const { page, ok } = await open("empty", "empty=1&at=chat");
  ok(await shows(page.getByText("No chats yet")), "no chats says so");
  await page.close();
}

try {
  await Promise.all([pages("light", ""), pages("dark", "dark=1"), chats("light", ""), chats("dark", "dark=1"), collapse("collapse", ""), collapse("collapse-dark", "dark=1"), folded(), phone(), empty()]);
} finally {
  await browser.close();
  server.close();
}
console.log(failures.length ? `\n${failures.length} failed` : "\nAll good");
process.exit(failures.length ? 1 : 0);
