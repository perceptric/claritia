// What Emails › Domains says about a sending domain (docs/transactional-build.md): pure, so it's tested on its own.

import type { ShownRecord } from "./dnsTips.ts";
import { typedHost } from "../pages/siteWords.ts";
import type { DnsRecord } from "./domains.ts";

export type DomainView = {
  id: string;
  domain: string;
  status: "pending" | "verified" | "failed";
  tx_ready: boolean;
  records: DnsRecord[] | null;
  error: string | null;
  checked_at: string | null;
  created_at: string;
  verified_at: string | null;
  /** While a ready domain's records are missing: when its emails stop. */
  until: string | null;
  lost_at: string | null;
  provider?: "resend" | "ses";
  provider_id?: string | null;
  ses_status?: "pending" | "verified" | "failed" | null;
  ses_records?: DnsRecord[] | null;
  ses_error?: string | null;
  /** Campaigns and workflows send from it. */
  campaigns: boolean;
  /** The transactional emails that send from it. */
  emails: { id: string; name: string }[];
};
export type DomainsView = { from_email: string | null; test_sender: string | null; domains: DomainView[] };
export type Tag = { label: string; tone: "green" | "amber" | "red" };

const READY: Tag = { label: "Ready", tone: "green" };
const isDmarc = (r: DnsRecord) => r.key === "dmarc";
const okay = (r: DnsRecord) => r.status === "verified";

/** A domain's two tags: what transactional emails can do, and what campaigns can. */
export function domainTags(d: DomainView, locale?: string): { tx: Tag; campaigns: Tag } {
  const by: Tag | null = d.until ? { label: `Fix by ${new Date(d.until).toLocaleDateString(locale ?? "en-US", { weekday: "long" })}`, tone: "amber" } : null;
  const wait: Tag = d.lost_at ? { label: "Stopped", tone: "red" } : { label: "Waiting for DNS", tone: "amber" };
  const lostDmarc = !!by && missing(d).every(isDmarc);
  return {
    // Only DMARC gone: transactional emails go on as they were.
    tx: by && !lostDmarc ? by : d.tx_ready ? READY : wait,
    campaigns: by ?? (d.status === "verified" ? READY : d.tx_ready ? { label: "Needs DMARC", tone: "amber" } : wait),
  };
}

// "www." at the start: "www.acme.com" matches; "wwwacme.com" doesn't.
// https://regex101.com/?flavor=javascript&regex=%5Ewww%5C.&testString=www.acme.com
export const WWW = /^www\./;
// A scheme at the start: "https://" in "https://acme.com" matches; "acme.com" has none.
// https://regex101.com/?flavor=javascript&regex=%5E%5Ba-z%5D%2B%3A%5C%2F%5C%2F&flags=i&testString=https%3A%2F%2Facme.com
const SCHEME = /^[a-z]+:\/\//i;
/** The domain in what was typed: an address ("hello@acme.com") gives its domain, and "bücher.de" its DNS name. "" for neither. */
export function sendingHost(raw: string): string {
  const v = raw.trim().slice(raw.trim().lastIndexOf("@") + 1);
  const host = typedHost(v);
  if (host) return host;
  try {
    return typedHost(new URL(SCHEME.test(v) ? v : `http://${v}`).hostname);
  } catch {
    return "";
  }
}

/** The last check's error. A domain only on Amazon SES has it under ses_error; one still moving shows that apart. */
export const checkError = (d: Pick<DomainView, "error" | "ses_error" | "provider_id">): string | null => d.error ?? (d.provider_id ? null : (d.ses_error ?? null));

/** The records that don't check out. */
export const missing = (d: Pick<DomainView, "records">): DnsRecord[] => (d.records ?? []).filter((r) => !okay(r));

const NAMES: Record<string, string> = { dkim: "DKIM", mx: "MX", spf: "SPF", dmarc: "DMARC", return: "return path" };
/** "The SPF record is missing." */
export function missingLine(d: Pick<DomainView, "records">): string {
  const names = [...new Set(missing(d).map((r) => NAMES[r.key.replace(/\d+$/, "")] ?? r.type))];
  if (!names.length) return "A record is missing.";
  const said = names.length === 1 ? names[0]! : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
  return names.length === 1 ? `The ${said} record is missing.` : `The ${said} records are missing.`;
}

/** "3 emails, Campaigns" */
export function usedBy(d: Pick<DomainView, "emails" | "campaigns">): string {
  const n = d.emails.length;
  return [n ? `${n} ${n === 1 ? "email" : "emails"}` : "", d.campaigns ? "Campaigns" : ""].filter(Boolean).join(", ");
}

/** What removing it stops. */
export function removeLine(d: Pick<DomainView, "emails" | "campaigns">): string {
  const n = d.emails.length;
  if (n && d.campaigns) return `${n === 1 ? "1 email" : `${n} emails`} and your campaigns send from it and will stop.`;
  if (n) return `${n === 1 ? "1 email sends" : `${n} emails send`} from it and will stop.`;
  return d.campaigns ? "Your campaigns send from it and will stop." : "Emails from this domain will stop immediately.";
}

/**
 * The checker's note (worker-intel/jobs/email.ts) in plain words: its own sentences name the email service and the
 * rest is the service's raw answer, so each becomes one calm line.
 */
export function domainNote(e: string | null | undefined): string {
  if (!e) return "";
  if (/belongs to Claritia/i.test(e)) return e;
  if (/couldn't find the (dkim )?records/i.test(e)) return "The records haven't been detected yet. DNS changes can take a few hours.";
  if (/couldn't reach your DNS/i.test(e)) return "Your DNS couldn't be reached. Verification will retry automatically.";
  return "This domain couldn't be verified. Verification will retry automatically.";
}

/** The records as lines to paste or send to someone: type, name and value, then an MX record's priority. */
export const recordsText = (rs: ShownRecord[]): string => rs.map((r) => [r.type, r.name, r.value, ...(r.priority ? [r.priority] : [])].join("\t")).join("\n");
