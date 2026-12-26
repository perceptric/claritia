import "server-only";
import type { ApiCaller } from "../apiAuth.ts";
import { keyPerson } from "../emails/mcp.ts";
import { dbError } from "../errors.ts";
import { ToolError, type Tool } from "../mcpProtocol.ts";
import { APP_URL } from "../site.ts";
import { cleanBody } from "./check.ts";
import { noteAdded, readAdded } from "./connect/arrive.ts";
import { eventOf, expectedEvents, progressOf, strayEvents, type AppFlow, type EventState, type Seen } from "./connect/events.ts";
import { appBody, appUrl } from "./connect/make.ts";
import { connectPrompt } from "./connect/prompt.ts";
import { APP_EMAILS, everyEmail, ownEmail, SETUP_DONE, type AppEmail } from "./connect/sets.ts";
import { isTx } from "./tx.ts";

// Connect your app over MCP (docs/connect-your-app.md): the coding tool that edits the app makes the drafts, reads which
// events to send, says where it put them and checks what arrived. A person publishes; no tool here sends an email.

const MOST_WORKFLOWS = 100;
const SCREEN = `${APP_URL}/emails/automations/connect`;
const STATE: Record<EventState, string> = { none: "not added", added: "code added, no event yet", missing: "arrived with a detail missing", working: "working" };

async function appFlows(ctx: ApiCaller): Promise<AppFlow[]> {
  const { data, error } = await ctx.sb.from("workflows").select("id, name, status, draft").eq("workspace_id", ctx.workspaceId).eq("draft->trigger->>kind", "event").order("created_at");
  if (error) throw dbError(error);
  return ((data ?? []) as { id: string; name: string; status: AppFlow["status"]; draft: unknown }[]).map((r) => ({ id: r.id, name: r.name, status: r.status, body: cleanBody(r.draft) })).filter((f) => eventOf(f.body));
}
const madeOf = (e: AppEmail, flows: AppFlow[]) => flows.find((f) => eventOf(f.body) === e.event && isTx(f.body) === !e.series);

/** The contact field that ends the setup tips. */
async function setupField(ctx: ApiCaller): Promise<void> {
  const at = { workspace_id: ctx.workspaceId, object: "contact" };
  const had = await ctx.sb.from("fields").select("key").match({ ...at, key: SETUP_DONE }).maybeSingle();
  if (had.error) throw dbError(had.error);
  if (had.data) return;
  const last = await ctx.sb.from("fields").select("position").match(at).order("position", { ascending: false }).limit(1).maybeSingle();
  const { error } = await ctx.sb.from("fields").insert({ ...at, key: SETUP_DONE, label: "Setup finished", type: "text", options: [], position: ((last.data as { position: number } | null)?.position ?? 0) + 1 });
  if (error && error.code !== "23505") throw dbError(error);
}

export const appTools: Tool<ApiCaller>[] = [
  {
    name: "list_app_emails",
    title: "Emails an app can send",
    description: "The ready-made emails an app sends (welcome, password reset, receipt, order, booking and more), each with its event, when the app sends it and the details it carries, and which ones this workspace has. Start here to connect an app to Claritia.",
    inputSchema: { type: "object", properties: {} },
    readOnly: true,
    async run(ctx) {
      const flows = await appFlows(ctx);
      const lines = Object.entries(APP_EMAILS).map(([kind, list]) => `${kind}:\n${list.map((e) => `- ${e.id}: ${e.name}. Event ${e.event}, ${e.when.charAt(0).toLowerCase()}${e.when.slice(1)}. Details: ${e.details.map((d) => d.key + (d.optional ? " (optional)" : "")).join(", ")}${madeOf(e, flows) ? `. Made already (${madeOf(e, flows)!.status})` : ""}`).join("\n")}`);
      return { text: `${lines.join("\n\n")}\n\nMake them with create_app_emails, then read get_app_events for the code.`, data: { made: flows.map((f) => ({ name: f.name, event: eventOf(f.body), status: f.status })) } };
    },
  },
  {
    name: "create_app_emails",
    title: "Create app emails",
    description: "Make the picked emails as draft workflows in the workspace's brand. Nothing is sent until a person publishes them. Ask the person which emails they want first.",
    inputSchema: {
      type: "object",
      properties: {
        emails: { type: "array", items: { type: "string" }, description: "Ids from list_app_emails." },
        own: { type: "array", items: { type: "string" }, description: "Names of other emails to add, like Export ready. Each becomes an email to write." },
        app_url: { type: "string", description: "The app's https:// address, which the buttons in welcome and setup emails open." },
      },
    },
    async run(ctx, args) {
      const words = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && !!x.trim()) : []);
      const all = everyEmail();
      const wanted = [
        ...words(args.emails).map((id) => all.find((e) => e.id === id) ?? new ToolError(`No email is called ${id}. Call list_app_emails.`)),
        ...words(args.own).map((name) => ownEmail(name) ?? new ToolError(`Give ${name} a name with letters or numbers.`)),
      ];
      const bad = wanted.find((e) => e instanceof ToolError);
      if (bad) throw bad;
      const picked = (wanted as AppEmail[]).filter((e, i, l) => l.findIndex((x) => x.id === e.id) === i);
      if (!picked.length) throw new ToolError("Pass emails: ids from list_app_emails.");
      const flows = await appFlows(ctx);
      const fresh = picked.filter((e) => !madeOf(e, flows));
      const url = appUrl(typeof args.app_url === "string" ? args.app_url : "");
      if (fresh.some((e) => !e.link) && !url) throw new ToolError("Pass app_url: the app's https:// address. The buttons in these emails open it.");
      const person = await keyPerson(ctx);
      const { count } = await ctx.sb.from("workflows").select("id", { count: "exact", head: true }).eq("workspace_id", ctx.workspaceId);
      if ((count ?? 0) + fresh.length > MOST_WORKFLOWS) throw new ToolError(`This workspace can have ${MOST_WORKFLOWS} workflows. Delete some first.`);
      const { data: ws } = await ctx.sb.from("workspaces").select("name").eq("id", ctx.workspaceId).maybeSingle();
      if (fresh.some((e) => e.stop)) await setupField(ctx);
      if (fresh.length) {
        const { error } = await ctx.sb.from("workflows").insert(fresh.map((e) => ({ workspace_id: ctx.workspaceId, name: e.name, draft: appBody(e, { name: (ws as { name?: string } | null)?.name ?? "", url: url ?? "" }), created_by: person.user })));
        if (error) throw dbError(error);
      }
      const had = picked.filter((e) => !fresh.includes(e));
      return { text: `${fresh.length ? `Made as drafts: ${fresh.map((e) => e.name).join(", ")}.` : "Nothing new to make."}${had.length ? ` There already: ${had.map((e) => e.name).join(", ")}.` : ""}\nNext, read get_app_events and add the events to the app.\nSee them: ${SCREEN}`, data: { created: fresh.map((e) => ({ name: e.name, event: e.event })) } };
    },
  },
  {
    name: "get_app_events",
    title: "Events to send, and what arrived",
    description: "Every event the app must send, how to send one, the rules to follow, and which have arrived with every detail. Read it before writing the code and again after sending a test event of each.",
    inputSchema: { type: "object", properties: {} },
    readOnly: true,
    async run(ctx) {
      const flows = await appFlows(ctx);
      const events = expectedEvents(flows);
      if (!events.length) throw new ToolError("No email waits for an event yet. Call create_app_emails first.");
      const { data, error } = await ctx.sb.rpc("app_events_list", { p_ws: ctx.workspaceId });
      if (error) throw dbError(error);
      const [seen, now] = [(data ?? []) as Seen[], Date.now()];
      const rows = progressOf(events, seen, now);
      const strays = strayEvents(rows, seen, now).filter((s) => s.meant);
      const lines = rows.map((r) => `- ${r.event}: ${STATE[r.state]}${r.missing.length ? ` (${r.missing.join(", ")})` : ""}${r.seen?.code_file ? `, in ${r.seen.code_file}` : ""}`);
      return {
        text: `So far:\n${lines.join("\n")}${strays.length ? `\n\nSent under another name:\n${strays.map((s) => `- ${s.name} should be ${s.meant}`).join("\n")}` : ""}\n\n${connectPrompt(events, APP_URL)}\n\nreport_app_events does the last step too.`,
        data: { events: rows.map((r) => ({ event: r.event, state: r.state, missing: r.missing, details: r.details })), wrong_names: strays },
      };
    },
  },
  {
    name: "report_app_events",
    title: "Report where events are sent",
    description: "Say which events are in the app's code and in which file, once the code is written. Each shows as Code added until its first real event arrives.",
    inputSchema: { type: "object", properties: { events: { type: "array", items: { type: "object", properties: { event: { type: "string" }, file: { type: "string", description: "Path in the repository." } }, required: ["event"] } } }, required: ["events"] },
    async run(ctx, args) {
      const items = readAdded(args.events);
      if (!items) throw new ToolError("Pass events: a list of { event, file }.");
      const r = await noteAdded(ctx.sb, ctx.workspaceId, items);
      const wrong = r.unknown.map((u) => `No email waits for ${u.event}.${u.closest ? ` The closest name is ${u.closest}.` : ""}`);
      return { text: [r.noted.length ? `Noted: ${r.noted.join(", ")}.` : "", ...wrong, r.noted.length ? "Now send each once with a test account, then read get_app_events." : ""].filter(Boolean).join("\n"), data: r };
    },
  },
];
