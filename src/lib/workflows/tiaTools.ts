import "server-only";
import type { ApiCaller } from "../apiAuth.ts";
import { keyPerson } from "../emails/mcp.ts";
import { dbError } from "../errors.ts";
import { ToolError, type Tool } from "../mcpProtocol.ts";
import { limited } from "../limited.ts";
import { cleanBody, problems, removedTrigger } from "./check.ts";
import { triggerTitle, triggerWords } from "./explain.ts";
import { publishWorkflow } from "./publish.ts";
import { emailSteps, mergeCopies, type EmailCopy } from "./stepEmails.ts";

// Tia's workflow tools (docs/tia-everywhere.md): she lists workflows, says what one does and what's missing, and
// publishes, pauses or resumes one, several, a folder or all of them. A change waits for the person's Confirm card,
// which names each workflow; only those are changed, and only while they're still as the card said.

type Status = "draft" | "live" | "paused";
type Flow = { id: string; name: string; status: Status; folder_id: string | null; draft: unknown; form_id: string | null; forms: { status: string } | null };
type Change = "publish" | "pause" | "resume";
const COLS = "id, name, status, folder_id, draft, form_id, forms(status)";
const FROM: Record<Change, Status> = { publish: "draft", pause: "live", resume: "paused" };
const DONE: Record<Change, string> = { publish: "Published", pause: "Paused", resume: "Resumed" };
const AFTER: Record<Change, string> = {
  publish: "Each sends real emails the next time it's triggered.",
  pause: "They stop sending. Contacts hold their position until you resume.",
  resume: "Contacts continue where they stopped, and emails send again.",
};
const AT_ONCE = 4;
const NO_FOLDER = "No folder";
const PICK = {
  workflows: { type: "array", items: { type: "string" }, description: "Names or ids from list_workflows." },
  folder: { type: "string", description: "Every workflow in this folder." },
  all: { type: "boolean", description: "Every workflow in the workspace." },
};

const key = (s: string) => s.trim().toLowerCase();
const count = (n: number) => `${n} ${n === 1 ? "workflow" : "workflows"}`;
/** A form's own workflow goes live with its form. */
const waitsForForm = (f: Flow) => !!f.form_id && f.status === "draft";

async function load(ctx: ApiCaller): Promise<{ flows: Flow[]; folderOf: (f: Flow) => string }> {
  const [flows, folders] = await Promise.all([
    ctx.sb.from("workflows").select(COLS).eq("workspace_id", ctx.workspaceId).is("meeting_kind", null).order("name"),
    ctx.sb.from("workflow_folders").select("id, name").eq("workspace_id", ctx.workspaceId),
  ]);
  if (flows.error) throw dbError(flows.error);
  if (folders.error) throw dbError(folders.error);
  const names = new Map(((folders.data ?? []) as { id: string; name: string }[]).map((f) => [f.id, f.name]));
  // The meeting workflows went with Scheduling: the Workflows page leaves them out too.
  return { flows: ((flows.data ?? []) as unknown as Flow[]).filter((f) => !removedTrigger(f.draft)), folderOf: (f) => (f.form_id ? "Forms" : (names.get(f.folder_id ?? "") ?? NO_FOLDER)) };
}

function findOne(flows: Flow[], ref: string): Flow {
  const byId = flows.find((f) => f.id === ref.trim());
  const hits = byId ? [byId] : flows.filter((f) => key(f.name) === key(ref));
  if (!hits.length) throw new ToolError(`No workflow is called ${ref}. Call list_workflows to see them.`);
  if (hits.length > 1) throw new ToolError(`${hits.length} workflows are called ${ref}. Pass the id: ${hits.map((f) => `${f.id} (${f.status})`).join(", ")}.`);
  return hits[0]!;
}

/** The workflows a call means: named ones, a folder's, or all of them. */
async function pick(ctx: ApiCaller, args: Record<string, unknown>): Promise<{ flows: Flow[]; named: boolean }> {
  const { flows, folderOf } = await load(ctx);
  const refs = Array.isArray(args.workflows) ? args.workflows.filter((x): x is string => typeof x === "string" && !!x.trim()) : [];
  if (refs.length) return { flows: [...new Set(refs.map((r) => findOne(flows, r)))], named: true };
  if (typeof args.folder === "string" && args.folder.trim()) {
    const hit = flows.filter((f) => key(folderOf(f)) === key(args.folder as string));
    if (!hit.length) throw new ToolError(`No workflows are in a folder called ${args.folder}. The folders are ${[...new Set(flows.map(folderOf))].join(", ")}.`);
    return { flows: hit, named: false };
  }
  if (args.all === true) return { flows, named: false };
  throw new ToolError("Say which: workflows, folder, or all.");
}

/** The ones a change can be made to, and why a named one can't. */
async function ready(ctx: ApiCaller, change: Change, args: Record<string, unknown>): Promise<Flow[]> {
  const { flows, named } = await pick(ctx, args);
  const fit = (f: Flow) => f.status === FROM[change] && !(change === "publish" && waitsForForm(f));
  const wrong = named ? flows.find((f) => !fit(f)) : undefined;
  if (wrong) throw new ToolError(waitsForForm(wrong) ? `${wrong.name} belongs to a form and goes live when the form is published.` : `${wrong.name} is ${wrong.status === "draft" ? "a draft" : wrong.status}, so it can't be ${DONE[change].toLowerCase()}.`);
  const out = flows.filter(fit);
  if (!out.length) throw new ToolError(`Nothing to ${change}: none of these are ${FROM[change] === "draft" ? "drafts" : FROM[change]}.`);
  return out;
}

async function setStatus(ctx: ApiCaller, f: Flow, change: "pause" | "resume", user: string): Promise<string | null> {
  const to = change === "pause" ? "paused" : "live";
  const { data, error } = await ctx.sb.from("workflows").update({ status: to, updated_at: new Date().toISOString() }).eq("id", f.id).eq("workspace_id", ctx.workspaceId).eq("status", FROM[change]).select("id");
  if (error) throw dbError(error);
  if (!data?.length) return "It changed in the meantime.";
  await ctx.sb.from("audit_log").insert({ workspace_id: ctx.workspaceId, actor: user, action: `workflow.${to}`, target: f.id });
  return null;
}

async function change(ctx: ApiCaller, what: Change, args: Record<string, unknown>) {
  const { user, role } = await keyPerson(ctx);
  if (role !== "owner") throw new ToolError(`Only a workspace owner can ${what} workflows here.`);
  // The card holds ids. One that changed or was deleted since is left alone.
  const ids = new Set(Array.isArray(args.workflows) ? args.workflows : []);
  const flows = (await load(ctx)).flows.filter((f) => ids.has(f.id) && f.status === FROM[what] && !(what === "publish" && waitsForForm(f)));
  if (!flows.length) throw new ToolError("These workflows changed in the meantime. Ask again.");
  const failed: { name: string; why: string }[] = [];
  await limited(flows.map((f) => async () => {
    try {
      const r = what === "publish" ? await publishWorkflow(ctx.sb, { id: f.id, workspace_id: ctx.workspaceId, draft: f.draft }, { user, owner: async () => true }) : null;
      const why = r ? ("error" in r ? r.error : null) : await setStatus(ctx, f, what as "pause" | "resume", user);
      if (why) failed.push({ name: f.name, why });
    } catch (e) {
      console.error("[tia workflow]", what, e);
      failed.push({ name: f.name, why: "It couldn't be saved. Try again in a moment." });
    }
  }), AT_ONCE);
  const ok = flows.length - failed.length;
  const text = [ok ? `${DONE[what]} ${count(ok)}.` : "", failed.length ? `${count(failed.length)} couldn't be ${DONE[what].toLowerCase()}:\n${failed.map((f) => `- ${f.name}: ${f.why}`).join("\n")}` : ""].filter(Boolean).join("\n\n");
  const made = ok ? [{ verb: DONE[what], kind: "Workflows", name: flows.length === 1 ? flows[0]!.name : count(ok), href: flows.length === 1 ? `/emails/automations/${flows[0]!.id}` : "/emails/automations" }] : [];
  return { text, data: { changed: ok, failed, made } };
}

const changeTool = (what: Change, title: string, description: string): Tool<ApiCaller> => ({
  name: `${what}_workflows`,
  title,
  description,
  inputSchema: { type: "object", properties: PICK },
  destructive: true,
  openWorld: true,
  async confirm(ctx, args) {
    const flows = await ready(ctx, what, args);
    return { args: { workflows: flows.map((f) => f.id) }, summary: `${title.split(" ")[0]} ${count(flows.length)}. ${AFTER[what]} ${flows.map((f) => f.name).join(", ")}.` };
  },
  run: (ctx, args) => change(ctx, what, args),
});

export const workflowTools: Tool<ApiCaller>[] = [
  {
    name: "list_workflows",
    title: "List workflows",
    description: "Every workflow by folder, with its status (draft, live or paused) and what starts it. Narrow with status, folder or search.",
    inputSchema: { type: "object", properties: { status: { type: "string", enum: ["draft", "live", "paused"] }, folder: { type: "string" }, search: { type: "string", description: "Part of the name." } } },
    readOnly: true,
    async run(ctx, args) {
      const { flows, folderOf } = await load(ctx);
      const has = (v: unknown): v is string => typeof v === "string" && !!v.trim();
      const hit = flows.filter((f) => (!has(args.status) || f.status === args.status) && (!has(args.folder) || key(folderOf(f)) === key(args.folder)) && (!has(args.search) || key(f.name).includes(key(args.search))));
      if (!hit.length) return { text: flows.length ? "No workflows match." : "No workflows yet.", data: { workflows: [] } };
      const folders = [...new Set(hit.map(folderOf))].sort();
      const line = (f: Flow) => `- ${f.name}: ${f.status}, ${triggerTitle(cleanBody(f.draft).trigger)}`;
      const totals = (["live", "draft", "paused"] as const).map((s) => `${hit.filter((f) => f.status === s).length} ${s}`).join(", ");
      return { text: `${count(hit.length)}: ${totals}.\n\n${folders.map((g) => `${g}:\n${hit.filter((f) => folderOf(f) === g).map(line).join("\n")}`).join("\n\n")}`, data: { workflows: hit.map((f) => ({ id: f.id, name: f.name, status: f.status, folder: folderOf(f) })) } };
    },
  },
  {
    name: "get_workflow",
    title: "Get a workflow",
    description: "One workflow: its status, what starts it, its emails' subjects, and what's missing before it can go live.",
    inputSchema: { type: "object", properties: { workflow: { type: "string", description: "The workflow's name or id." } }, required: ["workflow"] },
    readOnly: true,
    async run(ctx, args) {
      if (typeof args.workflow !== "string" || !args.workflow.trim()) throw new ToolError("Pass workflow: its name or id.");
      const { flows, folderOf } = await load(ctx);
      const f = findOne(flows, args.workflow);
      const { data, error } = await ctx.sb.from("emails").select("id, step_id, subject, preheader, doc").eq("workflow_id", f.id).eq("kind", "journey");
      if (error) throw dbError(error);
      const copies = ((data ?? []) as { id: string; step_id: string; subject: string | null; preheader: string | null; doc: unknown }[]).map((c): EmailCopy => ({ id: c.id, step: c.step_id, subject: c.subject ?? "", preheader: c.preheader ?? "", doc: c.doc }));
      const body = mergeCopies(cleanBody(f.draft), copies).body;
      const left = problems(body).map((p) => p.text);
      return {
        text: [
          `${f.name}: ${f.status}, in ${folderOf(f)}. Starts ${triggerWords(body.trigger).replace(/^When/, "when")}.`,
          `Emails: ${emailSteps(body).map((s) => s.email.subject || "no subject").join("; ") || "none"}.`,
          left.length ? `Fix before publishing:\n${left.map((t) => `- ${t}`).join("\n")}` : waitsForForm(f) ? "It goes live when its form is published." : f.status === "draft" ? "Nothing is missing. It can be published." : "",
        ].filter(Boolean).join("\n"),
        data: { id: f.id, status: f.status, problems: left },
      };
    },
  },
  changeTool("publish", "Publish workflows", "Make draft workflows live: named ones, a folder's, or all. The person sees a Confirm card that names each. Any with something missing stays a draft, with the reason."),
  changeTool("pause", "Pause workflows", "Stop live workflows from sending: named ones, a folder's, or all. The person sees a Confirm card first."),
  changeTool("resume", "Resume workflows", "Start paused workflows again: named ones, a folder's, or all. The person sees a Confirm card first."),
];
