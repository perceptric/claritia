// AI is shown as Tia, never a sparkle (docs/brand.md). The sparkle icon is left to one screen, Identity, where it stands
// for visits that came from other companies' AI.
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { test } from "node:test";

const root = new URL("../src/components/", import.meta.url);
const ELSEWHERE = ["Icons.tsx", "app/visitors/VisitorsView.tsx"];

test("no screen draws a sparkle for Tia", async () => {
  const files = (await readdir(root, { recursive: true })).filter((f) => /\.tsx?$/.test(f) && !ELSEWHERE.includes(f));
  const bad: string[] = [];
  for (const f of files) if (/\bSparkle\b|\bSPARK\b/.test(await readFile(new URL(f, root), "utf8"))) bad.push(f);
  assert.deepEqual(bad, []);
  assert.match(await readFile(new URL("app/Ai.tsx", root), "utf8"), /import \{ Tia, TiaAvatar \}/);
});

test("the ways to make a form come in one order, everywhere", async () => {
  const home = await readFile(new URL("app/forms/FormHome.tsx", root), "utf8");
  const labels = [...home.matchAll(/\{ id: "(?:ai|tia|import|template)", label: "([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(labels, ["Design from your own AI", "Create with Tia", "Import your existing forms", "Choose a template"]);
});
