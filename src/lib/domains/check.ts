// Checking a custom link domain (docs/sharing-plan.md step 4, docs/landing-sites-plan.md section 2): does its DNS
// point at Claritia, is its secure link ready (Traefik on our server got it a certificate), and what its state
// becomes. Runs on the server and in the worker; the resolver and the HTTPS probe can be swapped for tests.

import { safeFetch } from "../safeFetch.ts";
import dns from "node:dns/promises";

export type Resolver = { cname: (h: string) => Promise<string[]>; a: (h: string) => Promise<string[]> };
export const systemResolver: Resolver = { cname: (h) => dns.resolveCname(h), a: (h) => dns.resolve4(h) };

export type DomainState = "pending" | "active" | "failed";

/** The address a custom domain's CNAME points at: the app's own host, which points straight at the server. */
export const linkTarget = () => process.env.LINK_DOMAIN_TARGET?.trim() || "app.tryclaritia.com";

/** Whether the secure link answers: true only when https://<host>/api/version is Claritia's answer. */
export type Probe = (host: string) => Promise<boolean>;
const PROBE_TIMEOUT_MS = 5_000;
const OK = 200;

/**
 * The HTTPS probe: `https://<host>/api/version` answers 200 with Claritia's version answer (it has `commit`), over a
 * certificate Node trusts (fetch verifies TLS; an expired, self-signed or wrong-host certificate fails). Redirects,
 * timeouts, other servers' pages and every error are "not ready", never a throw.
 */
export async function secureReady(host: string, o: { fetcher?: typeof fetch; timeoutMs?: number } = {}): Promise<boolean> {
  try {
    const res = await (o.fetcher ?? safeFetch)(`https://${host}/api/version`, { redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(o.timeoutMs ?? PROBE_TIMEOUT_MS) });
    if (res.status !== OK) return false;
    const body = (await res.json()) as unknown;
    return !!body && typeof body === "object" && !Array.isArray(body) && "commit" in body;
  } catch {
    return false;
  }
}
export const systemProbe: Probe = (host) => secureReady(host);

/** Whether Traefik on this server is set up to get certificates for custom domains (docs/landing-sites-plan.md 6). */
export const certificatesOn = () => !!process.env.TRAEFIK_PROVIDER_KEY?.trim();

const quiet = <T>(p: Promise<T[]>) => p.catch(() => [] as T[]);
const bare = (h: string) => h.toLowerCase().replace(/\.$/, "");

/**
 * Whether `host` points at `target`: a CNAME to it (directly, or through one more name), or the same IPv4 address
 * (a provider that flattens CNAMEs). Any DNS error is "not yet", never a throw.
 */
export async function pointsAt(host: string, target: string, r: Resolver = systemResolver): Promise<boolean> {
  const t = bare(target);
  const first = (await quiet(r.cname(host))).map(bare);
  if (first.includes(t)) return true;
  for (const next of first.slice(0, 2)) if ((await quiet(r.cname(next))).map(bare).includes(t)) return true;
  const [mine, theirs] = await Promise.all([quiet(r.a(host)), quiet(r.a(t))]);
  return mine.length > 0 && mine.some((ip) => theirs.includes(ip));
}

/**
 * The next state from a check. It serves only with both the DNS and the certificate; a domain that served and whose
 * DNS now points elsewhere stops ('failed') until it points back. `cert` is null when the certificate wasn't asked
 * (the DNS doesn't point at us, so the probe would reach someone else): the last answer stands.
 */
export function nextState(o: { status: DomainState; certOk: boolean }, dnsOk: boolean, cert: boolean | null): { status: DomainState; certOk: boolean } {
  const certOk = cert ?? o.certOk;
  if (dnsOk && certOk) return { status: "active", certOk };
  if (o.status === "active" || o.status === "failed") return { status: dnsOk ? o.status : "failed", certOk };
  return { status: "pending", certOk };
}

/** The plain line for a domain that isn't serving yet, or null when it is. */
export function domainError(host: string, target: string, dnsOk: boolean, certOk: boolean): string | null {
  if (!dnsOk) return `The CNAME record for ${host} doesn't point to ${target} yet.`;
  if (certOk) return null;
  if (!certificatesOn()) return "SSL certificates aren't available on this server yet.";
  return "Waiting for the SSL certificate. It's usually issued a few minutes after DNS verification.";
}
