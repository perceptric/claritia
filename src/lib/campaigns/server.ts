import "server-only";
// Campaigns on the server (docs/tia-campaigns-plan.md, 216), for Tia's tools. They run with the service key, so every
// read and write here is kept to the caller's workspace by hand.

import type { SupabaseClient } from "@supabase/supabase-js";
import { dbError, UserError } from "../errors.ts";
import { isUuid } from "../uuid.ts";
import { APP_OF, cleanItem, cleanPlan, cleanTask, tagOf, type Item, type MadeBy, type Note, type NoteKind, type Plan, type PlanRow, type Signups, type Task } from "./shape.ts";

const PLAN_COLS = "id, workspace_id, name, status, starts_on, ends_on, owner_id, goal, goal_count, brief, tag, audience, channels, made_by, created_at, updated_at";
const ITEM_COLS = "id, plan_id, kind, app, title, channel, goes_out, status, ref, note, made_by, position, updated_at";
const TASK_COLS = "id, plan_id, text, done, who, due, position";
const NOTE_COLS = "id, kind, text, made_by, created_at";
/** A name for ILIKE, matched as written: "50%_off" → "50\\%\\_off". */
const likeSafe = (s: string) => [...s].map((ch) => (ch === "%" || ch === "_" || ch === "\\" ? `\\${ch}` : ch)).join("");

export type Full = { plan: Plan; items: Item[]; tasks: Task[]; signups: Signups };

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
    db.from("campaign_tasks").select(TASK_COLS).eq("plan_id", plan.id).order("position"),
    planSignups(db, ws, plan.id),
  ]);
  if (items.error) throw dbError(items.error);
  if (tasks.error) throw dbError(tasks.error);
  return { plan, items: (items.data ?? []) as Item[], tasks: (tasks.data ?? []) as Task[], signups };
}

export async function createPlan(db: SupabaseClient, ws: string, user: string | null, input: Record<string, unknown>, madeBy: MadeBy): Promise<Plan> {
  const p = cleanPlan(input);
  if (!p.name) throw new UserError("Give the campaign a name.");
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
  if (!i.kind) throw new UserError("Say what kind of piece it is: email, social, blog, form, page, workflow, meeting or other.");
  if (!i.title) throw new UserError("Give the piece a title.");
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

export async function addTask(db: SupabaseClient, ws: string, planId: string, input: Record<string, unknown>): Promise<Task> {
  const t = cleanTask(input);
  if (!t.text) throw new UserError("Say what the task is.");
  const { count } = await db.from("campaign_tasks").select("id", { count: "exact", head: true }).eq("plan_id", planId);
  const { data, error } = await db.from("campaign_tasks").insert({ ...t, plan_id: planId, workspace_id: ws, position: count ?? 0 }).select(TASK_COLS).single();
  if (error) throw dbError(error);
  return data as Task;
}

export async function updateTask(db: SupabaseClient, ws: string, id: unknown, input: Record<string, unknown>): Promise<Task> {
  if (typeof id !== "string" || !isUuid(id)) throw new UserError("Pass task: the task's id from get_campaign.");
  const t = cleanTask(input);
  const { data, error } = await db.from("campaign_tasks").update(t).eq("id", id).eq("workspace_id", ws).select(TASK_COLS).maybeSingle();
  if (error) throw dbError(error);
  if (!data) throw new UserError("Task not found.");
  return data as Task;
}

export async function listNotes(db: SupabaseClient, ws: string): Promise<Note[]> {
  const { data, error } = await db.from("tia_notes").select(NOTE_COLS).eq("workspace_id", ws).order("created_at", { ascending: true });
  if (error) throw dbError(error);
  return (data ?? []) as Note[];
}

export async function addNote(db: SupabaseClient, ws: string, kind: NoteKind, text: string, by: MadeBy): Promise<Note> {
  if (!text) throw new UserError("Say what to remember.");
  const { data, error } = await db.from("tia_notes").insert({ workspace_id: ws, kind, text, made_by: by }).select(NOTE_COLS).single();
  if (error) throw dbError(error);
  return data as Note;
}

export async function removeNote(db: SupabaseClient, ws: string, id: unknown): Promise<void> {
  if (typeof id !== "string" || !isUuid(id)) throw new UserError("Pass note: the note's id.");
  const { error } = await db.from("tia_notes").delete().eq("id", id).eq("workspace_id", ws);
  if (error) throw dbError(error);
}
