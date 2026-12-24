// Landing pages on your own site, the screens' pure parts (docs/landing-sites-plan.md section 4): what the list's
// "Live on" column says and shows, long addresses cut short with the host kept, addresses cleaned to host and path,
// the link domain's words and steps, and the code a path or an embed uses.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ADDRESS_MAX,
  apexOf,
  bareAddress,
  cleanAddress,
  dnsName,
  domainSteps,
  domainWords,
  embedSnippet,
  htmlSource,
  liveOn,
  pathOf,
  pathProblem,
  pathSnippet,
  readTarget,
  shortAddress,
  wayOf,
} from "../src/lib/pages/siteWords.ts";

const APP = "app.tryclaritia.com";

test("a draft is Not published, wherever it was scheduled", () => {
  assert.deepEqual(liveOn({ status: "draft", slug: "spring", target: "domain", target_url: "go.acme.com/spring" }, APP), { icon: "none", text: "Not published", full: "", href: "" });
});

test("each place shows its icon and address", () => {
  const live = (target: string, target_url: string | null) => liveOn({ status: "live", slug: "spring", target, target_url }, APP);
  assert.deepEqual(live("domain", "go.acme.com/webinar"), { icon: "globe", text: "go.acme.com/webinar", full: "go.acme.com/webinar", href: "https://go.acme.com/webinar" });
  assert.equal(live("path", "acme.com/audit").icon, "link");
  assert.equal(live("wordpress", "acme.com/partners").text, "acme.com/partners on WordPress");
  assert.equal(live("shopify", "shop.acme.com/pages/gifts").icon, "shopify");
  assert.equal(live("shopify", "shop.acme.com/pages/gifts").text, "shop.acme.com/pages/gifts on Shopify");
  assert.equal(live("embed", "acme.com/pricing").text, "Embedded on acme.com/pricing");
  assert.equal(live("embed", "acme.com/pricing").icon, "code");
  assert.equal(live("embed", null).text, "Embedded");
  assert.equal(live("embed", null).href, `https://${APP}/l/spring`, "an embed without its page opens the Claritia link");
});

test("Claritia's own link, or a place without its address yet, shows /l/<slug>", () => {
  const own = { icon: "claritia", text: `${APP}/l/spring`, full: `${APP}/l/spring`, href: `https://${APP}/l/spring` };
  assert.deepEqual(liveOn({ status: "live", slug: "spring" }, APP), own);
  assert.deepEqual(liveOn({ status: "live", slug: "spring", target: "claritia", target_url: null }, APP), own);
  assert.deepEqual(liveOn({ status: "live", slug: "spring", target: "wordpress", target_url: "" }, APP), own);
  assert.equal(readTarget("ftp"), "claritia", "an unknown target reads as Claritia's link");
});

test("long addresses keep the host and the end, with the full text kept for hover", () => {
  assert.equal(shortAddress("acme.com/spring"), "acme.com/spring");
  const long = "shop.acme.com/pages/a-very-long-holiday-gift-guide-for-everyone";
  const short = shortAddress(long);
  assert.equal(short.length, ADDRESS_MAX);
  assert.ok(short.startsWith("shop.acme.com/…"), short);
  assert.ok(short.endsWith("for-everyone"), short);
  const hostOnly = shortAddress("a-really-long-subdomain-name-for-pages.acme-holdings-example.com/x");
  assert.equal(hostOnly.length, ADDRESS_MAX);
  assert.ok(hostOnly.endsWith("…"));
  const w = liveOn({ status: "live", slug: "g", target: "shopify", target_url: long }, APP);
  assert.equal(w.full, `${long} on Shopify`);
  assert.ok(w.text.length < w.full.length);
});

test("addresses are cleaned to host and path", () => {
  assert.equal(cleanAddress("https://Acme.com/Spring/"), "acme.com/Spring");
  assert.equal(cleanAddress("acme.com"), "acme.com");
  assert.equal(cleanAddress("acme.com/spring?utm=x"), "acme.com/spring");
  assert.equal(cleanAddress("not an address"), "");
  assert.equal(cleanAddress("localhost/x"), "");
  assert.equal(bareAddress("https://go.acme.com/webinar/"), "go.acme.com/webinar");
  assert.equal(pathOf("acme.com/spring/sale"), "/spring/sale");
  assert.equal(pathOf("acme.com"), "");
  assert.equal(pathProblem("acme.com/spring"), "");
  assert.notEqual(pathProblem("acme.com"), "", "a path on your site needs a path");
  assert.notEqual(pathProblem(""), "");
});

test("the Publish choice a saved place opens on", () => {
  assert.equal(wayOf("claritia"), "domain");
  assert.equal(wayOf("domain"), "domain");
  assert.equal(wayOf("shopify"), "builder");
  assert.equal(wayOf("wordpress"), "builder");
  assert.equal(wayOf("embed"), "embed");
});

test("the link domain's words, record and steps", () => {
  assert.deepEqual(domainWords("active"), { label: "Connected", tone: "green" });
  assert.deepEqual(domainWords("failed"), { label: "Not configured", tone: "red" });
  assert.deepEqual(domainWords("odd"), { label: "Waiting", tone: "amber" });
  assert.equal(dnsName("go.acme.com"), "go");
  assert.equal(apexOf("go.acme.com"), "acme.com");
  const steps = domainSteps({ hostname: "go.acme.com", status: "pending", dns_ok: true, cert_ok: false });
  assert.deepEqual(steps.map((s) => s.done), [true, false, false]);
  assert.equal(steps[2]!.label, "Pages published at go.acme.com");
});

test("the code for a path and an embed points at the page's plain copy", () => {
  const src = htmlSource("https://app.tryclaritia.com", "spring");
  assert.equal(src, "https://app.tryclaritia.com/l/spring/html");
  (["cloudflare", "vercel", "netlify", "nextjs"] as const).forEach((host) => assert.ok(pathSnippet(host, "acme.com/spring", src).includes(src), host));
  assert.ok(pathSnippet("cloudflare", "acme.com/spring", src).includes("acme.com/spring*"));
  assert.ok(pathSnippet("vercel", "acme.com/spring", src).includes('"source": "/spring"'));
  assert.ok(pathSnippet("netlify", "acme.com/spring", src).includes("/spring  "));
  const embed = embedSnippet("https://app.tryclaritia.com", "spring");
  assert.ok(embed.includes('data-claritia-page="spring"'));
  assert.ok(embed.includes("https://app.tryclaritia.com/pages/embed.js"));
});
