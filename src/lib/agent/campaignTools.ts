import "server-only";
// Tia's campaign tools (docs/tia-campaigns-plan.md Part 1): the campaign and its pieces and tasks, her memory, her
// skills, and the social posts (Capybaroar) and blog posts (Arrowsterr) she writes into the team's own apps. Each
// tool that makes or changes something returns `data.made`, which the chat shows as links under Tia's reply.

import type { ApiCaller } from "../apiAuth.ts";
import { ToolError, type Tool } from "../mcpProtocol.ts";
import { addItem, addNote, addTask, createPlan, findItem, findPlan, getPlan, listNotes, listPlans, removeItem, removeNote, updateItem, updatePlan, updateTask } from "../campaigns/server.ts";
import { cleanNoteText, KIND_LABEL, NOTE_KINDS, PLAN_STATUSES, ITEM_KINDS, ITEM_STATUSES, type Item, type NoteKind, type Plan } from "../campaigns/shape.ts";
import { UserError } from "../errors.ts";
import { skillOf, SKILLS } from "./skills.ts";
import { suiteCall, suiteKey, SUITE_CONNECT, SUITE_LABEL, type SuiteApp, type SuiteResult } from "./suite.ts";

export type Made = { verb: "Made" | "Changed" | "Saved"; kind: string; name: string; href: string };
const planHref = (p: Pick<Plan, "id">) => `/campaigns/${p.id}`;
const itemHref = (i: Pick<Item, "id" | "plan_id">) => `/campaigns/${i.plan_id}/piece/${i.id}`;
const madeItem = (verb: Made["verb"], i: Item): Made => ({ verb, kind: KIND_LABEL[i.kind], name: i.title, href: itemHref(i) });
const DAY_MS = 86_400_000;
const WEEK = 7;
const DEFAULT_DAYS = 30;
const QUARTER = 90;
const RESULT_DAYS = [WEEK, DEFAULT_DAYS, QUARTER];
/** "2026-11-12T09:00:00.000Z" → "2026-11-12 09:00". */
const MINUTE_CHARS = 16;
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
const itemLine = (i: Item) => `- ${KIND_LABEL[i.kind]}: ${i.title} [${i.status}${i.goes_out ? `, ${i.goes_out.slice(0, MINUTE_CHARS).replace("T", " ")}` : ""}${i.channel ? `, ${i.channel}` : ""}${i.app !== "claritia" ? `, in ${SUITE_LABEL[i.app as SuiteApp]}` : ""}${i.made_by === "person" ? ", changed by a person" : ""}] ${i.id}`;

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
          f.items.length ? `Pieces:\n${f.items.map(itemLine).join("\n")}` : "No pieces yet.",
          f.tasks.length ? `Tasks:\n${f.tasks.map((t) => `- [${t.done ? "x" : " "}] ${t.text}${t.who ? ` (${t.who})` : ""} ${t.id}`).join("\n")}` : "",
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
        brief: { type: "string", description: "Who it's for, the one action, the offer, key dates, tone. Plain lines." },
        audience: { type: "array", items: { type: "string" }, description: "Lists or segments by name." },
        channels: { type: "array", items: { type: "string" }, description: "Like email, linkedin, x, blog." },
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
    description: "Put a piece on a campaign's calendar: an email, social post, blog post, form, landing page, workflow, meeting or other. ref is its id in its own app when it exists.",
    inputSchema: {
      type: "object",
      properties: {
        campaign: { type: "string" },
        kind: { type: "string", enum: [...ITEM_KINDS] },
        title: { type: "string" },
        goes_out: { type: "string", description: "ISO 8601 time with an offset." },
        channel: { type: "string", description: "Like email, linkedin, x, blog." },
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
  {
    name: "add_task",
    title: "Add a task",
    description: "Add a task a person must do for a campaign, with who and when.",
    inputSchema: { type: "object", properties: { campaign: { type: "string" }, text: { type: "string" }, who: { type: "string" }, due: { type: "string", description: "YYYY-MM-DD" } }, required: ["campaign", "text"] },
    run: (ctx, a) =>
      guard(async () => {
        const p = await findPlan(ctx.sb, ctx.workspaceId, a.campaign);
        const t = await addTask(ctx.sb, ctx.workspaceId, p.id, args(a));
        return { text: `Added task: ${t.text}. ${t.id}` };
      }),
  },
  {
    name: "check_task",
    title: "Tick a task",
    description: "Mark a campaign task done or not done.",
    inputSchema: { type: "object", properties: { task: { type: "string" }, done: { type: "boolean" } }, required: ["task", "done"] },
    run: (ctx, a) =>
      guard(async () => {
        const t = await updateTask(ctx.sb, ctx.workspaceId, a.task, { done: a.done === true });
        return { text: `${t.text}: ${t.done ? "done" : "not done"}.` };
      }),
  },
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
    name: "read_skill",
    title: "Read a skill",
    description: `Read one of your skills before doing that kind of work: ${SKILLS.map((s) => s.name).join(", ")}.`,
    inputSchema: { type: "object", properties: { name: { type: "string", enum: SKILLS.map((s) => s.name) } }, required: ["name"] },
    readOnly: true,
    async run(_ctx, a) {
      const s = skillOf(a.name);
      if (!s) throw new ToolError(`No skill called ${String(a.name)}.`);
      return { text: s.body };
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
        title: { type: "string", description: "A short name for the calendar, like 'LinkedIn thread'." },
        channel_ids: { type: "array", items: { type: "string" } },
        network: { type: "string", description: "The network, like linkedin or x, for the calendar." },
        text: { type: "string", description: "The post, or the thread's first post." },
        thread: { type: "array", items: { type: "string" }, description: "The thread's next posts, in order." },
        publish_at: { type: "string", description: "When it should go out, ISO 8601 with an offset." },
      },
      required: ["channel_ids", "text", "publish_at"],
    },
    run: async (ctx, a) => {
      const thread = arr(a.thread).filter((t): t is string => typeof t === "string" && t.trim() !== "").map((t) => ({ text: t }));
      const post = { channel_ids: arr(a.channel_ids), text: text(a.text), publish_at: text(a.publish_at), mode: "draft", ...(thread.length ? { thread } : {}) };
      const r = await onApp(ctx, "capybaroar", "create_posts", { posts: [post] });
      const id = postIdOf(r.json);
      const title = text(a.title) || `${text(a.network) || "Social"} ${thread.length ? "thread" : "post"}`;
      const i = await pieceFor(ctx, a.campaign, { kind: "social", app: "capybaroar", title, channel: text(a.network), goes_out: a.publish_at, status: "draft", ref: id });
      return { text: `Saved as a social draft${id ? ` (${id})` : ""}. Nothing is sent.`, data: { post: r.json, ...(i ? { piece: i, made: [madeItem("Made", i)] } : {}) } };
    },
  },
  {
    name: "social_change",
    title: "Change a social post",
    description: "Change a social post that hasn't gone out: its text, thread, channels or time. A draft stays a draft.",
    inputSchema: {
      type: "object",
      properties: { id: { type: "string" }, text: { type: "string" }, thread: { type: "array", items: { type: "string" } }, channel_ids: { type: "array", items: { type: "string" } }, publish_at: { type: "string" } },
      required: ["id"],
    },
    run: async (ctx, a) => {
      const thread = a.thread === undefined ? undefined : arr(a.thread).filter((t): t is string => typeof t === "string").map((t) => ({ text: t }));
      const patch = Object.fromEntries(Object.entries({ id: text(a.id), text: a.text, thread, channel_ids: a.channel_ids, publish_at: a.publish_at }).filter(([, v]) => v !== undefined));
      const r = await onApp(ctx, "capybaroar", "update_post", patch);
      const i = await movePiece(ctx, "capybaroar", text(a.id), a.publish_at ? { goes_out: a.publish_at } : {}).catch(() => null);
      return { text: "Changed the post.", data: { post: r.json, ...(i ? { made: [madeItem("Changed", i)] } : {}) } };
    },
  },
  {
    name: "social_schedule",
    title: "Schedule a social post",
    description: "Schedule a social post to go out at publish_at. The person confirms on a card.",
    inputSchema: { type: "object", properties: { id: { type: "string" }, publish_at: { type: "string" } }, required: ["id", "publish_at"] },
    run: async (ctx, a) => {
      await onApp(ctx, "capybaroar", "update_post", { id: text(a.id), publish_at: text(a.publish_at), mode: "schedule" });
      await movePiece(ctx, "capybaroar", text(a.id), { status: "scheduled", goes_out: a.publish_at }).catch(() => null);
      return { text: `Scheduled for ${text(a.publish_at)}.` };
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
