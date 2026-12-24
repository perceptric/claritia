import assert from "node:assert/strict";
import { test } from "node:test";
import { sendingEmail } from "../src/lib/email/sendingNote.ts";

// The owners' emails about sending (src/lib/email/sendingNote.ts).
const info = { workspace: "Harbor & Pine", owners: ["ana@example.com"], domain: "mail.acme.com", until: "2026-12-25T10:00:00Z", records: [
  { key: "dkim1", type: "CNAME" as const, name: "a._domainkey.mail.acme.com", value: "a.dkim.amazonses.com", status: "waiting" as const },
  { key: "dmarc", type: "TXT" as const, name: "_dmarc.mail.acme.com", value: "v=DMARC1; p=none", status: "verified" as const },
] };

test("missing records: the day it stops and only the records still missing", () => {
  const m = sendingEmail("domain_failing", info, { base: "https://app.test/" });
  assert.match(m.text, /Friday, December 25/);
  assert.match(m.text, /a\.dkim\.amazonses\.com/);
  assert.doesNotMatch(m.text, /DMARC1/);
  assert.match(m.html, /https:\/\/app\.test\/emails\/domains/);
});

test("the month's limit: 80% warns, 100% says new ones are refused; names are escaped", () => {
  const near = sendingEmail("tx_limit", { ...info, sends: 8000, cap: 10_000 }, { base: "https://app.test", share: 80 });
  assert.equal(near.subject, "80% of your transactional emails are used");
  assert.match(near.html, /Harbor &amp; Pine has sent 8,000 of the 10,000/);
  assert.match(sendingEmail("tx_limit", { ...info, sends: 10_000 }, { base: "https://app.test", share: 100 }).text, /rejected until the 1st/);
  assert.match(sendingEmail("tx_paused", { ...info, reason: "Hard bounces reached 9 of 200 sent in 7 days" }, { base: "https://app.test" }).text, /^Hard bounces reached 9 of 200/);
});
