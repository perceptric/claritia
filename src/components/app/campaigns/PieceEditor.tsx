"use client";

// A campaign's social or blog piece in Claritia's own editor (docs/tia-campaigns-plan.md Part 4): the words live in
// Capybaroar or Arrowsterr and are saved back there (/api/campaigns/piece). Tia stays on the right, in the campaign's
// chat; a piece saved here is a person's, so she leaves it alone unless asked.

import { useEffect, useState } from "react";
import type { Item } from "@/lib/campaigns/shape";
import { Plus, Trash } from "../../Icons";
import { DatePick } from "../DatePick";
import { Select } from "../Select";
import { toast } from "../Toaster";
import { Button, ErrorNote, errorText, getJson, IconButton, Input, invalidate, Loading, must, Page, postJson, useQuery, type ViewProps } from "../ui";
import { planKey } from "./CampaignPage";
import { TiaPanel, useCampaignTia, useTiaHandle } from "./TiaPanel";

type Channel = { id: string; name: string; network: string; character_limit: number; thread: boolean };
type Social = { text: string; thread: string[]; publish_at: string; status: string; channel_ids: string[]; channels: Channel[] };
type Blog = { markdown: string; title: string; meta_description: string; slug: string; status: string };
type Loaded = { piece: Item; social?: Social; blog?: Blog };
const IDEAS = ["Make it shorter", "Write a stronger first line", "Check it against the brief"];
const DAY_CHARS = 10;
const HALF_HOURS = 48;
const MINUTES_PER_STEP = 30;
const MINUTES_PER_HOUR = 60;
const PAD = 2;
/** The thread's second post is "Post 2": its place in the list plus this. */
const AFTER_FIRST = 2;
/** Every half hour of the day, "09:30". */
const TIMES = Array.from({ length: HALF_HOURS }, (_, n) => {
  const m = n * MINUTES_PER_STEP;
  const hhmm = `${String(Math.floor(m / MINUTES_PER_HOUR)).padStart(PAD, "0")}:${String(m % MINUTES_PER_HOUR).padStart(PAD, "0")}`;
  return { value: hhmm, label: hhmm };
});
const pad = (n: number) => String(n).padStart(PAD, "0");
/** An ISO time → this computer's day and half hour. */
const localParts = (iso: string) => {
  const d = iso ? new Date(iso) : null;
  if (!d || Number.isNaN(d.getTime())) return { day: "", time: "09:00" };
  const m = d.getMinutes() < MINUTES_PER_STEP ? "00" : "30";
  return { day: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, time: `${pad(d.getHours())}:${m}` };
};

export function PieceEditor(props: ViewProps & { planId: string; pieceId: string }) {
  const { sb, session, ws, navigate, planId, pieceId } = props;
  const [data, setData] = useState<Loaded | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    const load = async () => {
      try {
        const r = await getJson<Loaded>(session, `/api/campaigns/piece?workspaceId=${ws.id}&pieceId=${pieceId}`);
        if (live) setData(r);
      } catch (e) {
        if (live) setError(errorText(e));
      }
    };
    void load();
    return () => {
      live = false;
    };
  }, [session, ws.id, pieceId]);
  const planName = useQuery(`campaign_plan_name:${planId}`, async () => {
    const r = await sb.from("campaign_plans").select("name").eq("id", planId).eq("workspace_id", ws.id).maybeSingle();
    return (must(r) as { name: string } | null)?.name ?? "Campaign";
  });
  const trail = [
    { label: "Campaigns", onClick: () => navigate("campaigns") },
    { label: planName.data ?? "Campaign", onClick: () => navigate("campaigns", planId) },
  ];
  const socialMissing = error.includes("Campaigns › Social accounts");
  const notConnected = socialMissing || error.includes("in Apps");
  const title = data?.piece.title ?? "Piece";
  const tia = useTiaHandle(useCampaignTia({ session, ws, planId, title }));

  const body = () => {
    if (notConnected)
      return (
        <div className="flex min-w-0 flex-wrap items-center gap-3 rounded-[10px] bg-card px-4 py-3 text-[13px] shadow-rest">
          <span className="min-w-0 flex-1 text-body">{error}</span>
          {socialMissing ? (
            <Button onClick={() => navigate("campaigns", "accounts")}>Connect accounts</Button>
          ) : (
            <Button onClick={() => navigate("apps")}>Open Apps</Button>
          )}
        </div>
      );
    if (error) return <ErrorNote message={error} />;
    if (!data) return <Loading />;
    if (!data.piece.ref) return <p className="text-[13px] text-muted">This piece isn&apos;t written yet. Ask Tia to write it.</p>;
    if (data.social) return <SocialEditor {...props} piece={data.piece} social={data.social} />;
    if (data.blog) return <BlogEditor {...props} piece={data.piece} blog={data.blog} />;
    return null;
  };
  return (
    <div className="flex h-full min-h-0 flex-col lg:flex-row">
      <div className="min-h-0 min-w-0 flex-1">
        <Page title={title} trail={trail}>
          <div className="mx-auto flex max-w-[760px] min-w-0 flex-col gap-5 pb-16">{body()}</div>
        </Page>
      </div>
      <TiaPanel h={tia} navigate={navigate} title={title} ideas={IDEAS} />
    </div>
  );
}

function Counter({ text, limit }: { text: string; limit: number }) {
  if (!limit) return null;
  const over = text.length > limit;
  return <span className={`text-[12px] tabular-nums ${over ? "text-danger" : "text-faint"}`}>{`${text.length} / ${limit}`}</span>;
}

function SocialEditor({ session, ws, planId, piece, social }: ViewProps & { planId: string; piece: Item; social: Social }) {
  const [text, setText] = useState(social.text);
  const [thread, setThread] = useState<string[]>(social.thread);
  const start = localParts(social.publish_at || piece.goes_out || "");
  const [day, setDay] = useState(start.day);
  const [time, setTime] = useState(start.time);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const used = social.channels.filter((c) => social.channel_ids.includes(c.id));
  const limit = Math.min(...used.map((c) => c.character_limit).filter(Boolean), Number.MAX_SAFE_INTEGER);
  const shownLimit = limit === Number.MAX_SAFE_INTEGER ? 0 : limit;
  const threads = used.some((c) => c.thread) || thread.length > 0;
  const save = async () => {
    setBusy(true);
    setError("");
    try {
      const publish_at = day ? new Date(`${day}T${time}:00`).toISOString() : "";
      await postJson(session, "/api/campaigns/piece", { workspaceId: ws.id, pieceId: piece.id, social: { text, thread, publish_at } });
      invalidate(planKey(planId));
      toast("Saved");
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <div className="flex min-w-0 flex-wrap items-center gap-2 text-[13px] text-muted">
        <span>Posts to</span>
        {used.map((c) => (
          <span key={c.id} className="rounded-sm bg-paper px-1.5 py-0.5 text-ink shadow-chip">
            {c.network} {c.name}
          </span>
        ))}
        {social.status ? <span className="text-faint">{social.status}</span> : null}
      </div>
      <PostBox label={threads ? "Post 1" : "Post"} value={text} onChange={setText} limit={shownLimit} />
      {thread.map((t, n) => (
        <div key={n} className="flex min-w-0 items-start gap-2">
          <div className="min-w-0 flex-1">
            <PostBox label={`Post ${n + AFTER_FIRST}`} value={t} onChange={(v) => setThread(thread.map((x, k) => (k === n ? v : x)))} limit={shownLimit} />
          </div>
          <IconButton label={`Remove post ${n + AFTER_FIRST}`} onClick={() => setThread(thread.filter((_, k) => k !== n))} className="mt-6">
            <Trash size={14} />
          </IconButton>
        </div>
      ))}
      {threads ? (
        <Button variant="ghost" size="sm" className="w-fit" onClick={() => setThread([...thread, ""])}>
          <Plus size={14} />
          Add to thread
        </Button>
      ) : null}
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <span className="text-[13px] text-muted">Goes out</span>
        <DatePick label="Day" value={day} onChange={setDay} placeholder={day ? undefined : "Pick a day"} />
        <Select ariaLabel="Time" value={time} onChange={setTime} options={TIMES} down />
      </div>
      <ErrorNote message={error} onClose={() => setError("")} />
      <div className="flex min-w-0 flex-wrap gap-2">
        <Button onClick={() => void save()} busy={busy}>
          Save
        </Button>
      </div>
    </>
  );
}

function PostBox({ label, value, onChange, limit }: { label: string; value: string; onChange: (v: string) => void; limit: number }) {
  return (
    <label className="flex min-w-0 flex-col gap-1.5">
      <span className="flex min-w-0 items-center justify-between gap-2 text-[12.5px] font-medium text-muted">
        {label}
        <Counter text={value} limit={limit} />
      </span>
      <textarea value={value} onChange={(e) => onChange(e.target.value)} rows={4} className="min-w-0 resize-y rounded-lg bg-paper px-3 py-2 text-[14px] leading-relaxed text-ink shadow-input outline-none" />
    </label>
  );
}

/** The score's headline number and lines, however Arrowsterr words it. */
function scoreText(score: unknown): string {
  if (typeof score === "string") return score;
  const o = score && typeof score === "object" ? (score as Record<string, unknown>) : {};
  const n = typeof o.score === "number" ? `Score ${o.score}` : "";
  const listed = Array.isArray(o.fix_first) ? o.fix_first.map(String).join("\n") : "";
  const fix = listed || (typeof o.fix_first === "string" ? o.fix_first : "");
  return [n, fix].filter(Boolean).join("\n") || JSON.stringify(score, null, PAD);
}

function BlogEditor({ session, ws, planId, piece, blog }: ViewProps & { planId: string; piece: Item; blog: Blog }) {
  const [title, setTitle] = useState(blog.title || piece.title);
  const [meta, setMeta] = useState(blog.meta_description);
  const [markdown, setMarkdown] = useState(blog.markdown);
  const [busy, setBusy] = useState<"" | "save" | "score">("");
  const [score, setScore] = useState("");
  const [error, setError] = useState("");
  const call = async (kind: "save" | "score") => {
    setBusy(kind);
    setError("");
    try {
      if (kind === "score") {
        const r = await postJson<{ score: unknown }>(session, "/api/campaigns/piece", { workspaceId: ws.id, pieceId: piece.id, score: true });
        setScore(scoreText(r.score));
        return;
      }
      await postJson(session, "/api/campaigns/piece", { workspaceId: ws.id, pieceId: piece.id, blog: { title, meta_description: meta, markdown } });
      invalidate(planKey(planId));
      toast("Saved to Arrowsterr");
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy("");
    }
  };
  const words = markdown
    .split("\n")
    .flatMap((line) => line.split(" "))
    .filter((w) => w.trim()).length;
  return (
    <>
      <div className="flex min-w-0 flex-wrap items-center gap-2 text-[13px] text-muted">
        <span>In Arrowsterr</span>
        {blog.status ? <span className="text-faint">{blog.status}</span> : null}
        <span className="text-faint tabular-nums">{words} words</span>
      </div>
      <Input aria-label="Title" value={title} onChange={(e) => setTitle(e.target.value)} className="h-10 text-[16px] font-semibold" />
      <Input aria-label="Meta description" value={meta} onChange={(e) => setMeta(e.target.value)} placeholder="Meta description" className="h-8" />
      <textarea aria-label="Post" value={markdown} onChange={(e) => setMarkdown(e.target.value)} rows={24} className="min-w-0 resize-y rounded-lg bg-paper px-4 py-3 text-[14px] leading-relaxed text-ink shadow-input outline-none" />
      {score ? <pre className="min-w-0 rounded-xl bg-paper p-4 text-[13px] leading-relaxed whitespace-pre-wrap text-body shadow-rest [font-family:inherit]">{score}</pre> : null}
      <ErrorNote message={error} onClose={() => setError("")} />
      <div className="flex min-w-0 flex-wrap gap-2">
        <Button onClick={() => void call("save")} busy={busy === "save"} disabled={!!busy}>
          Save
        </Button>
        <Button variant="ghost" onClick={() => void call("score")} busy={busy === "score"} disabled={!!busy}>
          Score
        </Button>
      </div>
    </>
  );
}

export const dayOfIso = (iso: string | null) => (iso ? iso.slice(0, DAY_CHARS) : "");
