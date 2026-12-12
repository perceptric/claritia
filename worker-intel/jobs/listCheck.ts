// Check list (docs/optimize-plan.md O2, supabase/migrations/175_list_checks.sql): the list's people a page at a time,
// each domain looked up once (and not at all when another workspace asked in the last 7 days), each person's check
// saved. A long list goes on in the bulk lane where it stopped. Domains that gave no answer leave their people as they
// were; the run's end counts them as unknown.

import { checkDomains, domainOfEmail, verdict, type DnsLookup, type DomainAnswer, type DomainStatus } from "../../src/lib/email/check.ts";
import { budget, call, JobError, type Handler, type Rpc } from "../../src/lib/jobs.ts";

type Person = { id: string; email_clean: string; email_class: string | null };
export type ListCheckOpts = { dns: DnsLookup; roundMs?: number; pageSize?: number };

/** How long one round runs before the rest is queued, and how many people a page holds. */
const ROUND_MS = 45_000;
const PAGE = 500;
/** The rest of a long list waits a moment in the bulk lane. */
const AGAIN_DELAY_S = 1;
const MAX_ATTEMPTS = 5;

const STORED: ReadonlySet<string> = new Set<DomainStatus>(["ok", "no_mail", "null_mx", "no_domain"]);

/** One page: look up its domains, keep the new answers, save each person's check. */
async function checkPage(rpc: Rpc, ws: string, people: Person[], dns: DnsLookup): Promise<void> {
  const domains = [...new Set(people.map((p) => domainOfEmail(p.email_clean)))];
  const known = (await call<{ domain: string; status: DomainStatus }[] | null>(rpc, "email_domains_known", { p_domains: domains })) ?? [];
  const answers = await checkDomains(
    domains,
    dns,
    new Map(known.map((k) => [k.domain, k.status])),
  );
  const fresh = [...answers].filter(([d, a]) => STORED.has(a) && !known.some((k) => k.domain === d));
  if (fresh.length) await call(rpc, "email_domains_save", { p_rows: fresh.map(([domain, status]) => ({ domain, status })) });
  const rows = people
    .map((p) => ({ id: p.id, v: verdict(p.email_clean, answers.get(domainOfEmail(p.email_clean)) ?? ("unknown" as DomainAnswer), p.email_class === "role") }))
    .filter((r) => r.v !== null)
    .map((r) => ({ id: r.id, check: r.v!.check, reason: r.v!.reason }));
  if (rows.length) await call(rpc, "email_check_save", { p_ws: ws, p_rows: rows });
}

export const listCheck =
  (rpc: Rpc, o: ListCheckOpts): Handler =>
  async (job, signal) => {
    const ws = job.workspace_id;
    const check = typeof job.payload.check === "string" ? job.payload.check : null;
    if (!ws || !check) throw new JobError("list_check needs a workspace and a check", { retry: false });
    const round = budget(o.roundMs ?? ROUND_MS);
    const size = o.pageSize ?? PAGE;
    const step = async (after: string | null): Promise<void> => {
      if (signal.aborted) return;
      if (round.over()) {
        await call(rpc, "enqueue_job", { p_workspace: ws, p_kind: "list_check", p_key: check, p_payload: { check, after, lane: "bulk" }, p_delay_s: AGAIN_DELAY_S, p_max_attempts: MAX_ATTEMPTS });
        return;
      }
      const people = (await call<Person[] | null>(rpc, "list_check_people", { p_check: check, p_after: after, p_limit: size })) ?? [];
      if (people.length) await checkPage(rpc, ws, people, o.dns);
      if (people.length < size) {
        await call(rpc, "list_check_finish", { p_check: check });
        return;
      }
      await step(people[people.length - 1]!.id);
    };
    await step(typeof job.payload.after === "string" ? job.payload.after : null);
  };
