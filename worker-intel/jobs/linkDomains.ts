// Link domains on claritia-intel (docs/sharing-plan.md step 4): every 30 minutes, each custom domain's DNS is checked
// again, so one pointed elsewhere stops serving ('failed') and one pointed back serves again. A domain whose DNS points
// at us has its secure link probed too (https://<host>/api/version, docs/landing-sites-plan.md section 2), so a new
// domain goes live on its own once Traefik has its certificate; one whose DNS points elsewhere keeps the last answer.
// One worker at a time, 20 domains a round, the oldest checks first.

import type pg from "pg";
import { linkTarget, nextState, pointsAt, systemProbe, systemResolver, type DomainState, type Probe, type Resolver } from "../../src/lib/domains/check.ts";

export const RECHECK_MIN = 25;

export type RecheckOpts = { resolver?: Resolver; target?: string; probe?: Probe };

/** The new state of one domain: the DNS, then the secure link only when the DNS points at us. */
export async function recheckOne(r: { hostname: string; status: DomainState; cert_ok: boolean }, o: RecheckOpts) {
  const dnsOk = await pointsAt(r.hostname, o.target ?? linkTarget(), o.resolver ?? systemResolver);
  const cert = dnsOk ? await (o.probe ?? systemProbe)(r.hostname) : null;
  return { dnsOk, ...nextState({ status: r.status, certOk: r.cert_ok }, dnsOk, cert) };
}

export async function recheckDomains(pool: pg.Pool, o: RecheckOpts = {}): Promise<number> {
  const c = await pool.connect();
  let n = 0;
  try {
    await c.query("begin");
    const got = (await c.query(`select pg_try_advisory_xact_lock(hashtext('claritia:link_domains')) as ok`)).rows[0].ok;
    if (!got) {
      await c.query("commit");
      return 0;
    }
    const rows = (await c.query(`select workspace_id, hostname, status, cert_ok from link_domains where checked_at is null or checked_at < now() - make_interval(mins => $1) order by checked_at nulls first limit 20`, [RECHECK_MIN])).rows as { workspace_id: string; hostname: string; status: DomainState; cert_ok: boolean }[];
    for (const r of rows) {
      const next = await recheckOne(r, o);
      await c.query(`update link_domains set status = $2, dns_ok = $3, cert_ok = $5, checked_at = now(), last_error = case when $2 = 'active' then null when $3 then last_error else $4 end where workspace_id = $1`, [r.workspace_id, next.status, next.dnsOk, `The CNAME for ${r.hostname} doesn't point at Claritia any more.`, next.certOk]);
      n++;
    }
    await c.query("commit");
  } catch (e) {
    await c.query("rollback").catch(() => {});
    throw e;
  } finally {
    c.release();
  }
  return n;
}
