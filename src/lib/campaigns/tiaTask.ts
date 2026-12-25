import "server-only";
// Tia doing a task a teammate gave her (docs/campaigns-notion-plan.md N5). The campaign_task_tia job on claritia-intel
// asks the app to run this (src/app/api/campaigns/tasks/run): the agent and its tools live here. She takes the task
// (To do → Doing), does it with her tools, then hands it to review with a note, or marks it blocked and says why.
// Nothing sends: she runs as a member, so a send, schedule or publish is refused. Each model call goes through the step
// cache, so a retry of the same run replays and never pays twice.

import type { SupabaseClient } from "@supabase/supabase-js";
import { agentTurn, type AgentDeps, type Made } from "../agent/agent.ts";
import { memoryLines } from "../agent/campaignTools.ts";
import { catalogText } from "../agent/skills/format.ts";
import { SYSTEM_SKILLS } from "../agent/skills/system.ts";
import { suiteConnected, type SuiteApp } from "../agent/suite.ts";
import { agentTools } from "../agent/tools.ts";
import { OutOfCredits } from "../ai/cache.ts";
import { CHAT_MODEL, type Model } from "../ai/chatModel.ts";
import { claudeChat } from "../forms/claude.ts";
import { businessContext } from "../business/server.ts";
import { dbError } from "../errors.ts";
import { addComment, findItem, getTask, listComments, listTasks, type TaskRec } from "./server.ts";
import { docToText, tiaOutcome, tiaTaskPrompt, TIA_NOTE_MAX, type TiaOutcome } from "./project.ts";
import type { DocJson } from "./shape.ts";

export type TiaRun = { outcome: "review" | "blocked" | "skipped"; note?: string };
const MADE_SHOWN = 6;
/** What a run made, kept on the task for the email about it (alertMail.ts). */
const MADE_KEPT = 20;
const NAME_CHARS = 200;
const COMMENT_CHARS = 400;
const DAY_CHARS = 10;

/**
 * Take the task: To do → Doing, only while it's still Tia's. A retry of the run that took it (`resume`) finds it in
 * Doing and goes on; another run (a job for a later change) finds it taken and stops.
 */
async function claim(db: SupabaseClient, ws: string, t: TaskRec, resume: boolean): Promise<boolean> {
  if (t.assignee !== "tia") return false;
  if (t.status === "doing") return resume;
  if (t.status !== "todo") return false;
  const { data, error } = await db.from("campaign_tasks").update({ status: "doing" }).eq("id", t.id).eq("workspace_id", ws).eq("assignee", "tia").eq("status", "todo").select("id");
  if (error) throw dbError(error);
  return (data ?? []).length > 0;
}

/** Hand the task on, only if it's still Tia's and in Doing (a person may have taken it back meanwhile). */
async function finish(db: SupabaseClient, ws: string, t: TaskRec, o: TiaOutcome, owner: string | null, made: Made[] = []): Promise<boolean> {
  const { data, error } = await db
    .from("campaign_tasks")
    .update({ status: o.status, tia_note: o.note.slice(0, TIA_NOTE_MAX), tia_made: made.slice(0, MADE_KEPT).map((m) => ({ kind: m.kind, name: m.name.slice(0, NAME_CHARS), href: m.href })) })
    .eq("id", t.id)
    .eq("workspace_id", ws)
    .eq("assignee", "tia")
    .eq("status", "doing")
    .select("id");
  if (error) throw dbError(error);
  if (!(data ?? []).length) return false;
  await addComment(db, ws, { plan: t.plan_id, target: "task", target_id: t.id, text: o.note, mentions: o.status === "blocked" && owner ? [owner] : [] }).catch(() => undefined);
  return true;
}

/** Who Tia acts for: the campaign's owner, its maker, or the workspace's first owner. */
async function actingFor(db: SupabaseClient, ws: string, plan: { owner_id: string | null; created_by: string | null }): Promise<string | null> {
  if (plan.owner_id ?? plan.created_by) return plan.owner_id ?? plan.created_by;
  const { data } = await db.from("workspace_members").select("user_id").eq("workspace_id", ws).eq("role", "owner").order("created_at").limit(1).maybeSingle();
  return (data as { user_id: string } | null)?.user_id ?? null;
}

const madeLine = (made: Made[]) => (made.length ? `\nMade: ${made.slice(0, MADE_SHOWN).map((m) => (m.name.startsWith(m.kind) ? m.name : `${m.kind} ${m.name}`)).join(", ")}` : "");

/** `resume`: this is a retry of a run that may already have taken the task. */
export type TiaDeps = { model?: Model | null; modelId?: string; tools?: AgentDeps["tools"]; today?: string; resume?: boolean };

/** Run Tia on one task. Throws when the model or the database fails, so the job tries again. */
export async function runTiaTask(db: SupabaseClient, ws: string, taskId: string, deps: TiaDeps = {}): Promise<TiaRun> {
  const task = await getTask(db, ws, taskId);
  if (!(await claim(db, ws, task, deps.resume === true))) return { outcome: "skipped" };
  const { data: planRow, error } = await db.from("campaign_plans").select("id, name, goal, starts_on, ends_on, brief, owner_id, created_by").eq("id", task.plan_id).eq("workspace_id", ws).single();
  if (error) throw dbError(error);
  const plan = planRow as { id: string; name: string; goal: string; starts_on: string | null; ends_on: string | null; brief: string; owner_id: string | null; created_by: string | null };
  const owner = await actingFor(db, ws, plan);
  const model = deps.model === undefined ? claudeChat(deps.modelId ?? CHAT_MODEL) : deps.model;
  if (!model || !owner) {
    const o: TiaOutcome = { status: "blocked", note: model ? "No one owns this workspace, so I can't act for anyone." : "The AI isn't set up on this server." };
    await finish(db, ws, task, o, owner);
    return { outcome: "blocked", note: o.note };
  }

  const [tasks, comments, docRow, piece] = await Promise.all([
    listTasks(db, ws, plan.id),
    listComments(db, ws, "task", task.id),
    db.from("campaign_tasks").select("doc").eq("id", task.id).maybeSingle(),
    task.item_id ? findItem(db, ws, task.item_id).catch(() => null) : Promise.resolve(null),
  ]);
  const today = deps.today ?? new Date().toISOString().slice(0, DAY_CHARS);
  const prompt = tiaTaskPrompt(
    { id: plan.id, name: plan.name, goal: plan.goal, starts_on: plan.starts_on, ends_on: plan.ends_on, brief: plan.brief, tasks: tasks.filter((t) => t.id !== task.id).map((t) => ({ text: t.text, status: t.status, assignee: t.assignee })) },
    {
      text: task.text,
      due: task.due,
      priority: task.priority,
      labels: task.labels,
      description: docToText((docRow.data as { doc: DocJson | null } | null)?.doc ?? null),
      piece: piece ? { kind: piece.kind, title: piece.title, id: piece.id } : null,
      comments: comments.map((c) => `- ${c.author ? "Team member" : "Tia"}: ${c.text.slice(0, COMMENT_CHARS)}`),
    },
    today,
  );
  const ctx = { sb: db, keyId: "", workspaceId: ws, userId: owner, campaignId: plan.id };
  const connected = await suiteConnected(db, ws).catch(() => [] as SuiteApp[]);
  const [notes, business] = await Promise.all([memoryLines(ctx), businessContext(db, ws)]);
  const extra = [
    business,
    notes ? `What you remember about this team:\n${notes}` : "",
    "Campaigns have no blog posts or SEO: never plan, write or offer them.",
    `This run is a task on the campaign ${plan.name} (${plan.id}). No one is chatting: don't ask questions, do the work or say you're blocked.`,
  ]
    .filter(Boolean)
    .join("\n\n");
  // A member's role: a tool that sends, schedules or publishes is refused, never run.
  const agent: AgentDeps = { model, modelId: deps.modelId ?? CHAT_MODEL, rpc: (fn, args) => db.rpc(fn, args), ctx, role: "member", tools: deps.tools ?? agentTools(connected), shared: catalogText(SYSTEM_SKILLS, connected), extra };
  let outcome: TiaOutcome;
  let made: Made[] = [];
  try {
    const out = await agentTurn(agent, { message: prompt, history: [] });
    const o = tiaOutcome(out.reply);
    made = out.made;
    outcome = { ...o, note: `${o.note}${madeLine(out.made)}` };
  } catch (e) {
    if (!(e instanceof OutOfCredits)) throw e;
    outcome = { status: "blocked", note: e.message };
  }
  await finish(db, ws, task, outcome, owner, made);
  return { outcome: outcome.status, note: outcome.note };
}
