"use client";

// Tasks as rows of the database kit (docs/campaigns-notion-plan.md N3 to N5): the columns every task view shares,
// and the changes a view makes: a cell, a drag between places and groups, a new task. Each change shows at once and
// saves in turn with the rev it read; if someone saved first, the list reloads with their change.

import type { Session, SupabaseClient } from "@supabase/supabase-js";
import { rankBetween } from "@/lib/rank";
import { addTask, type TaskPatch } from "@/lib/campaigns/client";
import { writeTask } from "@/lib/campaigns/taskWrites";
import { cache } from "@/lib/queryCache";
import { KIND_LABEL, PRIORITIES, PRIORITY_LABEL, TASK_STATUSES, TASK_STATUS_LABEL, type Priority, type TaskRow, type TaskStatus, type Teammate } from "@/lib/campaigns/shape";
import type { Column, Option, Person } from "../db/types";
import { toast } from "../Toaster";
import { errorText, postJson, type Query, type Tone } from "../ui";
import { shortName } from "./Thread";

export const TASK_TONE: Record<TaskStatus, Tone> = { todo: "gray", doing: "sky", review: "violet", blocked: "red", done: "green" };
const PRIORITY_TONE: Record<Priority, Tone> = { "": "gray", low: "gray", high: "amber", urgent: "red" };
export const statusOptions: Option[] = TASK_STATUSES.map((s) => ({ value: s, label: TASK_STATUS_LABEL[s], tone: TASK_TONE[s] }));
const priorityOptions: Option[] = PRIORITIES.map((p) => ({ value: p, label: PRIORITY_LABEL[p], tone: PRIORITY_TONE[p] }));

/** Tia first, then the team by name. */
export const peopleOf = (team: Teammate[]): Person[] => [{ id: "tia", label: "Tia", tia: true }, ...team.map((m) => ({ id: m.user_id, label: shortName(m.email), photo: m.photo }))];

type Set = (row: TaskRow, patch: TaskPatch) => void;
const str = (v: unknown) => (typeof v === "string" && v ? v : null);

export function taskColumns({ team, set, campaign, openCampaign }: { team: Teammate[]; set: Set; campaign?: boolean; openCampaign?: (row: TaskRow) => void }): Column<TaskRow>[] {
  const cols: (Column<TaskRow> | null)[] = [
    { key: "text", label: "Task", kind: "title", get: (r) => r.text, set: (r, v) => typeof v === "string" && v.trim() && set(r, { text: v.trim() }) },
    { key: "status", label: "Status", kind: "status", options: statusOptions, get: (r) => r.status, set: (r, v) => set(r, { status: v as TaskStatus }) },
    { key: "assignee", label: "Assignee", kind: "person", people: peopleOf(team), get: (r) => r.assignee || null, set: (r, v) => set(r, { assignee: str(v) ?? "" }) },
    campaign
      ? {
          key: "campaign",
          label: "Campaign",
          kind: "text",
          get: (r) => r.plan_name,
          render: (r) => (
            <button type="button" onClick={(e) => { e.stopPropagation(); openCampaign?.(r); }} className="rounded-sm text-left text-body hover:underline focus-visible:shadow-focus">
              {r.plan_name}
            </button>
          ),
        }
      : null,
    { key: "due", label: "Due", kind: "dates", get: (r) => r.starts_on ?? r.due, getEnd: (r) => r.due, set: (r, v) => set(r, { due: str(v) }) },
    { key: "priority", label: "Priority", kind: "select", options: priorityOptions, get: (r) => r.priority, set: (r, v) => set(r, { priority: (str(v) ?? "") as Priority }) },
    { key: "labels", label: "Labels", kind: "multi", get: (r) => r.labels, set: (r, v) => set(r, { labels: Array.isArray(v) ? v : [] }) },
    { key: "piece", label: "Piece", kind: "text", filterable: false, get: (r) => r.item_title, render: (r) => (r.item_title ? <span className="text-body">{`${r.item_kind ? `${KIND_LABEL[r.item_kind]}: ` : ""}${r.item_title}`}</span> : null) },
  ];
  return cols.filter((c): c is Column<TaskRow> => !!c);
}

/** Changes to the list of tasks under `key`: shown at once, saved in turn with the rev each row is at. */
export function taskActions({ sb, session, ws, key, q, reloadAll }: { sb: SupabaseClient; session: Session; ws: string; key: string; q: Query<TaskRow[]>; reloadAll?: () => void }) {
  const rows = () => cache.get<TaskRow[]>(key).data ?? [];
  const askTia = async (id: string) => {
    try {
      await postJson(session, "/api/campaigns/tasks", { workspaceId: ws, taskId: id });
      toast("Tia is working");
    } catch (e) {
      toast(errorText(e));
    }
  };
  const set: Set = (row, patch) => {
    q.set(rows().map((r) => (r.id === row.id ? { ...r, ...patch } : r)) as TaskRow[]);
    const save = async () => {
      try {
        const r = await writeTask(sb, ws, row.id, patch, () => rows().find((t) => t.id === row.id)?.rev ?? row.rev);
        if (r.conflict) toast("Another user updated this task. Showing the latest version.");
        if (r.conflict || patch.status || patch.assignee !== undefined) q.reload();
        reloadAll?.();
        // Hers now, or back to her after she was stuck or done: either way she starts on it.
        const given = patch.assignee === "tia" && row.assignee !== "tia" && (patch.status ?? row.status) !== "done";
        const again = patch.status === "todo" && row.status !== "todo" && (patch.assignee ?? row.assignee) === "tia";
        if (given || again) await askTia(row.id);
      } catch (e) {
        toast(errorText(e));
        q.reload();
      }
    };
    void save();
  };
  /** A drag: lands before `before` in its group; grouped by status, the group is the new status. */
  const move = (row: TaskRow, to: { before: string | null; group: string | null }, groupBy?: string) => {
    const list = rows().filter((r) => r.id !== row.id && r.plan_id === row.plan_id).sort((a, b) => (a.rank < b.rank ? -1 : 1));
    const at = to.before ? list.findIndex((r) => r.id === to.before) : list.length;
    const prev = at > 0 ? list[at - 1]!.rank : null;
    const next = at >= 0 && at < list.length ? list[at]!.rank : null;
    // Tasks made with no rank all share the default one: then the new rank only has to come after the one before.
    const rank = prev !== null && next !== null && prev >= next ? rankBetween(prev, null) : rankBetween(prev, next);
    const patch: TaskPatch = { rank };
    if (groupBy === "status" && to.group && to.group !== row.status) patch.status = to.group as TaskStatus;
    if (groupBy === "assignee" && to.group !== null && to.group !== row.assignee) patch.assignee = to.group;
    if (groupBy === "priority" && to.group !== null && to.group !== row.priority) patch.priority = to.group as Priority;
    set(row, patch);
  };
  const add = async (plan: string, text: string, extra: TaskPatch = {}) => {
    try {
      const last = rows().filter((r) => r.plan_id === plan).reduce<string | null>((m, r) => (m === null || r.rank > m ? r.rank : m), null);
      await addTask(sb, ws, plan, { text, rank: rankBetween(last, null), ...extra });
      q.reload();
      reloadAll?.();
    } catch (e) {
      toast(errorText(e));
    }
  };
  return { set, move, add, askTia };
}
