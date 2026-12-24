// A stand-in for the social service (Capybaroar's partner and v1 APIs) for Social's check (scripts/social-check.ts):
// a made-up company's accounts, five weeks of posts with pictures, results and comments. It remembers what the screens
// change, so a drag, an approval or a delete can be read back.

import { createServer, type IncomingMessage } from "node:http";
import { PICTURES } from "./pictures.ts";

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
type Row = [day: number, time: string, nets: string, picture: string, status: string, campaign: string, tia: boolean, text: string];
/** Posts by days from today. */
const ROWS: Row[] = [
  [-28, "18:00", "instagram facebook", "quay", "published", "", false, "The lanterns on the quay go on at four now. Come for the light, stay for the chowder."],
  [-25, "11:00", "instagram", "boats", "published", "stay", true, "Six in the morning, two boats out, nobody talking. This is the good part."],
  [-23, "09:00", "instagram facebook", "lights", "published", "", false, "The tree is up. It took four people, one ladder and a long talk about where the star goes."],
  [-21, "18:00", "instagram facebook", "quay", "published", "wed", true, "Forty guests, one dock and the last of the afternoon sun. Winter weddings start at three so you get this light in every photo."],
  [-20, "12:00", "instagram", "oysters", "published", "", false, "Loch oysters, landed this morning. Two dozen on the bar until they're gone."],
  [-18, "11:00", "instagram", "boats", "published", "stay", true, "Rowing clubs: there's room in the boathouse for eight shells and beds upstairs for the crew."],
  [-16, "09:00", "linkedin", "hall", "published", "", false, "January away days have two dates left. The hall seats sixty, the wifi holds up, and lunch comes from the kitchen next door."],
  [-16, "18:00", "instagram facebook", "table", "published", "nye", true, "One long table for New Year's Eve. Five courses, then everyone out on the dock at midnight."],
  [-14, "18:00", "instagram", "arch", "published", "wed", false, "Hana and Leo said yes to a December date. The flowers survived the wind. Just about."],
  [-13, "12:00", "facebook instagram", "fire", "published", "nye", true, "Fireworks over the water at midnight. The best seats are the ones already at our table."],
  [-11, "11:00", "instagram", "cabin", "published", "stay", true, "Two nights, one blanket each, and a window that does most of the work."],
  [-9, "09:00", "linkedin facebook", "hall", "published", "", false, "Northline Freight handed out twelve awards here last week. Thank you for having us in the room."],
  [-8, "12:00", "instagram", "soup", "published", "", false, "Squash soup, brown butter, bread from this morning. It's that kind of Wednesday."],
  [-7, "18:00", "instagram facebook", "lights", "published", "nye", true, "Two weeks to go. Eight seats left at the long table."],
  [-6, "12:00", "instagram", "oysters", "published", "", false, "Friday oysters are back. First come, first shucked."],
  [-4, "11:00", "instagram facebook", "snow", "published", "", false, "First snow on the boathouse. We went outside to take one photo and stayed an hour."],
  [-2, "09:00", "x", "", "failed", "nye", false, "Four seats left for New Year's Eve at the quay. Five courses, one long table, fireworks at midnight."],
  [-2, "18:00", "instagram facebook", "table", "published", "nye", true, "The menu is set: oysters, squash, venison, a cheese we argued about, and something on fire."],
  [-1, "12:00", "instagram", "swim", "published", "", false, "Today's water: five degrees. Today's swimmers: Moira and Jean, as ever."],
  [0, "09:00", "instagram facebook", "lights", "published", "", false, "We close at four today. The kitchen has mince pies for anyone walking past."],
  [0, "18:00", "instagram facebook", "snow", "scheduled", "", false, "Merry Christmas from everyone on the quay. See you on the 26th."],
  [2, "10:00", "instagram", "boats", "scheduled", "", false, "Boxing Day walk, ten o'clock, from the slipway. Dogs welcome, hats advised."],
  [3, "11:00", "instagram facebook", "cabin", "draft", "stay", true, "The week nobody knows what day it is. We have two cabins free until the 30th, and no clocks in either."],
  [5, "09:00", "linkedin", "hall", "draft", "", true, "Planning the first away day of 2027? The hall is free on 14 and 21 January. Tell us how many chairs and we'll do the rest."],
  [5, "18:00", "instagram facebook", "fire", "scheduled", "nye", true, "Two seats left at the long table. After that it's standing room on the dock."],
  [6, "12:00", "instagram", "table", "scheduled", "nye", false, "Laying the table for tomorrow. Forty places, eleven metres, one very long cloth."],
  [7, "10:00", "instagram", "oysters", "scheduled", "nye", false, "Three hundred oysters arrived at eight. We counted."],
  [7, "16:00", "instagram facebook", "quay", "scheduled", "nye", false, "Last sunset of the year, from the end of the dock."],
  [7, "23:00", "instagram facebook", "fire", "scheduled", "nye", true, "One hour. Coats on, glasses up, out to the dock."],
  [8, "12:00", "instagram facebook", "swim", "scheduled", "", false, "First swim of the year is at noon. Soup is at ten past."],
  [10, "11:00", "instagram facebook", "arch", "draft", "wed", true, "Newly engaged? Congratulations. Our 2027 winter dates are open, and the dock looks like this at three in the afternoon."],
  [12, "09:00", "linkedin", "hall", "scheduled", "", false, "Back at work. The hall is warm and the coffee is on."],
  [14, "18:00", "instagram", "arch", "scheduled", "wed", true, "Open evening on 16 January. See the hall set for a wedding, taste the menu, ask us anything."],
  [17, "11:00", "instagram facebook", "cabin", "scheduled", "stay", true, "January is the quiet month. Bring a book."],
  [32, "18:00", "instagram facebook", "soup", "scheduled", "", false, "Burns Night: haggis, neeps, tatties and one very brave poet."],];
const CH = (id: string, network: string, network_name: string, name: string, status: string, character_limit: number, needs_media: boolean, thread: boolean) => ({ id, network, network_name, name, username: null, status, character_limit, needs_media, thread });
const CHANNELS = [
  CH("ch_ig", "instagram", "Instagram", "@ospreyquay", "active", 2200, true, false),
  CH("ch_fb", "facebook", "Facebook", "Osprey Quay", "active", 63206, false, false),
  CH("ch_li", "linkedin", "LinkedIn", "Osprey Quay", "active", 3000, false, false),
  CH("ch_x", "x", "X", "@ospreyquay", "reconnect", 280, false, true),
];
const byNet = new Map(CHANNELS.map((c) => [c.network, c.id]));

type Target = { channel_id: string; status: string; text: string | null; url: string | null; error: string | null };
export type StandPost = { id: string; status: string; text: string; publish_at: string | null; media_ids: string[]; thread: { text: string }[]; channels: Target[]; campaign: string; tia: boolean };
/** A post's id is a uuid, as Social's addresses want. */
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const timeAt = (day: number, time: string, now = new Date()) => {
  const [h, m] = time.split(":").map(Number);
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + day, h, m).toISOString();
};
/** A post dated today counts as out only when its time has passed, whatever hour the check runs at. */
const statusAt = (status: string, at: string) => (status === "published" && Date.parse(at) > Date.now() ? "scheduled" : status === "scheduled" && Date.parse(at) <= Date.now() ? "published" : status);

type Item = { id: string; channel_id: string; thread_id: string; kind: string; author_name: string; author_handle: string | null; author_avatar_url: null; url: null; text: string; created_at: string; from_us: boolean; liked: boolean; hidden: boolean; status: string };
const THREADS: [channel: string, kind: string, name: string, about: string, lines: [us: boolean, hours: number, text: string][], done?: boolean][] = [
  ["ch_ig", "comment", "Maya Okafor", "Forty guests, one dock and the last of the afternoon sun. Winter weddings start at three so you get this light in every photo.", [[false, 0.4, "This is exactly what we've been looking for! Do you still have any dates in June, for around 85 people?"]]],
  ["ch_fb", "message", "Callum Price", "", [[false, 26, "Hi, rowing club here. 12 of us, two nights in April. Is there somewhere dry for the boats?"], [true, 25, "Hi Callum! The boathouse takes eight shells, all under cover. Which weekend were you thinking of?"], [false, 1.2, "23 to 25 April if you can. Two of us need ground floor rooms."]]],
  ["ch_ig", "comment", "Priya Raman", "Today's water: five degrees. Today's swimmers: Moira and Jean, as ever.", [[false, 3, "Five degrees?! Moira is my hero."]]],
  ["ch_li", "comment", "Jonas Weber", "January away days have two dates left.", [[false, 5, "Do you have a day rate for the hall? We're 40, in February."]]],
  ["ch_fb", "review", "Isabel Torres", "", [[false, 20, "Five stars. We had our team dinner here and the staff remembered everyone's name by the second course."]]],
  ["ch_ig", "mention", "Lucas Brandt", "", [[false, 28, "Snow day at @ospreyquay. Best cinnamon buns on the coast."]]],
  ["ch_fb", "comment", "Grace Whitfield", "The menu is set: oysters, squash, venison, a cheese we argued about, and something on fire.", [[false, 40, "Can you do a vegetarian version of the New Year's Eve menu?"]]],
  ["ch_ig", "comment", "Noah Lindgren", "Fireworks over the water at midnight.", [[false, 50, "Are the fireworks visible from the slipway?"], [true, 49, "They are! Anyone can watch from there, and there'll be hot chocolate."]], true],
];

export function standIn(o: { port: number; base: string }) {
  const self = `http://localhost:${o.port}`;
  const names = Object.keys(PICTURES);
  const mediaId = (name: string) => uuid(9000 + names.indexOf(name));
  const media = names.map((n) => ({ id: mediaId(n), name: `${n}.svg`, mime: "image/svg+xml", size: 1000, alt: PICTURES[n]!.alt, created_at: new Date().toISOString(), preview_url: `${self}/pics/${n}.svg`, brand_id: "b" }));
  const start: StandPost[] = ROWS.map(([day, time, nets, picture, raw, campaign, tia, text], i) => {
    const at = timeAt(day, time);
    const status = statusAt(raw, at);
    return { id: uuid(i + 1), status, text, publish_at: at, media_ids: picture ? [mediaId(picture)] : [], thread: [], campaign, tia, channels: nets.split(" ").map((n) => ({ channel_id: byNet.get(n)!, status, text: null, url: status === "published" ? "https://example.com/post" : null, error: status === "failed" ? "X signed this account out. Reconnect it, then try again." : null })) };
  });
  const state = { empty: false, posts: start, hits: [] as string[], items: [] as Item[], down: new Set<string>() };
  state.items = THREADS.flatMap(([channel, kind, name, , lines, done], t) =>
    lines.map(([us, hours, text], i) => ({ id: `msg_${t}_${i}`, channel_id: channel, thread_id: `thread_${t}`, kind, author_name: us ? "Osprey Quay" : name, author_handle: null, author_avatar_url: null, url: null, text, created_at: new Date(Date.now() - hours * HOUR_MS).toISOString(), from_us: us, liked: false, hidden: false, status: done ? "done" : "open" })),
  );
  const slot = () => {
    const taken = new Set(state.posts.map((p) => p.publish_at?.slice(0, 10)));
    const day = [1, 2, 3, 4, 5, 6, 7, 8, 9].find((d) => !taken.has(timeAt(d, "12:00").slice(0, 10))) ?? 1;
    return timeAt(day, "12:00");
  };
  /** Reach made from the post's words, so it's the same on every run. */
  const reachOf = (p: StandPost) => 900 + ([...p.text].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 9973, 7) % 5200);
  const engagedOf = (p: StandPost) => Math.round(reachOf(p) * (0.03 + ((reachOf(p) * 7) % 60) / 1000));
  const totals = (list: StandPost[]) => {
    const reach = list.reduce((n, p) => n + reachOf(p), 0);
    const engagements = list.reduce((n, p) => n + engagedOf(p), 0);
    return { posts: list.length, reach, engagements, engagement_rate: reach ? engagements / reach : null, posts_with_results: list.length };
  };
  const outBetween = (from: number, to: number, channel: string | null) => state.posts.filter((p) => p.status === "published" && Date.parse(p.publish_at!) >= from && Date.parse(p.publish_at!) < to && (!channel || p.channels.some((c) => c.channel_id === channel)));

  const v1 = async (path: string, method: string, body: Record<string, unknown>): Promise<unknown> => {
    const u = new URL(path, self);
    const [, what, id, act] = u.pathname.split("/");
    if (what === "channels") return { channels: state.empty ? [] : CHANNELS };
    if (what === "queue") return { publish_at: slot() };
    if (what === "media" && method === "POST") {
      const m = { ...media[0]!, id: uuid(9500 + media.length), name: "upload", alt: (body.alt as string) ?? null };
      media.unshift(m);
      return { media: m };
    }
    if (what === "media") return { media };
    if (what === "analytics") {
      const now = Date.now();
      const span = Number(u.searchParams.get("days")) * DAY_MS;
      const channel = u.searchParams.get("channel_id");
      const list = state.empty ? [] : outBetween(now - span, now, channel);
      const top = [...list].sort((a, b) => engagedOf(b) - engagedOf(a)).slice(0, 5);
      return { analytics: { current: totals(list), previous: totals(state.empty ? [] : outBetween(now - 2 * span, now - span, channel)), best_times: list.length ? [{ weekday: "Thu", hour: 18 }, { weekday: "Tue", hour: 9 }, { weekday: "Sat", hour: 11 }] : [], top_posts: top.map((p) => ({ id: p.id, channel_id: p.channels[0]!.channel_id, published_at: p.publish_at, text: p.text, url: "https://example.com/post", engagements: engagedOf(p), engagement_rate: engagedOf(p) / reachOf(p) })) } };
    }
    if (what === "posts" && !id && method === "GET") {
      const from = Date.parse(u.searchParams.get("from")!);
      const to = Date.parse(u.searchParams.get("to")!);
      return { posts: state.empty ? [] : state.posts.filter((p) => Date.parse(p.publish_at!) >= from && Date.parse(p.publish_at!) <= to) };
    }
    const targets = (ids: string[], text: Record<string, string>, status: string) => ids.map((c) => ({ channel_id: c, status, text: text[c] ?? null, url: null, error: null }));
    const whenOf = (mode: unknown, at: unknown, was: string | null) => (mode === "queue" ? slot() : ((at as string) ?? was));
    if (what === "posts" && !id) {
      const status = body.mode === "draft" ? "draft" : "scheduled";
      const p: StandPost = { id: uuid(500 + state.posts.length), status, text: String(body.text ?? ""), publish_at: whenOf(body.mode, body.publish_at, null), media_ids: (body.media_ids as string[]) ?? [], thread: (body.thread as { text: string }[]) ?? [], channels: targets(body.channel_ids as string[], (body.channel_text as Record<string, string>) ?? {}, status), campaign: "", tia: false };
      state.posts.push(p);
      return { post: p };
    }
    const post = state.posts.find((p) => p.id === id);
    if (what === "posts" && !post) return null;
    if (what === "posts" && post) {
      if (method === "DELETE") {
        state.posts = state.posts.filter((p) => p !== post);
        return { deleted: true };
      }
      if (act === "retry") Object.assign(post, { status: "scheduled", publish_at: slot(), channels: post.channels.map((c) => ({ ...c, error: null, status: "scheduled" })) });
      else if (method === "PATCH") {
        const mode = body.mode ?? (post.status === "draft" ? "draft" : "schedule");
        const status = mode === "draft" ? "draft" : "scheduled";
        Object.assign(post, { status, publish_at: whenOf(mode, body.publish_at, post.publish_at), text: body.text ?? post.text, media_ids: body.media_ids ?? post.media_ids, thread: body.thread ?? post.thread, channels: targets((body.channel_ids as string[]) ?? post.channels.map((c) => c.channel_id), (body.channel_text as Record<string, string>) ?? {}, status) });
      }
      return { post };
    }
    if (what === "inbox") {
      const threadsOf = (status: string) =>
        [...new Set(state.items.map((i) => i.thread_id))].flatMap((t) => {
          const all = state.items.filter((i) => i.thread_id === t);
          const theirs = all.filter((i) => !i.from_us);
          return all[0]!.status === status ? [{ channel_id: all[0]!.channel_id, thread_id: t, last: theirs.at(-1)!, count: theirs.length, open_count: status === "open" ? theirs.length : 0 }] : [];
        });
      if (id === "thread") return { post: { text: THREADS[Number(u.searchParams.get("thread_id")!.split("_")[1])]![3] || null, url: null }, items: state.items.filter((i) => i.thread_id === u.searchParams.get("thread_id")) };
      if (id === "status") return state.items.filter((i) => i.thread_id === body.thread_id).forEach((i) => (i.status = body.status as string)), { ok: true };
      if (id === "items") {
        const item = state.items.find((i) => i.id === act)!;
        const doing = u.pathname.split("/")[4];
        if (doing === "suggest") return { text: `Hi ${item.author_name.split(" ")[0]}, thank you! Yes, there's still space. Add your details here and we'll hold a date for you:` };
        if (doing === "like") return (item.liked = body.on !== false), { ok: true };
        state.items.push({ ...item, id: `msg_${state.items.length}`, author_name: "Osprey Quay", text: String(body.text), from_us: true, created_at: new Date().toISOString() });
        state.items.filter((i) => i.thread_id === item.thread_id).forEach((i) => (i.status = "done"));
        return { item: null };
      }
      const threads = state.empty ? [] : threadsOf(u.searchParams.get("status") ?? "open");
      return { threads: threads.sort((a, b) => b.last.created_at.localeCompare(a.last.created_at)), open_count: state.empty ? 0 : threadsOf("open").length, errors: {} };
    }
    return null;
  };

  const read = async (req: IncomingMessage) => {
    const parts: Buffer[] = [];
    for await (const c of req) parts.push(c as Buffer);
    return JSON.parse(Buffer.concat(parts).toString() || "{}") as Record<string, unknown>;
  };
  const server = createServer(async (req, res) => {
    const url = req.url ?? "";
    const send = (status: number, body: unknown) => res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
    const missing = () => send(404, { error: { code: "not_found", message: "Not found" } });
    if (url.startsWith("/pics/")) return res.writeHead(200, { "content-type": "image/svg+xml", "cache-control": "max-age=3600" }).end(PICTURES[url.slice(6).replace(".svg", "")]?.svg ?? "");
    const body = await read(req);
    if (url.startsWith("/api/v1")) {
      const path = url.replace("/api/v1", "");
      state.hits.push(`${req.method} ${path}`);
      if ([...state.down].some((d) => path.startsWith(d))) return send(503, { error: { message: "The social service is busy. Try again." } });
      const out = await v1(path, req.method ?? "GET", body);
      return out ? send(200, out) : missing();
    }
    const path = url.replace("/api/partner", "");
    if (path === "/networks") return send(200, { networks: [["linkedin", "LinkedIn"], ["x", "X"], ["instagram", "Instagram"], ["facebook", "Facebook"], ["threads", "Threads"], ["tiktok", "TikTok"], ["youtube", "YouTube"], ["pinterest", "Pinterest"], ["bluesky", "Bluesky"]].map(([id, name]) => ({ id, name, kind: "profile" })) });
    if (path === "/brands/brand_1") return send(200, { id: "brand_1", status: "active", channels: state.empty ? [] : CHANNELS.map((c) => ({ id: c.id, network: c.network_name, name: c.name, status: c.status })) });
    if (path === "/brands/brand_1/connect/start") return send(200, { url: `${o.base}/social/accounts?cb_status=connected&network=x` });
    return missing();
  }).listen(o.port);
  return { state, server };
}
