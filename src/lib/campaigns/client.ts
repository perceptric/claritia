// The browser's reads and writes for Campaigns as projects (219, docs/campaigns-notion-plan.md). Rows change
// through the tables (row security keeps each team to its own); reads that join go through the RPCs. A save that
// passes `rev` only lands if nobody saved since: `conflict` comes back true when someone did.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Alert, CampaignDoc, CampaignProp, Comment, CommentTarget, DocJson, HomeRow, PageData, SavedView, TaskRow, Teammate, ViewConfig, ViewKind, ViewScope } from "./shape";

type Res<T> = { data: T | null; error: { message: string } | null };
const must = <T,>(r: Res<T>): T => {
  if (r.error) throw new Error(r.error.message);
  return r.data as T;
};

export const planKey = (id: string) => `campaign_plan:${id}`;
export const homeKey = (ws: string) => `campaigns_home:${ws}`;
export const tasksKey = (ws: string, plan = "") => `campaign_tasks:${ws}:${plan}`;
export const pageKey = (plan: string) => `campaign_page:${plan}`;
export const docsKey = (plan: string) => `campaign_docs:${plan}`;
export const viewsKey = (ws: string, scope: ViewScope, plan = "") => `campaign_views:${ws}:${scope}:${plan}`;
export const commentsKey = (target: string) => `campaign_comments:${target}`;
export const activityKey = (plan: string, task = "") => `campaign_activity:${plan}:${task}`;
export const alertsKey = (ws: string) => `user_alerts:${ws}`;
export const teamKey = (ws: string) => `team:${ws}`;
export const propsKey = (ws: string) => `campaign_props:${ws}`;

export const loadHome = async (sb: SupabaseClient, ws: string) => must(await sb.rpc("campaigns_home", { p_ws: ws })) as HomeRow[];
export const loadTasks = async (sb: SupabaseClient, ws: string, plan?: string) =>
  must(await sb.rpc("campaign_tasks_list", { p_ws: ws, ...(plan ? { p_plan: plan } : {}) })) as TaskRow[];
export async function loadPage(sb: SupabaseClient, ws: string, plan: string) {
  const r = must(await sb.rpc("campaign_page", { p_ws: ws, p_plan: plan })) as PageData | null;
  if (!r) throw new Error("Campaign not found.");
  return r;
}
export const loadTeam = async (sb: SupabaseClient, ws: string) =>
  (must(await sb.rpc("team", { p_ws: ws })) as (Teammate & { pending?: boolean })[]).filter((m) => !m.pending && m.user_id);
export const loadProps = async (sb: SupabaseClient, ws: string) =>
  must(await sb.from("campaign_props").select("id, name, kind, options, position").eq("workspace_id", ws).order("position")) as CampaignProp[];

/** The saved views for one place, made the first time anyone looks. */
export async function loadViews(sb: SupabaseClient, ws: string, scope: ViewScope, plan?: string) {
  const read = async () => {
    const base = sb.from("campaign_views").select("id, scope, plan_id, name, kind, config, position, ready").eq("workspace_id", ws).eq("scope", scope);
    return must(await (plan ? base.eq("plan_id", plan) : base.is("plan_id", null)).order("position")) as SavedView[];
  };
  const have = await read();
  if (have.length) return have;
  must(await sb.rpc("campaign_views_seed", { p_ws: ws, p_scope: scope, ...(plan ? { p_plan: plan } : {}) }));
  return read();
}
export const saveView = async (sb: SupabaseClient, id: string, patch: { name?: string; kind?: ViewKind; config?: ViewConfig }) =>
  must(await sb.from("campaign_views").update(patch).eq("id", id));
export const addView = async (sb: SupabaseClient, ws: string, scope: ViewScope, plan: string | null, v: { name: string; kind: ViewKind; config: ViewConfig; position: string }) =>
  must(await sb.from("campaign_views").insert({ workspace_id: ws, scope, plan_id: plan, ...v }).select("id").single()) as { id: string };
export const removeView = async (sb: SupabaseClient, id: string) => must(await sb.from("campaign_views").delete().eq("id", id));

export type TaskPatch = Partial<Pick<TaskRow, "text" | "status" | "assignee" | "starts_on" | "due" | "priority" | "labels" | "item_id" | "waits_on" | "rank" | "parent_id">> & { doc?: DocJson | null };
/** Saves a task. With `rev`, only when nobody saved since; returns the new rev, or conflict. */
export async function saveTask(sb: SupabaseClient, id: string, patch: TaskPatch, rev?: number): Promise<{ rev: number; conflict: boolean }> {
  const base = sb.from("campaign_tasks").update(patch).eq("id", id);
  const rows = must(await (rev === undefined ? base : base.eq("rev", rev)).select("rev")) as { rev: number }[];
  return rows[0] ? { rev: rows[0].rev, conflict: false } : { rev: rev ?? 0, conflict: true };
}
export async function addTask(sb: SupabaseClient, ws: string, plan: string, t: TaskPatch & { text: string }) {
  return must(await sb.from("campaign_tasks").insert({ workspace_id: ws, plan_id: plan, ...t }).select("id, rev").single()) as { id: string; rev: number };
}
export const removeTask = async (sb: SupabaseClient, id: string) => must(await sb.from("campaign_tasks").delete().eq("id", id));
export async function loadTaskDoc(sb: SupabaseClient, id: string) {
  return must(await sb.from("campaign_tasks").select("doc, rev").eq("id", id).maybeSingle()) as { doc: DocJson | null; rev: number } | null;
}

export async function savePlan(sb: SupabaseClient, id: string, patch: Record<string, unknown>, rev?: number): Promise<{ rev: number; conflict: boolean }> {
  const base = sb.from("campaign_plans").update(patch).eq("id", id);
  const rows = must(await (rev === undefined ? base : base.eq("rev", rev)).select("rev")) as { rev: number }[];
  return rows[0] ? { rev: rows[0].rev, conflict: false } : { rev: rev ?? 0, conflict: true };
}
export const starPlan = async (sb: SupabaseClient, plan: string, on: boolean) => must(await sb.rpc("campaign_star", { p_plan: plan, p_on: on }));
export async function newPlan(sb: SupabaseClient, ws: string, name: string, user: string) {
  return must(await sb.from("campaign_plans").insert({ workspace_id: ws, name, status: "planning", made_by: "person", created_by: user, owner_id: user }).select("id").single()) as { id: string };
}
export const saveTemplate = async (sb: SupabaseClient, plan: string, name: string) => must(await sb.rpc("campaign_template_save", { p_plan: plan, p_name: name })) as string;
export const fromTemplate = async (sb: SupabaseClient, tpl: string, start: string, name: string) => must(await sb.rpc("campaign_from_template", { p_template: tpl, p_start: start, p_name: name })) as string;
export const loadTemplates = async (sb: SupabaseClient, ws: string) =>
  must(await sb.from("campaign_plans").select("id, name, icon, starts_on, ends_on, goal, updated_at").eq("workspace_id", ws).eq("is_template", true).order("updated_at", { ascending: false })) as { id: string; name: string; icon: string; starts_on: string | null; ends_on: string | null; goal: string; updated_at: string }[];

export const approveItem = async (sb: SupabaseClient, item: string) => must(await sb.rpc("campaign_item_approve", { p_item: item }));
/** A piece's planned date. Its status, its words and who made it stay. */
export const setGoesOut = async (sb: SupabaseClient, item: string, at: string | null) => must(await sb.from("campaign_items").update({ goes_out: at, updated_at: new Date().toISOString() }).eq("id", item));
export const sendBack = async (sb: SupabaseClient, item: string, note: string) => must(await sb.rpc("campaign_item_send_back", { p_item: item, p_note: note }));
export const setApprover = async (sb: SupabaseClient, item: string, approver: string | null) => must(await sb.from("campaign_items").update({ approver }).eq("id", item));

const DOC_COLS = "id, plan_id, title, icon, doc, body, position, made_by, rev, updated_at";
export const loadDocs = async (sb: SupabaseClient, plan: string) =>
  must(await sb.from("campaign_docs").select("id, plan_id, title, icon, position, made_by, rev, updated_at").eq("plan_id", plan).order("position")) as Omit<CampaignDoc, "doc" | "body">[];
export async function loadDoc(sb: SupabaseClient, id: string) {
  const r = must(await sb.from("campaign_docs").select(DOC_COLS).eq("id", id).maybeSingle()) as CampaignDoc | null;
  if (!r) throw new Error("Doc not found.");
  return r;
}
export async function addDoc(sb: SupabaseClient, ws: string, plan: string, title: string, position: string, user: string) {
  return must(await sb.from("campaign_docs").insert({ workspace_id: ws, plan_id: plan, title, position, created_by: user }).select("id").single()) as { id: string };
}
export async function saveDoc(sb: SupabaseClient, id: string, patch: { title?: string; icon?: string; doc?: DocJson; body?: string }, rev?: number): Promise<{ rev: number; conflict: boolean }> {
  const base = sb.from("campaign_docs").update(patch).eq("id", id);
  const rows = must(await (rev === undefined ? base : base.eq("rev", rev)).select("rev")) as { rev: number }[];
  return rows[0] ? { rev: rows[0].rev, conflict: false } : { rev: rev ?? 0, conflict: true };
}
export const removeDoc = async (sb: SupabaseClient, id: string) => must(await sb.from("campaign_docs").delete().eq("id", id));

const COMMENT_COLS = "id, plan_id, target, target_id, block_id, parent_id, author, text, mentions, mentions_tia, resolved_at, created_at";
export const loadComments = async (sb: SupabaseClient, target: CommentTarget, id: string) =>
  must(await sb.from("campaign_comments").select(COMMENT_COLS).eq("target", target).eq("target_id", id).order("created_at")) as Comment[];
export async function addComment(sb: SupabaseClient, ws: string, plan: string, c: { target: CommentTarget; target_id: string; text: string; mentions: string[]; mentions_tia: boolean; parent_id?: string | null; block_id?: string }) {
  return must(await sb.from("campaign_comments").insert({ workspace_id: ws, plan_id: plan, ...c }).select(COMMENT_COLS).single()) as Comment;
}
export const resolveComment = async (sb: SupabaseClient, id: string, on: boolean) => must(await sb.from("campaign_comments").update({ resolved_at: on ? new Date().toISOString() : null }).eq("id", id));
export const removeComment = async (sb: SupabaseClient, id: string) => must(await sb.from("campaign_comments").delete().eq("id", id));

export const loadActivity = async (sb: SupabaseClient, ws: string, plan: string, task?: string) =>
  must(await sb.rpc("campaign_activity_list", { p_ws: ws, p_plan: plan, ...(task ? { p_task: task } : {}) })) as import("./shape").Activity[];

export const loadAlerts = async (sb: SupabaseClient, ws: string) => (must(await sb.rpc("alerts_list", { p_ws: ws })) as { unread: number; alerts: Alert[] } | null) ?? { unread: 0, alerts: [] };
export const readAlerts = async (sb: SupabaseClient, ws: string, ids?: string[]) => must(await sb.rpc("alerts_read", { p_ws: ws, ...(ids ? { p_ids: ids } : {}) }));
