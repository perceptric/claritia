// A domain's records the way its DNS provider asks for them (docs/transactional-build.md). GoDaddy, Namecheap and
// Cloudflare add the domain to a name themselves, so "bounce.acme.com" typed there becomes bounce.acme.com.acme.com,
// and all of them ask for an MX record's priority in a box of its own. Pure, so it's tested on its own.

import { HOST_NAME, type Registrar } from "../pages/siteWords.ts";
import type { DnsRecord } from "./domains.ts";

type Dns = Pick<Registrar, "dnsKey" | "zone"> | null | undefined;
export type ShownRecord = DnsRecord & { priority?: string };

// An MX value: "10" and "mx.host.com" from "10 mx.host.com"; "mx.host.com" alone has none.
// https://regex101.com/?flavor=javascript&regex=%5E(%5Cd%2B)%5Cs%2B(%5CS%2B)%24&testString=10%20mx.host.com
const MX_VALUE = /^(\d+)\s+(\S+)$/;

const shortName = (name: string, zone: string) => {
  if (name === zone) return "@";
  return name.endsWith(`.${zone}`) ? name.slice(0, -zone.length - 1) : name;
};

/** Names stay full when we don't know the provider: a full name says what it means anywhere. */
export function recordsFor(records: DnsRecord[], dns: Dns): ShownRecord[] {
  return records.map((r) => {
    const [, priority, value] = r.type === "MX" ? (MX_VALUE.exec(r.value) ?? []) : [];
    return { ...r, name: dns?.dnsKey ? shortName(r.name, dns.zone) : r.name, ...(priority && value ? { priority, value } : {}) };
  });
}

/** The one thing people miss at this provider for the records still to add, or "". */
export function dnsTip(records: Pick<DnsRecord, "type" | "status">[], dns: Dns): string {
  const left = records.filter((r) => r.status !== "verified");
  const cnames = left.filter((r) => r.type === "CNAME").length;
  if (dns?.dnsKey === "cloudflare" && cnames) return `In ${HOST_NAME.cloudflare}, set Proxy status to DNS only on ${cnames === 1 ? "the CNAME record" : "each CNAME record"}.`;
  if (dns?.dnsKey === "namecheap" && left.some((r) => r.type === "MX"))
    return `In ${HOST_NAME.namecheap}, add the MX record under Mail Settings with Custom MX selected. Custom MX turns off the mail service selected there, so add that service's MX records too.`;
  return "";
}
