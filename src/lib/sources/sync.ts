// The pipeline every source runs through (docs/contact-sources.md Parts 1 and 2), the same for a scheduled pull,
// a webhook and a push. In: map, clean, block suppressed addresses first, skip what didn't change, upsert by
// field order, link by the tool's id, log each change. Out: contacts that changed here since the push cursor,
// minus those whose values the tool already has, in batches, each result logged.
//
// No echo loops: a link remembers the values both sides last agreed on. A change coming back with those values
// is skipped, and a contact whose values match what the tool has is never pushed.

import { countryCode } from "../contacts/fields.ts";
import { prepareImport, type Ctx as CleanCtx, type ContactInput } from "../contacts/import.ts";
import { cleanEmail, isRejected } from "../email/address.ts";
import { writeContacts } from "../contacts/contacts.ts";
import { call, type Rpc } from "../jobs.ts";
import { agreed, cellOf, changedKeys, compared, decide, effectiveMapping, ON_LEAD, outOnly, OWNER, propOf, pushable, recordsToCompanies, recordsToRows, same, toRemote, type Col, type SavedMapping } from "./map.ts";
import { toOpportunityRows } from "./opportunities.ts";
import type { ActivityItem, ActivityResult, ConsentRow, Connector, Ctx, HookEvent, ObjectKind, MemberRow, PushChange, PushOptions, RawRecord, SyncReason } from "./types.ts";
import { UserError, dbError } from "../errors.ts";
import { goesOut, pick, ruleOf, type Mode } from "./fieldRules.ts";

export type Deps = { rpc: Rpc; connector: Connector; ctx: Ctx; clean: CleanCtx; saved: SavedMapping[]; now?: () => number };
export type Counts = { pulled: number; written: number; skipped: number; errors: number };
type Link = { local_id: string; values: Record<string, unknown> | null; deleted: boolean; /** The person was deleted here. */ gone?: boolean; blocked?: boolean; opt_in_due?: boolean; email_clean: string | null };
type LogRow = {
  direction: "in" | "out";
  object: string;
  local_id?: string | null;
  external_id?: string | null;
  action: string;
  fields?: string[];
  error?: string;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
  reason?: SyncReason;
};

/**
 * The scheduled sync's rules (docs/salesforce-sync-plan.md): owner and lead status stay as the CRM has them on
 * records it holds, and new people go in as Leads.
 */
export const SYNC_OPTIONS: PushOptions = { owner: "keep", keepStatus: true, create: "Lead" };

/** Salesforce's field rules (221): null for other tools, which keep the mapping's own winner. */
const rulesOf = (d: Deps): Record<string, Mode> | null => (d.connector.kind === "salesforce" ? (d.ctx.source.settings.fields ?? {}) : null);

/** Just these keys of a value set, for the log's old and new values. */
const only = (v: Record<string, unknown> | null | undefined, keys: string[]) => (v && keys.length ? Object.fromEntries(keys.filter((k) => k in v).map((k) => [k, v[k]])) : null);

const zero = (): Counts => ({ pulled: 0, written: 0, skipped: 0, errors: 0 });
const enabled = (d: Deps, o: ObjectKind) => (d.ctx.source.settings.objects?.[o] ?? (o === "companies" ? "off" : "in")) !== "off";

async function log(d: Deps, rows: LogRow[]) {
  for (let i = 0; i < rows.length; i += 1000) await call(d.rpc, "sync_log_add", { p_source: d.ctx.source.id, p_rows: rows.slice(i, i + 1000) });
}

async function seen(d: Deps, object: "contact" | "company", records: RawRecord[]) {
  const cols: Record<string, string> = {};
  for (const r of records.slice(0, 50))
    for (const [k, v] of Object.entries(r.data)) if (!(k in cols) && v != null && typeof v !== "object") cols[k] = String(v).slice(0, 80);
  if (Object.keys(cols).length) await call(d.rpc, "source_columns_save", { p_id: d.ctx.source.id, p_object: object, p_cols: cols });
  return Object.keys(cols);
}

// In ----------------------------------------------------------------------------------------------------------

/** A column the record doesn't carry at all (a Salesforce Contact has no lead status) keeps the value last agreed. */
function withMissing(cols: Col[], values: Record<string, unknown>, r: RawRecord | undefined, last: Record<string, unknown> | null | undefined) {
  if (!r || !last) return values;
  const out = { ...values };
  for (const m of cols) {
    if (m.col in r.data) continue;
    for (const t of m.target === "name" ? ["first_name", "last_name"] : [m.target]) if (last[t] !== undefined && out[t] === undefined) out[t] = last[t];
  }
  return out;
}

type Decision = ReturnType<typeof decide>;

/**
 * The field rules on top of the mapping's decision: for each ruled field Salesforce changed, `pick` says which side
 * keeps it. Salesforce's value is set (force), or the value here stays (strip).
 */
function applyRules(
  rules: Record<string, Mode>,
  r: Decision,
  remote: Record<string, unknown>,
  last: Record<string, unknown> | null | undefined,
  local: Record<string, unknown>,
  remoteAt: number | null,
  localAt: (t: string) => number | null,
) {
  for (const t of new Set([...Object.keys(remote), ...r.strip, ...Object.keys(r.force)])) {
    const mode = ruleOf(rules, t);
    if (!mode || t === "email" || t === OWNER || JSON.stringify(remote[t] ?? null) === JSON.stringify(last?.[t] ?? null)) continue;
    const side = pick(mode, local[t], remote[t], localAt(t), remoteAt);
    r.strip = r.strip.filter((x) => x !== t);
    delete r.force[t];
    if (side === "theirs") r.force[t] = remote[t] ?? null;
    else r.strip.push(t);
  }
}

/**
 * Records the CRM merged into another (deleted with a master record): the Claritia people linked to both become one,
 * or the link moves to the master. When one of them was deleted here, the other goes on alone. Returns the ids handled,
 * which are not deletes.
 */
async function followMerges(d: Deps, gone: RawRecord[]): Promise<Set<string>> {
  const src = d.ctx.source;
  const merged = gone.filter((r) => typeof r.data.MasterRecordId === "string" && r.data.MasterRecordId);
  if (!merged.length) return new Set();
  const ids = merged.flatMap((r) => [r.id, String(r.data.MasterRecordId)]);
  const links = await call<Record<string, Link>>(d.rpc, "source_links_get", { p_source: src.id, p_object: "contact", p_external: ids });
  const rows: LogRow[] = [];
  await merged.reduce(async (prev, r) => {
    await prev;
    const master = String(r.data.MasterRecordId);
    const from = links[r.id];
    const to = links[master];
    if (!from || from.deleted) return;
    if (to && !to.deleted && to.local_id !== from.local_id) {
      if (!to.gone && !from.gone) await call(d.rpc, "contacts_merge_server", { p_keep: to.local_id, p_drop: from.local_id, p_why: "salesforce" });
      // Linking the master to someone lets go of the record merged away.
      if (to.gone && !from.gone) await call(d.rpc, "source_links_put", { p_source: src.id, p_object: "contact", p_rows: [{ external_id: master, local_id: from.local_id, values: from.values }] });
      else await call(d.rpc, "source_links_delete", { p_source: src.id, p_object: "contact", p_external: [r.id] });
    } else await call(d.rpc, "source_link_move", { p_source: src.id, p_from: r.id, p_to: master });
    rows.push({ direction: "in", object: "contact", local_id: to && !to.gone ? to.local_id : from.local_id, external_id: master, action: "move", reason: "merged" });
  }, Promise.resolve());
  if (rows.length) await log(d, rows);
  return new Set(merged.map((r) => r.id));
}

/**
 * Converted Leads move their link to the Contact they became, and records marked Do not sync are held back (221).
 * Returns the records left to apply.
 */
async function holdBack(d: Deps, live: RawRecord[]): Promise<RawRecord[]> {
  const src = d.ctx.source;
  const converted = live.filter((r) => typeof r.data.ConvertedContactId === "string" && r.data.ConvertedContactId);
  const marked = live.filter((r) => r.data.DoNotSync === true && !converted.includes(r));
  const unticked = live.filter((r) => r.data.DoNotSync === false && !converted.includes(r));
  const rows: LogRow[] = [];
  await converted.reduce(async (prev, r) => {
    await prev;
    const local = await call<string | null>(d.rpc, "source_link_move", { p_source: src.id, p_from: r.id, p_to: String(r.data.ConvertedContactId) });
    if (local) rows.push({ direction: "in", object: "contact", local_id: local, external_id: r.id, action: "move", reason: "converted" });
  }, Promise.resolve());
  if (marked.length) {
    const n = await call<number>(d.rpc, "source_links_block", { p_source: src.id, p_external: marked.map((r) => r.id), p_on: true });
    if (n) rows.push(...marked.map((r) => ({ direction: "in" as const, object: "contact", external_id: r.id, action: "skip", reason: "do_not_sync" as const })));
  }
  const rest = live.filter((r) => !converted.includes(r) && !marked.includes(r));
  // A record unticked in Salesforce syncs again. One whose box couldn't be read stays as it was.
  if (unticked.length) await call(d.rpc, "source_links_block", { p_source: src.id, p_external: unticked.map((r) => r.id), p_on: false });
  if (rows.length) await log(d, rows);
  return rest;
}

/** To Salesforce: people don't come in, and only what protects them does: opt-outs, bounces, deletes, conversions (237). */
const signalsOnly = (d: Deps) => d.connector.kind === "salesforce" && d.ctx.source.settings.direction === "out";

/**
 * Opt-outs and bounces on records that lost their email: the record can't name the person any more, so the link does.
 * Someone who signed up again and isn't unticked there yet is left out.
 */
async function linkedOptOuts(d: Deps, live: RawRecord[], emailCol: string): Promise<{ out: { email_clean: string; reason: string }[]; signedUp: Set<string> }> {
  const reasonOf = (r: RawRecord) => d.connector.consent?.(r) ?? null;
  const opted = live.filter((r) => ["unsubscribed", "bounced"].includes(reasonOf(r) ?? ""));
  if (d.connector.kind !== "salesforce" || !opted.length) return { out: [], signedUp: new Set() };
  const links = await call<Record<string, Link>>(d.rpc, "source_links_get", { p_source: d.ctx.source.id, p_object: "contact", p_external: opted.map((r) => r.id) });
  const held = opted.flatMap((r) => (links[r.id]?.email_clean && !links[r.id]!.deleted ? [{ r, link: links[r.id]! }] : []));
  return {
    out: held.filter((x) => !String(x.r.data[emailCol] ?? "").includes("@") && !x.link.opt_in_due).map((x) => ({ email_clean: x.link.email_clean!, reason: reasonOf(x.r)! })),
    signedUp: new Set(held.filter((x) => x.link.opt_in_due).map((x) => x.link.email_clean!)),
  };
}

async function applyContacts(d: Deps, records: RawRecord[], settled = false): Promise<Counts> {
  const c = zero();
  const src = d.ctx.source;
  const rules = rulesOf(d);
  c.pulled = records.length;
  const deleted = records.filter((r) => r.deleted);
  const followed = await followMerges(d, deleted);
  const gone = deleted.filter((r) => !followed.has(r.id)).map((r) => r.id);
  if (gone.length) {
    await call(d.rpc, "source_links_delete", { p_source: src.id, p_object: "contact", p_external: gone });
    await log(d, gone.map((id) => ({ direction: "in", object: "contact", external_id: id, action: "delete" })));
  }
  const kept = await holdBack(d, records.filter((r) => !r.deleted));
  c.skipped += records.length - deleted.length - kept.length;
  const live = kept;
  if (!live.length) return c;

  const cols = effectiveMapping(d.connector, "contact", d.saved, await seen(d, "contact", live), d.clean.custom);
  if (!cols.some((m) => m.target === "email")) throw new UserError("Map a column to Email for this source.");
  // The score only goes out.
  const inCols = cols.filter((m) => !outOnly(m.target) && m.target !== OWNER);
  const ownerCol = cols.find((m) => m.target === OWNER);
  const { targets, rows } = recordsToRows(live, inCols, d.connector.consent);
  const p = prepareImport(rows, { columns: targets, source: "crm_export", basis: src.settings.basis ?? null, list: "contacts" }, d.clean);
  c.skipped += rows.length - p.contacts.length;
  const emailCol = cols.find((m) => m.target === "email")?.col ?? "";
  // Records with no usable email can't be matched: the log says so.
  if (rules && !signalsOnly(d)) {
    const missing = live.filter((r) => !String(r.data[emailCol] ?? "").includes("@"));
    if (missing.length) await log(d, missing.map((r) => ({ direction: "in", object: "contact", external_id: r.id, action: "skip", reason: "no_email" })));
  }

  // Unsubscribes and bounces first, so a contact never lands sendable.
  const byLink = await linkedOptOuts(d, live, emailCol);
  const suppress = [...p.suppress.filter((s) => !byLink.signedUp.has(s.email_clean)), ...byLink.out];
  if (suppress.length) {
    await call(d.rpc, "suppress", { p_ws: src.workspace_id, p_source: src.kind, p_rows: suppress });
    await log(d, suppress.map((s) => ({ direction: "in", object: "contact", external_id: p.contacts.find((x) => x.email_clean === s.email_clean)?.source_id, action: "suppress", fields: [s.reason] })));
  }
  if (signalsOnly(d)) return { ...c, pulled: 0, skipped: 0 };

  const links = await call<Record<string, Link>>(d.rpc, "source_links_get", { p_source: src.id, p_object: "contact", p_external: p.contacts.map((x) => x.source_id) });
  const raw = new Map(live.map((r) => [r.id, r]));
  // Who is here now, and the record each is linked to: for people deleted here, and Leads whose person is a Contact.
  const isLead = (x: ContactInput) => !!rules && raw.get(x.source_id ?? "")?.data.Type === "Lead";
  const linked = (x: ContactInput) => {
    const l = links[x.source_id ?? ""];
    return l && !l.deleted ? l : undefined;
  };
  const ask = p.contacts.filter((x) => links[x.source_id ?? ""]?.gone || (!linked(x) && isLead(x)));
  const here = ask.length ? await call<Record<string, string | null>>(d.rpc, "source_links_by_email", { p_source: src.id, p_emails: ask.map((x) => x.email_clean) }) : {};
  const write: ContactInput[] = [];
  const meta: { x: ContactInput; values: Record<string, unknown>; before: Link | undefined }[] = [];
  for (const x of p.contacts) {
    // Someone deleted here stays deleted until they're added again by hand or by a form. One email on a Lead and a
    // Contact: the Contact is the person.
    const removed = !!links[x.source_id ?? ""]?.gone && !(x.email_clean in here);
    const beaten = !linked(x) && isLead(x) && !!here[x.email_clean]?.startsWith("003");
    const held = linked(x)?.gone ? undefined : linked(x);
    if (linked(x)?.blocked || removed || beaten) {
      c.skipped++;
      continue;
    }
    const values = withMissing(inCols, agreed(inCols, x), raw.get(x.source_id ?? ""), held?.values);
    // Out-only values stay as last agreed, so a pull never looks like a change to them.
    for (const t of compared(cols)) if (outOnly(t) && held?.values?.[t] !== undefined) values[t] = held.values[t];
    if (ownerCol) {
      const o = cellOf(raw.get(x.source_id ?? "")?.data[ownerCol.col]);
      if (o) values[OWNER] = o;
      else delete values[OWNER];
    }
    if (held && held.email_clean === x.email_clean && changedKeys(held.values, values).length === 0) {
      c.skipped++;
      continue;
    }
    // The email changed on their side: move it on ours, so the same person stays one contact.
    if (held?.email_clean && held.email_clean !== x.email_clean) {
      const { error } = await d.rpc("contact_update", { p_id: held.local_id, p_source: src.kind, p_values: { email: x.email, email_clean: x.email_clean, email_class: x.email_class } });
      if (error && !/Another contact has this email/.test(error.message)) throw dbError(error);
    }
    // A field Salesforce never sets here (Claritia always, or off) stays out of a new person's write too.
    if (rules && !held)
      for (const t of compared(inCols)) {
        const mode = ruleOf(rules, t);
        if (mode !== "claritia" && mode !== "off") continue;
        const prop = propOf(t);
        if (prop.startsWith("fields.")) delete x.fields?.[prop.slice(7)];
        else delete (x as Record<string, unknown>)[prop];
      }
    write.push(x);
    meta.push({ x, values, before: held });
  }
  if (!write.length) return c;

  // Linked contacts: which side wins each field (map.ts decide). Values that stay here are left out of the write;
  // values the CRM wins are set afterwards even where field order would hold them back.
  const force = new Map<string, Record<string, unknown>>();
  const linkedMeta = meta.filter((m) => m.before);
  if (linkedMeta.length) {
    const locals = await call<Candidate[]>(d.rpc, "push_candidates", { p_source: src.id, p_after: null, p_limit: 1000, p_ids: linkedMeta.map((m) => m.before!.local_id) });
    const byLocal = new Map(locals.map((h) => [h.id, h]));
    for (const m of linkedMeta) {
      const h = byLocal.get(m.before!.local_id);
      if (!h) continue;
      const remoteAt = Date.parse(raw.get(m.x.source_id ?? "")?.updatedAt ?? "") || null;
      const localAt = (t: string) => Date.parse(h.sources?.[t]?.at ?? "") || null;
      const r = decide(inCols, m.values, m.before!.values, agreed(inCols, plain(h)), remoteAt, localAt);
      if (rules) applyRules(rules, r, m.values, m.before!.values, agreed(inCols, plain(h)), remoteAt, localAt);
      for (const t of r.strip) {
        const prop = propOf(t);
        if (prop.startsWith("fields.")) delete m.x.fields?.[prop.slice(7)];
        else delete (m.x as Record<string, unknown>)[prop];
      }
      if (Object.keys(r.force).length) force.set(h.id, r.force);
    }
  }
  await writeContacts(d.rpc, src.workspace_id, src.kind, write);
  const forceErrors: LogRow[] = [];
  for (const [localId, f] of force) {
    const values: Record<string, unknown> = {};
    for (const [t, v] of Object.entries(f)) {
      const prop = propOf(t);
      if (prop.startsWith("fields.")) values.fields = { ...((values.fields as Record<string, unknown>) ?? {}), [prop.slice(7)]: v };
      else values[prop] = v;
    }
    const { error } = await d.rpc("contact_update", { p_id: localId, p_source: src.kind, p_values: values });
    if (error) forceErrors.push({ direction: "in", object: "contact", local_id: localId, action: "error", fields: Object.keys(f), error: error.message });
  }
  if (forceErrors.length) await log(d, forceErrors);
  const ids = await call<Record<string, string>>(d.rpc, "contact_ids_by_email", { p_ws: src.workspace_id, p_emails: write.map((x) => x.email_clean) });
  const put = meta.filter((m) => ids[m.x.email_clean]).map((m) => ({ external_id: m.x.source_id, local_id: ids[m.x.email_clean], values: m.values }));
  // The CRM owns the owner: a change there lands here. A first link takes the CRM's owner only when it has one.
  if (ownerCol) {
    const owners = meta
      .filter((m) => ids[m.x.email_clean])
      .filter((m) => (m.before ? (m.values[OWNER] ?? null) !== (m.before.values?.[OWNER] ?? null) : !!m.values[OWNER]))
      // Salesforce unless empty: a record with no owner leaves the one here.
      .filter((m) => !(rules && ruleOf(rules, OWNER) === "sf_unless_empty" && !m.values[OWNER]))
      .map((m) => ({ id: ids[m.x.email_clean], owner: (m.values[OWNER] as string | undefined) ?? null }));
    if (owners.length) await call(d.rpc, "contacts_owner_crm_set", { p_ws: src.workspace_id, p_rows: owners });
  }
  await call(d.rpc, "source_links_put", { p_source: src.id, p_object: "contact", p_rows: put });
  // New contacts the CRM gave no owner go through the router, when the team turned that on for this source.
  if ((src.settings as { route_new?: boolean } | null)?.route_new === true) {
    const fresh = meta.filter((m) => !m.before && ids[m.x.email_clean] && !m.values[OWNER]).map((m) => ids[m.x.email_clean]);
    if (fresh.length) await call(d.rpc, "router_queue", { p_ws: src.workspace_id, p_reason: "crm", p_contacts: fresh });
  }
  await log(
    d,
    meta.map((m) => {
      const fields = changedKeys(m.before?.values, m.values);
      return { direction: "in", object: "contact", local_id: ids[m.x.email_clean] ?? null, external_id: m.x.source_id, action: m.before ? "update" : "create", fields, before: only(m.before?.values, fields), after: only(m.values, fields) };
    }),
  );
  c.written += write.length;

  // A value that lost to one set here (a person's edit beats the CRM by default) goes back out, so both sides end
  // equal; the contact itself didn't change, so the push cursor would never bring it up.
  if (d.connector.push && (src.settings.objects?.contacts ?? "in") === "both" && src.settings.direction !== "in") {
    const linked = put.map((x) => x.local_id);
    if (linked.length) await push(d, { ids: linked, options: SYNC_OPTIONS, settled });
  }

  // Lists that came with their members.
  const lists = new Map<string, { name: string; emails: string[] }>();
  const byId = new Map(live.map((r) => [r.id, r]));
  for (const x of p.contacts)
    for (const l of byId.get(x.source_id ?? "")?.lists ?? []) {
      const e = lists.get(l.id) ?? { name: l.name, emails: [] };
      e.emails.push(x.email_clean);
      lists.set(l.id, e);
    }
  for (const [id, l] of lists) await call(d.rpc, "source_list_sync", { p_source: src.id, p_external: id, p_name: l.name, p_emails: l.emails, p_replace: false });
  return c;
}

export async function applyCompanies(d: Deps, records: RawRecord[]): Promise<Counts> {
  const c = zero();
  const src = d.ctx.source;
  c.pulled = records.length;
  const gone = records.filter((r) => r.deleted).map((r) => r.id);
  if (gone.length) await call(d.rpc, "source_links_delete", { p_source: src.id, p_object: "company", p_external: gone });
  const live = records.filter((r) => !r.deleted);
  if (!live.length) return c;
  const cols = effectiveMapping(d.connector, "company", d.saved, await seen(d, "company", live), d.clean.custom);
  const rows = recordsToCompanies(live, cols, [], countryCode);
  const links = await call<Record<string, Link>>(d.rpc, "source_links_get", { p_source: src.id, p_object: "company", p_external: rows.map((r) => r.source_id) });
  const changed = rows.filter((r) => {
    const v = { ...r, source_id: undefined };
    const l = links[r.source_id];
    return !l || l.deleted || changedKeys(l.values, JSON.parse(JSON.stringify(v))).length > 0;
  });
  c.skipped += rows.length - changed.length;
  if (!changed.length) return c;
  const out = await call<{ ids: (string | null)[] }>(d.rpc, "companies_upsert", { p_ws: src.workspace_id, p_source: src.kind, p_rows: changed });
  const put = changed.map((r, i) => ({ external_id: r.source_id, local_id: out.ids[i], values: JSON.parse(JSON.stringify({ ...r, source_id: undefined })) })).filter((r) => r.local_id);
  await call(d.rpc, "source_links_put", { p_source: src.id, p_object: "company", p_rows: put });
  await log(d, put.map((r) => ({ direction: "in", object: "company", local_id: r.local_id, external_id: r.external_id, action: links[r.external_id] ? "update" : "create", fields: changedKeys(links[r.external_id]?.values, r.values) })));
  c.written += put.length;
  return c;
}

async function applySuppressions(d: Deps, records: RawRecord[]): Promise<Counts> {
  const c = zero();
  c.pulled = records.length;
  const rows = records
    .map((r) => ({ email_clean: String(r.data.email ?? "").trim().toLowerCase(), reason: String(r.data.reason ?? "unsubscribed") }))
    .filter((r) => r.email_clean.includes("@"));
  // Cleaned the same way contacts are, so "Jane.Doe@Gmail.com" blocks janedoe@gmail.com.
  const p = prepareImport(
    rows.map((r) => [r.email_clean, r.reason]),
    { columns: ["email", "skip"], source: "crm_export", basis: null, list: "unsubscribed" },
    d.clean,
  );
  const reasons = new Map(rows.map((r) => [r.email_clean, r.reason]));
  const out = p.contacts.map((x) => ({ email_clean: x.email_clean, reason: ["bounced", "complained", "cleaned"].includes(reasons.get(x.email.toLowerCase()) ?? "") ? reasons.get(x.email.toLowerCase()) : "unsubscribed" }));
  if (out.length) await call(d.rpc, "suppress", { p_ws: d.ctx.source.workspace_id, p_source: d.ctx.source.kind, p_rows: out });
  c.written = out.length;
  return c;
}

/** The email column of a warehouse row: the one the query names, else the first that looks like one. */
function emailOf(d: Deps, data: Record<string, unknown>): string | null {
  const q = d.ctx.source.settings.query;
  const col = q?.email ?? Object.keys(data).find((k) => /e-?mail/i.test(k));
  const raw = col ? data[col] : null;
  if (typeof raw !== "string" || !raw.includes("@")) return null;
  const e = cleanEmail(raw, d.clean);
  return isRejected(e) ? null : e.clean;
}

/** Warehouse rows as activity on contacts. A row read again (the cursor overlaps) adds nothing. */
async function applyEvents(d: Deps, records: RawRecord[]): Promise<Counts> {
  const c = zero();
  c.pulled = records.length;
  const q = d.ctx.source.settings.query;
  const rows = records.flatMap((r) => {
    const email = emailOf(d, r.data);
    const kind = String(q?.event || r.data.event || r.data.kind || "")
      .toLowerCase()
      .replace(/[^a-z0-9_.]+/g, "_");
    if (!email || !/^[a-z][a-z0-9_.]{1,60}$/.test(kind)) return [];
    const at = r.data[q?.cursor ?? ""] ?? r.data.at ?? r.data.timestamp ?? null;
    const data = Object.fromEntries(Object.entries(r.data).filter(([k, v]) => v != null && !/e-?mail/i.test(k)).slice(0, 40));
    return [{ key: r.id, email_clean: email, kind, at: at == null || Number.isNaN(Date.parse(String(at))) ? null : new Date(String(at)).toISOString(), data }];
  });
  c.skipped += records.length - rows.length;
  for (let i = 0; i < rows.length; i += 5000) {
    const out = await call<{ added: number; no_contact: number }>(d.rpc, "events_ingest", { p_source: d.ctx.source.id, p_rows: rows.slice(i, i + 5000) });
    c.written += out.added;
    c.skipped += out.no_contact + (Math.min(rows.length - i, 5000) - out.added - out.no_contact);
  }
  return c;
}

/** Warehouse rows as records of a custom object. Columns fill the fields with the same key ("Seats" fills seats). */
async function applyRecords(d: Deps, records: RawRecord[]): Promise<Counts> {
  const c = zero();
  c.pulled = records.length;
  const q = d.ctx.source.settings.query;
  const object = q?.target.startsWith("object:") ? q.target.slice(7) : "";
  if (!object) return c;
  const keyOf = (col: string) => col.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
  const rows = records.map((r) => ({
    id: r.id,
    name: String(r.data.name ?? r.data.title ?? r.id),
    fields: Object.fromEntries(Object.entries(r.data).map(([k, v]) => [keyOf(k), v])),
    email_clean: emailOf(d, r.data),
  }));
  const out = await call<{ ids: (string | null)[]; created: number; updated: number }>(d.rpc, "records_ingest", { p_source: d.ctx.source.id, p_object: object, p_rows: rows });
  c.written += out.created + out.updated;
  return c;
}

/** Deals from a CRM as opportunities, linked to the companies and contacts this source synced. */
export async function applyOpportunities(d: Deps, records: RawRecord[]): Promise<Counts> {
  const c = zero();
  c.pulled = records.length;
  const gone = records.filter((r) => r.deleted).map((r) => r.id);
  if (gone.length) c.written += await call<number>(d.rpc, "opportunities_remove", { p_source: d.ctx.source.id, p_ids: gone });
  const rows = toOpportunityRows(records);
  for (let i = 0; i < rows.length; i += 1000) {
    const out = await call<{ created: number; updated: number; skipped: number }>(d.rpc, "opportunities_ingest", { p_source: d.ctx.source.id, p_rows: rows.slice(i, i + 1000) });
    c.written += out.created + out.updated;
    c.skipped += out.skipped;
  }
  c.skipped += records.length - gone.length - rows.length;
  return c;
}

/** A CRM that won't share deals (a scope not granted, a plan without them) shouldn't stop contacts from syncing. */
const optional = (object: ObjectKind, e: unknown) =>
  object === "opportunities" && /\b(401|403)\b|scope|permission|not authorized|insufficient|INVALID_TYPE|sObject type 'Opportunity'/i.test(String((e as Error)?.message ?? e));

async function applyLists(d: Deps, cursor: string | null) {
  const page = await d.connector.lists!(d.ctx, cursor);
  for (const l of page.lists) {
    let emails = l.emails ?? [];
    if (l.contactIds?.length) {
      const links = await call<Record<string, Link>>(d.rpc, "source_links_get", { p_source: d.ctx.source.id, p_object: "contact", p_external: l.contactIds });
      emails = [...emails, ...Object.values(links).flatMap((x) => (x.email_clean && !x.deleted ? [x.email_clean] : []))];
    }
    await call(d.rpc, "source_list_sync", { p_source: d.ctx.source.id, p_external: l.id, p_name: l.name, p_emails: emails.map((e) => e.toLowerCase()), p_replace: l.replace });
  }
  return page;
}

/** Companies never keep people from syncing: when a page can't be saved, the ones that can are, and the rest are logged. */
async function companiesOrLog(d: Deps, records: RawRecord[]): Promise<Counts> {
  try {
    return await applyCompanies(d, records);
  } catch (e) {
    if (d.ctx.signal?.aborted) throw e;
    if (records.length > 1) {
      const half = Math.ceil(records.length / 2);
      const [a, b] = [await companiesOrLog(d, records.slice(0, half)), await companiesOrLog(d, records.slice(half))];
      return { pulled: a.pulled + b.pulled, written: a.written + b.written, skipped: a.skipped + b.skipped, errors: a.errors + b.errors };
    }
    await log(d, [{ direction: "in", object: "company", external_id: records[0]?.id, action: "error", error: String((e as Error).message ?? e).slice(0, 300) }]);
    return { ...zero(), pulled: records.length, errors: 1 };
  }
}

/** Pull every object that's on, page by page, saving the cursor after each. Stops when caught up or out of time. */
export async function pull(d: Deps, budgetMs = 240_000): Promise<{ more: boolean; counts: Record<string, Counts> }> {
  const start = (d.now ?? Date.now)();
  const counts: Record<string, Counts> = {};
  // A source that only sends keeps its own place in the reading, so turning Two-way on later still reads everyone.
  const signals = signalsOnly(d);
  const order: ObjectKind[] = signals ? ["contacts"] : ["suppressions", "companies", "contacts", "opportunities", "lists", "events", "records"];
  const chosen = d.connector.objectsFor?.(d.ctx.source);
  for (const object of order) {
    if (chosen ? !chosen.includes(object) : !d.connector.objects.includes(object) || !enabled(d, object)) continue;
    // Webhook-only tools (forms, Calendly, Cal.com) have nothing to pull; their records arrive by hook.
    if (object === "lists" ? !d.connector.lists : !d.connector.pull) continue;
    const total = (counts[object] = zero());
    const place = signals ? "signals" : object;
    for (;;) {
      if (d.ctx.signal?.aborted) throw new Error("Stopped");
      const cursor = d.ctx.source.cursors[place] ?? null;
      let next: string | null;
      let more: boolean;
      if (object === "lists") {
        const page = await applyLists(d, cursor);
        next = page.cursor;
        more = page.more;
        total.pulled += page.lists.length;
      } else {
        let page;
        try {
          page = await d.connector.pull!(d.ctx, object, cursor);
        } catch (e) {
          if (!optional(object, e)) throw e;
          total.errors += 1;
          await log(d, [{ direction: "in", object: "opportunity", action: "error", error: String((e as Error).message ?? e).slice(0, 300) }]);
          break;
        }
        const got =
          object === "contacts"
            ? await applyContacts(d, page.records)
            : object === "companies"
              ? await companiesOrLog(d, page.records)
              : object === "opportunities"
                ? await applyOpportunities(d, page.records)
              : object === "events"
                ? await applyEvents(d, page.records)
                : object === "records"
                  ? await applyRecords(d, page.records)
                  : await applySuppressions(d, page.records);
        for (const k of ["pulled", "written", "skipped", "errors"] as const) total[k] += got[k];
        next = page.cursor;
        more = page.more;
      }
      if (next !== cursor) {
        await call(d.rpc, "source_cursor_save", { p_id: d.ctx.source.id, p_object: place, p_cursor: next == null ? null : JSON.stringify(next) });
        d.ctx.source.cursors[place] = next as string;
      }
      if (!more) break;
      if ((d.now ?? Date.now)() - start > budgetMs) return { more: true, counts };
    }
  }
  return { more: false, counts };
}

/** Apply staged webhook events: deletes, records that came whole, and ids to fetch. */
export async function applyHooks(d: Deps, events: HookEvent[]): Promise<Counts> {
  const c = zero();
  for (const object of ["companies", "contacts"] as const) {
    const mine = events.filter((e) => e.object === object);
    if (!mine.length) continue;
    // The last event for a record wins.
    const last = new Map<string, HookEvent>();
    for (const e of mine) last.set(e.id, e);
    const deleted = [...last.values()].filter((e) => e.deleted).map((e) => ({ id: e.id, deleted: true, data: {} }) as RawRecord);
    const whole = [...last.values()].filter((e) => !e.deleted && e.record).map((e) => e.record!);
    const ids = [...last.values()].filter((e) => !e.deleted && !e.record).map((e) => e.id);
    const fetched: RawRecord[] = [];
    for (let i = 0; i < ids.length; i += 100) fetched.push(...((await d.connector.fetch?.(d.ctx, object, ids.slice(i, i + 100))) ?? []));
    const all = [...deleted, ...whole, ...fetched];
    const got = object === "contacts" ? await applyContacts(d, all) : await applyCompanies(d, all);
    for (const k of ["pulled", "written", "skipped", "errors"] as const) c[k] += got[k];
  }
  return c;
}

// Out ---------------------------------------------------------------------------------------------------------

type Candidate = {
  id: string;
  updated_at: string;
  email: string;
  email_clean: string;
  first_name: string | null;
  last_name: string | null;
  title: string | null;
  phone: string | null;
  country: string | null;
  region: string | null;
  timezone: string | null;
  lifecycle: string | null;
  lead_status: string | null;
  fields: Record<string, unknown>;
  company_name: string | null;
  company_domain: string | null;
  score: number | null;
  score_band: string | null;
  owner_crm: string | null;
  sources: Record<string, { s?: string; at?: string }> | null;
  external_id: string | null;
  last: Record<string, unknown> | null;
  suppressed: boolean;
  /** Whether someone with no record there may go out as a new one, by push_new (237). */
  new_ok?: boolean;
  /** Unsubscribed or marked spam here. */
  opted_out?: boolean;
};

const plain = (c: Candidate) => ({ ...c, first_name: c.first_name ?? undefined, last_name: c.last_name ?? undefined, title: c.title ?? undefined, phone: c.phone ?? undefined, country: c.country ?? undefined, region: c.region ?? undefined, timezone: c.timezone ?? undefined, lifecycle: c.lifecycle ?? undefined, lead_status: c.lead_status ?? undefined, company_name: c.company_name ?? undefined, company_domain: c.company_domain ?? undefined });

type Change = PushChange & { ours: Record<string, unknown>; last: Record<string, unknown> | null; sent: Set<string> | null; live?: RawRecord };

/**
 * What may go on a record Salesforce already has, decided on the record as it is right now (237). Salesforce is the
 * boss: a blank is filled; a value there stays, but where the owner chose Claritia always, or Two-way and nobody has
 * changed it there since both sides last agreed. `exists` is a form's own choice, and only narrows this.
 */
function onRecord(d: Deps, cols: Col[], rules: Record<string, Mode>, exists: PushOptions["exists"], ch: Change): (live: RawRecord | null) => Record<string, unknown> {
  const inCols = cols.filter((m) => !outOnly(m.target) && m.target !== OWNER);
  return (live) => {
    if (exists === "never" || (exists === "if_empty" && !live)) {
      ch.sent = new Set();
      return {};
    }
    // Not readable (deleted for good, or hidden from this sign-in): Salesforce answers for it.
    if (!live) return ch.values;
    const { targets, rows } = recordsToRows([live], inCols, d.connector.consent);
    const clean = prepareImport(rows, { columns: targets, source: "crm_export", basis: null, list: "contacts" }, d.clean).contacts[0];
    const theirs = clean ? agreed(inCols, clean) : null;
    const sent = new Set<string>();
    const may = (m: Col) => {
      if (!(m.col in ch.values)) return false;
      if (outOnly(m.target)) return true;
      if (ON_LEAD.has(m.target) && live.data.Type !== "Lead") return false;
      if (!(m.col in live.data)) return false;
      if (cellOf(live.data[m.col]) === "") return ruleOf(rules, m.target) !== "sf";
      if (exists === "if_empty") return false;
      const mode = ruleOf(rules, m.target);
      if (mode === "claritia") return true;
      if ((mode !== "both" && mode !== null) || ON_LEAD.has(m.target) || !theirs || !ch.last) return false;
      return (m.target === "name" ? ["first_name", "last_name"] : [m.target]).every((t) => same(theirs[t], ch.last![t]));
    };
    const values: Record<string, unknown> = {};
    for (const m of cols)
      if (may(m)) {
        values[m.col] = ch.values[m.col];
        for (const t of compared([m])) sent.add(t);
      }
    ch.live = live;
    // A value both sides already hold counts as agreed.
    for (const t of Object.keys(ch.ours)) if (theirs && same(theirs[t], ch.ours[t])) sent.add(t);
    ch.sent = sent;
    return values;
  };
}

/** Unsubscribes and new sign-ups out to linked records, whichever way people move (237). Each goes once. */
export async function pushConsents(d: Deps): Promise<Counts> {
  const c = zero();
  if (!d.connector.consents) return c;
  const src = d.ctx.source;
  for (;;) {
    if (d.ctx.signal?.aborted) throw new Error("Stopped");
    const rows = await call<ConsentRow[] | null>(d.rpc, "consent_candidates", { p_source: src.id });
    if (!rows?.length) return c;
    const res = await d.connector.consents(d.ctx, rows);
    const localOf = new Map(rows.map((r) => [r.external_id, r]));
    await call(d.rpc, "consent_done", { p_source: src.id, p_ok: res.filter((r) => r.ok).map((r) => r.external_id), p_failed: res.filter((r) => !r.ok).map((r) => r.external_id) });
    await log(
      d,
      res
        .filter((r) => r.changed || r.error)
        .map((r) => ({ direction: "out", object: "contact", local_id: localOf.get(r.external_id)?.local_id, external_id: r.external_id, action: r.ok ? "update" : "error", fields: ["email_opt_out"], error: r.error, after: { email_opt_out: localOf.get(r.external_id)?.out ? "Yes" : "No" } })),
    );
    c.written += res.filter((r) => r.changed).length;
    c.errors += res.filter((r) => r.error).length;
  }
}

/** Push contacts that changed here. `ids` pushes just those (a retry from the sync log). */
/** How one contact's push ended, for callers that send chosen contacts (form deliveries). */
export type PushOutcome = { externalId?: string; error?: string; gone?: boolean; skipped?: string };

/**
 * Contacts out to the tool. `force` sends the given ids even when the source only pulls and its "push new" setting
 * would hold them (a form chose this tool as a destination); `outcome` gets how each one ended.
 */
export async function push(
  d: Deps,
  opts: { ids?: string[]; budgetMs?: number; batch?: number; force?: boolean; outcome?: Map<string, PushOutcome>; options?: PushOptions; settled?: boolean } = {},
): Promise<Counts & { more: boolean }> {
  const c = { ...zero(), more: false };
  const src = d.ctx.source;
  if (!d.connector.push || (!(opts.force && opts.ids) && (src.settings.objects?.contacts ?? "in") !== "both")) return c;
  const now = d.now ?? Date.now;
  const start = now();
  const all = effectiveMapping(d.connector, "contact", d.saved, [], d.clean.custom);
  const cols = d.connector.writable ? all.filter((m) => d.connector.writable!.includes(m.col)) : all;
  const pushNew = src.settings.push_new ?? "lifecycle";
  const rules = rulesOf(d);
  // A Lead holds its own company and website; a Contact's come from its Account.
  const sends = (t: string) => pushable(t) || (!!rules && ON_LEAD.has(t));
  const keys = new Set(compared(cols).filter(sends));
  const pushPart = (v: Record<string, unknown> | null | undefined) => Object.fromEntries(Object.entries(v ?? {}).filter(([k]) => keys.has(k)));
  const options: PushOptions | undefined = rules
    ? {
        ...opts.options,
        claim: (emails) => call<string[]>(d.rpc, "crm_create_claim", { p_source: src.id, p_emails: emails }),
        free: (emails) => call<void>(d.rpc, "crm_create_free", { p_source: src.id, p_emails: emails }),
      }
    : opts.options;
  // A create Salesforce never answered: the saved place stays before that person, so the next round looks again.
  let unsure = false;
  let cursor = opts.ids ? null : src.push_cursor;
  for (;;) {
    if (d.ctx.signal?.aborted) throw new Error("Stopped");
    const cands = await call<Candidate[]>(d.rpc, "push_candidates", { p_source: src.id, p_after: cursor, p_limit: opts.batch ?? 200, p_ids: opts.ids ?? null });
    if (!cands.length) break;
    const changes: Change[] = [];
    for (const k of cands) {
      const x = plain(k);
      // Salesforce's field rules (221): only the fields Claritia may write on this record go out.
      const modeOf = (t: string) => {
        const mode = ruleOf(rules!, t);
        return mode === "both" && ON_LEAD.has(t) ? "sf_unless_empty" : mode;
      };
      const sent = rules
        ? cols.filter((m) => !(ON_LEAD.has(m.target) && k.external_id && !k.external_id.startsWith("00Q")) && goesOut(modeOf(m.target), !!k.external_id, k.last?.[m.target === "name" ? "first_name" : m.target]))
        : cols;
      const sentKeys = new Set(compared(sent));
      const part = (v: Record<string, unknown> | null | undefined) => Object.fromEntries(Object.entries(pushPart(v)).filter(([key]) => sentKeys.has(key)));
      const ours = agreed(sent, x);
      if (!k.external_id) {
        const allowed = opts.force || pushNew === "all" || (pushNew === "lifecycle" && !!k.lifecycle && k.lifecycle !== "subscriber") || ((pushNew === "new" || pushNew === "list") && k.new_ok === true);
        if (!allowed) continue;
      } else if (!opts.options?.list && changedKeys(part(k.last), part(ours)).length === 0) {
        // Unchanged since the last push: nothing to send. A list add (an email tool's destination) always goes:
        // the same person filling another form joins that form's list.
        c.skipped++;
        opts.outcome?.set(k.id, { externalId: k.external_id });
        continue;
      }
      const ch: Change = { localId: k.id, externalId: k.external_id, values: toRemote(sent, x, sends), ours: part(ours), last: k.last, sent: null };
      if (rules) {
        ch.allow = onRecord(d, sent, rules, opts.options?.exists, ch);
        ch.optOut = !k.external_id && k.opted_out === true;
      }
      changes.push(ch);
    }
    if (changes.length) {
      const results = await d.connector.push(d.ctx, changes, options);
      const byId = new Map(results.map((r) => [r.localId, r]));
      const put: { external_id: string; local_id: string; values: Record<string, unknown> }[] = [];
      const rows: LogRow[] = [];
      const gone: string[] = [];
      const held: string[] = [];
      const kept: RawRecord[] = [];
      for (const ch of changes) {
        const r = byId.get(ch.localId);
        if (r?.skipped) {
          // The tool was left alone on purpose (no email consent for a list that only holds subscribers, Do not sync).
          opts.outcome?.set(ch.localId, { skipped: r.skipped });
          if (r.reason === "do_not_sync") {
            if (ch.externalId) held.push(ch.externalId);
            rows.push({ direction: "out", object: "contact", local_id: ch.localId, external_id: ch.externalId, action: "skip", reason: r.reason });
          }
          c.skipped++;
          continue;
        }
        if (r?.unsure) {
          unsure = true;
          opts.outcome?.set(ch.localId, { error: r.error });
          // A round reads this person again; a retry from the log doesn't, so its row stays there to retry.
          if (opts.ids && !opts.outcome) {
            c.errors++;
            rows.push({ direction: "out", object: "contact", local_id: ch.localId, action: "error", error: r.error });
          }
          continue;
        }
        if (r?.gone && ch.externalId) {
          opts.outcome?.set(ch.localId, { gone: true, error: "The record was deleted in the tool." });
          gone.push(ch.externalId);
          rows.push({ direction: "in", object: "contact", local_id: ch.localId, external_id: ch.externalId, action: "delete" });
          continue;
        }
        if (!r || r.error || !r.externalId) {
          opts.outcome?.set(ch.localId, { error: r?.error ?? "The tool didn't respond for this contact." });
          c.errors++;
          rows.push({ direction: "out", object: "contact", local_id: ch.localId, external_id: ch.externalId, action: "error", error: r?.error ?? "The tool didn't respond for this contact.", reason: r?.reason });
          continue;
        }
        // What the tool now holds: what it had, with what we sent.
        // What it kept over ours isn't agreed, so the next read brings it here.
        if (ch.sent && !r.created && ch.live && Object.keys(ch.ours).some((t) => !ch.sent!.has(t))) kept.push(ch.live);
        if (ch.sent && !r.created) ch.ours = Object.fromEntries(Object.entries(ch.ours).filter(([t]) => ch.sent!.has(t)));
        const onContact = !!rules && !r.externalId.startsWith("00Q");
        if (onContact) ch.ours = Object.fromEntries(Object.entries(ch.ours).filter(([t]) => !ON_LEAD.has(t)));
        put.push({ external_id: r.externalId, local_id: ch.localId, values: { ...(ch.last ?? {}), ...pushPart(ch.ours) } });
        opts.outcome?.set(ch.localId, { externalId: r.externalId });
        const fields = changedKeys(pushPart(ch.last), pushPart(ch.ours)).filter((f) => f in ch.ours || (!ch.sent && f in (ch.last ?? {})));
        if (ch.sent && ch.externalId === r.externalId && !fields.length) {
          c.skipped++;
          continue;
        }
        rows.push({ direction: "out", object: "contact", local_id: ch.localId, external_id: r.externalId, action: ch.externalId ? "update" : "create", fields: fields.filter((f) => f in ch.ours), before: only(pushPart(ch.last), fields), after: only(ch.ours, fields) });
        c.written++;
      }
      if (put.length) await call(d.rpc, "source_links_put", { p_source: src.id, p_object: "contact", p_rows: put });
      if (gone.length) await call(d.rpc, "source_links_delete", { p_source: src.id, p_object: "contact", p_external: gone });
      if (held.length) await call(d.rpc, "source_links_block", { p_source: src.id, p_external: held, p_on: true });
      await log(d, rows);
      // Salesforce kept a value over ours: it comes here now, since the next read is past this record.
      if (kept.length && !opts.force && !opts.settled && (src.settings.direction ?? "both") === "both") {
        await applyContacts(d, kept, true);
      }
    }
    if (opts.ids) break;
    // Read on from the last row. The saved cursor stays 30 seconds back: rows written just now may still be
    // committing elsewhere, and the next push reads them again (skipped if nothing changed).
    const lastRow = cands[cands.length - 1];
    cursor = `${lastRow.updated_at}|${lastRow.id}`;
    const safe = new Date(now() - 30_000).toISOString();
    const saved = lastRow.updated_at < safe ? cursor : `${safe}|`;
    if (!unsure && saved !== src.push_cursor) {
      await call(d.rpc, "source_push_cursor_save", { p_id: src.id, p_cursor: saved });
      src.push_cursor = saved;
    }
    if (cands.length < (opts.batch ?? 200)) break;
    if (now() - start > (opts.budgetMs ?? 240_000)) {
      c.more = true;
      break;
    }
  }
  return c;
}

// Activity out -------------------------------------------------------------------------------------------------

/**
 * Email and form activity for linked contacts, written to the CRM. Each event is claimed before the call, so a
 * crash or a second worker never writes it twice; an unclear answer is marked unknown and left.
 */
export async function pushActivity(d: Deps, opts: { budgetMs?: number; batch?: number } = {}): Promise<Counts & { more: boolean }> {
  const c = { ...zero(), more: false };
  const src = d.ctx.source;
  if (!d.connector.activity || src.settings.activity === false) {
    // Campaign members go out even when Tasks are off.
    const m = await pushMembers(d);
    return { ...c, written: m.written, errors: m.errors };
  }
  const now = d.now ?? Date.now;
  const start = now();
  for (;;) {
    if (d.ctx.signal?.aborted) throw new Error("Stopped");
    const cands = await call<ActivityItem[]>(d.rpc, "activity_candidates", { p_source: src.id, p_limit: opts.batch ?? 100 });
    if (!cands.length) break;
    const claimed = new Set(await call<string[]>(d.rpc, "activity_claim", { p_source: src.id, p_events: cands.map((x) => ({ id: x.id, kind: x.kind, contact_id: x.contact_id })) }));
    const items = cands.filter((x) => claimed.has(x.id));
    if (!items.length) break;
    c.pulled += items.length;
    let results: ActivityResult[];
    try {
      results = await d.connector.activity(d.ctx, items);
    } catch (e) {
      const error = String((e as Error).message ?? e).slice(0, 300);
      await call(d.rpc, "activity_done", { p_source: src.id, p_rows: items.map((x) => ({ id: x.id, status: "unknown", error })) });
      throw e;
    }
    const byId = new Map(results.map((r) => [r.id, r]));
    const rows = items.map((x) => byId.get(x.id) ?? { id: x.id, status: "unknown" as const, error: "The tool didn't respond for this event." });
    await call(d.rpc, "activity_done", { p_source: src.id, p_rows: rows });
    for (const r of rows) {
      if (r.status === "sent") c.written++;
      else c.errors++;
    }
    if (cands.length < (opts.batch ?? 100)) break;
    if (now() - start > (opts.budgetMs ?? 240_000)) {
      c.more = true;
      break;
    }
  }
  const m = await pushMembers(d);
  c.written += m.written;
  c.errors += m.errors;
  return c;
}

/**
 * Campaign members (222): people who filled a linked form or booked a linked meeting type join its Campaign with the
 * matching status. Runs after Tasks, so the person exists in Salesforce; one with no record yet waits a round.
 */
export async function pushMembers(d: Deps): Promise<{ written: number; errors: number }> {
  const src = d.ctx.source;
  if (!d.connector.members) return { written: 0, errors: 0 };
  const rows = await call<MemberRow[]>(d.rpc, "crm_member_candidates", { p_source: src.id, p_limit: 200 });
  if (!rows.length) return { written: 0, errors: 0 };
  const results = await d.connector.members(d.ctx, rows);
  const byKey = new Map(results.map((r) => [`${r.contact_id}|${r.campaign_id}`, r]));
  const done = rows.flatMap((r) => {
    const res = byKey.get(`${r.contact_id}|${r.campaign_id}`);
    return res && !res.error ? [{ ...r, member_id: res.member_id ?? r.member_id }] : [];
  });
  const failed = rows.filter((r) => !done.some((x) => x.contact_id === r.contact_id && x.campaign_id === r.campaign_id));
  if (done.length) await call(d.rpc, "crm_members_done", { p_source: src.id, p_rows: done });
  if (failed.length)
    await log(
      d,
      failed.map((r) => ({ direction: "out", object: "campaign_member", local_id: r.contact_id, external_id: r.campaign_id, action: "error", error: byKey.get(`${r.contact_id}|${r.campaign_id}`)?.error ?? "Salesforce didn't respond for this member.", after: { status: r.status } })),
    );
  return { written: done.length, errors: failed.length };
}
