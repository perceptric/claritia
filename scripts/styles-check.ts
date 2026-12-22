// Every form style (docs/form-templates.md, Styles) on a real form as visitors load it, on a phone and on a wide page:
// words read on what's behind them, a focused field shows, everything stays inside the form, what's tapped is big
// enough, the form is on plain white, and no two styles look alike. Then one form of each kind (gallery/kinds.ts), whose
// layout every style has to hold. Run: node scripts/styles-check.ts, or SHARD=1/4 for a quarter of the forms.
import { createServer } from "node:http";
import { chromium } from "playwright-core";
import { TEMPLATES } from "../src/lib/forms/gallery/catalog.ts";
import { kindOf, TEMPLATE_KINDS } from "../src/lib/forms/gallery/kinds.ts";
import { THEMES } from "../src/lib/forms/gallery/themes.ts";
import type { FormField, FormTemplate } from "../src/lib/forms/gallery/types.ts";
import { formEmbedCode } from "../src/lib/share/embed.ts";
import { styleCssById } from "../src/lib/studio/styleCss.ts";
import { templateDraft } from "../src/lib/studio/templatePage.ts";
import { buildExtras, buildForms } from "./build-forms.mts";

let failed = 0;
const check = (ok: boolean, what: string) => {
  if (!ok) failed++;
  console.log(`${ok ? "ok" : "FAIL"} ${what}`);
};

// One of every kind of question the templates ask, all required, so each style draws them all.
const kinds = new Map<string, FormField>();
for (const f of TEMPLATES.flatMap((t) => t.schema.pages.flatMap((p) => p.fields))) if (!kinds.has(f.kind) && !f.show && f.kind !== "hidden") kinds.set(f.kind, { ...f, key: f.kind, half: false, required: true, ...(f.kind === "calc" ? { formula: "20 * 2" } : {}), ...(f.kind === "payment" ? { amount: 40, from: undefined } : {}) });
const every: FormTemplate = { ...TEMPLATES[0]!, schema: { ...TEMPLATES[0]!.schema, title: "Join the spring workshop", intro: "Two hours, small group.", submit: "Save my spot", pages: [{ title: "All", fields: [{ key: "first", kind: "short_text", label: "First name", help: "As it is on your ticket.", half: true, required: true }, { key: "last", kind: "short_text", label: "Last name", half: true }, ...kinds.values()] }] } } as FormTemplate;

const x1 = await buildExtras();
const js = await buildForms(x1);
// The form with every question first, then the first template of each kind.
const [part, parts] = (process.env.SHARD ?? "1/1").split("/").map(Number) as [number, number];
const forms = [{ name: "every question", form: every }, ...TEMPLATE_KINDS.map((k) => ({ name: k.label, form: TEMPLATES.find((t) => kindOf(t) === k.id && !t.schema.cover)! }))].filter((_, i) => i % parts === part - 1);
const drafts = forms.flatMap((x) => THEMES.map((t) => templateDraft(x.form, styleCssById(t.id))));
const formId = (i: number) => `${String(i).padStart(8, "0")}-0000-4000-8000-000000000000`;
let base = "";
const server = createServer((req, res) => {
  const u = req.url ?? "";
  const json = (b: unknown) => res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(b));
  if (u.startsWith("/forms/")) return void res.writeHead(200, { "content-type": "text/javascript" }).end(u.includes("x1") ? x1 : js);
  const m = /^\/api\/forms\/(\d{8})-/.exec(u);
  if (m) return void json({ id: formId(Number(m[1])), version: 1, status: "live", body: drafts[Number(m[1])], logo_url: null });
  if (u.startsWith("/api/")) return void json({});
  const [at, from, to] = (/form=(\d+)&from=(\d+)&to=(\d+)/.exec(u) ?? [0, 0, 0, THEMES.length]).slice(1).map(Number) as [number, number, number];
  res.writeHead(200, { "content-type": "text/html" }).end(`<!doctype html><body style="margin:0;background:#ddd">${THEMES.slice(from, to).map((t, i) => `<section id="${t.id}" style="margin-bottom:20px">${formEmbedCode(base, formId(at * THEMES.length + from + i), { mode: "inline" })}</section>`).join("")}</body>`);
});
await new Promise<void>((r) => server.listen(0, r));
base = `http://localhost:${(server.address() as { port: number }).port}`;
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/opt/pw-browsers/chromium" });

type Faults = { read: string[]; out: string[]; small: string[]; page: string; print: string };
/** What's wrong with one style's form, read from the page itself. */
const faults = (id: string): Faults => {
  const root = document.querySelector(`#${id} claritia-form`)!.shadowRoot!;
  const page = root.querySelector<HTMLElement>(".page")!;
  const rgb = (c: string) => {
    const m = c.match(/[\d.]+/g)?.map(Number) ?? [0, 0, 0, 0];
    const s = c.startsWith("color(") ? 255 : 1;
    return [m[0]! * s, m[1]! * s, m[2]! * s, m[3] ?? 1] as const;
  };
  const lum = (c: readonly number[]) => [0.2126, 0.7152, 0.0722].reduce((n, w, i) => n + w * ((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))(c[i]! / 255), 0);
  const behind = (el: Element | null): readonly number[] => {
    for (let e = el; e; e = e.parentElement) {
      const b = rgb(getComputedStyle(e).backgroundColor);
      if (b[3] > 0.99) return b;
    }
    return [255, 255, 255, 1];
  };
  const shows = (e: Element) => {
    const r = e.getBoundingClientRect();
    return r.width > 1 && r.height > 1 && getComputedStyle(e).visibility !== "hidden";
  };
  const read: string[] = [];
  const words = document.createTreeWalker(page, NodeFilter.SHOW_TEXT);
  for (let n = words.nextNode(); n; n = words.nextNode()) {
    const el = n.parentElement!;
    // Stars are marks beside a number that's read aloud; the asterisk repeats what the field says of itself.
    if (!n.textContent!.trim() || /^(STYLE|SCRIPT|OPTION)$/.test(el.tagName) || !shows(el) || el.closest(".rs,.rq,[aria-hidden=true]")) continue;
    const cs = getComputedStyle(el);
    const a = lum(rgb(cs.color));
    const b = lum(behind(el));
    const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    const size = parseFloat(cs.fontSize);
    if (ratio < (size >= 24 || (size >= 18.66 && Number(cs.fontWeight) >= 700) ? 3 : 4.5)) read.push(`"${n.textContent!.trim().slice(0, 24)}" ${ratio.toFixed(2)}`);
  }
  const edge = page.getBoundingClientRect();
  const all = [...page.querySelectorAll<HTMLElement>("*")].filter(shows);
  const name = (e: Element) => `${e.tagName.toLowerCase()}.${String(e.className).split(" ").join(".")}`;
  const out = all.filter((e) => !e.closest(".gd,.gw,.xs,[aria-hidden=true]") && (e.getBoundingClientRect().right > edge.right + 1 || e.getBoundingClientRect().left < edge.left - 1)).map(name);
  // A field whose question is its frame (Midnight): a tap anywhere in the frame reaches it.
  const framed = (e: HTMLElement) => { const q = e.closest<HTMLElement>(".q,.fl")!; return getComputedStyle(e).borderWidth === "0px" && getComputedStyle(q).borderWidth !== "0px" ? q : e; };
  const small = [...page.querySelectorAll<HTMLElement>(".choice,.btn,.btn-secondary,.cl-pick,input.field,textarea.field,.pl,.bt,.mv,.xf button,.xt [type=checkbox]")].filter((e) => shows(e) && Math.round((e.matches(".field,.cl-pick") ? framed(e) : e).getBoundingClientRect().height) < 44).map((e) => `${name(e)} ${Math.round(e.getBoundingClientRect().height)}px`);
  // How the main parts look, to tell styles apart.
  const part = (sel: string, props: string[]) => { const e = page.querySelector(sel); return e ? props.map((p) => getComputedStyle(e).getPropertyValue(p)).join() : ""; };
  const print = [part("h1", ["font-family", "font-style"]), part(".field", ["background-color", "border-style", "border-width", "border-radius", "box-shadow", "clip-path", "border-image-source"]), part(".choice", ["background-color", "border-style", "border-radius", "display", "clip-path"]), part(".btn", ["border-radius", "box-shadow", "width"])].join("|");
  return { read, out: [...new Set(out)], small: [...new Set(small)], page: getComputedStyle(page).backgroundColor, print };
};
/** The lines and fills on what has the focus, and on the question around it, to see that focusing shows. */
const lines = (id: string) => {
  const root = document.querySelector(`#${id} claritia-form`)!.shadowRoot!;
  const el = root.querySelector<HTMLElement>("input.field")!;
  return [el, el.closest(".q")!].map((e) => ((c) => [c.borderColor, c.borderStyle, c.borderWidth, c.boxShadow, c.outline, c.backgroundColor, c.borderImageSource, c.filter].join())(getComputedStyle(e))).join("|");
};

const prints = new Map<string, string>();
const HALF = Math.ceil(THEMES.length / 2);
for (const [at, { name: kind, form }] of forms.entries())
await Promise.all(
  [320, form === every ? 760 : 1000].flatMap((width) =>
    [0, HALF].map(async (from) => {
      const to = Math.min(from + HALF, THEMES.length);
      const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: "reduce" });
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.goto(`${base}/?form=${at}&from=${from}&to=${to}`);
      await page.waitForFunction((n) => [...document.querySelectorAll("claritia-form")].filter((f) => f.shadowRoot?.querySelector(".page .btn")).length === n, to - from, { timeout: 60_000 });
      await page.evaluate(() => document.fonts.ready);
      // One answer picked in each question, so picked and not picked are both read.
      await page.evaluate(() => {
        for (const f of document.querySelectorAll("claritia-form")) {
          const asked = new Set<string>();
          for (const x of f.shadowRoot!.querySelectorAll<HTMLInputElement>(".choice input,.rn input")) if (!asked.has(x.name)) asked.add(x.name), x.click();
        }
        (document.activeElement as HTMLElement | null)?.blur();
      });
      await page.waitForTimeout(400);
      for (const t of THEMES.slice(from, to)) {
        const f = await page.evaluate(faults, t.id);
        check(!f.read.length && !f.out.length && !f.small.length && f.page === "rgb(255, 255, 255)", `${t.name}, ${kind} at ${width}px: reads, fits, is easy to tap and sits on white${f.read.length ? ` · hard to read: ${f.read.slice(0, 6).join(", ")}` : ""}${f.out.length ? ` · sticks out: ${f.out.slice(0, 6).join(", ")}` : ""}${f.small.length ? ` · small: ${f.small.slice(0, 6).join(", ")}` : ""}${f.page === "rgb(255, 255, 255)" ? "" : ` · on ${f.page}`}`);
        if (width === 320 || form !== every) continue;
        prints.set(t.name, f.print);
        const before = await page.evaluate(lines, t.id);
        await page.locator(`#${t.id} claritia-form input.field`).first().focus();
        const after = await page.evaluate(lines, t.id);
        check(before !== after, `${t.name}: a focused field shows`);
      }
      check(!errors.length, `no errors at ${width}px (${errors.join("; ")})`);
      await page.close();
    }),
  ),
);
const twins = [...prints].filter(([n, p]) => [...prints].some(([m, q]) => m !== n && q === p)).map(([n]) => n);
if (forms.some((x) => x.form === every)) check(prints.size === THEMES.length && !twins.length, `all ${THEMES.length} styles look different${twins.length ? ` (alike: ${twins.join(", ")})` : ""}`);

await browser.close();
server.close();
console.log(failed ? `${failed} failed` : "All good");
process.exit(failed ? 1 : 0);
