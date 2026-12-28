import assert from "node:assert/strict";
import { test } from "node:test";
import { checkError, domainTags, missingLine, recordsText, removeLine, sendingHost, usedBy, type DomainView } from "../src/lib/email/domainWords.ts";
import { dataState, dayLine, filledSample, LOG_STATES, maskCodes, monthLine, pct, readSample, resentLine, searchWhere, sendState, subjectOf, timeline, usageTone, whyNot, type TxSend } from "../src/lib/emails/txWords.ts";

const NOW = Date.parse("2026-12-22T12:00:00Z");
const send = (v: Partial<TxSend> = {}): TxSend => ({
  id: "s",
  to_email: "ana@example.com",
  status: "delivered",
  skip_reason: null,
  error: null,
  created_at: "2026-12-22T10:00:00Z",
  send_after: null,
  sent_at: "2026-12-22T10:00:02Z",
  delivered_at: "2026-12-22T10:00:04Z",
  first_open_at: null,
  first_click_at: null,
  complained_at: null,
  bounced: null,
  bot_open: false,
  test: false,
  email_id: "e",
  vars: { order: "1042" },
  tx_extra: null,
  ...v,
});

test("a send's tag: waiting for its domain, scheduled, blocked, or where it got to", () => {
  assert.equal(sendState(send(), NOW).label, "Delivered");
  assert.equal(sendState(send({ status: "queued", error: "Waiting for the sending domain", send_after: "2026-12-22T13:00:00Z" }), NOW).label, "Waiting for the domain");
  assert.equal(sendState(send({ status: "queued", send_after: "2026-12-23T13:00:00Z" }), NOW).label, "Scheduled");
  // A retry's short wait is no schedule.
  assert.equal(sendState(send({ status: "queued", error: "Rate limited", send_after: "2026-12-22T12:30:00Z" }), NOW).label, "Queued");
  assert.equal(sendState(send({ status: "skipped", skip_reason: "suppressed" }), NOW).label, "Blocked");
  assert.equal(sendState(send({ status: "skipped", skip_reason: "no_domain" }), NOW).label, "Not sent");
  assert.equal(whyNot(send({ status: "skipped", skip_reason: "no_domain" })), "Domain not verified");
  assert.equal(whyNot(send()), "");
});

test("a send's timeline: in order, clicks with their link, and no opens by a mail scanner", () => {
  const steps = timeline(send({ first_click_at: "2026-12-22T10:06:00Z", first_open_at: "2026-12-22T10:05:00Z" }), [{ id: 1, kind: "clicked", data: { url: "https://example.com/o" }, at: "2026-12-22T10:06:00Z" }, { id: 2, kind: "delivered", data: null, at: "2026-12-22T10:00:04Z" }], NOW);
  assert.deepEqual(steps.map((s) => s.label), ["Queued", "Sent", "Delivered", "Opened", "Clicked"]);
  assert.equal(steps.at(-1)!.note, "https://example.com/o");
  assert.ok(!timeline(send({ first_open_at: "2026-12-22T10:00:05Z", bot_open: true }), [{ id: 3, kind: "opened", data: null, at: "2026-12-22T10:00:05Z" }], NOW).some((s) => s.label === "Opened"));
  assert.deepEqual(timeline(send({ status: "queued", sent_at: null, delivered_at: null, send_after: "2026-12-23T09:00:00Z" }), [], NOW), [{ key: "queued", label: "Scheduled for", at: "2026-12-23T09:00:00Z" }]);
});

test("data is here for 30 days, unless the email hides it", () => {
  assert.equal(dataState(send(), NOW), "here");
  assert.equal(dataState(send({ tx_extra: { hidden: true } }), NOW), "hidden");
  assert.equal(dataState(send({ created_at: "2026-11-01T00:00:00Z" }), NOW), "deleted");
  assert.equal(subjectOf(send(), "Order {{order}}"), "Order 1042");
  assert.equal(subjectOf(send({ tx_extra: { subject: "Hi {{order}}" } }), "Order"), "Hi 1042");
});

test("limits: the tag's color, the month's and the day's line", () => {
  const u = { open: true, sends: 6240, cap: 10_000, today: 10, day_cap: null, next_day_cap: null, month: "2026-12-01" };
  assert.equal(usageTone(u), "gray");
  assert.equal(usageTone({ ...u, sends: 8000 }), "amber");
  assert.equal(usageTone({ ...u, today: 1000, day_cap: 1000 }), "red");
  assert.equal(monthLine(u, "Growth"), "Growth");
  assert.equal(monthLine({ ...u, sends: 10_000 }, "Growth"), "Limit reached. New sends are rejected until January 1.");
  assert.equal(monthLine({ ...u, open: false }, "Free trial"), "The free trial has ended.");
  assert.equal(dayLine({ today: 3, day_cap: 1000, next_day_cap: 2000 }), "Rises to 2,000 next week");
  assert.equal(dayLine({ today: 1000, day_cap: 1000, next_day_cap: 2000 }), "Limit reached. Resets at midnight UTC.");
  assert.equal(pct(31, 200), "15.5%");
  assert.equal(pct(0, 0), "–");
});

test("sample data: an object of plain values", () => {
  assert.deepEqual(readSample('{"a":1}'), { data: { a: 1 } });
  assert.deepEqual(readSample("  "), { data: {} });
  for (const bad of ["{", "[1]", '{"a":{"b":1}}', '"x"']) assert.ok("error" in readSample(bad), bad);
});

const rec = (key: string, status: "verified" | "missing") => ({ key, type: "TXT", name: `${key}.x.com`, value: "v", status }) as unknown as NonNullable<DomainView["records"]>[number];
const domain = (v: Partial<DomainView> = {}): DomainView => ({ id: "d", domain: "x.com", status: "verified", tx_ready: true, records: [], error: null, checked_at: null, created_at: "2026-12-01T00:00:00Z", verified_at: null, until: null, lost_at: null, campaigns: false, emails: [], ...v });

test("a domain's tags: DMARC holds back campaigns only, and a lost record says by when to fix it", () => {
  const labels = (d: DomainView) => {
    const t = domainTags(d);
    return [t.tx.label, t.campaigns.label];
  };
  assert.deepEqual(labels(domain()), ["Ready", "Ready"]);
  assert.deepEqual(labels(domain({ status: "pending" })), ["Ready", "Needs DMARC"]);
  assert.deepEqual(labels(domain({ status: "pending", tx_ready: false })), ["Waiting for DNS", "Waiting for DNS"]);
  const until = "2026-12-25T12:00:00Z";
  assert.deepEqual(labels(domain({ until, records: [rec("spf", "missing"), rec("dmarc", "verified")] })), ["Fix by Friday", "Fix by Friday"]);
  assert.deepEqual(labels(domain({ until, records: [rec("spf", "verified"), rec("dmarc", "missing")] })), ["Ready", "Fix by Friday"]);
  assert.deepEqual(labels(domain({ status: "failed", tx_ready: false, lost_at: until })), ["Stopped", "Stopped"]);
});

test("a domain's lines: what's missing, what uses it, what removing it stops", () => {
  assert.equal(missingLine(domain({ records: [rec("spf", "missing")] })), "The SPF record is missing.");
  assert.equal(missingLine(domain({ records: [rec("dkim1", "missing"), rec("dkim2", "missing"), rec("mx", "missing")] })), "The DKIM and MX records are missing.");
  assert.equal(usedBy(domain({ emails: [{ id: "1", name: "A" }], campaigns: true })), "1 email, Campaigns");
  assert.equal(removeLine(domain({ emails: [{ id: "1", name: "A" }, { id: "2", name: "B" }] })), "2 emails send from it and will stop.");
  assert.equal(removeLine(domain()), "Emails from this domain will stop immediately.");
  assert.equal(recordsText([rec("spf", "missing")]), "TXT\tspf.x.com\tv");
});

test("a canceled send says so, once, and Logs' filter names every tag", () => {
  const canceled = send({ status: "skipped", skip_reason: "canceled" });
  assert.deepEqual([sendState(canceled, NOW), whyNot(canceled)], [{ label: "Canceled", tone: "gray" }, ""]);
  assert.deepEqual(LOG_STATES.map((s) => s.label), ["Queued", "Sent", "Delivered", "Bounced", "Marked as spam", "Failed or rejected", "Possibly sent", "Blocked", "Not sent", "Canceled"]);
});

test("a copy's bounce is told apart from the email's own", () => {
  const steps = timeline(send(), [{ id: 1, kind: "bounced", data: { bounce: "hard", copy: true }, at: "2026-12-22T10:01:00Z" }], NOW);
  assert.equal(steps.find((s) => s.key.startsWith("bounced") || s.label.startsWith("Bounced"))?.note, "A cc or bcc address");
});

test("what a Resend did", () => {
  assert.equal(resentLine({ status: "queued", left: [] }), "Resent");
  assert.equal(resentLine({ status: "queued", left: ["copies", "attachments"] }), "Resent without copies or attachments");
  assert.equal(resentLine({ status: "skipped", left: ["copies"] }), "Not sent. This address is blocked.");
});

test("the API call's data has every field the email needs", () => {
  assert.deepEqual(filledSample({ order: "1042", name: "" }, ["order", "name", "total"]), { order: "1042", name: "name", total: "total" });
  assert.deepEqual(filledSample(null, []), {});
});

test("the domain in what was typed, and the error of a domain only on Amazon SES", () => {
  assert.equal(sendingHost("hello@Acme.com"), "acme.com");
  assert.equal(sendingHost("https://www.acme.com/x"), "www.acme.com");
  assert.equal(sendingHost("bücher.de"), "xn--bcher-kva.de");
  assert.equal(sendingHost("mail.acme.com"), "mail.acme.com");
  assert.equal(sendingHost("not a domain"), "");
  assert.equal(sendingHost(""), "");
  const d = { error: null, ses_error: "x", provider_id: null };
  assert.equal(checkError(d), "x");
  assert.equal(checkError({ ...d, provider_id: "r" }), null);
});

test("a sign-in code is covered in a subject, and no other number is", () => {
  for (const [subject, shown] of [
    ["148214 is your Acme sign-in code", "•••••• is your Acme sign-in code"],
    ["Your verification code: 1482", "Your verification code: ••••••"],
    ["Verify your email with 148-214", "Verify your email with ••••••"],
    ["G-148214 is your login code", "G-•••••• is your login code"],
    ["Your code is 148 214.", "Your code is ••••••."],
    ["PIN 12345678", "PIN ••••••"],
  ])
    assert.equal(maskCodes(subject!), shown);
  for (const same of ["Order #148214", "Order 148214 is on its way", "2025 report", "Your 2025 report is ready", "Sign in to see order #148214", "Verify order 148214", "Your code saves $1500", "Invoice no. 148214: sign in to pay", "Barcode 148214", "Your sign-in code", "Call 5551234567 to verify"]) assert.equal(maskCodes(same), same);
});

test("a send that hides its data shows no value in its subject, even while it waits", () => {
  const m = send({ status: "queued", vars: { code: "AB-9" }, tx_extra: { hidden: true, subject: "AB-9 is yours" } });
  assert.equal(subjectOf(m, "{{code}} is yours"), "•••••• is yours");
  assert.equal(subjectOf(send({ vars: { code: "148214" } }), "{{code}} is your code"), "•••••• is your code");
  assert.equal(subjectOf(send({ vars: {}, tx_extra: { finished: true, subject: "148214 is your code" } }), "Product"), "•••••• is your code");
});

test("a failed send says why; a search takes its marks as typed", () => {
  assert.equal(whyNot(send({ status: "failed", error: "The address was refused" })), "The address was refused");
  assert.equal(searchWhere('a_1"', ["e1", "e2"]), String.raw`to_email.ilike."%a\\_1\"%",tx_extra->>subject.ilike."%a\\_1\"%",email_id.in.(e1,e2)`);
  assert.ok(!searchWhere("a", []).includes("email_id"));
});
