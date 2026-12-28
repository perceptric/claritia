// Gives one of our own products its workspace for transactional emails (docs/transactional-build.md, "Our own products").
// The product's setup runs it on the server, inside this container, so nobody has to click through the app:
//   node worker-intel/product.ts connect <name> <owner's email> <from address>    makes what's missing, then says how the domain is doing
//   node worker-intel/product.ts keys <name> <owner's email> <webhook address>    a new API key and webhook secret, once the domain is ready
//   node worker-intel/product.ts workflows <name> <owner's email> <address for replies> <company address>    its workflows as drafts, the first time
// All are safe to run again. Answers are lines of "<what>\t<value>…" on stdout, for a shell script to read; a problem is
// one line on stderr. `keys` prints secrets, so its output goes into the product's settings and never on a screen.

import { promises as dns } from "node:dns";
import { fileURLToPath } from "node:url";
import pg from "pg";
import psl from "psl";
import { makeKey } from "../src/lib/apiKeys.ts";
import { checkEndpoint, newSecret, sealEndpoint } from "../src/lib/webhooks/endpoints.ts";
import type { DnsRecord } from "../src/lib/email/domains.ts";
import { cleanTokens } from "../src/lib/forms/brand.ts";
import { recipeEmail } from "../src/lib/workflows/recipes/make.ts";
import { newStepId, type Body, type Step } from "../src/lib/workflows/types.ts";
import { ARROWSTERR } from "./products/arrowsterr.ts";
import { FLEXMATICA } from "./products/flexmatica.ts";
import { OMNISCIENT } from "./products/omniscient.ts";
import type { Product, Step as ProductStep } from "./products/types.ts";

/** A problem to show as it is. */
export class ProductError extends Error {}
export type Line = [what: string, ...values: string[]];

/** What a product hears back about its emails: the ones that didn't arrive. */
const EVENTS = ["email.bounced", "email.complained", "email.suppressed", "email.failed"];
/** Our own products aren't billed. A plan someone pays for is left as it is. */
const PLAN = "scale";
/** What a product's key may do: send its emails, and say what its people did. */
const SCOPES = ["emails:send", "events:write"];
const PRODUCTS: Record<string, Product> = { arrowsterr: ARROWSTERR, flexmatica: FLEXMATICA, omniscient: OMNISCIENT };
const ADDRESS = /^[^\s@<>"]+@([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,63}$/;

type Db = pg.PoolClient;
type Domain = { id: string; domain: string; status: string; tx_ready: boolean; records: DnsRecord[] | null; error: string | null };

/** Everything in one transaction, as the owner: the same functions the app calls check the same things. */
async function asOwner<T>(pool: pg.Pool, owner: string, f: (c: Db, user: string) => Promise<T>): Promise<T> {
  const c = await pool.connect();
  try {
    await c.query("begin");
    const { rows } = await c.query<{ id: string }>("select id from auth.users where lower(email) = lower($1)", [owner.trim()]);
    if (!rows[0]) throw new ProductError(`No Claritia account uses ${owner}. Sign up first, or use the email of an account you have.`);
    const id = rows[0].id;
    await c.query("select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claims', $2, true)", [id, JSON.stringify({ sub: id, role: "authenticated" })]);
    const answer = await f(c, id);
    await c.query("commit");
    return answer;
  } catch (e) {
    await c.query("rollback").catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}

/** The owner's workspace with this name, or null. */
async function workspaceOf(c: Db, user: string, name: string): Promise<string | null> {
  const { rows } = await c.query<{ id: string }>(
    "select w.id from workspaces w join workspace_members m on m.workspace_id = w.id where m.user_id = $1 and m.role = 'owner' and lower(w.name) = lower($2) order by w.created_at",
    [user, name],
  );
  if (rows.length > 1) throw new ProductError(`Two of your workspaces are named ${name}. Rename one of them, then run this again.`);
  return rows[0]?.id ?? null;
}

const domainOf = async (c: Db, ws: string, from: string) =>
  (
    await c.query<Domain>(
      `select id, domain, status, tx_ready, records, error from sending_domains
       where workspace_id = $1 and (split_part($2, '@', 2) = domain or split_part($2, '@', 2) like '%.' || domain) order by length(domain) desc limit 1`,
      [ws, from],
    )
  ).rows[0] ?? null;
const keyName = (name: string) => `${name.trim()} app`;
const ready = (d: Domain) => d.tx_ready || d.status === "verified";

export async function connect(pool: pg.Pool, o: { name: string; owner: string; from: string }, nameservers: (zone: string) => Promise<string[]> = (z) => dns.resolveNs(z)): Promise<Line[]> {
  const [name, from] = [o.name.trim(), o.from.trim().toLowerCase()];
  if (!name || name.length > 60) throw new ProductError("Name the product, up to 60 characters.");
  if (!ADDRESS.test(from)) throw new ProductError(`${o.from} isn't an email address.`);
  const { ws, d, key } = await asOwner(pool, o.owner, async (c, user) => {
    await c.query("select pg_advisory_xact_lock(hashtextextended('product:' || $1, 0))", [user]);
    let ws = await workspaceOf(c, user, name);
    if (!ws) {
      ws = (await c.query<{ id: string }>("insert into workspaces (name, named) values ($1, true) returning id", [name])).rows[0].id;
      await c.query("insert into workspace_members (workspace_id, user_id, role) values ($1, $2, 'owner')", [ws, user]);
    }
    await c.query(
      `insert into workspace_billing (workspace_id, plan) values ($1, $2)
       on conflict (workspace_id) do update set plan = excluded.plan, trial_ends_at = null where workspace_billing.stripe_subscription_id is null`,
      [ws, PLAN],
    );
    await c.query("select send_settings_of($1)", [ws]);
    await c.query("update send_settings set own_product = true where workspace_id = $1 and not own_product", [ws]);
    await c.query("update send_settings set from_email = $2, from_name = coalesce(from_name, $3), updated_at = now() where workspace_id = $1 and from_email is distinct from $2", [ws, from, name]);
    const had = await domainOf(c, ws, from);
    if (had && !ready(had)) await c.query("select sending_domain_check_now($1)", [had.id]);
    if (!had) {
      const host = from.split("@")[1];
      const other = await c.query("select 1 from sending_domains where domain = $1", [host]);
      if (other.rowCount) throw new ProductError(`${host} is already in another Claritia workspace. Remove it there under Emails, Domains, or use an address on a subdomain such as mail.${host}.`);
      await c.query("select sending_domain_add($1, $2)", [ws, host]);
    }
    const key = await c.query("select 1 from api_keys where workspace_id = $1 and name = $2 and revoked_at is null and scopes @> $3", [ws, keyName(name), SCOPES]);
    return { ws, d: (await domainOf(c, ws, from))!, key: !!key.rowCount };
  });

  // `key`: the product's key can do all it needs. One made before a scope was added can't.
  const out: Line[] = [["workspace", ws], ["domain", d.domain], ["ready", ready(d) ? "yes" : "no"], ["key", key ? "yes" : "no"]];
  if (d.error) out.push(["error", d.error.replace(/\s+/g, " ")]);
  // Registrars want the name without the domain they already know.
  const zone = psl.get(d.domain) ?? d.domain;
  const short = (n: string) => (n === zone ? "@" : n.endsWith(`.${zone}`) ? n.slice(0, -zone.length - 1) : n);
  for (const r of d.records ?? []) {
    const [, priority, host] = r.type === "MX" ? (/^(\d+) (.+)$/.exec(r.value) ?? []) : [];
    out.push(["record", r.status, r.type, short(r.name), host ?? r.value, priority ?? "", r.seen ?? ""]);
  }
  out.push(["zone", zone], ["nameservers", (await nameservers(zone).catch(() => [])).join(" ")]);
  return out;
}

export async function keys(pool: pg.Pool, o: { name: string; owner: string; webhook: string }): Promise<Line[]> {
  const e = checkEndpoint({ url: o.webhook, events: EVENTS });
  if ("error" in e) throw new ProductError(e.error);
  if (!e.url || !e.events) throw new ProductError("The webhook address is missing.");
  const label = keyName(o.name);
  const [key, secret] = [makeKey(), newSecret()];
  const s = sealEndpoint(e.url, secret);
  return asOwner(pool, o.owner, async (c, user) => {
    const ws = await workspaceOf(c, user, o.name.trim());
    if (!ws) throw new ProductError(`There's no workspace named ${o.name}.`);
    const from = (await c.query<{ from_email: string | null }>("select from_email from send_settings where workspace_id = $1", [ws])).rows[0]?.from_email;
    const d = from ? await domainOf(c, ws, from) : null;
    if (!d || !ready(d)) throw new ProductError("The sending domain isn't verified yet.");
    // The ones made here before go: the product keeps only the newest.
    await c.query("update api_keys set revoked_at = now() where workspace_id = $1 and name = $2 and revoked_at is null", [ws, label]);
    await c.query("delete from webhook_endpoints where workspace_id = $1 and via = 'app' and description = $2", [ws, label]);
    await c.query("select create_api_key_v2($1, $2, $3, $4, $5, null, false)", [ws, label, key.prefix, key.hash, SCOPES]);
    await c.query("select webhook_save($1, null, $2, $3, $4, $5, $6, true, $7)", [ws, s.host, s.sealed, s.hint, e.events, label, user]);
    return [["key", key.key], ["secret", secret]];
  });
}

/** A product's workflow as a draft. */
export function bodyOf(w: Product["workflows"][number], owner: string, page?: Product["page"]): Body {
  const step = (s: ProductStep): Step => {
    const id = newStepId();
    if ("mail" in s) {
      const email = recipeEmail({ key: id, subject: s.mail, preheader: s.preheader, make: s.make }, null, { calendar: s.to });
      if (page) {
        const rule = { base: { "background-color": page.light }, "base:dark": { "background-color": page.dark } };
        email.doc.styles = { ...email.doc.styles, email: { body: { base: { ...rule.base, "padding-top": "0px", "padding-bottom": "0px" }, "base:dark": rule["base:dark"] }, content: rule } };
      }
      return { id, kind: "email", from: "team", approved: false, email };
    }
    if ("alert" in s) return { id, kind: "slack", to: owner, text: s.alert };
    if ("days" in s) return { id, kind: "wait", days: s.days, hours: 0, weekday: [1, 2, 3, 4, 5], at: "09:00" };
    return { id, kind: "branch", match: "all", conds: s.if, yes: s.yes.map(step), no: s.no.map(step) };
  };
  return {
    trigger: { kind: "event", name: w.event },
    steps: w.steps.map(step),
    goals: [],
    entry: w.again ? { mode: "repeat", gapDays: w.again } : { mode: "once", gapDays: 30 },
    ...(w.instant ? { tx: { hide: w.hide === true } } : { stopOn: [] }),
  };
}

export async function workflows(pool: pg.Pool, o: { name: string; owner: string; reply: string; address: string }): Promise<Line[]> {
  const product = PRODUCTS[o.name.trim().toLowerCase()];
  if (!product) throw new ProductError(`${o.name} has no workflows here.`);
  const [reply, address] = [o.reply.trim().toLowerCase(), o.address.trim()];
  if (!ADDRESS.test(reply)) throw new ProductError(`${o.reply} isn't an email address.`);
  if (address && (address.length < 10 || address.length > 300)) throw new ProductError("The company's postal address isn't complete.");
  return asOwner(pool, o.owner, async (c, user) => {
    await c.query("select pg_advisory_xact_lock(hashtextextended('product:' || $1, 0))", [user]);
    const ws = await workspaceOf(c, user, o.name.trim());
    if (!ws) throw new ProductError(`There's no workspace named ${o.name}.`);
    await c.query("select send_settings_of($1)", [ws]);
    await c.query("update send_settings set reply_to = $2, address = coalesce(nullif($3, ''), address), updated_at = now() where workspace_id = $1", [ws, reply, address]);
    // A folder says it was done before: what's there now is the team's, edited or deleted.
    const have = new Set((await c.query<{ name: string }>("select name from workflow_folders where workspace_id = $1", [ws])).rows.map((f) => f.name));
    const groups = [{ folder: product.folder, workflows: product.workflows }, ...(product.more ?? [])].filter((g) => !have.has(g.folder));
    if (!groups.length) return [["workflows", "kept"]];
    const branded = await c.query("select 1 from brand_kits where workspace_id = $1 and tokens <> '{}'::jsonb", [ws]);
    if (!branded.rowCount) await c.query("insert into brand_kits (workspace_id, name, tokens) values ($1, $2, $3)", [ws, o.name.trim(), JSON.stringify(cleanTokens(product.look).tokens)]);
    for (const [label, type] of product.fields)
      if (!(await c.query("select 1 from fields where workspace_id = $1 and object = 'contact' and label = $2", [ws, label])).rowCount) await c.query("select audience_field_save($1, null, $2, $3, '[]')", [ws, label, type]);
    for (const g of groups) {
      const folder = (await c.query<{ id: string }>("select workflow_folder_save($1, null, $2) id", [ws, g.folder])).rows[0].id;
      for (const w of g.workflows) {
        const { rows } = await c.query<{ r: { id: string } }>("select workflow_save($1, null, $2, $3, null) r", [ws, w.name, JSON.stringify(bodyOf(w, user, product.page))]);
        await c.query("select workflow_set_folder($1, $2, $3)", [ws, rows[0].r.id, folder]);
      }
    }
    return [["workflows", String(groups.reduce((n, g) => n + g.workflows.length, 0))]];
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [what, name = "", owner = "", last = "", address = ""] = process.argv.slice(2);
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 1, statement_timeout: 30_000, connectionTimeoutMillis: 10_000 });
  try {
    if (what !== "connect" && what !== "keys" && what !== "workflows") throw new ProductError("Usage: product.ts connect <name> <owner> <from> | keys <name> <owner> <webhook> | workflows <name> <owner> <replies> <company address>");
    const lines = what === "connect" ? await connect(pool, { name, owner, from: last }) : what === "keys" ? await keys(pool, { name, owner, webhook: last }) : await workflows(pool, { name, owner, reply: last, address });
    console.log(lines.map((l) => l.map((v) => v.replace(/[\t\r\n]+/g, " ")).join("\t")).join("\n"));
  } catch (e) {
    console.error(e instanceof ProductError ? e.message : `Claritia couldn't do it: ${(e as Error).message}`);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}
