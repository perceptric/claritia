// List checks (docs/optimize-plan.md O2, src/lib/email/check.ts, src/lib/emails/deadDomains.ts): known misspellings are
// fixed and nothing else is; DNS answers become domain statuses, with a null MX and an A-record fallback; and the flaky
// cases the reliability rule asks for: a timeout, a failing server or a slow import never makes an address Invalid.
import assert from "node:assert/strict";
import { test } from "node:test";
import { checkDomain, checkDomains, typoFix, verdict, type DnsLookup, type MxRecord } from "../src/lib/email/check.ts";
import { dropDeadDomains } from "../src/lib/emails/deadDomains.ts";
import { cleanPeople } from "../src/lib/emails/people.ts";

const dnsError = (code: string) => Object.assign(new Error(code), { code });
const MAIL_PRIORITY = 10;
const SLOW_MS = 200;
const SHORT_BUDGET_MS = 20;
const DEAD_IN_IMPORT = 3;

/** A stand-in DNS: each domain's MX, A and AAAA answers, or an error code. */
type Zone = { mx?: MxRecord[] | string; a?: string[] | string; aaaa?: string[] | string; slow?: boolean };
function fakeDns(zones: Record<string, Zone>, asked: string[] = []): DnsLookup {
  const answer = async <T>(d: string, v: T[] | string | undefined): Promise<T[]> => {
    asked.push(d);
    if (zones[d]?.slow) await new Promise((r) => setTimeout(r, SLOW_MS));
    if (!(d in zones)) throw dnsError("ENOTFOUND");
    if (v === undefined) throw dnsError("ENODATA");
    if (typeof v === "string") throw dnsError(v);
    return v;
  };
  return { mx: (d) => answer(d, zones[d]?.mx), a: (d) => answer(d, zones[d]?.a), aaaa: (d) => answer(d, zones[d]?.aaaa) };
}

const zones: Record<string, Zone> = {
  "acme.com": { mx: [{ exchange: "mx.acme.com", priority: MAIL_PRIORITY }] },
  "nomx.io": { a: ["192.0.2.1"] },
  "v6only.io": { aaaa: ["2001:db8::1"] },
  "parked.io": {},
  "nullmx.io": { mx: [{ exchange: "", priority: 0 }] },
  "dotmx.io": { mx: [{ exchange: ".", priority: 0 }] },
  "timeout.io": { mx: "ETIMEOUT" },
  "servfail.io": { mx: "ESERVFAIL" },
  "half.io": { a: "ETIMEOUT" },
  "slow.io": { mx: [{ exchange: "mx.slow.io", priority: MAIL_PRIORITY }], slow: true },
};

test("known misspellings of the big providers are fixed, and nothing else", () => {
  assert.equal(typoFix("ana@gmial.com"), "ana@gmail.com");
  assert.equal(typoFix("Ben@HOTMIAL.com"), "Ben@hotmail.com");
  assert.equal(typoFix("cy@yahoo.con"), "cy@yahoo.com");
  assert.equal(typoFix("dee@gmail.com"), null);
  assert.equal(typoFix("eve@gmai1.com"), null, "only names on the fixed list change");
  assert.equal(typoFix("not an email"), null);
});

test("DNS answers: MX, null MX, the A and AAAA fallback, no mail and no domain", async () => {
  const dns = fakeDns(zones);
  const status = async (d: string) => checkDomain(d, dns);
  assert.equal(await status("acme.com"), "ok");
  assert.equal(await status("nomx.io"), "ok", "no MX, but mail goes to the A record (RFC 5321 5.1)");
  assert.equal(await status("v6only.io"), "ok");
  assert.equal(await status("parked.io"), "no_mail");
  assert.equal(await status("nullmx.io"), "null_mx");
  assert.equal(await status("dotmx.io"), "null_mx");
  assert.equal(await status("gone.example"), "no_domain");
});

test("a timeout or a failing server is unknown, never Invalid", async () => {
  const dns = fakeDns(zones);
  assert.equal(await checkDomain("timeout.io", dns), "unknown");
  assert.equal(await checkDomain("servfail.io", dns), "unknown");
  assert.equal(await checkDomain("half.io", dns), "unknown", "one fallback lookup timing out is no answer");
  assert.equal(verdict("ana@timeout.io", "unknown", false), null, "the person keeps the check they had");
});

test("verdicts: dead domains are Invalid (misspellings say so), shared inboxes Risky, the rest Valid", () => {
  assert.deepEqual(verdict("ana@acme.com", "ok", false), { check: "valid", reason: "ok" });
  assert.deepEqual(verdict("info@acme.com", "ok", true), { check: "risky", reason: "shared_inbox" });
  assert.deepEqual(verdict("ana@parked.io", "no_mail", false), { check: "invalid", reason: "no_mail" });
  assert.deepEqual(verdict("ana@nullmx.io", "null_mx", true), { check: "invalid", reason: "null_mx" });
  assert.deepEqual(verdict("ana@gmial.com", "no_domain", false), { check: "invalid", reason: "typo" });
});

test("each domain is looked up once, and known answers aren't looked up at all", async () => {
  const asked: string[] = [];
  const dns = fakeDns(zones, asked);
  const r = await checkDomains(["acme.com", "ACME.com", "parked.io", "nomx.io"], dns, new Map([["nomx.io", "ok"]]));
  assert.deepEqual(Object.fromEntries(r), { "acme.com": "ok", "parked.io": "no_mail", "nomx.io": "ok" });
  assert.equal(asked.filter((d) => d === "acme.com").length, 1);
  assert.equal(asked.includes("nomx.io"), false);
});

test("imports: misspellings fixed and counted", () => {
  const r = cleanPeople([{ email: "ana@gmial.com" }, { email: "ben@acme.com" }, { email: "ana@gmail.com" }]);
  assert.deepEqual(
    r.rows.map((x) => x.email_clean),
    ["ana@gmail.com", "ben@acme.com"],
  );
  assert.equal(r.fixed, 1);
  assert.equal(r.skipped, 1, "the fixed address is the same person as the one typed right");
});

test("imports drop dead domains, keep the rest, and save new answers", async () => {
  const saved: unknown[] = [];
  const rpc = async (fn: string, args: Record<string, unknown>) => {
    if (fn === "email_domains_save") saved.push(args.p_rows);
    return { data: fn === "email_domains_known" ? [{ domain: "acme.com", status: "ok" }] : 1, error: null };
  };
  const rows = ["a@acme.com", "b@parked.io", "c@nullmx.io", "d@timeout.io", "e@gone.example"].map((email_clean) => ({ email_clean }));
  const r = await dropDeadDomains(rpc, rows, { dns: fakeDns(zones) });
  assert.deepEqual(
    r.rows.map((x) => x.email_clean),
    ["a@acme.com", "d@timeout.io"],
  );
  assert.equal(r.dead, DEAD_IN_IMPORT);
  assert.deepEqual(saved, [
    [
      { domain: "parked.io", status: "no_mail" },
      { domain: "nullmx.io", status: "null_mx" },
      { domain: "gone.example", status: "no_domain" },
    ],
  ]);
});

test("an import that runs out of time, or whose database call fails, keeps everyone", async () => {
  const rows = ["a@slow.io", "b@parked.io"].map((email_clean) => ({ email_clean }));
  const ok = async () => ({ data: [], error: null });
  const late = await dropDeadDomains(ok, rows, { dns: fakeDns(zones), budgetMs: SHORT_BUDGET_MS });
  assert.deepEqual([late.rows.length, late.dead], [rows.length, 0]);
  const broken = async () => {
    throw new Error("database down");
  };
  const down = await dropDeadDomains(broken, rows, { dns: fakeDns(zones) });
  assert.deepEqual([down.rows.length, down.dead], [rows.length, 0]);
});
