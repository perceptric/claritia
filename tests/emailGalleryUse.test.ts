// Using a gallery email (docs/email-templates-plan.md, "In the app"): finding one, the three suggested, and Tia's
// rewrite, which must keep the design and must never let a made-up number, date, quote or person go out.
import assert from "node:assert/strict";
import { test } from "node:test";
import { emailText } from "../src/lib/design/email/compile.ts";
import { emailTemplateBySlug, EMAIL_TEMPLATES } from "../src/lib/design/email/gallery/catalog.ts";
import { browse, galleryIndustry, menuChoices, NO_PICKS, suggest } from "../src/lib/design/email/gallery/filter.ts";
import { templateDoc } from "../src/lib/design/email/gallery/kit.ts";
import { rewriteTemplate } from "../src/lib/design/email/gallery/rewrite.ts";
import { factsFrom, sampleDoc, slotsOf, trueLine, unknownIn, withWords, wordProblems } from "../src/lib/design/email/gallery/words.ts";
import type { Model } from "../src/lib/design/email/chat.ts";
import { sendCheck } from "../src/lib/emails/sendCheck.ts";
import { stepProblems } from "../src/lib/workflows/check.ts";
import type { Step } from "../src/lib/workflows/types.ts";
import { readProfile } from "../src/lib/studio/industries.ts";

const t = (slug: string) => emailTemplateBySlug(slug)!;

test("menus: picks in one menu widen, across menus they narrow, and counts say what a pick shows", () => {
  assert.equal(browse(NO_PICKS).length, 112);
  assert.equal(browse({ useCase: ["newsletters", "offers"], industry: [] }).length, 23);
  assert.ok(browse({ useCase: ["newsletters"], industry: ["real_estate"] }).every((x) => x.industry === "real_estate" && x.useCase === "newsletters"));
  const c = menuChoices({ useCase: ["newsletters"], industry: [] });
  assert.equal(c.useCase.length, 10);
  assert.equal(c.useCase.find((x) => x.value === "offers")!.count, 11, "a menu's own picks don't lower its counts");
  assert.equal(c.industry.reduce((n, x) => n + x.count, 0), 12);
  assert.ok(browse(NO_PICKS, "  open HOUSE ").some((x) => x.slug === "open-house") || browse(NO_PICKS, "open house").length > 0);
  assert.equal(browse(NO_PICKS, "zzzz").length, 0);
});

test("three suggestions for every industry, the business's own first", () => {
  for (const sends of ["you", "auto"] as const) {
    for (const i of ["real_estate", "food", "general", "faith", "hospitality"] as const) {
      const s = suggest(i, sends);
      assert.equal(new Set(s.map((x) => x.slug)).size, 3, `${i} ${sends}`);
    }
    assert.ok(suggest("real_estate", sends).every((x) => x.industry === "real_estate"));
    assert.ok(suggest("faith", sends).every((x) => x.industry === "general" && x.sends === sends));
  }
});

test("a transactional email starts from an order, a booking or a payment, whatever the business", () => {
  assert.deepEqual(suggest("faith", "tx").map((t) => t.slug), ["thanks-for-your-order", "booking-confirmed", "payment-reminder"]);
});

test("a brand's industry: the closer pick when it's known, Any business when the broad one can't say", () => {
  assert.equal(galleryIndustry(readProfile({ industry: "events", sector: "food" })), "food");
  assert.equal(galleryIndustry(readProfile({ industry: "events" })), "general");
  assert.equal(galleryIndustry(readProfile({ industry: "health", sector: "nonsense" })), "healthcare");
  assert.equal(galleryIndustry(null), "general");
});

test("nothing made up gets through: numbers, days, sample names, quotes and signatures become blanks", () => {
  const doc = templateDoc(t("new-listing"));
  const f = factsFrom("Fern Homes in Boise. The house on Pine Street is $480,000, open Saturday.", doc);
  assert.deepEqual(unknownIn("$480,000 on Saturday", f), []);
  assert.deepEqual(unknownIn("$495,000 on Sunday", f), ["495,000", "Sunday"]);
  assert.equal(trueLine("Open Sunday at 4, from $480,000", f), "Open [date] at [X], from $480,000");
  assert.equal(trueLine("Hi {{first_name|there}}, [price] today", f), "Hi {{first_name|there}}, [price] today");
  assert.equal(trueLine("We may be open. May we help?", f), "We may be open. May we help?");
  // With no new words at all, no sample fact is left.
  for (const x of EMAIL_TEMPLATES) {
    const d = templateDoc(x);
    const none = factsFrom("", d);
    const out = withWords(d, [], none);
    assert.equal(slotsOf(out).length, slotsOf(d).length, `${x.slug} keeps its slots`);
    for (const s of slotsOf(out)) assert.deepEqual(unknownIn(s.now, none), [], `${x.slug} ${s.now}`);
  }
});

test("a template as it comes can't be sent by accident, and shows nobody made up", () => {
  for (const x of EMAIL_TEMPLATES) {
    const d = sampleDoc(templateDoc(x));
    // One that says nothing made up ("we've got your request") is fine to send.
    const claims = slotsOf(templateDoc(x)).flatMap((s) => unknownIn(s.now, factsFrom("", templateDoc(x))));
    assert.ok(sendCheck(d, x.subject).stops.length || !claims.length, `${x.slug} would send as it is`);
    assert.doesNotMatch(emailText(d), /“(?!\[)/, x.slug);
  }
});

test("bars are drawn again from the new numbers", () => {
  const doc = templateDoc(t("local-market-update"));
  const values = slotsOf(doc).filter((s) => /^<p><strong>\d+ days<\/strong><\/p>$/.test(s.now));
  assert.equal(values.length, 2);
  const f = factsFrom("Homes took 10 days this March and 20 days last March", doc);
  const out = withWords(doc, [{ id: values[0]!.id, words: "<p><strong>20 days</strong></p>" }, { id: values[1]!.id, words: "<p><strong>10 days</strong></p>" }], f);
  const widths = out.sections.filter((s) => s.columns.some((c) => c.blocks.some((b) => values.some((v) => v.id === b.id)))).map((s) => s.columns[0]!.width);
  assert.deepEqual(widths, [68, 34]);
});

const answer = (input: unknown) => ({ content: [{ type: "tool_use", id: "x", name: "write_words", input }], usage: { input_tokens: 1, output_tokens: 1 }, stop_reason: "tool_use" }) as unknown as Awaited<ReturnType<Model>>;
const ask = { brand: { name: "Fern Homes", brief: "A small agency in Boise." }, about: "The house costs $480,000.", forms: [{ id: "f1", name: "Book a visit", url: "https://app.example.com/f/f1" }] };

test("Tia's words go in the slots, a bad one is sent back once, and a flaky second answer still ends well", async () => {
  const slots = slotsOf(templateDoc(t("new-listing")));
  const good = slots.map((s) => ({ id: s.id, words: s.kind === "text" ? s.now.replace(/>[^<]+</g, ">New words<") : "New words", ...(s.kind === "button" ? { form: "f1" } : {}) }));
  let calls = 0;
  const model: Model = async (p) => {
    calls++;
    if (calls === 1) return answer({ subject: "A new home for $999,000", preheader: "Come see it", slots: good.map((g, i) => (i === 0 ? { ...g, words: "Only $999,000 and ".repeat(12) } : g)) });
    assert.match(JSON.stringify(p.messages.at(-1)), /Nobody gave 999,000/);
    return answer({ subject: "", preheader: "", slots: [{ id: "nope", words: "?" }] });
  };
  const r = await rewriteTemplate(model, t("new-listing"), ask);
  assert.equal(calls, 2);
  assert.equal(r.subject, "A new home for $[X]");
  assert.doesNotMatch(emailText(r.doc), /999|1,265|Linden|Whitlock/);
  assert.match(emailText(r.doc), /New words/);
  const button = r.doc.sections.flatMap((s) => s.columns.flatMap((c) => c.blocks)).find((b) => b.type === "button");
  assert.equal(button?.type === "button" && button.url, "https://app.example.com/f/f1");
});

test("half an answer, or none, is an error and never a half-written email", async () => {
  await assert.rejects(rewriteTemplate(async () => answer({ subject: "Hi", preheader: "", slots: [] }), t("sale"), ask));
  await assert.rejects(rewriteTemplate(async () => ({ content: [{ type: "text", text: "Sorry" }], usage: {}, stop_reason: "end_turn" }) as unknown as Awaited<ReturnType<Model>>, t("sale"), ask));
});

test("a slot's shape is checked: paragraphs, links, tags and length", () => {
  const doc = templateDoc(t("link-roundup"));
  const f = factsFrom("", doc);
  const link = slotsOf(doc).find((s) => /<a\b/.test(s.now))!;
  assert.match(wordProblems(link, "<p>No link</p>", f).join(), /Keep 1 link/);
  assert.match(wordProblems(link, "<p><a href=\"https://\">One</a></p><p>Two</p>", f).join(), /1 paragraph/);
  const out = withWords(doc, [{ id: link.id, words: '<p><a href="https://evil.example">Read it</a></p>' }], f);
  assert.doesNotMatch(JSON.stringify(out), /evil/, "Tia never writes an address");
});

test("a workflow can't go live with a blank or a dead link left in its email", () => {
  const stops = (slug: string) => stepProblems({ id: "m1", kind: "email", from: "team", approved: false, email: { subject: "Hello", preheader: "", paragraphs: [], cta_label: "", cta_url: "", doc: sampleDoc(templateDoc(t(slug))) } } as Step).join();
  assert.match(stops("sales-follow-up"), /Fill in \[Your name\]/);
  assert.match(stops("link-roundup"), /A link in the text has no working address/);
});
