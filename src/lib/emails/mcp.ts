import "server-only";
import type { ApiCaller } from "../apiAuth.ts";
import { readEmailDoc, newBlock, newSection, type EmailDoc } from "../design/email/doc.ts";
import { readyProblem, sendReady } from "../email/ready.ts";
import { claudeChat } from "../forms/claude.ts";
import { ToolError, type Tool } from "../mcpProtocol.ts";
import { rpcOr } from "../rpcCompat.ts";
import { APP_URL } from "../site.ts";
import { campaignGuard, sendAtOf } from "./guard.ts";
import { warmDays } from "./warm.ts";
import { buildForSend, emailChatParts, emailChatTurn } from "./server.ts";
import { isUuid } from "../uuid.ts";
import { dbError } from "../errors.ts";
import { addWebLink, issueUrl } from "../newsletters/archive.ts";
import { sendTransactional, TxError } from "./transactional.ts";
import { approvalText, askApproval, getSend, listSends, previewTx, sendTestTx } from "./mcpSends.ts";

// Emails on the MCP server (docs/email-studio-plan.md Part 9), so ChatGPT, Claude and other agents can write a
// campaign with Tia, test it, schedule it and read what it led to. The same rules as the app: drafts change, sent
// emails don't; every send passes the same checks; a send needs a key made by a workspace owner, and one to more than
// 500 people is confirmed by a person in the app.

type Draft = { id: string; name: string; subject: string; status: string; doc: unknown };

/** The key's maker and their role: who the agent acts for. */
export async function keyPerson(ctx: ApiCaller): Promise<{ user: string; role: string | null }> {
  const { data: key } = ctx.userId ? { data: { created_by: ctx.userId } } : await ctx.sb.from("api_keys").select("created_by").eq("id", ctx.keyId).maybeSingle();
  const user = (key as { created_by?: string | null } | null)?.created_by ?? null;
  if (!user) throw new ToolError("This key has no person behind it. Make a new key in Settings.");
  const { data: m } = await ctx.sb.from("workspace_members").select("role").eq("workspace_id", ctx.workspaceId).eq("user_id", user).maybeSingle();
  return { user, role: (m as { role?: string } | null)?.role ?? null };
}

async function findEmail(ctx: ApiCaller, ref: unknown): Promise<Draft> {
  if (typeof ref !== "string" || !ref.trim()) throw new ToolError("Pass email: the email's name or id.");
  const q = ctx.sb.from("emails").select("id, name, subject, status, doc").eq("workspace_id", ctx.workspaceId).eq("kind", "broadcast").neq("status", "archived");
  const { data, error } = isUuid(ref.trim()) ? await q.eq("id", ref.trim()) : await q.ilike("name", ref.trim().replace(/[%_\\]/g, "\\$&"));
  if (error) throw dbError(error);
  const rows = (data ?? []) as Draft[];
  if (!rows.length) throw new ToolError(`Email ${ref} not found. Call list_emails to see them.`);
  if (rows.length > 1) throw new ToolError(`More than one email is called ${ref}. Pass its id.`);
  return rows[0]!;
}

const blank = (): EmailDoc => ({ ...readEmailDoc({}), sections: [newSection([newBlock("footer")])] });
const studio = (id: string) => `${APP_URL}/emails/campaigns/${id}`;

/** One turn with Tia on a draft: the words change the email; the draft saves with the new subject. */
async function writeWithTia(ctx: ApiCaller, d: Draft, words: string): Promise<{ subject: string; reply: string; lines: string[] }> {
  const model = claudeChat();
  if (!model) throw new ToolError("The AI isn't set up on the server.");
  const doc = d.doc ? readEmailDoc(d.doc, { allowHtml: true }) : blank();
  const parts = await emailChatParts(ctx.sb, ctx.workspaceId, doc);
  const r = await emailChatTurn(ctx.sb, model, ctx.workspaceId, { doc, ...parts, subject: d.subject, history: [], confirmed: true }, words);
  if (r.ask) throw new ToolError(`Tia asks: ${r.ask.question} (${r.ask.choices.join(", ")}). Call change_email with the answer.`);
  const subject = r.subject || d.subject;
  const name = d.name === "Untitled email" && subject ? subject.slice(0, 200) : d.name;
  const { error } = await ctx.sb.from("emails").update({ doc: r.doc, subject: subject.slice(0, 300), preheader: r.doc.settings.preheader ?? "", name, updated_at: new Date().toISOString() }).eq("id", d.id).eq("status", "draft");
  if (error) throw dbError(error);
  return { subject, reply: r.reply, lines: r.lines };
}

export const emailTools: Tool<ApiCaller>[] = [
  {
    name: "list_emails",
    title: "List emails",
    description: "The workspace's campaigns with their state (draft, scheduled, sending, paused, sent) and results: sent, opened, clicked, meetings booked and forms filled.",
    inputSchema: { type: "object", properties: {} },
    readOnly: true,
    async run(ctx) {
      const { data, error } = await ctx.sb.rpc("email_campaigns", { p_ws: ctx.workspaceId });
      if (error) throw dbError(error);
      const rows = (data ?? []) as { id: string; name: string; status: string; sent: number; opened: number; clicked: number; meetings: number; forms: number }[];
      if (!rows.length) return { text: "No emails yet. Write one with create_email.", data: { emails: [] } };
      return { text: rows.map((e) => `${e.name} (${e.status}${e.sent ? `, sent ${e.sent}, opened ${e.opened}, clicked ${e.clicked}, ${e.meetings} meetings, ${e.forms} forms` : ""}) ${e.id}`).join("\n"), data: { emails: rows } };
    },
  },
  {
    name: "list_audiences",
    title: "List audiences",
    description: "Who emails can go to: everyone, the lists with how many people each, and the topics people subscribe to.",
    inputSchema: { type: "object", properties: {} },
    readOnly: true,
    async run(ctx) {
      const [total, lists, topics] = await Promise.all([
        ctx.sb.rpc("audience_count", { p_ws: ctx.workspaceId }),
        ctx.sb.rpc("lists_overview", { p_ws: ctx.workspaceId }),
        ctx.sb.from("topics").select("id, name").eq("workspace_id", ctx.workspaceId).order("name"),
      ]);
      if (total.error || lists.error) throw dbError((total.error ?? lists.error)!);
      const ls = (lists.data ?? []) as { id: string; name: string; members: number }[];
      const ts = (topics.data ?? []) as { id: string; name: string }[];
      return {
        text: [`Everyone: ${total.data} people`, ...ls.map((l) => `List ${l.name}: ${l.members} people ${l.id}`), ...ts.map((t) => `Topic ${t.name} ${t.id}`)].join("\n"),
        data: { everyone: total.data, lists: ls, topics: ts },
      };
    },
  },
  {
    name: "create_email",
    title: "Write an email",
    description: `Write a new campaign email with Tia, in the workspace's brand and voice, from what it's about: Tia writes every word and lays it out. It's saved as a draft; change it with change_email, then send_test and schedule_campaign.`,
    inputSchema: { type: "object", properties: { about: { type: "string", description: "What the email is about: the news, the date, who it's for, where the button goes." }, name: { type: "string" } }, required: ["about"] },
    async run(ctx, args) {
      const about = typeof args.about === "string" ? args.about.trim().slice(0, 4000) : "";
      if (about.length < 8) throw new ToolError("Say what the email is about in a sentence or two.");
      const person = await keyPerson(ctx);
      const name = typeof args.name === "string" && args.name.trim() ? args.name.trim().slice(0, 200) : "Untitled email";
      const { data, error } = await ctx.sb.from("emails").insert({ workspace_id: ctx.workspaceId, name, kind: "broadcast", subject: "", preheader: "", html: "", text: "", doc: blank(), status: "draft", created_by: person.user }).select("id, name, subject, status, doc").single();
      if (error) throw dbError(error);
      const d = data as Draft;
      const r = await writeWithTia(ctx, d, about);
      return { text: `Wrote "${r.subject || name}". ${r.reply}\nOpen it: ${studio(d.id)}`, data: { id: d.id, subject: r.subject, changes: r.lines } };
    },
  },
  {
    name: "change_email",
    title: "Change an email",
    description: "Change a draft email with Tia by saying what to change: words, layout, a button, the subject.",
    inputSchema: { type: "object", properties: { email: { type: "string", description: "Email name or id." }, change: { type: "string" } }, required: ["email", "change"] },
    async run(ctx, args) {
      const d = await findEmail(ctx, args.email);
      if (d.status !== "draft") throw new ToolError(`${d.name} was sent, so it can't change.`);
      const change = typeof args.change === "string" ? args.change.trim().slice(0, 4000) : "";
      if (!change) throw new ToolError("Say what to change.");
      const r = await writeWithTia(ctx, d, change);
      return { text: `${r.reply}\nOpen it: ${studio(d.id)}`, data: { id: d.id, subject: r.subject, changes: r.lines } };
    },
  },
  {
    name: "send_test",
    title: "Send a test",
    description: "Send the email to the person who made this key, through the real sending path, marked [Test].",
    inputSchema: { type: "object", properties: { email: { type: "string" } }, required: ["email"] },
    async run(ctx, args) {
      const d = await findEmail(ctx, args.email);
      const person = await keyPerson(ctx);
      const why = readyProblem(await sendReady(ctx.sb, ctx.workspaceId));
      if (why) throw new ToolError(why);
      const built = await buildForSend(ctx.sb, ctx.workspaceId, readEmailDoc(d.doc ?? {}, { allowHtml: true }));
      if ("error" in built) throw new ToolError(built.error);
      const values = { kind: "test", name: "Test", subject: `[Test] ${(d.subject || d.name).slice(0, 190)}`, preheader: built.preheader, html: built.html, text: built.text, links: built.links, marketing: true };
      const { error } = await rpcOr<string>((fn, a) => ctx.sb.rpc(fn, a), "email_test_send", { p_ws: ctx.workspaceId, p_user: person.user, p_values: values }, async () => ({ data: null, error: { message: "Sending tests isn't set up yet." } }));
      if (error) throw dbError(error);
      return { text: `Sent a test of ${d.name} to the key's owner.`, data: { id: d.id } };
    },
  },
  {
    name: "schedule_campaign",
    title: "Send or schedule a campaign",
    description: "Send a draft now or at a time, to everyone or one list, optionally on a topic, optionally as an A/B test of subjects. Needs a key made by a workspace owner. Over 500 people, a person confirms it in the app.",
    inputSchema: {
      type: "object",
      properties: { email: { type: "string" }, list: { type: "string", description: "List name or id; leave out to send to everyone." }, topic: { type: "string", description: "Topic name or id." }, send_at: { type: "string", description: "When, as an ISO date and time; leave out to send now." },
        ab: {
          type: "object",
          description: "An A/B test: the draft's subject is version A; each subject here is another version (up to 3). A share of the audience gets the test, split evenly; after the wait the version with the best rate goes to everyone else (a tie or no signal sends A). Each version needs at least 25 people in the test.",
          properties: {
            subjects: { type: "array", items: { type: "string" }, description: "Subjects for versions B to D." },
            share: { type: "integer", description: "Percent of the audience in the test, 10 to 50 (default 20)." },
            wait_hours: { type: "integer", description: "1, 2, 4, 8, 12, 24 or 48 (default 4)." },
            by: { type: "string", enum: ["clicks", "opens"], description: "How the winner is picked (default clicks)." },
          },
          required: ["subjects"],
        },
      },
      required: ["email"],
    },
    async run(ctx, args) {
      const d = await findEmail(ctx, args.email);
      if (d.status !== "draft") throw new ToolError(`${d.name} isn't a draft (${d.status}).`);
      const person = await keyPerson(ctx);
      const named = async (table: "lists" | "topics", ref: unknown) => {
        if (typeof ref !== "string" || !ref.trim()) return null;
        const q = ctx.sb.from(table).select("id, name").eq("workspace_id", ctx.workspaceId);
        const { data } = isUuid(ref.trim()) ? await q.eq("id", ref.trim()) : await q.ilike("name", ref.trim().replace(/[%_\\]/g, "\\$&"));
        const row = ((data ?? []) as { id: string }[])[0];
        if (!row) throw new ToolError(`${table === "lists" ? "List" : "Topic"} ${ref} not found. Call list_audiences.`);
        return row.id;
      };
      const [list, topic] = await Promise.all([named("lists", args.list), named("topics", args.topic)]);
      const when = sendAtOf(args.send_at, Date.now());
      if ("error" in when) throw new ToolError(when.error);
      const { data: counts, error: e1 } = await ctx.sb.rpc("email_audience_counts", { p_ws: ctx.workspaceId, p_lists: list ? [list] : [], p_everyone: !list, p_topic: topic });
      if (e1) throw dbError(e1);
      const ready = Number((counts as { ready?: number } | null)?.ready ?? 0);
      const stop = campaignGuard({ role: person.role, ready, subject: d.subject });
      if (stop) throw new ToolError(stop === "confirm" ? `This goes to ${ready.toLocaleString("en-US")} people, so a person confirms it in the app: ${studio(d.id)}` : stop);
      const why = readyProblem(await sendReady(ctx.sb, ctx.workspaceId));
      if (why) throw new ToolError(why);
      const made = await buildForSend(ctx.sb, ctx.workspaceId, readEmailDoc(d.doc ?? {}, { allowHtml: true }), { subject: d.subject });
      if ("error" in made) throw new ToolError(made.error);
      // A newsletter issue carries its "View in browser" link (docs/newsletter-plan.md N2).
      const slug = topic ? ((await ctx.sb.rpc("newsletter_slug_for", { p_ws: ctx.workspaceId, p_topic: topic })).data as string | null) : null;
      const built = slug ? { ...made, html: addWebLink(made.html, issueUrl(APP_URL, slug, d.subject ?? "", d.id)) } : made;
      const ab = abOf(args.ab, built);
      const { data, error } = await ctx.sb.rpc("email_campaign_send", {
        p_ws: ctx.workspaceId,
        p_user: person.user,
        p_email: d.id,
        p_values: { subject: d.subject, preheader: built.preheader, html: built.html, text: built.text, links: built.links, lists: list ? [list] : [], everyone: !list, topic_id: topic, send_at: when.at, ab },
      });
      if (error) throw new ToolError(error.message.replace(/^.*?: /, ""));
      const r = data as { queued: number; status: string; test?: number };
      const warmInfo = (counts as { warm?: { domain: string; since: string; left_today: number } | null } | null)?.warm ?? null;
      const warm = warmDays(ready, warmInfo, when.at ? Date.parse(when.at) : Date.now());
      const spread = warm.days > 1 && warmInfo ? ` It goes out over ${warm.days} days, until ${warm.last.toISOString().slice(0, 10)}, while ${warmInfo.domain} warms up.` : "";
      return { text: `${d.name}: ${r.status === "scheduled" ? `scheduled for ${when.at}` : "sending now"} to ${r.queued.toLocaleString("en-US")} people (${ready.toLocaleString("en-US")} ready; the rest are held back by consent or unsubscribes when it goes).${spread}${r.test ? ` ${r.test.toLocaleString("en-US")} get the A/B test first; the winner goes to the rest after the wait.` : ""}\n${APP_URL}/emails`, data: r };
    },
  },
  {
    name: "send_email",
    title: "Send a transactional email",
    description:
      "Send one transactional email (a receipt, a reset link, a welcome) to one address, now. email is the ID shown on Email › Transactional; data fills its {{fields}}; idempotency_key makes a repeat send nothing. Not for campaigns or newsletters: use schedule_campaign.",
    inputSchema: {
      type: "object",
      properties: { email: { type: "string" }, to: { type: "string" }, data: { type: "object" }, idempotency_key: { type: "string" } },
      required: ["email", "to"],
    },
    async run(ctx, args) {
      try {
        // An agent with no person behind it asks first (T12): a preview and a link that sends it once approved.
        if (!ctx.userId) {
          const a = await askApproval(ctx.sb, ctx.workspaceId, ctx.keyId, APP_URL, "send_email", args);
          return { text: approvalText("send_email", a.preview, a.url), data: { approval: a.url, preview: a.preview } };
        }
        const r = await sendTransactional(ctx.sb, ctx.workspaceId, { email: args.email, to: args.to, data: args.data, key: args.idempotency_key });
        const line = r.status === "skipped" ? "Not sent: this address bounced, complained or was blocked." : r.repeat ? "Already sent with this key; nothing new went out." : "Queued.";
        return { text: `${line} Send ${r.id}.\n${APP_URL}/emails/transactional/logs`, data: r };
      } catch (e) {
        if (e instanceof TxError) throw new ToolError(e.message);
        throw e;
      }
    },
  },
  {
    name: "email_results",
    title: "Email results",
    description: "What one campaign led to: delivered, opened, clicked, meetings booked and forms filled within 7 days of a click, unsubscribes and bounces, and for an A/B test each version and the winner.",
    inputSchema: { type: "object", properties: { email: { type: "string" } }, required: ["email"] },
    readOnly: true,
    async run(ctx, args) {
      const d = await findEmail(ctx, args.email);
      const { data, error } = await ctx.sb.rpc("email_campaigns", { p_ws: ctx.workspaceId });
      if (error) throw dbError(error);
      const c = ((data ?? []) as Record<string, number | string>[]).find((x) => x.id === d.id);
      if (!c) throw new ToolError(`No results for ${d.name}.`);
      return {
        text: `${d.name} (${c.status}): sent ${c.sent}, delivered ${c.delivered}, opened ${c.opened}, clicked ${c.clicked}, ${c.meetings} meetings booked, ${c.forms} forms filled, ${c.unsubscribed} unsubscribed, ${Number(c.bounced) + Number(c.complained)} bounced or marked as spam.\n${studio(d.id)}`,
        data: c,
      };
    },
  },
  ...txTools(),
];

/** Transactional emails for agents (docs/transactional-newsletter-v4-plan.md T12). TxError becomes the tool's error. */
function txTools(): Tool<ApiCaller>[] {
  const told = async <T,>(f: () => Promise<T>): Promise<T> => {
    try {
      return await f();
    } catch (e) {
      if (e instanceof TxError) throw new ToolError(e.message);
      throw e;
    }
  };
  return [
    {
      name: "preview_email",
      title: "Preview a transactional email",
      description: "The transactional email as it would go with this data: subject, preview text and plain text, the fields it still needs, and a link to it in the app. data defaults to the email's sample event.",
      inputSchema: { type: "object", properties: { email: { type: "string" }, data: { type: "object" } }, required: ["email"] },
      readOnly: true,
      run: (ctx, args) =>
        told(async () => {
          const p = await previewTx(ctx.sb, ctx.workspaceId, args.email, args.data);
          const missing = p.missing.length ? `\nMissing data: ${p.missing.join(", ")}.` : "";
          return { text: `Subject: ${p.subject}\nPreview: ${p.preheader}\n\n${p.text}${missing}\n${APP_URL}/emails/transactional`, data: { email: p.email, subject: p.subject, preheader: p.preheader, text: p.text, missing: p.missing } };
        }),
    },
    {
      name: "list_sends",
      title: "List transactional sends",
      description: "The newest transactional sends, with each one's status. Filter by email ID, to address or status (queued, sent, delivered, bounced, complained, failed, skipped). limit is 1 to 100, 20 by default.",
      inputSchema: { type: "object", properties: { email: { type: "string" }, to: { type: "string" }, status: { type: "string" }, limit: { type: "number" } } },
      readOnly: true,
      run: (ctx, args) =>
        told(async () => {
          const rows = await listSends(ctx.sb, ctx.workspaceId, args);
          return { text: rows.length ? rows.map((r) => `${r.id} ${r.email ?? ""} to ${r.to}: ${r.status}${r.reason ? ` (${r.reason})` : ""}, ${r.created_at}`).join("\n") : "No sends.", data: rows };
        }),
    },
    {
      name: "get_send",
      title: "Get one send",
      description: "One transactional send by its id: status, why it wasn't sent, and when it was sent, delivered, opened and clicked.",
      inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] },
      readOnly: true,
      run: (ctx, args) =>
        told(async () => {
          const s = await getSend(ctx.sb, ctx.workspaceId, typeof args.id === "string" ? args.id : "");
          if (!s) throw new ToolError("Send not found.");
          return { text: `${s.id} ${s.email ?? ""} to ${s.to}: ${s.status}${s.reason ? ` (${s.reason})` : ""}.\n${APP_URL}/emails/transactional/logs/${s.id}`, data: s };
        }),
    },
    {
      name: "send_test_email",
      title: "Send a test of a transactional email",
      description: "Send a test of one transactional email to up to 5 addresses. data defaults to the email's sample event. Waits for approval in the app unless a person is asking.",
      inputSchema: { type: "object", properties: { email: { type: "string" }, to: { type: "array", items: { type: "string" } }, data: { type: "object" } }, required: ["email", "to"] },
      run: (ctx, args) =>
        told(async () => {
          if (!ctx.userId) {
            const a = await askApproval(ctx.sb, ctx.workspaceId, ctx.keyId, APP_URL, "send_test_email", args);
            return { text: approvalText("send_test_email", a.preview, a.url), data: { approval: a.url, preview: a.preview } };
          }
          const sent = await sendTestTx(ctx.sb, ctx.workspaceId, { email: args.email, to: args.to, data: args.data });
          return { text: `Test sent to ${sent.length} ${sent.length === 1 ? "address" : "addresses"}.\n${APP_URL}/emails/transactional/logs`, data: sent };
        }),
    },
  ];
}

const AB_MAX_SUBJECTS = 3;
const AB_SUBJECT_MAX = 300;
/** schedule_campaign's ab argument as email_campaign_send takes it: each subject a version with the draft's content. */
function abOf(raw: unknown, built: { html: string; text: string; links: string[]; preheader: string }): object | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as { subjects?: unknown; share?: unknown; wait_hours?: unknown; by?: unknown };
  const subjects = (Array.isArray(r.subjects) ? r.subjects : []).filter((x): x is string => typeof x === "string" && x.trim() !== "").map((x) => x.trim().slice(0, AB_SUBJECT_MAX));
  if (!subjects.length) throw new ToolError("Give at least one subject for version B.");
  if (subjects.length > AB_MAX_SUBJECTS) throw new ToolError("Test up to 4 versions: the draft's subject and 3 more.");
  return {
    share: typeof r.share === "number" ? r.share : null,
    wait_hours: typeof r.wait_hours === "number" ? r.wait_hours : null,
    by: r.by === "opens" ? "opens" : "clicks",
    versions: subjects.map((subject) => ({ subject, preheader: built.preheader, html: built.html, text: built.text, links: built.links })),
  };
}
