// Tia, the Inbox and notes at the bottom never cover what's on the page (src/components/app/tiaRoom.tsx,
// docs/tia-everywhere.md, Room for Tia). scripts/tia-room-check.ts measures the real screens.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { BESIDE_MIN, besidePage, noteRoom, TIA_SIDE } from "../src/components/app/sheetDock.ts";

const APP = "src/components/app";
const css = readFileSync("src/app/globals.css", "utf8");
const win = { width: 1440, height: 900 };

test("her chat is a column only while the page keeps its room", () => {
  assert.equal(besidePage(TIA_SIDE + BESIDE_MIN), true, "exactly enough");
  assert.equal(besidePage(TIA_SIDE + BESIDE_MIN - 1), false);
  assert.equal(besidePage(948), true, "a 1024px window with the sidebar folded");
  assert.equal(besidePage(734), false, "a laptop with a sheet docked beside the page");
  assert.match(css, new RegExp(`--tia-side: ${TIA_SIDE}px`), "the page moves over by her own width");
});

test("the page ends where her box starts, whatever its height", () => {
  assert.match(css, /main:has\(\[data-tia-foot\]\) \{\s*padding-bottom: var\(--tia-foot/);
  assert.match(css, /main:has\(\[data-tia-side="beside"\]\) \{\s*padding-right: var\(--tia-side\)/);
});

test("a note clears what's at the foot, and nothing else moves it", () => {
  const box = { left: 520, right: 1120, top: 800, bottom: 884 };
  assert.equal(noteRoom([], win), 24);
  assert.equal(noteRoom([box], win), 108, "over Tia's box");
  assert.equal(noteRoom([box, { ...box, top: 700 }], win), 208, "over the taller of two");
  assert.equal(noteRoom([{ ...box, left: 1060, right: 1430 }], win), 24, "Tia's column is off to the side");
  assert.equal(noteRoom([{ left: 0, right: 0, top: 0, bottom: 0 }], win), 24, "a hidden box");
  assert.equal(noteRoom([{ ...box, top: 300, bottom: 360 }], win), 24, "a toolbar in the middle of the page");
});

test("only tiaRoom.tsx places Tia on the page, and what sticks to the foot is marked for notes", () => {
  for (const f of readdirSync(APP, { recursive: true }) as string[]) {
    if (!f.endsWith(".tsx")) continue;
    const code = readFileSync(join(APP, f), "utf8");
    if (f !== "tiaRoom.tsx") assert.doesNotMatch(code, /data-tia-(foot|side)=/, f);
    for (const tag of code.match(/<div[^>]*sticky bottom-4[^>]*>/g) ?? []) assert.match(tag, /data-foot=""/, f);
  }
});
