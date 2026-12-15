// Tracking domains on claritia-intel (docs/transactional-newsletter-v4-plan.md K20): every 30 minutes each custom
// tracking domain's DNS is checked again, the same way as link domains (linkDomains.ts), so one pointed elsewhere stops
// being used for links ('failed') and one pointed back is used again. One worker at a time, 20 a round.

import type pg from "pg";
import { nextState, pointsAt, systemResolver, type DomainState, type Resolver } from "../../src/lib/domains/check.ts";
import { linkTarget } from "../../src/lib/domains/fly.ts";
import { RECHECK_MIN } from "./linkDomains.ts";

const PER_ROUND = 20;

export async function recheckTracking(pool: pg.Pool, o: { resolver?: Resolver; target?: string } = {}): Promise<number> {
  const c = await pool.connect();
  try {
    await c.query("begin");
    const got = (await c.query(`select pg_try_advisory_xact_lock(hashtext('claritia:tracking_domains')) as ok`)).rows[0].ok;
    const rows = got
      ? ((await c.query(`select workspace_id, hostname, status, cert_ok from tracking_domains where checked_at is null or checked_at < now() - make_interval(mins => $1) order by checked_at nulls first limit $2`, [RECHECK_MIN, PER_ROUND])).rows as { workspace_id: string; hostname: string; status: DomainState; cert_ok: boolean }[])
      : [];
    await rows.reduce(async (acc, r) => {
      await acc;
      const dnsOk = await pointsAt(r.hostname, o.target ?? linkTarget(), o.resolver ?? systemResolver);
      const next = nextState({ status: r.status, certOk: r.cert_ok }, dnsOk, null);
      await c.query(`update tracking_domains set status = $2, dns_ok = $3, checked_at = now(), last_error = case when $2 = 'active' then null when $3 then last_error else $4 end where workspace_id = $1`, [r.workspace_id, next.status, dnsOk, `The CNAME for ${r.hostname} doesn't point at Claritia any more.`]);
    }, Promise.resolve());
    await c.query("commit");
    return rows.length;
  } catch (e) {
    await c.query("rollback").catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}
