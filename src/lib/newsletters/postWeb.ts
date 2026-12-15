// A post's web version for one reader (docs/v4-kb.md): the post's blocks and the reader's values, read on the server
// for the post's page. Signed-out readers get the free version (no tags, no plan).

import type { SupabaseClient } from "@supabase/supabase-js";
import type { PollCounts, WebCtx } from "../design/email/widgets.ts";
import { publicIssueHtml } from "./archive.ts";
import { homePath } from "./paths.ts";
import { pollIds, postWebHtml } from "./webBlocks.ts";
import { readEmailDoc } from "../design/email/doc.ts";

type Results = { answers: string[]; counts: number[]; total: number; mine: number | null } | null;

/** One poll's counts, and this reader's answer when they're known. */
export async function pollResults(db: SupabaseClient, email: string, block: string, contact: string | null): Promise<Results> {
  const { data, error } = await db.rpc("post_poll_results", { p_email: email, p_block: block, p_contact: contact });
  return error ? null : (data as Results);
}

/** A reader's values for Show to and inline snippets on the web; none for a signed-out reader. */
async function readerVars(db: SupabaseClient, topic: string, contact: string | null): Promise<Record<string, string>> {
  if (!contact) return {};
  const { data } = await db.rpc("reader_vars", { p_contact: contact, p_topic: topic });
  const raw = (data ?? {}) as Record<string, unknown>;
  return Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, typeof v === "string" ? v : ""]));
}

/** The post's HTML for its page, made for this reader. */
export async function postWebFor(
  db: SupabaseClient,
  o: { base: string; slug: string; topic: string; postUrl: string; formKey: string; contact: string | null },
  post: { id: string; html: string; address: string | null },
): Promise<string> {
  const [row, vars] = await Promise.all([db.from("emails").select("doc").eq("id", post.id).maybeSingle(), readerVars(db, o.topic, o.contact)]);
  const doc = (row.data as { doc: unknown } | null)?.doc ?? {};
  const polls = pollIds(readEmailDoc(doc, { allowHtml: true }));
  const counts = new Map(await Promise.all(polls.map(async (id) => [id, await pollResults(db, post.id, id, o.contact)] as const)));
  const ctx: WebCtx = { base: o.base, postUrl: o.postUrl, formKey: o.formKey, now: new Date(), poll: (id) => (counts.get(id) as PollCounts | null | undefined) ?? null };
  return publicIssueHtml(postWebHtml(post.html, doc, vars, ctx), `${o.base}${homePath(o.slug)}`, post.address);
}
