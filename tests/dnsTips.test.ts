// The records as each DNS provider asks for them, and the one thing people miss there.

import assert from "node:assert/strict";
import { test } from "node:test";
import { dnsTip, recordsFor } from "../src/lib/email/dnsTips.ts";
import { recordsText } from "../src/lib/email/domainWords.ts";
import type { DnsRecord } from "../src/lib/email/domains.ts";
import type { KnownHost } from "../src/lib/pages/siteWords.ts";

const rec = (type: DnsRecord["type"], name: string, value = "v", status: DnsRecord["status"] = "waiting"): DnsRecord => ({ key: name, type, name, value, status });
const at = (dnsKey: KnownHost | null, zone = "acme.co.uk") => ({ dnsKey, zone });
const RECORDS = [rec("CNAME", "abc._domainkey.mail.acme.co.uk"), rec("CNAME", "def._domainkey.mail.acme.co.uk"), rec("MX", "bounce.mail.acme.co.uk", "10 feedback-smtp.us-east-2.amazonses.com"), rec("TXT", "acme.co.uk", "v=spf1 ~all")];

test("a provider that adds the domain itself gets names without it", () => {
  for (const key of ["namecheap", "godaddy", "cloudflare"] as const)
    assert.deepEqual(
      recordsFor(RECORDS, at(key)).map((r) => r.name),
      ["abc._domainkey.mail", "def._domainkey.mail", "bounce.mail", "@"],
    );
  assert.equal(recordsFor([rec("TXT", "_dmarc.notacme.co.uk")], at("namecheap"))[0]!.name, "_dmarc.notacme.co.uk", "another domain's name isn't cut");
});

test("an unknown provider keeps the full names", () => {
  for (const dns of [null, undefined, at(null)]) assert.deepEqual(recordsFor(RECORDS, dns).map((r) => r.name), RECORDS.map((r) => r.name));
});

test("an MX record's priority has a place of its own, whoever the provider is", () => {
  const mx = recordsFor(RECORDS, null)[2]!;
  assert.deepEqual([mx.priority, mx.value], ["10", "feedback-smtp.us-east-2.amazonses.com"]);
  assert.equal(recordsFor([rec("TXT", "x.acme.co.uk", "10 not-an-mx")], null)[0]!.priority, undefined);
  assert.equal(recordsText([mx]), "MX\tbounce.mail.acme.co.uk\tfeedback-smtp.us-east-2.amazonses.com\t10");
});

test("Namecheap: where MX records go, and that it turns off the mail service there", () => {
  assert.match(dnsTip(RECORDS, at("namecheap")), /Mail Settings with Custom MX selected.*turns off the mail service/);
  assert.equal(dnsTip([rec("CNAME", "a")], at("namecheap")), "");
});

test("Cloudflare: a proxied CNAME is never found", () => {
  assert.match(dnsTip(RECORDS, at("cloudflare")), /DNS only on each CNAME record/);
  assert.match(dnsTip([rec("CNAME", "a")], at("cloudflare")), /DNS only on the CNAME record/);
});

test("no tip for records already found, or a provider with nothing to miss", () => {
  assert.equal(dnsTip(RECORDS.map((r) => ({ ...r, status: "verified" as const })), at("namecheap")), "");
  assert.equal(dnsTip(RECORDS.map((r) => ({ ...r, status: "verified" as const })), at("cloudflare")), "");
  assert.equal(dnsTip(RECORDS, at("godaddy")), "");
  assert.equal(dnsTip(RECORDS, null), "");
});
