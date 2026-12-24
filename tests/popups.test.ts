// One pop-up (CLAUDE.md, Rule: pop-ups for small asks). A single answer, a confirm or a message is the pop-up in
// Popup.tsx, through Dialogs.tsx; a setup is a page in the page panel (Wizard.tsx). This reads every screen's source and
// fails on one that dims the page, covers the window or calls itself a modal by itself. The side sheet, the ⌘K search
// and the full-screen editors are the only other places that may.
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { test } from "node:test";

const APP = "src/components/app";
/** What may cover the page, and why. */
const MAY = new Map([
  ["Popup.tsx", "the one pop-up"],
  ["Wizard.tsx", "the setup page itself"],
  ["Sheet.tsx", "one thing beside its list"],
  ["CommandBar.tsx", "search"],
  ["email/EmailBuilder.tsx", "a full-screen editor"],
  ["email/AiPanel.tsx", "three versions, full screen"],
]);

const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(p) ? [p] : [];
  });

/** Lines that draw a pop-up: file:line and why. */
export function popups(src: string, file = ""): string[] {
  return src.split("\n").flatMap((l, i) => {
    const why = /(^|\s)aria-modal=/.test(l)
      ? "is a modal"
      : /\bbg-scrim\b|background[^;]*--(color-)?scrim/.test(l)
        ? "dims the page"
        : /\bfixed\b[^"`]*\binset-0\b/.test(l) && /\b(items-center|justify-center|place-items-center)\b/.test(l)
          ? "floats a box over the page"
          : "";
    return why ? [`${file}:${i + 1} ${why}`] : [];
  });
}

test("no screen draws a pop-up of its own", () => {
  const found = files(APP).flatMap((p) => {
    const file = relative(APP, p);
    return MAY.has(file) ? [] : popups(readFileSync(p, "utf8"), file);
  });
  assert.deepEqual(found, [], "ask it with askText, askConfirm or tell (Dialogs.tsx), or set it up in a Wizard (Wizard.tsx)");
});

test("small asks open the pop-up, and only they do", () => {
  const uses = files(APP).filter((p) => /from "(\.\/|\.\.\/)+Popup"/.test(readFileSync(p, "utf8"))).map((p) => relative(APP, p));
  // Dialogs.tsx asks; Design from your own AI is a message with an address to copy.
  assert.deepEqual(uses.sort(), ["Dialogs.tsx", "forms/OwnAi.tsx"]);
  assert.doesNotMatch(readFileSync(join(APP, "Dialogs.tsx"), "utf8"), /<Wizard\b/);
});

// The Form Studio draws its own pages in plain TypeScript: every one goes through its openPage.
test("the form editor's setup is a page too", () => {
  const src = readFileSync(join(APP, "forms/studio/studio.ts"), "utf8");
  assert.equal(src.match(/"aria-modal"/g)?.length, 1, "only openPage makes one");
});

test("the check catches the pop-ups it replaced", () => {
  assert.equal(popups(`<div className="anim-fade fixed inset-0 z-[90] flex items-center justify-center bg-scrim p-4">`).length, 1);
  assert.equal(popups(`<div role="dialog" aria-modal="true" className="rounded-2xl">`).length, 1);
  assert.equal(popups(`<div className="fixed inset-0 grid place-items-center">`).length, 1);
  assert.equal(popups(`.dlg { position: fixed; inset: 0; background: var(--scrim); }`).length, 1);
  assert.equal(popups(`<button className="fixed inset-0 z-30 cursor-default" />`).length, 0, "a menu's click-away layer is fine");
});

// Every setup shows what's being made beside its question, as the customer's own (docs/brand.md, Setup pages).
test("a setup always has an image beside it", () => {
  const src = readFileSync(join(APP, "Wizard.tsx"), "utf8");
  assert.match(src, /const picture = stage \?\? <NamePicture \/>;/, "a page that passes no image gets their logo and name");
});

test("every drawn image wears the customer's logo and name", () => {
  const pictures = readFileSync(join(APP, "WizardPictures.tsx"), "utf8").split("\nexport function ").slice(1);
  const plain = pictures.filter((p) => !/useBrandLook\(|<Whose|<Brand/.test(p)).map((p) => p.slice(0, p.indexOf("(")));
  assert.ok(pictures.length > 8);
  assert.deepEqual(plain, ["HtmlPicture"], "HtmlPicture is their own email, already in their brand");
});
