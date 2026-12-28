// Private and local addresses our servers must never reach on a customer's say-so: the runner's browser, the
// Explorer, and server-side calls to addresses people type in (like a warehouse's host or a company's domain).
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

/** An IPv6 address as its eight 16-bit parts. The URL parser writes every spelling of one the same way. */
function parts(ip: string): number[] {
  const [head, tail] = new URL(`http://[${ip.split("%")[0]}]`).hostname.slice(1, -1).split("::");
  const nums = (s: string | undefined) => (s ? s.split(":").map((x) => parseInt(x, 16)) : []);
  const [h, t] = [nums(head), nums(tail)];
  return [...h, ...Array<number>(8 - h.length - t.length).fill(0), ...t];
}
const v4 = (hi: number, lo: number) => `${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`;

export function isPrivateAddress(ip: string): boolean {
  const v = isIP(ip);
  if (v === 4) {
    const [a, b, c] = ip.split(".").map(Number) as [number, number, number];
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 192 && b === 0 && c === 0) || (a === 198 && (b === 18 || b === 19)) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  if (v === 6) {
    const p = parts(ip);
    const lead = p.slice(0, 6).join(",");
    // An IPv4 address inside an IPv6 one: ::1.2.3.4, ::ffff:1.2.3.4, 64:ff9b::1.2.3.4 (NAT64) and 2002:0102:0304:: (6to4).
    if (lead === "0,0,0,0,0,0" || lead === "0,0,0,0,0,65535" || lead === "100,65435,0,0,0,0") return isPrivateAddress(v4(p[6]!, p[7]!));
    if (p[0] === 0x2002) return isPrivateAddress(v4(p[1]!, p[2]!));
    // Private (fc00::/7), link-local and site-local (fe80::/9), multicast (ff00::/8) and local NAT64 (64:ff9b:1::/48).
    return (p[0]! & 0xfe00) === 0xfc00 || (p[0]! & 0xff80) === 0xfe80 || p[0]! >= 0xff00 || (p[0] === 0x64 && p[1] === 0xff9b && p[2] === 1);
  }
  return false;
}

export const LOCAL_NAMES = /(^|\.)(localhost|local|internal|localdomain|home\.arpa)\.?$/i;

/** True when a host name is local, or any address it points to is private. A name that doesn't resolve isn't private. */
export async function hostIsPrivate(host: string, resolve: typeof lookup = lookup): Promise<boolean> {
  const bare = host.replace(/^\[|\]$/g, "");
  if (LOCAL_NAMES.test(bare)) return true;
  if (isIP(bare)) return isPrivateAddress(bare);
  try {
    const all = await resolve(bare, { all: true });
    return all.some((a) => isPrivateAddress(a.address));
  } catch {
    return false;
  }
}

/** hostIsPrivate with each host looked up once, for a run or an exploration that asks about the same hosts again and again. */
export function cachedHostCheck(): (host: string) => Promise<boolean> {
  const checks = new Map<string, Promise<boolean>>();
  return (host) => {
    if (!checks.has(host)) checks.set(host, hostIsPrivate(host));
    return checks.get(host)!;
  };
}
