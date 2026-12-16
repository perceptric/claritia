// Landing pages' reads and writes for the screens (src/components/app/pages). Reads go through the member's own
// client (RLS: members read their workspace's pages, 197); writes go through /api/pages, which cleans the page first.

import type { Session, SupabaseClient } from "@supabase/supabase-js";
import { must, postJson } from "../ui";
import type { PageDoc } from "@/lib/pages/blocks";
import { readTarget, type Target } from "@/lib/pages/siteWords";

export type PageStatus = "draft" | "live";
/** `target` and `target_url`: where the page lives (213, docs/landing-sites-plan.md). */
export type PageRow = { id: string; name: string; slug: string; status: PageStatus; visits: number; signups: number; updated_at: string; target: Target; target_url: string | null };
export type PageFull = PageRow & { doc: unknown; published: unknown; published_at: string | null };
/** A form or meeting a block can show. `live`: a form that's published, a meeting that's on. */
export type Pickable = { id: string; name: string; live: boolean };

export const listKey = (ws: string) => `landing_pages:${ws}`;
export const pageKey = (id: string) => `landing_page:${id}`;
export const formsKey = (ws: string) => `landing_forms:${ws}`;
export const meetingsKey = (ws: string) => `landing_meetings:${ws}`;

const BASE_COLS = "id, name, slug, status, visits, signups, updated_at";
const LIST_COLS = `${BASE_COLS}, target, target_url`;
/** Postgres: a column that doesn't exist (a database without 213 yet). */
const NO_COLUMN = "42703";

type Answer<T> = { data: T | null; error: { message: string; code?: string } | null };
type RawRow = Omit<PageRow, "target" | "target_url"> & { target?: unknown; target_url?: string | null };
const withTarget = <R extends RawRow>(r: R) => ({ ...r, target: readTarget(r.target), target_url: r.target_url ?? null });

/** Read with where pages live, or without it on a database that doesn't have those columns yet. */
async function readCols<T>(run: (cols: string) => PromiseLike<Answer<T>>): Promise<T> {
  const first = await run(LIST_COLS);
  if (first.error?.code !== NO_COLUMN) return must(first);
  return must(await run(BASE_COLS));
}

export async function fetchPages(sb: SupabaseClient, ws: string): Promise<PageRow[]> {
  const rows = await readCols<RawRow[]>((cols) => sb.from("landing_pages").select(cols).eq("workspace_id", ws).order("updated_at", { ascending: false }).returns<RawRow[]>());
  return (rows ?? []).map(withTarget);
}

export async function fetchPage(sb: SupabaseClient, id: string): Promise<PageFull | null> {
  type Raw = RawRow & { doc: unknown; published: unknown; published_at: string | null };
  const row = await readCols<Raw | null>((cols) => sb.from("landing_pages").select(`${cols}, doc, published, published_at`).eq("id", id).maybeSingle<Raw>());
  return row ? withTarget(row) : null;
}

/** The workspace's forms built in Claritia (the ones a page can show). */
export async function fetchForms(sb: SupabaseClient, ws: string): Promise<Pickable[]> {
  const rows = (must(await sb.from("forms").select("id, name, status").eq("workspace_id", ws).eq("kind", "built").order("name")) ?? []) as { id: string; name: string; status: string }[];
  return rows.map((r) => ({ id: r.id, name: r.name, live: r.status === "live" }));
}

export async function fetchMeetings(sb: SupabaseClient, ws: string): Promise<Pickable[]> {
  const rows = (must(await sb.from("meeting_types").select("id, name, active").eq("workspace_id", ws).order("name")) ?? []) as { id: string; name: string; active: boolean }[];
  return rows.map((r) => ({ id: r.id, name: r.name, live: r.active }));
}

type Saved = { id: string; slug: string; updated_at: string };

export const savePage = (session: Session, ws: string, page: { id: string | null; name: string; slug: string; doc: PageDoc }) =>
  postJson<Saved>(session, "/api/pages", { workspaceId: ws, action: "save", ...page });

export const publishPage = (session: Session, ws: string, id: string, live: boolean) =>
  postJson<{ status: PageStatus; published_at: string | null }>(session, "/api/pages", { workspaceId: ws, action: live ? "publish" : "unpublish", id });

export const deletePage = (session: Session, ws: string, id: string) => postJson(session, "/api/pages", { workspaceId: ws, action: "delete", id });

/** Tia writes a new page from one line. `written` is false when Tia isn't set up and the page starts from blocks. */
export const writePage = (session: Session, ws: string, about: string) =>
  postJson<Saved & { written: boolean }>(session, "/api/pages/tia", { workspaceId: ws, mode: "write", about });

/** Tia changes the page from plain words. */
export const changePage = (session: Session, ws: string, ask: string, doc: PageDoc, picked: string) =>
  postJson<{ doc: unknown; say: string }>(session, "/api/pages/tia", { workspaceId: ws, mode: "change", ask, doc, picked });

/** The app's own host, like app.tryclaritia.com ("" while drawing on the server). */
export const appHost = () => (typeof window === "undefined" ? "" : window.location.host);
/** The app's own origin, like https://app.tryclaritia.com. */
export const appOrigin = () => (typeof window === "undefined" ? "" : window.location.origin);

/** The page's full public address, like https://app.tryclaritia.com/l/spring-sale. */
export const publicAddress = (slug: string) => `${typeof window === "undefined" ? "" : window.location.origin}/l/${slug}`;
