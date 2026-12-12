import "server-only";
import { checkDomains, domainOfEmail, systemLookup, type DnsLookup, type DomainAnswer, type DomainStatus } from "../email/check.ts";

// Imports leave out addresses on domains that can't take mail (docs/optimize-plan.md O2), the way they leave out
// throwaway domains. Each domain is asked once, answers from the last 7 days come from email_domain_checks, and the
// whole lookup has a time limit: a domain with no answer in time stays in (it's checked again by Check list).

type Rpc = (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string } | null }>;

/** How long an import may spend on DNS before it goes on with what it has. */
export const IMPORT_DNS_BUDGET_MS = 4000;
const DEAD: ReadonlySet<DomainAnswer> = new Set<DomainAnswer>(["no_mail", "null_mx", "no_domain"]);
const STORED: ReadonlySet<DomainAnswer> = new Set<DomainAnswer>(["ok", ...DEAD]);

const timeout = <T>(ms: number, fallback: T): Promise<T> => new Promise((done) => setTimeout(() => done(fallback), ms));

/** The rows on domains that take mail, and how many were left out. Any failure here keeps every row. */
export async function dropDeadDomains<R extends { email_clean: string }>(
  rpc: Rpc,
  rows: R[],
  o: { dns?: DnsLookup; budgetMs?: number } = {},
): Promise<{ rows: R[]; dead: number }> {
  try {
    const domains = [...new Set(rows.map((r) => domainOfEmail(r.email_clean)))];
    if (!domains.length) return { rows, dead: 0 };
    const known = await rpc("email_domains_known", { p_domains: domains });
    const knownRows = (known.error ? [] : (known.data as { domain: string; status: DomainStatus }[] | null)) ?? [];
    const answers = await Promise.race([
      checkDomains(domains, o.dns ?? systemLookup(), new Map(knownRows.map((k) => [k.domain, k.status]))),
      timeout(o.budgetMs ?? IMPORT_DNS_BUDGET_MS, null),
    ]);
    if (!answers) return { rows, dead: 0 };
    const fresh = [...answers].filter(([d, a]) => STORED.has(a) && !knownRows.some((k) => k.domain === d));
    if (fresh.length) await rpc("email_domains_save", { p_rows: fresh.map(([domain, status]) => ({ domain, status })) });
    const kept = rows.filter((r) => !DEAD.has(answers.get(domainOfEmail(r.email_clean)) ?? "unknown"));
    return { rows: kept, dead: rows.length - kept.length };
  } catch {
    return { rows, dead: 0 };
  }
}
