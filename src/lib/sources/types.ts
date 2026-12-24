// The connector contract (docs/contact-sources.md Part 1). Every tool contacts come from is one connector: it
// reads pages of records with a cursor, turns webhooks into records, and (two-way ones) writes changes back.
// The pipeline (sync.ts) does the rest: mapping, cleaning, consent, links, echoes and the sync log.

import type { Target } from "../contacts/fields.ts";
import { UserError } from "../errors.ts";

export type Group = "crm" | "email" | "sheets" | "form" | "product" | "warehouse" | "api" | "ads" | "chat" | "docs" | "files" | "content";
export type ObjectKind = "contacts" | "companies" | "opportunities" | "lists" | "suppressions" | "events" | "records";

/** One record as the tool has it. `id` is the tool's own id; `data` is flat (column → value). */
export type RawRecord = {
  id: string;
  updatedAt?: string | null;
  deleted?: boolean;
  data: Record<string, unknown>;
  /** Lists the record is on, for tools where lists come with their members. */
  lists?: { id: string; name: string }[];
};

/** A page and where to read from next. `more` false means caught up; the cursor is kept for the next run. */
export type Page = { records: RawRecord[]; cursor: string | null; more: boolean };

/** A list and its members by the tool's contact id or by email. */
export type ListPage = { lists: { id: string; name: string; contactIds?: string[]; emails?: string[]; replace: boolean }[]; cursor: string | null; more: boolean };

/**
 * One person from an ecommerce, sign-in or website tool (docs/audienceful-gaps-plan.md G3 to G5), for app_intake (186).
 * marketing: true when the tool says they agreed to marketing email; null or missing when it doesn't say (an order
 * alone never says). unsubscribed: the tool says they opted out. event: the App event a workflow can start on
 * ("shopify.order"); missing for an update that starts nothing. checkout: a checkout's token, checked an hour later for
 * an order. backfill: from the first pull of existing customers, which joins the list but starts no workflow.
 */
export type Intake = {
  email: string;
  first_name?: string | null;
  last_name?: string | null;
  phone?: string | null;
  country?: string | null;
  marketing?: boolean | null;
  unsubscribed?: boolean;
  event?: string;
  data?: Record<string, unknown>;
  checkout?: string;
  backfill?: boolean;
};

export type HookEvent = { dedupe: string; object: "contacts" | "companies"; id: string; deleted?: boolean; record?: RawRecord; intake?: Intake };

/**
 * One person to send. allow: given the record as the tool holds it right now (null when it can't be read), the values
 * that may go on it, so a value typed there is never replaced by one read earlier. optOut: the person unsubscribed here.
 */
export type PushChange = { localId: string; externalId: string | null; values: Record<string, unknown>; allow?: (live: RawRecord | null) => Record<string, unknown>; optOut?: boolean };
/**
 * How a form destination's sync rules shape one push (docs/form-builder.md 7.4). owner: "set" writes the owner
 * column as usual, "keep" leaves the owner of a record the tool already has, "none" never writes it (the tool
 * assigns). autoAssign: Salesforce runs its own assignment rules on new records. create: what a new Salesforce record
 * is. optIn: the person ticked the consent box on this submission.
 */
export type PushOptions = {
  owner?: "set" | "keep" | "none";
  autoAssign?: boolean;
  create?: "Lead" | "Contact";
  optIn?: boolean;
  /** Leave the lead status out of changes to records the CRM has: the scheduled sync takes it from the CRM (220). */
  keepStatus?: boolean;
  /**
   * Email tools (docs/integrations-plan.md step 1): the list, audience, form or group the person joins, its tags, and
   * whether they may get marketing email (they ticked the consent box, or the destination adds everyone).
   */
  list?: string;
  tags?: string[];
  marketing?: boolean;
  /** What a form does with a record the tool already has: write over it, fill its blanks, or leave it alone. */
  exists?: "always" | "if_empty" | "never";
  /** Hold these emails while their records are made, so two calls never make one each; returns the ones held. */
  claim?: (emails: string[]) => Promise<string[]>;
  free?: (emails: string[]) => Promise<void>;
};
/** A record in the tool with the same name at the same company domain, found before creating a new one. */
export type Similar = { id: string; email: string | null; name: string };
/**
 * `gone`: the tool no longer has the record (deleted there and the news missed); the link goes, nothing is re-created.
 * `created`: a new record. `unsure`: the tool never answered a create, so it's looked up again before another try.
 */
export type PushResult = { localId: string; externalId?: string; error?: string; gone?: boolean; skipped?: string; reason?: SyncReason; created?: boolean; unsure?: boolean };

/** An unsubscribe (`out`) or a new sign-up the CRM hasn't heard about, for one linked record (237). */
export type ConsentRow = { external_id: string; local_id: string; out: boolean };
export type ConsentResult = { external_id: string; ok: boolean; changed?: boolean; error?: string };

/** A person to add to a CRM Campaign, or whose member status changes (222). */
export type MemberRow = { contact_id: string; campaign_id: string; status: string; external_id: string; member_id: string | null; event_id: string };
export type MemberResult = { contact_id: string; campaign_id: string; member_id?: string; error?: string };

/** Why a record failed or was skipped, in the sync log (221). */
export type SyncReason = "no_email" | "converted" | "validation" | "picklist" | "required" | "do_not_sync" | "duplicate" | "limit" | "auth" | "merged";

export type Creds =
  | { type: "oauth"; access: string; refresh: string | null; expiresAt: number; extra?: Record<string, string> }
  | { type: "key"; values: Record<string, string> }
  | { type: "hook" }
  /**
   * Signed in on Composio (src/lib/sources/composio.ts): Composio holds the token or key and signs each call for
   * `account`, the connected account (its user is the workspace). `extra`: what the connector reads beyond the
   * sign-in (an org address, a subdomain), found at connect.
   */
  | { type: "composio"; account: string; user: string; toolkit: string; extra?: Record<string, string> };

export type SourceRow = {
  id: string;
  workspace_id: string;
  kind: string;
  name: string;
  account: string | null;
  status: string;
  settings: Settings;
  cursors: Record<string, string>;
  push_cursor: string | null;
};

export type Settings = {
  objects?: Partial<Record<ObjectKind, "both" | "in" | "off">>;
  query?: import("./sql.ts").WhQuery;
  every_min?: number;
  basis?: "opt_in" | "soft_opt_in" | "legitimate_interest" | "none";
  /** Who goes out as a new record: new people (since push_since), one list (push_list), everyone, by lifecycle, or nobody. */
  push_new?: "all" | "lifecycle" | "none" | "new" | "list";
  push_since?: string;
  push_list?: string;
  follow_deletes?: boolean;
  /** Two-way CRMs: write email and form activity to the CRM (on unless false). */
  activity?: boolean;
  /** Salesforce: the scheduled two-way sync is on (220). Off until the owner turns it on. */
  sync?: boolean;
  /** Salesforce: which way people move. both (default), in (into Claritia) or out (into Salesforce). */
  direction?: "both" | "in" | "out";
  /** Salesforce: one mode per Claritia field (221, src/lib/sources/fieldRules.ts). */
  fields?: Record<string, import("./fieldRules.ts").Mode>;
  /** Salesforce: the share of the org's daily API calls a sync may use, 10 to 90 (default 80). */
  daily_cap?: number;
  /** Salesforce: the org's API calls today, as the last round read them. */
  api?: { used: number; max: number; at: string };
};

/** A contact event a CRM hears about (supabase/migrations/040_sync.sql activity_candidates). */
/** A meeting an activity event is about (220): its type's name, start and end in UTC, its link and status. */
export type ActivityMeeting = { name: string; start: string; end: string; url: string | null; status: string; reason: string | null; event_id: string | null };
export type ActivityItem = { id: string; kind: string; at: string; contact_id: string; external_id: string; data: Record<string, unknown>; subject: string | null; meeting?: ActivityMeeting | null };
/** sent: the CRM has it. failed: the CRM said no. unknown: no clear answer, so it isn't sent again. */
export type ActivityResult = { id: string; status: "sent" | "failed" | "unknown"; external_id?: string; error?: string };

export type Ctx = {
  source: SourceRow;
  creds: Creds;
  /**
   * JSON from the tool, with retries on 429 and 5xx, and the token refreshed once on a 401. `once`: a create, never sent
   * twice; no clear answer throws Unclear.
   */
  api<T = unknown>(url: string, init?: RequestInit & { auth?: boolean; timeoutMs?: number; once?: boolean }): Promise<T>;
  /** Wait before asking again. */
  wait?(ms: number): Promise<void>;
  /** A key the person pasted, or a value saved at connect. */
  secret(name: string): string;
  /** The access token, refreshed when it's about to expire. */
  token(): Promise<string>;
  /**
   * One call answering the Response as it came (file uploads read 308s and headers): the sign-in added unless `auth`
   * is false, refreshed once on a 401, within the call's time limit. No retries: the caller decides.
   */
  raw?(url: string, init?: RequestInit & { auth?: boolean; timeoutMs?: number }): Promise<Response>;
  signal?: AbortSignal;
  /** Tests only: reach local databases without TLS. */
  local?: boolean;
  /** A warehouse source's saved query, while it runs. */
  query?: import("./sql.ts").WhQuery;
};

/** One product analytics event (src/lib/sources/analytics.ts). */
export type AnalyticsEvent = {
  /** The dedupe id: the fill's id, or the run and step's for a workflow event. */
  id: string;
  name: string;
  /** The person's email; null for a fill with no email (then the id stands in). */
  userId: string | null;
  at: string;
  props: Record<string, unknown>;
  traits?: Record<string, string>;
};

export type HookRequest = { headers: Headers; body: string; url: string; method: string };

/** Where a fill's row goes: a spreadsheet (and its tab), a base's table, a database; `url` opens it. */
export type RowTarget = { id: string; name: string; url?: string; sheet?: string };
/** File tools (Next step 9): one upload, and a fill's uploads with the folder they go in. */
export type CopyFile = { name: string; type: string; bytes: Uint8Array };
export type CopyFill = { folder: string; files: CopyFile[] };
/** One form fill as a row: its id, when, the form, then a cell per question (named by its label). */
export type FillRow = { id: string; at: string; form: string; cells: { name: string; value: string }[] };

export type CompanyTarget = "skip" | "name" | "domain" | "industry" | "size" | "country" | `f.${string}`;
export type ContactMap = Record<string, Target | "score" | "score_band" | "owner_crm">;

export type Connector = {
  kind: string;
  /** What it pulls. */
  objects: ObjectKind[];
  /** Writes contact changes back. */
  twoWay?: boolean;
  /** Seconds between calls, to stay under half of the tool's limit. */
  gapMs?: number;
  /** The connected account: its id (for account-wide webhooks) and a label for the card. */
  account(ctx: Ctx): Promise<{ id: string; label: string }>;
  pull?(ctx: Ctx, object: Exclude<ObjectKind, "lists">, cursor: string | null): Promise<Page>;
  /** What it pulls when that depends on the source's settings (a warehouse query's target). */
  objectsFor?(source: SourceRow): ObjectKind[];
  lists?(ctx: Ctx, cursor: string | null): Promise<ListPage>;
  /** Records by id, for hooks that only say which record changed. */
  fetch?(ctx: Ctx, object: "contacts" | "companies", ids: string[]): Promise<RawRecord[]>;
  /** Check a webhook's signature; `secret` is the source's hook secret or the app's client secret. */
  verify?(req: HookRequest, secret: string): boolean;
  /** Webhook body → events. */
  parse?(body: unknown, headers: Headers): HookEvent[];
  /** For one webhook URL shared by every account (HubSpot): which account it's for. */
  hookAccount?(body: unknown): string | null;
  push?(ctx: Ctx, changes: PushChange[], o?: PushOptions): Promise<PushResult[]>;
  /** Tell the CRM about unsubscribes and new sign-ups, one result per row (237). */
  consents?(ctx: Ctx, rows: ConsentRow[]): Promise<ConsentResult[]>;
  /** Email tools: the lists (audiences, forms, groups) a person can join, for the form's Sync tab. */
  audiences?(ctx: Ctx): Promise<{ id: string; name: string }[]>;
  /** Email tools that keep tags on a person. */
  tags?: boolean;
  /**
   * Sheets and databases (docs/integrations-plan.md step 2): one row per form fill in the destination's target (a
   * spreadsheet, a table, a database). Columns the target doesn't have yet are added. With `retry` (the delivery ran
   * before and may have landed), the target is searched for the fill's id first, so a retry never adds a second row.
   */
  append?(ctx: Ctx, target: RowTarget, row: FillRow, o: { retry: boolean; person?: { email: string | null; name: string | null } | null; link?: string }): Promise<{ externalId: string; url?: string }>;
  /** The targets a fill can go to (Airtable's tables, Notion's databases), for the form's Sync tab. */
  targets?(ctx: Ctx): Promise<RowTarget[]>;
  /** Records with this first and last name and an email at this domain (the duplicate check in sync rules). */
  similar?(ctx: Ctx, p: { first: string; last: string; domain: string }): Promise<Similar[]>;
  /** Write email and form activity to the CRM, one result per item. */
  activity?(ctx: Ctx, items: ActivityItem[]): Promise<ActivityResult[]>;
  /** Salesforce Campaigns (222): the open ones, a Campaign's member statuses, adding missing statuses, and members. */
  campaigns?(ctx: Ctx): Promise<{ id: string; name: string }[]>;
  campaignStatuses?(ctx: Ctx, campaignId: string): Promise<string[]>;
  addCampaignStatuses?(ctx: Ctx, campaignId: string, labels: string[]): Promise<void>;
  members?(ctx: Ctx, rows: MemberRow[]): Promise<MemberResult[]>;
  /** The org's API calls used today and its daily limit, or null when the tool has no limit to read. */
  room?(ctx: Ctx): Promise<{ used: number; max: number } | null>;
  /** The CRM's users who can own a contact, for routing rules. */
  owners?(ctx: Ctx): Promise<{ id: string; label: string }[]>;
  /** The tool's columns a push can set, when it takes fewer than it sends us. */
  writable?: string[];
  /**
   * Documents (Next step 11): a document per fill from the target template. `retry`: an earlier try may have made
   * it, so look for it first. `wait`: the tool is still making it; the delivery tries again in that many seconds.
   */
  document?(ctx: Ctx, target: RowTarget, fill: import("../documents/tags.ts").DocFill, o: { retry: boolean }): Promise<import("./documents.ts").DocOut>;
  /** Chat tools (docs/integrations-plan.md, Next step 5): post an alert to the channel (`target` for Teams). */
  alert?(ctx: Ctx, target: RowTarget | null, note: import("../chat/note.ts").ChatNote): Promise<void>;
  /** Product analytics (Next step 8): send one event, with its dedupe id, for the person. */
  event?(ctx: Ctx, ev: AnalyticsEvent): Promise<void>;
  /**
   * File tools (docs/integrations-plan.md, Next step 9): copy a fill's uploads into a folder named after the fill,
   * inside `target` (S3: the bucket and prefix the connection names, so `target` may be null). Answers the fill's
   * folder. A run again finds what's there by name first and copies nothing twice.
   */
  copy?(ctx: Ctx, target: RowTarget | null, fill: CopyFill): Promise<{ id: string; url?: string }>;
  /** File tools: make a new folder to copy into, named `name`. */
  makeFolder?(ctx: Ctx, name: string): Promise<RowTarget>;
  /** The record's address in the tool, for the form's Submissions (a link back to what a delivery made). */
  link?(source: SourceRow, externalId: string, secret: (k: string) => string): string | undefined;
  /** Done once after connect: custom properties, webhook subscriptions. */
  setup?(ctx: Ctx, hookUrl: string): Promise<Record<string, string> | void>;
  /** Ecommerce tools: existing customers, a page at a time, for the first pull after connecting (app_backfill job). */
  backfill?(ctx: Ctx, cursor: string | null): Promise<{ rows: Intake[]; cursor: string | null }>;
  /** The consent cell for a record: a basis, "unsubscribed" or "bounced", or null when the record doesn't say. */
  consent?(r: RawRecord): string | null;
  defaults: { contact: ContactMap; company?: Record<string, CompanyTarget>; valueMaps?: Record<string, Record<string, string>> };
  /** Guess targets for columns it doesn't know (forms, where every form has its own questions). */
  guess?: boolean;
};

export class AuthError extends UserError {}
/** The tool never said whether a create landed. */
export class Unclear extends Error {}
export class RateLimited extends UserError {
  retryAfterS: number;
  constructor(message: string, retryAfterS: number) {
    super(message);
    this.retryAfterS = retryAfterS;
  }
}
