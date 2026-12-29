// Email address cleaning. The clean value is what matches; the raw value is kept as typed; the hash is for erasure
// and suppression lookups.

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { domainToASCII } from "node:url";
import FREE from "free-email-domains";
import { ROLE_NAMES } from "../emails/role.ts";

export type EmailClass = "work" | "free" | "role" | "own" | "partner";
export type Cleaned = { kind: "email"; raw: string; clean: string; hash: Buffer; class: EmailClass | null; domain: string | null };
export type Rejected = { rejected: "invalid" | "disposable" };

const FREE_SET = new Set<string>(FREE as string[]);
// disposable-email-domains (CC0), refreshed by scripts/refresh-lists.
const DISPOSABLE = new Set(
  readFileSync(new URL("./lists/disposable.txt", import.meta.url), "utf8")
    .split("\n")
    .map((l) => l.trim().toLowerCase())
    .filter((l) => l && !l.startsWith("#")),
);
const ROLE = ROLE_NAMES;

// Provider rules: remove +tag everywhere but Yahoo, remove dots for Gmail, map alias domains.
const DOMAIN_MAP: Record<string, string> = { "googlemail.com": "gmail.com", "me.com": "icloud.com", "mac.com": "icloud.com", "protonmail.com": "proton.me" };
const NO_PLUS = new Set(["yahoo.com", "yahoo.co.uk", "yahoo.co.jp", "ymail.com", "rocketmail.com"]);
const NO_DOTS = new Set(["gmail.com"]);

// What mime.ts can write in a header, so an address taken here can always be sent to.
// https://regex101.com/?regex=%5E%5B%5E%5Cs%40%3C%3E()%22%2C%3B%3A%5C%5C%5B%5C%5D%5D%2B%24&testString=o'brien%0Aana%2Csmith
const LOCAL = /^[^\s@<>()",;:\\[\]]+$/;
// Characters that show as nothing, copied along from a web page or a PDF: they'd make a second person of one address.
// Matches the zero-width space in "\u200bana@acme.com"; rejects "ana@acme.com".
// https://regex101.com/?flavor=javascript&flags=gu&regex=%5B%5Cp%7BCf%7D%5Cp%7BDI%7D%5D&testString=%E2%80%8Bana%40acme.com
const INVISIBLE = /[\p{Cf}\p{DI}]/gu;

export const hashOf = (clean: string) => createHash("sha256").update(clean).digest();

export function cleanEmail(given: unknown, ws: { own_domains?: string[]; partner_domains?: string[] } = {}): Cleaned | Rejected {
  if (typeof given !== "string") return { rejected: "invalid" };
  const raw = given.replace(INVISIBLE, "");
  let s = raw.trim().replace(/^mailto:/i, "").replace(/^[<"']+|[>"']+$/g, "").trim().toLowerCase();
  if (s.length > 254 || /\s/.test(s)) return { rejected: "invalid" };
  const at = s.lastIndexOf("@");
  if (at < 1 || s.indexOf("@") !== at) return { rejected: "invalid" };
  let local = s.slice(0, at);
  let domain = domainToASCII(s.slice(at + 1).replace(/\.$/, ""));
  if (!domain || !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(domain) || local.length > 64 || !LOCAL.test(local)) return { rejected: "invalid" };
  domain = DOMAIN_MAP[domain] ?? domain;
  if (!NO_PLUS.has(domain)) local = local.split("+")[0];
  if (NO_DOTS.has(domain)) local = local.replace(/\./g, "");
  if (!local) return { rejected: "invalid" };
  if (DISPOSABLE.has(domain)) return { rejected: "disposable" };
  s = `${local}@${domain}`;
  const under = (list?: string[]) => !!list?.some((d) => domain === d.toLowerCase() || domain.endsWith("." + d.toLowerCase()));
  const cls: EmailClass = under(ws.own_domains)
    ? "own"
    : ROLE.has(local)
      ? "role"
      : under(ws.partner_domains)
        ? "partner"
        : FREE_SET.has(domain)
          ? "free"
          : "work";
  return { kind: "email", raw: raw.trim().slice(0, 320), clean: s, hash: hashOf(s), class: cls, domain };
}


/** Whether an address is at a throwaway domain (the same list cleanEmail refuses), e.g. a referred friend (204). */
export const isDisposable = (email: string) => DISPOSABLE.has((email.split("@").pop() ?? "").trim().toLowerCase().replace(/\.$/, ""));

export const isRejected = (c: Cleaned | Rejected): c is Rejected => "rejected" in c;
