import "server-only";
// Tia's campaign tools (docs/tia-campaigns-plan.md Part 1): the campaign and its pieces and tasks, her memory, her
// skills, and the social posts (Capybaroar) and blog posts (Arrowsterr) she writes into the team's own apps. Each
// tool that makes or changes something returns `data.made`, which the chat shows as links under Tia's reply.

import type { ApiCaller } from "../apiAuth.ts";
import { ToolError, type Tool } from "../mcpProtocol.ts";
import { PIECE_ARG, pieceOf } from "../campaigns/pieceLink.ts";
import { approvalOf, mustBeApproved } from "../social/approval.ts";
import {
  addComment,
  addDoc,
  addItem,
  addNote,
  addTask,
  changeTask,
  createPlan,
  findItem,
  findPlan,
  getDoc,
  getPlan,
  listDocs,
  listNotes,
  listPlans,
  listTasks,
  listTemplates,
  moveTask,
  removeItem,
  removeNote,
  saveDoc,
  saveView,
  startFromTemplate,
  teamOf,
  updateItem,
  updatePlan,
  updateTask,
  type TaskRec,
} from "../campaigns/server.ts";
import {
  cleanNoteText,
  KIND_LABEL,
  NOTE_KINDS,
  PLAN_STATUSES,
  PRIORITIES,
  NEW_ITEM_KINDS,
  ITEM_STATUSES,
  TASK_STATUSES,
  TASK_STATUS_LABEL,
  VIEW_KINDS,
  type DocJson,
  type Item,
  type NoteKind,
  type Plan,
  type TaskRow,
  type ViewConfig,
  type ViewScope,
} from "../campaigns/shape.ts";
import { appendToDoc, docToText, textToDoc } from "../campaigns/project.ts";
import { dbError } from "../errors.ts";
import { UserError } from "../errors.ts";
import { sayTime } from "../teamTime.ts";
import { SKILL_FILE } from "./skills/format.ts";
import { systemSkill } from "./skills/system.ts";
import { suiteCall, suiteKey, SUITE_CONNECT, SUITE_LABEL, type SuiteApp, type SuiteResult } from "./suite.ts";

export type Made = { verb: "Made" | "Changed" | "Saved"; kind: string; name: string; href: string };
const planHref = (p: Pick<Plan, "id">) => `/campaigns/${p.id}`;
const itemHref = (i: Pick<Item, "id" | "plan_id">) => `/campaigns/${i.plan_id}/piece/${i.id}`;
const madeItem = (verb: Made["verb"], i: Item): Made => ({ verb, kind: KIND_LABEL[i.kind], name: i.title, href: itemHref(i) });
const taskHref = (t: Pick<TaskRec, "id" | "plan_id">) => `/campaigns/${t.plan_id}/task/${t.id}`;
const madeTask = (verb: Made["verb"], t: Pick<TaskRec, "id" | "plan_id" | "text">): Made => ({ verb, kind: "Task", name: t.text, href: taskHref(t) });
const DAY_MS = 86_400_000;
const WEEK = 7;
const DEFAULT_DAYS = 30;
const QUARTER = 90;
const RESULT_DAYS = [WEEK, DEFAULT_DAYS, QUARTER];
const WS_PREFIX = 8;
const BASE36 = 36;
const LIST_LINES = 40;

const args = (a: Record<string, unknown>) => a;
const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/** Runs a tool's body and turns our plain lines into tool errors the model can read. */
const guard = async <T>(f: () => Promise<T>): Promise<T> => {
  try {
    return await f();
  } catch (e) {
    if (e instanceof UserError) throw new ToolError(e.message);
    throw e;
  }
};

const planLine = (p: { name: string; status: string; starts_on: string | null; ends_on: string | null; goal: string; goal_count: number | null; tag: string; id: string }) =>
  `${p.name} (${p.status}${p.starts_on ? `, ${p.starts_on} to ${p.ends_on ?? "?"}` : ""}${p.goal ? `, goal: ${p.goal}${p.goal_count ? ` ${p.goal_count}` : ""}` : ""}, tag ${p.tag || "none"}) ${p.id}`;
const itemLine = (i: Item, zone = "UTC") => `- ${KIND_LABEL[i.kind]}: ${i.title} [${i.status}${i.goes_out ? `, ${sayTime(i.goes_out, zone)}` : ""}${i.channel ? `, ${i.channel}` : ""}${i.app !== "claritia" ? `, in ${SUITE_LABEL[i.app as SuiteApp]}` : ""}${i.made_by === "person" ? ", changed by a person" : ""}] ${i.id}`;

// Campaigns as projects (docs/campaigns-notion-plan.md N6): tasks with owners, dates and statuses, comments, docs,
// views and templates. Tia's changes carry no signed-in user, so the activity shows them as hers.

const TASK_LINES = 80;
const DOC_CHARS = 20_000;
const BRIEF_MAX = 20_000;
const taskProps = {
  text: { type: "string", description: "What the task is, short." },
  status: { type: "string", enum: [...TASK_STATUSES] },
  assignee: { type: "string", description: "tia (you), a teammate's email, or none." },
  due: { type: "string", description: "YYYY-MM-DD" },
  starts_on: { type: "string", description: "YYYY-MM-DD" },
  priority: { type: "string", enum: PRIORITIES.filter(Boolean), description: "Leave out for none." },
  labels: { type: "array", items: { type: "string" } },
  piece: { type: "string", description: "The id of the piece it's for, from get_campaign." },
  waits_on: { type: "array", items: { type: "string" }, description: "Ids of tasks in the same campaign that must be done first." },
};

/** "ana@acme.com" for a teammate's id, "you" for Tia, "nobody" for none. */
const whoLine = (assignee: string, team: Map<string, string>) => {
  if (assignee === "tia") return "you";
  return assignee ? (team.get(assignee) ?? "a teammate") : "nobody";
};
const taskLine = (t: TaskRow, team: Map<string, string>, withPlan: boolean) =>
  `- [${TASK_STATUS_LABEL[t.status]}] ${t.text} · ${whoLine(t.assignee, team)}${t.due ? ` · due ${t.due}` : ""}${t.priority ? ` · ${t.priority}` : ""}${t.labels.length ? ` · ${t.labels.join(", ")}` : ""}${t.waits_on.length ? ` · waits on ${t.waits_on.length}` : ""}${withPlan ? ` · ${t.plan_name}` : ""}${t.tia_note ? ` · note: ${t.tia_note.slice(0, 120)}` : ""} ${t.id} rev ${t.rev}`;

/** A task in get_campaign: "- [To do] Write the invite (you), due 2027-01-05 <id>". */
const getTaskLine = (t: TaskRec) => `- [${TASK_STATUS_LABEL[t.status]}] ${t.text}${t.assignee === "tia" ? " (you)" : ""}${t.who ? ` (${t.who})` : ""}${t.due ? `, due ${t.due}` : ""} ${t.id}`;

const conflictLine = "Someone changed this task since you read it. Call list_tasks, then try again with the new rev.";
const COMMENT_ON = { campaign: "plan", task: "task", piece: "item", doc: "doc" } as const;
const VIEW_WHERE: Record<string, ViewScope> = { home: "home", tasks: "tasks", campaign_tasks: "plan_tasks", campaign_pieces: "plan_items" };

/** Save the brief's document and its plain-text copy; with `rev`, only if nobody saved since (false when someone did). */
async function saveBrief(ctx: ApiCaller, planId: string, doc: DocJson, rev?: number): Promise<boolean> {
  const brief = docToText(doc).slice(0, BRIEF_MAX);
  const base = ctx.sb.from("campaign_plans").update({ doc, brief }).eq("id", planId).eq("workspace_id", ctx.workspaceId);
  const { data, error } = await (rev === undefined ? base : base.eq("rev", rev)).select("id");
  if (error) throw dbError(error);
  return (data ?? []).length > 0;
}
async function briefDoc(ctx: ApiCaller, planId: string): Promise<{ doc: DocJson | null; rev: number }> {
  const { data, error } = await ctx.sb.from("campaign_plans").select("doc, rev").eq("id", planId).eq("workspace_id", ctx.workspaceId).maybeSingle();
  if (error) throw dbError(error);
  const r = data as { doc: DocJson | null; rev: number } | null;
  return { doc: r?.doc ?? null, rev: r?.rev ?? 0 };
}

const projectTools: Tool<ApiCaller>[] = [
  {
    name: "list_tasks",
    title: "List tasks",
    description: "Tasks of one campaign, or of every campaign, with status, owner, dates, priority, labels, your notes, ids and rev. Filter by assignee (tia, an email) or status.",
    inputSchema: {
      type: "object",
      properties: { campaign: { type: "string", description: "Leave out for every campaign." }, assignee: { type: "string" }, status: { type: "string", enum: [...TASK_STATUSES] } },
    },
    readOnly: true,
    run: (ctx, a) =>
      guard(async () => {
        const plan = text(a.campaign) ? await findPlan(ctx.sb, ctx.workspaceId, a.campaign) : null;
        const [rows, people] = await Promise.all([listTasks(ctx.sb, ctx.workspaceId, plan?.id), teamOf(ctx.sb, ctx.workspaceId)]);
        const team = new Map(people.map((m) => [m.id, m.email]));
        const who = text(a.assignee).toLowerCase();
        const byEmail = people.find((m) => m.email.toLowerCase() === who)?.id;
        const picked = rows.filter((t) => (!who || t.assignee === (byEmail ?? who)) && (!text(a.status) || t.status === text(a.status)));
        if (!picked.length) return { text: "No tasks match.", data: { tasks: [] } };
        return { text: picked.slice(0, TASK_LINES).map((t) => taskLine(t, team, !plan)).join("\n"), data: { tasks: picked } };
      }),
  },
  {
    name: "add_task",
    title: "Add a task",
    description: "Add a task to a campaign with its owner (tia for one you'll do, or a teammate's email), dates, priority, labels, the piece it's for and what it waits on. A task you give yourself runs on its own. Read the project skill first.",
    inputSchema: { type: "object", properties: { campaign: { type: "string" }, ...taskProps, parent: { type: "string", description: "The id of the task this is a subtask of." } }, required: ["campaign", "text"] },
    run: (ctx, a) =>
      guard(async () => {
        const p = await findPlan(ctx.sb, ctx.workspaceId, a.campaign);
        const t = await addTask(ctx.sb, ctx.workspaceId, p.id, { ...args(a), item_id: a.piece, parent_id: a.parent }, "tia");
        return { text: `Added task: ${t.text} (${TASK_STATUS_LABEL[t.status]}). ${t.id}`, data: { task: t, made: [madeTask("Made", t)] } };
      }),
  },
  {
    name: "change_task",
    title: "Change a task",
    description: "Change a task's text, status, owner, dates, priority, labels, piece or what it waits on. Send only what changes, with the rev from list_tasks. Never mark a teammate's task done: move it to review.",
    inputSchema: { type: "object", properties: { task: { type: "string" }, rev: { type: "number" }, ...taskProps, note: { type: "string", description: "Your short note on the task for the team." } }, required: ["task"] },
    run: (ctx, a) =>
      guard(async () => {
        const { task, rev, piece, note, ...rest } = a;
        const input = { ...rest, ...(piece !== undefined ? { item_id: piece } : {}), ...(note !== undefined ? { tia_note: note } : {}) };
        const r = await changeTask(ctx.sb, ctx.workspaceId, task, input, typeof rev === "number" ? rev : undefined, "tia");
        if (r.conflict) throw new ToolError(conflictLine);
        return { text: `Changed ${r.row.text} (${TASK_STATUS_LABEL[r.row.status]}, rev ${r.row.rev}).`, data: { task: r.row, made: [madeTask("Changed", r.row)] } };
      }),
  },
  {
    name: "move_task",
    title: "Move a task",
    description: "Move a task to another status (todo, doing, review, blocked, done) and/or another place in its list: after or before another task's id, or to the top.",
    inputSchema: {
      type: "object",
      properties: { task: { type: "string" }, status: { type: "string", enum: [...TASK_STATUSES] }, after: { type: "string" }, before: { type: "string" }, top: { type: "boolean" }, rev: { type: "number" } },
      required: ["task"],
    },
    run: (ctx, a) =>
      guard(async () => {
        const place = { status: a.status, after: text(a.after) || null, before: text(a.before) || null, ...(a.top === true ? { top: true } : {}) };
        const r = await moveTask(ctx.sb, ctx.workspaceId, a.task, place, typeof a.rev === "number" ? a.rev : undefined, "tia");
        if (r.conflict) throw new ToolError(conflictLine);
        return { text: `Moved ${r.row.text} (${TASK_STATUS_LABEL[r.row.status]}).`, data: { task: r.row, made: [madeTask("Changed", r.row)] } };
      }),
  },
  {
    name: "check_task",
    title: "Tick a task",
    description: "Mark a task done or not done: a short form of move_task. Only for your own tasks or ones with no owner.",
    inputSchema: { type: "object", properties: { task: { type: "string" }, done: { type: "boolean" } }, required: ["task", "done"] },
    run: (ctx, a) =>
      guard(async () => {
        const t = await updateTask(ctx.sb, ctx.workspaceId, a.task, { status: a.done === true ? "done" : "todo" }, "tia");
        return { text: `${t.text}: ${t.status === "done" ? "done" : "not done"}.`, data: { made: [madeTask("Changed", t)] } };
      }),
  },
  {
    name: "comment",
    title: "Comment",
    description: "Comment on a campaign, a task, a piece or a doc. Mention teammates by email to alert them.",
    inputSchema: {
      type: "object",
      properties: {
        campaign: { type: "string" },
        on: { type: "string", enum: Object.keys(COMMENT_ON) },
        id: { type: "string", description: "The task's, piece's or doc's id. Not needed for the campaign." },
        text: { type: "string" },
        mention: { type: "array", items: { type: "string" }, description: "Teammates' emails." },
      },
      required: ["campaign", "on", "text"],
    },
    run: (ctx, a) =>
      guard(async () => {
        const p = await findPlan(ctx.sb, ctx.workspaceId, a.campaign);
        const on = COMMENT_ON[text(a.on) as keyof typeof COMMENT_ON];
        const c = await addComment(ctx.sb, ctx.workspaceId, { plan: p.id, target: on, target_id: a.id, text: a.text, mentions: a.mention });
        return { text: `Commented${c.mentions.length ? ` and alerted ${c.mentions.length}` : ""}. ${c.id}` };
      }),
  },
  {
    name: "read_doc",
    title: "Read a doc",
    description: "Read a campaign's brief (leave doc out) or one of its docs, as plain text. Without doc it also lists the campaign's docs.",
    inputSchema: { type: "object", properties: { campaign: { type: "string" }, doc: { type: "string", description: "The doc's id or title." } }, required: ["campaign"] },
    readOnly: true,
    run: (ctx, a) =>
      guard(async () => {
        const p = await findPlan(ctx.sb, ctx.workspaceId, a.campaign);
        if (text(a.doc)) {
          const d = await getDoc(ctx.sb, ctx.workspaceId, a.doc, p.id);
          const body = (d.body || docToText(d.doc)).slice(0, DOC_CHARS);
          return { text: `${d.title} (rev ${d.rev}) ${d.id}\n\n${body || "(empty)"}`, data: { doc: { id: d.id, title: d.title, rev: d.rev, text: body } } };
        }
        const [b, docs] = await Promise.all([briefDoc(ctx, p.id), listDocs(ctx.sb, ctx.workspaceId, p.id)]);
        const brief = (b.doc ? docToText(b.doc) : p.brief).slice(0, DOC_CHARS);
        const list = docs.length ? `\n\nDocs:\n${docs.map((d) => `- ${d.title} ${d.id}`).join("\n")}` : "\n\nNo docs yet.";
        return { text: `Brief of ${p.name} (rev ${b.rev}):\n${brief || "(empty)"}${list}`, data: { brief, rev: b.rev, docs } };
      }),
  },
  {
    name: "edit_doc",
    title: "Edit a doc",
    description: "Change a campaign's brief (leave doc out) or one of its docs: replace its text, or append to the end. Plain lines; each line becomes a paragraph. Pass rev from read_doc.",
    inputSchema: {
      type: "object",
      properties: {
        campaign: { type: "string" },
        doc: { type: "string" },
        mode: { type: "string", enum: ["replace", "append"] },
        text: { type: "string" },
        title: { type: "string", description: "A new title for a doc." },
        rev: { type: "number" },
      },
      required: ["campaign", "mode"],
    },
    run: (ctx, a) =>
      guard(async () => {
        const p = await findPlan(ctx.sb, ctx.workspaceId, a.campaign);
        const words = typeof a.text === "string" ? a.text : "";
        const append = text(a.mode) === "append";
        if (!text(a.doc)) {
          if (!words.trim()) throw new ToolError("Pass text: the brief's words.");
          const now = await briefDoc(ctx, p.id);
          const doc = append ? appendToDoc(now.doc, words) : textToDoc(words);
          // An append is checked against the rev it just read, so a person's save in between isn't lost.
          const readRev = append ? now.rev : undefined;
          const rev = typeof a.rev === "number" ? a.rev : readRev;
          if (!(await saveBrief(ctx, p.id, doc, rev))) throw new ToolError("Someone changed the brief since you read it. Call read_doc, then try again.");
          return { text: `${append ? "Added to" : "Rewrote"} the brief of ${p.name}.`, data: { made: [{ verb: "Changed", kind: "Brief", name: p.name, href: planHref(p) }] } };
        }
        const d = await getDoc(ctx.sb, ctx.workspaceId, a.doc, p.id);
        const content = words.trim() ? { doc: append ? appendToDoc(d.doc, words) : textToDoc(words) } : {};
        const r = await saveDoc(ctx.sb, ctx.workspaceId, d.id, { ...content, title: a.title }, typeof a.rev === "number" ? a.rev : undefined);
        if (r.conflict) throw new ToolError("Someone changed this doc since you read it. Call read_doc, then try again.");
        return { text: `Saved ${r.row.title} (rev ${r.row.rev}).`, data: { made: [{ verb: "Changed", kind: "Doc", name: r.row.title, href: `/campaigns/${p.id}/doc/${r.row.id}` }] } };
      }),
  },
  {
    name: "add_doc",
    title: "Add a doc",
    description: "Add a doc inside a campaign (notes, a speaker brief, copy notes) with a title and plain text.",
    inputSchema: { type: "object", properties: { campaign: { type: "string" }, title: { type: "string" }, text: { type: "string" } }, required: ["campaign", "title"] },
    run: (ctx, a) =>
      guard(async () => {
        const p = await findPlan(ctx.sb, ctx.workspaceId, a.campaign);
        const d = await addDoc(ctx.sb, ctx.workspaceId, p.id, { title: a.title, text: a.text }, "tia");
        return { text: `Added doc ${d.title}. ${d.id}`, data: { doc: { id: d.id, title: d.title }, made: [{ verb: "Made", kind: "Doc", name: d.title, href: `/campaigns/${p.id}/doc/${d.id}` }] } };
      }),
  },
  {
    name: "save_view",
    title: "Save a view",
    description: "Save a view for the team: on the campaigns home, all tasks, or one campaign's tasks or pieces. A table, board, timeline or calendar with filters ({field, op, value}), sort ({field, dir}) and group. Pass view to change one.",
    inputSchema: {
      type: "object",
      properties: {
        where: { type: "string", enum: Object.keys(VIEW_WHERE) },
        campaign: { type: "string", description: "For campaign_tasks and campaign_pieces." },
        view: { type: "string", description: "A view's id, to change it." },
        name: { type: "string" },
        kind: { type: "string", enum: [...VIEW_KINDS] },
        group: { type: "string", description: "Like status, assignee or campaign." },
        filters: { type: "array", items: { type: "object" } },
        sort: { type: "array", items: { type: "object" } },
      },
    },
    run: (ctx, a) =>
      guard(async () => {
        const scope = VIEW_WHERE[text(a.where)];
        const plan = scope === "plan_tasks" || scope === "plan_items" ? (await findPlan(ctx.sb, ctx.workspaceId, a.campaign)).id : null;
        const given = a.group !== undefined || a.filters !== undefined || a.sort !== undefined;
        const config = { ...(text(a.group) ? { group: text(a.group) } : {}), ...(Array.isArray(a.filters) ? { filters: a.filters } : {}), ...(Array.isArray(a.sort) ? { sort: a.sort } : {}) } as ViewConfig;
        const v = await saveView(ctx.sb, ctx.workspaceId, { id: a.view, scope, plan_id: plan, name: a.name, kind: a.kind, ...(given ? { config } : {}) });
        return { text: `Saved the view ${v.name} (${v.kind}). ${v.id}`, data: { view: v } };
      }),
  },
  {
    name: "start_from_template",
    title: "Start from a template",
    description: "Start a new campaign from a saved template, with its tasks, pieces and docs laid out from a start date. Your own tasks on it start by themselves: don't do them here too. Leave template out to list them.",
    inputSchema: { type: "object", properties: { template: { type: "string" }, starts_on: { type: "string", description: "YYYY-MM-DD" }, name: { type: "string" } } },
    run: (ctx, a) =>
      guard(async () => {
        if (!text(a.template)) {
          const ts = await listTemplates(ctx.sb, ctx.workspaceId);
          if (!ts.length) return { text: "No templates yet. A person saves one from a campaign's menu." };
          return { text: ts.map((t) => `- ${t.name}${t.goal ? ` (goal: ${t.goal})` : ""} ${t.id}`).join("\n") };
        }
        const id = await startFromTemplate(ctx.sb, ctx.workspaceId, a.template, a.starts_on, a.name);
        const p = await findPlan(ctx.sb, ctx.workspaceId, id);
        return { text: `Made campaign ${p.name} from the template, starting ${p.starts_on}. ${p.id}`, data: { campaign: p, made: [{ verb: "Made", kind: "Campaign", name: p.name, href: planHref(p) }] } };
      }),
  },
];

const campaignTools: Tool<ApiCaller>[] = [
  {
    name: "list_campaigns",
    title: "List campaigns",
    description: "Every campaign with its status, dates, goal, link tag, pieces, next date and sign-ups so far.",
    inputSchema: { type: "object", properties: {} },
    readOnly: true,
    run: (ctx) =>
      guard(async () => {
        const rows = await listPlans(ctx.sb, ctx.workspaceId);
        if (!rows.length) return { text: "No campaigns yet. Plan one with create_campaign.", data: { campaigns: [] } };
        return { text: rows.slice(0, LIST_LINES).map((r) => `${planLine(r)} · ${r.items} pieces · ${r.signups} sign-ups`).join("\n"), data: { campaigns: rows } };
      }),
  },
  {
    name: "get_campaign",
    title: "Get a campaign",
    description: "One campaign: its brief, every piece on its calendar (with ids), its tasks and its sign-ups by source and by day.",
    inputSchema: { type: "object", properties: { campaign: { type: "string", description: "The campaign's name or id." } }, required: ["campaign"] },
    readOnly: true,
    run: (ctx, a) =>
      guard(async () => {
        const f = await getPlan(ctx.sb, ctx.workspaceId, a.campaign);
        const lines = [
          planLine(f.plan),
          f.plan.audience.length ? `For: ${f.plan.audience.join(", ")}` : "",
          f.plan.brief ? `Brief:\n${f.plan.brief}` : "No brief yet.",
          f.items.length ? `Pieces:\n${f.items.map((i) => itemLine(i, ctx.zone)).join("\n")}` : "No pieces yet.",
          f.tasks.length ? `Tasks:\n${f.tasks.map(getTaskLine).join("\n")}` : "",
          `Sign-ups: ${f.signups.total}${f.signups.by_source.length ? ` (${f.signups.by_source.map((s) => `${s.source || "direct"}${s.content ? `/${s.content}` : ""} ${s.n}`).join(", ")})` : ""}`,
        ];
        return { text: lines.filter(Boolean).join("\n\n"), data: f };
      }),
  },
  {
    name: "create_campaign",
    title: "Create a campaign",
    description: "Start a campaign: name, goal, dates, brief and who it's for. Its link tag is made from the name unless given. Read the plan_campaign skill first.",
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string" },
        goal: { type: "string", description: "What counts, like 'Webinar sign-ups'." },
        goal_count: { type: "number" },
        starts_on: { type: "string", description: "YYYY-MM-DD" },
        ends_on: { type: "string", description: "YYYY-MM-DD" },
        brief: { type: "string", description: "One line each, starting with its name: Audience, Call to action, Offer, Key dates, Message, Proof, Tone. Plain lines." },
        audience: { type: "array", items: { type: "string" }, description: "Lists or segments by name." },
        channels: { type: "array", items: { type: "string" }, description: "Like email, linkedin, x." },
        tag: { type: "string", description: "The utm_campaign tag. Made from the name when left out." },
        status: { type: "string", enum: [...PLAN_STATUSES] },
      },
      required: ["name"],
    },
    run: (ctx, a) =>
      guard(async () => {
        const p = await createPlan(ctx.sb, ctx.workspaceId, ctx.userId ?? null, args(a), "tia");
        const made: Made[] = [{ verb: "Made", kind: "Campaign", name: p.name, href: planHref(p) }];
        return { text: `Made campaign ${p.name} with tag ${p.tag}. ${p.id}`, data: { campaign: p, made } };
      }),
  },
  {
    name: "change_campaign",
    title: "Change a campaign",
    description: "Change a campaign's name, status, dates, goal, brief, audience, channels or tag. Send only what changes.",
    inputSchema: {
      type: "object",
      properties: {
        campaign: { type: "string" },
        name: { type: "string" },
        status: { type: "string", enum: [...PLAN_STATUSES] },
        goal: { type: "string" },
        goal_count: { type: "number" },
        starts_on: { type: "string" },
        ends_on: { type: "string" },
        brief: { type: "string" },
        audience: { type: "array", items: { type: "string" } },
        channels: { type: "array", items: { type: "string" } },
        tag: { type: "string" },
      },
      required: ["campaign"],
    },
    run: (ctx, a) =>
      guard(async () => {
        const now = await findPlan(ctx.sb, ctx.workspaceId, a.campaign);
        const { campaign: _c, ...rest } = a;
        const p = await updatePlan(ctx.sb, ctx.workspaceId, now.id, rest);
        return { text: `Changed ${p.name}.`, data: { campaign: p, made: [{ verb: "Changed", kind: "Campaign", name: p.name, href: planHref(p) }] } };
      }),
  },
  {
    name: "add_piece",
    title: "Add a piece",
    description: "Put a piece on a campaign's calendar: an email, social post, form, landing page, workflow or other. ref is its id in its own app when it exists.",
    inputSchema: {
      type: "object",
      properties: {
        campaign: { type: "string" },
        kind: { type: "string", enum: NEW_ITEM_KINDS.filter((k) => k !== "blog") },
        title: { type: "string" },
        goes_out: { type: "string", description: "ISO 8601, in the team's time zone unless it has an offset." },
        channel: { type: "string", description: "Like email, linkedin, x." },
        status: { type: "string", enum: [...ITEM_STATUSES] },
        ref: { type: "string" },
        note: { type: "string" },
      },
      required: ["campaign", "kind", "title"],
    },
    run: (ctx, a) =>
      guard(async () => {
        const p = await findPlan(ctx.sb, ctx.workspaceId, a.campaign);
        const i = await addItem(ctx.sb, ctx.workspaceId, p.id, args(a), "tia");
        return { text: `Added ${KIND_LABEL[i.kind]} ${i.title}. ${i.id}`, data: { piece: i, made: [madeItem("Made", i)] } };
      }),
  },
  {
    name: "change_piece",
    title: "Change a piece",
    description: "Change a piece's title, time, channel, status, ref or note. A piece a person changed last needs their OK first: then pass asked: true.",
    inputSchema: {
      type: "object",
      properties: {
        piece: { type: "string" },
        title: { type: "string" },
        goes_out: { type: "string" },
        channel: { type: "string" },
        status: { type: "string", enum: [...ITEM_STATUSES] },
        ref: { type: "string" },
        note: { type: "string" },
        asked: { type: "boolean" },
      },
      required: ["piece"],
    },
    run: (ctx, a) =>
      guard(async () => {
        const { piece, asked, ...rest } = a;
        const i = await updateItem(ctx.sb, ctx.workspaceId, text(piece), rest, "tia", asked === true);
        return { text: `Changed ${i.title}.`, data: { piece: i, made: [madeItem("Changed", i)] } };
      }),
  },
  {
    name: "remove_piece",
    title: "Remove a piece",
    description: "Take a piece off a campaign's calendar. Its email, post or draft stays in its app.",
    inputSchema: { type: "object", properties: { piece: { type: "string" } }, required: ["piece"] },
    run: (ctx, a) =>
      guard(async () => {
        const i = await findItem(ctx.sb, ctx.workspaceId, a.piece);
        await removeItem(ctx.sb, ctx.workspaceId, i.id);
        return { text: `Removed ${i.title} from the campaign.` };
      }),
  },
  ...projectTools,
];

const memoryTools: Tool<ApiCaller>[] = [
  {
    name: "remember",
    title: "Remember",
    description: "Keep a lasting note about this team for every chat: a goal, an audience fact, a lesson from results or another fact. One short sentence. Don't keep what a tool can look up.",
    inputSchema: { type: "object", properties: { kind: { type: "string", enum: [...NOTE_KINDS] }, text: { type: "string" } }, required: ["kind", "text"] },
    run: (ctx, a) =>
      guard(async () => {
        const kind = (NOTE_KINDS as readonly string[]).includes(text(a.kind)) ? (text(a.kind) as NoteKind) : "fact";
        const n = await addNote(ctx.sb, ctx.workspaceId, kind, cleanNoteText(a.text), "tia");
        return { text: `Noted. ${n.id}`, data: { note: n, made: [{ verb: "Saved", kind: "Note", name: n.text, href: "/campaigns/notes" }] } };
      }),
  },
  {
    name: "forget",
    title: "Forget",
    description: "Delete one of your notes when the person says it's wrong or out of date. The notes in your instructions show each id.",
    inputSchema: { type: "object", properties: { note: { type: "string" } }, required: ["note"] },
    run: (ctx, a) =>
      guard(async () => {
        await removeNote(ctx.sb, ctx.workspaceId, a.note);
        return { text: "Forgotten." };
      }),
  },
  {
    name: "use_skill",
    title: "Use a skill",
    description:
      "Load one of your skills (the catalog in your instructions lists them) before that kind of work, or read one of a skill's files that its steps name. At most one skill a question.",
    inputSchema: { type: "object", properties: { key: { type: "string" }, file: { type: "string" } }, required: ["key"] },
    readOnly: true,
    async run(_ctx, a) {
      const s = systemSkill(a.key);
      if (!s) throw new ToolError(`No skill with the key ${String(a.key)}. Go on without one.`);
      if (!s.ready) throw new ToolError(`${s.title} isn't ready yet. Go on without it.`);
      const file = typeof a.file === "string" && a.file.trim() ? a.file.trim() : SKILL_FILE;
      const text = s.files[file];
      if (text === undefined) throw new ToolError(`${s.title} has no file ${file}. Its files: ${Object.keys(s.files).join(", ")}.`);
      const others = Object.keys(s.files).filter((n) => n !== SKILL_FILE);
      return {
        text: file === SKILL_FILE && others.length ? `${text}

Files you can read with use_skill and file: ${others.join(", ")}.` : text,
        data: { skill: { key: s.key, title: s.title, speed: s.speed } },
      };
    },
  },

];

/** One call on a sister app with the team's key, or a plain line when it isn't connected. */
async function onApp(ctx: ApiCaller, app: SuiteApp, name: string, a: Record<string, unknown>): Promise<SuiteResult> {
  const key = await suiteKey(ctx.sb, ctx.workspaceId, app);
  if (!key) throw new ToolError(`${SUITE_LABEL[app]} aren't connected. Tell the person: ${SUITE_CONNECT[app]}.`);
  const r = await guard(() => suiteCall(app, key, name, a));
  if (r.isError) throw new ToolError(`${SUITE_LABEL[app]}: ${r.text}`);
  return r;
}

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
/** The first post's id in Capybaroar's answer to create_posts, whichever way it lists them. */
export function postIdOf(json: unknown): string {
  const j = obj(json);
  const firsts = [obj(arr(j.posts)[0]), obj(obj(arr(j.results)[0]).post), obj(arr(j.results)[0]), obj(arr(j.created)[0]), obj(j.post), j];
  const hit = firsts.find((o) => typeof o.id === "string" && o.id);
  return hit ? String(hit.id) : "";
}
/** The draft's id in Arrowsterr's answer to create_draft. */
export function draftIdOf(json: unknown): string {
  const j = obj(json);
  const hit = [obj(j.draft), j].find((o) => typeof o.id === "string" && o.id);
  return hit ? String(hit.id) : "";
}

const pieceFor = async (ctx: ApiCaller, campaign: unknown, input: Record<string, unknown>) => {
  if (!text(campaign)) return null;
  const p = await guard(() => findPlan(ctx.sb, ctx.workspaceId, campaign));
  return guard(() => addItem(ctx.sb, ctx.workspaceId, p.id, input, "tia"));
};
const movePiece = async (ctx: ApiCaller, app: SuiteApp, ref: string, patch: Record<string, unknown>) => {
  const { data } = await ctx.sb.from("campaign_items").select("id").eq("workspace_id", ctx.workspaceId).eq("app", app).eq("ref", ref).limit(1).maybeSingle();
  const id = (data as { id: string } | null)?.id;
  return id ? guard(() => updateItem(ctx.sb, ctx.workspaceId, id, patch, "tia", true)) : null;
};

const socialTools: Tool<ApiCaller>[] = [
  {
    name: "social_channels",
    title: "Social channels",
    description: "The team's connected social accounts: id, network, name, character limit, whether it takes threads, and required settings. Call before writing posts.",
    inputSchema: { type: "object", properties: {} },
    readOnly: true,
    run: async (ctx) => {
      const r = await onApp(ctx, "capybaroar", "list_channels", {});
      return { text: r.text, data: r.json ?? undefined };
    },
  },
  {
    name: "social_draft",
    title: "Write a social post",
    description: "Save a post or thread as a draft for the team's social accounts, on the campaign's calendar. It isn't sent. Read the write_social skill first.",
    inputSchema: {
      type: "object",
      properties: {
        campaign: { type: "string", description: "The campaign it's for." },
        piece: PIECE_ARG,
        title: { type: "string", description: "A short name for the calendar, like 'LinkedIn thread'." },
        channel_ids: { type: "array", items: { type: "string" } },
        network: { type: "string", description: "The network, like linkedin or x, for the calendar." },
        text: { type: "string", description: "The post, or the thread's first post." },
        thread: { type: "array", items: { type: "string" }, description: "The thread's next posts, in order." },
        publish_at: { type: "string", description: "When it should go out, ISO 8601, in the team's time zone unless it has an offset." },
      },
      required: ["channel_ids", "text", "publish_at"],
    },
    run: async (ctx, a) => {
      const planned = await pieceOf(ctx, "social", a.piece, text(a.title));
      if (planned?.ref) throw new ToolError(`${planned.title} is written already. Change that post instead.`);
      const thread = arr(a.thread).filter((t): t is string => typeof t === "string" && t.trim() !== "").map((t) => ({ text: t }));
      const post = { channel_ids: arr(a.channel_ids), text: text(a.text), publish_at: text(a.publish_at), mode: "draft", ...(thread.length ? { thread } : {}) };
      const r = await onApp(ctx, "capybaroar", "create_posts", { posts: [post] });
      const id = postIdOf(r.json);
      const title = text(a.title) || `${text(a.network) || "Social"} ${thread.length ? "thread" : "post"}`;
      const i = planned ? await updateItem(ctx.sb, ctx.workspaceId, planned.id, { app: "capybaroar", status: "draft", ref: id }, "tia", true) : await pieceFor(ctx, a.campaign, { kind: "social", app: "capybaroar", title, channel: text(a.network), goes_out: a.publish_at, status: "draft", ref: id });
      return { text: `Saved as a social draft${id ? ` (${id})` : ""}. Nothing is sent.`, data: { post: r.json, ...(i ? { piece: i, made: [madeItem("Made", i)] } : {}) } };
    },
  },
  {
    name: "social_change",
    title: "Change a social post",
    description: "Change a social post that hasn't gone out: its text, thread, channels or time. It's a draft after: one that was scheduled needs social_schedule again, which the person confirms.",
    inputSchema: {
      type: "object",
      properties: { id: { type: "string" }, text: { type: "string" }, thread: { type: "array", items: { type: "string" } }, channel_ids: { type: "array", items: { type: "string" } }, publish_at: { type: "string" } },
      required: ["id"],
    },
    run: async (ctx, a) => {
      const approval = await approvalOf(ctx.sb, ctx.workspaceId, text(a.id));
      if (approval?.approver && approval.approved_at && [a.text, a.thread, a.channel_ids].some((v) => v !== undefined)) throw new ToolError("This post is approved already, so its words stay as they are. A person can change it in Social, and it's approved again.");
      const thread = a.thread === undefined ? undefined : arr(a.thread).filter((t): t is string => typeof t === "string").map((t) => ({ text: t }));
      const patch = Object.fromEntries(Object.entries({ id: text(a.id), text: a.text, thread, channel_ids: a.channel_ids, publish_at: a.publish_at, mode: "draft" }).filter(([, v]) => v !== undefined));
      const r = await onApp(ctx, "capybaroar", "update_post", patch);
      const i = await movePiece(ctx, "capybaroar", text(a.id), { status: "draft", ...(a.publish_at ? { goes_out: a.publish_at } : {}) }).catch(() => null);
      return { text: "Changed the post. It's a draft: if it was scheduled, call social_schedule so the person can confirm it again, and tell them it won't go out until they do.", data: { post: r.json, ...(i ? { made: [madeItem("Changed", i)] } : {}) } };
    },
  },
  {
    name: "social_schedule",
    title: "Schedule a social post",
    description: "Schedule a social post to go out at publish_at. The person confirms on a card.",
    inputSchema: { type: "object", properties: { id: { type: "string" }, publish_at: { type: "string" } }, required: ["id", "publish_at"] },
    confirm: async (ctx, a) => {
      const time = Date.parse(text(a.publish_at));
      if (!Number.isFinite(time)) throw new ToolError("Pass publish_at: when it goes out, as an ISO date and time.");
      const { data } = await ctx.sb.from("campaign_items").select("title").eq("workspace_id", ctx.workspaceId).eq("app", "capybaroar").eq("ref", text(a.id)).limit(1).maybeSingle();
      return { args: { id: text(a.id), publish_at: new Date(time).toISOString() }, summary: ["Schedule a social post", ...(data ? [(data as { title: string }).title] : []), sayTime(new Date(time).toISOString(), ctx.zone ?? "UTC")].join(" · ") };
    },
    run: async (ctx, a) => {
      await guard(async () => mustBeApproved(await approvalOf(ctx.sb, ctx.workspaceId, text(a.id))));
      await onApp(ctx, "capybaroar", "update_post", { id: text(a.id), publish_at: text(a.publish_at), mode: "schedule" });
      await movePiece(ctx, "capybaroar", text(a.id), { status: "scheduled", goes_out: a.publish_at }).catch(() => null);
      return { text: `Scheduled for ${sayTime(text(a.publish_at), ctx.zone ?? "UTC")}.` };
    },
  },
  {
    name: "social_results",
    title: "Social results",
    description: "Reach and engagement on the team's social accounts for the last 7, 30 or 90 days against the period before, with the top posts.",
    inputSchema: { type: "object", properties: { days: { type: "number", enum: RESULT_DAYS } } },
    readOnly: true,
    run: async (ctx, a) => {
      const days = RESULT_DAYS.includes(Number(a.days)) ? Number(a.days) : DEFAULT_DAYS;
      const r = await onApp(ctx, "capybaroar", "get_analytics", { days });
      return { text: r.text, data: r.json ?? undefined };
    },
  },
];

const blogTools: Tool<ApiCaller>[] = [
  {
    name: "blog_voice",
    title: "Blog voice",
    description: "How the brand writes, from Arrowsterr: tone, words to use and avoid, reader, house rules. Read before writing a blog post.",
    inputSchema: { type: "object", properties: { brand: { type: "string" } } },
    readOnly: true,
    run: async (ctx, a) => ({ text: (await onApp(ctx, "arrowsterr", "get_brand_voice", text(a.brand) ? { brand: text(a.brand) } : {})).text }),
  },
  {
    name: "blog_brief",
    title: "Blog brief",
    description: "Arrowsterr's brief for a piece: titles, outline, terms, FAQs, word target, links. Give the keyword or a draft id.",
    inputSchema: { type: "object", properties: { keyword: { type: "string" }, draft: { type: "string" }, brand: { type: "string" } } },
    readOnly: true,
    run: async (ctx, a) => {
      const q = Object.fromEntries(["keyword", "draft", "brand"].filter((k) => text(a[k])).map((k) => [k, text(a[k])]));
      return { text: (await onApp(ctx, "arrowsterr", "get_brief", q)).text };
    },
  },
  {
    name: "blog_draft",
    title: "Write a blog post",
    description: "Save a blog post you wrote, in Markdown, as a draft in Arrowsterr and on the campaign's calendar. Read the write_blog skill first.",
    inputSchema: {
      type: "object",
      properties: {
        campaign: { type: "string" },
        markdown: { type: "string", description: "The whole post: one # title, ## sections." },
        title: { type: "string" },
        keyword: { type: "string" },
        meta_description: { type: "string" },
        slug: { type: "string" },
        goes_out: { type: "string", description: "When it should go live, ISO 8601." },
        brand: { type: "string" },
      },
      required: ["markdown", "title"],
    },
    run: async (ctx, a) => {
      const external = `claritia-${ctx.workspaceId.slice(0, WS_PREFIX)}-${Date.now().toString(BASE36)}`;
      const body = Object.fromEntries(Object.entries({ markdown: a.markdown, title: a.title, keyword: a.keyword, meta_description: a.meta_description, slug: a.slug, brand: a.brand, external_id: external }).filter(([, v]) => typeof v === "string" && v));
      const r = await onApp(ctx, "arrowsterr", "create_draft", body);
      const ref = draftIdOf(r.json) || external;
      const i = await pieceFor(ctx, a.campaign, { kind: "blog", app: "arrowsterr", title: text(a.title), channel: "blog", goes_out: a.goes_out, status: "draft", ref });
      return { text: `Saved as a draft in Arrowsterr (${ref}). Score it with blog_score.`, data: { draft: r.json, ...(i ? { piece: i, made: [madeItem("Made", i)] } : {}) } };
    },
  },
  {
    name: "blog_score",
    title: "Score a blog post",
    description: "Arrowsterr's 0 to 100 score for a draft, with what it misses and what to fix first.",
    inputSchema: { type: "object", properties: { draft: { type: "string" } }, required: ["draft"] },
    readOnly: true,
    run: async (ctx, a) => ({ text: (await onApp(ctx, "arrowsterr", "score_draft", { draft: text(a.draft) })).text }),
  },
  {
    name: "blog_change",
    title: "Change a blog post",
    description: "Replace a draft's Markdown or change its title or meta in Arrowsterr. The old text stays in its history.",
    inputSchema: { type: "object", properties: { draft: { type: "string" }, markdown: { type: "string" }, title: { type: "string" }, meta_description: { type: "string" }, slug: { type: "string" } }, required: ["draft"] },
    run: async (ctx, a) => {
      const body = Object.fromEntries(Object.entries({ draft: a.draft, markdown: a.markdown, title: a.title, meta_description: a.meta_description, slug: a.slug }).filter(([, v]) => typeof v === "string" && v));
      await onApp(ctx, "arrowsterr", "update_draft", body);
      const i = await movePiece(ctx, "arrowsterr", text(a.draft), text(a.title) ? { title: text(a.title) } : {}).catch(() => null);
      return { text: "Changed the draft.", data: i ? { made: [madeItem("Changed", i)] } : undefined };
    },
  },
  {
    name: "blog_publish",
    title: "Publish a blog post",
    description: "Send a draft to the brand's website from Arrowsterr: as a draft there, or live when live is true. The person confirms on a card.",
    inputSchema: { type: "object", properties: { draft: { type: "string" }, live: { type: "boolean" } }, required: ["draft"] },
    run: async (ctx, a) => {
      const r = await onApp(ctx, "arrowsterr", "publish_draft", { draft: text(a.draft), live: a.live === true });
      await movePiece(ctx, "arrowsterr", text(a.draft), { status: a.live === true ? "live" : "ready" }).catch(() => null);
      return { text: r.text || (a.live === true ? "Published." : "Sent to the website as a draft.") };
    },
  },
];

export const CAMPAIGN_TOOLS: Tool<ApiCaller>[] = [...campaignTools, ...memoryTools];
export const SUITE_TOOLS: Record<SuiteApp, Tool<ApiCaller>[]> = { capybaroar: socialTools, arrowsterr: blogTools };
/** Tools that send or go live: a Confirm card first (added to the agent's own list). */
export const CAMPAIGN_CONFIRM = ["social_schedule", "blog_publish"];

/** The notes for the system prompt: each with its id, so Tia can forget one. */
export async function memoryLines(ctx: ApiCaller): Promise<string> {
  const notes = await listNotes(ctx.sb, ctx.workspaceId).catch(() => []);
  return notes.map((n) => `- (${n.kind}) ${n.text} [${n.id}]`).join("\n");
}

/** Days until a date, for lines like "in 12 days". */
export const daysUntil = (iso: string, now = Date.now()) => Math.round((Date.parse(iso) - now) / DAY_MS);
