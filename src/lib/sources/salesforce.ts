// Salesforce, two-way (docs/contact-sources.md Part 4). Leads that aren't converted and Contacts come in through
// queryAll on SystemModstamp (oldest first, 5 minutes of overlap, deleted rows included so deletes come across),
// Accounts as companies. Changes go out through Composite sObject collections, 200 per call; new contacts are
// created as Leads unless Salesforce already has the email. Every write reads the record first, and a create that got no
// answer is looked up, never sent again (237, docs/salesforce-import-plan.md). Change Data Capture (Pub/Sub API) comes later; until
// then the pull runs every few minutes.

import { activityText } from "./activity.ts";
import { readCursor } from "./ctx.ts";
import { dealRecord, day, num } from "./opportunities.ts";
import { describeSObject, SF_API } from "./properties.ts";
import { Unclear, type ActivityItem, type ActivityResult, type ConsentResult, type ConsentRow, type Connector, type Ctx, type MemberResult, type MemberRow, type Page, type PushChange, type PushOptions, type PushResult, type RawRecord, type SyncReason } from "./types.ts";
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
// The stand-in Claritia sends for a last name or company Salesforce requires reads as blank. DoNotSync is undefined
// when the box couldn't be read, which never counts as unticked.
const STAND_IN = "[not provided]";
const given = (v: unknown) => (v === STAND_IN ? null : v);
function person(type: "Lead" | "Contact", r: Row): RawRecord {
  const acc = (r.Account ?? {}) as Record<string, unknown>;
  const marks = { ConvertedContactId: r.IsConverted ? (r.ConvertedContactId ?? null) : null, MasterRecordId: r.MasterRecordId ?? null, DoNotSync: DO_NOT_SYNC in r ? r[DO_NOT_SYNC] === true : undefined };
  const data =
    type === "Lead"
      ? { Type: "Lead", Email: r.Email, FirstName: r.FirstName, LastName: given(r.LastName), Title: r.Title, Phone: r.Phone, Company: given(r.Company), Website: r.Website, Country: r.Country, State: r.State, LeadStatus: r.Status, OwnerId: r.OwnerId, HasOptedOutOfEmail: r.HasOptedOutOfEmail, EmailBouncedReason: r.EmailBouncedReason, ...marks }
      : { Type: "Contact", Email: r.Email, FirstName: r.FirstName, LastName: given(r.LastName), Title: r.Title, Phone: r.Phone, Company: acc.Name, Website: acc.Website, Country: r.MailingCountry, State: r.MailingState, OwnerId: r.OwnerId, HasOptedOutOfEmail: r.HasOptedOutOfEmail, EmailBouncedReason: r.EmailBouncedReason, ...marks };
  return { id: r.Id, updatedAt: r.SystemModstamp, deleted: !!r.IsDeleted, data };
}

async function query(ctx: Ctx, soql: string, next: string | null): Promise<QueryOut> {
  const url = next ? `${ctx.secret("instance_url")}${next}` : `${base(ctx)}/queryAll?q=${encodeURIComponent(soql)}`;
  return ctx.api<QueryOut>(url);
}

// Salesforce drops a page link after a while: "invalid query locator". https://regex101.com/?flavor=javascript&flags=i&regex=query%20locator&testString=invalid%20query%20locator
const LINK_GONE = /query locator/i;

/** The next page of a read. When its link has expired, the read goes on from the last record's time instead. */
async function nextPage(ctx: Ctx, soqlFrom: (since: string) => string, c: { next: string | null; max: string }, since: string): Promise<QueryOut> {
  try {
    return await query(ctx, soqlFrom(since), c.next);
  } catch (e) {
    if (!c.next || !LINK_GONE.test(String((e as Error).message))) throw e;
    return query(ctx, soqlFrom(c.max || since), null);
  }
}

async function pullPeople(ctx: Ctx, cursor: string | null): Promise<Page> {
  const c = readCursor<Cur>(cursor, { phase: "Lead", since: {}, next: null, max: "" });
  const since = c.since[c.phase] ?? "1970-01-01T00:00:00.000Z";
  // Converted Leads come too, so their links can move to the Contact. The Do not sync box is read where the org has it.
  const marked = (await hasBox(ctx, c.phase)) ? `, ${DO_NOT_SYNC}` : "";
  const soql = (from: string) =>
    c.phase === "Lead"
      ? `SELECT ${LEAD}${marked} FROM Lead WHERE SystemModstamp >= ${soqlTime(from)} ORDER BY SystemModstamp ASC`
      : `SELECT ${CONTACT}${marked} FROM Contact WHERE SystemModstamp >= ${soqlTime(from)} ORDER BY SystemModstamp ASC`;
  const d = await nextPage(ctx, soql, c, since);
  const records = d.records.map((r) => person(c.phase, r));
  const max = records.reduce((m, r) => ((r.updatedAt ?? "") > m ? (r.updatedAt as string) : m), c.max);
  if (!d.done && d.nextRecordsUrl) return { records, cursor: JSON.stringify({ ...c, next: d.nextRecordsUrl, max }), more: true };
  const done = { ...c.since, [c.phase]: max ? new Date(Math.max(Date.parse(since), Date.parse(max) - OVERLAP_MS)).toISOString() : since };
  if (c.phase === "Lead") return { records, cursor: JSON.stringify({ phase: "Contact", since: done, next: null, max: "" }), more: true };
  return { records, cursor: JSON.stringify({ phase: "Lead", since: done, next: null, max: "" }), more: false };
}

async function pullAccounts(ctx: Ctx, cursor: string | null): Promise<Page> {
  const c = readCursor<{ since: string; next: string | null; max: string }>(cursor, { since: "1970-01-01T00:00:00.000Z", next: null, max: "" });
  const d = await nextPage(ctx, (from) => `SELECT ${ACCOUNT} FROM Account WHERE SystemModstamp >= ${soqlTime(from)} ORDER BY SystemModstamp ASC`, c, c.since);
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
  const d = await nextPage(ctx, (from) => `SELECT ${OPPORTUNITY} FROM Opportunity WHERE SystemModstamp >= ${soqlTime(from)} ORDER BY SystemModstamp ASC`, c, c.since);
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
  Lead: { Email: "Email", FirstName: "FirstName", LastName: "LastName", Title: "Title", Phone: "Phone", Company: "Company", Website: "Website", Country: "Country", State: "State", LeadStatus: "Status", OwnerId: "OwnerId", ClaritiaScore: "Claritia_Score__c", ClaritiaBand: "Claritia_Band__c" },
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

// Custom fields each object has, read once an hour per org: all of them, and the ones the sign-in may write.
type Custom = { all: Set<string>; writable: Set<string> };
const described = new Map<string, Custom & { at: number }>();
async function customFields(ctx: Ctx, type: "Lead" | "Contact"): Promise<Custom | null> {
  const key = `${ctx.secret("instance_url")}|${type}`;
  const hit = described.get(key);
  if (hit && Date.now() - hit.at < 3_600_000) return hit;
  try {
    const fields = (await describeSObject(ctx, type)).filter((f) => f.name.endsWith("__c"));
    const read = { at: Date.now(), all: new Set(fields.map((f) => f.name)), writable: new Set(fields.filter((f) => f.updateable || f.createable).map((f) => f.name)) };
    described.set(key, read);
    return read;
  } catch {
    return null;
  }
}

/**
 * Whether records have the Do not sync box. With the field list unreadable the box itself is asked for: only "No such
 * column" means there is none, and any other failure stops the round rather than sync people someone held back.
 */
async function hasBox(ctx: Ctx, type: "Lead" | "Contact"): Promise<boolean> {
  const c = await customFields(ctx, type);
  if (c) return c.all.has(DO_NOT_SYNC);
  try {
    await ctx.api(`${base(ctx)}/query?q=${encodeURIComponent(`SELECT ${DO_NOT_SYNC} FROM ${type} LIMIT 1`)}`);
    return true;
  } catch (e) {
    if (/No such column/i.test(String((e as Error).message))) return false;
    throw e;
  }
}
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
  return { error: e?.message ?? "Salesforce rejected this contact.", ...(e && REASONS[e.statusCode] ? { reason: REASONS[e.statusCode] } : {}) };
};

// A create is sent once: Salesforce can't refuse a second copy, so no clear answer throws Unclear (237).
const CREATE_TIMEOUT_MS = 60_000;
async function collection(ctx: Ctx, method: "POST" | "PATCH", records: Record<string, unknown>[], autoAssign?: boolean) {
  // Salesforce's own assignment rules run on new records only when asked (the Sforce-Auto-Assign header).
  const headers = autoAssign === undefined ? undefined : { "Sforce-Auto-Assign": autoAssign ? "TRUE" : "FALSE" };
  return ctx.api<SaveResult[]>(`${base(ctx)}/composite/sobjects`, { method, body: JSON.stringify({ allOrNone: false, records }), ...(headers ? { headers } : {}), ...(method === "POST" ? { once: true, timeoutMs: CREATE_TIMEOUT_MS } : {}) });
}

/** The fields a push writes, shaped by the sync rules: the owner and the lead status kept or left out. */
function shaped(fields: Record<string, unknown>, o: PushOptions | undefined, existing: boolean): Record<string, unknown> {
  const out = { ...fields };
  if (o?.owner === "none" || (o?.owner === "keep" && existing)) delete out.OwnerId;
  if (o?.keepStatus && existing) delete out.Status;
  return out;
}

/**
 * The Email Opt Out box one write sets. Someone who unsubscribed here is ticked. A ticked consent box never clears an
 * opt-out on either side, since anyone can type another person's address into a form: they sign up again from their
 * own link.
 */
function optOutBox(c: PushChange, o: PushOptions | undefined, live: Row | null): Record<string, unknown> {
  if (live?.HasOptedOutOfEmail === true) return {};
  if (c.optOut) return { HasOptedOutOfEmail: true };
  return o?.optIn ? { HasOptedOutOfEmail: false } : {};
}

// Reading records before writing them (237) ------------------------------------------------------------------------

type Kind = "Lead" | "Contact";
/** A long list of ids or emails goes in several reads, so no address passes Salesforce's 16,384 characters. */
const READ_CHARS = 6_000;
function reads(xs: string[]): string[][] {
  const out: string[][] = [];
  let size = Infinity;
  for (const x of xs) {
    if (size + x.length > READ_CHARS) {
      out.push([]);
      size = 0;
    }
    out[out.length - 1]!.push(x);
    size += x.length + 10;
  }
  return out;
}

/** The columns one read asks for: the usual ones, the box when the org has it, and the custom fields about to change. */
async function columnsOf(ctx: Ctx, type: Kind, changes: PushChange[]): Promise<string> {
  const custom = await customFields(ctx, type);
  const wanted = new Set(changes.flatMap((c) => Object.keys(c.values)).filter((k) => k.endsWith("__c") && k !== DO_NOT_SYNC && custom?.all.has(k)));
  return [type === "Lead" ? LEAD : CONTACT, ...((await hasBox(ctx, type)) ? [DO_NOT_SYNC] : []), ...wanted].join(", ");
}

const key15 = (id: string) => id.slice(0, 15);

/** Records by id as they are now, deleted ones included. One Salesforce doesn't return isn't in the map. */
async function readByIds(ctx: Ctx, ids: string[], changes: PushChange[]): Promise<Map<string, Row>> {
  const out = new Map<string, Row>();
  for (const type of ["Lead", "Contact"] as const) {
    const mine = ids.filter((id) => typeOf(id) === type);
    if (!mine.length) continue;
    const cols = await columnsOf(ctx, type, changes);
    for (const some of reads(mine)) {
      const d = await query(ctx, `SELECT ${cols} FROM ${type} WHERE Id IN (${soqlList(some)})`, null);
      for (const r of d.records) out.set(key15(r.Id), r);
    }
  }
  return out;
}

/** Records by email, Contacts first, the last changed one when several share it. `held`: any of them is ticked Do not sync. */
async function readByEmail(ctx: Ctx, emails: string[], changes: PushChange[]): Promise<Map<string, { row: Row; held: boolean }>> {
  const out = new Map<string, { row: Row; held: boolean }>();
  if (!emails.length) return out;
  for (const type of ["Contact", "Lead"] as const) {
    const cols = await columnsOf(ctx, type, changes);
    const open = type === "Lead" ? " AND IsConverted = false" : "";
    for (const some of reads(emails)) {
      const d = await ctx.api<QueryOut>(`${base(ctx)}/query?q=${encodeURIComponent(`SELECT ${cols} FROM ${type} WHERE Email IN (${soqlList(some)})${open} ORDER BY SystemModstamp DESC`)}`);
      for (const r of d.records) {
        const email = String(r.Email ?? "").toLowerCase();
        if (!email) continue;
        const had = out.get(email);
        const held = r[DO_NOT_SYNC] === true;
        if (had) had.held ||= held;
        else out.set(email, { row: r, held });
      }
    }
  }
  return out;
}

const emailOf = (c: PushChange) => String(c.values.Email ?? "").toLowerCase();
const HELD = "Marked Do not sync in Salesforce.";
/** How long to give a create with no answer before looking for its records. */
const SETTLE_MS = [5_000, 15_000];

type Target = { c: PushChange; id: string; row: Row | null };

async function writeUpdates(ctx: Ctx, targets: Target[], o: PushOptions | undefined): Promise<PushResult[]> {
  const out: PushResult[] = [];
  const todo: { t: Target; fields: Record<string, unknown> }[] = [];
  for (const t of targets) {
    const type = typeOf(t.id);
    const live = t.row ? person(type, t.row) : null;
    if (live) for (const k of Object.keys(t.c.values)) if (k.endsWith("__c") && k in t.row!) live.data[k] = t.row![k];
    const values = t.c.allow ? t.c.allow(live) : t.c.values;
    const custom = Object.keys(values).some((k) => k.startsWith("Claritia") || k.endsWith("__c")) ? ((await customFields(ctx, type))?.writable ?? new Set<string>()) : null;
    const box = o?.exists === "never" && !t.c.optOut ? {} : optOutBox(t.c, o, t.row);
    const fields = Object.fromEntries(Object.entries({ ...shaped(fieldsFor(type, values, custom), o, true), ...box }).filter(([f, v]) => !t.row || t.row[f] !== v));
    // Salesforce already holds all of it: linked, nothing to write.
    if (Object.keys(fields).length) todo.push({ t, fields });
    else out.push({ localId: t.c.localId, externalId: t.id });
  }
  if (!todo.length) return out;
  // One type after the other: Salesforce refuses a call that switches types more than 10 times.
  todo.sort((a, b) => typeOf(b.t.id).localeCompare(typeOf(a.t.id)));
  const res = await collection(ctx, "PATCH", todo.map(({ t, fields }) => ({ attributes: { type: typeOf(t.id) }, id: t.id, ...fields })));
  todo.forEach(({ t }, j) => {
    const r = res[j];
    if (r?.success) out.push({ localId: t.c.localId, externalId: t.id });
    else if (r?.errors?.some((e) => e.statusCode === "ENTITY_IS_DELETED" || e.statusCode === "NOT_FOUND" || e.statusCode === "INVALID_CROSS_REFERENCE_KEY")) out.push({ localId: t.c.localId, gone: true });
    else out.push({ localId: t.c.localId, ...failure(r) });
  });
  return out;
}

/** New records, each sent once. With no clear answer they're looked for by email; one not found is unsure, never re-sent. */
async function writeCreates(ctx: Ctx, creates: PushChange[], o: PushOptions | undefined): Promise<PushResult[]> {
  if (!creates.length) return [];
  const type: Kind = o?.create === "Contact" ? "Contact" : "Lead";
  const custom = creates.some((c) => Object.keys(c.values).some((k) => k.startsWith("Claritia") || k.endsWith("__c"))) ? ((await customFields(ctx, type))?.writable ?? new Set<string>()) : null;
  const records = creates.map((c) => ({
    attributes: { type },
    ...shaped(fieldsFor(type, c.values, custom), o, false),
    ...optOutBox(c, o, null),
    LastName: c.values.LastName || STAND_IN,
    ...(type === "Lead" ? { Company: c.values.Company || STAND_IN } : {}),
  }));
  try {
    const res = await collection(ctx, "POST", records, o?.autoAssign);
    return creates.map((c, j) => {
      const r = res[j];
      return r?.success && r.id ? { localId: c.localId, externalId: r.id, created: true } : { localId: c.localId, ...failure(r) };
    });
  } catch (e) {
    if (!(e instanceof Unclear)) throw e;
  }
  const found = new Map<string, string>();
  for (const ms of SETTLE_MS) {
    await ctx.wait?.(ms);
    const left = creates.map(emailOf).filter((x) => !found.has(x));
    if (!left.length) break;
    const seen = await readByEmail(ctx, left, []).catch(() => new Map<string, { row: Row }>());
    for (const [email, x] of seen) found.set(email, x.row.Id);
  }
  return creates.map((c) => {
    const id = found.get(emailOf(c));
    return id ? { localId: c.localId, externalId: id, created: true } : { localId: c.localId, unsure: true, error: "Salesforce didn't confirm the new record; trying again later." };
  });
}

/**
 * People out, 200 at a time. Every record is read as it is now before it's written: one held back, deleted, converted
 * or merged is followed or left alone, and a new person is looked up by email before a record is made (237).
 */
async function pushAll(ctx: Ctx, changes: PushChange[], o?: PushOptions): Promise<PushResult[]> {
  const out: PushResult[] = [];
  for (let i = 0; i < changes.length; i += 200) {
    const part = changes.slice(i, i + 200);
    const fresh = part.filter((c) => !c.externalId);
    const emails = [...new Set(fresh.map(emailOf).filter(Boolean))];
    // Held before the look-up, so two calls can't both find nobody and make one each.
    const mine = new Set(emails.length && o?.claim ? await o.claim(emails) : emails);
    let holding: string[] = [];
    try {
      const byId = await readByIds(ctx, part.flatMap((c) => (c.externalId ? [c.externalId] : [])), part);
      // A converted Lead is its Contact now, and a merged record is the one it was merged into.
      const next = (r: Row) => (r.IsConverted ? r.ConvertedContactId : r.IsDeleted ? r.MasterRecordId : null) as string | null | undefined;
      const onward = [...byId.values()].flatMap((r) => next(r) ?? []);
      const moved = onward.length ? await readByIds(ctx, onward, part) : new Map<string, Row>();
      const byEmail = await readByEmail(ctx, emails, part);
      const targets: Target[] = [];
      const creates: PushChange[] = [];
      for (const c of part) {
        const hit = c.externalId ? null : byEmail.get(emailOf(c));
        let id = c.externalId ?? hit?.row.Id ?? null;
        let row = (c.externalId ? byId.get(key15(c.externalId)) : hit?.row) ?? null;
        if (row && next(row)) {
          id = next(row)!;
          row = moved.get(key15(id)) ?? null;
        }
        if (row?.IsDeleted) out.push({ localId: c.localId, gone: true });
        else if (hit?.held || row?.[DO_NOT_SYNC] === true) out.push({ localId: c.localId, ...(c.externalId ? { externalId: c.externalId } : {}), skipped: HELD, reason: "do_not_sync" });
        else if (id) targets.push({ c, id, row });
        // Another call is making this record, or one never got an answer: the next round looks again.
        else if (emailOf(c) && !mine.has(emailOf(c))) out.push({ localId: c.localId, unsure: true, error: "Salesforce is still saving this person; trying again later." });
        else creates.push(c);
      }
      out.push(...(await writeUpdates(ctx, targets, o)));
      holding = creates.map(emailOf);
      const made = await writeCreates(ctx, creates, o);
      const unsure = new Set(made.filter((r) => r.unsure).map((r) => r.localId));
      holding = creates.filter((c) => unsure.has(c.localId)).map(emailOf);
      out.push(...made);
    } catch (e) {
      // Only a create cut off part way (the job stopped) keeps its hold; anything else sent nothing new.
      if (!ctx.signal?.aborted) holding = [];
      throw e;
    } finally {
      const done = emails.filter((x) => !holding.includes(x) && (mine.has(x) || out.some((r) => r.externalId && fresh.some((c) => c.localId === r.localId && emailOf(c) === x))));
      if (done.length) await o?.free?.(done);
    }
  }
  // In the order they came.
  const at = new Map(changes.map((c, i) => [c.localId, i]));
  return out.sort((a, b) => at.get(a.localId)! - at.get(b.localId)!);
}

/** Unsubscribes ticked and new sign-ups unticked, on records that don't already say so (237). */
async function consents(ctx: Ctx, rows: ConsentRow[]): Promise<ConsentResult[]> {
  const live = await readByIds(ctx, rows.map((r) => r.external_id), []);
  const out: ConsentResult[] = [];
  const todo: ConsentRow[] = [];
  for (const r of rows) {
    const row = live.get(key15(r.external_id));
    if (row?.[DO_NOT_SYNC] === true) out.push({ external_id: r.external_id, ok: false });
    // A deleted or converted record has nothing to tell: the link moves or goes, and a new one is checked again.
    else if (row && (row.IsDeleted || row.IsConverted || (row.HasOptedOutOfEmail === true) === r.out)) out.push({ external_id: r.external_id, ok: true });
    else todo.push(r);
  }
  if (!todo.length) return out;
  todo.sort((a, b) => typeOf(a.external_id).localeCompare(typeOf(b.external_id)));
  const res = await collection(ctx, "PATCH", todo.map((r) => ({ attributes: { type: typeOf(r.external_id) }, id: r.external_id, HasOptedOutOfEmail: r.out })));
  todo.forEach((r, j) => out.push(res[j]?.success ? { external_id: r.external_id, ok: true, changed: true } : { external_id: r.external_id, ok: false, error: failure(res[j]).error }));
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
  consents,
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

// Activity, 200 records a call. Each event is a completed Task on the Lead or Contact (meeting Events went with
// Scheduling; a meeting item queued before then goes as a Task). Salesforce has no way to refuse a second copy, so the
// caller claims each event first and never sends one twice.
const BATCH = 200;
const SUBJECT_MAX = 255;
const ERROR_MAX = 300;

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

/** Which call each item goes out in: every item is a new Task. */
function sortActivity(items: ActivityItem[]): { create: Out[]; update: Out[] } {
  return { create: items.map((x) => ({ item: x, record: taskOf(x) })), update: [] };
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
      results.push(r?.success && id ? { id: o.item.id, status: "sent", external_id: id } : { id: o.item.id, status: r ? "failed" : "unknown", error: r?.errors?.[0]?.message ?? "Salesforce didn't respond for this event." });
    });
  }, Promise.resolve());
  return results;
}

async function tasks(ctx: Ctx, items: ActivityItem[]): Promise<ActivityResult[]> {
  const { create, update } = sortActivity(items);
  const made = await sendActivity(ctx, "POST", create);
  const changed = await sendActivity(ctx, "PATCH", update);
  const byId = new Map([...made, ...changed].map((r) => [r.id, r]));
  return items.map((x) => byId.get(x.id) ?? { id: x.id, status: "unknown", error: "Salesforce didn't respond for this event." });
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
        out.push(s?.success ? { contact_id: r.contact_id, campaign_id: r.campaign_id, member_id: s.id ?? idOf(r) ?? undefined } : { contact_id: r.contact_id, campaign_id: r.campaign_id, error: s?.errors?.[0]?.message ?? "Salesforce rejected this member." });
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
