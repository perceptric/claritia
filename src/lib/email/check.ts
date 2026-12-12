// List checks (docs/optimize-plan.md O2): typo fixes, and whether an address's domain can take mail at all. Free checks
// only, from DNS: Claritia never knocks on a mail server to ask about one inbox (that hurts our sending name and big
// providers say yes to everything). A lookup that times out or fails is "unknown" and never makes an address Invalid:
// a wrong Invalid costs more than a missed one.

import { Resolver as DnsResolver } from "node:dns/promises";

/** A domain's answer, as kept in `email_domain_checks`: it takes mail, it has no mail server, it says it takes no mail
 * (a null MX, RFC 7505), or it doesn't exist. */
export type DomainStatus = "ok" | "no_mail" | "null_mx" | "no_domain";
/** "unknown" is never stored: the next check asks again. */
export type DomainAnswer = DomainStatus | "unknown";
export type Check = "valid" | "risky" | "invalid";
export type CheckReason = "ok" | "shared_inbox" | "syntax" | "disposable" | "typo" | Exclude<DomainStatus, "ok">;
export type Verdict = { check: Check; reason: CheckReason };

export type MxRecord = { exchange: string; priority: number };
/** The DNS calls a check needs, so tests can stand in for the network. */
export type DnsLookup = { mx: (domain: string) => Promise<MxRecord[]>; a: (domain: string) => Promise<string[]>; aaaa: (domain: string) => Promise<string[]> };

/** How long one lookup may take, and how many lookups run at once in a list check. */
export const LOOKUP_TIMEOUT_MS = 3000;
export const LOOKUP_TRIES = 2;
export const LOOKUP_PARALLEL = 16;

/** Node's resolver with a short timeout, so one slow domain can't hold a list check. */
export function systemLookup(timeout = LOOKUP_TIMEOUT_MS, tries = LOOKUP_TRIES): DnsLookup {
  const r = new DnsResolver({ timeout, tries });
  return { mx: (d) => r.resolveMx(d), a: (d) => r.resolve4(d), aaaa: (d) => r.resolve6(d) };
}

/**
 * Misspellings of the big mail providers, each to the domain it means. A fixed list, so a real domain is never
 * "fixed": only names nobody uses for mail are here.
 */
export const TYPOS: Readonly<Record<string, string>> = {
  "gmial.com": "gmail.com",
  "gmal.com": "gmail.com",
  "gamil.com": "gmail.com",
  "gmaill.com": "gmail.com",
  "gmali.com": "gmail.com",
  "gnail.com": "gmail.com",
  "gmail.co": "gmail.com",
  "gmail.con": "gmail.com",
  "gmail.cm": "gmail.com",
  "gmail.om": "gmail.com",
  "gmail.comm": "gmail.com",
  "gmai.com": "gmail.com",
  "hotmial.com": "hotmail.com",
  "hotmai.com": "hotmail.com",
  "hotmal.com": "hotmail.com",
  "hotmail.co": "hotmail.com",
  "hotmail.con": "hotmail.com",
  "hotamil.com": "hotmail.com",
  "yahooo.com": "yahoo.com",
  "yaho.com": "yahoo.com",
  "yahoo.con": "yahoo.com",
  "yhaoo.com": "yahoo.com",
  "outlok.com": "outlook.com",
  "outllook.com": "outlook.com",
  "outlook.co": "outlook.com",
  "outlook.con": "outlook.com",
  "iclod.com": "icloud.com",
  "icoud.com": "icloud.com",
  "icloud.co": "icloud.com",
  "icloud.con": "icloud.com",
  "aol.co": "aol.com",
  "aol.con": "aol.com",
};

const domainOf = (email: string) => email.slice(email.lastIndexOf("@") + 1).toLowerCase();

/** The address with a known misspelled domain fixed, or null when there's nothing to fix. */
export function typoFix(email: string): string | null {
  const at = email.lastIndexOf("@");
  if (at < 1) return null;
  const fixed = TYPOS[domainOf(email)];
  return fixed ? `${email.slice(0, at)}@${fixed}` : null;
}

/** A DNS error's code: "ENOTFOUND" (no such domain) and "ENODATA" (no record of that type) are answers; the rest aren't. */
const codeOf = (e: unknown): string => (e && typeof e === "object" && "code" in e && typeof e.code === "string" ? e.code : "");
type Lookup<T> = { ok: true; value: T } | { ok: false; code: string };
const attempt = async <T>(run: () => Promise<T>): Promise<Lookup<T>> => {
  try {
    return { ok: true, value: await run() };
  } catch (e) {
    return { ok: false, code: codeOf(e) };
  }
};

const NO_SUCH_DOMAIN = "ENOTFOUND";
const NO_RECORDS = "ENODATA";

/** Whether an MX answer is a null MX: the one record "0 ." (RFC 7505), which Node shows with an empty exchange. */
const isNullMx = (records: MxRecord[]) => records.length === 1 && records[0]!.priority === 0 && ["", "."].includes(records[0]!.exchange.trim());

/** What a missing record means: a domain that doesn't exist, no record of that kind, or no answer at all. */
const missing = (code: string): DomainAnswer | "none" => {
  if (code === NO_SUCH_DOMAIN) return "no_domain";
  return code === NO_RECORDS ? "none" : "unknown";
};

/**
 * Whether a domain can take mail. MX records mean yes, unless the only one is a null MX. With no MX at all, mail goes
 * to the domain's own address (RFC 5321 5.1), so an A or AAAA record also means yes.
 */
export async function checkDomain(domain: string, dns: DnsLookup): Promise<DomainAnswer> {
  const mx = await attempt(() => dns.mx(domain));
  if (mx.ok && mx.value.length) return isNullMx(mx.value) ? "null_mx" : "ok";
  const mxMissing = mx.ok ? "none" : missing(mx.code);
  if (mxMissing !== "none") return mxMissing;
  const [a, aaaa] = await Promise.all([attempt(() => dns.a(domain)), attempt(() => dns.aaaa(domain))]);
  if ((a.ok && a.value.length) || (aaaa.ok && aaaa.value.length)) return "ok";
  const answers = [a, aaaa].map((x) => (x.ok ? "none" : missing(x.code)));
  if (answers.includes("unknown")) return "unknown";
  return answers.includes("no_domain") ? "no_domain" : "no_mail";
}

/** Each domain's answer, looking up the ones not already known, a few at a time. */
export async function checkDomains(domains: string[], dns: DnsLookup, known: ReadonlyMap<string, DomainStatus> = new Map(), parallel = LOOKUP_PARALLEL): Promise<Map<string, DomainAnswer>> {
  const unique = [...new Set(domains.map((d) => d.toLowerCase()))];
  const todo = unique.filter((d) => !known.has(d));
  const chunks = Array.from({ length: Math.ceil(todo.length / parallel) }, (_, i) => todo.slice(i * parallel, (i + 1) * parallel));
  const looked = await chunks.reduce<Promise<[string, DomainAnswer][]>>(
    async (done, chunk) => [...(await done), ...(await Promise.all(chunk.map(async (d) => [d, await checkDomain(d, dns)] as [string, DomainAnswer])))],
    Promise.resolve([]),
  );
  return new Map<string, DomainAnswer>([...unique.filter((d) => known.has(d)).map((d) => [d, known.get(d)!] as [string, DomainAnswer]), ...looked]);
}

/** The person's check from what's known: a bad domain makes it Invalid (a known misspelling says so), a shared inbox
 * Risky, the rest Valid. Null when the domain couldn't be checked, so the address keeps the check it had. */
export function verdict(email: string, domain: DomainAnswer, shared: boolean): Verdict | null {
  if (domain === "unknown") return null;
  if (domain !== "ok") return { check: "invalid", reason: typoFix(email) ? "typo" : domain };
  return shared ? { check: "risky", reason: "shared_inbox" } : { check: "valid", reason: "ok" };
}

/** The domain part of a clean address. */
export const domainOfEmail = domainOf;

/** Words for each reason, for the person sheet. */
export const REASON_TEXT: Readonly<Record<CheckReason, string>> = {
  ok: "The domain takes mail",
  shared_inbox: "A shared inbox: a team reads it",
  syntax: "Not an email address",
  disposable: "A throwaway address",
  typo: "A misspelled domain",
  no_mail: "The domain has no mail server",
  null_mx: "The domain takes no mail",
  no_domain: "The domain doesn't exist",
};

export const CHECK_LABEL: Readonly<Record<Check, string>> = { valid: "Valid", risky: "Risky", invalid: "Invalid" };
