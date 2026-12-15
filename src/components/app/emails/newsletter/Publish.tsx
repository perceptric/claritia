"use client";

// Publish and Live (docs/newsletter-v3-plan.md, Publish): who gets the post by email, who can read it on the site,
// who can comment and when, with the checks and a preview beside it. Then the live page: the post's address to copy
// and share, and a LinkedIn post Tia drafts from it.

import { useEffect, useMemo, useState } from "react";
import { paywallGate } from "@/lib/design/email/newsletterBlocks";
import { readEmailDoc } from "@/lib/design/email/doc";
import { sendCheck } from "@/lib/emails/sendCheck";
import { kitsBrandFirst } from "@/lib/brand/workspaceKit";
import type { Audience, CommentsMode, WebRead } from "@/lib/newsletters/publish";
import { issuePath } from "@/lib/newsletters/paths";
import { Check, Copy, ExternalLink, Globe } from "../../../Icons";
import { AiMark, AiTag } from "../../Ai";
import { askConfirm } from "../../Dialogs";
import { DatePick, isoDay } from "../../DatePick";
import { Select } from "../../Select";
import { toast } from "../../Toaster";
import { Button, ErrorNote, errorText, Input, invalidate, Loading, must, Page, postJson, Segmented, useQuery } from "../../ui";
import { usePlan } from "../../PlanLock";
import { localTimeReady } from "@/lib/newsletters/postTest";
import { buildDoc, filled, type CanvasKit } from "../canvas/preview";
import { IssueChecks } from "../IssueChecks";
import { copyText, n, overviewKey } from "../newsletterParts";
import { homeKey, postsKey, whenWords, type HomeNumbers } from "./data";
import { LocalTimeBox, startTest, testBody, testProblem, TestRow, useContentCopy, type TestState } from "./PostTest";
import type { ShellProps } from "./Shell";
import { Narrow } from "./Narrow";
import { noFilter } from "@/lib/newsletters/readers";
import { PostSiteSheet } from "./SitePages";

type Row = { id: string; subject: string; preheader: string | null; doc: unknown; status: string; html: string | null };
type Settings = { audience: Audience; web_read: WebRead; comments: CommentsMode; published_at: string | null; min_tier?: string | null } | null;
type Sender = { from_name: string | null; from_email: string | null; domains: { domain: string }[] };
type When = "now" | "later";

const QUARTERS_PER_HOUR = 4;
const MINUTES_PER_QUARTER = 15;
const HOURS = 24;
const DIGITS = 2;
const DAY_MS = 86_400_000;
const SOON_MS = 60_000;
const two = (x: number) => String(x).padStart(DIGITS, "0");
const TIMES = Array.from({ length: HOURS * QUARTERS_PER_HOUR }, (_, i) => `${two(Math.floor(i / QUARTERS_PER_HOUR))}:${two((i % QUARTERS_PER_HOUR) * MINUTES_PER_QUARTER)}`);
const ACTION: Record<"web" | "later" | "now", string> = { web: "Publish to the site", later: "Schedule", now: "Publish and send" };
const timeWords = (t: string) => new Date(`2000-01-01T${t}:00`).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
const ROW_COLUMNS = "id, subject, preheader, doc, status, html";
const PREVIEW_HEIGHT = 760;

function Choice({ on, title, note, disabled, onPick }: { on: boolean; title: string; note?: string; disabled?: boolean; onPick: () => void }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      disabled={disabled}
      onClick={onPick}
      className={`flex w-full min-w-0 items-start gap-2.5 rounded-lg px-3 py-2.5 text-left transition-colors duration-[140ms] disabled:opacity-45 ${on ? "bg-signal-pale shadow-[0_0_0_1px_var(--color-signal-soft)]" : "hover:bg-hover"}`}
    >
      <span aria-hidden="true" className={`mt-0.5 grid size-4 shrink-0 place-items-center rounded-full ${on ? "shadow-[inset_0_0_0_1.5px_var(--color-signal)]" : "shadow-[inset_0_0_0_1.5px_var(--color-faint)]"}`}>
        {on ? <span className="size-2 rounded-full bg-signal" /> : null}
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="text-[13.5px] font-medium text-ink">{title}</span>
        {note ? <span className="text-[12.5px] text-muted">{note}</span> : null}
      </span>
    </button>
  );
}

/** A post that moved on opens where it is now. */
function Moved({ to, navigate }: { to: string; navigate: ShellProps["navigate"] }) {
  useEffect(() => navigate("emails", to), [to, navigate]);
  return <Loading />;
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col gap-2">
      <h3 className="text-[12.5px] font-medium text-muted">{title}</h3>
      {children}
    </section>
  );
}

export function PublishScreen(props: ShellProps & { post: string }) {
  const { sb, ws, pub, navigate, session, post } = props;
  const base = `newsletters/${pub.topic_id}`;
  const row = useQuery(`post_publish:${post}`, async () => must(await sb.from("emails").select(ROW_COLUMNS).eq("id", post).maybeSingle()) as Row | null, { staleMs: 0 });
  const settings = useQuery(`post_settings:${post}`, async () => must(await sb.from("posts").select("audience, web_read, comments, published_at, min_tier").eq("email_id", post).maybeSingle()) as Settings, { staleMs: 0 });
  // A post for a tier and up (204): the tiers above the base plan, read when the newsletter has any.
  const tiers = useQuery(`publication_tiers:${pub.topic_id}`, async () => (must(await sb.from("publication_tiers").select("id, name").eq("topic_id", pub.topic_id).order("rank")) ?? []) as { id: string; name: string }[]);
  const [minTier, setMinTier] = useState<string | null>(null);
  const home = useQuery(homeKey(pub.topic_id), async () => must(await sb.rpc("publication_home", { p_topic: pub.topic_id })) as HomeNumbers);
  const sender = useQuery(`email_sender:${ws.id}`, async () => must(await sb.rpc("email_sender_options", { p_ws: ws.id })) as Sender);
  const kits = useQuery(`email_canvas_kits:${ws.id}`, async () => (must(await kitsBrandFirst(sb, ws.id, "id, tokens, logo_url, design")) ?? []) as CanvasKit[]);
  const [audience, setAudience] = useState<Audience | null>(null);
  const [webRead, setWebRead] = useState<WebRead | null>(null);
  const [comments, setComments] = useState<CommentsMode | null>(null);
  const [seoOpen, setSeoOpen] = useState(false);
  const [when, setWhen] = useState<When>("now");
  const [day, setDay] = useState(() => isoDay(new Date(Date.now() + DAY_MS)));
  const [time, setTime] = useState("09:00");
  const [fromName, setFromName] = useState<string | null>(null);
  const [test, setTest] = useState<TestState>(startTest);
  const [local, setLocal] = useState(false);
  const plan = usePlan(sb, ws.id).data ?? null;
  const copy = useContentCopy(props).data ?? null;
  const zone = useQuery(`send_zone:${ws.id}`, async () => (must(await sb.from("send_settings").select("timezone").eq("workspace_id", ws.id).maybeSingle()) as { timezone?: string | null } | null)?.timezone || "UTC");
  const [filter, setFilter] = useState(noFilter);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const r = row.data;
  const doc = useMemo(() => readEmailDoc(r?.doc ?? {}, { allowHtml: true }), [r?.doc]);
  const preview = useMemo(() => (r && kits.data ? filled(buildDoc(doc, kits.data)) : ""), [r, doc, kits.data]);
  if (!row.loaded || !settings.loaded) return <Loading />;
  if (row.error) return <ErrorNote message={row.error} onRetry={row.reload} />;
  if (!r) return <ErrorNote message="This post was deleted." />;
  const s = settings.data;
  const h = home.data;
  const paidOn = !!h?.steps.paid;
  const pick = { audience: audience ?? s?.audience ?? "everyone", webRead: webRead ?? s?.web_read ?? "everyone", comments: comments ?? s?.comments ?? "everyone" };
  const web = pick.audience === "web";
  const domains = sender.data?.domains ?? [];
  const [defLocal = "hello", defDomain = ""] = (sender.data?.from_email ?? "").split("@");
  const domain = domains.some((d) => d.domain === defDomain) ? defDomain : (domains[0]?.domain ?? "");
  const fromEmail = domain ? `${defLocal}@${domain}` : "";
  const name = fromName ?? sender.data?.from_name ?? pub.name;
  const check = sendCheck(doc, r.subject);
  const sendAt = !web && when === "later" ? new Date(`${day}T${time}:00`) : null;
  const localTime = sendAt && local && !test.on ? `${day}T${time}` : null;
  const problems = [
    !r.subject.trim() && "Add a title first.",
    check.stops[0],
    !web && sender.loaded && !domains.length && "Add a verified domain in Settings › Sending first, or publish to the site only.",
    sendAt && sendAt.getTime() < Date.now() + SOON_MS && "Pick a time in the future.",
    !web && testProblem(test, r.subject, copy),
    localTime && !localTimeReady(localTime, zone.data ?? "UTC") && "Pick a time at least 30 hours ahead.",
  ];
  const problem = problems.find((p): p is string => !!p) ?? "";
  const back = { label: "Edit", onClick: () => navigate("emails", `${base}/write/${r.id}`) };

  if (r.status === "scheduled") {
    const unschedule = async () => {
      if (!(await askConfirm("Cancel the schedule?", { body: "The post goes back to your drafts.", ok: "Cancel schedule", cancel: "Keep it" }))) return;
      setBusy("cancel");
      try {
        await postJson(session, "/api/newsletters/unschedule", { emailId: r.id });
        invalidate(postsKey(pub.topic_id));
        navigate("emails", `${base}/write/${r.id}`);
      } catch (e) {
        setError(errorText(e));
        setBusy("");
      }
    };
    return (
      <Page title={r.subject || "Post"} back={{ label: "Posts", onClick: () => navigate("emails", `${base}/posts`) }}>
        <div className="mx-auto flex max-w-[560px] flex-col items-start gap-3 rounded-xl bg-card p-6 shadow-rest">
          <p className="text-[15px] font-medium text-ink">Scheduled for {whenWords(s?.published_at ?? null)}</p>
          <ErrorNote message={error} onClose={() => setError("")} />
          <Button variant="ghost" onClick={() => void unschedule()} busy={busy === "cancel"}>
            Cancel schedule
          </Button>
        </div>
      </Page>
    );
  }
  if (r.status !== "draft") return <Moved to={`${base}/live/${r.id}`} navigate={navigate} />;

  const tier = minTier ?? s?.min_tier ?? "";
  const go = async () => {
    setBusy("go");
    setError("");
    try {
      if (tiers.data?.length) must(await sb.rpc("post_settings_save", { p_email: r.id, p_values: { min_tier: tier } }));
      await postJson(session, "/api/newsletters/publish", {
        topicId: pub.topic_id,
        emailId: r.id,
        audience: pick.audience,
        webRead: pick.webRead,
        comments: pick.comments,
        sendAt: sendAt ? sendAt.toISOString() : null,
        fromName: name.trim(),
        fromEmail,
        test: web ? null : testBody(test, copy),
        localTime,
        filter: web ? null : filter,
      });
      invalidate(postsKey(pub.topic_id));
      invalidate(homeKey(pub.topic_id));
      invalidate(overviewKey(ws.id));
      navigate("emails", `${base}/live/${r.id}`);
    } catch (e) {
      setError(errorText(e));
      setBusy("");
    }
  };
  const action = ACTION[web ? "web" : when];
  return (
    <Page
      title="Publish"
      back={back}
      actions={
        <Button onClick={() => void go()} busy={busy === "go"} disabled={!!problem}>
          {action}
        </Button>
      }
    >
      <div className="mx-auto flex w-full max-w-[1120px] flex-wrap items-start gap-6">
        <div className="flex min-w-0 flex-[1_1_340px] flex-col gap-5 rounded-xl bg-card p-5 shadow-rest">
          <div className="flex min-w-0 flex-col gap-1">
            <p className="text-[17px] font-semibold break-words text-ink">{r.subject || "Untitled"}</p>
            {r.preheader ? <p className="text-[13.5px] break-words text-muted">{r.preheader}</p> : null}
          </div>
          <Group title="Email it to">
            <div role="radiogroup" aria-label="Email it to" className="flex flex-col gap-1">
              <Choice on={pick.audience === "everyone"} title="Everyone" note={`${n(h?.subscribers ?? pub.subscribers)} subscribers`} onPick={() => setAudience("everyone")} />
              <Choice on={pick.audience === "paid"} title="Paid readers only" note={paidOn ? `${n(h?.paid ?? 0)} paid` : "Turn on paid posts in Grow"} disabled={!paidOn} onPick={() => setAudience("paid")} />
              <Choice on={web} title="Nobody, publish to the site only" onPick={() => setAudience("web")} />
            </div>
            {web ? null : <Narrow {...props} audience={pick.audience} value={filter} onChange={setFilter} />}
          </Group>
          {paidOn && tiers.data?.length ? (
            <Group title="Paid tier">
              <Select<string> ariaLabel="Paid tier" value={tier} onChange={setMinTier} options={[{ value: "", label: "Any paid plan" }, ...tiers.data.map((t) => ({ value: t.id, label: `${t.name} and up` }))]} className="h-9 max-w-[260px] rounded-sm bg-card px-3.5 text-[13px] text-ink shadow-input" />
              {tier && !web && !paywallGate(doc).size ? <p className="text-[12.5px] text-butter">Add a Paywall line, or lower tiers get the whole post.</p> : null}
            </Group>
          ) : null}
          {paidOn ? (
            <Group title="Who can read it on the site">
              <Segmented label="Who can read it on the site" size="sm" value={pick.webRead} onChange={setWebRead} options={[{ value: "everyone", label: "Everyone" }, { value: "paid", label: "Paid readers" }]} />
            </Group>
          ) : null}
          <Group title="Comments">
            <Segmented
              label="Comments"
              size="sm"
              value={pick.comments}
              onChange={setComments}
              options={[{ value: "everyone", label: "Subscribers" }, ...(paidOn ? [{ value: "paid" as const, label: "Paid readers" }] : []), { value: "off", label: "Off" }]}
            />
          </Group>
          <Group title="Search and sharing">
            <Button variant="ghost" size="sm" className="self-start" onClick={() => setSeoOpen(true)}>
              <Globe size={13} /> SEO and categories
            </Button>
            {seoOpen ? <PostSiteSheet {...props} post={{ id: post, subject: r?.subject ?? "", preheader: r?.preheader ?? "" }} onClose={() => setSeoOpen(false)} /> : null}
          </Group>
          {!web ? (
            <Group title="When">
              <Segmented label="When" size="sm" value={when} onChange={setWhen} options={[{ value: "now", label: "Now" }, { value: "later", label: "Later" }]} />
              {when === "later" ? (
                <div className="flex flex-wrap items-center gap-2">
                  <DatePick label="Day" value={day} onChange={setDay} min={isoDay(new Date())} />
                  <Select<string> ariaLabel="Time" value={time} onChange={setTime} options={TIMES.map((t) => ({ value: t, label: timeWords(t) }))} menuWidth={140} className="h-9 rounded-sm bg-card px-3.5 text-[13px] text-ink shadow-input" />
                </div>
              ) : null}
              {when === "later" ? <LocalTimeBox on={local} onChange={setLocal} plan={plan} testOn={test.on} /> : null}
            </Group>
          ) : null}
          {!web ? (
            <TestRow
              {...props}
              title={r.subject}
              readers={pick.audience === "paid" ? (h?.paid ?? 0) : (h?.subscribers ?? pub.subscribers)}
              plan={plan}
              local={!!localTime}
              value={test}
              onChange={setTest}
              copy={copy}
            />
          ) : null}
          {!web && domains.length ? (
            <Group title="From">
              <div className="flex flex-wrap items-center gap-2">
                <Input aria-label="From name" value={name} maxLength={80} onChange={(e) => setFromName(e.target.value)} className="max-w-[220px]" />
                <span className="text-[13px] break-all text-muted">{fromEmail}</span>
              </div>
            </Group>
          ) : null}
          {check.warns.length ? (
            <ul className="flex flex-col gap-1">
              {check.warns.map((w) => (
                <li key={w} className="text-[12.5px] text-butter">
                  {w}
                </li>
              ))}
            </ul>
          ) : null}
          {!web ? <IssueChecks session={session} ws={ws.id} subject={r.subject} doc={doc} /> : null}
          {problem ? <p className="text-[13px] text-butter">{problem}</p> : null}
          <ErrorNote message={error} onClose={() => setError("")} />
        </div>
        <div className="flex min-w-0 flex-[1_1_420px] flex-col gap-2">
          <p className="text-[12.5px] font-medium text-muted">Preview</p>
          <div className="overflow-hidden rounded-xl bg-white shadow-rest">{preview ? <iframe title="Preview" srcDoc={preview} sandbox="" className="block w-full border-0 bg-white" style={{ height: PREVIEW_HEIGHT }} /> : <Loading />}</div>
        </div>
      </div>
    </Page>
  );
}

// Live -----------------------------------------------------------------------------------------------------------------

const shareLinks = (url: string, title: string) => [
  { label: "LinkedIn", href: `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}` },
  { label: "X", href: `https://x.com/intent/post?url=${encodeURIComponent(url)}&text=${encodeURIComponent(title)}` },
  { label: "Facebook", href: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}` },
  { label: "Email", href: `mailto:?subject=${encodeURIComponent(title)}&body=${encodeURIComponent(url)}` },
];

export function LiveScreen(props: ShellProps & { post: string }) {
  const { sb, pub, navigate, session, post } = props;
  const base = `newsletters/${pub.topic_id}`;
  const row = useQuery(`post_live:${post}`, async () => must(await sb.from("emails").select("id, subject, status").eq("id", post).maybeSingle()) as { id: string; subject: string; status: string } | null, { staleMs: 0 });
  const settings = useQuery(`post_settings:${post}`, async () => must(await sb.from("posts").select("audience, web_read, comments, published_at").eq("email_id", post).maybeSingle()) as Settings, { staleMs: 0 });
  const [li, setLi] = useState<{ text: string; url: string } | null>(null);
  const [again, setAgain] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const draft = async (n: number) => {
    setBusy(true);
    setError("");
    try {
      setLi(await postJson<{ text: string; url: string }>(session, "/api/newsletters/linkedin", { emailId: post, again: n }));
      setAgain(n);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  if (!row.loaded) return <Loading />;
  const r = row.data;
  if (!r) return <ErrorNote message="This post was deleted." />;
  const s = settings.data;
  const later = !!s?.published_at && Date.parse(s.published_at) > Date.now();
  const url = `${window.location.origin}${issuePath(pub.slug, r.subject, r.id)}`;
  const live = s?.audience === "web" ? "Your post is live" : "Your post is live and on its way";
  const headline = later ? `Scheduled for ${whenWords(s?.published_at ?? null)}` : live;
  return (
    <Page title={r.subject || "Post"} back={{ label: "Posts", onClick: () => navigate("emails", `${base}/posts`) }}>
      <div className="mx-auto flex w-full max-w-[640px] flex-col gap-5">
        <section className="flex flex-col items-start gap-3 rounded-xl bg-card p-6 shadow-rest">
          <span className="flex size-10 items-center justify-center rounded-full bg-signal text-on-brand">
            <Check size={18} />
          </span>
          <h2 className="text-[22px] font-semibold tracking-[-0.02em] break-words text-ink">{headline}</h2>
          <p className="text-[14px] break-words text-muted">{r.subject}</p>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" onClick={() => void copyText(url)}>
              <Copy size={13} /> Copy link
            </Button>
            <Button variant="ghost" size="sm" onClick={() => window.open(url, "_blank", "noopener")}>
              View post <ExternalLink size={12} />
            </Button>
            {shareLinks(url, r.subject).map((l) => (
              <Button key={l.label} variant="ghost" size="sm" onClick={() => window.open(l.href, "_blank", "noopener")}>
                {l.label}
              </Button>
            ))}
          </div>
        </section>
        <section className="flex flex-col gap-3 rounded-xl bg-card p-5 shadow-rest">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-1.5 text-[13.5px] font-medium text-ink">
              <AiMark size={14} working={busy} /> A LinkedIn post
            </h3>
            {li ? <AiTag /> : null}
          </div>
          {li ? <p className="text-[14px] leading-relaxed break-words whitespace-pre-wrap text-ink">{li.text}</p> : null}
          <ErrorNote message={error} onClose={() => setError("")} />
          <div className="flex flex-wrap items-center gap-2">
            {li ? (
              <>
                <Button size="sm" onClick={() => void copyText(li.text)}>
                  <Copy size={13} /> Copy
                </Button>
                <Button variant="ghost" size="sm" onClick={() => window.open("https://www.linkedin.com/feed/?shareActive=true", "_blank", "noopener")}>
                  Open LinkedIn <ExternalLink size={12} />
                </Button>
                <Button variant="plain" size="sm" onClick={() => void draft(again + 1)} busy={busy}>
                  Try again
                </Button>
              </>
            ) : (
              <Button variant="ghost" size="sm" onClick={() => void draft(0)} busy={busy}>
                Draft it with Tia
              </Button>
            )}
          </div>
        </section>
        <div className="flex flex-wrap gap-2">
          <Button variant="ghost" onClick={() => navigate("emails", base)}>
            Back to Home
          </Button>
          {r.status !== "draft" ? (
            <Button variant="plain" onClick={() => navigate("emails", `${base}/issues/${r.id}`)}>
              See how it does
            </Button>
          ) : null}
        </div>
      </div>
    </Page>
  );
}
