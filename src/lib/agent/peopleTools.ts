import "server-only";
import type { ApiCaller } from "../apiAuth.ts";
import { formValues, newContact, type ContactForm } from "../contacts/contacts.ts";
import { cleanEmail, isRejected } from "../email/address.ts";
import { typoFix } from "../email/check.ts";
import { isReady, READY_LABEL, READY_VIEWS } from "../emails/audienceWords.ts";
import { dropDeadDomains } from "../emails/deadDomains.ts";
import { ToolError, type Tool } from "../mcpProtocol.ts";
import type { CustomField } from "../records/fields.ts";
import { isUuid } from "../uuid.ts";
import { customField, type FormField, type FormValues } from "./chatForm.ts";
import type { Made } from "./made.ts";
import { byName, fit, like, must, names, own, row, text, type Named } from "./person.ts";

// Tia's tools for people (docs/tia-data-plan.md Part 3). Each one works as the signed-in person: reads go through their own
// connection, and a save finds the person through it first, because the two functions that write a whole contact are
// the server's alone and take any id.

const PAGE = 50;
const LATEST = 10;
const MANY = 200;
/** How many of the team's own fields a form shows unless Tia names them. */
const OWN_FIELDS = 8;
const DETAILS = ["first_name", "last_name", "title", "phone", "country", "region", "company", "website", "lifecycle", "lead_status"] as const;
type Detail = (typeof DETAILS)[number];
const LABEL: Record<Detail, string> = { first_name: "First name", last_name: "Last name", title: "Job title", phone: "Phone", country: "Country", region: "Region", company: "Company", website: "Website", lifecycle: "Lifecycle stage", lead_status: "Lead status" };
const IN_FORM: Detail[] = ["first_name", "last_name", "phone", "title", "company", "country"];
/** A custom field's key in a form, apart from a detail of the same name. */
const OWN = "f.";

type Contact = { id: string; email: string; company_id: string | null; fields: Record<string, unknown> | null } & Partial<Record<Detail, string | null>>;
const COLS = "id, email, first_name, last_name, title, phone, country, region, timezone, lifecycle, lead_status, source, company_id, fields, email_check, email_check_reason, created_at, updated_at";
const zoneOf = (ctx: ApiCaller) => ctx.zone ?? "UTC";
const nameOf = (c: Contact) => [c.first_name, c.last_name].filter(Boolean).join(" ") || c.email;
const madePerson = (verb: string, c: Contact): { made: Made[] } => ({ made: [{ verb, kind: "Contact", name: nameOf(c), href: "/emails/audiences/everyone" }] });

const cleaned = (email: string) => {
  const c = cleanEmail(email);
  return isRejected(c) ? null : c.clean;
};
async function byEmail(ctx: ApiCaller, email: string): Promise<Contact | null> {
  const clean = cleaned(email);
  const q = own(ctx).sb.from("contacts").select(COLS).eq("workspace_id", ctx.workspaceId);
  return (await must<Contact[]>((clean ? q.eq("email_clean", clean) : q.ilike("email", like(email))).limit(1)))[0] ?? null;
}

/** The one person meant by an email, an id or a name. */
export async function findPerson(ctx: ApiCaller, ref: unknown): Promise<Contact> {
  const said = text(ref, 320);
  if (!said) throw new ToolError("Say who: their email, name or id.");
  const { sb } = own(ctx);
  if (isUuid(said)) {
    const c = (await must<Contact[]>(sb.from("contacts").select(COLS).eq("workspace_id", ctx.workspaceId).eq("id", said)))[0];
    if (c) return c;
  } else if (said.includes("@")) {
    const c = await byEmail(ctx, said);
    if (c) return c;
  } else {
    const found = await must<{ id: string; email: string; first_name: string | null; last_name: string | null }[]>(sb.rpc("audience_people", { p_ws: ctx.workspaceId, p_q: said, p_limit: LATEST }));
    if (found.length === 1) return findPerson(ctx, found[0]!.id);
    if (found.length) throw new ToolError(`More than one person matches ${said}: ${found.map((p) => `${[p.first_name, p.last_name].filter(Boolean).join(" ")} <${p.email}>`).join(", ")}. Pass the email.`);
  }
  throw new ToolError(`Nobody here matches ${said}.`);
}

const fieldsOf = async (ctx: ApiCaller) => (await must<(CustomField & { used: number })[] | null>(own(ctx).sb.rpc("audience_fields", { p_ws: ctx.workspaceId }))) ?? [];
/** The team's own field Tia means, by its key or label. */
function fieldOf(custom: CustomField[], ref: string): CustomField {
  const f = custom.find((x) => x.key === ref) ?? custom.find((x) => x.label.toLowerCase() === ref.toLowerCase());
  if (!f) throw new ToolError(`There's no field called ${ref}. ${custom.length ? `The team's fields: ${custom.map((x) => x.label).join(", ")}.` : "The team has no fields of its own."} Make one with save_record.`);
  return f;
}

const asText = (v: unknown) => (Array.isArray(v) ? v.join("; ") : v === null || v === undefined ? "" : String(v));
/** What Tia was told, as the contact form the app saves. */
function formFrom(args: Record<string, unknown>, custom: CustomField[]): ContactForm {
  const form: ContactForm = {};
  for (const k of DETAILS) if (k in args) form[k] = asText(args[k]);
  const given = args.fields && typeof args.fields === "object" && !Array.isArray(args.fields) ? Object.entries(args.fields) : [];
  if (given.length) form.fields = Object.fromEntries(given.map(([k, v]) => [fieldOf(custom, k).key, asText(v)]));
  return form;
}

async function edit(ctx: ApiCaller, c: Contact, form: ContactForm, custom: CustomField[]): Promise<Contact> {
  const r = formValues(form, custom);
  if ("error" in r) throw new ToolError(r.error);
  if (!Object.keys(r.values).length) throw new ToolError("Nothing to change.");
  // `c` was found through the person's own connection, so it's in this workspace.
  await must(ctx.sb.rpc("contact_update", { p_id: c.id, p_source: "manual", p_values: r.values, p_by: ctx.userId ?? null }));
  return findPerson(ctx, c.id);
}

async function add(ctx: ApiCaller, email: string, form: ContactForm, custom: CustomField[], consent: boolean): Promise<Contact> {
  if (!consent && own(ctx).role !== "owner") throw new ToolError("Only a workspace owner can add someone who hasn't agreed to get email. Ask whether they agreed, or ask an owner.");
  const r = newContact({ ...form, email: typoFix(email) ?? email }, custom);
  if ("error" in r) throw new ToolError(r.error);
  const { rows, dead } = await dropDeadDomains((fn, a) => ctx.sb.rpc(fn, a), [r.contact]);
  if (dead) throw new ToolError("This address's domain doesn't accept email. Check its spelling.");
  // As the app's Add contact: consent is kept only when they gave it.
  const { basis: _, ...person } = rows[0]!;
  const done = await must<{ ids?: string[] } | null>(ctx.sb.rpc("contacts_upsert", { p_ws: ctx.workspaceId, p_source: "import", p_rows: [consent ? { ...person, basis: "opt_in" } : person] }));
  const id = done?.ids?.find((x) => isUuid(x));
  if (!id) throw new ToolError("This person wasn't added. They may have been erased before, and then they can't be added again.");
  return findPerson(ctx, id);
}

const count = (n: number, one: string) => `${n.toLocaleString("en-US")} ${n === 1 ? one : one === "person" ? "people" : `${one}s`}`;
const person = { type: "string", description: "Their email, name or id." };

export const peopleTools: Tool<ApiCaller>[] = [
  {
    name: "find_people",
    title: "Find people",
    description:
      "Search the people in Audiences by words (a name, email or company), list, segment, tags or a ready-made view. Gives each one's details, the team's own fields, email status, lists, tags and email numbers, newest first, 50 at a time; pass `skip` for the next page. To filter by a field's value, use look_up on people.",
    inputSchema: {
      type: "object",
      properties: {
        words: { type: "string" },
        list: { type: "string" },
        segment: { type: "string" },
        tags: { type: "array", items: { type: "string" }, description: "People who have all of these." },
        view: { type: "string", enum: [...READY_VIEWS], description: Object.entries(READY_LABEL).map(([k, v]) => `${k}: ${v}`).join("; ") },
        limit: { type: "number", description: "1 to 50. Default 20." },
        skip: { type: "number", description: "How many to pass over, for the next page." },
      },
    },
    readOnly: true,
    async run(ctx, a) {
      const { sb } = own(ctx);
      const [list, segment, tags] = await Promise.all([
        text(a.list) ? byName(ctx, "lists", text(a.list), "list") : null,
        text(a.segment) ? byName(ctx, "segments", text(a.segment), "segment") : null,
        Promise.all(names(a.tags, LATEST).map((t) => byName(ctx, "tags", t, "tag"))),
      ]);
      const view = typeof a.view === "string" && isReady(a.view) ? a.view : null;
      const who = { p_ws: ctx.workspaceId, p_list: list?.id ?? null, p_segment: segment?.id ?? null, p_tags: tags.length ? tags.map((t) => t.id) : null, p_ready: view };
      const n = Math.min(PAGE, Math.max(1, Math.floor(Number(a.limit) || 20)));
      const skip = Math.max(0, Math.floor(Number(a.skip) || 0));
      const words = text(a.words) || null;
      const [found, stats] = await Promise.all([
        must<Record<string, unknown>[]>(sb.rpc("audience_people", { ...who, p_q: words, p_limit: n + 1, p_skip: skip })),
        words ? null : must<{ people: number; subscribed: number }>(sb.rpc("audience_stats", who)),
      ]);
      if (!found.length) return { text: skip ? "No more people." : "Nobody matches.", data: { people: [] } };
      const page = found.slice(0, n);
      const lines = page.map((p) => {
        const { meetings: _m, stars: _s, fields, ...rest } = p;
        return `- ${row({ ...rest, ...((fields as object) ?? {}) }, zoneOf(ctx))}`;
      });
      const { shown, n: fits } = fit(lines);
      const more = fits < found.length;
      const head = stats ? `${count(stats.people, "person")} in all, ${stats.subscribed.toLocaleString("en-US")} subscribed.` : more ? "More people match than these." : `${count(fits, "person")}.`;
      return { text: [head, shown, ...(more ? [`There are more. For the next page, pass skip: ${skip + fits}.`] : [])].join("\n"), data: { people: page.slice(0, fits) } };
    },
  },
  {
    name: "get_person",
    title: "Open a person",
    description:
      "Everything known about one person: details, company, the team's own fields, email status and consent, lists, tags, form answers, emails they got and what they did with them, workflows they're in, visits to the website, notes and changes. The latest 10 of each; look_up with their contact_id gives the rest.",
    inputSchema: { type: "object", properties: { person }, required: ["person"] },
    readOnly: true,
    async run(ctx, a) {
      const { sb } = own(ctx);
      const c = await findPerson(ctx, a.person);
      const zone = zoneOf(ctx);
      const theirs = (table: string, cols: string, by: string, id = "contact_id") => {
        const q = sb.from(table).select(cols).eq("workspace_id", ctx.workspaceId).eq(id, c.id);
        return must<Record<string, unknown>[]>(q.order(by, { ascending: false }).limit(LATEST + 1));
      };
      const [sum, company, custom, answers, emails, runs, consents, visits, notes, changes] = await Promise.all([
        must<Record<string, unknown>>(sb.rpc("audience_person", { p_ws: ctx.workspaceId, p_contact: c.id })),
        c.company_id ? must<Record<string, unknown>[]>(sb.from("companies").select("name, domain, industry, size, country").eq("id", c.company_id)) : [],
        fieldsOf(ctx),
        theirs("submissions", "form_id, created_at, values, hidden, spam, test", "created_at"),
        theirs("email_messages", "email_id, status, skip_reason, sent_at, first_open_at, first_click_at, bounced, unsubscribed_at, created_at", "created_at"),
        theirs("workflow_runs", "workflow_id, status, at_step, next_at, exit_reason, started_at, ended_at", "started_at"),
        theirs("consents", "channel, basis, status, source, wording, at", "at"),
        theirs("site_visits", "day, source, referrer, views, pages, city, country", "first_seen"),
        theirs("notes", "body, created_at", "created_at", "record_id"),
        theirs("field_history", "key, old, new, source, at", "at", "record_id"),
      ]);
      const ids = (rows: Record<string, unknown>[], k: string) => [...new Set(rows.map((r) => r[k]).filter((x): x is string => typeof x === "string"))];
      const named = async (table: string, all: string[]) => (all.length ? new Map((await must<Named[]>(sb.from(table).select("id, name").in("id", all))).map((r) => [r.id, r.name])) : new Map<string, string>());
      const [forms, mails, flows] = await Promise.all([named("forms", ids(answers, "form_id")), named("emails", ids(emails, "email_id")), named("workflows", ids(runs, "workflow_id"))]);
      const part = (title: string, rows: Record<string, unknown>[]) =>
        rows.length ? [`${title}${rows.length > LATEST ? ` (the latest ${LATEST}; there are more)` : ""}:`, ...rows.slice(0, LATEST).map((r) => `- ${row(r, zone)}`)] : [];
      const swap = (rows: Record<string, unknown>[], id: string, as: string, by: Map<string, string>) => rows.map(({ [id]: x, ...r }) => ({ [as]: by.get(String(x)) ?? "", ...r }));
      const label = (k: string) => custom.find((f) => f.key === k)?.label ?? k;
      const { fields, company_id: _c, ...details } = c;
      const { activity: _a, id: _i, email: _e, first_name: _f, last_name: _l, meetings: _m, ...numbers } = sum;
      const lines = [
        row(details, zone),
        ...(company[0] ? [`Company: ${row(company[0], zone)}`] : []),
        ...(Object.keys(fields ?? {}).length ? [`Fields: ${row(Object.fromEntries(Object.entries(fields!).map(([k, v]) => [label(k), v])), zone)}`] : []),
        `Email: ${row(numbers, zone)}`,
        ...part("Consent", consents),
        ...part("Form answers", swap(answers, "form_id", "form", forms)),
        ...part("Emails", swap(emails, "email_id", "email", mails)),
        ...part("Workflows", swap(runs, "workflow_id", "workflow", flows)),
        ...part("Visits", visits),
        ...part("Notes", notes),
        ...part("Changes", changes),
      ];
      const { shown, n } = fit(lines);
      return { text: n < lines.length ? `${shown}\nThere's more than fits here. Get the rest with look_up and contact_id ${c.id}.` : shown, data: { person: { ...c, ...numbers } } };
    },
  },
  {
    name: "save_person",
    title: "Save a person",
    description:
      "Add one person, or change one, with what you were told. Only what you pass changes; an empty value clears it. An email that's already in Audiences is changed, not added twice. An email can't be changed after it's added. Say agreed_to_email only when you were told the person agreed: without it, marketing email skips them. Use the team's own fields by their key or label.",
    inputSchema: {
      type: "object",
      properties: {
        person: { type: "string", description: "Who to change: their email, name or id. Leave out to add someone." },
        email: { type: "string", description: "To add someone." },
        ...Object.fromEntries(DETAILS.map((k) => [k, { type: "string" }])),
        fields: { type: "object", description: 'The team\'s own fields: {"Plan": "Pro"}.' },
        agreed_to_email: { type: "boolean" },
      },
    },
    async run(ctx, a) {
      const custom = await fieldsOf(ctx);
      const form = formFrom(a, custom);
      const email = text(a.email, 320);
      const had = text(a.person, 320) ? await findPerson(ctx, a.person) : email ? await byEmail(ctx, email) : null;
      if (!had && !email) throw new ToolError("Adding someone needs their email. Show person_form to ask for it.");
      if (had && email && cleaned(email) !== cleaned(had.email)) throw new ToolError("An email can't be changed after it's added. Add the new address as a new person.");
      if (had) {
        const c = await edit(ctx, had, form, custom);
        return { text: `Saved ${nameOf(c)} (${c.email}).`, data: madePerson("Changed", c) };
      }
      const c = await add(ctx, email, form, custom, a.agreed_to_email === true);
      return { text: `Added ${nameOf(c)} (${c.email}).${a.agreed_to_email === true ? "" : " Marketing email skips them until they agree to get it."}`, data: madePerson("Made", c) };
    },
  },
  {
    name: "person_form",
    title: "Show a form for a person",
    description:
      "Show the person a form to add someone, or to change someone with what's known already filled in. Saving it is done for you. Pass what you were told so it's filled in, and `ask` to add fields of the team's own, by name.",
    inputSchema: {
      type: "object",
      properties: {
        person: { type: "string", description: "Who to change. Leave out to add someone." },
        email: { type: "string" },
        ...Object.fromEntries(IN_FORM.map((k) => [k, { type: "string" }])),
        fields: { type: "object", description: "Values for the team's own fields." },
        ask: { type: "array", items: { type: "string" }, description: "The team's own fields to show." },
      },
    },
    async form(ctx, a) {
      const { sb } = own(ctx);
      const [custom, c, lists] = await Promise.all([fieldsOf(ctx), text(a.person, 320) ? findPerson(ctx, a.person) : null, must<Named[]>(sb.from("lists").select("id, name").eq("workspace_id", ctx.workspaceId).order("name").limit(MANY))]);
      const company = c?.company_id ? ((await must<{ name: string }[]>(sb.from("companies").select("name").eq("id", c.company_id)))[0]?.name ?? "") : "";
      const now: Partial<Record<Detail, string | null>> = { ...c, company };
      const told = formFrom(a, custom);
      // `was`: what's saved now, so only what the person changes is written.
      const was: Record<string, string> = {};
      const fields: FormField[] = c ? [] : [{ key: "email", label: "Email", type: "email", required: true, ...(text(a.email, 320) ? { value: text(a.email, 320) } : {}) }];
      for (const k of IN_FORM) {
        const value = told[k] ?? now[k] ?? "";
        was[k] = now[k] ?? "";
        fields.push({ key: k, label: LABEL[k], type: k === "phone" ? "phone" : "text", ...(value ? { value } : {}) });
      }
      const asked = names(a.ask, OWN_FIELDS).map((x) => fieldOf(custom, x));
      const toldKeys = Object.keys(told.fields ?? {});
      const first = custom.filter((f) => f.required || toldKeys.includes(f.key) || asked.includes(f));
      const shown = [...first, ...(asked.length ? [] : custom.filter((f) => !first.includes(f)).sort((x, y) => y.used - x.used))].slice(0, Math.max(OWN_FIELDS, first.length));
      for (const f of shown) {
        const saved = customField(f, OWN + f.key, c?.fields?.[f.key]);
        const field = saved && f.key in (told.fields ?? {}) ? { ...saved, value: f.type === "multi_select" ? told.fields![f.key]!.split("; ") : told.fields![f.key]! } : saved;
        if (!field) continue;
        was[field.key] = asText(saved!.value);
        // Someone who has no answer yet to a yes or no keeps none until it's turned on.
        fields.push(field);
      }
      if (!c && lists.length) fields.push({ key: "list", label: "List", type: "select", options: lists.map((l) => ({ value: l.id, label: l.name })) });
      if (!c) fields.push({ key: "consent", label: "This contact consented to receive email", type: "checkbox" });
      return { args: { ...(c ? { id: c.id } : {}), was }, form: { title: c ? `Edit ${nameOf(c)}` : "Add contact", ok: c ? "Save" : "Add contact", fields } };
    },
    async run(ctx, a) {
      const said = (a.answers ?? {}) as FormValues;
      const was = (a.was ?? {}) as Record<string, string>;
      const custom = await fieldsOf(ctx);
      const email = asText(said.email);
      const had = typeof a.id === "string" ? await findPerson(ctx, a.id) : await byEmail(ctx, email);
      const form: ContactForm = {};
      for (const [k, v] of Object.entries(said)) {
        const now = asText(v);
        if (k === "email" || k === "list" || k === "consent" || now === (was[k] ?? "") || (now === "no" && !was[k])) continue;
        if (k.startsWith(OWN)) (form.fields ??= {})[k.slice(OWN.length)] = now;
        else form[k as Detail] = now;
      }
      const changed = Object.keys(form).length > 0;
      const c = had ? (changed ? await edit(ctx, had, form, custom) : had) : await add(ctx, email, form, custom, said.consent === "yes");
      const list = asText(said.list);
      if (list) await must(own(ctx).sb.rpc("list_add", { p_ws: ctx.workspaceId, p_list: list, p_contacts: [c.id] }));
      const verb = a.id ? (changed ? "Saved" : "Nothing changed for") : had ? "Already in Audiences, now updated:" : "Added";
      return { text: `${verb} ${nameOf(c)} (${c.email}).${!had && said.consent !== "yes" ? " Marketing email skips them until they agree to get it." : ""}`, data: madePerson(had ? "Changed" : "Made", c) };
    },
  },
  {
    name: "change_people",
    title: "Change lists and tags",
    description:
      "Add people to lists or tags, or take them off. Say who by email or name (up to 200), or by a list, segment or tag they're in (up to 5,000). New tags are made for you. Adding to a list, or changing several people, shows a Confirm card, since a list can start a workflow.",
    inputSchema: {
      type: "object",
      properties: {
        people: { type: "array", items: { type: "string" } },
        in_list: { type: "string" },
        in_segment: { type: "string" },
        with_tag: { type: "string" },
        add_tags: { type: "array", items: { type: "string" } },
        remove_tags: { type: "array", items: { type: "string" } },
        add_to_lists: { type: "array", items: { type: "string" } },
        remove_from_lists: { type: "array", items: { type: "string" } },
      },
    },
    memberConfirm: true,
    async confirm(ctx, a) {
      const c = await changeOf(ctx, a);
      const words = [
        ...(c.addTags.length ? [`Tag ${c.who} with ${c.addTags.join(", ")}`] : []),
        ...(c.removeTags.length ? [`Remove the tag ${c.removeTags.map((t) => t.name).join(", ")} from ${c.who}`] : []),
        ...(c.addLists.length ? [`Add ${c.who} to ${c.addLists.map((l) => l.name).join(", ")}. Live workflows for ${c.addLists.length === 1 ? "this list" : "these lists"} start for them`] : []),
        ...(c.removeLists.length ? [`Remove ${c.who} from ${c.removeLists.map((l) => l.name).join(", ")}`] : []),
      ];
      if (c.ids.length === 1 && !c.addLists.length) return null;
      return { args: { pinned: { ids: c.ids, addTags: c.addTags, removeTags: c.removeTags, addLists: c.addLists, removeLists: c.removeLists } }, summary: `${words.join(". ")}.` };
    },
    async run(ctx, a) {
      const { sb } = own(ctx);
      const p_ws = ctx.workspaceId;
      const c = (a.pinned as Change | undefined) ?? (await changeOf(ctx, a));
      const tags = c.addTags.length ? await must<Named[]>(sb.from("tags").select("id, name").eq("workspace_id", p_ws)) : [];
      for (const name of c.addTags) {
        const p_tag = tags.find((t) => t.name.toLowerCase() === name.toLowerCase())?.id ?? (await must<string>(sb.rpc("audience_tag_save", { p_ws, p_id: null, p_name: name })));
        await must(sb.rpc("contacts_tag", { p_ws, p_contacts: c.ids, p_tag, p_on: true }));
      }
      for (const t of c.removeTags) await must(sb.rpc("contacts_tag", { p_ws, p_contacts: c.ids, p_tag: t.id, p_on: false }));
      for (const l of c.addLists) await must(sb.rpc("list_add", { p_ws, p_list: l.id, p_contacts: c.ids }));
      for (const l of c.removeLists) await must(sb.rpc("list_remove", { p_ws, p_list: l.id, p_contacts: c.ids }));
      const made: Made[] = c.addLists.map((l) => ({ verb: "Changed", kind: "List", name: l.name, href: `/emails/audiences/list/${l.id}` }));
      return { text: `Done for ${count(c.ids.length, "person")}.`, data: { made: made.length ? made : [{ verb: "Changed", kind: "Contacts", name: count(c.ids.length, "person"), href: "/emails/audiences/everyone" }] } };
    },
  },
];

type Change = { ids: string[]; addTags: string[]; removeTags: Named[]; addLists: Named[]; removeLists: Named[] };
/** The most one change takes, as the database does (list_add, contacts_tag). */
const MOST = 5000;

/** Who changes and how, looked up by name. */
async function changeOf(ctx: ApiCaller, a: Record<string, unknown>): Promise<Change & { who: string }> {
  const { sb } = own(ctx);
  const all = (table: string, v: unknown, what: string) => Promise.all(names(v, LATEST).map((n) => byName(ctx, table, n, what)));
  const [removeTags, addLists, removeLists] = await Promise.all([all("tags", a.remove_tags, "tag"), all("lists", a.add_to_lists, "list"), all("lists", a.remove_from_lists, "list")]);
  const addTags = names(a.add_tags, LATEST);
  if (!addTags.length && !removeTags.length && !addLists.length && !removeLists.length) throw new ToolError("Say what to change: add_tags, remove_tags, add_to_lists or remove_from_lists.");
  const people = names(a.people, MANY + 1);
  if (people.length > MANY) throw new ToolError(`Name up to ${MANY} people at a time, or use a list, segment or tag.`);
  const change = { addTags, removeTags, addLists, removeLists };
  if (people.length) {
    const found: Contact[] = [];
    for (let i = 0; i < people.length; i += LATEST) found.push(...(await Promise.all(people.slice(i, i + LATEST).map((p) => findPerson(ctx, p)))));
    const ids = [...new Set(found.map((c) => c.id))];
    const few = found.slice(0, LATEST).map((c) => c.email).join(", ");
    return { ...change, ids, who: ids.length > LATEST ? `${few} and ${ids.length - LATEST} more` : few };
  }
  const [what, table, ref] = text(a.in_list) ? (["list", "lists", a.in_list] as const) : text(a.in_segment) ? (["segment", "segments", a.in_segment] as const) : text(a.with_tag) ? (["tag", "tags", a.with_tag] as const) : [null, "", ""];
  if (!what) throw new ToolError("Say who: people, in_list, in_segment or with_tag.");
  const from = await byName(ctx, table, text(ref), what);
  const ids = await must<string[]>(sb.rpc("audience_ids", { p_ws: ctx.workspaceId, [`p_${what}`]: from.id, p_max: MOST }));
  if (!ids.length) throw new ToolError(`Nobody is in ${from.name}.`);
  return { ...change, ids, who: `${count(ids.length, "person")} in ${from.name}` };
}
