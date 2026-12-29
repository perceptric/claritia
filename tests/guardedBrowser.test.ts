// The browser that opens customers' addresses never connects to a private one (src/lib/guardedBrowser.ts): not through
// a redirect, which the page's request check never sees, nor through a name, a frame or a WebSocket. Every connection is
// checked where it's opened. Skips when no Chromium is installed.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { createServer } from "node:http";
import { connect, Socket, type AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import { guardedBrowser, publicProxy } from "../src/lib/guardedBrowser.ts";

const chromiumPath = process.env.CHROMIUM_PATH || "/opt/pw-browsers/chromium";
const skip = !existsSync(chromiumPath) && "no Chromium";

let hits: string[] = [];
const inside = createServer((q, r) => (hits.push(q.url!), r.writeHead(200, { "content-type": "text/html", "access-control-allow-origin": "*" }).end("INTERNAL SECRET")));
inside.on("upgrade", (q, s) => (hits.push(`ws ${q.url}`), s.destroy()));
let port = 0;
before(() => new Promise<void>((r) => inside.listen(0, "127.0.0.1", () => ((port = (inside.address() as AddressInfo).port), r()))));
after(() => (inside.closeAllConnections(), inside.close()));

/** One SOCKS5 request through the proxy: its answer code (0 is connected). */
function ask(proxy: number, host: string, to: number, type: "name" | "v4" = "name"): Promise<number> {
  return new Promise((resolve, reject) => {
    const s = connect(proxy, "127.0.0.1", () => s.write(Buffer.from([5, 1, 0])));
    s.on("error", reject);
    s.once("data", () => {
      const at = type === "v4" ? Buffer.from([1, ...host.split(".").map(Number)]) : Buffer.concat([Buffer.from([3, host.length]), Buffer.from(host)]);
      s.write(Buffer.concat([Buffer.from([5, 1, 0]), at, Buffer.from([to >> 8, to & 255])]));
      s.once("data", (b) => (s.destroy(), resolve(b[1]!)));
    });
  });
}

test("the proxy refuses private addresses, written out or behind a name, and says so", async () => {
  hits = [];
  const blocked: string[] = [];
  const p = await publicProxy((h) => blocked.push(h));
  try {
    for (const h of ["127.0.0.1", "localhost", "169.254.169.254", "10.0.0.8", "db.internal", "::1"]) assert.equal(await ask(p.port, h, port), 2, h);
    assert.equal(await ask(p.port, "127.0.0.1", port, "v4"), 2);
    assert.equal(blocked.length, 7);
    assert.equal(hits.length, 0);
  } finally {
    p.close();
  }
});

test("a public address is connected, with what was sent before the answer; one that isn't there is refused", async () => {
  hits = [];
  const p = await publicProxy(undefined, () => new Socket());
  try {
    const got = await new Promise<string>((resolve, reject) => {
      const s = connect(p.port, "127.0.0.1", () => s.write(Buffer.concat([Buffer.from([5, 1, 0, 5, 1, 0, 1, 127, 0, 0, 1, port >> 8, port & 255]), Buffer.from("GET /early HTTP/1.1\r\nhost: x\r\nconnection: close\r\n\r\n")])));
      const all: Buffer[] = [];
      s.on("data", (b) => all.push(b)).on("end", () => resolve(Buffer.concat(all).toString("latin1"))).on("error", reject);
    });
    assert.match(got, /HTTP\/1.1 200 OK[^]*INTERNAL SECRET/);
    assert.deepEqual(hits, ["/early"]);
    assert.equal(await ask(p.port, "127.0.0.1", 1), 5);
  } finally {
    p.close();
  }
});

test("a redirect, a frame, a fetch and a WebSocket to a private address never arrive", { skip, timeout: 60_000 }, async () => {
  hits = [];
  // The page itself comes from the test's own answer; only what it goes on to open is real.
  const browser = await guardedBrowser({ executablePath: chromiumPath });
  try {
    const page = await browser.newPage();
    const to = `http://127.0.0.1:${port}`;
    await page.route("http://site.test/**", (route) =>
      route.request().url().endsWith("/go")
        ? route.fulfill({ status: 302, headers: { location: `${to}/redirect` } })
        : route.fulfill({ contentType: "text/html", body: `<iframe src="${to}/frame"></iframe><script>fetch("${to}/fetch").catch(()=>{});new WebSocket("ws://127.0.0.1:${port}/socket")</script>` }));
    await page.goto("http://site.test/").catch(() => undefined);
    await page.waitForTimeout(1000);
    await assert.rejects(page.goto("http://site.test/go"));
    await assert.rejects(page.goto(`http://localhost:${port}/direct`));
    assert.deepEqual(hits, []);
  } finally {
    await browser.close();
  }
});

test("on localhost (allowPrivate, for tests) it connects directly", { skip, timeout: 60_000 }, async () => {
  const browser = await guardedBrowser({ executablePath: chromiumPath, allowPrivate: true });
  try {
    const page = await browser.newPage();
    await page.goto(`http://127.0.0.1:${port}/ok`);
    assert.match(await page.content(), /INTERNAL SECRET/);
  } finally {
    await browser.close();
  }
});

test("every browser our servers open for customers is the guarded one", async () => {
  const { readdirSync, readFileSync, statSync } = await import("node:fs");
  const walk = (dir: string): string[] => readdirSync(dir).flatMap((f) => (f === "node_modules" ? [] : statSync(`${dir}/${f}`).isDirectory() ? walk(`${dir}/${f}`) : /\.tsx?$/.test(f) ? [`${dir}/${f}`] : []));
  assert.deepEqual(["src", "worker", "worker-intel"].flatMap(walk).filter((p) => /chromium\.launch/.test(readFileSync(p, "utf8"))), ["src/lib/guardedBrowser.ts"]);
});
