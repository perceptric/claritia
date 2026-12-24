// The app never asks in question form: "Which domain?" reads as rude, "Enter your domain" doesn't (CLAUDE.md, Rule:
// minimal copy). This reads the words in the screens and fails on one that ends in a question mark.
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

const APP = "src/components/app";
const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(p) ? [p] : [];
  });

/** Questions that aren't Claritia's: things a person asks Tia, and the starter questions of the forms they build. */
const THEIRS = new Set([
  "Rank this month's top posts",
  "Explain why a post failed",
  "List comments that need my reply",
  "Compare networks by sign-ups",
  "Rank accounts by posting volume",
  "Show who has access to my accounts",
  "Summarize my last email's performance",
  "Summarize my last campaign's performance",
  "Rank my forms by submissions this month",
  "Summarize this campaign's performance",
  "How we can help",
  "Rate your experience",
  "How likely are you to recommend us?",
  "Rate each of the following",
  "Select a time",
  "Select your dates",
  "Attendees",
  "Questions?",
]);

// Quoted words, a template or a line of a screen's text that starts with a capital and ends in "?". Matches "Delete it?",
// not "/api/blog?" or `x?.y`. https://regex101.com/?regex=%22(%5BA-Z%5D%5B%5E%22%5Cn%5D*%3F%5C%3F)%22&testString=%22Delete%20it%3F%22
const ASKS = [/"([A-Z][^"\n]*?\?)"/g, /`([A-Z][^`\n]*?\?)`/g, />\s*([A-Z][^<>{}=;]*?\?)\s*</g];
const COMMENT = /^\s*(\/\/|\*|\/\*).*$/gm;
const questions = (src: string) => ASKS.flatMap((re) => [...src.replace(COMMENT, "").matchAll(re)].map((m) => m[1]!.trim()));

test("no title, heading, placeholder or confirm in the app is a question", () => {
  const found = files(APP).flatMap((p) => questions(readFileSync(p, "utf8")).filter((q) => !THEIRS.has(q)).map((q) => `${p}: ${q}`));
  assert.deepEqual(found, [], 'write it as an action or a noun: "Enter your domain", "Delete Order receipt"');
});

test("the check sees each way a question is written", () => {
  assert.deepEqual(questions('title="Which domain?"'), ["Which domain?"]);
  assert.deepEqual(questions("askConfirm(`Delete ${x.name}?`)"), ["Delete ${x.name}?"]);
  assert.deepEqual(questions("<h2>\n  Where to?\n</h2>"), ["Where to?"]);
  assert.deepEqual(questions('// "Which domain?"\nfetch(`/api/blog?id=1`)'), []);
});

// Claritia's own emails to its customers follow the same rule.
test("no getting-started email asks a question in its subject or titles", () => {
  const src = readFileSync("src/lib/tips/mail.ts", "utf8");
  const found = src.split("\n").filter((l) => /^\s*(subject|title|preheader|kicker|sub):.*\?["`]/.test(l));
  assert.deepEqual(found, [], "name it or say what to do");
});
