// How well Tia writes emails, as a score and as pictures (docs/email-skills.md). Each brief in email-writer/briefs.ts
// goes to her as a person would type it, and score.ts marks what comes back out of 100.
//   ANTHROPIC_API_KEY=... node --conditions=react-server scripts/email-writer-check.ts [brief …]
//   node --conditions=react-server scripts/email-writer-check.ts --samples     (hand-written ones, no key, no cost)
// PHOTOS=<the website's assets/email-photos> uses the photos from there. OUT=<folder> says where the emails, their pictures and score.json go. A full run is 10 emails and costs about $1 (check).

import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pw from "playwright-core";
import { composeEmail, readComposeSpec } from "../src/lib/design/email/compose.ts";
import { compileEmail } from "../src/lib/design/email/compile.ts";
import { runEmailChat } from "../src/lib/design/email/chat.ts";
import { readEmailDoc } from "../src/lib/design/email/doc.ts";
import { emailTokens } from "../src/lib/design/email/look.ts";
import { readSystem } from "../src/lib/design/model.ts";
import { claudeChat } from "../src/lib/forms/claude.ts";
import { costOf } from "../src/lib/ai/cache.ts";
import { BRIEFS, type Brief } from "./email-writer/briefs.ts";
import { SAMPLES } from "./email-writer/samples.ts";
import { scoreEmail, shapeOf, type Written } from "./email-writer/score.ts";

const args = process.argv.slice(2);
const samples = args.includes("--samples");
const only = args.filter((a) => !a.startsWith("--"));
const out = process.env.OUT ?? join(tmpdir(), "email-writer");
mkdirSync(out, { recursive: true });
const model = samples ? null : claudeChat();
if (!samples && !model) {
  console.log("Set ANTHROPIC_API_KEY to let Tia write, or pass --samples to check the parts and the score.");
  process.exit(1);
}

const START = readEmailDoc({ sections: [{ id: "s", columns: [{ id: "c", blocks: [{ id: "f", type: "footer" }] }] }] });
async function write(b: Brief): Promise<Written & { cost: number }> {
  if (samples) {
    const spec = readComposeSpec(SAMPLES[b.id]);
    if ("error" in spec) throw new Error(spec.error);
    return { doc: composeEmail(spec), subject: SAMPLES[b.id]!.subject, cost: 0 };
  }
  const tokens = emailTokens(b.brand.tokens);
  const r = await runEmailChat(model!, `Write a new email. It's about: ${b.ask}`, { doc: START, system: readSystem({}, tokens), tokens, subject: "", brand: { name: b.brand.name, brief: b.about }, history: [], confirmed: true });
  return { doc: r.doc, subject: r.subject, cost: costOf("claude-sonnet-5-5", r.usage) };
}

const briefs = BRIEFS.filter((b) => (!only.length || only.includes(b.id)) && (!samples || SAMPLES[b.id]));
const done = await Promise.all(
  briefs.map(async (b) => {
    try {
      const w = await write(b);
      const tokens = emailTokens(b.brand.tokens);
      const html = compileEmail(readSystem({}, tokens), w.doc, { tokens, brandName: b.brand.name, fontUrl: tokens.fontUrl }).html.replace(/\{\{company_address\}\}/g, b.brand.address);
      writeFileSync(join(out, `${b.id}.html`), html);
      return { b, w, ...scoreEmail(w, b) };
    } catch (e) {
      return { b, w: null, score: 0, checks: [{ name: "Wrote an email", ok: false, why: (e as Error).message }] };
    }
  }),
);

const browser = await pw.chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/opt/pw-browsers/chromium" });
for (const width of [640, 390])
  await Promise.all(
    done.filter((d) => d.w).map(async (d) => {
      const page = await browser.newPage({ viewport: { width, height: 900 } });
      if (process.env.PHOTOS)
        await page.route(/\/assets\/email-photos\//, (r) => {
          const path = join(process.env.PHOTOS!, r.request().url().split("/").pop()!);
          return existsSync(path) ? r.fulfill({ path }) : r.abort();
        });
      await page.goto(`file://${join(out, `${d.b.id}.html`)}`, { waitUntil: "load", timeout: 20_000 }).catch(() => {});
      await page.screenshot({ path: join(out, `${d.b.id}-${width === 640 ? "desk" : "phone"}.png`), fullPage: true });
      await page.close();
    }),
  );
await browser.close();

for (const d of done) {
  console.log(`${String(d.score).padStart(3)}  ${d.b.id}${d.w ? `  "${d.w.subject}"` : ""}`);
  for (const c of d.checks) if (!c.ok) console.log(`       ${c.name}: ${c.why}`);
}
const shapes = new Set(done.flatMap((d) => (d.w ? [shapeOf(d.w.doc).join()] : [])));
const average = Math.round(done.reduce((n, d) => n + d.score, 0) / Math.max(1, done.length));
const cost = done.reduce((n, d) => n + (d.w?.cost ?? 0), 0);
console.log(`\nAverage ${average} of 100, ${shapes.size} different layouts in ${done.length} emails${cost ? `, $${cost.toFixed(2)}` : ""}. Saved in ${out}`);
writeFileSync(join(out, "score.json"), JSON.stringify({ average, layouts: shapes.size, cost, emails: done.map((d) => ({ id: d.b.id, score: d.score, subject: d.w?.subject, checks: d.checks })) }, null, 2));
process.exit(average >= 80 ? 0 : 1);
