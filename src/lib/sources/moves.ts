// Move from another tool (docs/audienceful-gaps-plan.md G7): Mailchimp, Kit and beehiiv. Each mover says what it
// found (lists, the Kit account, beehiiv publications, each with its size) and reads one page of a picked one at a
// time. The move_page job saves each page with move_apply (188), which is safe to run twice, and only then moves the
// cursor on, so a page that fails is read again from the same place. Endpoints and fields are rechecked against a
// real account before launch ("check").

import { qs, readCursor } from "./ctx.ts";
import { mcAuth, mcBase } from "./email.ts";
import type { Connector, Ctx } from "./types.ts";

export type MoveStatus = "subscribed" | "unsubscribed" | "cleaned" | "complained" | "none";

/** One person, as move_apply takes them. `tags_only` adds tags to someone already moved and changes nothing else. */
export type MoveRow = {
  email: string;
  first_name?: string | null;
  last_name?: string | null;
  status: MoveStatus;
  joined_at?: string | null;
  tags?: string[];
  fields?: Record<string, string>;
  tags_only?: boolean;
};

/** A past issue for a newsletter's archive (beehiiv). */
export type MoveIssue = { id: string; subject: string; preheader: string; html: string; at: string };

export type Found = { id: string; name: string; size: number; kind: "list" | "newsletter" };
export type MovePage = { rows: MoveRow[]; issues?: MoveIssue[]; cursor: string | null };
export type Mover = { found(ctx: Ctx): Promise<Found[]>; page(ctx: Ctx, pick: Found, cursor: string | null): Promise<MovePage> };

export const MOVE_KINDS = ["mailchimp", "kit", "beehiiv"] as const;
export type MoveKind = (typeof MOVE_KINDS)[number];
export const isMoveKind = (k: string): k is MoveKind => (MOVE_KINDS as readonly string[]).includes(k);

const MC_PAGE = 1000;
const BEEHIIV_PAGE = 100;
const POSTS_PAGE = 20;
const MS_PER_S = 1000;
const FIELD_KEY = /^[a-z0-9_]{1,40}$/;

const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
const isoOf = (v: unknown): string | null => {
  if (typeof v === "number" && v > 0) return new Date(v * MS_PER_S).toISOString();
  const s = str(v);
  if (!s) return null;
  const t = Date.parse(s);
  return Number.isNaN(t) ? null : new Date(t).toISOString();
};
const fieldKey = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 40);

// Mailchimp: one Claritia list per audience. Pending, transactional and archived members come across with no consent.

const mcStatus = (s: string): MoveStatus => (s === "subscribed" ? "subscribed" : s === "unsubscribed" ? "unsubscribed" : s === "cleaned" ? "cleaned" : "none");

type McList = { id: string; name: string; stats?: { member_count?: number; unsubscribe_count?: number; cleaned_count?: number } };
type McMember = { email_address: string; status: string; merge_fields?: Record<string, unknown>; timestamp_signup?: string; timestamp_opt?: string; tags?: { name: string }[] };

const mailchimpMover: Mover = {
  async found(ctx) {
    const d = await ctx.api<{ lists: McList[] }>(`${await mcBase(ctx)}/lists?count=1000&fields=lists.id,lists.name,lists.stats.member_count,lists.stats.unsubscribe_count,lists.stats.cleaned_count`, mcAuth(ctx));
    return (d.lists ?? []).map((l) => ({ id: l.id, name: l.name, kind: "list" as const, size: (l.stats?.member_count ?? 0) + (l.stats?.unsubscribe_count ?? 0) + (l.stats?.cleaned_count ?? 0) }));
  },
  async page(ctx, pick, cursor) {
    const offset = Number(cursor ?? 0) || 0;
    const fields = "members.email_address,members.status,members.merge_fields,members.timestamp_signup,members.timestamp_opt,members.tags,total_items";
    const d = await ctx.api<{ members: McMember[]; total_items: number }>(`${await mcBase(ctx)}/lists/${encodeURIComponent(pick.id)}/members?${qs({ count: MC_PAGE, offset, fields })}`, mcAuth(ctx));
    const rows: MoveRow[] = (d.members ?? []).map((m) => ({
      email: m.email_address,
      first_name: str(m.merge_fields?.FNAME),
      last_name: str(m.merge_fields?.LNAME),
      status: mcStatus(m.status),
      joined_at: isoOf(m.timestamp_opt) ?? isoOf(m.timestamp_signup),
      tags: (m.tags ?? []).map((t) => t.name).filter(Boolean),
    }));
    const next = offset + MC_PAGE;
    return { rows, cursor: rows.length && next < (d.total_items ?? 0) ? String(next) : null };
  },
};

// Kit: the whole account is one list. Active people, then cancelled ones, then each tag's people (tags only).

const kitStatus = (s: string): MoveStatus => (s === "active" ? "subscribed" : s === "cancelled" ? "unsubscribed" : s === "bounced" ? "cleaned" : s === "complained" ? "complained" : "none");
const kitUrl = (ctx: Ctx, path: string, q: Record<string, string | number | null> = {}) => `https://api.convertkit.com/v3${path}?${qs({ api_secret: ctx.secret("api_key"), ...q })}`;

type KitSub = { id: number; first_name: string | null; email_address: string; state: string; created_at?: string; fields?: Record<string, unknown> };
type KitCursor = { phase: "active" | "cancelled" | "tags"; page: number; tag: number; tags: { id: number; name: string }[] | null };

const kitMover: Mover = {
  async found(ctx) {
    const d = await ctx.api<{ total_subscribers: number }>(kitUrl(ctx, "/subscribers", { page: 1 }), { auth: false });
    return [{ id: "all", name: "Kit subscribers", kind: "list", size: d.total_subscribers ?? 0 }];
  },
  async page(ctx, _pick, cursor) {
    const c = readCursor<KitCursor>(cursor, { phase: "active", page: 1, tag: 0, tags: null });
    if (c.phase !== "tags") {
      const d = await ctx.api<{ subscribers: KitSub[]; total_pages: number }>(
        kitUrl(ctx, "/subscribers", { page: c.page, sort_order: "asc", subscriber_state: c.phase === "cancelled" ? "cancelled" : null }),
        { auth: false },
      );
      const rows: MoveRow[] = (d.subscribers ?? []).map((s) => ({
        email: s.email_address,
        first_name: str(s.first_name),
        last_name: str(s.fields?.last_name),
        status: c.phase === "cancelled" ? "unsubscribed" : kitStatus(s.state),
        joined_at: isoOf(s.created_at),
      }));
      if (c.page < (d.total_pages ?? 1)) return { rows, cursor: JSON.stringify({ ...c, page: c.page + 1 }) };
      return { rows, cursor: JSON.stringify(c.phase === "active" ? { ...c, phase: "cancelled", page: 1 } : { ...c, phase: "tags", page: 1, tag: 0 }) };
    }
    const tags = c.tags ?? (await ctx.api<{ tags: { id: number; name: string }[] }>(kitUrl(ctx, "/tags"), { auth: false })).tags ?? [];
    const tag = tags[c.tag];
    if (!tag) return { rows: [], cursor: null };
    const d = await ctx.api<{ subscriptions: { subscriber: { email_address: string } }[]; total_pages: number }>(kitUrl(ctx, `/tags/${tag.id}/subscriptions`, { page: c.page }), { auth: false });
    const rows: MoveRow[] = (d.subscriptions ?? []).map((s) => ({ email: s.subscriber.email_address, status: "none", tags: [tag.name], tags_only: true }));
    if (c.page < (d.total_pages ?? 1)) return { rows, cursor: JSON.stringify({ ...c, tags, page: c.page + 1 }) };
    return { rows, cursor: c.tag + 1 < tags.length ? JSON.stringify({ ...c, tags, tag: c.tag + 1, page: 1 }) : null };
  },
};

// beehiiv: each publication becomes a newsletter, its people subscribed to it and its past posts in its archive.

export const BEEHIIV = "https://api.beehiiv.com/v2";
const bh = (ctx: Ctx) => ({ headers: { authorization: `Bearer ${ctx.secret("api_key")}` }, auth: false });
const bhStatus = (s: string): MoveStatus => (s === "active" ? "subscribed" : s === "inactive" ? "unsubscribed" : s === "invalid" ? "cleaned" : "none");

type BhSub = { email: string; status: string; created?: number; custom_fields?: { name: string; value: unknown }[]; tags?: string[] };
type BhPost = { id: string; title?: string; subtitle?: string; publish_date?: number; content?: { free?: { web?: string } } };
type BhCursor = { phase: "people" | "posts"; next: string | null; page: number };

const beehiivMover: Mover = {
  async found(ctx) {
    const d = await ctx.api<{ data: { id: string; name: string; stats?: { active_subscriptions?: number } }[] }>(`${BEEHIIV}/publications?${qs({ limit: BEEHIIV_PAGE, "expand[]": "stats" })}`, bh(ctx));
    return (d.data ?? []).map((p) => ({ id: p.id, name: p.name, kind: "newsletter" as const, size: p.stats?.active_subscriptions ?? 0 }));
  },
  async page(ctx, pick, cursor) {
    const c = readCursor<BhCursor>(cursor, { phase: "people", next: null, page: 1 });
    const pub = `${BEEHIIV}/publications/${encodeURIComponent(pick.id)}`;
    if (c.phase === "people") {
      const d = await ctx.api<{ data: BhSub[]; has_more?: boolean; next_cursor?: string | null }>(`${pub}/subscriptions?${qs({ limit: BEEHIIV_PAGE, "expand[]": "custom_fields", cursor: c.next })}`, bh(ctx));
      const rows: MoveRow[] = (d.data ?? []).map((s) => {
        const fields: Record<string, string> = {};
        for (const f of s.custom_fields ?? []) {
          const k = fieldKey(f.name);
          const v = f.value == null ? "" : String(f.value).slice(0, 500);
          if (FIELD_KEY.test(k) && v) fields[k] = v;
        }
        return { email: s.email, status: bhStatus(s.status), joined_at: isoOf(s.created), fields, tags: (s.tags ?? []).filter((t) => typeof t === "string" && t) };
      });
      const more = !!d.has_more && !!d.next_cursor;
      return { rows, cursor: JSON.stringify(more ? { ...c, next: d.next_cursor } : { phase: "posts", next: null, page: 1 }) };
    }
    const d = await ctx.api<{ data: BhPost[]; total_pages?: number }>(
      `${pub}/posts?${qs({ status: "confirmed", "expand[]": "free_web_content", limit: POSTS_PAGE, page: c.page, order_by: "publish_date", direction: "asc" })}`,
      bh(ctx),
    );
    const issues: MoveIssue[] = (d.data ?? []).flatMap((p) => {
      const at = isoOf(p.publish_date);
      const html = p.content?.free?.web ?? "";
      return at && html && str(p.title) ? [{ id: p.id, subject: str(p.title)!, preheader: str(p.subtitle) ?? "", html, at }] : [];
    });
    return { rows: [], issues, cursor: c.page < (d.total_pages ?? 1) ? JSON.stringify({ ...c, page: c.page + 1 }) : null };
  },
};

export const MOVERS: Record<MoveKind, Mover> = { mailchimp: mailchimpMover, kit: kitMover, beehiiv: beehiivMover };

/** beehiiv connects by API key for the move only: it sends nothing and pulls nothing on a schedule. */
export const beehiiv: Connector = {
  kind: "beehiiv",
  objects: ["contacts"],
  gapMs: 200,
  async account(ctx) {
    const d = await ctx.api<{ data: { id: string; name: string }[] }>(`${BEEHIIV}/publications?${qs({ limit: 1 })}`, bh(ctx));
    const p = d.data?.[0];
    return { id: p?.id ?? "", label: p?.name ?? "beehiiv" };
  },
  defaults: { contact: { email: "email" } },
};
