import "server-only";
import type { ApiCaller } from "../apiAuth.ts";
import { checkRule } from "../emails/segmentSql.ts";
import { ruleFromWords } from "../emails/ruleFromWords.ts";
import { ToolError, type Tool } from "../mcpProtocol.ts";
import { instant } from "../teamTime.ts";
import { dateIn } from "../time.ts";
import { isUuid } from "../uuid.ts";
import { FORM_KINDS, MAX_FIELDS, readForm } from "./chatForm.ts";
import type { Made } from "./made.ts";
import { findPerson } from "./peopleTools.ts";
import { byName, fit, like, must, names, own, row, text, type Named } from "./person.ts";
import { columnOf, NAMES, RECORDS } from "./records.ts";

// Tia's tools for every other record (docs/tia-data-plan.md Part 3): look_up reads, save_record makes and renames,
// delete_records deletes after a Confirm, and ask_details shows a form of her own. All as the signed-in person.

const PAGE = 50;
const MOST_FILTERS = 8;
const OPS = ["is", "is_not", "more_than", "less_than", "at_least", "at_most", "contains", "any_of", "empty", "not_empty"] as const;
type Op = (typeof OPS)[number];
const DB_OP: Partial<Record<Op, string>> = { is: "eq", is_not: "neq", more_than: "gt", less_than: "lt", at_least: "gte", at_most: "lte" };
const kinds = Object.entries(RECORDS).map(([k, r]) => `${k} (${r.about}): ${r.columns.replaceAll(" ", ", ")}`);

/** A filter's value that a column can't hold, or one it can't be compared with. */
const MISFIT = /^(?:22|42883|42804)/;

async function lookUp(ctx: ApiCaller, a: Record<string, unknown>) {
  const { sb } = own(ctx);
  const r = RECORDS[String(a.what)];
  if (!r) throw new ToolError(`Pass what: ${Object.keys(RECORDS).join(", ")}.`);
  const column = (name: unknown) => {
    const c = columnOf(r, name);
    if (!c) throw new ToolError(`${String(a.what)} has no ${String(name)}. It has: ${r.columns.replaceAll(" ", ", ")}.`);
    return c;
  };
  const filters = (Array.isArray(a.where) ? a.where : []).filter((f): f is Record<string, unknown> => !!f && typeof f === "object");
  if (filters.length > MOST_FILTERS) throw new ToolError(`Use up to ${MOST_FILTERS} filters.`);
  const zone = ctx.zone ?? "UTC";
  const value = (c: string, v: unknown) => (c.endsWith("_at") || c === "at" || c === "first_seen" ? instant(String(v ?? ""), zone) : String(v ?? ""));
  const counting = a.count === true;
  const cols = Array.isArray(a.columns) && a.columns.length ? a.columns.map((c) => column(c)) : r.columns.split(" ");
  const skip = Math.max(0, Math.floor(Number(a.skip) || 0));
  const limit = Math.min(PAGE, Math.max(1, Math.floor(Number(a.limit) || 20)));

  let q = sb.from(r.table).select(counting ? r.columns.split(" ")[0] : [...new Set(cols)].join(", "), counting ? { count: "exact", head: true } : undefined).eq("workspace_id", ctx.workspaceId);
  for (const [k, v] of Object.entries(r.only ?? {})) q = q.eq(k, v);
  for (const f of filters) {
    const c = column(f.column);
    const op = String(f.op ?? "is") as Op;
    if (DB_OP[op]) q = q.filter(c, DB_OP[op]!, value(c, f.value));
    else if (op === "contains") q = q.ilike(c, `%${like(String(f.value ?? ""))}%`);
    else if (op === "any_of") q = q.in(c, (Array.isArray(f.value) ? f.value : [f.value]).slice(0, PAGE).map((v) => value(c, v)));
    else if (op === "empty") q = q.is(c, null);
    else if (op === "not_empty") q = q.not(c, "is", null);
    else throw new ToolError(`Pass op: ${OPS.join(", ")}.`);
  }
  const order = a.order_by ? column(a.order_by) : r.by;
  // The same order every time, so pages don't overlap: a second column settles ties.
  const tie = ["id", "contact_id", "form_id", "campaign_id", "email_clean"].find((c) => r.columns.split(" ").includes(c));
  if (!counting) {
    q = q.order(order, { ascending: a.oldest_first === true, nullsFirst: false });
    if (tie && tie !== order) q = q.order(tie);
    q = q.range(skip, skip + limit);
  }
  const { data, error, count } = await q;
  if (error && MISFIT.test(error.code ?? "")) throw new ToolError("A filter doesn't fit its column. Use numbers and dates as 2027-01-31, ids for the _id columns, and contains only on text.");
  if (error) throw error;
  return { rows: (data ?? []) as unknown as Record<string, unknown>[], count: count ?? 0, counting, skip, limit, zone };
}

/** The names behind a page's ids, so Tia can say "Ana" in place of one. */
async function withNames(ctx: ApiCaller, rows: Record<string, unknown>[]) {
  const { sb } = own(ctx);
  const cols = Object.keys(NAMES).filter((c) => rows.some((r) => typeof r[c] === "string"));
  const found = new Map<string, string>();
  await Promise.all(
    cols.map(async (c) => {
      const n = NAMES[c]!;
      const ids = [...new Set(rows.map((r) => r[c]).filter((x): x is string => typeof x === "string"))];
      const got = await must<Record<string, string>[]>(sb.from(n.table).select(`id, ${n.name}`).in("id", ids));
      for (const g of got) found.set(g.id!, g[n.name]!);
    }),
  );
  return rows.map((r) => ({ ...r, ...Object.fromEntries(cols.flatMap((c) => (found.has(String(r[c])) ? [[NAMES[c]!.as, found.get(String(r[c]))]] : []))) }));
}

const FIELD_TYPES = ["text", "number", "date", "checkbox", "select"] as const;
const SAVED = ["list", "tag", "field", "segment"] as const;

/** What delete_records deletes: where it's found, what goes with it, and the function its screen calls. */
type Kind = { table: string; what: string; most: number; note: string; more?: string; check?: (r: Record<string, unknown>) => string | null; remove: (ctx: ApiCaller, id: string) => PromiseLike<{ data: unknown; error: unknown }> };
const rpc = (fn: string, args: (ctx: ApiCaller, id: string) => object) => (ctx: ApiCaller, id: string) => own(ctx).sb.rpc(fn, args(ctx, id));
const inWs = (ctx: ApiCaller, id: string) => ({ p_ws: ctx.workspaceId, p_id: id });
const KINDS: Record<string, Kind> = {
  list: { table: "lists", what: "list", most: 20, note: "The people on it are kept.", remove: rpc("list_delete", inWs) },
  tag: { table: "tags", what: "tag", most: 20, note: "It comes off everyone who has it.", remove: rpc("audience_tag_delete", inWs) },
  segment: { table: "segments", what: "segment", most: 20, note: "Emails already sent to it stay as they are.", remove: rpc("audience_segment_delete", inWs) },
  form: { table: "forms", what: "form", most: 10, more: ", status", note: "A published form goes from every page it's on. Submission data stays on your contacts.", remove: rpc("form_delete", (_c, id) => ({ p_id: id })) },
  email: { table: "emails", what: "email", most: 20, more: ", status, kind", note: "This can't be undone.", check: (r) => (r.kind === "broadcast" && r.status === "draft" ? null : "only a draft campaign email can be deleted"), remove: rpc("email_draft_delete", inWs) },
  workflow: { table: "workflows", what: "workflow", most: 10, more: ", status, form_id", note: "It stops for everyone in it.", check: (r) => (r.form_id ? "it belongs to its form, so turn it off there" : null), remove: rpc("workflow_delete", (_c, id) => ({ p_id: id })) },
  campaign: {
    table: "campaign_plans",
    what: "campaign",
    most: 10,
    note: "Its plan, tasks and docs are deleted. The emails and forms made for it are kept.",
    remove: (ctx, id) => own(ctx).sb.from("campaign_plans").delete().eq("id", id).eq("workspace_id", ctx.workspaceId).select("id"),
  },
  landing_page: { table: "landing_pages", what: "landing page", most: 10, more: ", status", note: "A published page goes offline.", remove: rpc("landing_page_delete", (_c, id) => ({ p_id: id })) },
};
const MOST_PEOPLE = 20;
const MOST_ANSWERS = 50;
const HREF: Record<string, string> = { list: "/emails/audiences/list/", segment: "/emails/audiences/segment/" };

type Pinned = { kind: string; items: Named[]; count?: number };
async function toDelete(ctx: ApiCaller, a: Record<string, unknown>): Promise<{ pinned: Pinned; summary: string }> {
  const { sb, role } = own(ctx);
  const kind = String(a.kind);
  const cap = kind === "person" ? MOST_PEOPLE : kind === "answer" ? MOST_ANSWERS : kind === "field" ? 1 : KINDS[kind]?.most;
  if (!cap) throw new ToolError(`Pass kind: person, field, answer, ${Object.keys(KINDS).join(", ")}.`);
  const refs = names(a.items, cap + 1);
  if (!refs.length) throw new ToolError("Say which: pass items, by name or id.");
  if (refs.length > cap) throw new ToolError(`Delete up to ${cap} at a time.`);
  const named = (items: Named[]) => items.map((i) => i.name || "Untitled").join(", ");

  if (kind === "person") {
    if (role !== "owner") throw new ToolError("Only a workspace owner can erase a person. Tell the person to ask an owner.");
    const wrong = refs.find((r) => !isUuid(r) && !r.includes("@"));
    if (wrong) throw new ToolError(`Pass the email of ${wrong}, so it's surely the right person.`);
    const found = await Promise.all(refs.map((r) => findPerson(ctx, r)));
    const items = found.map((c) => ({ id: c.id, name: c.email }));
    return { pinned: { kind, items }, summary: `Erase ${named(items)}. Their contact, form answers and activity are deleted for good. They can't be emailed, or added again by an import or a sync.` };
  }
  if (kind === "answer") {
    if (refs.some((r) => !isUuid(r))) throw new ToolError("Pass the ids of the answers, from look_up.");
    const found = await must<{ id: string; form_id: string | null }[]>(sb.from("submissions").select("id, form_id").eq("workspace_id", ctx.workspaceId).in("id", refs));
    if (found.length !== refs.length) throw new ToolError(`${refs.length - found.length} of these answers weren't found.`);
    const forms = [...new Set((await withNames(ctx, found)).map((r) => String((r as { form?: string }).form ?? "a deleted form")))];
    return { pinned: { kind, items: found.map((f) => ({ id: f.id, name: "" })) }, summary: `Delete ${found.length} form ${found.length === 1 ? "answer" : "answers"} from ${forms.join(", ")}. This can't be undone.` };
  }
  if (kind === "field") {
    const all = (await must<{ key: string; label: string; used: number }[] | null>(sb.rpc("audience_fields", { p_ws: ctx.workspaceId }))) ?? [];
    const f = all.find((x) => x.key === refs[0] || x.label.toLowerCase() === refs[0]!.toLowerCase());
    if (!f) throw new ToolError(`There's no field called ${refs[0]}.`);
    return { pinned: { kind, items: [{ id: f.key, name: f.label }], count: f.used }, summary: `Delete the field ${f.label}. ${f.used ? `Its value is removed from ${f.used.toLocaleString("en-US")} ${f.used === 1 ? "person" : "people"}.` : "Nobody has a value in it."}` };
  }
  const k = KINDS[kind]!;
  const items = await Promise.all(refs.map((r) => byName<Named & Record<string, unknown>>(ctx, k.table, r, k.what, k.more)));
  for (const i of items) {
    const no = k.check?.(i);
    if (no) throw new ToolError(`${i.name} can't be deleted: ${no}.`);
  }
  const live = items.filter((i) => i.status === "live" || i.status === "published");
  return {
    pinned: { kind, items: items.map(({ id, name }) => ({ id, name })) },
    summary: `Delete the ${k.what}${items.length === 1 ? "" : "s"} ${named(items)}. ${live.length ? `Live now: ${named(live)}. ` : ""}${k.note}`,
  };
}

export const recordTools: Tool<ApiCaller>[] = [
  {
    name: "look_up",
    title: "Look up records",
    description:
      "Read any of the workspace's records, with filters, newest first, 50 at a time. Set count to get only how many there are; do that for totals, never by counting a page. Names come beside ids. `what` says what there is and each one's columns; where takes those, and fields.<key>, values.<key> or hidden.<key> for one value inside.",
    inputSchema: {
      type: "object",
      properties: {
        what: { type: "string", enum: Object.keys(RECORDS), description: kinds.join(" | ") },
        where: {
          type: "array",
          description: "All must fit.",
          items: { type: "object", properties: { column: { type: "string" }, op: { type: "string", enum: [...OPS] }, value: { description: "Text, a number, true or false; a list for any_of. Dates as 2027-01-31, times as 2027-01-31T09:00 in the team's zone." } }, required: ["column"] },
        },
        columns: { type: "array", items: { type: "string" }, description: "Only these, to fit more in a page." },
        order_by: { type: "string" },
        oldest_first: { type: "boolean", description: "Lowest or oldest first." },
        limit: { type: "number", description: "1 to 50. Default 20." },
        skip: { type: "number", description: "How many to pass over, for the next page." },
        count: { type: "boolean" },
      },
      required: ["what"],
    },
    readOnly: true,
    async run(ctx, a) {
      const r = await lookUp(ctx, a);
      if (r.counting) return { text: `${r.count.toLocaleString("en-US")} in all.`, data: { count: r.count } };
      if (!r.rows.length) return { text: r.skip ? "No more." : "None found.", data: { rows: [] } };
      const rows = await withNames(ctx, r.rows.slice(0, r.limit));
      const { shown, n } = fit(rows.map((x) => `- ${row(x, r.zone)}`));
      return { text: n < r.rows.length ? `${shown}\nThere are more. For the next page, pass skip: ${r.skip + n}.` : shown, data: { rows: rows.slice(0, n) } };
    },
  },
  {
    name: "save_record",
    title: "Save a list, tag, field or segment",
    description: "Make a list, a tag, a field of the team's own or a segment, or rename one by passing its `current_name`. A segment is made from `who`, one sentence on who's in it. To make or change forms, emails and campaigns, use their own tools.",
    inputSchema: {
      type: "object",
      properties: {
        kind: { type: "string", enum: [...SAVED] },
        name: { type: "string" },
        current_name: { type: "string", description: "To change one that's there." },
        who: { type: "string", description: "A segment: who's in it, such as: opened an email in the last 30 days and has the tag VIP." },
        type: { type: "string", enum: [...FIELD_TYPES], description: "A new field's type. It can't change later." },
        options: { type: "array", items: { type: "string" }, description: "A select field's choices, all of them." },
      },
      required: ["kind", "name"],
    },
    async run(ctx, a) {
      const { sb } = own(ctx);
      const p_ws = ctx.workspaceId;
      const kind = String(a.kind);
      const name = text(a.name, 120);
      const was = text(a.current_name);
      if (!name) throw new ToolError("Give it a name.");
      const done = (id: string): { text: string; data: { made: Made[] } } => ({
        text: was ? `Saved ${name}.` : `Made the ${kind} ${name}.`,
        data: { made: [{ verb: was ? "Changed" : "Made", kind: kind[0]!.toUpperCase() + kind.slice(1), name, href: HREF[kind] ? HREF[kind] + id : `/settings/${kind}s` }] },
      });
      if (kind === "list") return done(await must(sb.rpc("list_save", { p_ws, p_id: was ? (await byName(ctx, "lists", was, "list")).id : null, p_name: name })));
      if (kind === "tag") return done(await must(sb.rpc("audience_tag_save", { p_ws, p_id: was ? (await byName(ctx, "tags", was, "tag")).id : null, p_name: name })));
      if (kind === "field") {
        const all = (await must<{ key: string; label: string; type: string; options: unknown[] }[] | null>(sb.rpc("audience_fields", { p_ws }))) ?? [];
        const f = was ? all.find((x) => x.key === was || x.label.toLowerCase() === was.toLowerCase()) : null;
        if (was && !f) throw new ToolError(`There's no field called ${was}.`);
        if (!was && all.some((x) => x.label.toLowerCase() === name.toLowerCase())) throw new ToolError(`There's already a field called ${name}.`);
        const options = names(a.options, 100);
        return done(await must(sb.rpc("audience_field_save", { p_ws, p_key: f?.key ?? null, p_label: name, p_type: f?.type ?? (FIELD_TYPES.find((t) => t === a.type) ?? "text"), p_options: options.length || !f ? options : f.options })));
      }
      if (kind !== "segment") throw new ToolError(`Pass kind: ${SAVED.join(", ")}.`);
      const had = was ? await byName<Named & { rule: unknown }>(ctx, "segments", was, "segment", ", rule") : null;
      const words = text(a.who, 500);
      let rule = had?.rule;
      if (words) {
        const key = process.env.ANTHROPIC_API_KEY?.trim();
        if (!key) throw new ToolError("The AI isn't set up on the server.");
        const old = had ? checkRule(had.rule) : null;
        const r = await ruleFromWords(ctx.sb, p_ws, key, { text: words, rule: old && "rule" in old ? old.rule : null, today: dateIn(Date.now(), ctx.zone ?? "UTC") });
        if ("error" in r) throw new ToolError(r.error);
        if (!r.rule) throw new ToolError("That's everyone, so it needs no segment.");
        rule = r.rule;
      }
      if (!rule) throw new ToolError("Say who's in the segment: pass who.");
      const id = await must<string>(sb.rpc("audience_segment_save", { p_ws, p_id: had?.id ?? null, p_name: name, p_rule: rule }));
      const { people } = await must<{ people: number }>(sb.rpc("audience_stats", { p_ws, p_segment: id }));
      const d = done(id);
      return { ...d, text: `${d.text} ${people.toLocaleString("en-US")} ${people === 1 ? "person is" : "people are"} in it now.` };
    },
  },
  {
    name: "delete_records",
    title: "Delete",
    description:
      "Delete what the person asked you to: lists, tags, segments, fields, forms, draft campaign emails, workflows, campaigns, landing pages and form answers, or erase people (for owners, by email). Shows a Confirm card that names each one. A kind at a time.",
    inputSchema: {
      type: "object",
      properties: { kind: { type: "string", enum: ["person", "field", "answer", ...Object.keys(KINDS)] }, items: { type: "array", items: { type: "string" }, description: "Exact names or ids; emails for people, ids for answers." } },
      required: ["kind", "items"],
    },
    destructive: true,
    memberConfirm: true,
    async confirm(ctx, a) {
      const { pinned, summary } = await toDelete(ctx, a);
      return { args: { pinned }, summary };
    },
    async run(ctx, a) {
      const p = a.pinned as Pinned | undefined;
      if (!p) throw new ToolError("This needs the person's Confirm.");
      const { sb } = own(ctx);
      if (p.kind === "answer") {
        const n = await must<number>(sb.rpc("submissions_delete", { p_ids: p.items.map((i) => i.id) }));
        return { text: `Deleted ${n} form ${n === 1 ? "answer" : "answers"}.` };
      }
      const gone: string[] = [];
      for (const i of p.items) {
        const call = p.kind === "person" ? sb.rpc("contact_erase", { p_contact: i.id }) : p.kind === "field" ? sb.rpc("audience_field_delete", { p_ws: ctx.workspaceId, p_key: i.id, p_count: p.count ?? 0 }) : KINDS[p.kind]!.remove(ctx, i.id);
        try {
          const r = await must<unknown>(call);
          // False, or no row: it changed or went in the meantime.
          if (r === false || (Array.isArray(r) && !r.length)) throw new ToolError(`${i.name} can't be deleted any more.`);
        } catch (e) {
          if (!gone.length) throw e;
          throw new ToolError(`Deleted ${gone.join(", ")}, then stopped at ${i.name}. Look before you try again.`);
        }
        gone.push(i.name || "Untitled");
      }
      return { text: `${p.kind === "person" ? "Erased" : "Deleted"} ${gone.join(", ")}.` };
    },
  },
  {
    name: "ask_details",
    title: "Ask with a form",
    description: `Show the person a form for what you need to carry on, in place of a list of questions: up to ${MAX_FIELDS} fields, with your best guess as each value. Use the right type, and give options to choose from where you can. Their answers come back as their next message. Never ask for a password, a card or an ID number.`,
    inputSchema: {
      type: "object",
      properties: {
        title: { type: "string", description: "What it's for, as a name: Webinar details." },
        fields: {
          type: "array",
          items: {
            type: "object",
            properties: { label: { type: "string", description: "A name, not a question: Start date." }, type: { type: "string", enum: [...FORM_KINDS] }, options: { type: "array", items: { type: "string" } }, required: { type: "boolean" }, value: { description: "Your best guess: text, yes or no, a date as 2027-01-31, or a list for multi_select." } },
            required: ["label", "type"],
          },
        },
      },
      required: ["title", "fields"],
    },
    async form(_ctx, a) {
      const r = readForm(a);
      if ("error" in r) throw new ToolError(r.error);
      return { args: {}, form: r.form };
    },
    run: async () => ({ text: "" }),
  },
];
