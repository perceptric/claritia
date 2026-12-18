// Salesforce, two-way (docs/contact-sources.md Part 4). Leads that aren't converted and Contacts come in through
// queryAll on SystemModstamp (oldest first, 5 minutes of overlap, deleted rows included so deletes come across),
// Accounts as companies. Changes go out through Composite sObject collections, 200 per call; new contacts are
// created as Leads unless Salesforce already has the email. Change Data Capture (Pub/Sub API) comes later; until
// then the pull runs every few minutes.

import { activityText } from "./activity.ts";
import { readCursor } from "./ctx.ts";
import { dealRecord, day, num } from "./opportunities.ts";
import { describeSObject, SF_API } from "./properties.ts";
import type { ActivityItem, ActivityResult, Connector, Ctx, MemberResult, MemberRow, Page, PushChange, PushOptions, PushResult, RawRecord, SyncReason } from "./types.ts";
import { UserError } from "../errors.ts";

const V = SF_API;
const OVERLAP_MS = 5 * 60_000;
const base = (ctx: Ctx) => {
  const u = ctx.secret("instance_url");
  if (!/^https:\/\/[a-z0-9.-]+\.(salesforce|force)\.com$/i.test(u)) throw new UserError("Sign in to Salesforce again.");
  return `${u}/services/data/${V}`;
};

const LEAD = "Id, Email, FirstName, LastName, Title, Phone, Company, Website, Country, State, Status, OwnerId, HasOptedOutOfEmail, EmailBouncedReason, IsDeleted, SystemModstamp, IsConverted, ConvertedContactId, MasterRecordId";
const CONTACT = "Id, Email, FirstName, LastName, Title, Phone, Account.Name, Account.Website, MailingCountry, MailingState, OwnerId, HasOptedOutOfEmail, EmailBouncedReason, IsDeleted, SystemModstamp, MasterRecordId";
/** The checkbox an org adds to Lead and Contact to keep a record out of the sync (221). */
export const DO_NOT_SYNC = "Claritia_Do_Not_Sync__c";
const ACCOUNT = "Id, Name, Website, Industry, NumberOfEmployees, BillingCountry, IsDeleted, SystemModstamp";

type Row = Record<string, unknown> & { Id: string; SystemModstamp: string; IsDeleted?: boolean };
type QueryOut = { records: Row[]; done: boolean; nextRecordsUrl?: string };
type Cur = { phase: "Lead" | "Contact"; since: Record<string, string>; next: string | null; max: string };

const soqlTime = (iso: string) => new Date(iso).toISOString().replace(/\.\d{3}Z$/, "Z");

// Leads and Contacts share one set of column names, so one mapping fits both. A converted Lead, a record marked Do
// not sync and one merged away in Salesforce carry what the sync needs to follow them (221).
function person(type: "Lead" | "Contact", r: Row): RawRecord {
  const acc = (r.Account ?? {}) as Record<string, unknown>;
  const marks = { ConvertedContactId: r.IsConverted ? (r.ConvertedContactId ?? null) : null, MasterRecordId: r.MasterRecordId ?? null, DoNotSync: r[DO_NOT_SYNC] === true };
  const data =
    type === "Lead"
      ? { Type: "Lead", Email: r.Email, FirstName: r.FirstName, LastName: r.LastName, Title: r.Title, Phone: r.Phone, Company: r.Company, Website: r.Website, Country: r.Country, State: r.State, LeadStatus: r.Status, OwnerId: r.OwnerId, HasOptedOutOfEmail: r.HasOptedOutOfEmail, EmailBouncedReason: r.EmailBouncedReason, ...marks }
      : { Type: "Contact", Email: r.Email, FirstName: r.FirstName, LastName: r.LastName, Title: r.Title, Phone: r.Phone, Company: acc.Name, Website: acc.Website, Country: r.MailingCountry, State: r.MailingState, OwnerId: r.OwnerId, HasOptedOutOfEmail: r.HasOptedOutOfEmail, EmailBouncedReason: r.EmailBouncedReason, ...marks };
  return { id: r.Id, updatedAt: r.SystemModstamp, deleted: !!r.IsDeleted, data };
}

async function query(ctx: Ctx, soql: string, next: string | null): Promise<QueryOut> {
  const url = next ? `${ctx.secret("instance_url")}${next}` : `${base(ctx)}/queryAll?q=${encodeURIComponent(soql)}`;
  return ctx.api<QueryOut>(url);
}

async function pullPeople(ctx: Ctx, cursor: string | null): Promise<Page> {
  const c = readCursor<Cur>(cursor, { phase: "Lead", since: {}, next: null, max: "" });
  const since = c.since[c.phase] ?? "1970-01-01T00:00:00.000Z";
  // Converted Leads come too, so their links can move to the Contact. The Do not sync box is read where the org has it.
  const marked = (await customFields(ctx, c.phase))?.has(DO_NOT_SYNC) ? `, ${DO_NOT_SYNC}` : "";
  const soql =
    c.phase === "Lead"
      ? `SELECT ${LEAD}${marked} FROM Lead WHERE SystemModstamp >= ${soqlTime(since)} ORDER BY SystemModstamp ASC`
      : `SELECT ${CONTACT}${marked} FROM Contact WHERE SystemModstamp >= ${soqlTime(since)} ORDER BY SystemModstamp ASC`;
  const d = await query(ctx, soql, c.next);
  const records = d.records.map((r) => person(c.phase, r));
  const max = records.reduce((m, r) => ((r.updatedAt ?? "") > m ? (r.updatedAt as string) : m), c.max);
  if (!d.done && d.nextRecordsUrl) return { records, cursor: JSON.stringify({ ...c, next: d.nextRecordsUrl, max }), more: true };
  const done = { ...c.since, [c.phase]: max ? new Date(Math.max(Date.parse(since), Date.parse(max) - OVERLAP_MS)).toISOString() : since };
  if (c.phase === "Lead") return { records, cursor: JSON.stringify({ phase: "Contact", since: done, next: null, max: "" }), more: true };
  return { records, cursor: JSON.stringify({ phase: "Lead", since: done, next: null, max: "" }), more: false };
}

async function pullAccounts(ctx: Ctx, cursor: string | null): Promise<Page> {
  const c = readCursor<{ since: string; next: string | null; max: string }>(cursor, { since: "1970-01-01T00:00:00.000Z", next: null, max: "" });
  const d = await query(ctx, `SELECT ${ACCOUNT} FROM Account WHERE SystemModstamp >= ${soqlTime(c.since)} ORDER BY SystemModstamp ASC`, c.next);
  const records = d.records.map((r) => ({ id: r.Id, updatedAt: r.SystemModstamp, deleted: !!r.IsDeleted, data: { Name: r.Name, Website: r.Website, Industry: r.Industry, NumberOfEmployees: r.NumberOfEmployees, BillingCountry: r.BillingCountry } }));
  const max = records.reduce((m, r) => (r.updatedAt > m ? r.updatedAt : m), c.max);
  if (!d.done && d.nextRecordsUrl) return { records, cursor: JSON.stringify({ ...c, next: d.nextRecordsUrl, max }), more: true };
  const since = max ? new Date(Math.max(Date.parse(c.since), Date.parse(max) - OVERLAP_MS)).toISOString() : c.since;
  return { records, cursor: JSON.stringify({ since, next: null, max: "" }), more: false };
}

// Opportunities with their account and contact roles, deleted ones included.
const OPPORTUNITY = "Id, Name, Amount, StageName, CloseDate, Probability, IsClosed, IsWon, NextStep, Owner.Name, AccountId, IsDeleted, SystemModstamp, (SELECT ContactId FROM OpportunityContactRoles)";

async function pullOpportunities(ctx: Ctx, cursor: string | null): Promise<Page> {
  const c = readCursor<{ since: string; next: string | null; max: string }>(cursor, { since: "1970-01-01T00:00:00.000Z", next: null, max: "" });
  const d = await query(ctx, `SELECT ${OPPORTUNITY} FROM Opportunity WHERE SystemModstamp >= ${soqlTime(c.since)} ORDER BY SystemModstamp ASC`, c.next);
  const records = d.records.map((r) => {
    const roles = ((r.OpportunityContactRoles as { records?: { ContactId: string }[] } | null)?.records ?? []).map((x) => x.ContactId).filter(Boolean);
    return dealRecord(r.Id, r.SystemModstamp, !!r.IsDeleted, {
      name: (r.Name as string) ?? null,
      amount: num(r.Amount),
      stage: (r.StageName as string) ?? null,
      stageKind: r.IsClosed ? (r.IsWon ? "won" : "lost") : "open",
      closeDate: day(r.CloseDate),
      probability: num(r.Probability),
      owner: (r.Owner as { Name?: string } | null)?.Name ?? null,
      pipeline: null,
      nextStep: (r.NextStep as string) ?? null,
      url: `${ctx.secret("instance_url")}/lightning/r/Opportunity/${r.Id}/view`,
      company: (r.AccountId as string) ?? null,
      contacts: roles,
    });
  });
  const max = records.reduce((m, r) => ((r.updatedAt ?? "") > m ? (r.updatedAt as string) : m), c.max);
  if (!d.done && d.nextRecordsUrl) return { records, cursor: JSON.stringify({ ...c, next: d.nextRecordsUrl, max }), more: true };
  const since = max ? new Date(Math.max(Date.parse(c.since), Date.parse(max) - OVERLAP_MS)).toISOString() : c.since;
  return { records, cursor: JSON.stringify({ since, next: null, max: "" }), more: false };
}

// Our column names to each object's fields, for writes. Custom fields (ending in __c) go as they are.
const OUT: Record<"Lead" | "Contact", Record<string, string>> = {
  Lead: { Email: "Email", FirstName: "FirstName", LastName: "LastName", Title: "Title", Phone: "Phone", Country: "Country", State: "State", LeadStatus: "Status", OwnerId: "OwnerId", ClaritiaScore: "Claritia_Score__c", ClaritiaBand: "Claritia_Band__c" },
  Contact: { Email: "Email", FirstName: "FirstName", LastName: "LastName", Title: "Title", Phone: "Phone", Country: "MailingCountry", State: "MailingState", OwnerId: "OwnerId", ClaritiaScore: "Claritia_Score__c", ClaritiaBand: "Claritia_Band__c" },
};
const typeOf = (id: string) => (id.startsWith("00Q") ? "Lead" : "Contact");
const fieldsFor = (type: "Lead" | "Contact", values: Record<string, unknown>, has: Set<string> | null) => {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(values)) {
    const f = OUT[type][k] ?? (k.endsWith("__c") ? k : null);
    // A custom field the org doesn't have (Claritia's score fields not added yet) is left out, so the rest still saves.
    if (f && (!f.endsWith("__c") || !has || has.has(f))) out[f] = v;
  }
  return out;
};

// Custom fields each object has, read once an hour per org.
const described = new Map<string, { at: number; fields: Set<string> }>();
async function customFields(ctx: Ctx, type: "Lead" | "Contact"): Promise<Set<string> | null> {
  const key = `${ctx.secret("instance_url")}|${type}`;
  const hit = described.get(key);
  if (hit && Date.now() - hit.at < 3_600_000) return hit.fields;
  try {
    const fields = new Set((await describeSObject(ctx, type)).filter((f) => f.name.endsWith("__c") && (f.updateable || f.createable)).map((f) => f.name));
    described.set(key, { at: Date.now(), fields });
    return fields;
  } catch {
    return new Set();
  }
}
const needsCustom = (changes: PushChange[]) => changes.some((c) => Object.keys(c.values).some((k) => k.startsWith("Claritia") || k.endsWith("__c")));
const soqlList = (xs: string[]) => xs.map((x) => `'${x.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`).join(",");

type SaveResult = { id?: string; success: boolean; errors?: { statusCode: string; message: string; fields?: string[] }[] };

/** Salesforce's error codes as the sync log's reasons (221). */
const REASONS: Record<string, SyncReason> = {
  FIELD_CUSTOM_VALIDATION_EXCEPTION: "validation",
  INVALID_OR_NULL_FOR_RESTRICTED_PICKLIST: "picklist",
  REQUIRED_FIELD_MISSING: "required",
  DUPLICATES_DETECTED: "duplicate",
  CANNOT_UPDATE_CONVERTED_LEAD: "converted",
};
const failure = (r: SaveResult | undefined): { error: string; reason?: SyncReason } => {
  const e = r?.errors?.[0];
  return { error: e?.message ?? "Salesforce didn't take this contact.", ...(e && REASONS[e.statusCode] ? { reason: REASONS[e.statusCode] } : {}) };
};

async function collection(ctx: Ctx, method: "POST" | "PATCH", records: Record<string, unknown>[], autoAssign?: boolean) {
  // Salesforce's own assignment rules run on new records only when asked (the Sforce-Auto-Assign header).
  const headers = autoAssign === undefined ? undefined : { "Sforce-Auto-Assign": autoAssign ? "TRUE" : "FALSE" };
  return ctx.api<SaveResult[]>(`${base(ctx)}/composite/sobjects`, { method, body: JSON.stringify({ allOrNone: false, records }), ...(headers ? { headers } : {}) });
}

/** The fields a push writes, shaped by the sync rules: the owner kept or left out, and the consent box. */
function shaped(fields: Record<string, unknown>, o: PushOptions | undefined, existing: boolean): Record<string, unknown> {
  const out = { ...fields };
  if (o?.owner === "none" || (o?.owner === "keep" && existing)) delete out.OwnerId;
  if (o?.keepStatus && existing) delete out.Status;
  if (o?.optIn) out.HasOptedOutOfEmail = false;
  return out;
}

async function pushAll(ctx: Ctx, changes: PushChange[], o?: PushOptions): Promise<PushResult[]> {
  const out: PushResult[] = [];
  for (let i = 0; i < changes.length; i += 200) {
    const part = changes.slice(i, i + 200);
    // New ones: link to a Contact or Lead Salesforce already has with that email, else create a Lead.
    const fresh = part.filter((c) => !c.externalId);
    const emails = fresh.map((c) => String(c.values.Email ?? "").toLowerCase()).filter(Boolean);
    const existing = new Map<string, string>();
    if (emails.length) {
      for (const obj of ["Contact", "Lead"] as const) {
        const where = obj === "Lead" ? " AND IsConverted = false" : "";
        const d = await ctx.api<QueryOut>(`${base(ctx)}/query?q=${encodeURIComponent(`SELECT Id, Email FROM ${obj} WHERE Email IN (${soqlList(emails)})${where}`)}`);
        for (const r of d.records) if (r.Email && !existing.has(String(r.Email).toLowerCase())) existing.set(String(r.Email).toLowerCase(), r.Id);
      }
    }
    const updates = part.map((c) => ({ c, id: c.externalId ?? existing.get(String(c.values.Email ?? "").toLowerCase()) ?? null })).filter((x) => x.id);
    const creates = part.filter((c) => !c.externalId && !existing.has(String(c.values.Email ?? "").toLowerCase()));
    const custom = needsCustom(part) ? { Lead: await customFields(ctx, "Lead"), Contact: await customFields(ctx, "Contact") } : { Lead: null, Contact: null };
    if (updates.length) {
      const res = await collection(ctx, "PATCH", updates.map(({ c, id }) => ({ attributes: { type: typeOf(id!) }, id, ...shaped(fieldsFor(typeOf(id!), c.values, custom[typeOf(id!)]), o, true) })));
      updates.forEach(({ c, id }, j) => {
        const r = res[j];
        if (r?.success) out.push({ localId: c.localId, externalId: id! });
        else if (r?.errors?.some((e) => e.statusCode === "ENTITY_IS_DELETED" || e.statusCode === "NOT_FOUND" || e.statusCode === "INVALID_CROSS_REFERENCE_KEY")) out.push({ localId: c.localId, gone: true });
        else out.push({ localId: c.localId, ...failure(r) });
      });
    }
    if (creates.length) {
      const res = await collection(
        ctx,
        "POST",
        creates.map((c) =>
          o?.create === "Contact"
            ? { attributes: { type: "Contact" }, ...shaped(fieldsFor("Contact", c.values, custom.Contact), o, false), LastName: c.values.LastName || "[not provided]" }
            : { attributes: { type: "Lead" }, ...shaped(fieldsFor("Lead", c.values, custom.Lead), o, false), LastName: c.values.LastName || "[not provided]", Company: c.values.Company || "[not provided]" },
        ),
        o?.autoAssign,
      );
      creates.forEach((c, j) => {
        const r = res[j];
        out.push(r?.success && r.id ? { localId: c.localId, externalId: r.id } : { localId: c.localId, ...failure(r) });
      });
    }
  }
  return out;
}

export const salesforce: Connector = {
  kind: "salesforce",
  objects: ["companies", "contacts", "opportunities"],
  twoWay: true,
  gapMs: 200,
  async account(ctx) {
    const d = await ctx.api<QueryOut>(`${base(ctx)}/query?q=${encodeURIComponent("SELECT Id, Name FROM Organization")}`);
    const org = d.records[0] ?? ({} as Row);
    return { id: String(org.Id ?? ""), label: String(org.Name ?? "Salesforce") };
  },
  pull: (ctx, object, cursor) => (object === "companies" ? pullAccounts(ctx, cursor) : object === "opportunities" ? pullOpportunities(ctx, cursor) : pullPeople(ctx, cursor)),
  push: pushAll,
  async similar(ctx, p) {
    const out: { id: string; email: string | null; name: string }[] = [];
    for (const obj of ["Contact", "Lead"] as const) {
      const where = `FirstName = ${soqlList([p.first])} AND LastName = ${soqlList([p.last])} AND Email LIKE ${soqlList([`%@${p.domain}`])}${obj === "Lead" ? " AND IsConverted = false" : ""}`;
      const d = await ctx.api<QueryOut>(`${base(ctx)}/query?q=${encodeURIComponent(`SELECT Id, Email, FirstName, LastName FROM ${obj} WHERE ${where} LIMIT 5`)}`);
      for (const r of d.records) out.push({ id: String(r.Id), email: (r.Email as string | null) ?? null, name: [r.FirstName, r.LastName].filter(Boolean).join(" ") });
    }
    return out;
  },
  async owners(ctx) {
    const d = await ctx.api<QueryOut>(`${base(ctx)}/query?q=${encodeURIComponent("SELECT Id, Name, Email FROM User WHERE IsActive = true AND UserType = 'Standard' ORDER BY Name LIMIT 2000")}`);
    return d.records.map((r) => ({ id: r.Id, label: String(r.Name ?? r.Email ?? r.Id) }));
  },
  activity: tasks,
  room: hasRoom,
  async campaigns(ctx) {
    const d = await ctx.api<QueryOut>(`${base(ctx)}/query?q=${encodeURIComponent("SELECT Id, Name FROM Campaign WHERE IsActive = true ORDER BY Name LIMIT 500")}`);
    return d.records.map((r) => ({ id: r.Id, name: String(r.Name ?? r.Id) }));
  },
  async campaignStatuses(ctx, id) {
    const d = await ctx.api<QueryOut>(`${base(ctx)}/query?q=${encodeURIComponent(`SELECT Label FROM CampaignMemberStatus WHERE CampaignId = ${soqlList([id])}`)}`);
    return d.records.map((r) => String(r.Label ?? ""));
  },
  async addCampaignStatuses(ctx, id, labels) {
    if (!labels.length) return;
    const res = await collection(ctx, "POST", labels.map((Label) => ({ attributes: { type: "CampaignMemberStatus" }, CampaignId: id, Label, HasResponded: Label !== "Canceled" && Label !== "No-show" })));
    const bad = res.find((r) => !r.success);
    if (bad) throw new UserError(bad.errors?.[0]?.message ?? "Salesforce didn't add the statuses.");
  },
  members: campaignMembers,
  consent(r) {
    if (r.data.EmailBouncedReason) return "bounced";
    if (r.data.HasOptedOutOfEmail === true) return "unsubscribed";
    return null;
  },
  defaults: {
    contact: { Email: "email", FirstName: "first_name", LastName: "last_name", Title: "title", Phone: "phone", Company: "company", Website: "website", Country: "country", State: "region", LeadStatus: "lead_status", OwnerId: "owner_crm", ClaritiaScore: "score", ClaritiaBand: "score_band" },
    company: { Name: "name", Website: "domain", Industry: "industry", NumberOfEmployees: "size", BillingCountry: "country" },
    valueMaps: { LeadStatus: { "Open - Not Contacted": "new", "Working - Contacted": "attempting", "Closed - Converted": "qualified", "Closed - Not Converted": "disqualified" } },
  },
};

// Activity, 200 records a call. Email and form events are completed Tasks on the Lead or Contact. A booked meeting is
// an Event at its time; a move changes that Event's time and a cancel or no-show marks its subject, when Claritia
// made the Event (the meeting's earlier Event id comes with the item, 220). Salesforce has no way to refuse a second
// copy, so the caller claims each event first and never sends one twice.
const BATCH = 200;
const SUBJECT_MAX = 255;
const LOCATION_MAX = 255;
const ERROR_MAX = 300;
const MARK: Record<string, string> = { "meeting.canceled": "Canceled", "meeting.no_show": "No-show" };

type Out = { item: ActivityItem; record: Record<string, unknown> };

function taskOf(x: ActivityItem): Record<string, unknown> {
  const t = activityText(x);
  return {
    attributes: { type: "Task" },
    WhoId: x.external_id,
    Subject: `${t.action}: ${t.title}`.slice(0, SUBJECT_MAX),
    Description: t.detail || undefined,
    Status: "Completed",
    Priority: "Normal",
    ActivityDate: x.at.slice(0, 10),
    TaskSubtype: x.kind.startsWith("email.") ? "Email" : "Task",
  };
}

function eventOf(x: ActivityItem): Record<string, unknown> {
  const m = x.meeting!;
  return {
    attributes: { type: "Event" },
    WhoId: x.external_id,
    Subject: m.name.slice(0, SUBJECT_MAX),
    StartDateTime: m.start,
    EndDateTime: m.end,
    Location: m.url ? m.url.slice(0, LOCATION_MAX) : undefined,
    Description: "Booked in Claritia",
  };
}

/** Which call each item goes out in: a new Event, a change to the meeting's Event, or a Task. */
function sortActivity(items: ActivityItem[]): { create: Out[]; update: Out[] } {
  const create: Out[] = [];
  const update: Out[] = [];
  items.forEach((x) => {
    const m = x.meeting;
    const known = m?.event_id ?? null;
    if (m && x.kind === "meeting.booked") create.push({ item: x, record: eventOf(x) });
    else if (m && x.kind === "meeting.rescheduled" && known) update.push({ item: x, record: { attributes: { type: "Event" }, id: known, StartDateTime: m.start, EndDateTime: m.end } });
    else if (m && x.kind === "meeting.rescheduled") create.push({ item: x, record: eventOf(x) });
    else if (m && known && MARK[x.kind]) update.push({ item: x, record: { attributes: { type: "Event" }, id: known, Subject: `${MARK[x.kind]}: ${m.name}`.slice(0, SUBJECT_MAX) } });
    else create.push({ item: x, record: taskOf(x) });
  });
  return { create, update };
}

const chunked = <T,>(xs: T[]): T[][] => Array.from({ length: Math.ceil(xs.length / BATCH) }, (_, i) => xs.slice(i * BATCH, (i + 1) * BATCH));

async function sendActivity(ctx: Ctx, method: "POST" | "PATCH", outs: Out[]): Promise<ActivityResult[]> {
  const results: ActivityResult[] = [];
  let failed: string | null = null;
  await chunked(outs).reduce(async (prev, part) => {
    await prev;
    if (failed) {
      part.forEach((o) => results.push({ id: o.item.id, status: "unknown", error: failed! }));
      return;
    }
    let res: SaveResult[];
    try {
      res = await collection(ctx, method, part.map((o) => o.record));
    } catch (e) {
      failed = String((e as Error).message).slice(0, ERROR_MAX);
      part.forEach((o) => results.push({ id: o.item.id, status: "unknown", error: failed! }));
      return;
    }
    part.forEach((o, j) => {
      const r = res[j];
      const id = r?.id ?? (method === "PATCH" ? (o.record.id as string) : undefined);
      results.push(r?.success && id ? { id: o.item.id, status: "sent", external_id: id } : { id: o.item.id, status: r ? "failed" : "unknown", error: r?.errors?.[0]?.message ?? "Salesforce didn't answer for this event." });
    });
  }, Promise.resolve());
  return results;
}

async function tasks(ctx: Ctx, items: ActivityItem[]): Promise<ActivityResult[]> {
  const { create, update } = sortActivity(items);
  const made = await sendActivity(ctx, "POST", create);
  const changed = await sendActivity(ctx, "PATCH", update);
  const byId = new Map([...made, ...changed].map((r) => [r.id, r]));
  return items.map((x) => byId.get(x.id) ?? { id: x.id, status: "unknown", error: "Salesforce didn't answer for this event." });
}

// Campaign members, 200 a call (222): an existing member's status changes; a new one is added to the Lead or Contact.
async function campaignMembers(ctx: Ctx, rows: MemberRow[]): Promise<MemberResult[]> {
  const out: MemberResult[] = [];
  await chunked(rows).reduce(async (prev, part) => {
    await prev;
    const unknown = part.filter((r) => !r.member_id);
    const known = new Map<string, string>();
    if (unknown.length) {
      const people = soqlList([...new Set(unknown.map((r) => r.external_id))]);
      const soql = `SELECT Id, CampaignId, LeadId, ContactId FROM CampaignMember WHERE CampaignId IN (${soqlList([...new Set(unknown.map((r) => r.campaign_id))])}) AND (LeadId IN (${people}) OR ContactId IN (${people}))`;
      const d = await ctx.api<QueryOut>(`${base(ctx)}/query?q=${encodeURIComponent(soql)}`);
      d.records.forEach((m) => known.set(`${String(m.CampaignId).slice(0, 15)}|${String(m.LeadId ?? m.ContactId).slice(0, 15)}`, m.Id));
    }
    const idOf = (r: MemberRow) => r.member_id ?? known.get(`${r.campaign_id.slice(0, 15)}|${r.external_id.slice(0, 15)}`) ?? null;
    const updates = part.filter((r) => idOf(r));
    const creates = part.filter((r) => !idOf(r));
    const save = async (method: "POST" | "PATCH", xs: MemberRow[], records: Record<string, unknown>[]) => {
      if (!xs.length) return;
      const res = await collection(ctx, method, records);
      xs.forEach((r, j) => {
        const s = res[j];
        out.push(s?.success ? { contact_id: r.contact_id, campaign_id: r.campaign_id, member_id: s.id ?? idOf(r) ?? undefined } : { contact_id: r.contact_id, campaign_id: r.campaign_id, error: s?.errors?.[0]?.message ?? "Salesforce didn't take this member." });
      });
    };
    await save("PATCH", updates, updates.map((r) => ({ attributes: { type: "CampaignMember" }, id: idOf(r), Status: r.status })));
    await save("POST", creates, creates.map((r) => ({ attributes: { type: "CampaignMember" }, CampaignId: r.campaign_id, [typeOf(r.external_id) === "Lead" ? "LeadId" : "ContactId"]: r.external_id, Status: r.status })));
  }, Promise.resolve());
  return out;
}

// API calls used today and the daily limit, read at most every 5 minutes per org. The sync decides whether a round
// may run from the source's daily cap (run.ts), so the customer's own tools keep working.
const ROOM_MS = 5 * 60_000;
const room = new Map<string, { at: number; used: number; max: number }>();
type Limits = { DailyApiRequests?: { Max?: number; Remaining?: number } };

async function hasRoom(ctx: Ctx): Promise<{ used: number; max: number } | null> {
  const key = ctx.secret("instance_url");
  const hit = room.get(key);
  if (hit && Date.now() - hit.at < ROOM_MS) return { used: hit.used, max: hit.max };
  const d = (await ctx.api<Limits>(`${base(ctx)}/limits`)).DailyApiRequests;
  if (!d?.Max) return null;
  const read = { used: Math.max(0, d.Max - (d.Remaining ?? 0)), max: d.Max };
  room.set(key, { at: Date.now(), ...read });
  return read;
}
