import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { EventCall } from "../apiEvents.ts";
import { cleanBody } from "../check.ts";
import { closestEvent, expectedEvents, missingIn, NO_CONTACT, type Seen } from "./events.ts";
import { SETUP_DONE } from "./sets.ts";

// What the events API notes and answers for a name with nothing live behind it (docs/connect-your-app.md). Names only:
// the values in a call are never kept here, and none of this can fail the app's call.

type Call = Pick<EventCall, "event" | "properties" | "fields" | "addContact">;

/** The names of the details that hold something an email can show. */
export const filledKeys = (c: Pick<Call, "properties" | "fields">): string[] =>
  Object.entries({ ...c.fields, ...c.properties }).flatMap(([k, v]) => (v === null || v === undefined || typeof v === "object" || !String(v).trim() ? [] : [k]));

/** Notes that a name arrived, with what it carried and what a live workflow missed. */
export async function arrived(sb: SupabaseClient, ws: string, c: Call, o: { known: boolean; missing?: string[]; contact?: boolean }): Promise<void> {
  try {
    const { error } = await sb.rpc("app_event_seen", { p_ws: ws, p_name: c.event, p_keys: filledKeys(c), p_missing: o.missing ?? [], p_contact: !!o.contact || c.addContact, p_known: o.known });
    if (error) console.error("[app events]", error.message);
  } catch (e) {
    console.error("[app events]", e);
  }
}

type Look = {
  /** A workflow uses this name. */
  known: boolean;
  /** Nothing is wrong with the call: its workflow is a draft, or it ends setup emails the person never got. */
  waits: boolean;
  draft?: { draft: true; missing: string[]; note: string };
  /** For a name no workflow uses: the one it was probably meant to be. */
  closest: string | null;
};

/** Asked only when an event started nothing. */
export async function lookUp(sb: SupabaseClient, ws: string, c: Call): Promise<Look> {
  const none: Look = { known: c.event === SETUP_DONE, waits: c.event === SETUP_DONE, closest: null };
  try {
    const { data, error } = await sb.from("workflows").select("id, status, event:draft->trigger->>name").eq("workspace_id", ws).eq("draft->trigger->>kind", "event");
    if (error) throw error;
    const flows = (data ?? []) as unknown as { id: string; status: string; event: string | null }[];
    const own = flows.filter((f) => f.event === c.event);
    if (!own.length) return none.known ? none : { ...none, closest: closestEvent(c.event, flows.flatMap((f) => (f.event ? [f.event] : []))) };
    // With a live one, the call's own answer stands.
    if (own.some((f) => f.status !== "draft")) return { known: true, waits: false, closest: null };
    const drafts = await sb.from("workflows").select("id, name, draft").in("id", own.map((f) => f.id));
    if (drafts.error) throw drafts.error;
    const [e] = expectedEvents(((drafts.data ?? []) as { id: string; name: string; draft: unknown }[]).map((f) => ({ id: f.id, name: f.name, status: "draft", body: cleanBody(f.draft) })));
    const now: Pick<Seen, "keys" | "missing" | "contact_at"> = { keys: filledKeys(c), missing: [], contact_at: c.addContact ? "now" : null };
    const missing = e ? missingIn(e, now as Seen).filter((k) => k !== NO_CONTACT) : [];
    return { known: true, waits: true, closest: null, draft: { draft: true, missing, note: missing.length ? `Received without ${missing.join(", ")}. The workflow is a draft, so nothing was sent.` : "Received. The workflow is a draft, so nothing was sent." } };
  } catch (e) {
    console.error("[app events]", e);
    return none;
  }
}

/** What a developer or their AI tool says is in the code: [{ event, file }]. Null when it isn't a list of those. */
export function readAdded(v: unknown): { event: string; file: string }[] | null {
  if (!Array.isArray(v) || !v.length || v.length > 100) return null;
  const out = v.map((x) => (typeof x === "string" ? { event: x.trim(), file: "" } : { event: typeof x?.event === "string" ? x.event.trim() : "", file: typeof x?.file === "string" ? x.file.trim().slice(0, 200) : "" }));
  return out.every((x) => /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,99}$/.test(x.event)) ? out : null;
}

/** Notes where each event is in the code, and answers the names no workflow uses with the closest one. */
export async function noteAdded(sb: SupabaseClient, ws: string, items: { event: string; file: string }[]): Promise<{ noted: string[]; unknown: { event: string; closest: string | null }[] }> {
  const { data, error } = await sb.from("workflows").select("event:draft->trigger->>name").eq("workspace_id", ws).eq("draft->trigger->>kind", "event");
  if (error) throw error;
  const known = [...((data ?? []) as unknown as { event: string | null }[]).flatMap((f) => (f.event ? [f.event] : [])), SETUP_DONE];
  const good = items.filter((x) => known.includes(x.event));
  if (good.length) {
    const r = await sb.rpc("app_events_added", { p_ws: ws, p_items: good });
    if (r.error) throw r.error;
  }
  return { noted: good.map((x) => x.event), unknown: items.filter((x) => !known.includes(x.event)).map((x) => ({ event: x.event, closest: closestEvent(x.event, known) })) };
}
