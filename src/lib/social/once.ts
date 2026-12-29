import "server-only";

// Something people would see twice, sent once. The social service has no key that joins two tries of the same post or
// reply, so Claritia keeps each one in social_sends (266) while it's being sent. When the answer is lost, nobody knows
// whether it went out: a later try with the same id, a minute on, looks for it there and sends only when it's missing.

import type { SupabaseClient } from "@supabase/supabase-js";
import { dbError, UserError } from "../errors.ts";
import { isUuid } from "../uuid.ts";

/** Longer than any call may still be running at the social service. */
const SETTLE_MS = 60_000;
/** How long a sent one is remembered. */
const KEEP_MS = 7 * 86_400_000;
const TAKEN = "23505";
const WAIT = "The social service hasn't confirmed this yet. Try again in a minute.";
const HTTP_CLIENT = 400;
const HTTP_TIMEOUT = 408;
const HTTP_SERVER = 500;

type Sent = { text: string; at: string | null; before: string[] };
type Row = { sent: Sent; ref: string | null; tried_at: string };
const plain = (s: string) => s.replace(/\s+/g, " ").trim();
/** The service said no, so nothing was made. */
const refused = (e: unknown) => {
  const status = (e as { status?: unknown } | null)?.status;
  return typeof status === "number" && status >= HTTP_CLIENT && status < HTTP_SERVER && status !== HTTP_TIMEOUT;
};

/**
 * Makes it and answers its id there. `earlier` holds the words of a try before this one, when that is what's there.
 * `look` lists what's there now around a time; `make` sends it. `id` comes from the browser and stays the same until
 * it hears that it worked.
 */
export async function once(
  db: SupabaseClient,
  ws: string,
  o: { id: unknown; text: string; at: string | null; look: (at: string | null) => Promise<{ id: string; text: string }[]>; make: () => Promise<string> },
): Promise<{ ref: string; earlier: string | null }> {
  const id = typeof o.id === "string" && isUuid(o.id) ? o.id : crypto.randomUUID();
  const sends = () => db.from("social_sends");
  const got = await sends().select("sent, ref, tried_at").eq("workspace_id", ws).eq("id", id).maybeSingle();
  if (got.error) throw dbError(got.error);
  const had = got.data as Row | null;
  if (had?.ref) return { ref: had.ref, earlier: had.sent.text };
  if (had && Date.now() - Date.parse(had.tried_at) < SETTLE_MS) throw new UserError(WAIT);
  const there = async (at: string | null, text: string) => (await o.look(at)).filter((x) => plain(x.text) === plain(text)).map((x) => x.id);
  const save = (ref: string) => sends().update({ ref }).eq("workspace_id", ws).eq("id", id);
  if (had) {
    const hit = (await there(had.sent.at, had.sent.text)).find((x) => !had.sent.before.includes(x));
    if (hit) {
      await save(hit);
      return { ref: hit, earlier: had.sent.text };
    }
  }
  const row = { sent: { text: o.text, at: o.at, before: await there(o.at, o.text) } satisfies Sent, tried_at: new Date().toISOString() };
  if (had) {
    const { data, error } = await sends().update(row).eq("workspace_id", ws).eq("id", id).eq("tried_at", had.tried_at).select("id").maybeSingle();
    if (error) throw dbError(error);
    if (!data) throw new UserError(WAIT);
  } else {
    await sends().delete().eq("workspace_id", ws).lt("tried_at", new Date(Date.now() - KEEP_MS).toISOString());
    const { error } = await sends().insert({ workspace_id: ws, id, ...row });
    if (error) throw error.code === TAKEN ? new UserError(WAIT) : dbError(error);
  }
  try {
    const ref = await o.make();
    await save(ref);
    return { ref, earlier: null };
  } catch (e) {
    if (refused(e)) {
      await sends().delete().eq("workspace_id", ws).eq("id", id);
      throw e;
    }
    console.error("[social] an answer was lost", e);
    throw new UserError(WAIT);
  }
}

/** Forgets a send, so the same id can send something new. */
export const forget = (db: SupabaseClient, ws: string, id: unknown) => db.from("social_sends").delete().eq("workspace_id", ws).eq("id", String(id));
