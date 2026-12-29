// The browser our servers open customers' addresses in. Its page requests are checked before they leave (guardContext,
// scan.ts), but a redirect goes out without asking, and a name can answer differently the second time. So every
// connection goes through a small proxy on this machine, which checks the address it connects to, as safeFetch does.
import { createServer, type Socket } from "node:net";
import pw, { type Browser } from "playwright-core";
import { publicSocket } from "./safeFetch.ts";

// SOCKS5 (RFC 1928): the browser names a host and port, and the proxy opens the connection.
const V5 = 5;
const OK = 0;
const FAILED = 1;
const NOT_ALLOWED = 2;
const UNREACHABLE = 4;
const REFUSED = 5;
const NOT_CONNECT = 7;
const CODE: Record<string, number> = { EPRIVATE: NOT_ALLOWED, ENOTFOUND: UNREACHABLE, EAI_AGAIN: UNREACHABLE, ECONNREFUSED: REFUSED };
const CONNECT_MS = 30_000;

/** The host and port of a connect request, null while bytes are missing. */
function target(b: Buffer): { host: string; port: number; size: number } | null {
  if (b.length < 5) return null;
  const type = b[3];
  const [from, len] = type === 1 ? [4, 4] : type === 4 ? [4, 16] : [5, b[4]!];
  const end = from + len;
  if (b.length < end + 2) return null;
  const at = b.subarray(from, end);
  const host = type === 1 ? at.join(".") : type === 4 ? at.toString("hex").match(/.{4}/g)!.join(":") : at.toString("latin1");
  return { host, port: b.readUInt16BE(end), size: end + 2 };
}

/** The proxy, on this machine only. `onBlocked` hears each private host it refused; `socket` is for tests. */
export function publicProxy(onBlocked?: (host: string) => void, socket: () => Socket = publicSocket): Promise<{ port: number; close: () => void }> {
  const open = new Set<Socket>();
  const keep = (s: Socket) => (open.add(s), s.once("close", () => open.delete(s)));
  const server = createServer((client) => {
    keep(client);
    client.on("error", () => client.destroy());
    const reply = (code: number) => client.write(Buffer.from([V5, code, 0, 1, 0, 0, 0, 0, 0, 0]));
    let got = Buffer.alloc(0);
    let greeted = false;
    const read = (chunk: Buffer) => {
      got = Buffer.concat([got, chunk]);
      if (!greeted) {
        if (got.length < 2 || got.length < 2 + got[1]!) return;
        if (got[0] !== V5) return void client.destroy();
        got = got.subarray(2 + got[1]!);
        greeted = true;
        client.write(Buffer.from([V5, 0]));
      }
      const to = target(got);
      if (!to) return;
      client.off("data", read);
      client.pause();
      const refuse = (code: number) => {
        if (code === NOT_ALLOWED) onBlocked?.(to.host);
        reply(code);
        client.end();
      };
      if (got[1] !== 1) return refuse(NOT_CONNECT);
      const site = socket();
      keep(site);
      let connected = false;
      site.setTimeout(CONNECT_MS, () => connected || site.destroy(new Error("timeout")));
      site.on("error", (e: NodeJS.ErrnoException) => (connected ? client.destroy() : refuse(CODE[e.code ?? ""] ?? FAILED)));
      site.once("connect", () => {
        connected = true;
        site.setTimeout(0);
        reply(OK);
        if (got.length > to.size) site.write(got.subarray(to.size));
        site.pipe(client).pipe(site);
        client.once("close", () => site.destroy());
        site.once("close", () => client.destroy());
      });
      try {
        site.connect(to.port, to.host);
      } catch (e) {
        site.destroy();
        refuse(CODE[(e as { code?: string }).code ?? ""] ?? FAILED);
      }
    };
    client.on("data", read);
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () =>
      resolve({
        port: (server.address() as { port: number }).port,
        close: () => {
          server.close();
          for (const s of open) s.destroy();
        },
      }));
  });
}

/** Chromium that can't connect to a private address. `allowPrivate` (tests on localhost only) connects directly. */
export async function guardedBrowser(o: { executablePath?: string; allowPrivate?: boolean; onBlocked?: (host: string) => void }): Promise<Browser> {
  const proxy = o.allowPrivate ? null : await publicProxy(o.onBlocked);
  try {
    const browser = await pw.chromium.launch({
      headless: true,
      executablePath: o.executablePath || undefined,
      // WebRTC talks over UDP, which skips a proxy unless told not to.
      args: ["--disable-dev-shm-usage", ...(proxy ? ["--force-webrtc-ip-handling-policy=disable_non_proxied_udp"] : [])],
      // Chromium leaves this machine's own addresses out of a proxy unless they're put back in.
      ...(proxy ? { proxy: { server: `socks5://127.0.0.1:${proxy.port}`, bypass: "<-loopback>" } } : {}),
    });
    browser.once("disconnected", () => proxy?.close());
    return browser;
  } catch (e) {
    proxy?.close();
    throw e;
  }
}
