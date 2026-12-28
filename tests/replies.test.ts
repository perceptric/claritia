// Replies to transactional emails (src/lib/email/replies.ts): which send one answers, what the webhook gets, and what's ignored.
import assert from "node:assert/strict";
import { test } from "node:test";
import { parseReply, sendOf } from "../src/lib/email/replies.ts";

const ID = "0d9f3a52-6a5b-4c1e-9d3e-1f2a3b4c5d6e";
const HOST = "reply.acme.com";
const RAW = ["From: Ana <Ana@X.co>", `To: r-${ID}@${HOST}`, "Subject: =?UTF-8?B?UmU6IE9sw6E=?=", "Message-ID: <r1@x.co>", "Content-Type: text/plain; charset=utf-8", "", "Thanks é", ""];
const note = (o: { raw?: string[]; to?: string[]; receipt?: object; type?: string; b64?: boolean } = {}) => {
  const raw = (o.raw ?? RAW).join("\r\n");
  return { Message: JSON.stringify({ notificationType: o.type ?? "Received", receipt: { recipients: o.to ?? [`r-${ID}@${HOST}`], dmarcVerdict: { status: "PASS" }, action: { type: "SNS" }, ...o.receipt }, content: o.b64 ? Buffer.from(raw).toString("base64") : raw }) };
};

test("a reply address names its send, on our domain only", () => {
  assert.equal(sendOf(`R-${ID.toUpperCase()}@Reply.acme.com`, HOST), ID);
  for (const a of [`r-${ID}@evil.com`, `r-${ID}@${HOST}@evil.com`, `${ID}@${HOST}`, `r-123@${HOST}`, "nope"]) assert.equal(sendOf(a, HOST), null, a);
});

test("the webhook gets who, what and SES's checks", async () => {
  for (const b64 of [false, true]) {
    const r = await parseReply(note({ b64 }), HOST);
    assert.deepEqual(r?.sends, [ID]);
    assert.deepEqual([r?.reply.from, r?.reply.from_name, r?.reply.subject, r?.reply.text.trim(), r?.reply.auto, r?.reply.spam, r?.reply.verified], ["ana@x.co", "Ana", "Re: Olá", "Thanks é", false, false, true]);
  }
  const auto = await parseReply(note({ raw: ["Auto-Submitted: auto-replied", ...RAW], receipt: { dmarcVerdict: { status: "FAIL" }, spamVerdict: { status: "FAIL" } } }), HOST);
  assert.deepEqual([auto?.reply.auto, auto?.reply.verified, auto?.reply.spam], [true, false, true]);
});

test("a virus, another kind of notice, another address and broken JSON are ignored", async () => {
  assert.equal(await parseReply(note({ receipt: { virusVerdict: { status: "FAIL" } } }), HOST), null);
  assert.equal(await parseReply(note({ type: "Delivery" }), HOST), null);
  assert.equal(await parseReply(note({ to: ["sales@reply.acme.com"] }), HOST), null);
  assert.equal(await parseReply({ Message: "{" }, HOST), null);
});
