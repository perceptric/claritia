"use client";

// Campaigns (docs/tia-campaigns-plan.md Part 5, docs/social-plan.md): headless. Tia sits on the right and asks what
// we're launching; the campaign she makes opens as soon as it's made. The page holds what needs you across every
// campaign, then the campaigns in a table with their pieces by kind and the way toward the goal. A campaign opens on its
// own page (CampaignPage), a social post in Social, a piece not made yet in its editor (PieceEditor), and Tia's notes
// have a page of their own (NotesPage).

import { useEffect, useMemo, useState } from "react";
import { campaignsPage } from "@/lib/nav";
import { ITEM_KINDS, KIND_LABEL, PLAN_STATUS_LABEL, type Item, type ItemKind, type PlanRow, type PlanStatus } from "@/lib/campaigns/shape";
import { Megaphone, Plus } from "../../Icons";
import { AiMark, AiTag } from "../Ai";
import { useTiaChat } from "../AgentBar";
import { toast } from "../Toaster";
import { Badge, Button, Empty, ErrorNote, errorText, invalidate, Loading, must, Page, postJson, Tabs, Td, Th, useQuery, type Tone, type ViewProps } from "../ui";
import { CampaignPage, KIND_ICON, pieceTarget } from "./CampaignPage";
import { NotesPage } from "./NotesPage";
import { PieceEditor } from "./PieceEditor";
import { handTia, TiaPanel, useTiaHandle } from "./TiaPanel";

export const STATUS_TONE: Record<PlanStatus, Tone> = { planning: "amber", running: "green", done: "gray" };
const IDEAS = ["A webinar next month for 300 sign-ups", "A product launch with emails, a landing page and LinkedIn posts", "A 3-email welcome series for new trials"];
type TabKey = "all" | PlanStatus;

const DAY_CHARS = 10;
/** "2026-11-23" → "Nov 23, 2026". */
export const fmtDay = (d: string | null) => (d ? new Date(`${d.slice(0, DAY_CHARS)}T12:00:00Z`).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : "");
/** A time → "Nov 24, 9:00 AM". */
export const fmtWhen = (t: string | null) => (t ? new Date(t).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "");
export const plansKey = (ws: string) => `campaign_plans:${ws}`;

export function CampaignsView(props: ViewProps) {
  const p = campaignsPage(props.id);
  if (p.page === "plan") return <CampaignPage {...props} planId={p.plan} />;
  if (p.page === "piece") return <PieceEditor {...props} planId={p.plan} pieceId={p.piece} />;
  if (p.page === "notes") return <NotesPage {...props} />;
  return <CampaignsList {...props} />;
}


const ITEMS_CAP = 2000;
const NEEDS_SHOWN = 6;
const PCT = 100;
const WAITING = new Set(["idea", "draft"]);
type Row = Pick<Item, "id" | "plan_id" | "kind" | "app" | "title" | "goes_out" | "status" | "ref" | "made_by">;
const isPost = (i: Row) => i.app === "capybaroar" && !!i.ref;

/** Each kind's count, in the usual order: Email 3, Social post 8. */
const kindsOf = (rows: Row[]) => ITEM_KINDS.map((k) => ({ kind: k, n: rows.filter((r) => r.kind === k).length })).filter((k) => k.n);

function CampaignsList(props: ViewProps) {
  const { sb, ws, navigate, session } = props;
  const rows = useQuery(plansKey(ws.id), async () => must(await sb.rpc("campaign_plans_overview", { p_ws: ws.id })) as PlanRow[]);
  const items = useQuery(`campaign_items:${ws.id}`, async () => must(await sb.from("campaign_items").select("id, plan_id, kind, app, title, goes_out, status, ref, made_by").eq("workspace_id", ws.id).order("goes_out", { ascending: true, nullsFirst: false }).limit(ITEMS_CAP)) as Row[]);
  const [tab, setTab] = useState<TabKey>("all");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const list = useMemo(() => (rows.data ?? []).filter((r) => tab === "all" || r.status === tab), [rows.data, tab]);
  const count = (s: PlanStatus) => (rows.data ?? []).filter((r) => r.status === s).length;
  // A fresh chat each visit (on: false loads nothing); the campaign it makes opens as soon as it's made.
  const tia = useTiaHandle(useTiaChat({ session, ws, on: false, page: { route: "campaigns", id: "", title: "New campaign" } }));
  useEffect(() => {
    if (!tia.t.madePlan) return;
    invalidate(plansKey(ws.id));
    navigate("campaigns", tia.t.madePlan);
  }, [tia.t.madePlan, navigate, ws.id]);

  const live = new Set((rows.data ?? []).filter((r) => r.status !== "done").map((r) => r.id));
  const byPlan = (items.data ?? []).reduce<Record<string, Row[]>>((acc, i) => ({ ...acc, [i.plan_id]: [...(acc[i.plan_id] ?? []), i] }), {});
  const waiting = (items.data ?? []).filter((i) => WAITING.has(i.status) && live.has(i.plan_id));
  const name = (plan: string) => rows.data?.find((r) => r.id === plan)?.name ?? "";

  const approvePosts = async (plan: string, posts: Row[]) => {
    setBusy(plan);
    setError("");
    try {
      const r = await postJson<{ done: string[]; failed: { error: string }[] }>(session, "/api/social/posts", { workspaceId: ws.id, action: "approve", ids: posts.map((p) => p.ref) });
      if (r.done.length) toast(`Approved ${r.done.length}`);
      if (r.failed.length) setError(r.failed[0]!.error);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy("");
      items.reload();
    }
  };

  const needs = () => {
    if (!waiting.length) return null;
    // Social drafts are one line per campaign, approved together; every other piece is a line of its own.
    const posts = waiting.filter(isPost).reduce<Record<string, Row[]>>((acc, i) => ({ ...acc, [i.plan_id]: [...(acc[i.plan_id] ?? []), i] }), {});
    const lines = [
      ...Object.entries(posts).map(([plan, ps]) => ({ key: `social:${plan}`, icon: KIND_ICON.social, title: ps.length === 1 ? "1 social draft" : `${ps.length} social drafts`, plan, tia: ps.every((p) => p.made_by === "tia"), posts: ps, item: null as Row | null })),
      ...waiting.filter((i) => !isPost(i)).map((i) => ({ key: i.id, icon: KIND_ICON[i.kind], title: i.title, plan: i.plan_id, tia: i.made_by === "tia", posts: [] as Row[], item: i as Row | null })),
    ];
    return (
      <section aria-label="Needs you" className="flex min-w-0 flex-col gap-3">
        <div className="flex min-w-0 items-baseline gap-2">
          <h2 className="text-[15px] font-semibold text-ink">Needs you</h2>
          <span className="text-[13px] text-faint tabular-nums">{lines.length}</span>
        </div>
        <ul className="flex min-w-0 flex-col overflow-hidden rounded-xl bg-card shadow-rest">
          {lines.slice(0, NEEDS_SHOWN).map((l) => {
            const target = l.item ? pieceTarget(l.item as Item) : null;
            return (
              <li key={l.key} className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-line-light px-4 py-3 last:border-b-0">
                <span className="shrink-0 text-muted">{l.icon}</span>
                <span className="min-w-[180px] flex-1 text-[13.5px] break-words text-ink">
                  <span className="flex flex-wrap items-center gap-1.5 font-medium">
                    {l.title}
                    {l.tia ? <AiTag /> : null}
                  </span>
                  <span className="block text-[12.5px] text-muted">{name(l.plan)}</span>
                </span>
                <span className="flex shrink-0 flex-wrap items-center gap-1.5">
                  {l.posts.length ? (
                    <>
                      <Button variant="ghost" size="sm" onClick={() => navigate("social")}>
                        Open in Social
                      </Button>
                      <Button variant="ghost" size="sm" busy={busy === l.plan} onClick={() => void approvePosts(l.plan, l.posts)}>
                        {l.posts.length === 1 ? "Approve" : `Approve all ${l.posts.length}`}
                      </Button>
                    </>
                  ) : (
                    <Button variant="ghost" size="sm" onClick={() => (target ? navigate(target.route, target.id) : navigate("campaigns", l.plan))}>
                      Review
                    </Button>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
        {lines.length > NEEDS_SHOWN ? <p className="text-[12.5px] text-muted">{`${lines.length - NEEDS_SHOWN} more in their campaigns`}</p> : null}
      </section>
    );
  };

  const table = () => {
    if (rows.error) return <ErrorNote message={errorText(rows.error)} onRetry={rows.reload} />;
    if (!rows.data) return <Loading />;
    if (!rows.data.length)
      return (
        <section className="flex min-h-[50vh] flex-col items-center justify-center gap-2 text-center">
          <AiMark size={24} />
          <h2 className="text-[16px] font-medium text-ink">What are we launching?</h2>
          <p className="max-w-[420px] text-[13px] text-muted">Give Tia the goal and the date. She plans the campaign, writes every piece and puts it all on one calendar for your OK.</p>
        </section>
      );
    return (
      <section aria-label="Your campaigns" className="flex min-w-0 flex-col gap-3">
        {list.length ? (
          <div className="min-w-0 overflow-x-auto rounded-xl bg-card shadow-rest">
            <table className="w-full min-w-[720px] text-[13px]">
              <thead>
                <tr>
                  <Th>Campaign</Th>
                  <Th>Status</Th>
                  <Th>Dates</Th>
                  <Th>Pieces</Th>
                  <Th>Toward the goal</Th>
                </tr>
              </thead>
              <tbody>
                {list.map((r) => {
                  const mine = byPlan[r.id] ?? [];
                  const wait = mine.filter((i) => WAITING.has(i.status)).length;
                  const share = r.goal_count ? Math.min(PCT, Math.round((r.signups / r.goal_count) * PCT)) : null;
                  return (
                    <tr key={r.id} className="cursor-pointer hover:bg-hover" onClick={() => navigate("campaigns", r.id)}>
                      <Td className="py-2 whitespace-normal">
                        <button type="button" onClick={() => navigate("campaigns", r.id)} className="flex min-w-0 flex-col rounded-sm text-left focus-visible:shadow-focus">
                          <span className="flex flex-wrap items-center gap-1.5 font-medium break-words text-ink">
                            {r.name}
                            {r.made_by === "tia" ? <AiTag /> : null}
                          </span>
                          {wait && r.status !== "done" ? <span className="text-[12px] text-muted">{`${wait} wait for you`}</span> : null}
                        </button>
                      </Td>
                      <Td>
                        <Badge tone={STATUS_TONE[r.status]}>{PLAN_STATUS_LABEL[r.status]}</Badge>
                      </Td>
                      <Td className="text-muted">{r.starts_on ? `${fmtDay(r.starts_on)} to ${fmtDay(r.ends_on)}` : ""}</Td>
                      <Td className="whitespace-normal">
                        <span className="flex min-w-0 flex-wrap gap-1">
                          {kindsOf(mine).map((k) => (
                            <span key={k.kind} title={KIND_LABEL[k.kind as ItemKind]} className="inline-flex h-[22px] items-center gap-1 rounded-sm bg-card px-1.5 text-[12px] text-ink tabular-nums shadow-chip">
                              <span className="text-muted [&_svg]:size-3">{KIND_ICON[k.kind as ItemKind]}</span>
                              {k.n}
                            </span>
                          ))}
                        </span>
                      </Td>
                      <Td className="min-w-[170px]">
                        {share === null ? (
                          <span className="text-muted">{r.signups ? `${r.signups} sign-ups` : "No goal yet"}</span>
                        ) : (
                          <span className="flex items-center gap-2">
                            <span className="h-1.5 min-w-[60px] flex-1 overflow-hidden rounded-full bg-paper-deep" role="progressbar" aria-valuenow={share} aria-valuemin={0} aria-valuemax={PCT} aria-label="Toward the goal">
                              <span className="block h-full rounded-full bg-brand" style={{ width: `${share}%` }} />
                            </span>
                            <span className="text-ink tabular-nums">
                              {r.signups}
                              <span className="text-muted">{` of ${r.goal_count}`}</span>
                            </span>
                          </span>
                        )}
                      </Td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty drawing="nomatch" title="No campaigns here" />
        )}
      </section>
    );
  };

  return (
    <div className="flex h-full min-h-0 flex-col lg:flex-row">
      <div className="min-h-0 min-w-0 flex-1">
        <Page
          icon={<Megaphone size={16} />}
          title="Campaigns"
          count={rows.data?.length || undefined}
          actions={
            <>
              <Button variant="ghost" size="sm" onClick={() => navigate("campaigns", "notes")}>
                Tia&apos;s notes
              </Button>
              <Button size="sm" onClick={() => handTia(tia, "")}>
                <Plus size={14} />
                New campaign
              </Button>
            </>
          }
        >
          <div className="mx-auto flex w-full max-w-[1080px] min-w-0 flex-col gap-8 pb-16">
            {rows.data?.length ? (
              <Tabs
                inline
                value={tab}
                onChange={setTab}
                tabs={[
                  { value: "all", label: "All", count: rows.data.length },
                  { value: "planning", label: "Planning", count: count("planning") },
                  { value: "running", label: "Running", count: count("running") },
                  { value: "done", label: "Done", count: count("done") },
                ]}
              />
            ) : null}
            <ErrorNote message={error} onClose={() => setError("")} />
            {needs()}
            {table()}
          </div>
        </Page>
      </div>
      <TiaPanel h={tia} navigate={navigate} title="New campaign" ideas={IDEAS} placeholder="What are we launching?" />
    </div>
  );
}
