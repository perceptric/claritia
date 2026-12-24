// Forms' first screen and New form's menu in a real browser with a fake database (scripts/forms-home/entry.tsx): the four
// ways in their order, Tia drawn as herself, and Design from your own AI with its address, copy and steps.
//   CHROMIUM_PATH=… node scripts/forms-home-check.ts   (SHOTS=dir saves screenshots)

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
const bundle = await build({ entryPoints: [`${root}scripts/forms-home/entry.tsx`], bundle: true, write: false, format: "esm", jsx: "automatic", alias: { "@": `${root}src` }, define: { "process.env.NODE_ENV": '"development"', "process.env": "{}" }, logLevel: "error" });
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

const WAYS = ["Design from your own AI", "Create with Tia", "Import your existing forms", "Choose a template"];
const ADDRESS = "https://app.tryclaritia.com/api/mcp/workspace";

async function run(tag: string, query: string, width = 1440, height = 900) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2 });
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  const ok = (v: boolean, what: string) => check(v, `${tag}: ${what}`);
  page.on("pageerror", (e) => ok(false, `no page errors (${e.message})`));
  const shot = (name: string) => (shots ? page.screenshot({ path: `${shots}/fh-${tag}-${name}.png` }) : Promise.resolve());
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  const nav = () => page.evaluate(() => (window as unknown as { nav: unknown[][] }).nav.at(-1));
  const pop = page.getByRole("dialog", { name: "Design from your own AI" });
  // Tools' logos come from the web; a plain tile stands in for them here.
  await page.route("https://www.google.com/s2/**", (r) => r.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><rect width="8" height="8" rx="2" fill="#8a8a8a"/></svg>' }));
  await page.goto(`${base}/?${query}`);
  const ways = page.locator("[data-first-ways] button");
  await ways.first().waitFor();
  const names = (await ways.locator("b").allTextContents()).map((x) => x.trim());
  ok(JSON.stringify(names) === JSON.stringify(WAYS), `the four ways, in order (${names.join(", ")})`);
  ok((await ways.nth(1).locator("svg.tiab").count()) === 1, "Create with Tia shows Tia");
  ok(await fits(), "nothing runs past the screen");
  await page.waitForTimeout(300);
  await shot("first");
  await ways.nth(0).click();
  await pop.waitFor();
  await page.waitForTimeout(350);
  ok((await pop.textContent())!.includes("You know what you want best. Connect to Claritia MCP from your own AI assistant, ask it to design the exact form you want, then let Claritia handle the backend."), "the pop-up says how it works");
  ok((await pop.textContent())!.includes(ADDRESS) && (await fits()), "with the address, inside the window");
  await shot("own-ai");
  await pop.getByRole("button", { name: "Copy address" }).click();
  await pop.getByRole("button", { name: "Copied" }).waitFor();
  ok((await page.evaluate(() => navigator.clipboard.readText())) === ADDRESS, "Copy address copies it");
  await page.keyboard.press("Escape");
  await pop.waitFor({ state: "hidden" });
  ok(true, "Escape closes it");
  await ways.nth(0).click();
  await pop.getByRole("button", { name: "ChatGPT", exact: true }).click();
  const steps = page.getByRole("dialog", { name: /ChatGPT/ }).or(page.getByRole("heading", { name: "Connect ChatGPT" })).first();
  await steps.waitFor();
  await page.waitForTimeout(400);
  ok((await page.locator("body").textContent())!.includes("In ChatGPT, open Settings") && (await pop.count()) === 0, "an assistant opens its steps");
  await shot("steps");
  await page.keyboard.press("Escape");
  await ways.first().waitFor();
  ok((await page.getByText("In ChatGPT, open Settings").isHidden()) && (await pop.count()) === 0, "and closing them is back on Forms");
  await ways.nth(1).click();
  ok(JSON.stringify(await nav()) === '["forms","new"]', "Create with Tia opens a new form");
  await ways.nth(3).click();
  ok(JSON.stringify(await nav()) === '["templates","forms"]', "Choose a template opens the templates");
  await ways.nth(2).click();
  ok(await page.getByRole("dialog", { name: "Import your existing form" }).waitFor({ timeout: 2000 }).then(() => true, () => false), "Import asks for the form");
  await page.close();
}

/** With forms: New form's menu holds the same four, and the header nothing else. */
async function list(tag: string, query: string) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  const ok = (v: boolean, what: string) => check(v, `${tag}: ${what}`);
  page.on("pageerror", (e) => ok(false, `no page errors (${e.message})`));
  await page.goto(`${base}/?forms=1&${query}`);
  await page.getByText("Book a demo").first().waitFor();
  await page.getByRole("button", { name: "New form" }).click();
  const items = page.getByRole("menuitem");
  await items.first().waitFor();
  const names = (await items.allTextContents()).map((x) => x.trim());
  ok(JSON.stringify(names) === JSON.stringify(WAYS), `New form offers the four, in order (${names.join(", ")})`);
  ok((await items.nth(1).locator("svg.tiab").count()) === 1, "Tia is in the menu too");
  await page.waitForTimeout(250);
  if (shots) await page.screenshot({ path: `${shots}/fh-${tag}-menu.png` });
  await items.nth(0).click();
  ok(await page.getByRole("dialog", { name: "Design from your own AI" }).waitFor({ timeout: 2000 }).then(() => true, () => false), "the menu opens the pop-up");
  await page.close();
}

try {
  await Promise.all([run("light", ""), run("dark", "dark=1"), run("phone", "", 390, 800), list("list", ""), list("list-dark", "dark=1")]);
} catch (e) {
  check(false, `the run finished: ${(e as Error).message}`);
} finally {
  await browser.close();
  server.close();
}
console.log(failures.length ? `\n${failures.length} failed` : "All good");
process.exit(failures.length ? 1 : 0);
