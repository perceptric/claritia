// Certificates for custom domains on our own server (docs/landing-sites-plan.md section 2). Traefik polls
// GET /api/domains/traefik?key=<TRAEFIK_PROVIDER_KEY> (its HTTP provider) and gets back one router per custom domain
// whose DNS points at us: Host(`<domain>`) on the websecure entry point, a certificate from TRAEFIK_RESOLVER (default
// letsencrypt), to the web app's service TRAEFIK_SERVICE (default claritia-web@docker). Traefik then asks Let's
// Encrypt for the certificate. Pure, for the route and the tests.

import { createHash, timingSafeEqual } from "node:crypto";

export const DEFAULT_RESOLVER = "letsencrypt";
export const DEFAULT_SERVICE = "claritia-web@docker";
export const ENTRY_POINT = "websecure";

export type TraefikRouter = { rule: string; entryPoints: string[]; service: string; tls: { certResolver: string } };
export type TraefikConfig = { http?: { routers: Record<string, TraefikRouter> } };

/** The longest host name DNS allows. */
const HOST_MAX = 253;
// A host name as the domain tables keep it: "go.acme.com" matches; "go.acme.com`)" and "a b.com" don't.
// https://regex101.com/?regex=%5E(%5Ba-z0-9%5D(%5Ba-z0-9-%5D%7B0%2C61%7D%5Ba-z0-9%5D)%3F%5C.)%2B%5Ba-z%5D%7B2%2C63%7D%24&testString=go.acme.com
const HOST = /^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

/** A router's name from its host, one name per host (a host never holds "_"): "go.acme.com" → "claritia_go_acme_com". */
export const routerName = (host: string) => `claritia_${host.split(".").join("_")}`;

/**
 * Traefik's dynamic configuration for these hosts: one router each, in the order given, each host once. A host that
 * isn't a plain host name never reaches a rule. No hosts gives `{}` (check: Traefik reads an empty answer as "no
 * routers" and keeps running).
 */
export function traefikConfig(hosts: string[], o: { resolver?: string; service?: string } = {}): TraefikConfig {
  const clean = [...new Set(hosts.map((h) => h.trim().toLowerCase()))].filter((h) => h.length <= HOST_MAX && HOST.test(h));
  if (clean.length === 0) return {};
  const routers = Object.fromEntries(
    clean.map((h): [string, TraefikRouter] => [routerName(h), { rule: `Host(\`${h}\`)`, entryPoints: [ENTRY_POINT], service: o.service || DEFAULT_SERVICE, tls: { certResolver: o.resolver || DEFAULT_RESOLVER } }]),
  );
  return { http: { routers } };
}

/** Whether `given` is the provider key, compared in constant time (both are hashed first, so length leaks nothing). */
export function keyMatches(given: string | null | undefined, expected: string | null | undefined): boolean {
  if (!expected || !given) return false;
  const digest = (s: string) => createHash("sha256").update(s).digest();
  return timingSafeEqual(digest(given), digest(expected));
}
