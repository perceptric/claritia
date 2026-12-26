// Landing pages › Publishing (docs/landing-sites-plan.md section 9): the registrar lookup's reading of RDAP, the DNS
// page it links to, the developer's email, the green bar's address and which sheet an old address opens.

import assert from "node:assert/strict";
import { test } from "node:test";
import { devAddress, developerEmail, escapeHtml, readPlatform, readTopic } from "../src/lib/pages/developerEmail.ts";
import { dnsPage, lookupRegistrar, readRdap, registeredDomain, registrarLabel } from "../src/lib/pages/registrar.ts";
import { liveAt, openingOf, typedHost } from "../src/lib/pages/siteWords.ts";

const OK = 200;
const NOT_FOUND = 404;
const NOT_TEXT = 42;

const rdap = (fn: string, ns: string[] = []) => ({
  objectClassName: "domain",
  entities: [
    { roles: ["registrant"], vcardArray: ["vcard", [["fn", {}, "text", "Someone"]]] },
    { roles: ["registrar"], vcardArray: ["vcard", [["version", {}, "text", "4.0"], ["fn", {}, "text", fn]]] },
  ],
  nameservers: ns.map((ldhName) => ({ ldhName })),
});

test("a typed domain is cleaned to its host, and its registered domain found", () => {
  assert.equal(typedHost("HTTPS://Go.Acme.com/spring?x=1"), "go.acme.com");
  assert.equal(typedHost("go.acme.com."), "go.acme.com");
  assert.equal(typedHost("acme"), "");
  assert.equal(typedHost("a b.com"), "");
  assert.equal(registeredDomain("go.acme.com"), "acme.com");
  assert.equal(registeredDomain("go.acme.co.uk"), "acme.co.uk");
  assert.equal(registeredDomain("nope"), "");
});

test("the registrar is read from the registrar entity, by the name people know", () => {
  const r = readRdap(rdap("GoDaddy.com, LLC"), "acme.com");
  assert.deepEqual(r, { name: "GoDaddy", zone: "acme.com", key: "godaddy", dnsKey: "godaddy", dnsUrl: "https://dcc.godaddy.com/control/portfolio/acme.com/settings?tab=dns" });
  assert.equal(readRdap(rdap("NameCheap, Inc."), "acme.com")?.dnsUrl, "https://ap.www.namecheap.com/domains/domaincontrolpanel/acme.com/advancedns");
  assert.equal(readRdap(rdap("Cloudflare, Inc."), "acme.com")?.dnsUrl, "https://dash.cloudflare.com/");
  assert.equal(registrarLabel("Gandi SAS"), "Gandi");
  assert.equal(registrarLabel("MarkMonitor Inc."), "MarkMonitor");
  assert.equal(readRdap({ entities: [] }, "acme.com"), null);
  assert.equal(readRdap("not json", "acme.com"), null);
});

test("the DNS page follows the name servers, and unknown ones give no link", () => {
  const onCloudflare = readRdap(rdap("GoDaddy.com, LLC", ["ADA.NS.CLOUDFLARE.COM", "bob.ns.cloudflare.com"]), "acme.com");
  assert.equal(onCloudflare?.name, "GoDaddy");
  assert.equal(onCloudflare?.dnsKey, "cloudflare");
  assert.equal(onCloudflare?.dnsUrl, "https://dash.cloudflare.com/");
  const elsewhere = readRdap(rdap("GoDaddy.com, LLC", ["ns-1.awsdns-00.com"]), "acme.com");
  assert.equal(elsewhere?.dnsKey, null);
  assert.equal(elsewhere?.dnsUrl, null);
  const ownServers = readRdap(rdap("GoDaddy.com, LLC", ["ns01.domaincontrol.com"]), "acme.com");
  assert.equal(ownServers?.dnsKey, "godaddy");
  const unknown = readRdap(rdap("Some Registrar Ltd"), "acme.com");
  assert.deepEqual(unknown, { name: "Some Registrar", zone: "acme.com", key: null, dnsKey: null, dnsUrl: null });
  assert.equal(dnsPage(null, "acme.com"), null);
  assert.equal(dnsPage("wix", "acme.com"), null);
});

test("the lookup asks rdap.org for the registered domain and fails quietly", async () => {
  const asked: string[] = [];
  const ok = (async (url: string) => {
    asked.push(url);
    return new Response(JSON.stringify(rdap("GoDaddy.com, LLC")), { status: OK });
  }) as unknown as typeof fetch;
  assert.equal((await lookupRegistrar("go.acme.com", ok))?.name, "GoDaddy");
  assert.deepEqual(asked, ["https://rdap.org/domain/acme.com"]);
  const missing = (async () => new Response("", { status: NOT_FOUND })) as unknown as typeof fetch;
  assert.equal(await lookupRegistrar("go.acme.com", missing), null);
  const down = (async () => {
    throw new Error("timed out");
  }) as unknown as typeof fetch;
  assert.equal(await lookupRegistrar("go.acme.com", down), null);
  const garbled = (async () => new Response("<html>", { status: OK })) as unknown as typeof fetch;
  assert.equal(await lookupRegistrar("go.acme.com", garbled), null);
  assert.equal(await lookupRegistrar("not a domain", ok), null);
});

test("the developer's email for a website carries the four path codes and the embed code", () => {
  const m = developerEmail({ topic: "site", team: "Acme", from: "ana@acme.com", origin: "https://app.tryclaritia.com", slug: "spring", platform: "webflow" });
  assert.ok(m.subject.includes("Acme"));
  ["Cloudflare", "Vercel", "Netlify", "Next.js", "Embed code"].forEach((label) => assert.ok(m.text.includes(`${label}:`), label));
  assert.ok(m.text.includes("https://app.tryclaritia.com/l/spring/html"));
  assert.ok(m.text.includes('data-claritia-page="spring"'));
  assert.ok(m.text.includes("The site runs on Webflow."));
  assert.ok(m.html.includes("&lt;div data-claritia-page=&quot;spring&quot;&gt;"), "code is escaped in the HTML");
  assert.ok(!m.html.includes("<script"), "no live script in the HTML");
});

test("the developer's email for a domain carries the one DNS record", () => {
  const m = developerEmail({ topic: "domain", team: "Acme", from: "ana@acme.com", origin: "https://app.tryclaritia.com", slug: "x", domain: { hostname: "go.acme.com", target: "app.tryclaritia.com" } });
  assert.ok(m.subject.includes("go.acme.com"));
  ["Type: CNAME", "Name: go", "Value: app.tryclaritia.com"].forEach((line) => assert.ok(m.text.includes(line), line));
  assert.ok(!m.text.includes("Cloudflare:"));
});

test("names from the team are escaped in the email's HTML", () => {
  const m = developerEmail({ topic: "site", team: "<b>Acme</b>", from: "ana@acme.com", origin: "https://app.tryclaritia.com", slug: "s" });
  assert.ok(!m.html.includes("<b>Acme"));
  assert.equal(escapeHtml(`<a href="x">'&`), "&lt;a href=&quot;x&quot;&gt;&#39;&amp;");
});

test("the developer route's inputs are read with care", () => {
  assert.equal(devAddress(" Dev@Acme.com "), "dev@acme.com");
  assert.equal(devAddress("dev@acme"), "");
  assert.equal(devAddress(NOT_TEXT), "");
  assert.equal(readTopic("domain"), "domain");
  assert.equal(readTopic("anything"), "site");
  assert.equal(readPlatform("framer"), "framer");
  assert.equal(readPlatform("myspace"), "");
});

test("the green bar shows the custom domain when it works, else the newest live page's address", () => {
  const pages = [
    { status: "draft", slug: "new", target: "claritia", target_url: null },
    { status: "live", slug: "spring", target: "path", target_url: "acme.com/spring" },
    { status: "live", slug: "old", target: "claritia", target_url: null },
  ];
  assert.equal(liveAt(pages, "app.tryclaritia.com", null), "acme.com/spring");
  assert.equal(liveAt(pages, "app.tryclaritia.com", "go.acme.com"), "go.acme.com");
  assert.equal(liveAt([pages[2]!], "app.tryclaritia.com", null), "app.tryclaritia.com/l/old");
  assert.equal(liveAt([pages[0]!], "app.tryclaritia.com", "go.acme.com"), "", "nothing published hides the bar");
});

test("old and new addresses open the right sheet", () => {
  assert.deepEqual(openingOf("domain", null), { sheet: "domain", step: "pick" });
  assert.deepEqual(openingOf("builders", null), { sheet: "integration", step: "pick" });
  assert.deepEqual(openingOf("integration", null), { sheet: "integration", step: "pick" });
  assert.deepEqual(openingOf("path", null), { sheet: "integration", step: "developer" });
  assert.deepEqual(openingOf("builders", "shopify"), { sheet: "integration", step: "shopify" });
  assert.deepEqual(openingOf(null, "wordpress"), { sheet: "integration", step: "wordpress" });
  assert.deepEqual(openingOf("claritia", null), { sheet: null, step: "pick" });
  assert.deepEqual(openingOf(null, "evil"), { sheet: null, step: "pick" });
});
