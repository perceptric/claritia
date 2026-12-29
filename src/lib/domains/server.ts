import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { SITE_HOST } from "../site.ts";
import { domainError, linkTarget, nextState, pointsAt, systemProbe, systemResolver, type DomainState, type Probe, type Resolver } from "./check.ts";
import { forgetDomain } from "./resolve.ts";
import { dbError } from "../errors.ts";

// A workspace's link domain on the server (docs/sharing-plan.md step 4): checking it, and the address its links use.

export type DomainRow = { workspace_id: string; hostname: string; status: DomainState; dns_ok: boolean; cert_ok: boolean; last_error: string | null; checked_at: string | null };

const ERROR_CHARS = 300;

/**
 * Check the DNS, then (only when it points at us) the secure link with an HTTPS probe, and save the new state.
 * `table` is link_domains or tracking_domains (same columns).
 */
export async function checkDomain(db: SupabaseClient, row: DomainRow, o: { probe?: Probe; resolver?: Resolver; target?: string; table?: "link_domains" | "tracking_domains" } = {}): Promise<DomainRow> {
  const target = o.target ?? linkTarget();
  const dnsOk = await pointsAt(row.hostname, target, o.resolver ?? systemResolver);
  const cert = dnsOk ? await (o.probe ?? systemProbe)(row.hostname) : null;
  const next = nextState({ status: row.status, certOk: row.cert_ok }, dnsOk, cert);
  const error = next.status === "active" ? null : domainError(row.hostname, target, dnsOk, next.certOk)?.slice(0, ERROR_CHARS) ?? null;
  const patch = { status: next.status, dns_ok: dnsOk, cert_ok: next.certOk, last_error: error, checked_at: new Date().toISOString() };
  const { error: e } = await db.from(o.table ?? "link_domains").update(patch).eq("workspace_id", row.workspace_id);
  if (e) throw dbError(e);
  forgetDomain(row.hostname);
  return { ...row, ...patch };
}

const CLAIM_MS = 24 * 60 * 60_000;

/**
 * Save a workspace's domain. A domain is one workspace's at a time, but one added over a day ago that never pointed
 * here gives way, so adding someone else's domain can't keep its owner out.
 */
export async function addDomain(db: SupabaseClient, ws: string, hostname: string, cols: string, table: "link_domains" | "tracking_domains" = "link_domains") {
  const add = () => db.from(table).insert({ workspace_id: ws, hostname }).select(cols).single();
  const first = await add();
  if (first.error?.code !== "23505") return first;
  const freed = await db.from(table).delete().eq("hostname", hostname).eq("status", "pending").eq("dns_ok", false).lt("created_at", new Date(Date.now() - CLAIM_MS).toISOString()).select("workspace_id");
  return freed.data?.length ? add() : first;
}

/** The address a workspace's links start with: its active custom domain, its subdomain when those are on, else none. */
export async function linkBase(db: SupabaseClient, ws: string): Promise<string | null> {
  const [d, w] = await Promise.all([db.from("link_domains").select("hostname, status").eq("workspace_id", ws).maybeSingle(), db.from("workspaces").select("booking_slug").eq("id", ws).maybeSingle()]);
  const dom = d.data as { hostname: string; status: string } | null;
  if (dom?.status === "active") return `https://${dom.hostname}`;
  const slug = (w.data as { booking_slug: string | null } | null)?.booking_slug;
  return process.env.LINK_SUBDOMAINS === "1" && slug ? `https://${slug}.${SITE_HOST}` : null;
}
