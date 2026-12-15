import { cleanPeople, parsePeople, type Given, type Pasted } from "@/lib/emails/people";
import { dropDeadDomains } from "@/lib/emails/deadDomains";
import { requireUser, roleIn } from "@/lib/serverAuth";
import { serviceClient } from "@/lib/serviceClient";
import { isUuid } from "@/lib/uuid";
import { bad, fail, publicMessage } from "@/lib/http";
import { cleanTags, type BlankClear } from "@/lib/emails/importExtras";

// Add people to a list (docs/email-studio-plan.md Parts 4 and 10, and step 2 of the Brew comparison): POST
// { workspaceId, listId, consent, text } with people pasted one a line, or { ..., rows, fileName } with people from a
// CSV file matched in the browser (src/lib/emails/csv.ts). New people are made, known ones keep their details; with
// consent, each gets opt-in consent from this import. Without it their consent isn't touched: someone who already
// agreed stays agreed, and a new person has no lawful basis, so marketing email skips them until they agree
// (email_guard). Throwaway addresses are left out and shared inboxes counted. Up to 5,000 people at a time, added in
// batches of 1,000; each import is kept in contact_import_log (157). Without consent, only an owner adds people at
// once; anyone else's import waits for an owner (contact_imports, 155), who answers with
// POST { workspaceId, importId, action: "add" | "discard" }.
// v4 K10 (202): an import to a list can also carry tags (every person gets them), newsletter (a topic the people join,
// which needs consent) and blankClears ({ cols, custom }: blank cells in those columns clear the person's field). An
// import that waits for an owner keeps only its people; the extras apply to imports added at once.

const MAX = 5000;
const BATCH = 1000;
type Db = NonNullable<ReturnType<typeof serviceClient>>;

async function addPeople(db: Db, ws: string, list: string | null, rows: Pasted[], consent: boolean, then?: (ids: string[], part: Pasted[]) => Promise<string | null>): Promise<{ added: number; created: number } | { error: string }> {
  let added = 0;
  let created = 0;
  for (let i = 0; i < rows.length; i += BATCH) {
    const part = rows.slice(i, i + BATCH);
    const { data, error } = await db.rpc("contacts_upsert", { p_ws: ws, p_source: "import", p_rows: part.map((r) => (consent ? { ...r, basis: "opt_in" } : r)) });
    if (error) return { error: added ? `Added ${added.toLocaleString("en-US")}, then: ${publicMessage(error)}` : publicMessage(error) };
    const ids = ((data as { ids?: string[] } | null)?.ids ?? []).filter((x) => isUuid(x));
    if (ids.length && list) {
      const { error: e2 } = await db.from("list_members").upsert(ids.map((contact_id) => ({ list_id: list, contact_id, workspace_id: ws })), { onConflict: "list_id,contact_id", ignoreDuplicates: true });
      if (e2) return { error: publicMessage(e2) };
    }
    const after = ids.length && then ? await then(ids, part) : null;
    if (after) return { error: after };
    added += ids.length;
    created += (data as { created?: number } | null)?.created ?? 0;
  }
  return { added, created };
}

/** The history row. A failed write never undoes the import, so it's best effort. */
async function logImport(db: Db, row: Record<string, unknown>) {
  await db.from("contact_import_log").insert(row);
}

export async function POST(request: Request) {
  const auth = await requireUser(request);
  if ("denied" in auth) return auth.denied;
  const b = (await request.json().catch(() => ({}))) as { workspaceId?: unknown; topicId?: unknown; listId?: unknown; text?: unknown; rows?: unknown; fileName?: unknown; consent?: unknown; importId?: unknown; action?: unknown; tags?: unknown; newsletter?: unknown; blankClears?: unknown };
  const ws = typeof b.workspaceId === "string" && isUuid(b.workspaceId) ? b.workspaceId : null;
  if (!ws) return bad("Workspace not found.", 404);
  const role = await roleIn(auth, ws);
  if (!role) return bad("Workspace not found.", 404);
  const db = serviceClient();
  if (!db) return bad("The server is not set up for this.", 500);

  // An owner answers an import that waits.
  if (typeof b.importId === "string") {
    if (role !== "owner") return bad("Only an owner can add these people.", 403);
    if (!isUuid(b.importId) || (b.action !== "add" && b.action !== "discard")) return bad("Import not found.", 404);
    const held = await db.from("contact_imports").select("id, list_id, people, file_name").eq("id", b.importId).eq("workspace_id", ws).maybeSingle();
    if (held.error) return fail(held.error, 500);
    if (!held.data) return bad("Import not found.", 404);
    const h = held.data as { id: string; list_id: string; people: Pasted[]; file_name: string };
    let added = 0;
    if (b.action === "add") {
      const r = await addPeople(db, ws, h.list_id, h.people, false);
      if ("error" in r) return bad(r.error, 500);
      added = r.added;
      const ln = await db.from("lists").select("name").eq("id", h.list_id).maybeSingle();
      await logImport(db, { workspace_id: ws, list_id: h.list_id, list_name: (ln.data as { name?: string } | null)?.name ?? "", file_name: h.file_name, rows_in: h.people.length, added: r.added, created: r.created, created_by: auth.user.id });
    }
    const { error } = await db.from("contact_imports").delete().eq("id", h.id).eq("workspace_id", ws);
    if (error) return fail(error, 500);
    return Response.json({ added });
  }

  // A newsletter's Subscribers › Add (docs/newsletter-v3-plan.md): the people join the newsletter, which puts them on
  // its list. Joining records that they agreed, so the team must say they did.
  const topic = typeof b.topicId === "string" && isUuid(b.topicId) ? b.topicId : null;
  if (topic) return addToNewsletter(db, ws, topic, b);
  const list = typeof b.listId === "string" && isUuid(b.listId) ? b.listId : null;
  // Audiences' Add person (docs/email-unify-plan.md, E2): one person, on a list or on no list at all.
  const one = Array.isArray(b.rows) && b.rows.length === 1;
  if (!list && !one) return bad("List not found.", 404);
  const fileName = typeof b.fileName === "string" ? b.fileName.trim().slice(0, 200) : "";
  const given = Array.isArray(b.rows) ? (b.rows as Given[]) : null;
  if (given && given.length > MAX) return bad("Import up to 5,000 people at a time.");
  const cleaned = given ? cleanPeople(given.filter((g) => g && typeof g === "object")) : parsePeople(typeof b.text === "string" ? b.text.slice(0, 1_000_000) : "");
  const { skipped, disposable, role: shared, fixed } = cleaned;
  // Domains that can't take mail are left out like throwaway ones (docs/optimize-plan.md O2); DNS trouble keeps them.
  const { rows, dead } = await dropDeadDomains((fn, args) => db.rpc(fn, args), cleaned.rows);
  if (!rows.length) return bad(disposable ? "Those are all throwaway addresses." : dead ? "None of those domains take email." : given ? "No emails in that column. Check which column holds the email." : "Add one email a line.");
  if (rows.length > MAX) return bad("Import up to 5,000 people at a time.");
  const owns = list ? await db.from("lists").select("id, name").eq("id", list).eq("workspace_id", ws).maybeSingle() : null;
  if (list && !owns?.data) return bad("List not found.", 404);
  const listName = (owns?.data as { name: string } | undefined)?.name ?? "";
  const consent = b.consent === true;
  if (!list && !consent && role !== "owner") return bad("Tick that they agreed to get email, or ask an owner to add them.", 403);
  const rowsIn = given?.length ?? rows.length + skipped + disposable + dead;
  if (!consent && role !== "owner") {
    const { error } = await db.from("contact_imports").insert({ workspace_id: ws, list_id: list, people: rows, file_name: fileName, created_by: auth.user.id });
    if (error) return fail(error, 500);
    await logImport(db, { workspace_id: ws, list_id: list, list_name: listName, file_name: fileName, rows_in: rowsIn, skipped, disposable, shared, dead, fixed, held: rows.length, created_by: auth.user.id });
    return Response.json({ added: 0, held: rows.length, skipped, disposable, shared, dead, fixed });
  }
  const extra = await importExtras(db, ws, b, consent);
  if ("error" in extra) return bad(extra.error ?? "Check the import.", extra.status);
  const r = await addPeople(db, ws, list, rows, consent, extra.each);
  if ("error" in r) return bad(r.error, 500);
  await logImport(db, { workspace_id: ws, list_id: list, list_name: listName, file_name: fileName, rows_in: rowsIn, added: r.added, created: r.created, skipped, disposable, shared, dead, fixed, consent, created_by: auth.user.id });
  return Response.json({ ...r, held: 0, skipped, disposable, shared, dead, fixed, joined: extra.joined() });
}

async function addToNewsletter(db: Db, ws: string, topic: string, b: { rows?: unknown; text?: unknown; fileName?: unknown; consent?: unknown }) {
  const pub = await db.from("publications").select("topic_id").eq("topic_id", topic).eq("workspace_id", ws).maybeSingle();
  if (!pub.data) return bad("Newsletter not found.", 404);
  if (b.consent !== true) return bad("Tick that they agreed to get this newsletter.");
  const given = Array.isArray(b.rows) ? (b.rows as Given[]) : null;
  if (given && given.length > MAX) return bad("Import up to 5,000 people at a time.");
  const cleaned = given ? cleanPeople(given.filter((g) => g && typeof g === "object")) : parsePeople(typeof b.text === "string" ? b.text.slice(0, 1_000_000) : "");
  const { rows, dead } = await dropDeadDomains((fn, args) => db.rpc(fn, args), cleaned.rows);
  if (!rows.length) return bad(cleaned.disposable ? "Those are all throwaway addresses." : dead ? "None of those domains take email." : "Add one email a line.");
  if (rows.length > MAX) return bad("Import up to 5,000 people at a time.");
  const source = given ? "import" : "manual";
  let joined = 0;
  const r = await addPeople(db, ws, null, rows, true, async (ids) => {
    const { data, error } = await db.rpc("publication_join_many", { p_topic: topic, p_contacts: ids, p_source: source });
    joined += typeof data === "number" ? data : 0;
    return error ? publicMessage(error) : null;
  });
  if ("error" in r) return bad(r.error, 500);
  return Response.json({ ...r, joined, held: 0, skipped: cleaned.skipped, disposable: cleaned.disposable, shared: cleaned.role, dead, fixed: cleaned.fixed });
}

/** Tags, a newsletter to join and blank cells that clear, run on each batch after it's saved. */
async function importExtras(db: Db, ws: string, b: { tags?: unknown; newsletter?: unknown; blankClears?: unknown }, consent: boolean) {
  const tags = cleanTags(b.tags);
  const topic = typeof b.newsletter === "string" && isUuid(b.newsletter) ? b.newsletter : null;
  const c = (b.blankClears ?? null) as Partial<BlankClear> | null;
  const clear = c && typeof c === "object" ? { cols: Array.isArray(c.cols) ? c.cols : [], custom: Array.isArray(c.custom) ? c.custom : [] } : null;
  if (topic) {
    const pub = await db.from("publications").select("topic_id").eq("topic_id", topic).eq("workspace_id", ws).maybeSingle();
    if (!pub.data) return { error: "Newsletter not found.", status: 404 };
    if (!consent) return { error: "Tick that they agreed to get email before adding them to a newsletter.", status: 400 };
  }
  let joined = 0;
  const each = async (ids: string[], part: Pasted[]): Promise<string | null> => {
    if (clear && (clear.cols.length || clear.custom.length)) {
      const { error } = await db.rpc("contacts_blank_clear", { p_ws: ws, p_rows: part, p_clear: clear });
      if (error) return publicMessage(error);
    }
    if (tags.length) {
      const { error } = await db.rpc("contacts_tag_names", { p_ws: ws, p_contacts: ids, p_names: tags, p_source: "import" });
      if (error) return publicMessage(error);
    }
    if (topic) {
      const { data, error } = await db.rpc("publication_join_many", { p_topic: topic, p_contacts: ids, p_source: "import" });
      if (error) return publicMessage(error);
      joined += typeof data === "number" ? data : 0;
    }
    return null;
  };
  return { each, joined: () => joined };
}
