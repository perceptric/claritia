// What the Ads section (docs/conversion-layout-plan.md Part 6) passes between the platforms, the jobs and the page.
// Safe for the browser: no Node modules here.

export type AdPlatform = "google_ads" | "meta_ads" | "linkedin_ads";

export const AD_PLATFORMS: readonly AdPlatform[] = ["google_ads", "meta_ads", "linkedin_ads"];

export const isAdPlatform = (kind: string): kind is AdPlatform => (AD_PLATFORMS as readonly string[]).includes(kind);

/**
 * The permissions each platform's sign-in needs, as the platform names them: `read` for the numbers, `audience` to
 * send lists. ad_syncs.missing holds the ones a sign-in lacks.
 */
export const NEEDS: Record<AdPlatform, { read: readonly string[]; audience: readonly string[] }> = {
  google_ads: { read: ["adwords"], audience: ["datamanager"] },
  meta_ads: { read: ["ads_read"], audience: ["ads_management"] },
  linkedin_ads: { read: ["r_ads", "r_ads_reporting"], audience: ["rw_dmp_segments"] },
};

/** Too much for one account to read or save. Its status makes it that account's note, so the others go on (refusedOnly). */
export const tooMany = (what: string) => Object.assign(new Error(what), { status: 413 });

/** An ad account a connection reaches. `login`: Google's manager account it's reached through, if any. */
export type AdAccount = { id: string; name: string; currency: string | null; login: string | null };

/** One campaign's day, as ads_stats_save takes it. Spend in micros of the account's currency. */
export type StatRow = {
  campaign_id: string;
  campaign_name: string;
  day: string;
  spend_micros: number;
  impressions: number;
  clicks: number;
  conversions: number;
};

/** Days from `from` to `to`, both included, as YYYY-MM-DD. */
export type Window = { from: string; to: string };

/** How many characters of the audience's id go in the remote audience's name, to find it again after a crash. */
const TAG_CHARS = 8;
/** The longest list name kept in a remote audience's name. */
const NAME_CHARS = 80;

/** The tag in each remote audience's name: unique to the linked list, so a retried job finds the one it made. */
export const audienceTag = (audienceId: string) => `Claritia ${audienceId.replaceAll("-", "").slice(0, TAG_CHARS)}`;

/** The remote audience's name: the list's name and the tag. */
export const audienceName = (listName: string, audienceId: string) => `${listName.trim().slice(0, NAME_CHARS) || "List"} (${audienceTag(audienceId)})`;
