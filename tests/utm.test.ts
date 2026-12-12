// UTM tags on tracked links (docs/optimize-plan.md O1, src/lib/email/utm.ts): tags are added to http and https links
// only, a link with its own utm_* tags keeps them, the fragment and the rest of the query stay byte for byte, Only my
// domains leaves other sites alone, and anything odd from the database means no tags rather than a broken link.
import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanTag, hostIn, readLinkTags, TAG_MAX, tagLink, utmSlug, withUtm } from "../src/lib/email/utm.ts";

const tags = { source: "claritia", medium: "email", campaign: "spring-sale" };
const OURS = "utm_source=claritia&utm_medium=email&utm_campaign=spring-sale";
const LONG_NAME = "a".repeat(TAG_MAX + TAG_MAX);
const NOT_TEXT = 42;
const NOT_A_DOMAIN = 3;

test("tags go on plain links, after the query and before the fragment", () => {
  assert.equal(withUtm("https://acme.com/shop", tags), `https://acme.com/shop?${OURS}`);
  assert.equal(withUtm("https://acme.com/shop?id=4", tags), `https://acme.com/shop?id=4&${OURS}`);
  assert.equal(withUtm("https://acme.com/a#price", tags), `https://acme.com/a?${OURS}#price`);
  assert.equal(withUtm("https://acme.com/a?", tags), `https://acme.com/a?${OURS}`);
  assert.equal(withUtm("https://acme.com/a?q=%7Bx%7D&b=1", tags), `https://acme.com/a?q=%7Bx%7D&b=1&${OURS}`, "the site's own encoding stays");
});

test("the A/B version goes in utm_content, and values are encoded", () => {
  assert.equal(withUtm("https://acme.com", { ...tags, content: "b" }), `https://acme.com?${OURS}&utm_content=b`);
  assert.equal(withUtm("https://acme.com/x", { source: "news & more", medium: "email", campaign: "a" }), "https://acme.com/x?utm_source=news%20%26%20more&utm_medium=email&utm_campaign=a");
});

test("a link with its own utm tags keeps them and gets none of ours", () => {
  const own = "https://acme.com/x?utm_source=partner&ref=1";
  assert.equal(withUtm(own, tags), own);
  assert.equal(withUtm("https://acme.com/x?UTM_Medium=print", tags), "https://acme.com/x?UTM_Medium=print");
});

test("links that aren't web links, and addresses that don't parse, are left alone", () => {
  const odd = ["mailto:hi@acme.com", "tel:+15551234567", "not a link", "", "javascript:alert(1)"];
  assert.deepEqual(
    odd.map((url) => withUtm(url, tags)),
    odd,
  );
  assert.equal(withUtm("https://acme.com", null), "https://acme.com");
});

test("Only my domains tags the workspace's own sites and their subdomains", () => {
  const own = { ...tags, scope: "own" as const, own: ["acme.com", "*.shop.io"] };
  assert.ok(tagLink("https://acme.com/a", own).includes(OURS));
  assert.ok(tagLink("https://www.acme.com/a", own).includes(OURS));
  assert.ok(tagLink("https://eu.shop.io/a", own).includes(OURS));
  assert.equal(tagLink("https://notacme.com/a", own), "https://notacme.com/a");
  assert.equal(tagLink("https://news.example.org/story", own), "https://news.example.org/story");
  assert.ok(tagLink("https://news.example.org/story", { ...own, scope: "all" }).includes(OURS));
  assert.equal(hostIn("ACME.com.", ["acme.com"]), true);
  assert.equal(hostIn("acme.com", []), false);
  assert.equal(hostIn("www.acme.co.uk", ["mail.acme.co.uk"]), true, "a sending subdomain makes the whole site the workspace's");
  assert.equal(hostIn("co.uk", ["mail.acme.co.uk"]), false);
});

test("names become tag values; typed values are cleaned", () => {
  assert.equal(utmSlug("Spring Sale — 20% off!"), "spring-sale-20-off");
  assert.equal(utmSlug("Café Ölmühle"), "cafe-olmuhle");
  assert.equal(utmSlug("   "), "");
  assert.equal(utmSlug(LONG_NAME).length, TAG_MAX);
  assert.equal(cleanTag("  news\nletter ", "x"), "news letter");
  assert.equal(cleanTag("", "claritia"), "claritia");
  assert.equal(cleanTag(NOT_TEXT, "email"), "email");
});

test("the database's answer: off, broken or partial means no tags", () => {
  assert.equal(readLinkTags(null), null);
  assert.equal(readLinkTags("x"), null);
  assert.equal(readLinkTags({ source: "", medium: "email" }), null);
  assert.deepEqual(readLinkTags({ source: "claritia", medium: "email", campaign: "Spring Sale", content: "b", scope: "own", own: ["acme.com", NOT_A_DOMAIN, ""] }), {
    source: "claritia",
    medium: "email",
    campaign: "spring-sale",
    content: "b",
    scope: "own",
    own: ["acme.com"],
  });
  assert.equal(readLinkTags({ source: "s", medium: "m", campaign: "" })?.campaign, "email");
  assert.equal(readLinkTags({ source: "s", medium: "m", scope: "weird" })?.scope, "all");
});
