// One scale of text sizes in the app (docs/brand.md, version 6). It had 24 sizes, most within 1px of each other, so
// nothing led. Pictures of other things (a phone, an inbox, a customer's own page) draw at their own sizes.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const APP = fileURLToPath(new URL("../src/components/app", import.meta.url));
/** 11 is for round counters and code tags; 28 is a setup page's title, or the numbers over a table. */
const SCALE = new Set(["11", "12", "13", "14", "16", "18", "22", "28", "34"]);
/** Small pictures drawn in HTML, and the published landing page's own blocks. */
const PICTURES = new Set([
  "FlowDemo.tsx",
  "SharePieces.tsx",
  "WizardPictures.tsx",
  "campaigns/CampaignPage.tsx",
  "emails/campaign/Overview.tsx",
  "emails/canvas/FormatBar.tsx",
  "forms/SendEmail.tsx",
  "pages/render.tsx",
]);
/** What a picture may add: letters inside a 14px face or a drawn inbox row. */
const TINY = new Set(["9", "9.5", "10", "10.5"]);
const WHOLE_PICTURES = new Set([
  "FlowDemo.tsx",
  "WizardPictures.tsx",
  "pages/render.tsx",
]);

// "text-[13px]" and "@[520px]:text-[34px]" match (13, 34); "text-[var(--x)]" doesn't.
// https://regex101.com/?regex=text-%5C%5B(%5B%5Cd.%5D%2B)px%5C%5D&testString=text-%5B13px%5D%20text-%5Bvar(--x)%5D
const SIZE = /text-\[([\d.]+)px\]/g;

test("every text size in the app is on the scale", () => {
  const bad: string[] = [];
  for (const f of readdirSync(APP, { recursive: true, encoding: "utf8" })) {
    if (!f.endsWith(".tsx") || WHOLE_PICTURES.has(f)) continue;
    readFileSync(join(APP, f), "utf8")
      .split("\n")
      .forEach((line, i) => {
        for (const [, size] of line.matchAll(SIZE)) {
          if (SCALE.has(size!)) continue;
          if (PICTURES.has(f) && TINY.has(size!)) continue;
          bad.push(`${f}:${i + 1} ${size}px`);
        }
      });
  }
  assert.deepEqual(bad, []);
});
