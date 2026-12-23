"use client";

// Campaigns (docs/tia-campaigns-plan.md Part 5, docs/social-plan.md): headless. Tia sits on the right and asks what
// we're launching; the campaign she makes opens as soon as it's made. The page holds what needs you across every
// campaign, then the campaigns in a table with their pieces by kind and the way toward the goal. A campaign opens on its
// own page (CampaignPage), a social post in Social, a piece not made yet in its editor (PieceEditor), and Tia's notes
// have a page of their own (NotesPage).

import { useEffect, useRef, useState } from "react";
import {
  homeKey,
  loadHome,
  loadTeam,
  loadViews,
  newPlan,
  savePlan,
  starPlan,
  teamKey,
  viewsKey,
} from "@/lib/campaigns/client";
import { campaignsPage } from "@/lib/nav";
import {
  ITEM_KINDS,
  KIND_LABEL,
  PLAN_STATUSES,
  PLAN_STATUS_LABEL,
  type HomeRow,
  type Item,
  type ItemKind,
  type PlanStatus,
} from "@/lib/campaigns/shape";
import { Copy, FileText, ListIcon, Megaphone, Plus, Star } from "../../Icons";
import { AiMark, AiTag } from "../Ai";
import { TiaInput, useTiaChat } from "../AgentBar";
import { TiaAvatar } from "../Tia";
import { DbView } from "../db/DbView";
import type { Column } from "../db/types";
import { askText } from "../Dialogs";
import { ButtonMenu } from "../emails/AudienceMenus";
import { toast } from "../Toaster";
import {
  Button,
  ErrorNote,
  errorText,
  invalidate,
  Loading,
  must,
  Page,
  postJson,
  useQuery,
  type Tone,
  type ViewProps,
} from "../ui";
import { AllTasks } from "./AllTasks";
import { CampaignPage, KIND_ICON, pieceTarget } from "./CampaignPage";
import { NotesPage } from "./NotesPage";
import { PieceEditor } from "./PieceEditor";
import { peopleOf } from "./tasks";
import { Templates } from "./Templates";
import { askOpens, handTia, TiaPanel, useTiaHandle } from "./TiaPanel";
import { useViewConfig, ViewTabs } from "./ViewTabs";

export const STATUS_TONE: Record<PlanStatus, Tone> = {
  planning: "amber",
  running: "green",
  done: "gray",
};
const IDEAS = [
  "A webinar next month for 300 sign-ups",
  "A product launch with emails, a landing page and LinkedIn posts",
  "A 3-email welcome series for new trials",
];

const DAY_CHARS = 10;
/** "2026-11-23" → "Nov 23, 2026". */
export const fmtDay = (d: string | null) =>
  d
    ? new Date(`${d.slice(0, DAY_CHARS)}T12:00:00Z`).toLocaleDateString(
        undefined,
        { month: "short", day: "numeric", year: "numeric" },
      )
    : "";
/** A time → "Nov 24, 9:00 AM". */
export const fmtWhen = (t: string | null) =>
  t
    ? new Date(t).toLocaleString(undefined, {
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      })
    : "";
export const plansKey = (ws: string) => `campaign_plans:${ws}`;

export function CampaignsView(props: ViewProps) {
  const p = campaignsPage(props.id);
  if (p.page === "plan")
    return (
      <CampaignPage
        {...props}
        planId={p.plan}
        tab={p.tab}
        taskId={p.task}
        docId={p.doc}
      />
    );
  if (p.page === "piece")
    return <PieceEditor {...props} planId={p.plan} pieceId={p.piece} />;
  if (p.page === "notes") return <NotesPage {...props} />;
  if (p.page === "tasks") return <AllTasks {...props} view={p.view} />;
  if (p.page === "templates") return <Templates {...props} />;
  return <CampaignsList {...props} view={p.view} />;
}

const ITEMS_CAP = 2000;
const NEEDS_SHOWN = 6;
const PCT = 100;
const WAITING = new Set(["idea", "draft"]);
type Row = Pick<
  Item,
  | "id"
  | "plan_id"
  | "kind"
  | "app"
  | "title"
  | "goes_out"
  | "status"
  | "ref"
  | "made_by"
>;
const isPost = (i: Row) => i.app === "capybaroar" && !!i.ref;

/** Each kind's count, in the usual order: Email 3, Social post 8. */
const kindsOf = (rows: Row[]) =>
  ITEM_KINDS.map((k) => ({
    kind: k,
    n: rows.filter((r) => r.kind === k).length,
  })).filter((k) => k.n);

function CampaignsList(props: ViewProps & { view: string }) {
  const { sb, ws, navigate, session } = props;
  const rows = useQuery(homeKey(ws.id), () => loadHome(sb, ws.id));
  const team = useQuery(teamKey(ws.id), () => loadTeam(sb, ws.id));
  const views = useQuery(viewsKey(ws.id, "home"), () =>
    loadViews(sb, ws.id, "home"),
  );
  const view = views.data?.find((v) => v.id === props.view) ?? views.data?.[0];
  const [config, setConfig] = useViewConfig(sb, view);
  const items = useQuery(
    `campaign_items:${ws.id}`,
    async () =>
      must(
        await sb
          .from("campaign_items")
          .select(
            "id, plan_id, kind, app, title, goes_out, status, ref, made_by",
          )
          .eq("workspace_id", ws.id)
          .order("goes_out", { ascending: true, nullsFirst: false })
          .limit(ITEMS_CAP),
      ) as Row[],
  );
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const first = useRef<HTMLTextAreaElement>(null);
  // A fresh chat each visit (on: false loads nothing); the campaign it makes opens as soon as it's made.
  const tia = useTiaHandle(
    useTiaChat({
      session,
      ws,
      on: false,
      alone: true,
      page: { route: "campaigns", id: "", title: "New campaign" },
    }),
  );
  useEffect(() => {
    if (!tia.t.madePlan) return;
    invalidate(plansKey(ws.id));
    invalidate(homeKey(ws.id));
    navigate("campaigns", tia.t.madePlan);
  }, [tia.t.madePlan, navigate, ws.id]);

  const blank = async () => {
    const name = (
      await askText("New campaign", { placeholder: "Name", ok: "Create" })
    )?.trim();
    if (!name) return;
    try {
      const made = await newPlan(sb, ws.id, name, session.user.id);
      invalidate(homeKey(ws.id));
      navigate("campaigns", made.id);
    } catch (e) {
      setError(errorText(e));
    }
  };
  const live = new Set(
    (rows.data ?? []).filter((r) => r.status !== "done").map((r) => r.id),
  );
  const byPlan = (items.data ?? []).reduce<Record<string, Row[]>>(
    (acc, i) => ({ ...acc, [i.plan_id]: [...(acc[i.plan_id] ?? []), i] }),
    {},
  );
  const waiting = (items.data ?? []).filter(
    (i) => WAITING.has(i.status) && live.has(i.plan_id),
  );
  const name = (plan: string) =>
    rows.data?.find((r) => r.id === plan)?.name ?? "";

  const approvePosts = async (plan: string, posts: Row[]) => {
    setBusy(plan);
    setError("");
    try {
      const r = await postJson<{ done: string[]; failed: { error: string }[] }>(
        session,
        "/api/social/posts",
        { workspaceId: ws.id, action: "approve", ids: posts.map((p) => p.ref) },
      );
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
    const posts = waiting
      .filter(isPost)
      .reduce<
        Record<string, Row[]>
      >((acc, i) => ({ ...acc, [i.plan_id]: [...(acc[i.plan_id] ?? []), i] }), {});
    const lines = [
      ...Object.entries(posts).map(([plan, ps]) => ({
        key: `social:${plan}`,
        icon: KIND_ICON.social,
        title:
          ps.length === 1 ? "1 social draft" : `${ps.length} social drafts`,
        plan,
        tia: ps.every((p) => p.made_by === "tia"),
        posts: ps,
        item: null as Row | null,
      })),
      ...waiting
        .filter((i) => !isPost(i))
        .map((i) => ({
          key: i.id,
          icon: KIND_ICON[i.kind],
          title: i.title,
          plan: i.plan_id,
          tia: i.made_by === "tia",
          posts: [] as Row[],
          item: i as Row | null,
        })),
    ];
    return (
      <section
        aria-label="Action items"
        className="flex min-w-0 flex-col gap-3"
      >
        <div className="flex min-w-0 items-baseline gap-2">
          <h2 className="text-[16px] font-bold tracking-[-0.018em] text-ink">Action items</h2>
          <span className="text-[13px] text-faint tabular-nums">
            {lines.length}
          </span>
        </div>
        <ul className="flex min-w-0 flex-col overflow-hidden rounded-xl bg-card shadow-rest">
          {lines.slice(0, NEEDS_SHOWN).map((l) => {
            const target = l.item ? pieceTarget(l.item as Item) : null;
            return (
              <li
                key={l.key}
                className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-line-light px-4 py-3 last:border-b-0"
              >
                <span className="shrink-0 text-muted">{l.icon}</span>
                <span className="min-w-[180px] flex-1 text-[14px] break-words text-ink">
                  <span className="flex flex-wrap items-center gap-1.5 font-medium">
                    {l.title}
                    {l.tia ? <AiTag /> : null}
                  </span>
                  <span className="block text-[13px] text-muted">
                    {name(l.plan)}
                  </span>
                </span>
                <span className="flex shrink-0 flex-wrap items-center gap-1.5">
                  {l.posts.length ? (
                    <>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => navigate("social")}
                      >
                        Open in Social
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        busy={busy === l.plan}
                        onClick={() => void approvePosts(l.plan, l.posts)}
                      >
                        {l.posts.length === 1
                          ? "Approve"
                          : `Approve all ${l.posts.length}`}
                      </Button>
                    </>
                  ) : (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() =>
                        target
                          ? navigate(target.route, target.id)
                          : navigate("campaigns", l.plan)
                      }
                    >
                      Review
                    </Button>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
        {lines.length > NEEDS_SHOWN ? (
          <p className="text-[13px] text-muted">{`${lines.length - NEEDS_SHOWN} more in their campaigns`}</p>
        ) : null}
      </section>
    );
  };

  const setPlan = async (r: HomeRow, patch: Record<string, unknown>) => {
    rows.set(
      (rows.data ?? []).map((x) => (x.id === r.id ? { ...x, ...patch } : x)),
    );
    try {
      await savePlan(sb, r.id, patch);
    } catch (e) {
      setError(errorText(e));
    }
    rows.reload();
  };
  const star = async (r: HomeRow) => {
    rows.set(
      (rows.data ?? []).map((x) =>
        x.id === r.id ? { ...x, starred: !r.starred } : x,
      ),
    );
    await starPlan(sb, r.id, !r.starred).catch((e: unknown) =>
      setError(errorText(e)),
    );
  };
  const columns: Column<HomeRow>[] = [
    {
      key: "name",
      label: "Campaign",
      kind: "title",
      get: (r) => r.name,
      set: (r, v) =>
        typeof v === "string" &&
        v.trim() &&
        void setPlan(r, { name: v.trim() }),
      width: 285,
      lead: (r) => (
        <button
          type="button"
          aria-label={r.starred ? "Unstar" : "Star"}
          aria-pressed={r.starred}
          onClick={() => void star(r)}
          className={`press shrink-0 rounded-sm p-0.5 ${r.starred ? "text-amber" : "text-faint hover:text-ink"}`}
        >
          <Star size={13} />
        </button>
      ),
      render: (r) => (
        <span className="flex min-w-0 flex-wrap items-center gap-1.5">
          <span className="font-medium break-words text-ink">{r.name}</span>
          {r.made_by === "tia" ? <AiTag /> : null}
        </span>
      ),
    },
    {
      key: "status",
      label: "Status",
      kind: "status",
      options: PLAN_STATUSES.map((st) => ({
        value: st,
        label: PLAN_STATUS_LABEL[st],
        tone: STATUS_TONE[st],
      })),
      get: (r) => r.status,
      set: (r, v) => void setPlan(r, { status: v }),
    },
    {
      key: "dates",
      label: "Dates",
      kind: "dates",
      width: 225,
      get: (r) => r.starts_on,
      getEnd: (r) => r.ends_on,
    },
    {
      key: "owner",
      label: "Owner",
      kind: "person",
      width: 150,
      people: peopleOf(team.data ?? []).filter((x) => !x.tia),
      get: (r) => r.owner_id,
      set: (r, v) => void setPlan(r, { owner_id: v || null }),
    },
    {
      key: "open_tasks",
      label: "Open tasks",
      kind: "number",
      width: 118,
      get: (r) => r.open_tasks,
      render: (r) => (
        <span className="tabular-nums">
          {r.open_tasks}
          {r.late_tasks ? (
            <span className="text-danger">{` (${r.late_tasks} late)`}</span>
          ) : null}
        </span>
      ),
    },
    {
      key: "pieces",
      label: "Pieces",
      kind: "custom",
      width: 180,
      filterable: false,
      get: (r) => r.items,
      render: (r) => (
        <span className="flex min-w-0 flex-wrap gap-x-2.5 gap-y-0.5">
          {kindsOf(byPlan[r.id] ?? []).map((k) => (
            <span
              key={k.kind}
              title={KIND_LABEL[k.kind as ItemKind]}
              className="inline-flex items-center gap-1 text-[13px] text-ink tabular-nums"
            >
              <span className="text-muted [&_svg]:size-3.5">
                {KIND_ICON[k.kind as ItemKind]}
              </span>
              {k.n}
            </span>
          ))}
        </span>
      ),
    },
    {
      key: "next",
      label: "Next",
      kind: "text",
      width: 170,
      filterable: false,
      get: (r) => r.next?.title ?? null,
      render: (r) =>
        r.next ? (
          <span className="block min-w-0 text-body">
            <span title={r.next.title} className="block truncate">
              {r.next.title}
            </span>
            <span className="block text-[12px] text-muted">
              {fmtWhen(r.next.at)}
            </span>
          </span>
        ) : null,
    },
    {
      key: "goal",
      label: "Toward the goal",
      kind: "custom",
      filterable: false,
      get: (r) => r.signups,
      render: (r) => {
        const share = r.goal_count
          ? Math.min(PCT, Math.round((r.signups / r.goal_count) * PCT))
          : null;
        if (share === null)
          return (
            <span className="text-muted">
              {r.signups ? `${r.signups} sign-ups` : ""}
            </span>
          );
        return (
          <span className="flex min-w-0 items-center gap-2">
            <span
              className="h-1.5 min-w-[24px] flex-1 overflow-hidden rounded-full bg-paper-deep"
              role="progressbar"
              aria-valuenow={share}
              aria-valuemin={0}
              aria-valuemax={PCT}
              aria-label="Toward the goal"
            >
              <span
                className="block h-full rounded-full bg-brand"
                style={{ width: `${share}%` }}
              />
            </span>
            <span className="text-ink tabular-nums">
              {r.signups}
              <span className="text-muted">{` of ${r.goal_count}`}</span>
            </span>
          </span>
        );
      },
    },
  ];

  const table = () => {
    if (rows.error || views.error)
      return (
        <ErrorNote
          message={errorText(rows.error || views.error)}
          onRetry={() => {
            rows.reload();
            views.reload();
          }}
        />
      );
    if (!rows.data || !views.data || !view) return <Loading />;
    if (!rows.data.length)
      return (
        <section className="flex min-h-[60vh] flex-col items-center justify-center gap-5 text-center">
          <TiaAvatar size={96} />
          <h2 className="text-[22px] leading-[1.25] font-bold tracking-[-0.028em] text-ink">
            Plan your next campaign
          </h2>
          {tia.open ? null : (
            <>
              <TiaInput
                t={askOpens(tia)}
                inputRef={first}
                rows={2}
                size="lg"
                placeholder="A goal and a date"
                className="w-full max-w-[600px] text-left"
              />
              <div className="flex max-w-[600px] flex-wrap justify-center gap-2">
                {IDEAS.map((idea) => (
                  <button
                    key={idea}
                    type="button"
                    onClick={() => {
                      tia.t.setText(idea);
                      first.current?.focus();
                    }}
                    className="press rounded-sm px-3 py-1.5 text-[13px] text-body shadow-chip hover:bg-hover hover:text-ink focus-visible:shadow-focus"
                  >
                    {idea}
                  </button>
                ))}
              </div>
            </>
          )}
        </section>
      );
    return (
      <section
        aria-label="Your campaigns"
        className="flex min-w-0 flex-col gap-3"
      >
        <div className="flex min-w-0 flex-wrap items-end gap-2">
          <div className="min-w-0 flex-1">
            <ViewTabs
              sb={sb}
              ws={ws.id}
              scope="home"
              views={views.data}
              current={view.id}
              onPick={(id) => navigate("campaigns", `v/${id}`)}
            />
          </div>
          <Button
            variant="ghost"
            size="sm"
            icon={<ListIcon size={14} />}
            onClick={() => navigate("campaigns", "tasks")}
          >
            All tasks
          </Button>
        </div>
        <DbView<HomeRow>
          rows={rows.data}
          columns={columns}
          kind={view.kind}
          config={config}
          onConfig={setConfig}
          onOpen={(r) => navigate("campaigns", r.id)}
          onMove={(r, to) =>
            config.group === "status" &&
            to.group &&
            to.group !== r.status &&
            void setPlan(r, { status: to.group })
          }
          dateKey="dates"
          me={session.user.id}
          empty="No campaigns here."
        />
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
              <Button
                variant="ghost"
                size="sm"
                onClick={() => navigate("campaigns", "notes")}
              >
                Tia&apos;s notes
              </Button>
              <ButtonMenu
                label="New campaign"
                icon={<Plus size={14} />}
                items={[
                  {
                    label: "Blank",
                    icon: <FileText size={14} />,
                    run: () => void blank(),
                  },
                  {
                    label: "From a template",
                    icon: <Copy size={14} />,
                    run: () => navigate("campaigns", "templates"),
                  },
                  {
                    label: "Plan with Tia",
                    icon: <AiMark size={14} />,
                    run: () => handTia(tia, ""),
                  },
                ]}
              />
            </>
          }
        >
          <div className="mx-auto flex w-full max-w-[1280px] min-w-0 flex-col gap-8 pb-16">
            <ErrorNote message={error} onClose={() => setError("")} />
            {needs()}
            {table()}
          </div>
        </Page>
      </div>
      <TiaPanel
        h={tia}
        navigate={navigate}
        title="New campaign"
        ideas={IDEAS}
        placeholder="Describe your next campaign"
        box={!!rows.data?.length}
      />
    </div>
  );
}
