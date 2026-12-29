// Every call Blog's screens make (docs/blog-plan.md), in one place: posts, the CMS connections, publishing and Tia.
// Answers are read with care: a field that's missing or of the wrong kind reads as empty, so a screen never breaks
// on a short answer. A save someone else beat throws Conflict, and the editor loads the post again.

import type { Session } from "@supabase/supabase-js";
import type { DocJson } from "@/lib/campaigns/shape";
import type { Edit } from "@/lib/blog/edits";
import {
  CMS_KINDS,
  type CmsKind,
  type CmsSite,
  type Post,
} from "@/lib/blog/post";
import { GENERIC, newRef, UserError } from "@/lib/errors";

export const postsKey = (ws: string) => `blog_posts:${ws}`;
export const sitesKey = (ws: string) => `blog_sites:${ws}`;

/** Someone saved the post since it was loaded. */
export class Conflict extends UserError {}

type Rec = Record<string, unknown>;
const rec = (v: unknown): Rec =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Rec) : {};
const text = (v: unknown): string => (typeof v === "string" ? v : "");
const texts = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
const kindOf = (v: unknown): CmsKind | null =>
  CMS_KINDS.find((k) => k === v) ?? null;

async function call<T = Rec>(
  session: Session,
  method: "GET" | "POST" | "PATCH" | "DELETE",
  path: string,
  body?: object,
): Promise<T> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${session.access_token}`,
    ...(body ? { "Content-Type": "application/json" } : {}),
  };
  const res = await fetch(path, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = rec(await res.json().catch(() => ({})));
  if (res.ok) return data as T;
  const said = text(data.error).trim();
  const { status } = res;
  if (said)
    throw Object.assign(
      status === 409 ? new Conflict(said) : new UserError(said),
      { status },
    );
  const ref = newRef();
  console.error(`[error ${ref}]`, method, path, res.status);
  throw Object.assign(new UserError(`${GENERIC} (Ref ${ref})`), { status });
}

/** A row from /api/blog as the screens use it. */
export function readPost(v: unknown): Post | null {
  const r = rec(v);
  const id = text(r.id);
  if (!id) return null;
  const cms = kindOf(r.cms);
  const body = rec(r.body);
  return {
    id,
    title: text(r.title),
    description: text(r.description),
    slug: text(r.slug),
    tags: texts(r.tags),
    authors: texts(r.authors),
    date: text(r.publish_date) || null,
    body: body.type === "doc" ? (body as DocJson) : null,
    words: typeof r.words === "number" ? r.words : 0,
    rev: typeof r.rev === "number" ? r.rev : 0,
    published:
      cms && r.published_at
        ? {
            cms,
            url: text(r.url),
            live: r.live === true,
            at: text(r.live_at) || null,
          }
        : null,
    updated: text(r.updated_at),
  };
}

const onePost = (r: Rec): Post => {
  const p = readPost(r.post);
  if (!p) throw new UserError("Post not found.");
  return p;
};

export async function fetchPosts(
  session: Session,
  ws: string,
): Promise<Post[]> {
  const r = await call(session, "GET", `/api/blog?workspaceId=${ws}`);
  return (Array.isArray(r.posts) ? r.posts : [])
    .map(readPost)
    .filter((p): p is Post => p !== null);
}

export const fetchPost = async (session: Session, ws: string, id: string) =>
  onePost(await call(session, "GET", `/api/blog/${id}?workspaceId=${ws}`));

export const createPost = async (session: Session, ws: string) =>
  onePost(await call(session, "POST", "/api/blog", { workspaceId: ws }));

/** The fields a person changes, as the server names them. */
export type PostChange = Partial<{
  title: string;
  description: string;
  slug: string;
  tags: string[];
  authors: string[];
  publish_date: string | null;
  body: DocJson;
}>;

/** Save a change made on `rev`: the saved post, or Conflict when someone saved first. */
export const savePost = async (
  session: Session,
  ws: string,
  id: string,
  rev: number,
  change: PostChange,
) =>
  onePost(
    await call(session, "PATCH", `/api/blog/${id}`, {
      workspaceId: ws,
      rev,
      ...change,
    }),
  );

export const deletePost = (session: Session, ws: string, id: string) =>
  call(session, "DELETE", `/api/blog/${id}?workspaceId=${ws}`);

export const publishPost = async (
  session: Session,
  ws: string,
  id: string,
  cms: CmsKind,
  live: boolean,
  later: boolean,
) =>
  onePost(
    await call(session, "POST", `/api/blog/${id}/publish`, {
      workspaceId: ws,
      cms,
      live,
      later,
    }),
  );

// The CMS connections ---------------------------------------------------------------------------------------------

const readSite = (v: unknown): CmsSite | null => {
  const r = rec(v);
  const kind = kindOf(r.kind);
  return kind
    ? { kind, site: text(r.site), username: text(r.username) || null }
    : null;
};

export async function fetchSites(
  session: Session,
  ws: string,
): Promise<CmsSite[]> {
  const r = await call(session, "GET", `/api/blog/sites?workspaceId=${ws}`);
  return (Array.isArray(r.sites) ? r.sites : [])
    .map(readSite)
    .filter((s): s is CmsSite => s !== null);
}

export type ConnectBody = {
  kind: CmsKind;
  site: string;
  secret: string;
  username?: string;
  collectionId?: string;
};

/** The server checks the keys with the CMS, then keeps them sealed. */
export async function connectSite(
  session: Session,
  ws: string,
  b: ConnectBody,
): Promise<CmsSite> {
  const s = readSite(
    (await call(session, "POST", "/api/blog/sites", { workspaceId: ws, ...b }))
      .site,
  );
  if (!s) throw new UserError(GENERIC);
  return s;
}

export const removeSite = (session: Session, ws: string, kind: CmsKind) =>
  call(session, "DELETE", `/api/blog/sites?workspaceId=${ws}&kind=${kind}`);

// Tia -------------------------------------------------------------------------------------------------------------

/** Tia writes the post from notes; it's saved, and the saved post comes back with what she said. */
export async function tiaWrite(
  session: Session,
  ws: string,
  postId: string,
  notes: string,
  model: string,
) {
  const r = await call(session, "POST", "/api/blog/tia", {
    workspaceId: ws,
    postId,
    mode: "write",
    notes,
    model,
  });
  return { post: onePost(r), say: text(r.say), brand: text(r.brand) };
}

/** Tia's suggested changes; nothing changes until a person applies one. */
export async function tiaEdit(
  session: Session,
  ws: string,
  postId: string,
  ask: string,
  model: string,
): Promise<{ say: string; edits: Edit[] }> {
  const r = await call(session, "POST", "/api/blog/tia", {
    workspaceId: ws,
    postId,
    mode: "edit",
    ask,
    model,
  });
  const edits = (Array.isArray(r.edits) ? r.edits : [])
    .map(rec)
    .flatMap((e) => {
      const field =
        e.field === "title" || e.field === "description" || e.field === "body"
          ? (e.field as Edit["field"])
          : null;
      return field
        ? [
            {
              field,
              label: text(e.label),
              find: text(e.find),
              replace: text(e.replace),
            },
          ]
        : [];
    });
  return { say: text(r.say), edits };
}
