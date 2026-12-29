// A customer's site can't fill the server's memory: a file is read up to its limit, and the rest is never asked for.
import assert from "node:assert/strict";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import { fetchText } from "../src/lib/brand/fetchSite.ts";
import { readUpTo } from "../src/lib/readUpTo.ts";

const MB = 1024 * 1024;
const HUGE = 100;
let sent = 0;
const site = http.createServer(async (_, res) => {
  res.writeHead(200, { "content-type": "text/css" });
  for (sent = 0; sent < HUGE && !res.destroyed; sent++) if (!res.write(Buffer.alloc(MB, "a"))) await new Promise((r) => (res.once("drain", r), res.once("close", r)));
  res.end();
});
let base = "";
const real = globalThis.fetch;
before(async () => {
  await new Promise<void>((r) => site.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(site.address() as AddressInfo).port}/`;
});
after(() => {
  globalThis.fetch = real;
  site.closeAllConnections();
  site.close();
});

test("a huge file is read up to the limit and the rest never arrives", async () => {
  // Only the address is swapped: safeFetch refuses this computer's own.
  globalThis.fetch = ((_: unknown, init: RequestInit) => real(base, { signal: init.signal })) as typeof fetch;
  const r = await fetchText("http://8.8.8.8/a.css", "text/css", 2 * MB, 5000);
  assert.equal(r?.text.length, 2 * MB);
  assert.ok(sent < HUGE / 2, `the site sent ${sent} MB`);
});

test("a file under the limit is whole, one over says so, and an empty answer is empty", async () => {
  assert.deepEqual(await readUpTo(new Response("abc"), 3), { bytes: new TextEncoder().encode("abc"), cut: false });
  assert.deepEqual(await readUpTo(new Response("abcd"), 3), { bytes: new TextEncoder().encode("abc"), cut: true });
  assert.deepEqual(await readUpTo(new Response(null), 3), { bytes: new Uint8Array(), cut: false });
});
