// Loading and empty screens in a real browser (scripts/loading/entry.tsx): the blocks sit in the middle and lift in a
// wave, the page's own picture carries on where its code's left off, a small box holds one without spilling, a first
// screen's drawing moves with no hand on it, and everything stands still under reduced motion. Light and dark.
//   CHROMIUM_PATH=… node scripts/loading-check.ts   (SHOTS=dir saves screenshots)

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
const bundle = await build({ entryPoints: [`${root}scripts/loading/entry.tsx`], bundle: true, write: false, format: "esm", jsx: "automatic", alias: { "@": `${root}src` }, define: { "process.env.NODE_ENV": '"development"', "process.env": "{}" }, logLevel: "error" });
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

async function open(tag: string, query: string, opts: { width?: number; still?: boolean } = {}) {
  const page = await browser.newPage({ viewport: { width: opts.width ?? 1280, height: 800 }, deviceScaleFactor: shots ? 2 : 1, reducedMotion: opts.still ? "reduce" : "no-preference" });
  page.on("pageerror", (e) => check(false, `${tag}: no page errors (${e.message})`));
  await page.goto(`${base}/?${query}`);
  await page.locator("[role=status] svg, .drawing svg").first().waitFor();
  return { page, ok: (v: boolean, what: string) => check(v, `${tag}: ${what}`), shot: async () => void (shots && (await page.screenshot({ path: `${shots}/loading-${tag.replaceAll(" ", "-")}.png` }))) };
}
/** Where each block stands now: how far it's up, in the picture's units. */
const lifts = (page: pw.Page) => page.evaluate(() => [...document.querySelectorAll(".throbber g")].map((g) => new DOMMatrix(getComputedStyle(g).transform).m42));
const middle = (page: pw.Page) => page.evaluate(() => {
  const s = document.querySelector(".throbber svg")!.getBoundingClientRect(), m = document.querySelector("main")!.getBoundingClientRect();
  return { x: Math.abs(s.x + s.width / 2 - (m.x + m.width / 2)), y: s.y + s.height / 2, h: m.height, seen: Number(getComputedStyle(document.querySelector(".throbber")!).opacity) };
});

async function wave(tag: string, query: string, width?: number) {
  const { page, ok, shot } = await open(tag, query, { width });
  await page.waitForTimeout(500);
  const rounds: number[][] = [];
  for (let i = 0; i < 12; i++) rounds.push(await lifts(page)), await page.waitForTimeout(140);
  ok(rounds[0]!.length === 6 && rounds[0]!.every((_, b) => rounds.some((r) => r[b]! < -5)), "all six blocks lift");
  ok(rounds.some((r) => Math.max(...r) - Math.min(...r) > 5), "one after another, never all at once");
  const m = await middle(page);
  ok(m.x < 1 && m.y > m.h * 0.3 && m.y < m.h * 0.65 && m.seen === 1, "it's in the middle, in full view");
  await page.waitForFunction(() => [...document.querySelectorAll(".throbber g")].some((g) => new DOMMatrix(getComputedStyle(g).transform).m42 < -9));
  await shot();
  await page.close();
}

async function handover() {
  const { page, ok } = await open("handover", "at=handover");
  await page.waitForTimeout(500);
  const before = await middle(page);
  const lost = await page.evaluate(async () => {
    let low = 1;
    let last = -1;
    let jump = 0;
    const until = performance.now() + 900;
    while (performance.now() < until) {
      await new Promise(requestAnimationFrame);
      const t = document.querySelector(".throbber");
      if (!t) return { low: 0, jump: 99 };
      low = Math.min(low, Number(getComputedStyle(t).opacity));
      const up = -new DOMMatrix(getComputedStyle(t.querySelector("g")!).transform).m42;
      if (last >= 0) jump = Math.max(jump, Math.abs(up - last));
      last = up;
    }
    return { low, jump };
  });
  await page.getByRole("heading", { name: "Workflow" }).waitFor();
  const after = await middle(page);
  ok(lost.low === 1, "the picture never blinks as the page takes over");
  ok(lost.jump < 6, `the wave carries on (largest step ${lost.jump.toFixed(1)})`);
  ok(Math.abs(before.y - after.y) < 3, `it stays put (${Math.round(before.y)}, then ${Math.round(after.y)})`);
  await page.close();
}

async function panel() {
  const { page, ok } = await open("panel", "at=panel");
  const b = (await page.locator("#panel").boundingBox())!;
  ok(b.height <= 300 && (await page.evaluate(() => document.querySelector("#panel")!.scrollWidth <= document.querySelector("#panel")!.clientWidth)), "a small box holds it");
  await page.close();
}

/** What the drawing shows, to tell whether it moved. */
const drawn = (page: pw.Page) => page.locator(".drawing svg").first().evaluate((s) => s.innerHTML);
async function empty(tag: string, query: string) {
  const { page, ok, shot } = await open(tag, query);
  await page.waitForTimeout(800);
  const seen = new Set<string>();
  for (let i = 0; i < 16; i++) seen.add(await drawn(page)), await page.waitForTimeout(250);
  ok(seen.size > 3, `the drawing moves with no hand on it (${seen.size} of 16 looks differ)`);
  await shot();
  await page.close();
}

async function still() {
  const load = await open("still", "at=data", { still: true });
  await load.page.waitForTimeout(400);
  const a = await lifts(load.page);
  await load.page.waitForTimeout(500);
  load.ok(a.every((y) => y === 0) && String(a) === String(await lifts(load.page)) && (await middle(load.page)).seen === 1, "the blocks stand still, in view, under reduced motion");
  await load.page.close();
  const e = await open("still", "at=empty&hue=sage", { still: true });
  await e.page.waitForTimeout(800);
  const was = await drawn(e.page);
  await e.page.waitForTimeout(1500);
  e.ok(was === (await drawn(e.page)), "so does the drawing");
  await e.page.close();
}

await Promise.all([wave("code", "at=code"), wave("data", "at=data"), wave("dark", "at=data&hue=sage&dark=1"), wave("phone", "at=data", 390), wave("opening", "at=open"), handover(), panel(), empty("empty", "at=empty&hue=sage"), empty("empty dark", "at=empty&hue=sage&dark=1"), still()]);
await browser.close();
server.close();
if (failures.length) {
  console.error(`\n${failures.length} failed`);
  process.exit(1);
}
console.log("\nLoading and empty screens move.");
