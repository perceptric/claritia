// Draws the icons emails use (src/lib/design/email/gallery/icons.ts) as PNG pictures in public/email/icons, because
// Gmail and Outlook show no SVG. Run after adding one: node scripts/email-icons.mjs
import { mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import { ICON_PATHS } from "../src/lib/design/email/gallery/icons.ts";

const { chromium } = createRequire(import.meta.url)("playwright");
const SIZE = 48;
const out = new URL("../public/email/icons/", import.meta.url).pathname;
await mkdir(out, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: SIZE, height: SIZE }, deviceScaleFactor: 2 });
for (const [name, d] of Object.entries(ICON_PATHS)) {
  await page.setContent(`<body style="margin:0"><svg xmlns="http://www.w3.org/2000/svg" style="display:block" width="${SIZE}" height="${SIZE}" viewBox="0 0 24 24" fill="none" stroke="#1f2733" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${d}</svg></body>`);
  await page.screenshot({ path: `${out}${name}.png`, omitBackground: true });
}
await browser.close();
console.log(`${Object.keys(ICON_PATHS).length} icons in public/email/icons`);
