// The email template gallery in a real browser (docs/email-templates-plan.md; scripts/email-templates/entry.tsx): the
// three suggested in New workflow, the gallery's search and menus, the preview, Use template with Tia's words and
// without them, an email step, the canvas's New email page, and phone widths.
//   node --conditions=react-server scripts/email-templates-check.ts
// SHOTS=<dir> saves screenshots; PHOTOS=<dir> serves the template photos from a folder instead of the website.

import { existsSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { build } from "esbuild";
import postcss from "postcss";
import tailwind from "@tailwindcss/postcss";
import pw from "playwright-core";
import type { Model } from "../src/lib/design/email/chat.ts";
import { emailTemplateBySlug } from "../src/lib/design/email/gallery/catalog.ts";
import { templateDoc } from "../src/lib/design/email/gallery/kit.ts";
import { rewriteTemplate } from "../src/lib/design/email/gallery/rewrite.ts";
import { slotsOf } from "../src/lib/design/email/gallery/words.ts";

const failures: string[] = [];
const check = (ok: boolean, what: string) => {
  if (!ok) failures.push(what);
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
};

const root = new URL("..", import.meta.url).pathname;
const globals = `${root}src/app/globals.css`;
const [bundle, css] = await Promise.all([
  build({ entryPoints: [`${root}scripts/email-templates/entry.tsx`], bundle: true, write: false, format: "esm", jsx: "automatic", logLevel: "error", define: { "process.env.NODE_ENV": '"production"', "process.env.__NEXT_IMAGE_OPTS": "{}" }, alias: { "server-only": `${root}scripts/email-canvas/empty.ts` }, tsconfig: `${root}tsconfig.json` }),
  postcss([tailwind()]).process(readFileSync(globals, "utf8"), { from: globals }).then((r) => r.css),
]);
const js = bundle.outputFiles[0]!.contents;
const page = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/app.css"><style>html,body,#root{height:100%;margin:0}</style></head><body class="bg-paper"><div id="root"></div><script>window.process={env:{}}</script><script type="module" src="/app.js"></script></body></html>`;

/** Tia's stand-in: she hands the sample's own words back, so everything made up in them must come out blank. */
const parrot = (slug: string): Model => async () => ({ content: [{ type: "tool_use", id: "x", name: "write_words", input: { subject: "Come and see it", preheader: "It's on the market today.", slots: slotsOf(templateDoc(emailTemplateBySlug(slug)!)).map((s) => ({ id: s.id, words: s.now })) } }], usage: {} }) as unknown as Awaited<ReturnType<Model>>;
let down = false;
const server = createServer(async (req, res) => {
  if (req.url?.startsWith("/app.css")) return void res.writeHead(200, { "content-type": "text/css" }).end(css);
  if (req.url?.startsWith("/app.js")) return void res.writeHead(200, { "content-type": "text/javascript" }).end(js);
  if (req.url?.startsWith("/api/email/template")) {
    let raw = "";
    for await (const c of req) raw += c;
    if (down) return void res.writeHead(502, { "content-type": "application/json" }).end(JSON.stringify({ error: "Something went wrong. Try again in a moment." }));
    const b = JSON.parse(raw) as { template: string; about: string };
    const r = await rewriteTemplate(parrot(b.template), emailTemplateBySlug(b.template)!, { brand: { name: "Fern Homes" }, about: b.about, forms: [] });
    return void setTimeout(() => res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(r)), 400);
  }
  res.writeHead(200, { "content-type": "text/html" }).end(page);
});
await new Promise<void>((r) => server.listen(0, r));
const base = `http://localhost:${(server.address() as { port: number }).port}/`;
const browser = await pw.chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/opt/pw-browsers/chromium" });
const { SHOTS: shots, PHOTOS: photos } = process.env;

type Call = { fn: string; body: Record<string, unknown> };
async function open(query: string, size: { width: number; height: number }) {
  const ctx = await browser.newContext({ viewport: size, reducedMotion: "reduce" });
  // Playwright can't serve files to a fully sandboxed frame, so on this page the previews keep their origin.
  await ctx.addInitScript(() => {
    const set = Element.prototype.setAttribute;
    Element.prototype.setAttribute = function (k: string, v: string) {
      set.call(this, k, k === "sandbox" && !v ? "allow-same-origin" : v);
    };
  });
  const p = await ctx.newPage();
  p.setDefaultTimeout(8000);
  p.on("pageerror", (e) => check(false, `no page errors (${query}: ${e.message})`));
  // Nothing leaves this machine: the photos come from the folder, fonts and the rest are left out. On the context, since
  // a sandboxed preview is a page of its own.
  await ctx.route(/^https:/, (r) => {
    const url = new URL(r.request().url());
    const file = `${photos}/${url.pathname.split("/").at(-1)}`;
    return photos && url.pathname.startsWith("/assets/email-photos/") && existsSync(file) ? r.fulfill({ body: readFileSync(file), contentType: "image/jpeg" }) : r.abort();
  });
  await p.goto(`${base}?${query}`);
  return p;
}
type P = Awaited<ReturnType<typeof open>>;
const shot = async (p: P, name: string) => {
  if (!shots) return;
  await p.waitForTimeout(900);
  await p.screenshot({ path: `${shots}/${name}.png` });
};
const callsOf = (p: P) => p.evaluate(() => (window as unknown as { calls: Call[] }).calls);
const cards = (p: P) => p.getByRole("button", { name: /^Preview / });
/** Nothing on the page is wider than it, and nothing is cut with "…". */
const fits = (p: P, sel: string) =>
  p.locator(sel).evaluate((d) => {
    const w = d.getBoundingClientRect();
    return [...d.querySelectorAll("button, input, textarea, h2, p, dd")].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.right > w.right + 1 || r.left < w.left - 1); }).map((e) => e.textContent || e.getAttribute("aria-label") || e.tagName);
  });
/** The setup page in use: the one under it is inert. */
const DIALOG = '[role="dialog"]:not([inert])';
const DESK = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };

async function workflows() {
  const p = await open("view=home", DESK);
  await p.getByRole("button", { name: /New workflow/ }).first().click();
  await cards(p).nth(2).waitFor();
  const names = await cards(p).evaluateAll((xs) => xs.map((x) => x.textContent));
  check(names.length === 3, `Send once shows three templates (${names.join(", ")})`);
  check(await p.getByRole("button", { name: "Start blank" }).isVisible(), "and Start blank");
  await shot(p, "send-once");
  await p.getByRole("button", { name: "See all" }).click();
  await p.getByText("112 templates", { exact: true }).waitFor();
  await shot(p, "gallery");
  await p.keyboard.press("Escape");
  await p.getByRole("button", { name: "Start blank" }).waitFor();
  check(true, "Back from the gallery goes to New workflow");
  await p.getByRole("button", { name: "See all" }).click();
  const far = cards(p).nth(60);
  await far.scrollIntoViewIfNeeded();
  const at = (await far.boundingBox())!.y;
  await far.click();
  await p.getByRole("button", { name: "Use template" }).waitFor();
  await p.getByRole("button", { name: "Back" }).last().click();
  await p.getByRole("button", { name: "Use template" }).waitFor({ state: "detached" });
  check(Math.abs((await far.boundingBox())!.y - at) < 2, "the list keeps its place under a preview");
  await p.getByLabel("Search email templates").fill("open house");
  check((await cards(p).count()) < 12 && (await cards(p).count()) > 0, "the search narrows the cards");
  await p.getByLabel("Search email templates").fill("zzzz");
  await p.getByText("No matches").waitFor();
  await p.getByRole("button", { name: "Clear" }).last().click();
  await p.getByRole("button", { name: "Industry" }).click();
  await p.getByRole("option", { name: /Real estate/i }).click();
  await p.keyboard.press("Escape");
  const n = await cards(p).count();
  check(n > 0 && n < 20, `the Industry menu narrows to ${n}`);
  check(await p.getByRole("dialog", { name: "Email templates" }).isVisible(), "Escape in a menu leaves the gallery open");
  await shot(p, "gallery-industry");
  await p.getByRole("button", { name: "Preview Just listed" }).or(cards(p)).first().click();
  await p.getByRole("button", { name: "Use template" }).waitFor();
  await shot(p, "preview");
  await p.getByRole("button", { name: "Dark" }).or(p.getByRole("radio", { name: "Dark" })).or(p.getByRole("tab", { name: "Dark" })).first().click();
  await p.getByRole("button", { name: "Phone" }).or(p.getByRole("radio", { name: "Phone" })).or(p.getByRole("tab", { name: "Phone" })).first().click();
  await shot(p, "preview-dark-phone");
  await p.keyboard.press("Escape");
  await p.getByLabel("Search email templates").waitFor();
  check((await cards(p).count()) === n, "Escape goes back to the same list");
  down = true;
  await cards(p).first().click();
  await p.getByRole("button", { name: "Use template" }).click();
  await p.getByRole("button", { name: "Use the sample words" }).waitFor();
  check(await p.getByRole("button", { name: "Try again" }).isVisible(), "when Tia can't write it, the person can try again or use the sample");
  check(!(await callsOf(p)).some((c) => c.fn === "email_draft_save"), "and no draft is left behind");
  await shot(p, "failed");
  down = false;
  await p.getByRole("button", { name: "Try again" }).click();
  await p.waitForFunction(() => (window as unknown as { calls: Call[] }).calls.some((c) => c.fn === "navigate"));
  const calls = await callsOf(p);
  const saved = calls.filter((c) => c.fn === "email_draft_save");
  check(saved.length === 1 && saved[0]!.body.p_subject === "Come and see it" && saved[0]!.body.p_id === null, "Use template makes one draft, with Tia's subject");
  check(/\[X\]|\[name\]|\[date\]|\[Your name\]/.test(JSON.stringify(saved[0]!.body.p_doc)), "what nobody gave is a blank to fill in");
  check(JSON.stringify(calls.at(-1)).includes("campaigns/dddddddd"), "and opens it");
}

async function step() {
  const p = await open("view=step", DESK);
  await p.locator('[data-node="m1"]').click();
  await p.getByRole("button", { name: "Templates", exact: true }).click();
  await p.getByText("112 templates", { exact: true }).waitFor();
  await cards(p).first().click();
  await p.getByRole("button", { name: "Use template" }).click();
  await p.locator(DIALOG).waitFor({ state: "detached" });
  await p.getByText("Come and see it").first().waitFor();
  check(true, "a template fills the email step");
  await shot(p, "step");
}

async function link() {
  const p = await open("view=home&id=templates/open-house&theme=dark", DESK);
  await p.getByRole("button", { name: "Use template" }).waitFor();
  check((await p.locator(DIALOG).getAttribute("aria-label")) !== "Email templates", "a template's address opens its preview");
  await shot(p, "dark");
  await p.getByRole("button", { name: "All templates" }).click();
  await p.getByText("112 templates", { exact: true }).waitFor();
  await shot(p, "dark-gallery");
  await p.keyboard.press("Escape");
  await p.locator(DIALOG).waitFor({ state: "detached" });
}

async function compose() {
  const p = await open("view=compose&industry=food", DESK);
  await cards(p).nth(2).waitFor();
  await shot(p, "compose");
  await cards(p).first().click();
  await p.getByRole("button", { name: "Use template" }).waitFor();
  check(true, "the canvas's New email page opens the same preview");
}

async function phone() {
  const p = await open("view=home", PHONE);
  await p.getByRole("button", { name: /New workflow/ }).first().click();
  await cards(p).first().waitFor();
  check((await fits(p, DIALOG)).length === 0, "New workflow fits a phone");
  await shot(p, "phone-send-once");
  await p.getByRole("button", { name: "See all" }).click();
  await p.getByText("112 templates", { exact: true }).waitFor();
  const wide = await fits(p, DIALOG);
  check(wide.length === 0, `the gallery fits a phone (${wide.join(", ")})`);
  await shot(p, "phone-gallery");
  await cards(p).first().click();
  await p.getByRole("button", { name: "Use template" }).waitFor();
  check((await fits(p, DIALOG)).length === 0, "the preview fits a phone");
  await shot(p, "phone-preview");
}

try {
  // `down` is shared, so the one that uses it runs first; the rest go side by side.
  await workflows();
  await Promise.all([step(), link(), compose(), phone()]);
} catch (e) {
  check(false, `the run finished (${(e as Error).message.slice(0, 600)})`);
} finally {
  await browser.close();
  server.close();
}
if (failures.length) process.exit(1);
console.log("all good");
