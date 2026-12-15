// Google Ads: reports from the Google Ads API (searchStream with GAQL), audiences through Google's Data Manager API
// (Customer Match lists). Building requests and reading answers only, so saved answers test them; platforms.ts calls.

import { isAccountId, toAmount, toCount } from "./numbers.ts";
import type { AdAccount, StatRow, Window } from "./types.ts";

export const GOOGLE_ADS_BASE = "https://googleads.googleapis.com/v26";
export const DATA_MANAGER_BASE = "https://datamanager.googleapis.com/v1";
export const ADWORDS_SCOPE = "https://www.googleapis.com/auth/adwords";
export const DATA_MANAGER_SCOPE = "https://www.googleapis.com/auth/datamanager";
/** Audience members a Data Manager ingest takes at once. */
export const GOOGLE_BATCH = 10_000;

type Money = { costMicros?: string | number; impressions?: string | number; clicks?: string | number; conversions?: string | number };
type GoogleRow = {
  customerClient?: { id?: string | number; descriptiveName?: string; manager?: boolean; currencyCode?: string; status?: string };
  campaign?: { id?: string | number; name?: string };
  metrics?: Money;
  segments?: { date?: string };
  userList?: { id?: string | number; name?: string };
};

/** Every row of a searchStream answer: an array of batches, each with its results. */
function rowsOf(stream: unknown): GoogleRow[] {
  const batches = Array.isArray(stream) ? (stream as { results?: unknown }[]) : [];
  return batches.flatMap((b) => (b && Array.isArray(b.results) ? (b.results as GoogleRow[]) : []));
}

/** The headers a Google Ads API call carries: the manager it goes through, and the developer token if the server has one. */
export function googleHeaders(login: string | null, developerToken: string): Record<string, string> {
  return { ...(login ? { "login-customer-id": login } : {}), ...(developerToken ? { "developer-token": developerToken } : {}) };
}

export const googleSearchUrl = (customer: string) => `${GOOGLE_ADS_BASE}/customers/${customer}/googleAds:searchStream`;

export const GOOGLE_TOP_URL = `${GOOGLE_ADS_BASE}/customers:listAccessibleCustomers`;

/** The customers the sign-in reaches directly ("customers/1234567890"). */
export function parseGoogleTop(answer: unknown): string[] {
  const names = (answer as { resourceNames?: unknown } | null)?.resourceNames;
  return (Array.isArray(names) ? names : []).map((n) => String(n).split("/")[1] ?? "").filter(isAccountId);
}

export const GOOGLE_CLIENTS_QUERY =
  "SELECT customer_client.id, customer_client.descriptive_name, customer_client.manager, customer_client.currency_code, customer_client.status FROM customer_client WHERE customer_client.level <= 1";

/** The ad accounts under one customer reached directly: itself, or a manager's clients. Managers and closed ones are left out. */
export function parseGoogleClients(stream: unknown, top: string): AdAccount[] {
  return rowsOf(stream).flatMap((r) => {
    const c = r.customerClient;
    const id = String(c?.id ?? "");
    if (!c || c.manager || !isAccountId(id) || (c.status && c.status !== "ENABLED")) return [];
    return [{ id, name: c.descriptiveName || id, currency: c.currencyCode ?? null, login: id === top ? null : top }];
  });
}

export const googleStatsQuery = (w: Window) =>
  `SELECT campaign.id, campaign.name, segments.date, metrics.cost_micros, metrics.impressions, metrics.clicks, metrics.conversions FROM campaign WHERE segments.date BETWEEN '${w.from}' AND '${w.to}'`;

/** Each campaign's day from a stats searchStream answer. */
export function parseGoogleStats(stream: unknown): StatRow[] {
  return rowsOf(stream).flatMap((r) => {
    const id = String(r.campaign?.id ?? "");
    const day = r.segments?.date ?? "";
    if (!id || !day) return [];
    const m = r.metrics ?? {};
    return [{ campaign_id: id, campaign_name: r.campaign?.name ?? "", day, spend_micros: toCount(m.costMicros), impressions: toCount(m.impressions), clicks: toCount(m.clicks), conversions: toAmount(m.conversions) }];
  });
}

/** Finds the Customer Match list a job made before, by the tag in its name (the tag is "Claritia" and hex only). */
export const googleListQuery = (tag: string) => `SELECT user_list.id, user_list.name FROM user_list WHERE user_list.name LIKE '%${tag}%'`;

export function parseGoogleListFind(stream: unknown, tag: string): string | null {
  const hit = rowsOf(stream).find((r) => (r.userList?.name ?? "").includes(tag) && r.userList?.id !== undefined);
  return hit ? String(hit.userList!.id) : null;
}

const googleAccount = (id: string) => ({ accountType: "GOOGLE_ADS", accountId: id });

/** Data Manager's header for a call made through a manager account. */
export const dataManagerHeaders = (login: string | null): Record<string, string> => (login ? { "login-account": `accountTypes/GOOGLE_ADS/accounts/${login}` } : {});

export const googleListUrl = (customer: string) => `${DATA_MANAGER_BASE}/accountTypes/GOOGLE_ADS/accounts/${customer}/userLists`;

/** A new Customer Match list for emails the team uploads. Membership lasts as long as Google allows. */
export const googleListBody = (name: string) => ({
  displayName: name,
  description: "Sent from Claritia",
  ingestedUserListInfo: { uploadKeyTypes: ["CONTACT_ID"], contactIdInfo: { dataSourceType: "DATA_SOURCE_TYPE_FIRST_PARTY" } },
});

/** The new list's id: `id`, or the end of its resource name. */
export function parseGoogleList(answer: unknown): string | null {
  const a = (answer ?? {}) as { id?: unknown; name?: unknown };
  const id = a.id !== undefined ? String(a.id) : String(a.name ?? "").split("/").pop() ?? "";
  return isAccountId(id) ? id : null;
}

export const GOOGLE_INGEST_URL = `${DATA_MANAGER_BASE}/audienceMembers:ingest`;

/** One batch of hashed emails for a list. Adding someone already on the list changes nothing. */
export function googleIngestBody(customer: string, login: string | null, listId: string, hashes: readonly string[]) {
  return {
    destinations: [{ operatingAccount: googleAccount(customer), ...(login ? { loginAccount: googleAccount(login) } : {}), productDestinationId: listId }],
    audienceMembers: hashes.map((h) => ({ compositeData: { userData: { userIdentifiers: [{ emailAddress: h }] } } })),
    encoding: "HEX",
    termsOfService: { customerMatchTermsOfServiceStatus: "ACCEPTED" },
  };
}
