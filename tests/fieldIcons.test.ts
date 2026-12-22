// Every field's heading shows an icon that fits its words (src/components/app/fieldIcons.tsx, docs/brand.md). This
// reads the headings written in the screens and the ones the app catalog asks for, and fails on a word with no icon.
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

const APP = "src/components/app";
const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : p.endsWith(".tsx") ? [p] : [];
  });

/** The words fieldIcons.tsx knows, from its source: the tests can't load a component. */
const known = [...readFileSync(join(APP, "fieldIcons.tsx"), "utf8").matchAll(/^ {2}\["([^"]+)", \w+\],$/gm)].map((m) => m[1]!);
const hasIcon = (label: string) => {
  const words = ` ${label.toLowerCase().replace(/[^a-z0-9-]+/g, " ").trim()} `;
  return known.some((w) => words.includes(` ${w} `));
};

test("every field heading in the app has an icon of its own", () => {
  assert.ok(known.length > 80);
  // <Field label="…">, <FieldName …>…</FieldName>, and the workflow panel's <Row name="…"> and <Group name="…">.
  const HEADING = /<Field label="([^"]+)"|<FieldName(?: className="[^"]*")?>([^<{]+)<\/FieldName>|<(?:Row|Group) name="([^"]+)"/g;
  const found = files(APP).flatMap((p) => [...readFileSync(p, "utf8").matchAll(HEADING)].map((m) => (m[1] ?? m[2] ?? m[3])!));
  assert.ok(found.length > 80, `${found.length} headings read`);
  assert.deepEqual([...new Set(found)].filter((l) => !hasIcon(l)), [], "add its word to FIELDS in fieldIcons.tsx");
});

test("what an app asks for when it connects has an icon too", () => {
  const src = readFileSync("src/lib/sources/catalog.ts", "utf8");
  const asked = [...src.matchAll(/\{ key: "[^"]+", label: "([^"]+)"|secretLabel: "([^"]+)"|\bkey\("([^"]+)"\)/g)].map((m) => (m[1] ?? m[2] ?? m[3])!);
  assert.ok(asked.length > 30, `${asked.length} asked`);
  assert.deepEqual([...new Set(asked)].filter((l) => !hasIcon(l)), []);
});

test("words match whole", () => {
  assert.ok(hasIcon("Region (us or eu)"));
  assert.ok(!hasIcon("Tomorrow"), '"to" is not in "Tomorrow"');
});
