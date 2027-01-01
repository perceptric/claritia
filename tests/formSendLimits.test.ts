// What a form sends to an address a visitor typed (src/lib/forms/sendLimits.ts, resumePage.ts): a person can't be
// flooded, the text bill has a ceiling, and a link in the team's email only ever goes to the team's own pages.
process.env.SECRETS_KEY ||= "test-secrets-key-that-is-long-enough-1234";
process.env.APP_URL = "https://app.test";
import assert from "node:assert/strict";
import { test } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { guestForm } from "../src/lib/forms/guest.ts";
import { allFields, type Form } from "../src/lib/forms/schema.ts";
import { resumePage } from "../src/lib/forms/resumePage.ts";
import { codeLimits, overLimit, resumeLimits, tryLimits } from "../src/lib/forms/sendLimits.ts";

const from = (ip: string) => new Headers({ "x-forwarded-for": ip });
const until = async (max: number, ask: (i: number) => Promise<number>) => {
  for (let i = 0; i < max; i++) if (await ask(i)) return i;
  return max;
};

test("one person gets at most 5 codes an hour, whichever form or IP asks", async () => {
  const sent = await until(50, (i) => overLimit(codeLimits({ form: `f${i}`, to: "ana@acme.com", phone: false, headers: from(`9.9.9.${i}`) })));
  assert.equal(sent, 5);
  assert.equal(await overLimit(codeLimits({ form: "f1", to: "ben@acme.com", phone: false, headers: from("9.9.9.1") })), 0, "someone else still gets theirs");
});

test("one IP can't text a list of numbers, and the whole server stops at its daily number of texts", async () => {
  const one = await until(50, (i) => overLimit(codeLimits({ form: "a", to: `+1555000${1000 + i}`, phone: true, headers: from("8.8.8.8") })));
  assert.equal(one, 30);
  process.env.SMS_CODES_A_DAY = "50";
  const all = await until(200, (i) => overLimit(codeLimits({ form: `b${i}`, to: `+1555111${1000 + i}`, phone: true, headers: from(`7.7.7.${i}`) })));
  delete process.env.SMS_CODES_A_DAY;
  assert.equal(all, 50 - one, "the 30 above count too");
});

test("guessing one address's code stops after 20 tries an hour", async () => {
  assert.equal(await until(50, (i) => overLimit(tryLimits({ form: "a", to: "cat@acme.com", headers: from(`6.6.6.${i}`) }))), 20);
});

test("one person gets at most 5 finish-later links an hour", async () => {
  assert.equal(await until(50, (i) => overLimit(resumeLimits({ form: `f${i}`, to: "dee@acme.com", headers: from(`5.5.5.${i}`) }))), 5);
});

const db = (rows: Record<string, unknown[]>) =>
  ({
    from: (t: string) => {
      const q = { select: () => q, eq: () => q, not: () => q, then: (r: (v: unknown) => void) => r({ data: rows[t] ?? [], error: null }) };
      return q;
    },
  }) as unknown as SupabaseClient;
const form = (sites?: string[]) => ({ workspace_id: "w", body: { spam: { minSeconds: 0, ...(sites ? { sites } : {}) } } as unknown as Form });

test("the finish-later link keeps a page of the team's own, and opens the form's page for any other", async () => {
  const own = db({ sending_domains: [{ domain: "mail.acme.com" }], visitor_sites: [{ domain: "acme.com" }], brand_kits: [{ source_url: "https://www.acme.io/home" }] });
  assert.equal(await resumePage(own, form(), "https://www.acme.com/quote?utm_source=x&clr_resume=old"), "https://www.acme.com/quote?utm_source=x");
  assert.equal(await resumePage(own, form(), "https://shop.acme.io/"), "https://shop.acme.io/");
  assert.equal(await resumePage(own, form(), "https://app.test/f/1"), "https://app.test/f/1");
  for (const bad of ["https://evil.test/acme.com", "https://acme.com.evil.test/", "https://notacme.com/", "https://acme.com@evil.test/", "https://x:y@acme.com/", "javascript:alert(1)", "", null, 7])
    assert.equal(await resumePage(own, form(), bad), null, String(bad));
  assert.equal(await resumePage(db({}), form(), "https://acme.com/"), null, "a team with no site yet");
  assert.equal(await resumePage(own, form(["only.test"]), "https://acme.com/"), null, "a form with its own list keeps to it");
  assert.equal(await resumePage(own, form(["only.test"]), "https://only.test/a"), "https://only.test/a");
});

test("a form made without an account never sends codes", () => {
  const made = guestForm({ name: "Hi", html: `<form class="page"><h1>Hi</h1><label for="e">Email</label><input id="e" name="email" type="email" data-cl-verify="1" required><div data-cl-field="phone" data-cl-name="phone" data-cl-label="Phone" data-cl-verify></div><button type="submit">Send</button></form>` });
  assert.ok("form" in made, JSON.stringify(made));
  assert.ok(allFields(made.form).length >= 2);
  assert.ok(allFields(made.form).every((f) => !f.verify));
  assert.ok(!JSON.stringify(made.form).includes("data-cl-verify"));
});
