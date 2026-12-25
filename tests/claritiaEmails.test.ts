// Every email Claritia sends (docs/claritia-emails.md), from the samples the previews use: one main button, a text copy
// that says the same, no questions and nothing half filled in. And the brand's look, which only dresses an email: when
// it can't be read, the email still goes, plain.
import assert from "node:assert/strict";
import { test } from "node:test";
import { all } from "../scripts/mail-previews.ts";
import { codeEmail, replyEmail, resumeEmail } from "../src/lib/forms/mails.ts";
import { DEFAULT_REPLY } from "../src/lib/forms/notify.ts";
import { brandMail, mailLook } from "../src/lib/mail/brand.ts";

const strip = (html: string) => html.replace(/<title>[\s\S]*?<\/title>/, "").replace(/<[^>]+>/g, " ");

test("every email has a subject, a text copy, at most one main button and no question in its title", () => {
  assert.ok(all.length > 35);
  for (const [name, m] of all) {
    assert.ok(m.subject.trim() && m.subject.length < 90 && !/[\r\n?]/.test(m.subject), `${name}: ${m.subject}`);
    assert.ok(m.text.trim().length > 20, `${name} text`);
    assert.ok((m.html.match(/bgcolor="#333333"/g) ?? []).length <= 1, `${name} buttons`);
    const h1 = m.html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/)?.[1] ?? "";
    assert.doesNotMatch(h1, /\?/, `${name} title`);
    assert.doesNotMatch(strip(m.html) + m.text + m.subject, /·|&middot;|—|(?<!\d)!(?=\s|$)|\bundefined\b|\bNaN\b|\[object/, name);
    assert.doesNotMatch(m.html, /gradient|<script|javascript:/i, name);
  }
});

test("every picture has a full address and every link goes somewhere", () => {
  for (const [name, m] of all) {
    for (const [, src] of m.html.matchAll(/<img[^>]* src="([^"]*)"/g)) assert.match(src!, /^https:\/\//, `${name}: ${src}`);
    for (const [, href] of m.html.matchAll(/<a[^>]* href="([^"]*)"/g)) assert.match(href!, /^(https?:\/\/|mailto:)/, `${name}: ${href}`);
  }
});

test("a brand that can't be read never stops an email", async () => {
  const id = "0f8fad5b-d9cb-469f-a165-70867728950e";
  assert.equal(await mailLook(async () => ({ data: null, error: { message: "function mail_look does not exist" } }) as never, id, id), null);
  assert.equal(await mailLook((async () => { throw new Error("socket hang up"); }) as never, id, id), null);
  for (const look of [null, { name: "", logo: null, tokens: null, form: null }, { name: "Acme", logo: "javascript:alert(1)", tokens: { accent: "red;}</style>" }, form: { name: "x", body: { steps: "nope" } } }]) {
    for (const m of [codeEmail({ code: "123456", form: "Demo", look: look as never }), resumeEmail({ form: "Demo", sender: "Acme", link: "https://x.co/f", look: look as never }), replyEmail({ reply: { ...DEFAULT_REPLY, on: true }, lead: {}, form: "Demo", sender: "Acme", look: look as never })]) {
      assert.ok(m.html.includes("</html>") && m.text);
      assert.doesNotMatch(m.html, /javascript:|<\/style>|undefined/);
    }
  }
});

test("a brand's own name and words are escaped", () => {
  const m = brandMail({ look: { name: "A<b>&B", logo: null, tokens: {}, form: null } as never, subject: "s", preheader: "<i>p</i>", sender: "<b>Ana</b>", title: "<u>t</u>", inner: "", button: { label: "<b>Go</b>", url: 'https://x.co/"onclick="' }, text: ["t"] });
  assert.doesNotMatch(m.html, /<b>|<i>|<u>|"onclick="/);
});
