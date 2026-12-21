// Putting the Visitors tag on a site (src/lib/visitors/install.ts). A wrong guess sends Tia to the wrong tool, and a tag
// added twice counts every visit twice, so these check the builder guess, the routes and that adding is idempotent.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  doneText,
  siteFace,
  addToHead,
  demoGuess,
  detect,
  hasTag,
  PLATFORMS,
  routesFor,
  samplePage,
  tagFor,
  type Platform,
} from "../src/lib/visitors/install.ts";

const ALL = Object.keys(PLATFORMS) as Platform[];

test("every builder's sample page is named as that builder, with or without Tag Manager", () => {
  for (const p of ALL) {
    assert.deepEqual(
      detect(samplePage(p, null)),
      { platform: p, gtm: null },
      p,
    );
    assert.deepEqual(
      detect(samplePage(p, "GTM-AB12CD")),
      { platform: p, gtm: "GTM-AB12CD" },
      p,
    );
  }
});

test("a Shopify store built on Next.js is still Shopify, and a GTM-looking word without Tag Manager isn't a container", () => {
  const html = `<head><script src="/_next/static/a.js"></script><script src="https://cdn.shopify.com/x.js"></script></head><p>GTM-ABCDE</p>`;
  assert.deepEqual(detect(html), { platform: "shopify", gtm: null });
});

test("routes: the builder's own way first, Tag Manager as the spare, and builders without an API only through Tag Manager", () => {
  assert.deepEqual(routesFor("webflow", null), ["webflow"]);
  assert.deepEqual(routesFor("webflow", "GTM-AAAA1"), ["webflow", "gtm"]);
  assert.deepEqual(routesFor("nextjs", null), ["github"]);
  assert.deepEqual(routesFor("html", null), ["github"]);
  assert.deepEqual(routesFor("framer", null), []);
  assert.deepEqual(routesFor("wix", "GTM-AAAA1"), ["gtm"]);
  assert.deepEqual(routesFor("squarespace", null), []);
});

test("the tag goes in once, before </head>, and a second add changes nothing", () => {
  const page =
    "<html>\n  <head>\n    <title>Acme</title>\n  </head>\n  <body></body>\n</html>";
  const once = addToHead(page, "acme.com");
  assert.equal(once.changed, true);
  assert.ok(
    once.html.indexOf(tagFor("acme.com")) < once.html.indexOf("</head>"),
  );
  assert.ok(hasTag(once.html, "acme.com"));
  const twice = addToHead(once.html, "acme.com");
  assert.equal(twice.changed, false);
  assert.equal(twice.html, once.html);
  assert.equal(addToHead("<body>no head</body>", "acme.com").changed, false);
});

test("the check only passes for this site's key", () => {
  const html = `<head>${tagFor("acme.com")}</head>`;
  assert.equal(hasTag(html, "acme.com"), true);
  assert.equal(hasTag(html, "acmexcom"), false);
  assert.equal(hasTag(html, "other.com"), false);
  assert.equal(
    hasTag(
      `<head><script src="/other.js" data-site="acme.com"></script></head>`,
      "acme.com",
    ),
    false,
  );
});

test("the demo guess is steady for a domain and always a known builder", () => {
  for (const d of ["acme.com", "northwind.io", "a.co", "brightline.co"]) {
    const g = demoGuess(d);
    assert.deepEqual(demoGuess(d), g);
    assert.ok(ALL.includes(g.platform));
    assert.ok(g.gtm === null || /^GTM-[A-Z0-9]{4,10}$/.test(g.gtm));
  }
});

test("Tia reports each planned step in the past tense once it's done", () => {
  assert.equal(doneText("Open a pull request for you to merge"), "Opened a pull request");
  assert.equal(doneText("Add the tag to app/layout.tsx"), "Added the tag to app/layout.tsx");
  assert.equal(doneText("Publish Acme"), "Published Acme");
  assert.equal(doneText("Leave checkout untouched"), "Left checkout untouched");
  assert.equal(doneText("Turn it on with your site key"), "Turned it on with your site key");
  assert.equal(doneText("Connected to GitHub"), "Connected to GitHub");
});

test("the site's name and icon come from its home page, as full https addresses", () => {
  const page = `<html><head><title>Acme | Run your books</title>
    <link rel="icon" href="/favicon.ico"><link rel="icon" type="image/svg+xml" href="/brand/mark.svg?v=2">
    <meta property="og:site_name" content="Acme &amp; Co"></head>`;
  assert.deepEqual(siteFace(page, "https://acme.com/"), { name: "Acme & Co", icon: "https://acme.com/brand/mark.svg?v=2" });
  // The touch icon wins; the title gives the name when there's no og:site_name.
  assert.deepEqual(
    siteFace(`<title>Fernway — Plan trips</title><link href="https://cdn.fernway.io/t.png" rel="apple-touch-icon">`, "https://fernway.io/"),
    { name: "Fernway", icon: "https://cdn.fernway.io/t.png" },
  );
  // No icon named: the site's favicon. Never an http address.
  assert.deepEqual(siteFace(`<title>Plain</title><link rel="icon" href="http://plain.dev/i.png">`, "https://plain.dev/"), { name: "Plain", icon: "https://plain.dev/favicon.ico" });
  assert.deepEqual(siteFace("", "https://empty.dev/"), { name: "", icon: "https://empty.dev/favicon.ico" });
});
