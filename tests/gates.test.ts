import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { isRefused } from "../src/lib/errors.ts";
import { parseObject } from "../src/lib/body.ts";
import { isPrivateAddress, hostIsPrivate } from "../src/lib/privateNet.ts";
import { publicSocket, safeFetch } from "../src/lib/safeFetch.ts";
import { cleanDeep, cleanText, clip, gateFetch } from "../src/lib/text.ts";

// The gates every request, database call and outgoing connection passes through, and that nothing goes around them.

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    if (f === "node_modules") return [];
    return statSync(p).isDirectory() ? walk(p) : /\.tsx?$/.test(f) ? [p] : [];
  });
const files = ["src", "worker", "worker-intel"].flatMap(walk).map((path) => ({ path, text: readFileSync(path, "utf8") }));

test("every database client is made with the text gate", () => {
  const made = files.filter((f) => /\bcreateClient\(/.test(f.text));
  assert.ok(made.length >= 4);
  for (const f of made) assert.equal(f.text.match(/\bcreateClient\(/g)!.length, f.text.match(/global: \{ fetch: gateFetch/g)?.length, `${f.path}: add global: { fetch: gateFetch }`);
});

test("every route reads its JSON body through src/lib/body.ts", () => {
  // These two take a list as well as an object, and check it themselves.
  const FINE = /v1\/emails\/send(-batch)?\/route\.ts$/;
  const bad = files.filter((f) => /\/route\.ts$/.test(f.path) && /\b(request|req)\.json\(\)/.test(f.text) && !FINE.test(f.path));
  assert.deepEqual(bad.map((f) => f.path), []);
});

test("a file that checks a customer's address connects through safeFetch or publicSocket", () => {
  // They only check: they save the address, or read it with fetchText, or load it in a browser that checks each request.
  const CHECK_ONLY = /(privateNet|brand\/scan|api\/forms\/(scan|destination)\/route)\.ts$|worker\/(runner|explorer)\.ts$/;
  const asks = files.filter((f) => /hostIsPrivate|cachedHostCheck/.test(f.text) && !CHECK_ONLY.test(f.path));
  assert.ok(asks.length >= 10);
  for (const f of asks) assert.match(f.text, /safeFetch|publicSocket/, f.path);
});

test("text the database refuses is cleaned; everything else is untouched", () => {
  assert.equal(cleanText("a\0b"), "ab");
  assert.equal(cleanText("a\ud83d"), "a\ufffd");
  assert.equal(cleanText("\ude00b"), "\ufffdb");
  assert.equal(cleanText("José 😀 日本 👩‍👩‍👧"), "José 😀 日本 👩‍👩‍👧");
  const at = new Date();
  assert.deepEqual(cleanDeep({ "k\0": ["x\0", 1, null, { y: "\ud83d" }], at }), { k: ["x", 1, null, { y: "\ufffd" }], at });
  assert.equal(clip("ab😀", 3), "ab");
  assert.equal(clip("ab😀", 4), "ab😀");
});

test("the gate cleans a database call's body and filters, leaves other calls alone, and logs an ignored error", async () => {
  const real = globalThis.fetch;
  const log = console.error;
  const calls: { url: string; body: unknown }[] = [];
  const logged: string[] = [];
  let answer = () => Response.json({});
  globalThis.fetch = (async (u: string, i?: RequestInit) => (calls.push({ url: u, body: i?.body }), answer())) as typeof fetch;
  console.error = (m: string) => void logged.push(m);
  try {
    await gateFetch("https://db/rest/v1/rpc/x", { method: "POST", body: JSON.stringify({ a: "x\0y", b: "\\u0000" }) });
    assert.deepEqual(JSON.parse(String(calls[0]!.body)), { a: "xy", b: "\\u0000" });
    const same = `{"a": "caf\u00e9 😀",  "b": 12345678901234567890}`;
    await gateFetch("https://db/rest/v1/t?name=eq.a%00b", { method: "POST", body: same });
    assert.equal(calls[1]!.body, same);
    assert.equal(calls[1]!.url, "https://db/rest/v1/t?name=eq.ab");
    await gateFetch("https://db/storage/v1/object/x", { method: "POST", body: '"\\u0000"' });
    assert.equal(calls[2]!.body, '"\\u0000"');
    answer = () => Response.json({ code: "P0001", message: "our words" }, { status: 400 });
    await gateFetch("https://db/rest/v1/rpc/x", { method: "POST", body: "{}" });
    assert.deepEqual(logged, []);
    answer = () => Response.json({ code: "57014", message: "ana@acme.com" }, { status: 500 });
    const res = await gateFetch("https://db/rest/v1/rpc/x?q=ana", { method: "POST", body: "{}" });
    assert.equal(((await res.json()) as { code: string }).code, "57014");
    assert.deepEqual(logged, ["database: POST rpc/x answered 500 57014"]);
  } finally {
    globalThis.fetch = real;
    console.error = log;
  }
});

test("only an object is a body; a refused value is told apart from an outage and a waiting migration", () => {
  for (const t of ["null", "[]", "1", '"x"', "", "{"]) assert.equal(parseObject(t), null, t);
  assert.deepEqual(parseObject('{"a":1}'), { a: 1 });
  for (const code of ["22P05", "22P02", "22001", "23502", "23514"]) assert.ok(isRefused({ code }), code);
  for (const code of ["57014", "08006", "42P01", "42703", "PGRST204", "PGRST202", "53300", "40001", "", undefined]) assert.ok(!isRefused({ code }), String(code));
});

test("private addresses are found however they're written", async () => {
  for (const ip of ["127.0.0.1", "10.1.2.3", "169.254.169.254", "192.0.0.1", "198.18.0.1", "198.19.255.1", "::1", "::", "::ffff:127.0.0.1", "::ffff:7f00:1", "::FFFF:A9FE:A9FE", "0:0:0:0:0:ffff:7f00:1", "::7f00:1", "64:ff9b::7f00:1", "64:ff9b:1::1", "2002:7f00:1::", "fe80::1%eth0", "fec0::1", "fc00::1", "fd12::1", "ff02::1"]) assert.ok(isPrivateAddress(ip), ip);
  for (const ip of ["93.184.216.34", "198.20.0.1", "192.0.1.1", "2606:4700::1111", "::ffff:5db8:d822", "64:ff9b::5db8:d822", "2002:5db8:d822::1"]) assert.ok(!isPrivateAddress(ip), ip);
  for (const h of ["localhost.", "db.internal.", "[::ffff:7f00:1]"]) assert.ok(await hostIsPrivate(h), h);
});

test("safeFetch refuses a private address first, after a redirect, and when the name's answer changes", async () => {
  let hits = 0;
  const server = createServer((_q, r) => (hits++, r.end("secret")));
  await new Promise<void>((r) => server.listen(0, r));
  const port = (server.address() as { port: number }).port;
  const real = globalThis.fetch;
  try {
    for (const u of [`http://127.0.0.1:${port}/`, `http://localhost:${port}/`, `http://[::ffff:7f00:1]:${port}/`, "file:///etc/passwd"]) await assert.rejects(safeFetch(u), u);
    // A page on the public internet that redirects inside.
    const seen: string[] = [];
    globalThis.fetch = (async (u: URL, i?: RequestInit) => (seen.push(`${i?.method ?? "GET"} ${u.href} ${new Headers(i?.headers).get("authorization")}`), u.hostname === "a.test" ? new Response(null, { status: 302, headers: { location: "https://b.test/x" } }) : new Response(null, { status: 301, headers: { location: `http://127.0.0.1:${port}/` } }))) as unknown as typeof fetch;
    await assert.rejects(safeFetch("https://a.test/", { method: "POST", body: "x", headers: { authorization: "k" } }), /private network/);
    assert.deepEqual(seen, ["POST https://a.test/ k", "GET https://b.test/x null"]);
    assert.equal((await safeFetch("https://a.test/", { redirect: "manual" })).status, 302);
  } finally {
    globalThis.fetch = real;
  }
  // Names whose DNS answer is this machine: the connection itself refuses, whatever an earlier look-up said.
  const { publicLookup } = await import("../src/lib/safeFetch.ts");
  const err = await new Promise<Error | null>((r) => publicLookup("localhost", {}, (e) => r(e)));
  assert.equal((err as { code?: string }).code, "EPRIVATE");
  assert.throws(() => publicSocket().connect(port, "127.0.0.1"), /private network/);
  assert.equal(hits, 0);
  server.close();
});

// Ratchets: how many places on the server swallow an error without a word. Lower a number when you fix one; never raise it.
const server = files.filter((f) => /\.ts$/.test(f.path) && !/src\/(components|lib\/(forms\/(element|extras)|studio\/runtime))/.test(f.path));
const count = (re: RegExp) => server.reduce((n, f) => n + (f.text.match(re)?.length ?? 0), 0);
test("no new empty catch, and no new dropped rejection, on the server", () => {
  const empty = count(/catch(?: \(\w+\))? \{\s*\}/g);
  const dropped = count(/\.catch\(\(\) => (?:\{\}|undefined)\)/g);
  assert.ok(empty <= MAX_EMPTY, `${empty} empty catches, at most ${MAX_EMPTY}: log it, or answer it`);
  assert.ok(dropped <= MAX_DROPPED, `${dropped} dropped rejections, at most ${MAX_DROPPED}: log it, or answer it`);
});
const MAX_EMPTY = 23;
const MAX_DROPPED = 83;
