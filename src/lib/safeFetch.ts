// The one way our servers open a connection to an address a customer gave: a webhook, their site, their CMS, their
// database. hostIsPrivate looks a name up and the connection looks it up again, so a name could answer with a public
// address the first time and a private one the second; and a public page can redirect to a private one. Here the check
// is part of the connection: the address checked is the address connected to, on every redirect.
// tests/gates.test.ts fails on a file that asks hostIsPrivate and then connects another way.
import { lookup } from "node:dns";
import { isIP, Socket, type LookupFunction } from "node:net";
import { Agent } from "undici";
import { isPrivateAddress, LOCAL_NAMES } from "./privateNet.ts";

const MAX_HOPS = 5;
const refuse = () => Object.assign(new Error("That address is on a private network."), { code: "EPRIVATE" });

/** A DNS lookup that fails when any answer is a private address. */
export const publicLookup: LookupFunction = (host, options, done) =>
  lookup(host, { ...options, all: true }, (error, all) => {
    if (error) return done(error, "", 0);
    if (!all.length || all.some((a) => isPrivateAddress(a.address))) return done(refuse(), "", 0);
    if (options.all) return done(null, all);
    done(null, all[0]!.address, all[0]!.family);
  });

/** Names and addresses that need no lookup, so publicLookup never sees them. */
function checkHost(host: string) {
  const bare = host.replace(/^\[|\]$/g, "");
  if (LOCAL_NAMES.test(bare) || (isIP(bare) && isPrivateAddress(bare))) throw refuse();
}

let agent: Agent | undefined;
// Node's own fetch with our lookup, so its Response is the usual one.
const connect = (url: URL, init: RequestInit) => fetch(url, { ...init, dispatcher: (agent ??= new Agent({ connect: { lookup: publicLookup } })) } as RequestInit);

/** fetch that never reaches a private address, first or after a redirect. */
export const safeFetch: typeof fetch = async (input, init = {}) => {
  let url = new URL(input instanceof Request ? input.url : input);
  let at: RequestInit = { ...init, redirect: "manual" };
  for (let hop = 0; ; hop++) {
    if (!/^https?:$/.test(url.protocol)) throw new Error("Only http and https addresses.");
    checkHost(url.hostname);
    const res = await connect(url, at);
    const to = [301, 302, 303, 307, 308].includes(res.status) ? res.headers.get("location") : null;
    if (!to || init.redirect === "manual") return res;
    await res.body?.cancel();
    if (init.redirect === "error" || hop >= MAX_HOPS) throw new Error("Too many redirects.");
    const next = new URL(to, url);
    const headers = new Headers(at.headers);
    if (next.origin !== url.origin) for (const h of ["authorization", "cookie", "proxy-authorization"]) headers.delete(h);
    // As browsers do: a POST that's redirected becomes a GET, except on 307 and 308.
    if (res.status === 303 || (res.status < 303 && at.method?.toUpperCase() === "POST")) {
      for (const h of ["content-type", "content-length"]) headers.delete(h);
      at = { ...at, method: at.method?.toUpperCase() === "HEAD" ? "HEAD" : "GET", body: undefined };
    }
    at = { ...at, headers };
    url = next;
  }
};

/** The start of an answer as text, reading no more than that: a customer's server can answer with any amount. */
export async function headOf(res: Response, bytes: number): Promise<string> {
  const reader = res.body?.getReader();
  const parts: Uint8Array[] = [];
  let n = 0;
  try {
    while (reader && n < bytes) {
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value);
      n += value.length;
    }
  } catch {
    // Cut off: what came is enough.
  }
  await reader?.cancel().catch(() => undefined);
  return Buffer.concat(parts).subarray(0, bytes).toString("utf8");
}

/** A socket for a database client that never connects to a private address (pg's `stream`). */
export function publicSocket(): Socket {
  const s = new Socket();
  const open = s.connect.bind(s) as (o: { host: string; port: number; lookup: LookupFunction }) => Socket;
  s.connect = ((port: number, host: string) => {
    checkHost(host);
    return open({ host, port, lookup: publicLookup });
  }) as Socket["connect"];
  return s;
}
