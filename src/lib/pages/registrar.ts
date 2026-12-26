// Who a domain is registered with, for Landing pages › Publishing's custom domain sheet (docs/landing-sites-plan.md
// section 9). One RDAP lookup through rdap.org (it forwards to the registry's own RDAP server), read for the registrar
// entity's name and the domain's name servers. The DNS page we link to is where the name servers say the records live:
// a GoDaddy domain on Cloudflare's name servers gets Cloudflare's dashboard. A lookup that's slow or fails answers
// null, and the sheet simply leaves the row out. Pure apart from `lookupRegistrar`'s one fetch.

import psl from "psl";

import { HOST_NAME, KNOWN_HOSTS, typedHost, type KnownHost, type Registrar } from "./siteWords.ts";

export { HOST_NAME, KNOWN_HOSTS, typedHost, type KnownHost, type Registrar };

// A trailing dot: "." in "ns1.host.com." matches; "ns1.host.com" has none.
// https://regex101.com/?flavor=javascript&regex=%5C.%24&testString=ns1.host.com.
const TRAILING_DOT = /\.$/;

/** The lookup gives up after this long (the sheet stays usable without it). */
export const RDAP_TIMEOUT_MS = 5000;
const RDAP_BASE = "https://rdap.org/domain/";
/** rdap.org refuses (403) Node's own user agent, "node", so the lookup names itself. */
const USER_AGENT = "Claritia/1.0 (+https://tryclaritia.com)";
/** Longest registrar name we pass on. */
const NAME_MAX = 80;

/** The name servers that mark where a domain's DNS is managed. */
const NAME_SERVERS: { suffix: string; host: KnownHost }[] = [
  { suffix: ".cloudflare.com", host: "cloudflare" },
  { suffix: ".domaincontrol.com", host: "godaddy" },
  { suffix: ".registrar-servers.com", host: "namecheap" },
];

/** The DNS page for a domain at each host we can link to. */
const DNS_PAGE: Partial<Record<KnownHost, (domain: string) => string>> = {
  godaddy: (d) => `https://dcc.godaddy.com/control/portfolio/${encodeURIComponent(d)}/settings?tab=dns`,
  namecheap: (d) => `https://ap.www.namecheap.com/domains/domaincontrolpanel/${encodeURIComponent(d)}/advancedns`,
  cloudflare: () => "https://dash.cloudflare.com/",
};

export const dnsPage = (host: KnownHost | null, domain: string): string | null => (host ? (DNS_PAGE[host]?.(domain) ?? null) : null);

/** The registered domain a hostname belongs to: "acme.com" for go.acme.com, "acme.co.uk" for go.acme.co.uk. */
export function registeredDomain(host: string): string {
  const h = typedHost(host);
  return h ? (psl.get(h) ?? "") : "";
}

// A company ending after the name: ", LLC" in "GoDaddy.com, LLC" and " Inc." in "MarkMonitor Inc." match; "Gandi" has none.
// https://regex101.com/?flavor=javascript&regex=%2C%3F%5Cs%2B(llc%7Cinc%5C.%3F%7Cltd%5C.%3F%7Climited%7Cgmbh%7Csas%7Cs%5C.a%5C.%7Cb%5C.v%5C.%7Cab%7Cag)%24&flags=i&testString=GoDaddy.com%2C%20LLC
const COMPANY_END = /,?\s+(llc|inc\.?|ltd\.?|limited|gmbh|sas|s\.a\.|b\.v\.|ab|ag)$/i;

/** The host a registrar's own name is, if we know it: "GoDaddy.com, LLC" is godaddy. */
export function knownHost(name: string): KnownHost | null {
  const flat = name.toLowerCase();
  return KNOWN_HOSTS.find((k) => flat.includes(k)) ?? null;
}

/** A registrar's name as people know it: "GoDaddy" for "GoDaddy.com, LLC", "Gandi" for "Gandi SAS". */
export function registrarLabel(name: string): string {
  const key = knownHost(name);
  if (key) return HOST_NAME[key];
  return name.trim().replace(COMPANY_END, "").trim().slice(0, NAME_MAX);
}

type Rec = Record<string, unknown>;
const rec = (v: unknown): Rec => (v && typeof v === "object" && !Array.isArray(v) ? (v as Rec) : {});
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

/** The `fn` (full name) in an RDAP entity's vCard: ["vcard", [["fn", {}, "text", "GoDaddy.com, LLC"], …]]. */
function vcardName(entity: Rec): string {
  const props = list(list(entity.vcardArray)[1]);
  const fn = props.map(list).find((p) => p[0] === "fn");
  return typeof fn?.[3] === "string" ? fn[3].trim() : "";
}

/** Where the name servers say the DNS lives, "none" for name servers we don't know, or null when there are none. */
function dnsHostOf(nameServers: string[]): KnownHost | "none" | null {
  if (!nameServers.length) return null;
  const hit = NAME_SERVERS.find((n) => nameServers.some((s) => s.endsWith(n.suffix)));
  return hit?.host ?? "none";
}

/** Reads an RDAP domain answer. Null when it names no registrar. */
export function readRdap(body: unknown, domain: string): Registrar | null {
  const b = rec(body);
  const registrar = list(b.entities).map(rec).find((e) => list(e.roles).includes("registrar"));
  const raw = registrar ? vcardName(registrar) : "";
  if (!raw) return null;
  const name = registrarLabel(raw);
  const key = knownHost(raw);
  const servers = list(b.nameservers)
    .map((n) => rec(n).ldhName)
    .filter((n): n is string => typeof n === "string")
    .map((n) => n.toLowerCase().replace(TRAILING_DOT, ""));
  const fromServers = dnsHostOf(servers);
  // Name servers we don't know mean the DNS lives elsewhere: no link beats a wrong one.
  const dnsKey = fromServers === "none" ? null : (fromServers ?? key);
  return { name, zone: domain, key, dnsKey, dnsUrl: dnsPage(dnsKey, domain) };
}

/** One RDAP lookup for the domain a hostname belongs to. Null when it can't be read in time, for any reason. */
export async function lookupRegistrar(host: string, fetcher: typeof fetch = fetch): Promise<Registrar | null> {
  const domain = registeredDomain(host);
  if (!domain) return null;
  try {
    const res = await fetcher(`${RDAP_BASE}${encodeURIComponent(domain)}`, { headers: { Accept: "application/rdap+json, application/json", "User-Agent": USER_AGENT }, redirect: "follow", signal: AbortSignal.timeout(RDAP_TIMEOUT_MS) });
    if (!res.ok) return null;
    return readRdap(await res.json(), domain);
  } catch {
    return null;
  }
}
