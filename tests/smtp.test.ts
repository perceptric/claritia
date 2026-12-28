// Emails over SMTP (relay/smtp.mjs), with a real SMTP client and by hand: what the API is given, every recipient on
// their own, an unsubscribe link kept, a repeat with the same key, and which refusals say "later" and which say "no".
import assert from "node:assert/strict";
import { connect, type AddressInfo } from "node:net";
import { after, test } from "node:test";
// @ts-expect-error nodemailer carries no types here.
import nodemailer from "nodemailer";
// @ts-expect-error Plain JavaScript modules.
import { createSmtp, emailId } from "../relay/smtp.mjs";
import { headerName, LIMITS, parseSend } from "../src/lib/emails/txInput.ts";

const KEY = "clr_" + "k".repeat(40);
type Send = Record<string, unknown> & { to: string; idempotency_key: string };
type Answer = { status: number; body: unknown };
const closers: (() => void)[] = [];
after(() => closers.forEach((c) => c()));

async function start(answer: (sends: Send[], call: number) => Answer | Promise<Answer> = (s) => ({ status: 202, body: { data: s.map((x, i) => ({ id: `m-${i}`, to: x.to, status: "queued" })) } }), keys: Record<string, string> = {}) {
  const calls: { key: string; sends: Send[] }[] = [];
  const server = createSmtp({
    waits: [1, 1],
    checkKey: async (k: string) => keys[k] ?? (k === KEY ? "ok" : k === "down" ? Promise.reject(new Error("db")) : "no"),
    post: async (key: string, sends: Send[]) => (calls.push({ key, sends }), answer(sends, calls.length)),
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  closers.push(() => server.close());
  const port = (server.server.address() as AddressInfo).port;
  const client = (user = "Sign In", pass = KEY) => nodemailer.createTransport({ host: "127.0.0.1", port, secure: false, ignoreTLS: true, auth: { user, pass } });
  return { calls, port, client };
}
const mail = { from: "Bright Search <hi@acme.com>", to: "ana@x.co", subject: "Your code", html: "<p>123 456</p>", text: "123 456" };
const codeOf = (p: Promise<unknown>) => p.then(() => 250, (e: { responseCode?: number }) => e.responseCode);

test("a message becomes a send the API takes, under the username, from its own address", async () => {
  const s = await start();
  await s.client().sendMail({ ...mail, replyTo: "sam@acme.com", headers: { "List-Unsubscribe": "<https://acme.com/u/1>", "List-Unsubscribe-Post": "List-Unsubscribe=One-Click", "X-Ref": "42" }, attachments: [{ filename: "a/b.txt", content: "hello" }] });
  const { key, sends } = s.calls[0]!;
  assert.equal(key, KEY);
  const m = sends[0]!;
  assert.deepEqual([m.email, m.to, m.from, m.from_name, m.subject, m.reply_to, m.retry_unclear], ["sign-in", "ana@x.co", "hi@acme.com", "Bright Search", "Your code", "sam@acme.com", true]);
  assert.match(String(m.html), /<p>123 456<\/p>/);
  assert.match(String(m.text), /123 456/);
  const p = parseSend(m);
  assert.ok("input" in p, JSON.stringify(p));
  assert.equal(p.input.headers?.["List-Unsubscribe"], "<https://acme.com/u/1>");
  assert.equal(p.input.headers?.["List-Unsubscribe-Post"], "List-Unsubscribe=One-Click");
  assert.equal(Buffer.from(p.input.attachments![0]!.content!, "base64").toString(), "hello");
  assert.ok(!p.input.attachments![0]!.filename.includes("/"));
});

test("accents survive, text alone gets a body, and each recipient gets their own send", async () => {
  const s = await start();
  await s.client().sendMail({ from: "Björk <hi@acme.com>", to: "ana@x.co, ANA@x.co", cc: "leo@x.co", bcc: "sam@x.co", subject: "Olá, é você", text: "1 < 2 é\nnext" });
  const { sends } = s.calls[0]!;
  assert.deepEqual(sends.map((x) => x.to).sort(), ["ana@x.co", "leo@x.co", "sam@x.co"]);
  assert.equal(new Set(sends.map((x) => x.idempotency_key)).size, 3);
  assert.deepEqual([sends[0]!.from_name, sends[0]!.subject], ["Björk", "Olá, é você"]);
  assert.match(String(sends[0]!.html), /1 &lt; 2 é\nnext/);
  assert.ok(sends.every((x) => "input" in parseSend(x) && !("cc" in x) && !("bcc" in x)));
});

test("no key, a wrong key, an expired one or one that can't send: nothing is taken", async () => {
  const s = await start(undefined, { old: "expired", read: "scope" });
  for (const pass of ["wrong", "old", "read"]) assert.equal(await codeOf(s.client("x", pass).sendMail(mail)), 535, pass);
  assert.equal(await codeOf(s.client("x", "down").sendMail(mail)), 454, "a database that's away isn't a wrong key");
  const open = nodemailer.createTransport({ host: "127.0.0.1", port: s.port, secure: false, ignoreTLS: true });
  assert.equal(await codeOf(open.sendMail(mail)), 530, "never an open relay");
  assert.equal(s.calls.length, 0);
});

test("the API being away is tried again with the same keys, then says later", async () => {
  const back = await start((x, n) => (n < 3 ? { status: 503, body: null } : { status: 202, body: { data: x.map((y) => ({ id: "m", to: y.to })) } }));
  await back.client().sendMail(mail);
  assert.equal(back.calls.length, 3);
  assert.equal(new Set(back.calls.map((c) => c.sends[0]!.idempotency_key)).size, 1);
  const gone = await start(() => Promise.reject(new Error("ECONNREFUSED")));
  assert.equal(await codeOf(gone.client().sendMail(mail)), 451);
  assert.equal(gone.calls.length, 3);
});

test("a refusal says why: limits are later, a domain that isn't ready is no, and some of many is named", async () => {
  const say = (type: string, message: string, status = 202) => (x: Send[]) => ({ status, body: status === 202 ? { data: x.map((y, i) => (i ? { id: "m", to: y.to } : { to: y.to, error: { type, code: "x", message } })) } : { error: { type, message } } });
  assert.equal(await codeOf((await start(say("rate_limit_error", "Slow down", 429))).client().sendMail(mail)), 451);
  assert.equal(await codeOf((await start(say("rate_limit_error", "Today's limit"))).client().sendMail(mail)), 451);
  const no = await start(say("permission_error", "acme.com isn't ready to send."));
  await assert.rejects(no.client().sendMail(mail), /554 acme\.com isn't ready/);
  await assert.rejects(no.client().sendMail({ ...mail, to: "ana@x.co, leo@x.co" }), /1 of 2 recipients refused \(ana@x\.co\)/);
  assert.equal(no.calls.length, 2, "a no isn't tried again");
});

test("pictures inside the message, no subject and an oversized message are refused", async () => {
  const s = await start();
  await assert.rejects(s.client().sendMail({ ...mail, html: '<img src="cid:logo">', attachments: [{ filename: "l.png", content: "x", cid: "logo" }] }), /Pictures inside/);
  await assert.rejects(s.client().sendMail({ ...mail, subject: "" }), /no Subject/);
  assert.equal(await codeOf(s.client().sendMail({ ...mail, attachments: [{ filename: "big.bin", content: Buffer.alloc(12 * 1024 * 1024) }] })), 552);
  assert.equal(s.calls.length, 0);
});

test("a hand-written client: AUTH PLAIN on one line, and the same message twice has the same key", async () => {
  const s = await start();
  const session = () =>
    new Promise<string[]>((done, fail) => {
      const c = connect(s.port, "127.0.0.1");
      const codes: string[] = [];
      const lines = [
        "EHLO app",
        `AUTH PLAIN ${Buffer.from(`\0codes\0${KEY}`).toString("base64")}`,
        "MAIL FROM:<hi@acme.com>",
        "RCPT TO:<ana@x.co>",
        "DATA",
        "From: Acme <hi@acme.com>\r\nTo: ana@x.co\r\nSubject: Hi\r\nMessage-ID: <1@acme.com>\r\n\r\n..dots\r\n.",
        "QUIT",
      ];
      let buf = "";
      c.on("data", (d) => {
        buf += d;
        // One whole reply: its last line has a space after the code.
        while (/^(?:\d{3}-.*\r\n)*\d{3} .*\r\n/.test(buf)) {
          const [reply] = /^(?:\d{3}-.*\r\n)*\d{3} .*\r\n/.exec(buf)!;
          buf = buf.slice(reply.length);
          codes.push(reply.trim().split("\r\n").at(-1)!.slice(0, 3));
          const next = lines.shift();
          if (next) c.write(`${next}\r\n`);
        }
      });
      c.on("error", fail);
      c.on("close", () => done(codes));
    });
  assert.deepEqual(await session(), ["220", "250", "235", "250", "250", "354", "250", "221"]);
  await session();
  assert.equal(s.calls[0]!.sends[0]!.email, "codes");
  assert.match(String(s.calls[0]!.sends[0]!.text), /^\.dots/);
  assert.equal(s.calls[0]!.sends[0]!.idempotency_key, s.calls[1]!.sends[0]!.idempotency_key);
});

test("usernames as email IDs, and every header SMTP keeps is one the API takes", async () => {
  assert.deepEqual(["Sign In", "me@acme.com", "", "--", "x".repeat(80)].map(emailId), ["sign-in", "me-acme-com", "smtp", "smtp", "x".repeat(50)]);
  const s = await start();
  const names = ["List-Unsubscribe", "List-ID", "List-Help", "In-Reply-To", "References", "Auto-Submitted", "Precedence", "Feedback-ID"];
  await s.client().sendMail({ ...mail, headers: Object.fromEntries([...Array.from({ length: 12 }, (_, i) => [`X-N${i}`, "1"]), ...names.map((n) => [n, "<https://acme.com/1>"])]) });
  const got = Object.keys(s.calls[0]!.sends[0]!.headers as object);
  assert.equal(got.length, LIMITS.headers);
  assert.ok(names.every((n) => got.includes(n.toLowerCase())), got.join());
  assert.ok(got.every((h) => headerName(h)));
});
