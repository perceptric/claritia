import "server-only";
import type { ApiCaller } from "../apiAuth.ts";
import { emailMade } from "../agent/made.ts";
import { readEmailDoc, newBlock, newSection, type EmailDoc } from "../design/email/doc.ts";
import { readyProblem, sendReady } from "../email/ready.ts";
import { claudeChat } from "../forms/claude.ts";
import { ToolError, type Tool } from "../mcpProtocol.ts";
import { rpcOr } from "../rpcCompat.ts";
import { APP_URL } from "../site.ts";
import { campaignGuard, sendAtOf } from "./guard.ts";
import { warmDays } from "./warm.ts";
import { buildForSend, emailChatParts, emailChatTurn } from "./server.ts";
import { sayTime, teamZone, timesIn } from "../teamTime.ts";
import { isUuid } from "../uuid.ts";
import { dbError } from "../errors.ts";
import { draftIdFor, dropDraftId, emailAround, PIECE_ARG, pieceOf, pieceWritten } from "../campaigns/pieceLink.ts";
import type { Item } from "../campaigns/shape.ts";
import { placeInSeries } from "../design/email/series.ts";

// Emails on the MCP server (docs/email-studio-plan.md Part 9), so ChatGPT, Claude and other agents can write a
// campaign with Tia, test it, schedule it and read what it led to. The same rules as the app: drafts change, sent
// emails don't; every send passes the same checks; a send needs a key made by a workspace owner, and one to more than
// 500 people is confirmed by a person in the app.

type Draft = { id: string; name: string; subject: string; status: string; doc: unknown; draft_rev: number };

/** The key's maker and their role: who the agent acts for. */
export async function keyPerson(ctx: ApiCaller): Promise<{ user: string; role: string | null }> {
  const { data: key } = ctx.userId ? { data: { created_by: ctx.userId } } : await ctx.sb.from("api_keys").select("created_by").eq("id", ctx.keyId).maybeSingle();
  const user = (key as { created_by?: string | null } | null)?.created_by ?? null;
  if (!user) throw new ToolError("This key has no person behind it. Make a new key in Settings.");
  const { data: m } = await ctx.sb.from("workspace_members").select("role").eq("workspace_id", ctx.workspaceId).eq("user_id", user).maybeSingle();
  return { user, role: (m as { role?: string } | null)?.role ?? null };
}

const DRAFT = "id, name, subject, status, doc, draft_rev";
async function findEmail(ctx: ApiCaller, ref: unknown): Promise<Draft> {
  if (typeof ref !== "string" || !ref.trim()) throw new ToolError("Pass email: the email's name or id.");
  const q = ctx.sb.from("emails").select(DRAFT).eq("workspace_id", ctx.workspaceId).eq("kind", "broadcast").neq("status", "archived");
  const { data, error } = isUuid(ref.trim()) ? await q.eq("id", ref.trim()) : await q.ilike("name", ref.trim().replace(/[%_\\]/g, "\\$&"));
  if (error) throw dbError(error);
  const rows = (data ?? []) as Draft[];
  if (!rows.length) throw new ToolError(`Email ${ref} not found. Call list_emails to see them.`);
  if (rows.length > 1) throw new ToolError(`More than one email is called ${ref}. Pass its id.`);
  return rows[0]!;
}

const DUPLICATE = "23505";
/** A new empty draft, under `id` when a campaign's piece has already set one. */
const addDraft = (ctx: ApiCaller, name: string, user: string, id?: string) =>
  ctx.sb.from("emails").insert({ ...(id ? { id } : {}), workspace_id: ctx.workspaceId, name, kind: "broadcast", subject: "", preheader: "", html: "", text: "", doc: blank(), status: "draft", created_by: user }).select(DRAFT).single();

/** The draft a piece of a campaign points at, made when it isn't there: a retry gets the one the first try made. */
async function pieceDraft(ctx: ApiCaller, item: Item, name: string, user: string): Promise<Draft> {
  const id = await draftIdFor(ctx.sb, ctx.workspaceId, item);
  const read = async () => {
    const { data, error } = await ctx.sb.from("emails").select(DRAFT).eq("id", id).eq("workspace_id", ctx.workspaceId).maybeSingle();
    if (error) throw dbError(error);
    return data as Draft | null;
  };
  const had = await read();
  if (had) return had;
  const { data, error } = await addDraft(ctx, name, user, id);
  if (!error) return data as Draft;
  const theirs = error.code === DUPLICATE ? await read() : null;
  if (theirs) return theirs;
  await dropDraftId(ctx.sb, ctx.workspaceId, item, id);
  throw dbError(error);
}

const blank = (): EmailDoc => ({ ...readEmailDoc({}), sections: [newSection([newBlock("footer")])] });
/** Somebody has started on it: a subject, or anything above the footer. */
const begun = (d: Draft) => !!d.subject || readEmailDoc(d.doc ?? {}, { allowHtml: true }).sections.some((s) => s.columns.some((c) => c.blocks.some((b) => b.type !== "footer")));
const studio = (id: string) => `${APP_URL}/emails/campaigns/${id}`;

/**
 * One turn with Tia on a draft: the words change the email; the draft saves with the new subject. When someone changed
 * it while she wrote, theirs stays and she makes the change again on it, once.
 */
async function writeWithTia(ctx: ApiCaller, d: Draft, words: string, again = true): Promise<{ name: string; subject: string; reply: string; lines: string[] }> {
  const model = claudeChat();
  if (!model) throw new ToolError("The AI isn't set up on the server.");
  const doc = d.doc ? readEmailDoc(d.doc, { allowHtml: true }) : blank();
  const parts = await emailChatParts(ctx.sb, ctx.workspaceId, doc);
  const r = await emailChatTurn(ctx.sb, model, ctx.workspaceId, { doc, ...parts, subject: d.subject, history: [], confirmed: true }, words);
  if (r.ask) throw new ToolError(`Tia asks: ${r.ask.question} (${r.ask.choices.join(", ")}). Call change_email with the answer.`);
  const subject = r.subject || d.subject;
  const name = d.name === "Untitled email" && subject ? subject.slice(0, 200) : d.name;
  const { data, error } = await ctx.sb.from("emails").update({ doc: r.doc, subject: subject.slice(0, 300), preheader: r.doc.settings.preheader ?? "", name, draft_rev: d.draft_rev + 1, updated_at: new Date().toISOString() }).eq("id", d.id).eq("status", "draft").eq("draft_rev", d.draft_rev).select("id");
  if (error) throw dbError(error);
  if (!data?.length) {
    const now = await findEmail(ctx, d.id);
    if (now.status !== "draft") throw new ToolError(`${now.name} was sent meanwhile, so it can't change.`);
    if (!again) throw new ToolError(`Someone is changing ${now.name} right now, so nothing was changed. Try again when they're done.`);
    return writeWithTia(ctx, now, words, false);
  }
  await pieceWritten(ctx.sb, ctx.workspaceId, d.id);
  return { name, subject, reply: r.reply, lines: r.lines };
}

/** What schedule_campaign was asked to send, looked up and checked: the draft, who gets it and when. */
async function sendOf(ctx: ApiCaller, args: Record<string, unknown>) {
  const d = await findEmail(ctx, args.email);
  if (d.status !== "draft") throw new ToolError(`${d.name} isn't a draft (${d.status}).`);
  const named = async (table: "lists" | "topics", ref: unknown) => {
    if (typeof ref !== "string" || !ref.trim()) return null;
    const q = ctx.sb.from(table).select("id, name").eq("workspace_id", ctx.workspaceId);
    const { data } = isUuid(ref.trim()) ? await q.eq("id", ref.trim()) : await q.ilike("name", ref.trim().replace(/[%_\\]/g, "\\$&"));
    const row = ((data ?? []) as { id: string; name: string }[])[0];
    if (!row) throw new ToolError(`${table === "lists" ? "List" : "Topic"} ${ref} not found. Call list_audiences.`);
    return row;
  };
  const [person, list, topic, zone] = await Promise.all([keyPerson(ctx), named("lists", args.list), named("topics", args.topic), ctx.zone ?? teamZone(ctx.sb, ctx.workspaceId)]);
  const when = sendAtOf(timesIn({ send_at: args.send_at }, zone).send_at, Date.now());
  if ("error" in when) throw new ToolError(when.error);
  const { data: counts, error } = await ctx.sb.rpc("email_audience_counts", { p_ws: ctx.workspaceId, p_lists: list ? [list.id] : [], p_everyone: !list, p_topic: topic?.id ?? null });
  if (error) throw dbError(error);
  const ready = Number((counts as { ready?: number } | null)?.ready ?? 0);
  const stop = campaignGuard({ role: person.role, ready, subject: d.subject });
  if (stop) throw new ToolError(stop === "confirm" ? `This goes to ${ready.toLocaleString("en-US")} people, so a person confirms it in the app: ${studio(d.id)}` : stop);
  return { d, person, list, topic, zone, at: when.at, counts, ready };
}

export const emailTools: Tool<ApiCaller>[] = [
  {
    name: "list_emails",
    title: "List emails",
    description: "The workspace's campaigns with their state (draft, scheduled, sending, paused, sent) and results: sent, opened, clicked and forms filled.",
    inputSchema: { type: "object", properties: {} },
    readOnly: true,
    async run(ctx) {
      const { data, error } = await ctx.sb.rpc("email_campaigns", { p_ws: ctx.workspaceId });
      if (error) throw dbError(error);
      const rows = (data ?? []) as { id: string; name: string; status: string; sent: number; opened: number; clicked: number; forms: number }[];
      if (!rows.length) return { text: "No emails yet. Write one with create_email.", data: { emails: [] } };
      return { text: rows.map((e) => `${e.name} (${e.status}${e.sent ? `, sent ${e.sent}, opened ${e.opened}, clicked ${e.clicked}, ${e.forms} forms` : ""}) ${e.id}`).join("\n"), data: { emails: rows } };
    },
  },
  {
    name: "list_audiences",
    scope: "lists:read",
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
    description: `Write a new campaign email with Tia, in the workspace's brand and voice, from what it's about: her email writer writes every word and lays it out. The writer sees only the brand and what you pass in about, so put everything the person said in there. Never add a fact or an address they didn't give; say what's still unknown. It's saved as a draft; change it with change_email, then send_test and schedule_campaign.`,
    about: "Write a new campaign email in the workspace's brand and voice, from a brief. Tia, Claritia's AI writer, writes the words and lays it out from the brand and the brief alone. It's saved as a draft and isn't sent.",
    inputSchema: { type: "object", properties: { about: { type: "string", description: "The whole brief, in the person's own words where you have them: the news, who gets it, the one step, dates, prices, codes, the form or page the button opens, and any wishes on tone or layout." }, name: { type: "string" }, piece: PIECE_ARG }, required: ["about"] },
    async run(ctx, args) {
      const about = typeof args.about === "string" ? args.about.trim().slice(0, 4000) : "";
      if (about.length < 8) throw new ToolError("Say what the email is about in a sentence or two.");
      const person = await keyPerson(ctx);
      const asked = typeof args.name === "string" ? args.name.trim().slice(0, 200) : "";
      const item = await pieceOf(ctx, "email", args.piece, asked);
      const name = asked || item?.title || "Untitled email";
      let d: Draft;
      let brief = about;
      if (item) {
        d = await pieceDraft(ctx, item, name, person.user);
        // Written already, by an earlier try or by a person: it stays as it is.
        if (begun(d) || d.status !== "draft") return { text: `${item.title} is written already: ${d.name}. Change it with change_email.\nOpen it: ${studio(d.id)}`, data: { id: d.id, subject: d.subject, made: [emailMade("Made", d)] } };
        const { titles, at } = await emailAround(ctx.sb, ctx.workspaceId, item);
        if (titles.length > 1) brief = `${about}\n\nThis is email ${at + 1} of ${titles.length} in a campaign:\n${titles.map((t, i) => `${i + 1}. ${t}`).join("\n")}\n${placeInSeries(at)}`;
      } else {
        const { data, error } = await addDraft(ctx, name, person.user);
        if (error) throw dbError(error);
        d = data as Draft;
      }
      const r = await writeWithTia(ctx, d, brief);
      return { text: `Wrote "${r.subject || name}". ${r.reply}\nOpen it: ${studio(d.id)}`, data: { id: d.id, subject: r.subject, changes: r.lines, made: [emailMade("Made", { id: d.id, name: r.name })] } };
    },
  },
  {
    name: "change_email",
    title: "Change an email",
    description: "Change a draft email by saying what to change: words, layout, a button, the subject. The writer sees the email and what you pass, and nothing else from the chat, so include the exact new words, dates or numbers. Ask for only what the person asked for.",
    about: "Change a draft email by describing the change: words, layout, a button, the subject. Tia, Claritia's AI writer, makes it from the email and the description alone. An email that was sent can't change.",
    inputSchema: { type: "object", properties: { email: { type: "string", description: "Email name or id." }, change: { type: "string" } }, required: ["email", "change"] },
    destructive: true,
    async run(ctx, args) {
      const d = await findEmail(ctx, args.email);
      if (d.status !== "draft") throw new ToolError(`${d.name} was sent, so it can't change.`);
      const change = typeof args.change === "string" ? args.change.trim().slice(0, 4000) : "";
      if (!change) throw new ToolError("Say what to change.");
      const r = await writeWithTia(ctx, d, change);
      return { text: `${r.reply}\nOpen it: ${studio(d.id)}`, data: { id: d.id, subject: r.subject, changes: r.lines, made: [emailMade("Changed", { id: d.id, name: r.name })] } };
    },
  },
  {
    name: "send_test",
    title: "Send a test",
    description: "Send the email to the person who made this key, through the real sending path, marked [Test].",
    about: "Send the email to the signed-in person alone, through the real sending path, marked [Test].",
    inputSchema: { type: "object", properties: { email: { type: "string" } }, required: ["email"] },
    openWorld: true,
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
    about: "Send a draft email to real people, now or at a set time: everyone or one list, optionally on a topic, optionally as an A/B test of subjects. A sent email can't be taken back. Only a workspace owner can send, and a send to more than 500 people has to be confirmed by a person in Claritia.",
    inputSchema: {
      type: "object",
      properties: { email: { type: "string" }, list: { type: "string", description: "List name or id; leave out to send to everyone." }, topic: { type: "string", description: "Topic name or id." }, send_at: { type: "string", description: "When, as an ISO date and time. With no offset it's in the workspace's time zone. Leave out to send now." },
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
    destructive: true,
    openWorld: true,
    async confirm(ctx, args) {
      const s = await sendOf(ctx, args);
      const ab = (args.ab as { subjects?: unknown[] } | undefined)?.subjects?.length ?? 0;
      return {
        args: { ...args, email: s.d.id, ...(s.list ? { list: s.list.id } : {}), ...(s.topic ? { topic: s.topic.id } : {}), ...(s.at ? { send_at: s.at } : {}) },
        summary: [
          `${s.at ? "Schedule" : "Send"} ${s.d.name}`,
          `to ${s.list ? `the list ${s.list.name}` : "everyone"}${s.topic ? ` on the topic ${s.topic.name}` : ""}: ${s.ready.toLocaleString("en-US")} ${s.ready === 1 ? "person" : "people"}`,
          s.at ? sayTime(s.at, s.zone) : "now",
          ...(ab ? [`A/B test of ${ab + 1} subjects`] : []),
        ].join(" · "),
      };
    },
    async run(ctx, args) {
      const { d, person, list, topic, at, zone, counts, ready } = await sendOf(ctx, args);
      const why = readyProblem(await sendReady(ctx.sb, ctx.workspaceId));
      if (why) throw new ToolError(why);
      const built = await buildForSend(ctx.sb, ctx.workspaceId, readEmailDoc(d.doc ?? {}, { allowHtml: true }), { subject: d.subject });
      if ("error" in built) throw new ToolError(built.error);
      const ab = abOf(args.ab, built);
      const { data, error } = await ctx.sb.rpc("email_campaign_send", {
        p_ws: ctx.workspaceId,
        p_user: person.user,
        p_email: d.id,
        p_values: { subject: d.subject, preheader: built.preheader, html: built.html, text: built.text, links: built.links, lists: list ? [list.id] : [], everyone: !list, topic_id: topic?.id ?? null, send_at: at, ab },
      });
      if (error) throw new ToolError(error.message.replace(/^.*?: /, ""));
      const r = data as { queued: number; status: string; test?: number };
      const warmInfo = (counts as { warm?: { domain: string; since: string; left_today: number } | null } | null)?.warm ?? null;
      const warm = warmDays(ready, warmInfo, at ? Date.parse(at) : Date.now());
      const spread = warm.days > 1 && warmInfo ? ` It goes out over ${warm.days} days, until ${warm.last.toISOString().slice(0, 10)}, while ${warmInfo.domain} warms up.` : "";
      return { text: `${d.name}: ${r.status === "scheduled" ? `scheduled for ${sayTime(at!, zone)}` : "sending now"} to ${r.queued.toLocaleString("en-US")} people (${ready.toLocaleString("en-US")} ready; the rest are held back by consent or unsubscribes when it goes).${spread}${r.test ? ` ${r.test.toLocaleString("en-US")} get the A/B test first; the winner goes to the rest after the wait.` : ""}\n${APP_URL}/emails`, data: { ...r, made: [emailMade(r.status === "scheduled" ? "Scheduled" : "Sending", d)] } };
    },
  },
  {
    name: "email_results",
    scope: "reports:read",
    title: "Email results",
    description: "What one campaign led to: delivered, opened, clicked, forms filled within 7 days of a click, unsubscribes and bounces, and for an A/B test each version and the winner.",
    inputSchema: { type: "object", properties: { email: { type: "string" } }, required: ["email"] },
    readOnly: true,
    async run(ctx, args) {
      const d = await findEmail(ctx, args.email);
      const { data, error } = await ctx.sb.rpc("email_campaigns", { p_ws: ctx.workspaceId });
      if (error) throw dbError(error);
      const c = ((data ?? []) as Record<string, number | string>[]).find((x) => x.id === d.id);
      if (!c) throw new ToolError(`No results for ${d.name}.`);
      return {
        text: `${d.name} (${c.status}): sent ${c.sent}, delivered ${c.delivered}, opened ${c.opened}, clicked ${c.clicked}, ${c.forms} forms filled, ${c.unsubscribed} unsubscribed, ${Number(c.bounced) + Number(c.complained)} bounced or marked as spam.\n${studio(d.id)}`,
        data: c,
      };
    },
  },
];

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
