// A form in Tia's chat (docs/tia-data-plan.md Part 4) in a real browser, with the made-up server of the chat check
// (scripts/chat-work/entry.tsx): asking to add a person draws it filled in, a wrong email says so and keeps what was
// typed, sending posts the values and shows what was saved, and Cancel takes it away. Light, dark and phone.
//   CHROMIUM_PATH=… node scripts/tia-form-check.ts   (SHOTS=dir saves screenshots)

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

type Call = { body: { submit?: string; cancel?: string; values?: Record<string, unknown> } };
async function run(tag: string, query: string, width: number, height: number) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: shots ? 2 : 1 });
  page.on("pageerror", (e) => check(false, `${tag}: no page errors (${e.message})`));
  const ok = (v: boolean, what: string) => check(v, `${tag}: ${what}`);
  const shot = async (name: string) => void (shots && (await page.waitForTimeout(300), await page.screenshot({ path: `${shots}/tia-form-${tag}-${name}.png` })));
  const sent = () => page.evaluate(() => (window as unknown as { calls: Call[] }).calls.filter((c) => c.body.submit || c.body.cancel).map((c) => c.body));
  await page.goto(`${base}/?${query}`);
  const box = page.getByRole("textbox", { name: "Ask Tia" });
  const ask = async (words: string) => (await box.fill(words), await box.press("Enter"));
  const form = page.getByRole("form", { name: "Add contact" });
  const shows = (l: pw.Locator) => l.first().waitFor({ timeout: 3000 }).then(() => true, () => false);

  await ask("Add a person called Ana");
  ok(await shows(form), "the form shows under the reply");
  ok((await form.getByLabel("First name").inputValue()) === "Ana", "what Tia was told is filled in");
  ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll("form[aria-label='Add contact'] *")].every((el) => el.getBoundingClientRect().right <= innerWidth)), "nothing spills out");
  ok(await form.getByText("Mar 31, 2027").count() === 1, "a date shows its year");
  const [head, field0] = [(await form.getByRole("heading").boundingBox())!, (await box.boundingBox())!];
  ok(head.y > 60 && head.y < field0.y, "it opens at its title");
  await shot("open");
  await form.getByLabel("Email").fill("ana@");
  await form.getByRole("button", { name: "Add contact" }).click();
  ok(await shows(page.getByText("Email: Enter a valid email.")), "a wrong email says what to do");
  const [note, field] = [(await page.getByText("Email: Enter a valid email.").boundingBox())!, (await box.boundingBox())!];
  ok(note.y + note.height < field.y, "the error isn't behind the box");
  await shot("error");
  ok((await sent()).length === 0, "nothing is sent until it fits");
  await form.getByLabel("Email").fill("ana@acme.com");
  await form.getByRole("button", { name: "Plan" }).click();
  await page.getByRole("option", { name: "Pro" }).click();
  await form.getByRole("checkbox").click();
  await shot("filled");
  await form.getByRole("button", { name: "Add contact" }).click();
  ok(await shows(page.getByText("Added Ana (ana@acme.com).")), "what was saved is said");
  const body = (await sent())[0];
  ok(body?.submit === "f" && body.values?.email === "ana@acme.com" && body.values["f.plan"] === "pro" && body.values["f.renews"] === "2027-03-31" && body.values.consent === "yes", "every value goes, in its type");
  ok((await form.count()) === 0, "the form is gone once sent");
  await ask("Add a person again");
  await shows(form);
  await form.getByRole("button", { name: "Cancel" }).click();
  ok(await shows(page.getByText("Nothing was changed.")), "Cancel takes it away");
  await page.close();
}
await Promise.all([run("light", "", 1280, 900), run("dark", "dark=1", 1280, 900), run("phone", "", 390, 844)]);
await browser.close();
server.close();
console.log(failures.length ? `${failures.length} failed` : "All good");
process.exit(failures.length ? 1 : 0);
