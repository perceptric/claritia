// Black is the page's one main button (docs/brand.md, version 6), switches and checkboxes. The open sidebar link and a
// picked segment are white tiles, and the open tab is underlined, so nothing picked wears black.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const APP = fileURLToPath(new URL("../src/components/app", import.meta.url));
const files = readdirSync(APP, { recursive: true, encoding: "utf8" }).filter(
  (f) => f.endsWith(".tsx"),
);

// A class list picked by state: 'on ? "bg-brand font-medium text-on-brand"' and 'value === t ? "bg-brand …"' match;
// '"press bg-brand text-on-brand"' (a button) and 'variant === "primary" ? "bg-brand …"' don't.
// https://regex101.com/?regex=(on%7C%3D%3D%3D%5Cs*%5B%5Cw.%5D%2B)%5Cs*%5C%3F%5Cs*%22bg-brand%5Cb%5B%5E%22%5D*text-on-brand&testString=on%20%3F%20%22bg-brand%20text-on-brand%22
const PICKED = /(\bon|===\s*[\w.]+)\s*\?\s*"bg-brand\b[^"]*text-on-brand/;
/** Checks, which are on or off like a switch, and stay black. */
const CHECKS = new Set(["ui.tsx", "Welcome.tsx"]);

test("nothing picked wears black: open links, tabs, segments and filters", () => {
  const bad: string[] = [];
  for (const f of files)
    readFileSync(join(APP, f), "utf8")
      .split("\n")
      .forEach((line, i) => {
        if (!PICKED.test(line)) return;
        // The checkbox (18px or 20px, rounded) in these two files.
        if (CHECKS.has(f) && /size-\[18px\]|size-5/.test(line)) return;
        bad.push(`${f}:${i + 1}`);
      });
  assert.deepEqual(bad, []);
});

test("the sidebar's Create leaves black to the page", () => {
  const side = readFileSync(join(APP, "Sidebar.tsx"), "utf8");
  assert.doesNotMatch(side, /bg-brand\b/);
});
