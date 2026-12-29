// A customer's page or stylesheet is anyone's text: reading it must never hold the web server (src/lib/brand/quick.ts,
// src/lib/inTime.ts). The rules it finds are the same ones as before.
import assert from "node:assert/strict";
import { test } from "node:test";
import { quickFrom } from "../src/lib/brand/fetchSite.ts";
import { cssRules } from "../src/lib/brand/quick.ts";
import { inTime } from "../src/lib/inTime.ts";

/** The processor time it took, so a busy machine doesn't fail these. */
const ms = (run: () => unknown) => {
  const t = process.cpuUsage();
  run();
  const { user, system } = process.cpuUsage(t);
  return (user + system) / 1000;
};
const BIG = 2_000_000;

test("a big stylesheet with no braces, or comments that never close, is read at once", () => {
  for (const css of ["a".repeat(BIG), "/*".repeat(BIG / 2), "a{".repeat(BIG / 2), "}".repeat(BIG), "{".repeat(BIG)]) assert.ok(ms(() => cssRules(css)) < 1000, css.slice(0, 4));
});

test("the same rules as the pattern it replaced, on 20,000 odd stylesheets", () => {
  const old = (css: string) => {
    const out: { sel: string; body: string }[] = [];
    for (const m of css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const sel = m[1]!.trim();
      if (!sel || sel.startsWith("@font-face") || /^@(keyframes|-webkit-keyframes)/.test(sel) || /^\d+%$|^(from|to)$/.test(sel)) continue;
      out.push({ sel, body: m[2]! });
    }
    return out;
  };
  const bits = ["{", "}", "{", "}", " ", "a", ".b,c", "color:red;", "/*", "*/", "/", "*", "@media x", "@font-face", "@keyframes k", "from", "50%", "\n"];
  let seed = 7;
  const next = () => (seed = (seed * 48271) % 2147483647);
  for (let i = 0; i < 20_000; i++) {
    const css = Array.from({ length: next() % 24 }, () => bits[next() % bits.length]).join("");
    assert.deepEqual(cssRules(css), old(css), JSON.stringify(css));
  }
});

test("work that takes too long is stopped, inside one pattern too, and quick work's answer comes back", () => {
  assert.equal(inTime(() => 7, 1000), 7);
  assert.throws(() => inTime(() => { throw new TypeError("mine"); }, 1000), { name: "TypeError", message: "mine" });
  const t = ms(() => assert.equal(inTime(() => "<style>".repeat(300_000).match(/<style[^>]*>([\s\S]*?)<\/style>/gi), 300), null));
  assert.ok(t < 1500, `${t} ms`);
});

test("a page made to be slow is given up on, not waited for", () => {
  const page = (html: string) => ({ pages: [{ url: "https://acme.com/", html }], sheets: [] });
  for (const bit of ["<style>", "<", "<link", "<img"]) {
    const html = bit.repeat(Math.floor(BIG / bit.length));
    assert.ok(ms(() => assert.deepEqual(quickFrom(page(html)).found, [])) < 4000, bit);
  }
  assert.equal(quickFrom(page("<html><style>button{background:#e11d48;color:#fff}</style><body>Hi</body></html>")).tokens.buttonBg, "#e11d48");
});
