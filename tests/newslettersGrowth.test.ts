import assert from "node:assert/strict";
import { test } from "node:test";
import { compileEmail, emailText } from "../src/lib/design/email/compile.ts";
import { readEmailDoc } from "../src/lib/design/email/doc.ts";
import { PAID_OFF, PAID_ON, paywallGate } from "../src/lib/design/email/newsletterBlocks.ts";
import { readSystem } from "../src/lib/design/model.ts";
import { renderMessage, type Claimed } from "../src/lib/email/render.ts";
import { extractLinks } from "../src/lib/email/track.ts";
import { DEFAULT_TOKENS } from "../src/lib/forms/brand.ts";
import { publicIssueHtml } from "../src/lib/newsletters/archive.ts";
import {
  centsFrom,
  cleanCode,
  couponWords,
  giftCents,
  hexTopic,
  judged,
  keptWords,
  newSeriesEmail,
  productCents,
  readPlanPick,
  seriesOf,
  seriesSteps,
  shareLinks,
  skipConds,
  tierPick,
  topicHex,
} from "../src/lib/newsletters/growth.ts";
import { noticeEmail, readNotice } from "../src/lib/newsletters/notices.ts";
import { failedValues, handlePaidEvent, isPaidEvent, paidMeta, sessionValues, subscriptionValues } from "../src/lib/newsletters/paid.ts";
import { emptyBody, type Body, type Step } from "../src/lib/workflows/types.ts";
import { settleReferrals } from "../worker-intel/jobs/newsletters.ts";

// Newsletters v4 K-E (docs/transactional-newsletter-v4-plan.md K13 to K17): the pure parts. Stripe is never called:
// its objects are plain values here, and the database is a fake rpc that records each call.

const TOPIC = "1a2b3c4d-0000-4000-8000-000000000001";
const OTHER = "9f8e7d6c-0000-4000-8000-000000000002";
const BASE = "https://app.test";
const SECRET_LENGTH = 40;
const SECRET = "s".repeat(SECRET_LENGTH);
const CENTS = 100;
const FIVE = 500;
const TOKEN_LENGTH = 64;
const KEPT = { n: 10, kept: 3, old: 4 };
const TWO = 2;
const WEEK = 7;
const MONTHLY = 800;
const YEARLY = 8000;
const TWELVE = 12;
const THREE = 3;
const QUARTER_PRICE = 2000;
const PERCENT_OFF = 20;
const PRICE = 900;
const MIN = 300;
const TYPED = 1250;
const NOW_S = 1_800_000_000;
const MS = 1000;

type Call = { fn: string; args: Record<string, unknown> };
const fakeRpc = (answers: Record<string, unknown[]> = {}) => {
  const calls: Call[] = [];
  const rpc = async (fn: string, args: Record<string, unknown>) => {
    calls.push({ fn, args });
    const next = answers[fn]?.shift();
    return { data: next ?? null, error: null };
  };
  return { rpc: rpc as never, calls };
};

test("growth words: amounts, codes, plan picks, gifts and products", () => {
  assert.equal(centsFrom("$12.5"), TYPED);
  assert.equal(centsFrom("12,50"), TYPED);
  assert.equal(centsFrom("twelve"), null);
  assert.equal(cleanCode(" spring-25 "), "SPRING25");
  const money = (c: number) => `$${c / CENTS}`;
  assert.equal(couponWords({ code: "X", kind: "percent", amount: PERCENT_OFF, months: THREE }, money), "20% off for 3 months");
  assert.equal(couponWords({ code: "X", kind: "amount", amount: FIVE, months: null }, money), "$5 off forever");
  assert.deepEqual(readPlanPick("yearly"), { plan: "yearly", tier: null });
  assert.deepEqual(readPlanPick(tierPick(TOPIC, "monthly")), { plan: "monthly", tier: TOPIC });
  assert.equal(readPlanPick("t:abc:monthly"), null);
  assert.equal(readPlanPick("weekly"), null);
  assert.equal(giftCents({ monthly_cents: MONTHLY, yearly_cents: YEARLY }, TWELVE), YEARLY, "a year at the yearly price");
  assert.equal(giftCents({ monthly_cents: MONTHLY, yearly_cents: YEARLY }, THREE), MONTHLY * THREE);
  assert.equal(giftCents({ monthly_cents: null, yearly_cents: YEARLY }, THREE), QUARTER_PRICE);
  assert.equal(giftCents({ monthly_cents: null, yearly_cents: null }, THREE), null);
  assert.equal(productCents({ pwyw: false, price_cents: PRICE, min_cents: 0 }, "1"), PRICE);
  assert.equal(productCents({ pwyw: true, price_cents: 0, min_cents: MIN }, "12.50"), TYPED);
  assert.equal(productCents({ pwyw: true, price_cents: 0, min_cents: MIN }, "1"), null, "below the lowest");
  assert.equal(hexTopic(topicHex(TOPIC)), TOPIC);
  assert.equal(hexTopic("0123-x"), null);
  assert.equal(keptWords({ n: 0, kept: 0, old: 0 }), "None yet");
  assert.equal(keptWords(KEPT), "10, 75% still in after 30 days");
  const links = shareLinks("https://a.test/r/x", "Read this");
  assert.deepEqual(links.map((l) => l.key), ["email", "x", "linkedin", "whatsapp"]);
  assert.ok(links.every((l) => l.href.includes(encodeURIComponent("https://a.test/r/x")) || l.href.includes("a.test")));
});

test("the welcome series reads back from the workflow's steps as it was written, other steps kept by id", () => {
  const body: Body = emptyBody();
  const list = [
    { ...newSeriesEmail(true), step: "e1" },
    { step: "e2", days: TWO, weekdays: ["tue", "thu"] as ("tue" | "thu")[], at: "09:00", skip: { tag: "vip", paid: true } },
    { step: "e3", days: WEEK, weekdays: [], at: "", skip: { from: ["recommendation" as const] } },
  ];
  const steps = seriesSteps(body, TOPIC, list, (i) => `Email ${i + 1}`);
  const back = seriesOf({ ...body, steps }, TOPIC);
  assert.deepEqual(back, list.map((e) => ({ ...e, skip: e.skip })));
  const skip = steps.find((s) => s.id === "skip-e2") as Extract<Step, { kind: "branch" }>;
  assert.deepEqual(skip.conds, skipConds(TOPIC, { tag: "vip", paid: true }));
  assert.equal(skip.no[0]!.id, "e2", "the email sits on the No path");
  // Writing again keeps each email step, with its email, by id.
  const edited = steps.map((s) => (s.id === "e1" && s.kind === "email" ? { ...s, email: { ...s.email, subject: "Hi there" } } : s));
  const again = seriesSteps({ ...body, steps: edited }, TOPIC, back.slice(0, 1), () => "x");
  assert.equal((again[0] as Extract<Step, { kind: "email" }>).email.subject, "Hi there");
  // Another newsletter's facts never read as this one's.
  assert.deepEqual(seriesOf({ ...body, steps }, OTHER)[2]!.skip, {});
});

const doc = () =>
  readEmailDoc({
    sections: [
      {
        id: "s1",
        columns: [
          {
            id: "c1",
            blocks: [
              { id: "t1", type: "text", html: "<p>Free part</p>" },
              { id: "p1", type: "newsletter", kind: "paywall", title: "Keep reading", url: "https://x.test/up", button: "Upgrade" },
              { id: "t2", type: "text", html: "<p>Paid part</p>" },
              { id: "r1", type: "newsletter", kind: "referral", title: "Share it", button: "Share" },
              { id: "k1", type: "newsletter", kind: "recs", title: "I read", items: [{ topic: OTHER, name: "Other" }, { topic: "bad", name: "No" }] },
              { id: "f1", type: "footer" },
            ],
          },
        ],
      },
    ],
  });

test("a Paywall line shows to free readers, everything after it to paying readers, the footer to all", () => {
  const d = doc();
  const gate = paywallGate(d);
  assert.deepEqual(gate.get("p1"), PAID_OFF);
  assert.deepEqual(gate.get("t2"), PAID_ON);
  assert.equal(gate.get("t1"), undefined);
  assert.equal(gate.get("f1"), undefined);
  const recs = d.sections[0]!.columns[0]!.blocks.find((b) => b.id === "k1") as { items?: { topic: string }[] };
  assert.deepEqual(recs.items?.map((i) => i.topic), [OTHER], "only real newsletters");
  const html = compileEmail(readSystem({}, DEFAULT_TOKENS), d, { tokens: DEFAULT_TOKENS }).html;
  assert.ok(html.includes("{{referral_link}}"));
  assert.ok(html.includes(`{{join.${topicHex(OTHER)}}}`));
  const text = emailText(d);
  assert.ok(text.includes("Free part") && text.includes("Paid part"));

  const claimed = (vars: Record<string, string>) =>
    ({ id: "m1", to_email: "ana@x.test", contact_id: "c1", email_id: "e1", vars, from_name: "J", reply_to: null, sender_user: null, kind: "broadcast", variant: null, from_addr: "n@x.test", subject: "S", preheader: "", html, text, links: extractLinks(html), marketing: true, address: "14 Elm St", topic: "Notes" }) as unknown as Claimed;
  const free = renderMessage(claimed({ paid: "", referral_path: "/n/notes/r/abc12345" }), { base: BASE, secret: SECRET });
  assert.ok(free.html.includes("Free part") && !free.html.includes("Paid part"), "a free reader stops at the line");
  assert.ok(free.html.includes("Keep reading"));
  const paid = renderMessage(claimed({ paid: "yes", referral_path: "/n/notes/r/abc12345" }), { base: BASE, secret: SECRET });
  assert.ok(paid.html.includes("Paid part") && !paid.html.includes("Keep reading"), "a paying reader reads on, without the line");
  assert.ok(paid.html.includes(`${BASE}/n/notes/r/abc12345`), "the referral link is the reader's own");
  assert.ok(paid.html.includes(`${BASE}/j/`) && paid.html.includes(topicHex(OTHER)), "the join button is signed per message");
  assert.ok(!paid.html.includes("{{"), "nothing left unfilled");
  const odd = renderMessage(claimed({ paid: "yes", referral_path: "https://evil.test/x" }), { base: BASE, secret: SECRET });
  assert.ok(!odd.html.includes("evil.test"), "a referral path never points away");

  const web = publicIssueHtml(html, `${BASE}/n/notes`, "14 Elm St", { paid: "" });
  assert.ok(!web.includes("Paid part") && web.includes("Keep reading"));
  const webPaid = publicIssueHtml(html, `${BASE}/n/notes`, "14 Elm St", { paid: "yes" });
  assert.ok(webPaid.includes("Paid part"));
  assert.ok(webPaid.includes(`${BASE}/j/web/${topicHex(OTHER)}`), "Join opens the newsletter's page");
  assert.ok(webPaid.includes(`href="${BASE}/n/notes"`), "the referral link goes home on the web");
});

test("Stripe's one-time sessions, failed invoices and trial events go to the right function, once each", async () => {
  const base = { id: "cs_1", mode: "payment", payment_status: "paid", amount_total: PRICE, currency: "usd", customer_details: { email: "Ana@Example.com", name: "Ana Lee" } };
  assert.deepEqual(sessionValues({ ...base, metadata: { kind: "newsletter_tip", topic_id: TOPIC } }), { fn: "tip_add", values: { topic_id: TOPIC, stripe_id: "cs_1", amount_cents: PRICE, currency: "usd", email: "ana@example.com" } });
  assert.equal(sessionValues({ ...base, metadata: { kind: "newsletter_gift", gift_id: "g1" } })?.fn, "gift_paid");
  assert.equal(sessionValues({ ...base, metadata: { kind: "newsletter_product", product_id: "p1" } })?.values.product_id, "p1");
  assert.equal(sessionValues({ ...base, payment_status: "unpaid", metadata: { kind: "newsletter_tip", topic_id: TOPIC } }), null, "not paid yet");
  assert.equal(sessionValues({ ...base, metadata: { kind: "meeting" } }), null, "a meeting's session isn't ours");
  assert.equal(isPaidEvent({ type: "checkout.session.completed", data: { object: { ...base, metadata: { kind: "meeting" } } } } as never), false);
  assert.equal(isPaidEvent({ type: "checkout.session.completed", data: { object: { ...base, metadata: { kind: "newsletter_tip", topic_id: TOPIC } } } } as never), true);

  const meta = paidMeta(TOPIC, "c1", "monthly", { tier: OTHER, code: "SPRING25" });
  assert.deepEqual(failedValues({ id: "in_1", created: NOW_S, metadata: meta } as never), { topic_id: TOPIC, contact_id: "c1", at: new Date(NOW_S * MS).toISOString() });
  assert.equal(failedValues({ id: "in_1", created: NOW_S, metadata: { kind: "meeting" } } as never), null);
  const sub = subscriptionValues({ id: "sub_1", status: "trialing", customer: "cus_1", metadata: meta, trial_end: NOW_S, items: { data: [{ current_period_end: NOW_S, price: { unit_amount: MONTHLY } }] } } as never);
  assert.equal(sub?.status, "trialing");
  assert.equal(sub?.tier_id, OTHER);
  assert.equal(sub?.code, "SPRING25");

  const { rpc, calls } = fakeRpc();
  const event = (type: string, object: unknown) => ({ type, data: { object } });
  await handlePaidEvent(rpc, "acct_1", event("customer.subscription.trial_will_end", { id: "sub_1", status: "trialing", customer: "cus_1", metadata: meta, trial_end: NOW_S }) as never);
  await handlePaidEvent(rpc, "acct_1", event("invoice.payment_failed", { id: "in_1", created: NOW_S, metadata: meta }) as never);
  await handlePaidEvent(rpc, "acct_1", event("checkout.session.completed", { ...base, metadata: { kind: "newsletter_tip", topic_id: TOPIC } }) as never);
  await handlePaidEvent(rpc, "acct_1", event("customer.subscription.created", { id: "sub_1", status: "trialing", customer: "cus_1", metadata: meta, items: { data: [{ current_period_end: NOW_S, price: { unit_amount: MONTHLY } }] } }) as never);
  const fns = calls.map((c) => c.fn);
  assert.ok(fns.includes("paid_trial_ending") && fns.includes("paid_failed") && fns.includes("tip_add") && fns.includes("paid_apply"), fns.join(","));
  assert.ok(calls.every((c) => c.args.p_account === "acct_1"), "always the team's own account");
});

test("referrals are settled in batches, each throwaway address marked, and stop when nothing's due", async () => {
  const due = [
    { topic_id: TOPIC, contact_id: "c1", referrer: "r1", email: "ben@gmail.com" },
    { topic_id: TOPIC, contact_id: "c2", referrer: "r1", email: "cy@trash.test" },
  ];
  const { rpc, calls } = fakeRpc({ referral_due: [due], referral_judge: [1] });
  const n = await settleReferrals(rpc, (e) => e.endsWith("@trash.test"));
  assert.equal(n, 1);
  const sent = calls.find((c) => c.fn === "referral_judge")!.args.p_rows as { disposable: boolean }[];
  assert.deepEqual(sent.map((r) => r.disposable), [false, true]);
  assert.deepEqual(judged(due, () => false).map((r) => Object.keys(r).sort()), [["contact_id", "disposable", "referrer", "topic_id"], ["contact_id", "disposable", "referrer", "topic_id"]], "no addresses go back");
  const none = fakeRpc({ referral_due: [[]] });
  assert.equal(await settleReferrals(none.rpc), 0);
  assert.deepEqual(none.calls.map((c) => c.fn), ["referral_due"]);
});

test("notice emails: each kind reads back and names the newsletter", () => {
  const info = { name: "Field Notes", slug: "field-notes", logo_url: null, archive_on: true, first_name: "Ana", email: "ana@x.test" };
  const kinds = [
    { kind: "reward", reward: "A sticker", reward_kind: "manual", step: 1 },
    { kind: "reward", reward: "Free month", reward_kind: "months", step: THREE, months: 1, later: true },
    { kind: "reward_team", to: "owner@x.test", reward: "A sticker", reader: "ana@x.test" },
    { kind: "gift_claim", token: "t".repeat(TOKEN_LENGTH), months: THREE, from: "bo@x.test", note: "Enjoy" },
    { kind: "download", token: "d".repeat(TOKEN_LENGTH), product: "Guide" },
    { kind: "trial_ending", trial_end: new Date(NOW_S * MS).toISOString() },
  ];
  const mails = kinds.map((k) => noticeEmail(readNotice(k)!, info, BASE));
  assert.ok(mails.every((m) => m.subject && m.html.includes("Field Notes") && m.text), "every notice is a whole email");
  assert.ok(mails[3]!.html.includes(`${BASE}/n/field-notes/claim/`));
  assert.ok(mails[4]!.html.includes(`${BASE}/n/field-notes/download/`));
  assert.equal(readNotice({ kind: "other" }), null);
});
