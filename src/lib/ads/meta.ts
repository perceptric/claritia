// Meta (Facebook and Instagram ads) on the Marketing API, with the long-lived token from Continue with Facebook (or a
// token pasted before sign-in came). Reading needs
// ads_read (or ads_management); audiences need ads_management. Building requests and reading answers only.

import { decimalToMicros, isAccountId, toAmount, toCount } from "./numbers.ts";
import type { AdAccount, StatRow, Window } from "./types.ts";

export const META_BASE = "https://graph.facebook.com/v25.0";
/** Hashed emails one call adds to a Custom Audience. */
export const META_BATCH = 10_000;
/** Rows a page of the Graph API holds. */
const META_PAGE = 500;
/** Meta's account_status for a closed account. */
const CLOSED = 101;

/** The token rides in the address: the Graph API's own way, and the stored key isn't a Bearer token. */
const signed = (path: string, params: Record<string, string>, token: string) => `${META_BASE}${path}?${new URLSearchParams({ ...params, access_token: token })}`;

/** A page's next address, only when it's Meta's own (it carries the token already). */
function nextOf(answer: unknown): string | null {
  const next = (answer as { paging?: { next?: unknown } } | null)?.paging?.next;
  return typeof next === "string" && next.startsWith(`${META_BASE}/`) ? next : null;
}

const dataOf = <T>(answer: unknown): T[] => {
  const data = (answer as { data?: unknown } | null)?.data;
  return Array.isArray(data) ? (data as T[]) : [];
};

export const metaPermissionsUrl = (token: string) => signed("/me/permissions", {}, token);

/** The permissions the token has. */
export function parseMetaPermissions(answer: unknown): Set<string> {
  return new Set(dataOf<{ permission?: string; status?: string }>(answer).filter((p) => p.status === "granted" && p.permission).map((p) => p.permission!));
}

/** What the token lacks: ads_read to read the numbers (ads_management covers it), ads_management for audiences. */
export function metaMissing(granted: Set<string>): string[] {
  return [
    ...(granted.has("ads_read") || granted.has("ads_management") ? [] : ["ads_read"]),
    ...(granted.has("ads_management") ? [] : ["ads_management"]),
  ];
}

export const metaAccountsUrl = (token: string) => signed("/me/adaccounts", { fields: "account_id,name,currency,account_status", limit: String(META_PAGE) }, token);

export function parseMetaAccounts(answer: unknown): { items: AdAccount[]; next: string | null } {
  type Raw = { account_id?: string; name?: string; currency?: string; account_status?: number };
  const items = dataOf<Raw>(answer).flatMap((a) => (isAccountId(a.account_id) && a.account_status !== CLOSED ? [{ id: a.account_id, name: a.name || a.account_id, currency: a.currency ?? null, login: null }] : []));
  return { items, next: nextOf(answer) };
}

export const metaInsightsUrl = (account: string, w: Window, token: string) =>
  signed(
    `/act_${account}/insights`,
    {
      level: "campaign",
      time_increment: "1",
      time_range: JSON.stringify({ since: w.from, until: w.to }),
      fields: "campaign_id,campaign_name,spend,impressions,clicks,actions,date_start",
      limit: String(META_PAGE),
    },
    token,
  );

type MetaAction = { action_type?: string; value?: string | number };

/** Leads: Meta's "lead" action counts both kinds; without it, instant forms plus pixel leads. */
function metaLeads(actions: MetaAction[] | undefined): number {
  const by = new Map((actions ?? []).map((a) => [a.action_type ?? "", toAmount(a.value)]));
  if (by.has("lead")) return by.get("lead")!;
  return toAmount((by.get("onsite_conversion.lead_grouped") ?? 0) + (by.get("offsite_conversion.fb_pixel_lead") ?? 0));
}

export function parseMetaInsights(answer: unknown): { items: StatRow[]; next: string | null } {
  type Raw = { campaign_id?: string; campaign_name?: string; spend?: string; impressions?: string; clicks?: string; actions?: MetaAction[]; date_start?: string };
  const items = dataOf<Raw>(answer).flatMap((r) =>
    r.campaign_id && r.date_start
      ? [{ campaign_id: r.campaign_id, campaign_name: r.campaign_name ?? "", day: r.date_start, spend_micros: decimalToMicros(r.spend), impressions: toCount(r.impressions), clicks: toCount(r.clicks), conversions: metaLeads(r.actions) }]
      : [],
  );
  return { items, next: nextOf(answer) };
}

export const metaAudiencesUrl = (account: string, token: string) => signed(`/act_${account}/customaudiences`, { fields: "id,name", limit: String(META_PAGE) }, token);

/** The audience a job made before, by the tag in its name. */
export function parseMetaAudiences(answer: unknown, tag: string): { found: string | null; next: string | null } {
  const hit = dataOf<{ id?: string; name?: string }>(answer).find((a) => a.id && (a.name ?? "").includes(tag));
  return { found: hit?.id ?? null, next: nextOf(answer) };
}

export const metaCreateUrl = (account: string, token: string) => signed(`/act_${account}/customaudiences`, {}, token);

/** A new Custom Audience from a customer list the team gives. */
export const metaCreateBody = (name: string) =>
  new URLSearchParams({ name, subtype: "CUSTOM", customer_file_source: "USER_PROVIDED_ONLY", description: "Sent from Claritia" });

export const metaUsersUrl = (audience: string, token: string) => signed(`/${encodeURIComponent(audience)}/users`, {}, token);

/** One batch of hashed emails. Adding someone already in the audience changes nothing. */
export const metaUsersBody = (hashes: readonly string[]) => new URLSearchParams({ payload: JSON.stringify({ schema: "EMAIL_SHA256", data: hashes }) });

export const parseMetaId = (answer: unknown): string | null => {
  const id = (answer as { id?: unknown } | null)?.id;
  return typeof id === "string" && id ? id : null;
};
