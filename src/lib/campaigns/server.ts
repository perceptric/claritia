import "server-only";
// Campaigns on the server (docs/tia-campaigns-plan.md, 216), for Tia's tools. They run with the service key, so every
// read and write here is kept to the caller's workspace by hand.

import type { SupabaseClient } from "@supabase/supabase-js";
import { dbError, UserError } from "../errors.ts";
import { isUuid } from "../uuid.ts";
import { enqueueJob, type Rpc } from "../jobs.ts";
import { rankBetween } from "../rank.ts";
import {
  APP_OF,
  cleanItem,
  cleanPlan,
  cleanTask,
  COMMENT_TARGETS,
  dayOf,
  tagOf,
  VIEW_KINDS,
  type CampaignDoc,
  type Comment,
  type CommentTarget,
  type DocJson,
  type Item,
  type MadeBy,
  type Note,
  type NoteKind,
  type Plan,
  type PlanRow,
  type SavedView,
  type Signups,
  type Task,
  type TaskRow,
  type ViewConfig,
  type ViewScope,
} from "./shape.ts";
import { byDate, unwritten } from "./pieces.ts";
import { assigneeOf, cleanDocTitle, cleanTaskChange, docToText, isTiasTodo, looksLikeEmail, textToDoc, tiaJobKey, TIA_TASK_JOB, type TaskChange } from "./project.ts";

const PLAN_COLS = "id, workspace_id, name, status, starts_on, ends_on, owner_id, goal, goal_count, brief, tag, audience, channels, made_by, created_at, updated_at";
const ITEM_COLS = "id, plan_id, kind, app, title, channel, goes_out, status, ref, note, made_by, position, updated_at, approver, approved_at";
const TASK_COLS =
  "id, plan_id, workspace_id, text, done, who, due, position, status, assignee, starts_on, priority, labels, item_id, parent_id, waits_on, rank, rev, made_by, done_at, tia_note, updated_at";
const NOTE_COLS = "id, kind, text, made_by, created_at";
/** A name for ILIKE, matched as written: "50%_off" → "50\\%\\_off". */
const likeSafe = (s: string) => [...s].map((ch) => (ch === "%" || ch === "_" || ch === "\\" ? `\\${ch}` : ch)).join("");

/** A task as the server reads it: the 216 fields and the 219 ones. */
export type TaskRec = Task &
  Pick<TaskRow, "status" | "assignee" | "starts_on" | "priority" | "labels" | "item_id" | "parent_id" | "waits_on" | "rank" | "rev" | "made_by" | "done_at" | "tia_note" | "updated_at"> & { workspace_id: string };
export type Full = { plan: Plan; items: Item[]; tasks: TaskRec[]; signups: Signups };

export async function listPlans(db: SupabaseClient, ws: string): Promise<PlanRow[]> {
  const { data, error } = await db.rpc("campaign_plans_overview", { p_ws: ws });
  if (error) throw dbError(error);
  return (data ?? []) as PlanRow[];
}

/** A campaign by id or by its name. */
export async function findPlan(db: SupabaseClient, ws: string, ref: unknown): Promise<Plan> {
  if (typeof ref !== "string" || !ref.trim()) throw new UserError("Pass campaign: the campaign's name or id.");
  const q = db.from("campaign_plans").select(PLAN_COLS).eq("workspace_id", ws);
  const { data, error } = isUuid(ref.trim()) ? await q.eq("id", ref.trim()) : await q.ilike("name", likeSafe(ref.trim()));
  if (error) throw dbError(error);
  const rows = (data ?? []) as Plan[];
  if (!rows.length) throw new UserError(`Campaign ${ref} not found. Call list_campaigns to see them.`);
  if (rows.length > 1) throw new UserError(`More than one campaign is called ${ref}. Pass its id.`);
  return rows[0]!;
}

export async function planSignups(db: SupabaseClient, ws: string, id: string): Promise<Signups> {
  const { data, error } = await db.rpc("campaign_plan_signups", { p_ws: ws, p_plan: id });
  if (error) throw dbError(error);
  return (data ?? { total: 0, by_source: [], by_day: [] }) as Signups;
}

export async function getPlan(db: SupabaseClient, ws: string, ref: unknown): Promise<Full> {
  const plan = await findPlan(db, ws, ref);
  const [items, tasks, signups] = await Promise.all([
    db.from("campaign_items").select(ITEM_COLS).eq("plan_id", plan.id).order("goes_out", { ascending: true, nullsFirst: false }).order("position"),
    db.from("campaign_tasks").select(TASK_COLS).eq("plan_id", plan.id).order("rank").order("position"),
    planSignups(db, ws, plan.id),
  ]);
  if (items.error) throw dbError(items.error);
  if (tasks.error) throw dbError(tasks.error);
  return { plan, items: (items.data ?? []) as Item[], tasks: (tasks.data ?? []) as TaskRec[], signups };
}

export async function createPlan(db: SupabaseClient, ws: string, user: string | null, input: Record<string, unknown>, madeBy: MadeBy): Promise<Plan> {
  const p = cleanPlan(input);
  if (!p.name) throw new UserError("Enter a campaign name.");
  const row = { ...p, workspace_id: ws, tag: p.tag || tagOf(p.name), made_by: madeBy, created_by: user, owner_id: user };
  const { data, error } = await db.from("campaign_plans").insert(row).select(PLAN_COLS).single();
  if (error) throw dbError(error);
  return data as Plan;
}

export async function updatePlan(db: SupabaseClient, ws: string, id: string, input: Record<string, unknown>): Promise<Plan> {
  const p = cleanPlan(input);
  if (!Object.keys(p).length) throw new UserError("Nothing to change.");
  const { data, error } = await db.from("campaign_plans").update({ ...p, updated_at: new Date().toISOString() }).eq("id", id).eq("workspace_id", ws).select(PLAN_COLS).maybeSingle();
  if (error) throw dbError(error);
  if (!data) throw new UserError("Campaign not found.");
  return data as Plan;
}

export async function addItem(db: SupabaseClient, ws: string, planId: string, input: Record<string, unknown>, madeBy: MadeBy): Promise<Item> {
  const i = cleanItem(input);
  if (!i.kind) throw new UserError("Say what kind of piece it is: email, social, blog, form, page, workflow or other.");
  if (!i.title) throw new UserError("Enter a title for the piece.");
  const { count } = await db.from("campaign_items").select("id", { count: "exact", head: true }).eq("plan_id", planId);
  const row = { ...i, app: i.app ?? APP_OF[i.kind], plan_id: planId, workspace_id: ws, made_by: madeBy, position: count ?? 0 };
  const { data, error } = await db.from("campaign_items").insert(row).select(ITEM_COLS).single();
  if (error) throw dbError(error);
  return data as Item;
}

export async function findItem(db: SupabaseClient, ws: string, id: unknown): Promise<Item> {
  if (typeof id !== "string" || !isUuid(id)) throw new UserError("Pass piece: the piece's id from get_campaign.");
  const { data, error } = await db.from("campaign_items").select(ITEM_COLS).eq("id", id).eq("workspace_id", ws).maybeSingle();
  if (error) throw dbError(error);
  if (!data) throw new UserError("Piece not found. Call get_campaign to see them.");
  return data as Item;
}

/** A campaign's pieces, in no order. */
export async function itemsOf(db: SupabaseClient, ws: string, planId: string): Promise<Item[]> {
  const { data, error } = await db.from("campaign_items").select(ITEM_COLS).eq("plan_id", planId).eq("workspace_id", ws);
  if (error) throw dbError(error);
  return (data ?? []) as Item[];
}

/** Tia changes a piece; one a person changed last is left alone unless the person asked (`asked`). */
export async function updateItem(db: SupabaseClient, ws: string, id: string, input: Record<string, unknown>, by: MadeBy, asked = false): Promise<Item> {
  const now = await findItem(db, ws, id);
  if (by === "tia" && now.made_by === "person" && !asked) throw new UserError("A person changed this piece last. Ask them before changing it, then call again with asked: true.");
  const i = cleanItem(input);
  if (!Object.keys(i).length) throw new UserError("Nothing to change.");
  const { data, error } = await db.from("campaign_items").update({ ...i, made_by: by, updated_at: new Date().toISOString() }).eq("id", id).eq("workspace_id", ws).select(ITEM_COLS).single();
  if (error) throw dbError(error);
  return data as Item;
}

export async function removeItem(db: SupabaseClient, ws: string, id: string): Promise<void> {
  const { error } = await db.from("campaign_items").delete().eq("id", id).eq("workspace_id", ws);
  if (error) throw dbError(error);
}

// Tasks (219) ------------------------------------------------------------------------------------------------------

const rpcOf = (db: SupabaseClient): Rpc => (fn, args) => db.rpc(fn, args);

/** Tia's job for a task that's hers and not started (docs/campaigns-notion-plan.md N5). One job per change. */
export async function enqueueTiaTask(db: SupabaseClient, ws: string, t: Pick<TaskRec, "id" | "rev" | "assignee" | "status">): Promise<boolean> {
  if (!isTiasTodo(t)) return false;
  await enqueueJob(rpcOf(db), { workspaceId: ws, kind: TIA_TASK_JOB, key: tiaJobKey(t.id, t.rev), payload: { task_id: t.id, rev: t.rev }, maxAttempts: TIA_TRIES });
  return true;
}
const TIA_TRIES = 3;

/** The team's people with their emails (router_members, 088). */
export async function teamOf(db: SupabaseClient, ws: string): Promise<{ id: string; name: string; email: string }[]> {
  const { data, error } = await db.rpc("router_members", { p_ws: ws });
  if (error) throw dbError(error);
  return (data ?? []) as { id: string; name: string; email: string }[];
}

/** A teammate's user id from their id or email, "tia", or "" for nobody. */
export async function resolveAssignee(db: SupabaseClient, ws: string, v: unknown): Promise<string | undefined> {
  if (v === undefined) return undefined;
  const plain = assigneeOf(v);
  if (plain !== undefined) return plain;
  const email = typeof v === "string" ? v.trim().toLowerCase() : "";
  if (!looksLikeEmail(email)) throw new UserError("Pass assignee: tia, a team member's email, or none.");
  const hit = (await teamOf(db, ws)).find((m) => m.email.toLowerCase() === email);
  if (!hit) throw new UserError(`No one on the team has the email ${email}.`);
  return hit.id;
}

/** Teammates' user ids from their ids or emails; an unknown one is refused by name. */
async function resolvePeople(db: SupabaseClient, ws: string, list: unknown): Promise<string[]> {
  const asked = Array.isArray(list) ? list.filter((x): x is string => typeof x === "string" && x.trim() !== "").map((x) => x.trim().toLowerCase()) : [];
  if (!asked.length) return [];
  const team = await teamOf(db, ws);
  return [
    ...new Set(
      asked.map((a) => {
        const hit = team.find((m) => m.id === a || m.email.toLowerCase() === a);
        if (!hit) throw new UserError(`${a} isn't on the team.`);
        return hit.id;
      }),
    ),
  ];
}

/** Every task of one campaign, or of all of them, as the screens list them. */
export async function listTasks(db: SupabaseClient, ws: string, plan?: string): Promise<TaskRow[]> {
  const { data, error } = await db.rpc("campaign_tasks_list", { p_ws: ws, ...(plan ? { p_plan: plan } : {}) });
  if (error) throw dbError(error);
  return (data ?? []) as TaskRow[];
}

export async function getTask(db: SupabaseClient, ws: string, id: unknown): Promise<TaskRec> {
  if (typeof id !== "string" || !isUuid(id.trim())) throw new UserError("Pass task: the task's id from list_tasks.");
  const { data, error } = await db.from("campaign_tasks").select(TASK_COLS).eq("id", id.trim()).eq("workspace_id", ws).maybeSingle();
  if (error) throw dbError(error);
  if (!data) throw new UserError("Task not found. Call list_tasks to see them.");
  return data as TaskRec;
}

/** What a tool or a route asked for, cleaned, with an assignee given by email looked up on the team. */
async function taskChangeOf(db: SupabaseClient, ws: string, input: Record<string, unknown>): Promise<TaskChange> {
  const t = cleanTaskChange(input);
  const assignee = await resolveAssignee(db, ws, input.assignee);
  return assignee === undefined ? t : { ...t, assignee };
}

export async function addTask(db: SupabaseClient, ws: string, planId: string, input: Record<string, unknown>, madeBy: MadeBy = "person"): Promise<TaskRec> {
  const old = cleanTask(input);
  const t = await taskChangeOf(db, ws, input);
  const text = t.text ?? old.text;
  if (!text) throw new UserError("Describe the task.");
  const parent = t.parent_id ?? null;
  const lastQ = db.from("campaign_tasks").select("rank").eq("plan_id", planId);
  const [count, last] = await Promise.all([
    db.from("campaign_tasks").select("id", { count: "exact", head: true }).eq("plan_id", planId),
    (parent ? lastQ.eq("parent_id", parent) : lastQ.is("parent_id", null)).order("rank", { ascending: false }).limit(1).maybeSingle(),
  ]);
  const rank = rankAfter((last.data as { rank: string } | null)?.rank ?? null);
  const row = { ...t, text, who: old.who ?? "", due: t.due ?? old.due ?? null, plan_id: planId, workspace_id: ws, position: count.count ?? 0, rank, made_by: madeBy };
  const { data, error } = await db.from("campaign_tasks").insert(row).select(TASK_COLS).single();
  if (error) throw dbError(error);
  const task = data as TaskRec;
  await enqueueTiaTask(db, ws, task);
  return task;
}

const OPEN_FOR_TIA = ["todo", "doing", "blocked"];
/**
 * Tia writes these pieces: one task each, so each is done, shown and tried again on its own. A piece she already has a
 * task for keeps it: one she's on is left alone, one she was blocked on goes back to her. Written pieces are skipped.
 */
export async function writePieces(db: SupabaseClient, ws: string, planId: string, ids: string[]): Promise<TaskRec[]> {
  const items = (await itemsOf(db, ws, planId)).filter((i) => ids.includes(i.id) && unwritten(i)).sort(byDate);
  const { data, error } = await db.from("campaign_tasks").select(TASK_COLS).eq("plan_id", planId).eq("workspace_id", ws).eq("assignee", "tia").in("status", OPEN_FOR_TIA);
  if (error) throw dbError(error);
  const open = (data ?? []) as TaskRec[];
  const out: TaskRec[] = [];
  // One after another: each task takes the next place in the list.
  for (const i of items) {
    const had = open.find((t) => t.item_id === i.id);
    if (!had) out.push(await addTask(db, ws, planId, { text: `Write ${i.title}`, assignee: "tia", item_id: i.id }));
    else if (had.status === "blocked") out.push(await updateTask(db, ws, had.id, { status: "todo" }));
    else {
      await enqueueTiaTask(db, ws, had);
      out.push(had);
    }
  }
  return out;
}

/** A rank after `a` (the last one), or the first rank when there's none or it can't be followed. */
function rankAfter(a: string | null): string {
  try {
    return rankBetween(a, null);
  } catch {
    return rankBetween(null, null);
  }
}

export type Saved<T> = { conflict: false; row: T } | { conflict: true };

/**
 * Change a task. With `rev`, only when nobody saved since: `{ conflict: true }` when someone did. Tia (`by: "tia"`)
 * never marks a person's task done. A task that becomes Tia's and is still to do gets her job.
 */
export async function changeTask(db: SupabaseClient, ws: string, id: unknown, input: Record<string, unknown>, rev?: number, by: MadeBy = "person"): Promise<Saved<TaskRec>> {
  const now = await getTask(db, ws, id);
  const old = cleanTask(input);
  const t = await taskChangeOf(db, ws, input);
  // check_task's done box (216) becomes a status.
  const doneStatus = old.done === true ? "done" : "todo";
  const fromDone = t.status === undefined && old.done !== undefined ? { status: doneStatus } : {};
  const patch: Record<string, unknown> = { ...t, ...(old.who !== undefined ? { who: old.who } : {}), ...fromDone };
  if (!Object.keys(patch).length) throw new UserError("Nothing to change.");
  if (by === "tia" && patch.status === "done" && isUuid(now.assignee) && (patch.assignee ?? now.assignee) === now.assignee) {
    throw new UserError("This task is a team member's: they mark it done. Move it to review or comment instead.");
  }
  return writeTask(db, ws, now.id, patch, rev);
}

/** One checked write of a task, then Tia's job when it's become hers. */
async function writeTask(db: SupabaseClient, ws: string, id: string, patch: Record<string, unknown>, rev?: number): Promise<Saved<TaskRec>> {
  const base = db.from("campaign_tasks").update(patch).eq("id", id).eq("workspace_id", ws);
  const { data, error } = await (rev === undefined ? base : base.eq("rev", rev)).select(TASK_COLS).maybeSingle();
  if (error) throw dbError(error);
  if (!data) return { conflict: true };
  const task = data as TaskRec;
  await enqueueTiaTask(db, ws, task);
  return { conflict: false, row: task };
}

/** The old shape (check_task, 216): changes a task and throws on a conflict. */
export async function updateTask(db: SupabaseClient, ws: string, id: unknown, input: Record<string, unknown>, by: MadeBy = "person"): Promise<TaskRec> {
  const r = await changeTask(db, ws, id, input, undefined, by);
  if (r.conflict) throw new UserError("Task not found.");
  return r.row;
}

export type Place = { after?: string | null; before?: string | null; top?: boolean };

/** The rank for a task placed after one task, before one, or at the top or the bottom of its list. */
export function placeRank(siblings: { id: string; rank: string }[], place: Place): string | null {
  const sorted = [...siblings].sort((a, b) => (a.rank < b.rank ? -1 : Number(a.rank > b.rank)));
  const at = (id: string | null | undefined) => (id ? sorted.findIndex((x) => x.id === id) : -1);
  const bounds = (): [string | null, string | null] | null => {
    if (place.after) {
      const i = at(place.after);
      return i < 0 ? null : [sorted[i]!.rank, sorted[i + 1]?.rank ?? null];
    }
    if (place.before) {
      const i = at(place.before);
      return i < 0 ? null : [sorted[i - 1]?.rank ?? null, sorted[i]!.rank];
    }
    if (place.top) return [null, sorted[0]?.rank ?? null];
    return [sorted.at(-1)?.rank ?? null, null];
  };
  const b = bounds();
  if (!b) return null;
  try {
    return rankBetween(b[0], b[1]);
  } catch {
    // Two tasks share a rank (old rows): go after the last one.
    return rankAfter(sorted.at(-1)?.rank ?? null);
  }
}

/** Move a task: a new status, a new place in its list, or both. */
export async function moveTask(db: SupabaseClient, ws: string, id: unknown, to: { status?: unknown } & Place, rev?: number, by: MadeBy = "person"): Promise<Saved<TaskRec>> {
  const now = await getTask(db, ws, id);
  const placed = to.after || to.before || to.top !== undefined;
  const status = cleanTaskChange({ status: to.status }).status;
  if (to.status !== undefined && !status) throw new UserError("Pass status: todo, doing, review, blocked or done.");
  if (by === "tia" && status === "done" && isUuid(now.assignee)) throw new UserError("This task is a team member's: they mark it done. Move it to review or comment instead.");
  const patch: Record<string, unknown> = status ? { status } : {};
  if (placed) {
    const q = db.from("campaign_tasks").select("id, rank").eq("plan_id", now.plan_id).neq("id", now.id);
    const { data, error } = await (now.parent_id ? q.eq("parent_id", now.parent_id) : q.is("parent_id", null));
    if (error) throw dbError(error);
    const rank = placeRank((data ?? []) as { id: string; rank: string }[], to);
    if (!rank) throw new UserError("That task isn't in the same list. Pass after or before: a task id from the same campaign.");
    patch.rank = rank;
  }
  if (!Object.keys(patch).length) throw new UserError("Say where to move it: status, after, before or top.");
  return writeTask(db, ws, now.id, patch, rev);
}

// Comments -----------------------------------------------------------------------------------------------------------

const COMMENT_COLS = "id, plan_id, target, target_id, block_id, parent_id, author, text, mentions, mentions_tia, resolved_at, created_at";
const COMMENT_MAX = 4000;
const BLOCK_MAX = 64;

/** A comment on a campaign, a task, a piece or a doc. Written with the service key, so its author is Tia. */
export async function addComment(
  db: SupabaseClient,
  ws: string,
  input: { plan: string; target: unknown; target_id: unknown; text: unknown; mentions?: unknown; block_id?: unknown; parent_id?: unknown },
): Promise<Comment> {
  const target = (COMMENT_TARGETS as readonly string[]).includes(String(input.target)) ? (input.target as CommentTarget) : null;
  if (!target) throw new UserError("Pass on: campaign, task, piece or doc.");
  const given = typeof input.target_id === "string" ? input.target_id.trim() : "";
  const targetId = target === "plan" ? input.plan : given;
  if (!isUuid(targetId)) throw new UserError("Pass the id of what the comment is on.");
  const text = typeof input.text === "string" ? input.text.trim().slice(0, COMMENT_MAX) : "";
  if (!text) throw new UserError("Enter a comment.");
  const mentions = await resolvePeople(db, ws, input.mentions);
  const parent = typeof input.parent_id === "string" && isUuid(input.parent_id) ? input.parent_id : null;
  const block = typeof input.block_id === "string" ? input.block_id.slice(0, BLOCK_MAX) : "";
  const row = { workspace_id: ws, plan_id: input.plan, target, target_id: targetId, text, mentions, mentions_tia: false, parent_id: parent, block_id: block };
  const { data, error } = await db.from("campaign_comments").insert(row).select(COMMENT_COLS).single();
  if (error) throw dbError(error);
  return data as Comment;
}

const COMMENTS_READ = 30;
export async function listComments(db: SupabaseClient, ws: string, target: CommentTarget, id: string): Promise<Comment[]> {
  const { data, error } = await db.from("campaign_comments").select(COMMENT_COLS).eq("workspace_id", ws).eq("target", target).eq("target_id", id).order("created_at").limit(COMMENTS_READ);
  if (error) throw dbError(error);
  return (data ?? []) as Comment[];
}

// Docs ---------------------------------------------------------------------------------------------------------------

const DOC_COLS = "id, plan_id, title, icon, doc, body, position, made_by, rev, updated_at";
const DOC_LIST_COLS = "id, plan_id, title, icon, position, made_by, rev, updated_at";

export async function listDocs(db: SupabaseClient, ws: string, plan: string): Promise<Omit<CampaignDoc, "doc" | "body">[]> {
  const { data, error } = await db.from("campaign_docs").select(DOC_LIST_COLS).eq("workspace_id", ws).eq("plan_id", plan).order("position");
  if (error) throw dbError(error);
  return (data ?? []) as Omit<CampaignDoc, "doc" | "body">[];
}

/** A doc by id, or by its title inside a campaign. */
export async function getDoc(db: SupabaseClient, ws: string, ref: unknown, plan?: string): Promise<CampaignDoc> {
  const r = typeof ref === "string" ? ref.trim() : "";
  if (!r) throw new UserError("Pass doc: the doc's id or title.");
  const q = db.from("campaign_docs").select(DOC_COLS).eq("workspace_id", ws);
  const byId = isUuid(r);
  if (!byId && !plan) throw new UserError("Pass the campaign with a doc's title, or the doc's id.");
  const { data, error } = byId ? await q.eq("id", r) : await q.eq("plan_id", plan!).ilike("title", likeSafe(r));
  if (error) throw dbError(error);
  const rows = (data ?? []) as CampaignDoc[];
  if (!rows.length) throw new UserError(`Doc ${r} not found.`);
  if (rows.length > 1) throw new UserError(`More than one doc is called ${r}. Pass its id.`);
  return rows[0]!;
}

export async function addDoc(db: SupabaseClient, ws: string, plan: string, input: { title?: unknown; text?: unknown; icon?: unknown }, by: MadeBy, user: string | null = null): Promise<CampaignDoc> {
  const title = cleanDocTitle(input.title) || "Untitled";
  const text = typeof input.text === "string" ? input.text : "";
  const { data: last } = await db.from("campaign_docs").select("position").eq("plan_id", plan).order("position", { ascending: false }).limit(1).maybeSingle();
  const icon = typeof input.icon === "string" && input.icon.trim() ? input.icon.trim() : undefined;
  const row = { workspace_id: ws, plan_id: plan, title, ...(icon ? { icon } : {}), ...(text ? { doc: textToDoc(text), body: docToText(textToDoc(text)) } : {}), position: rankAfter((last as { position: string } | null)?.position ?? null), made_by: by, created_by: user };
  const { data, error } = await db.from("campaign_docs").insert(row).select(DOC_COLS).single();
  if (error) throw dbError(error);
  return data as CampaignDoc;
}

/** Save a doc's title or content; its plain-text body follows the content. With `rev`, only if nobody saved since. */
export async function saveDoc(db: SupabaseClient, ws: string, id: string, input: { title?: unknown; doc?: DocJson | null; text?: unknown }, rev?: number): Promise<Saved<CampaignDoc>> {
  const doc = typeof input.text === "string" ? textToDoc(input.text) : input.doc;
  const title = input.title === undefined ? "" : cleanDocTitle(input.title);
  const patch = { ...(title ? { title } : {}), ...(doc !== undefined ? { doc, body: docToText(doc) } : {}) };
  if (!Object.keys(patch).length) throw new UserError("Nothing to change.");
  const base = db.from("campaign_docs").update(patch).eq("id", id).eq("workspace_id", ws);
  const { data, error } = await (rev === undefined ? base : base.eq("rev", rev)).select(DOC_COLS).maybeSingle();
  if (error) throw dbError(error);
  return data ? { conflict: false, row: data as CampaignDoc } : { conflict: true };
}

// Views, templates, approvals ------------------------------------------------------------------------------------------

const VIEW_COLS = "id, scope, plan_id, name, kind, config, position, ready";
const VIEW_NAME_MAX = 60;

/** Save a view for the team: a new one, or changes to one (`id`). */
export async function saveView(
  db: SupabaseClient,
  ws: string,
  input: { id?: unknown; scope?: ViewScope; plan_id?: string | null; name?: unknown; kind?: unknown; config?: ViewConfig },
): Promise<SavedView> {
  const name = typeof input.name === "string" ? input.name.trim().slice(0, VIEW_NAME_MAX) : "";
  const kind = (VIEW_KINDS as readonly string[]).includes(String(input.kind)) ? String(input.kind) : undefined;
  const patch = { ...(name ? { name } : {}), ...(kind ? { kind } : {}), ...(input.config ? { config: input.config } : {}) };
  if (typeof input.id === "string" && isUuid(input.id)) {
    if (!Object.keys(patch).length) throw new UserError("Nothing to change.");
    const { data, error } = await db.from("campaign_views").update(patch).eq("id", input.id).eq("workspace_id", ws).select(VIEW_COLS).maybeSingle();
    if (error) throw dbError(error);
    if (!data) throw new UserError("View not found.");
    return data as SavedView;
  }
  if (!name || !kind || !input.scope) throw new UserError("A new view needs a name, a kind (table, board, timeline or calendar) and where it shows.");
  const plan = input.plan_id ?? null;
  const q = db.from("campaign_views").select("position").eq("workspace_id", ws).eq("scope", input.scope);
  const { data: last } = await (plan ? q.eq("plan_id", plan) : q.is("plan_id", null)).order("position", { ascending: false }).limit(1).maybeSingle();
  const row = { workspace_id: ws, scope: input.scope, plan_id: plan, name, kind, config: input.config ?? {}, position: rankAfter((last as { position: string } | null)?.position ?? null) };
  const { data, error } = await db.from("campaign_views").insert(row).select(VIEW_COLS).single();
  if (error) throw dbError(error);
  return data as SavedView;
}

/** A template by id or name. */
export async function findTemplate(db: SupabaseClient, ws: string, ref: unknown): Promise<Pick<Plan, "id" | "name" | "starts_on" | "ends_on">> {
  const r = typeof ref === "string" ? ref.trim() : "";
  if (!r) throw new UserError("Pass template: its name or id.");
  const q = db.from("campaign_plans").select("id, name, starts_on, ends_on").eq("workspace_id", ws).eq("is_template", true);
  const { data, error } = isUuid(r) ? await q.eq("id", r) : await q.ilike("name", likeSafe(r));
  if (error) throw dbError(error);
  const rows = (data ?? []) as Pick<Plan, "id" | "name" | "starts_on" | "ends_on">[];
  if (!rows.length) throw new UserError(`Template ${r} not found.`);
  if (rows.length > 1) throw new UserError(`More than one template is called ${r}. Pass its id.`);
  return rows[0]!;
}

export async function listTemplates(db: SupabaseClient, ws: string): Promise<Pick<Plan, "id" | "name" | "starts_on" | "ends_on" | "goal">[]> {
  const { data, error } = await db.from("campaign_plans").select("id, name, starts_on, ends_on, goal").eq("workspace_id", ws).eq("is_template", true).order("updated_at", { ascending: false });
  if (error) throw dbError(error);
  return (data ?? []) as Pick<Plan, "id" | "name" | "starts_on" | "ends_on" | "goal">[];
}

/** A new campaign from a template, its dates laid out from `start`. Returns the new campaign's id. */
export async function startFromTemplate(db: SupabaseClient, ws: string, template: unknown, start: unknown, name?: unknown): Promise<string> {
  const t = await findTemplate(db, ws, template);
  const day = dayOf(start);
  if (!day) throw new UserError("Pass starts_on: the new campaign's start, YYYY-MM-DD.");
  const { data, error } = await db.rpc("campaign_from_template", { p_template: t.id, p_start: day, p_name: typeof name === "string" && name.trim() ? name.trim() : null });
  if (error) throw dbError(error);
  return data as string;
}

/** Save a campaign as a template. Returns the template's id. */
export async function saveTemplate(db: SupabaseClient, ws: string, plan: string, name: unknown): Promise<string> {
  await findPlan(db, ws, plan);
  const { data, error } = await db.rpc("campaign_template_save", { p_plan: plan, p_name: typeof name === "string" ? name : "" });
  if (error) throw dbError(error);
  return data as string;
}

/** Approve a piece (from the server, so it's allowed whoever the approver is: only for a person's own ask). */
export async function approveItem(db: SupabaseClient, ws: string, id: unknown): Promise<Item> {
  const i = await findItem(db, ws, id);
  const { error } = await db.rpc("campaign_item_approve", { p_item: i.id });
  if (error) throw dbError(error);
  return findItem(db, ws, i.id);
}

/** Send a piece back to draft with a note for whoever made it. */
export async function sendBack(db: SupabaseClient, ws: string, id: unknown, note: unknown): Promise<Item> {
  const i = await findItem(db, ws, id);
  const { error } = await db.rpc("campaign_item_send_back", { p_item: i.id, p_note: typeof note === "string" ? note.trim().slice(0, COMMENT_MAX) : "" });
  if (error) throw dbError(error);
  return findItem(db, ws, i.id);
}

// Notes ----------------------------------------------------------------------------------------------------------------

export async function listNotes(db: SupabaseClient, ws: string): Promise<Note[]> {
  const { data, error } = await db.from("tia_notes").select(NOTE_COLS).eq("workspace_id", ws).order("created_at", { ascending: true });
  if (error) throw dbError(error);
  return (data ?? []) as Note[];
}

export async function addNote(db: SupabaseClient, ws: string, kind: NoteKind, text: string, by: MadeBy): Promise<Note> {
  if (!text) throw new UserError("Enter a note.");
  const { data, error } = await db.from("tia_notes").insert({ workspace_id: ws, kind, text, made_by: by }).select(NOTE_COLS).single();
  if (error) throw dbError(error);
  return data as Note;
}

export async function removeNote(db: SupabaseClient, ws: string, id: unknown): Promise<void> {
  if (typeof id !== "string" || !isUuid(id)) throw new UserError("Pass note: the note's id.");
  const { error } = await db.from("tia_notes").delete().eq("id", id).eq("workspace_id", ws);
  if (error) throw dbError(error);
}
