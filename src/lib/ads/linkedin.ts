// LinkedIn ads on the Marketing API: ad accounts and campaigns (r_ads), each campaign's day (r_ads_reporting), and
// matched audiences as DMP segments (rw_dmp_segments). Building requests and reading answers only.

import { decimalToMicros, isAccountId, toAmount, toCount } from "./numbers.ts";
import type { AdAccount, StatRow, Window } from "./types.ts";

export const LINKEDIN_BASE = "https://api.linkedin.com/rest";
export const LINKEDIN_VERSION = "202611";
export const LINKEDIN_SCOPE = "r_ads r_ads_reporting rw_dmp_segments";
/** Hashed emails one batch call adds to a segment. */
export const LINKEDIN_BATCH = 5_000;
/** Rows the analytics finder returns at most; a full answer may have been cut short. */
export const LINKEDIN_ROW_CAP = 15_000;
/** Days one analytics call covers, so a long window stays under the row cap. */
export const LINKEDIN_PIECE_DAYS = 30;
/** LinkedIn asks for a short wait between making a segment and adding people to it. */
export const LINKEDIN_SEGMENT_WAIT_MS = 5_000;
const LINKEDIN_PAGE = 1_000;
/** Month and day as two digits. */
const PAD = 2;
const GONE = new Set(["CANCELED", "REMOVED", "PENDING_DELETION"]);

export const linkedinHeaders = (more: Record<string, string> = {}): Record<string, string> => ({ "LinkedIn-Version": LINKEDIN_VERSION, "X-Restli-Protocol-Version": "2.0.0", ...more });

export const accountUrn = (id: string) => `urn:li:sponsoredAccount:${id}`;

/** The id at the end of a LinkedIn URN ("urn:li:sponsoredCampaign:123" is "123"), or the value as it is. */
export const urnId = (v: unknown) => String(v ?? "").split(":").pop() ?? "";

type Paged<T> = { elements?: T[]; metadata?: { nextPageToken?: string } };

const elementsOf = <T>(answer: unknown): T[] => {
  const e = (answer as Paged<T> | null)?.elements;
  return Array.isArray(e) ? e : [];
};

const tokenOf = (answer: unknown): string | null => (answer as Paged<unknown> | null)?.metadata?.nextPageToken || null;

const paged = (path: string, token: string | null) => `${LINKEDIN_BASE}${path}?q=search&pageSize=${LINKEDIN_PAGE}${token ? `&pageToken=${encodeURIComponent(token)}` : ""}`;

export const linkedinAccountsUrl = (token: string | null) => paged("/adAccounts", token);

export function parseLinkedinAccounts(answer: unknown): { items: AdAccount[]; next: string | null } {
  type Raw = { id?: number | string; name?: string; currency?: string; status?: string };
  const items = elementsOf<Raw>(answer).flatMap((a) => {
    const id = String(a.id ?? "");
    return isAccountId(id) && !GONE.has(a.status ?? "") ? [{ id, name: a.name || id, currency: a.currency ?? null, login: null }] : [];
  });
  return { items, next: tokenOf(answer) };
}

export const linkedinCampaignsUrl = (account: string, token: string | null) => paged(`/adAccounts/${account}/adCampaigns`, token);

export function parseLinkedinCampaigns(answer: unknown): { items: [string, string][]; next: string | null } {
  const items = elementsOf<{ id?: number | string; name?: string }>(answer).flatMap((c): [string, string][] => (c.id !== undefined ? [[String(c.id), c.name ?? ""]] : []));
  return { items, next: tokenOf(answer) };
}

/** LinkedIn's date: "2026-12-01" is (year:2026,month:12,day:1). */
function restliDate(day: string): string {
  const [year, month, date] = day.split("-").map(Number);
  return `(year:${year},month:${month},day:${date})`;
}

const dayOf = (d: { year?: number; month?: number; day?: number } | undefined) =>
  d?.year && d.month && d.day ? `${d.year}-${String(d.month).padStart(PAD, "0")}-${String(d.day).padStart(PAD, "0")}` : "";

/** Each campaign's day in one account. Rest.li lists go in the address as they are; only the URN is encoded. */
export const linkedinStatsUrl = (account: string, w: Window) =>
  `${LINKEDIN_BASE}/adAnalytics?q=analytics&pivot=CAMPAIGN&timeGranularity=DAILY&dateRange=(start:${restliDate(w.from)},end:${restliDate(w.to)})` +
  `&accounts=List(${encodeURIComponent(accountUrn(account))})&fields=dateRange,pivotValues,costInLocalCurrency,impressions,clicks,externalWebsiteConversions,oneClickLeads`;

/** Rows from an analytics answer; names come from the campaigns read before. Conversions: website conversions plus lead form fills. */
export function parseLinkedinStats(answer: unknown, names: ReadonlyMap<string, string>): StatRow[] {
  type Raw = {
    dateRange?: { start?: { year?: number; month?: number; day?: number } };
    pivotValues?: string[];
    costInLocalCurrency?: string | number;
    impressions?: number;
    clicks?: number;
    externalWebsiteConversions?: number;
    oneClickLeads?: number;
  };
  return elementsOf<Raw>(answer).flatMap((r) => {
    const id = urnId(r.pivotValues?.[0]);
    const day = dayOf(r.dateRange?.start);
    if (!id || !day) return [];
    return [{ campaign_id: id, campaign_name: names.get(id) ?? "", day, spend_micros: decimalToMicros(r.costInLocalCurrency), impressions: toCount(r.impressions), clicks: toCount(r.clicks), conversions: toAmount(toCount(r.externalWebsiteConversions) + toCount(r.oneClickLeads)) }];
  });
}

export const linkedinCount = (answer: unknown) => elementsOf(answer).length;

/** The segment a job made before for this audience: LinkedIn keeps our id as the segment's source id. */
export const linkedinSegmentFindUrl = (account: string, audienceId: string) =>
  `${LINKEDIN_BASE}/dmpSegments?${new URLSearchParams({ q: "account", account: accountUrn(account), sourcePlatform: "PARTNER_API", sourceSegmentId: audienceId })}`;

export function parseLinkedinSegmentFind(answer: unknown, audienceId: string): string | null {
  const hit = elementsOf<{ id?: number | string; sourceSegmentId?: string }>(answer).find((s) => s.sourceSegmentId === audienceId && s.id !== undefined);
  return hit ? urnId(hit.id) : null;
}

export const LINKEDIN_SEGMENTS_URL = `${LINKEDIN_BASE}/dmpSegments`;

export const linkedinSegmentBody = (account: string, audienceId: string, name: string) => ({
  name,
  sourcePlatform: "PARTNER_API",
  sourceSegmentId: audienceId,
  account: accountUrn(account),
  type: "USER",
  destinations: [{ destination: "LINKEDIN" }],
});

/** The new segment's id, from the x-restli-id header ("123" or its URN). */
export const parseLinkedinSegmentId = (header: string | null) => (header ? urnId(header) || null : null);

export const linkedinUsersUrl = (segment: string) => `${LINKEDIN_BASE}/dmpSegments/${encodeURIComponent(segment)}/users`;

/** One batch of hashed emails. Adding someone already in the segment changes nothing. */
export const linkedinUsersBody = (hashes: readonly string[]) => ({
  elements: hashes.map((h) => ({ action: "ADD", userIds: [{ idType: "SHA256_EMAIL", idValue: h }] })),
});
