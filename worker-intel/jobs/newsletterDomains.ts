// Newsletter domains on claritia-intel (docs/v4-kd.md): every 10 minutes, each custom domain added in the last 48
// hours and still pending gets a DNS check. A CNAME to newsletters.tryclaritia.com (or the same address) makes it
// verified; still pending after 48 hours makes it failed. One worker at a time (an advisory lock), 50 a round.

import type pg from "pg";
import { pointsAt, systemResolver, type Resolver } from "../../src/lib/domains/check.ts";
import { NEWSLETTER_TARGET } from "../../src/lib/newsletters/site.ts";

const ROUND = 50;

export async function checkNewsletterDomains(pool: pg.Pool, o: { resolver?: Resolver; target?: string } = {}): Promise<{ checked: number; verified: number }> {
  const c = await pool.connect();
  try {
    await c.query("begin");
    const got = (await c.query(`select pg_try_advisory_xact_lock(hashtext('claritia:newsletter_domains')) as ok`)).rows[0].ok;
    if (!got) {
      await c.query("commit");
      return { checked: 0, verified: 0 };
    }
    const rows = (await c.query(`select topic_id, domain from publication_domains_due($1)`, [ROUND])).rows as { topic_id: string; domain: string }[];
    const target = o.target ?? (process.env.NEWSLETTER_DOMAIN_TARGET?.trim() || NEWSLETTER_TARGET);
    const answers = await Promise.all(rows.map(async (r) => ({ r, ok: await pointsAt(r.domain, target, o.resolver ?? systemResolver) })));
    const marks = await Promise.all(answers.map(({ r, ok }) => c.query(`select publication_domain_mark($1, $2, $3) as s`, [r.topic_id, r.domain, ok])));
    await c.query("commit");
    return { checked: rows.length, verified: marks.filter((m) => m.rows[0]?.s === "verified").length };
  } catch (e) {
    await c.query("rollback").catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}
