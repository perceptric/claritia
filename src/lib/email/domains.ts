// A sending domain's DNS records and their state (Settings › Sending, docs/enrich-workflows-reports.md Part 0).
//   Resend's records: a DKIM TXT at resend._domainkey, and an MX and an SPF TXT on the send. return path.
//   DMARC: a TXT at _dmarc (or on a parent domain); p=none is enough. Resend doesn't check it, we do.
// Resend's word wins for its own records. Our DNS lookup only tells "waiting" from "wrong" while Resend waits.
// Two answers come out of a check (docs/transactional-build.md): transactional emails need DKIM and the return path;
// campaigns and workflows need a DMARC record too. A DNS server that doesn't answer changes neither.

import { promises as dns } from "node:dns";
import type { ResendDomain, ResendRecord } from "./resend.ts";

export type RecordState = "verified" | "waiting" | "wrong";
export type DnsRecord = { key: string; type: "CNAME" | "MX" | "TXT"; name: string; value: string; status: RecordState; seen?: string };
export type DomainRow = {
  id: string;
  domain: string;
  provider_id: string | null;
  /** 145_ses_domains.sql; absent before it. */
  provider?: "resend" | "ses";
  ses_status?: "pending" | "verified" | "failed" | null;
  ses_mail_from?: string | null;
  ses_records?: DnsRecord[];
  /** The last check's answer: ready for campaigns, and the records it found. */
  status?: "pending" | "verified" | "failed";
  records?: DnsRecord[];
};

export type Resolver = {
  mx: (name: string) => Promise<{ exchange: string; priority: number }[]>;
  txt: (name: string) => Promise<string[][]>;
  cname: (name: string) => Promise<string[]>;
};

export const systemResolver: Resolver = { cname: (n) => dns.resolveCname(n), mx: (n) => dns.resolveMx(n), txt: (n) => dns.resolveTxt(n) };

/**
 * The full host for a record name Resend gives relative to the domain's zone. "send" on mail.acme.com is
 * send.mail.acme.com; "send.mail" on mail.acme.com is the same host (the name already ends with the domain's first
 * label); a full name stays as it is.
 */
export function hostOf(name: string, domain: string): string {
  const n = name.toLowerCase().replace(/\.$/, "");
  const d = domain.toLowerCase();
  if (n === d || n.endsWith(`.${d}`) || n === "@" || n === "") return n === "@" || n === "" ? d : n;
  const nl = n.split(".");
  const dl = d.split(".");
  // The longest run of the name's last labels that matches the domain's first labels, short of the whole domain.
  for (let k = Math.min(nl.length - 1, dl.length - 1); k > 0; k--) {
    if (nl.slice(nl.length - k).join(".") === dl.slice(0, k).join(".")) return [...nl, ...dl.slice(k)].join(".");
  }
  return `${n}.${d}`;
}

const dmarcRecord = (domain: string): Omit<DnsRecord, "status"> => ({ key: "dmarc", type: "TXT", name: `_dmarc.${domain}`, value: `v=DMARC1; p=none; rua=mailto:dmarc@${domain}` });

/** Our record list from Resend's: DKIM, then the return path's MX and SPF, then DMARC. */
export function expectedRecords(domain: string, rs: ResendRecord[]): (Omit<DnsRecord, "status"> & { resend?: string })[] {
  const out: (Omit<DnsRecord, "status"> & { resend?: string })[] = [];
  const count: Record<string, number> = {};
  const order = (r: ResendRecord) => (r.record === "DKIM" ? 0 : r.type === "MX" ? 1 : 2);
  for (const r of [...rs].sort((a, b) => order(a) - order(b))) {
    const type = (["CNAME", "MX", "TXT"].includes(r.type) ? r.type : "TXT") as DnsRecord["type"];
    const base = r.record === "DKIM" ? "dkim" : type === "MX" ? "mx" : r.record === "SPF" ? "spf" : (r.record || type).toLowerCase().replace(/[^a-z]/g, "");
    count[base] = (count[base] ?? 0) + 1;
    out.push({ key: count[base] > 1 ? `${base}${count[base]}` : base, type, name: hostOf(r.name, domain), value: type === "MX" ? `${r.priority ?? 10} ${r.value}` : r.value, resend: r.status });
  }
  out.push(dmarcRecord(domain));
  return out;
}

// Empty answers and "no such name" mean the record isn't there yet. Anything else (a timeout) tells us nothing.
const missing = (e: unknown) => ["ENOTFOUND", "ENODATA", "ENONAME", "NXDOMAIN"].includes((e as { code?: string }).code ?? "");
async function look<T>(f: () => Promise<T[]>): Promise<T[] | null> {
  try {
    return await f();
  } catch (e) {
    return missing(e) ? [] : null;
  }
}
const same = (a: string, b: string) => a.toLowerCase().replace(/\.$/, "") === b.toLowerCase().replace(/\.$/, "");
const squash = (s: string) => s.replace(/\s+/g, "").replace(/^"|"$/g, "");

/** A check's answer: `status` is ready for campaigns (DMARC included), `tx` is ready for transactional emails. */
export type Checked = { records: DnsRecord[]; status: "pending" | "verified" | "failed"; tx: boolean };

/** The DMARC record's row. With no answer from DNS it stays as the last check left it (`was`). */
async function dmarcRow(w: Omit<DnsRecord, "status">, domain: string, r: Resolver, was: DnsRecord[]): Promise<DnsRecord> {
  const found = await dmarcOf(domain, r);
  if (found.unsure) {
    const last = was.find((x) => x.key === w.key);
    return { ...w, status: last?.status ?? "waiting", ...(last?.seen ? { seen: last.seen } : {}) };
  }
  return { ...w, status: found.ok ? "verified" : found.seen ? "wrong" : "waiting", ...(found.seen ? { seen: found.seen } : {}) };
}

/** Check every record against Resend's answer and DNS. `was`: the records as the last check left them. */
export async function checkRecords(domain: string, rd: ResendDomain, r: Resolver = systemResolver, was: DnsRecord[] = []): Promise<Checked> {
  const records: DnsRecord[] = [];
  for (const w of expectedRecords(domain, rd.records)) {
    const { resend, ...rec } = w;
    if (rec.key === "dmarc") {
      records.push(await dmarcRow(rec, domain, r, was));
      continue;
    }
    if (resend === "verified") {
      records.push({ ...rec, status: "verified" });
      continue;
    }
    if (rec.type === "MX") {
      const got = await look(() => r.mx(rec.name));
      const host = rec.value.split(" ").pop() ?? "";
      records.push({ ...rec, status: got?.length && !got.some((g) => same(g.exchange, host)) ? "wrong" : "waiting", ...(got?.length ? { seen: got.map((g) => `${g.priority} ${g.exchange}`).join(", ") } : {}) });
    } else if (rec.type === "CNAME") {
      const got = await look(() => r.cname(rec.name));
      records.push({ ...rec, status: got?.length && !got.some((g) => same(g, rec.value)) ? "wrong" : "waiting", ...(got?.length ? { seen: got.join(", ") } : {}) });
    } else {
      const got = (await look(() => r.txt(rec.name)))?.map((p) => p.join("")) ?? null;
      // An SPF host can hold one SPF record only; a DKIM host holds the key.
      const rel = rec.key.startsWith("spf") ? (got ?? []).filter((t) => /^v=spf1\b/i.test(t)) : (got ?? []);
      const ok = rel.some((t) => squash(t) === squash(rec.value));
      records.push({ ...rec, status: rel.length && !ok ? "wrong" : "waiting", ...(rel.length ? { seen: rel.join(" | ").slice(0, 300) } : {}) });
    }
  }
  const dmarc = records.find((x) => x.key === "dmarc")?.status === "verified";
  const tx = rd.status === "verified";
  return { records, status: rd.status === "failed" ? "failed" : tx && dmarc ? "verified" : "pending", tx };
}

/**
 * A DMARC record at _dmarc.<domain>, or on a parent domain (DMARC falls back to the organizational domain). `unsure`
 * when nothing was found and a lookup got no answer: the record may well be there.
 */
async function dmarcOf(domain: string, r: Resolver): Promise<{ ok: boolean; seen?: string; unsure?: boolean }> {
  const parts = domain.split(".");
  let unsure = false;
  for (let i = 0; i < parts.length - 1; i++) {
    const answer = await look(() => r.txt(`_dmarc.${parts.slice(i).join(".")}`));
    if (!answer) unsure = true;
    const got = (answer ?? []).map((p) => p.join(""));
    if (!got.length) continue;
    const rec = got.find((t) => /^v=DMARC1\s*(;|$)/i.test(t));
    return rec ? { ok: true, seen: rec } : { ok: false, seen: got.join(" | ") };
  }
  return { ok: false, unsure };
}

// Amazon SES (docs/ses-plan.md, Steps 3 and 4) ----------------------------------------------------------------------
//   DKIM: three CNAMEs from SES (Easy DKIM). SPF and bounces: an MX and a TXT on the MAIL FROM subdomain
//   (bounce.<domain>). DMARC as above. SES's word wins for DKIM and MAIL FROM; DNS tells "waiting" from "wrong".

/** What SES says about a domain identity (src/lib/email/ses.ts). */
export type SesIdentity = { dkimStatus: string; dkimTokens: string[]; mailFrom: string | null; mailFromStatus: string | null; verified: boolean };

/** The SES records to add, before any check. */
export function sesRecords(domain: string, mailFrom: string, region: string, tokens: string[]): Omit<DnsRecord, "status">[] {
  return [
    ...tokens.map((t, i) => ({ key: `dkim${i + 1}`, type: "CNAME" as const, name: `${t}._domainkey.${domain}`, value: `${t}.dkim.amazonses.com` })),
    { key: "mx", type: "MX" as const, name: mailFrom, value: `10 feedback-smtp.${region}.amazonses.com` },
    { key: "spf", type: "TXT" as const, name: mailFrom, value: "v=spf1 include:amazonses.com ~all" },
    dmarcRecord(domain),
  ];
}

/** Check the SES records. Verified once SES confirms DKIM and the MAIL FROM, and a DMARC record exists. */
export async function checkSesRecords(domain: string, mailFrom: string, identity: SesIdentity, region: string, r: Resolver = systemResolver, was: DnsRecord[] = []): Promise<Checked> {
  const dkimOk = identity.dkimStatus === "SUCCESS";
  const mailFromOk = identity.mailFromStatus === "SUCCESS" && same(identity.mailFrom ?? "", mailFrom);
  const records: DnsRecord[] = [];
  for (const w of sesRecords(domain, mailFrom, region, identity.dkimTokens)) {
    if (w.type === "CNAME") {
      if (dkimOk) {
        records.push({ ...w, status: "verified" });
        continue;
      }
      const got = await look(() => r.cname(w.name));
      records.push({ ...w, status: got?.length && !got.some((g) => same(g, w.value)) ? "wrong" : "waiting", ...(got?.length ? { seen: got.join(", ") } : {}) });
    } else if (w.key === "mx") {
      if (mailFromOk) {
        records.push({ ...w, status: "verified" });
        continue;
      }
      const got = await look(() => r.mx(w.name));
      const host = w.value.split(" ")[1] ?? "";
      records.push({ ...w, status: got?.length && !got.some((g) => same(g.exchange, host)) ? "wrong" : "waiting", ...(got?.length ? { seen: got.map((g) => `${g.priority} ${g.exchange}`).join(", ") } : {}) });
    } else if (w.key === "spf") {
      const got = (await look(() => r.txt(w.name)))?.map((p) => p.join("")) ?? null;
      if (!got && mailFromOk && was.find((x) => x.key === "spf")?.status === "verified") {
        records.push({ ...w, status: "verified" });
        continue;
      }
      const spf = got?.filter((t) => /^v=spf1\b/i.test(t)) ?? [];
      const ok = spf.some((t) => /include:amazonses\.com\b/i.test(t));
      records.push({ ...w, status: ok && mailFromOk ? "verified" : spf.length && !ok ? "wrong" : "waiting", ...(spf.length ? { seen: spf.join(" | ").slice(0, 300) } : {}) });
    } else {
      records.push(await dmarcRow(w, domain, r, was));
    }
  }
  const dmarc = records.find((x) => x.key === "dmarc")?.status === "verified";
  const tx = dkimOk && mailFromOk;
  return { records, status: identity.dkimStatus === "FAILED" ? "failed" : tx && dmarc ? "verified" : "pending", tx };
}

/**
 * Claritia's own domains, which no workspace may add for sending: SES identities belong to the whole AWS account, so
 * a workspace that added one would inherit its verified status. CLARITIA_OWN_DOMAINS (default tryclaritia.com and
 * perceptric.com) and the domains in EMAIL_SES_DOMAINS; their subdomains too.
 */
export function ownDomain(domain: string, env: NodeJS.ProcessEnv = process.env): boolean {
  const list = [...(env.CLARITIA_OWN_DOMAINS ?? "tryclaritia.com,perceptric.com").split(","), ...(env.EMAIL_SES_DOMAINS ?? "").split(",")]
    .map((x) => x.trim().toLowerCase().replace(/^@/, ""))
    .filter((x) => x && x !== "all");
  const d = domain.toLowerCase();
  return list.some((x) => d === x || d.endsWith(`.${x}`));
}
