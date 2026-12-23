"use client";

// One campaign (docs/tia-campaigns-plan.md Part 4), laid out like a Notion page: its name, the properties (status,
// dates, goal, audience, channels, link tag), the brief, the plan as a table or a calendar, tasks and results, with Tia
// on the right in the campaign's own chat. Everything Tia made can be changed here by hand; a piece a person changed
// is marked theirs, and Tia leaves it alone unless asked.

import { useMemo, useState } from "react";
import { addTask, approveItem, homeKey, loadPage, loadTasks, loadTeam, loadViews, pageKey, savePlan, saveTemplate, sendBack, setApprover, starPlan, tasksKey, teamKey, viewsKey } from "@/lib/campaigns/client";
import { docFromText } from "@/lib/campaigns/doc";
import { APP_OF, ITEM_STATUSES, NEW_ITEM_KINDS, KIND_LABEL, PLAN_STATUSES, PLAN_STATUS_LABEL, STATUS_LABEL, type DocJson, type Item, type ItemKind, type ItemStatus, type PageData, type Plan, type PlanStatus, type Signups, type Task, type TaskRow, type Teammate } from "@/lib/campaigns/shape";
import { PLAN_TABS, type PlanTab } from "@/lib/nav";
import { rankBetween } from "@/lib/rank";
import { BarChart, CalendarIcon, Check, CheckCircle, Clock, FileText, History, HomeIcon, Layers, FormIcon, ListIcon, Mail, Megaphone, Message, Plus, Star, Trash, Branch, User, Users } from "../../Icons";
import { AiAvatar, AiMark, AiTag } from "../Ai";
import { DbView } from "../db/DbView";
import { askConfirm, askText } from "../Dialogs";
import { DatePick } from "../DatePick";
import { LineInput } from "../LineInput";
import { DocEditor } from "../editor/DocEditor";
import { MoreMenu } from "../emails/AudienceMenus";
import { Select } from "../Select";
import { toast } from "../Toaster";
import { Badge, Button, ErrorNote, errorText, IconButton, Input, invalidate, Loading, must, Page, postJson, Tabs, Td, Th, useQuery, type Tone, type ViewProps } from "../ui";
import { fmtDay, fmtWhen, plansKey, STATUS_TONE } from "./CampaignsView";
import { Docs } from "./Docs";
import { TaskPeek } from "./TaskPeek";
import { peopleOf, taskActions, taskColumns } from "./tasks";
import { ActivityFeed, Comments, shortName } from "./Thread";
import { handTia, TiaPanel, useCampaignTia, useTiaHandle } from "./TiaPanel";
import { useViewConfig, ViewTabs } from "./ViewTabs";

type Full = { plan: Plan; items: Item[]; tasks: Task[]; signups: Signups };
const ITEM_TONE: Record<ItemStatus, Tone> = { idea: "gray", draft: "gray", ready: "violet", scheduled: "sky", live: "green", done: "green", failed: "red" };
const APP_LABEL = { claritia: "Claritia", capybaroar: "Social", arrowsterr: "Arrowsterr" } as const;
export const KIND_ICON: Record<ItemKind, React.ReactNode> = {
  email: <Mail size={14} />,
  social: <Message size={14} />,
  blog: <FileText size={14} />,
  form: <FormIcon size={14} />,
  page: <FileText size={14} />,
  workflow: <Branch size={14} />,
  meeting: <CalendarIcon size={14} />,
  other: <ListIcon size={14} />,
};
const IDEAS = ["Write every piece that isn't written yet", "Move everything a week later", "How is this campaign doing?"];
const PERCENT = 100;
const TAB_ICON: Record<PlanTab, React.ReactNode> = {
  overview: <HomeIcon size={14} />,
  tasks: <CheckCircle size={14} />,
  pieces: <Layers size={14} />,
  calendar: <CalendarIcon size={14} />,
  docs: <FileText size={14} />,
  results: <BarChart size={14} />,
  activity: <History size={14} />,
};
const WEEK_DAYS = 7;
const DAY_CHARS = 10;
const MAX_MONTHS = 3;
/** campaign_plans.brief holds at most 20,000 characters; the plain text of the brief doc goes there for Tia. */
const BRIEF_MAX = 20_000;
/** "2026-11-24T09:00:00.000Z" → "09:00": characters 11 to 16. */
const TIME_FROM = DAY_CHARS + 1;
const TIME_TO = TIME_FROM + 5;
/** A week known to start on a Sunday (Feb 1, 2026), for the weekday names. */
const SUNDAY = Date.UTC(2026, 1, 1);
const DAY_MS = 86_400_000;
export const planKey = (id: string) => `campaign_plan:${id}`;

/** Where a piece opens: its own page in Claritia, or its editor here for social posts and Arrowsterr. */
/** A property or table cell changed where it stands: plain text until the pointer is on it. */
const IN_PLACE = "-mx-1.5 rounded-sm px-1.5 py-0.5 text-[14px] text-ink hover:bg-hover";

export function pieceTarget(i: Item): { route: "emails" | "forms" | "pages" | "campaigns" | "social"; id: string } | null {
  // A social post opens in Social's editor (docs/social-plan.md); one not made yet keeps the piece editor.
  if (i.app === "capybaroar" && i.ref) return { route: "social", id: `post/${i.ref}` };
  if (i.app !== "claritia") return { route: "campaigns", id: `${i.plan_id}/piece/${i.id}` };
  if (!i.ref) return null;
  if (i.kind === "email") return { route: "emails", id: `campaigns/${i.ref}` };
  if (i.kind === "form") return { route: "forms", id: i.ref };
  if (i.kind === "page") return { route: "pages", id: i.ref };
  return null;
}

export function CampaignPage(props: ViewProps & { planId: string; tab?: PlanTab; taskId?: string; docId?: string }) {
  const { sb, ws, navigate, planId, session } = props;
  const me = session.user.id;
  const q = useQuery(planKey(planId), async (): Promise<Full> => {
    const [plan, items, tasks, signups] = await Promise.all([
      sb.from("campaign_plans").select("*").eq("id", planId).eq("workspace_id", ws.id).maybeSingle(),
      sb.from("campaign_items").select("*").eq("plan_id", planId).order("goes_out", { ascending: true, nullsFirst: false }).order("position"),
      sb.from("campaign_tasks").select("*").eq("plan_id", planId).order("position"),
      sb.rpc("campaign_plan_signups", { p_ws: ws.id, p_plan: planId }),
    ]);
    const p = must(plan) as Plan | null;
    if (!p) throw new Error("Campaign not found.");
    return { plan: p, items: must(items) as Item[], tasks: must(tasks) as Task[], signups: (must(signups) as Signups | null) ?? { total: 0, by_source: [], by_day: [] } };
  });
  const page = useQuery(pageKey(planId), () => loadPage(sb, ws.id, planId));
  const tq = useQuery(tasksKey(ws.id, planId), () => loadTasks(sb, ws.id, planId));
  const team = useQuery(teamKey(ws.id), () => loadTeam(sb, ws.id));
  const views = useQuery(viewsKey(ws.id, "plan_tasks", planId), () => loadViews(sb, ws.id, "plan_tasks", planId));
  const [viewId, setViewId] = useState("");
  const view = views.data?.find((v) => v.id === viewId) ?? views.data?.[0];
  const [config, setConfig] = useViewConfig(sb, view);
  const [error, setError] = useState("");
  const tab: PlanTab = props.tab ?? "overview";
  const go = (t: PlanTab) => navigate("campaigns", t === "overview" ? planId : `${planId}/${t}`);
  const reload = () => {
    q.reload();
    page.reload();
    tq.reload();
    invalidate(plansKey(ws.id));
    invalidate(homeKey(ws.id));
  };
  const actions = taskActions({ sb, session, ws: ws.id, q: tq, reloadAll: () => page.reload() });
  const name = q.data?.plan.name ?? "Campaign";
  const tia = useTiaHandle(useCampaignTia({ session, ws, planId, title: name, onChanged: reload }));
  const run = async (f: () => PromiseLike<{ error: { message: string } | null }>) => {
    setError("");
    const r = await f();
    if (r.error) setError(r.error.message);
    reload();
  };
  const tryRun = async (f: () => Promise<unknown>) => {
    setError("");
    try {
      await f();
    } catch (e) {
      setError(errorText(e));
    }
    reload();
  };
  const back = { label: "Campaigns", onClick: () => navigate("campaigns") };

  if (q.error) return <Page title="Campaign" trail={[back]}><ErrorNote message={errorText(q.error)} onRetry={q.reload} /></Page>;
  if (!q.data) return <Page title="Campaign" trail={[back]}><Loading /></Page>;
  const { plan, items, signups } = q.data;
  const tasks = tq.data ?? [];
  const people = team.data ?? [];
  const setPlan = (patch: Partial<Plan> & Record<string, unknown>) => {
    q.set({ ...q.data!, plan: { ...plan, ...patch } });
    void tryRun(() => savePlan(sb, plan.id, patch));
  };
  const setItem = (i: Item, patch: Partial<Item>) => void run(() => sb.from("campaign_items").update({ ...patch, made_by: "person", updated_at: new Date().toISOString() }).eq("id", i.id));
  // An OK changes only the status: the words stay Tia's, so she may still polish them. A social post's OK schedules
  // it in Social, at its own time or the next free slot. A piece with an approver goes through its approval.
  const approve = (list: Item[]) => {
    const posts = list.filter(isSocialPost);
    const rest = list.filter((i) => !isSocialPost(i));
    q.set({ ...q.data!, items: items.map((i) => (rest.some((x) => x.id === i.id) ? { ...i, status: "ready" } : i)) });
    if (rest.length) void tryRun(() => Promise.all(rest.map((i) => approveItem(sb, i.id))));
    if (posts.length)
      void postJson<{ failed: { error: string }[] }>(session, "/api/social/posts", { workspaceId: ws.id, action: "approve", ids: posts.map((i) => i.ref) })
        .then((r) => setError(r.failed[0]?.error ?? ""))
        .catch((e) => setError(errorText(e)))
        .finally(reload);
  };
  const open = (i: Item) => {
    const t = pieceTarget(i);
    if (t) navigate(t.route, t.id);
  };
  const openTask = (id: string) => navigate("campaigns", id ? `${planId}/task/${id}` : `${planId}/tasks`);
  const makeTask = async (text: string) => {
    try {
      const last = tasks.reduce<string | null>((m, r) => (m === null || r.rank > m ? r.rank : m), null);
      const made = await addTask(sb, ws.id, planId, { text, rank: rankBetween(last, null) });
      tq.reload();
      return made.id;
    } catch (e) {
      setError(errorText(e));
      return null;
    }
  };
  const cards = { pieces: items.map((i) => ({ id: i.id, title: i.title, kind: i.kind })), tasks: tasks.map((t) => ({ id: t.id, text: t.text, status: t.status })) };
  const openCard = (kind: "piece" | "task", id: string) => {
    if (kind === "task") return openTask(id);
    const i = items.find((x) => x.id === id);
    if (i) open(i);
  };
  const pageData = page.data;
  const full = pageData?.plan;
  const openPeek = tasks.find((t) => t.id === props.taskId);
  const counts = pageData?.counts;
  const columns = taskColumns({ team: people, set: actions.set });

  const overview = (
    <>
      <ActionItems
        waitingRows={pageData ? <WaitingRows data={pageData} people={people} me={me} items={items} openTask={openTask} open={open} done={(id) => { const t = tasks.find((x) => x.id === id); if (t) actions.set(t, { status: "done" }); }} approve={(id) => void tryRun(() => approveItem(sb, id))} sendBack={async (id) => { const note = await askText("Describe what to change", { ok: "Send back" }); if (note !== null) await tryRun(() => sendBack(sb, id, note)); }} /> : null}
        waitingCount={pageData ? pageData.needs.review.length + pageData.needs.approve.length + pageData.needs.late.length : 0}
        items={items.filter((i) => !i.approver)} open={open} social={() => navigate("social")} approve={approve} change={(i) => handTia(tia, `Change "${i.title}": `)} write={(i) => void tia.t.ask(`Write "${i.title}".`)} schedule={() => void tia.t.ask("Schedule every piece that's ready.")} busy={!!tia.t.busy} />
      <section aria-label="Brief" className="flex min-w-0 flex-col gap-2">
        <h2 className="text-[16px] font-bold tracking-[-0.018em] text-ink">Brief</h2>
        {full ? (
          <DocEditor
            docKey={plan.id}
            value={full.doc ?? (plan.brief ? (docFromText(plan.brief) as DocJson) : null)}
            onSave={(doc, text) => tryRun(() => savePlan(sb, plan.id, { doc, brief: text.slice(0, BRIEF_MAX) }))}
            people={peopleOf(people)}
            cards={cards}
            onOpenCard={openCard}
            onMakeTask={makeTask}
            placeholder="Who it's for, the one thing they should do, the offer, the dates. Type / for blocks."
          />
        ) : (
          <Loading />
        )}
      </section>
    </>
  );

  const body: Record<PlanTab, React.ReactNode> = {
    overview,
    tasks:
      views.data && view ? (
        <div className="flex min-w-0 flex-col gap-3">
          <ViewTabs sb={sb} ws={ws.id} scope="plan_tasks" plan={planId} views={views.data} current={view.id} onPick={setViewId} />
          <DbView<TaskRow>
            rows={tasks.filter((t) => t.parent_id === null)}
            columns={columns}
            kind={view.kind}
            config={config}
            onConfig={setConfig}
            onOpen={(r) => openTask(r.id)}
            onMove={(r, to) => actions.move(r, to, config.group)}
            onAdd={(text, group) => void actions.add(planId, text, config.group === "status" && group ? { status: group as TaskRow["status"] } : {})}
            dateKey="due"
            me={me}
            empty="No tasks yet."
          />
        </div>
      ) : (
        <Loading />
      ),
    pieces: (
      <div className="flex min-w-0 flex-col gap-3">
        <PlanTable items={items} open={open} setItem={setItem} remove={(i) => void run(() => sb.from("campaign_items").delete().eq("id", i.id))} people={people} setApprover={(i, who) => void tryRun(() => setApprover(sb, i.id, who))} />
        <AddPiece add={(kind, title) => run(() => sb.from("campaign_items").insert({ plan_id: plan.id, workspace_id: ws.id, kind, app: APP_OF[kind], title, made_by: "person", position: items.length }))} />
      </div>
    ),
    calendar: <PlanCalendar plan={plan} items={items} open={open} />,
    docs: <Docs sb={sb} ws={ws.id} plan={planId} docId={props.docId ?? ""} me={me} team={people} cards={cards} open={(id) => navigate("campaigns", id ? `${planId}/doc/${id}` : `${planId}/docs`)} onOpenCard={openCard} onMakeTask={makeTask} />,
    results: (
<Results plan={plan} signups={signups} />
    ),
    activity: (
      <div className="flex min-w-0 flex-col gap-8">
        <section aria-label="Comments" className="flex min-w-0 flex-col gap-3">
          <h2 className="text-[16px] font-bold tracking-[-0.018em] text-ink">Comments</h2>
          <Comments sb={sb} ws={ws.id} plan={planId} target="plan" targetId={planId} me={me} team={people} onTia={(text) => void tia.t.ask(text)} />
        </section>
        <section aria-label="Changes" className="flex min-w-0 flex-col gap-2">
          <h2 className="text-[16px] font-bold tracking-[-0.018em] text-ink">Changes</h2>
          <ActivityFeed sb={sb} ws={ws.id} plan={planId} team={people} />
        </section>
      </div>
    ),
  };
  const TAB_LABEL: Record<PlanTab, string> = { overview: "Overview", tasks: "Tasks", pieces: "Pieces", calendar: "Calendar", docs: "Docs", results: "Results", activity: "Activity" };
  const TAB_COUNT: Partial<Record<PlanTab, number | undefined>> = { tasks: counts?.open_tasks || undefined, pieces: counts?.items || undefined, docs: counts?.docs || undefined, activity: counts?.comments || undefined };

  return (
    <div className="flex h-full min-h-0 flex-col lg:flex-row">
      <div className="min-h-0 min-w-0 flex-1">
        <Page
          icon={<Megaphone size={16} />}
          title={plan.name}
          trail={[back]}
          onRename={(n) => setPlan({ name: n })}
          badge={plan.made_by === "tia" ? <AiTag /> : null}
          actions={
            <>
              <IconButton label={full?.starred ? "Unstar" : "Star"} aria-pressed={!!full?.starred} onClick={() => void tryRun(() => starPlan(sb, planId, !full?.starred))} className={full?.starred ? "text-amber" : ""}>
                <Star size={15} />
              </IconButton>
              <MoreMenu
                label="Campaign options"
                items={[
                  { label: "Save as template", run: () => void saveAsTemplate() },
                  { label: "Delete", danger: true, run: () => void remove() },
                ]}
              />
            </>
          }
        >
          <div className="mx-auto flex max-w-[960px] min-w-0 flex-col gap-6 pb-16">
            <ErrorNote message={error} onClose={() => setError("")} />
            <Props plan={plan} items={items} signups={signups.total} setPlan={setPlan} people={people} />
            <Tabs inline value={tab} onChange={go} tabs={PLAN_TABS.map((t) => ({ value: t, label: TAB_LABEL[t], count: TAB_COUNT[t], icon: TAB_ICON[t] }))} />
            <div className="flex min-w-0 flex-col gap-8">{body[tab]}</div>
          </div>
        </Page>
      </div>
      <TiaPanel h={tia} navigate={navigate} title={plan.name} ideas={IDEAS} />
      {openPeek ? <TaskPeek sb={sb} session={session} ws={ws.id} me={me} team={people} task={openPeek} siblings={tasks} pieces={cards.pieces} actions={actions} onClose={() => openTask("")} onOpenTask={openTask} onOpenPiece={(id) => openCard("piece", id)} /> : null}
    </div>
  );

  async function saveAsTemplate() {
    const tname = (await askText("Save as template", { initial: plan.name, ok: "Save" }))?.trim();
    if (!tname) return;
    await tryRun(() => saveTemplate(sb, plan.id, tname));
    toast("Saved as a template");
  }
  async function remove() {
    if (!(await askConfirm(`Delete ${plan.name}`, { body: "Its emails, posts and drafts stay in their apps.", ok: "Delete", danger: true }))) return;
    await run(() => sb.from("campaign_plans").delete().eq("id", plan.id));
    navigate("campaigns");
  }
}

/** What waits on someone besides pieces to write: tasks Tia handed back, pieces to approve, late tasks. */
function WaitingRows({ data, people, me, items, openTask, open, done, approve, sendBack }: { data: PageData; people: Teammate[]; me: string; items: Item[]; openTask: (id: string) => void; open: (i: Item) => void; done: (id: string) => void; approve: (id: string) => void; sendBack: (id: string) => void }) {
  const { review, approve: toApprove, late } = data.needs;
  const who = (id: string) => (id === "tia" ? "Tia" : shortName(people.find((m) => m.user_id === id)?.email ?? ""));
  const line = ROW;
  return (
    <>
        {review.map((t) => (
          <li key={t.id} className={line}>
            <AiAvatar size={18} />
            <span className="min-w-[180px] flex-1 text-[14px] break-words text-ink">
              <button type="button" onClick={() => openTask(t.id)} className="text-left font-medium hover:underline">{t.text}</button>
              {t.tia_note ? <span className="block text-[13px] text-muted">{t.tia_note}</span> : null}
            </span>
            <span className="flex shrink-0 flex-wrap gap-1.5">
              <Button size="sm" variant="ghost" onClick={() => openTask(t.id)}>Review</Button>
              <Button size="sm" variant="ghost" icon={<Check size={13} />} onClick={() => done(t.id)}>Done</Button>
            </span>
          </li>
        ))}
        {toApprove.map((i) => {
          const item = items.find((x) => x.id === i.id);
          return (
            <li key={i.id} className={line}>
              <span className="shrink-0 text-muted">{KIND_ICON[i.kind]}</span>
              <span className="min-w-[180px] flex-1 text-[14px] break-words text-ink">
                {item && pieceTarget(item) ? <button type="button" onClick={() => open(item)} className="text-left font-medium hover:underline">{i.title}</button> : <span className="font-medium">{i.title}</span>}
                <span className="mt-0.5 flex flex-wrap items-center gap-1.5"><Badge tone="violet">Approval</Badge>{i.approver === me ? null : <WhoChip name={who(i.approver)} />}</span>
              </span>
              {i.approver === me ? (
                <span className="flex shrink-0 flex-wrap gap-1.5">
                  <Button size="sm" variant="ghost" onClick={() => sendBack(i.id)}>Send back</Button>
                  <Button size="sm" variant="ghost" icon={<Check size={13} />} onClick={() => approve(i.id)}>Approve</Button>
                </span>
              ) : null}
            </li>
          );
        })}
        {late.map((t) => (
          <li key={t.id} className={line}>
            <span className="shrink-0 text-danger">
              <ListIcon size={14} />
            </span>
            <span className="min-w-[180px] flex-1 text-[14px] break-words text-ink">
              <button type="button" onClick={() => openTask(t.id)} className="text-left font-medium hover:underline">{t.text}</button>
              <span className="mt-0.5 flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1 text-[12px] text-danger tabular-nums"><Clock size={11} />{fmtDay(t.due)}</span>
                {t.assignee ? <WhoChip name={who(t.assignee)} /> : null}
              </span>
            </span>
          </li>
        ))}
    </>
  );
}

const ROW = "flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-line-light px-4 py-3 last:border-b-0";

/** A person as a small avatar and their name. */
function WhoChip({ name }: { name: string }) {
  return name === "Tia" ? (
    <span className="inline-flex items-center gap-1 text-[12px] text-muted"><AiAvatar size={14} />Tia</span>
  ) : (
    <span className="inline-flex items-center gap-1 text-[12px] text-muted">
      <span className="flex size-3.5 items-center justify-center rounded-full bg-paper-deep text-[9px] font-semibold text-body uppercase">{name.slice(0, 1)}</span>
      {name}
    </span>
  );
}

/** When a piece goes out, as a small calendar chip. */
function WhenChip({ at }: { at: string | null }) {
  return at ? <span className="inline-flex items-center gap-1 text-[12px] text-muted tabular-nums"><CalendarIcon size={11} />{fmtWhen(at)}</span> : null;
}

const WAITING: ItemStatus[] = ["idea", "draft"];

/** What waits on a person: pieces to write or to OK, then the ready ones to schedule. Changes go to Tia. */
const isSocialPost = (i: Item) => i.app === "capybaroar" && !!i.ref;

function ActionItems({ items, waitingRows, waitingCount, open, social, approve, change, write, schedule, busy }: { items: Item[]; waitingRows: React.ReactNode; waitingCount: number; open: (i: Item) => void; social: () => void; approve: (list: Item[]) => void; change: (i: Item) => void; write: (i: Item) => void; schedule: () => void; busy: boolean }) {
  const waiting = items.filter((i) => WAITING.includes(i.status));
  const drafts = waiting.filter((i) => i.status === "draft");
  const ready = items.filter((i) => i.status === "ready");
  const total = waiting.length + (ready.length ? 1 : 0) + waitingCount;
  if (!total) return null;
  return (
    <section aria-label="Action items" className="flex min-w-0 flex-col gap-3">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <h2 className="text-[16px] font-bold tracking-[-0.018em] text-ink">Action items</h2>
        <span className="text-[13px] text-faint tabular-nums">{total}</span>
        <span className="flex-1" />
        {waiting.some(isSocialPost) ? (
          <Button variant="ghost" size="sm" onClick={social}>
            Open in Social
          </Button>
        ) : null}
        {drafts.length > 1 ? (
          <Button size="sm" onClick={() => approve(drafts)}>
            Approve all {drafts.length}
          </Button>
        ) : null}
      </div>
      <ul className="flex min-w-0 flex-col overflow-hidden rounded-xl bg-card shadow-rest">
          {waitingRows}
          {waiting.map((i) => (
            <li key={i.id} className={ROW}>
              <span className="shrink-0 text-muted">{KIND_ICON[i.kind]}</span>
              <span className="min-w-[180px] flex-1 text-[14px] break-words text-ink">
                {pieceTarget(i) ? (
                  <button type="button" onClick={() => open(i)} className="rounded-sm text-left font-medium hover:underline focus-visible:shadow-focus">
                    {i.title}
                  </button>
                ) : (
                  <span className="font-medium">{i.title}</span>
                )}
                <span className="mt-0.5 flex flex-wrap items-center gap-1.5"><Badge tone={ITEM_TONE[i.status]}>{STATUS_LABEL[i.status]}</Badge><WhenChip at={i.goes_out} /></span>
              </span>
              <span className="flex shrink-0 flex-wrap items-center gap-1.5">
                <Button variant="plain" size="sm" onClick={() => change(i)}>
                  Change
                </Button>
                {i.status === "idea" ? (
                  <Button variant="ghost" size="sm" disabled={busy} onClick={() => write(i)}>
                    <AiMark size={13} />
                    Write it
                  </Button>
                ) : (
                  <Button variant="ghost" size="sm" onClick={() => approve([i])}>
                    <Check size={13} />
                    Approve
                  </Button>
                )}
              </span>
            </li>
          ))}
          {ready.length ? (
            <li className={ROW}>
              <span className="shrink-0 text-muted"><CalendarIcon size={14} /></span>
              <span className="min-w-[180px] flex-1 text-[14px] break-words text-ink">
                <span className="font-medium">Schedule</span>
                <span className="mt-0.5 flex flex-wrap items-center gap-1.5"><Badge tone="violet">{`${ready.length} ${STATUS_LABEL.ready}`}</Badge></span>
              </span>
              <Button variant={waiting.length ? "ghost" : "primary"} size="sm" disabled={busy} onClick={schedule}>
                <AiMark size={13} />
                Schedule with Tia
              </Button>
            </li>
          ) : null}
      </ul>
    </section>
  );
}

/** How far toward the goal, as a bar and the count. */
function GoalBar({ done, goal }: { done: number; goal: number }) {
  const share = goal ? Math.min(PERCENT, Math.round((done / goal) * PERCENT)) : 0;
  return (
    <span className="flex min-w-0 items-center gap-2">
      <span className="h-1.5 w-28 overflow-hidden rounded-full bg-paper-deep" role="progressbar" aria-valuenow={share} aria-valuemin={0} aria-valuemax={PERCENT} aria-label="Toward the goal">
        <span className="block h-full rounded-full bg-brand" style={{ width: `${share}%` }} />
      </span>
      <span className="text-[12px] text-muted tabular-nums">{goal ? `${done} / ${goal}` : done}</span>
    </span>
  );
}

/** The fill of each piece status in the pieces bar. */
const BAR_FILL: Record<ItemStatus, string> = { idea: "bg-line-strong", draft: "bg-butter", ready: "bg-lilac", scheduled: "bg-sky", live: "bg-sage", done: "bg-ink", failed: "bg-rose" };

/** The pieces by status, as one bar of segments with a small key. */
function PieceBar({ items }: { items: Item[] }) {
  const counts = ITEM_STATUSES.map((st) => ({ st, n: items.filter((i) => i.status === st).length })).filter((c) => c.n);
  return (
    <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1.5">
      <span className="flex h-1.5 w-48 max-w-full gap-[2px] overflow-hidden rounded-full" aria-hidden>
        {counts.map((c) => <span key={c.st} className={`h-full ${BAR_FILL[c.st]}`} style={{ flexGrow: c.n }} />)}
      </span>
      {counts.map((c) => (
        <span key={c.st} className="inline-flex items-center gap-1 text-[12px] text-muted tabular-nums">
          <span className={`size-1.5 rounded-full ${BAR_FILL[c.st]}`} />
          {`${c.n} ${STATUS_LABEL[c.st]}`}
        </span>
      ))}
    </span>
  );
}

function Prop({ icon, label, children }: { icon: React.ReactNode; label: string; children: React.ReactNode }) {
  return (
    <>
      <dt className="flex items-center gap-2 py-1.5 text-[13px] text-muted [&_svg]:shrink-0">
        {icon}
        {label}
      </dt>
      <dd className="flex min-w-0 flex-wrap items-center gap-2 py-1 text-[13px] text-ink">{children}</dd>
    </>
  );
}

/** A comma list that saves when you leave the box. */
function ListField({ value, onSave, label, placeholder }: { value: string[]; onSave: (v: string[]) => void; label: string; placeholder: string }) {
  const [text, setText] = useState(value.join(", "));
  const [was, setWas] = useState(value);
  if (was !== value) {
    setWas(value);
    setText(value.join(", "));
  }
  return (
    <LineInput
      aria-label={label}
      value={text}
      placeholder={placeholder}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => {
        const next = text.split(",").map((s) => s.trim()).filter(Boolean);
        if (next.join(",") !== value.join(",")) onSave(next);
      }}
      className="max-w-full flex-1"
    />
  );
}

/** The most a goal can count. */
const GOAL_MAX = 100_000_000;

function Props({ plan, items, signups, setPlan, people }: { plan: Plan; items: Item[]; signups: number; setPlan: (p: Partial<Plan>) => void; people: Teammate[] }) {
  const [goal, setGoal] = useState(plan.goal);
  const [count, setCount] = useState(plan.goal_count ? String(plan.goal_count) : "");
  const [wasCount, setWasCount] = useState(plan.goal_count);
  if (wasCount !== plan.goal_count) {
    setWasCount(plan.goal_count);
    setCount(plan.goal_count ? String(plan.goal_count) : "");
  }
  const saveCount = () => {
    const n = Math.min(Number(count.replace(/\D/g, "")) || 0, GOAL_MAX); // digits only
    if (n !== (plan.goal_count ?? 0)) setPlan({ goal_count: n || null });
    setCount(n ? String(n) : "");
  };
  return (
    <dl className="grid min-w-0 grid-cols-[minmax(110px,140px)_minmax(0,1fr)] gap-x-4">
      <Prop icon={<ListIcon size={14} />} label="Status">
        <Select<PlanStatus> ariaLabel="Status" value={plan.status} onChange={(status) => setPlan({ status })} options={PLAN_STATUSES.map((s) => ({ value: s, label: PLAN_STATUS_LABEL[s] }))} shown={<Badge tone={STATUS_TONE[plan.status]}>{PLAN_STATUS_LABEL[plan.status]}</Badge>} down className={IN_PLACE} />
      </Prop>
      <Prop icon={<User size={14} />} label="Owner">
        <Select<string> ariaLabel="Owner" value={plan.owner_id ?? ""} onChange={(v) => setPlan({ owner_id: v || null })} options={[{ value: "", label: "Nobody" }, ...people.map((m) => ({ value: m.user_id, label: shortName(m.email) }))]} down className={IN_PLACE} />
      </Prop>
      <Prop icon={<CalendarIcon size={14} />} label="Dates">
        <DatePick plain label="Starts" value={plan.starts_on ?? ""} onChange={(v) => setPlan({ starts_on: v || null })} placeholder={plan.starts_on ? undefined : "Start"} />
        <span className="text-faint">to</span>
        <DatePick plain label="Ends" value={plan.ends_on ?? ""} min={plan.starts_on ?? undefined} onChange={(v) => setPlan({ ends_on: v || null })} placeholder={plan.ends_on ? undefined : "End"} />
      </Prop>
      <Prop icon={<Megaphone size={14} />} label="Goal">
        <LineInput aria-label="Goal count" inputMode="numeric" value={count} placeholder="0" onChange={(e) => setCount(e.target.value)} onBlur={saveCount} className="w-16 tabular-nums" />
        <LineInput aria-label="Goal" value={goal} placeholder="Sign-ups" onChange={(e) => setGoal(e.target.value)} onBlur={() => goal !== plan.goal && setPlan({ goal: goal.trim() })} className="w-48 max-w-full" />
        <GoalBar done={signups} goal={plan.goal_count ?? 0} />
      </Prop>
      {items.length ? (
        <Prop icon={<Layers size={14} />} label="Pieces">
          <PieceBar items={items} />
        </Prop>
      ) : null}
      <Prop icon={<Users size={14} />} label="Audience">
        <ListField label="Audience" value={plan.audience} onSave={(audience) => setPlan({ audience })} placeholder="Lists or segments, by name" />
      </Prop>
      <Prop icon={<Message size={14} />} label="Channels">
        <ListField label="Channels" value={plan.channels} onSave={(channels) => setPlan({ channels })} placeholder="Email, LinkedIn, X" />
      </Prop>
      <Prop icon={<FileText size={14} />} label="Link tag">
        <code className="font-mono text-[12px] break-all text-muted">utm_campaign={plan.tag || "none"}</code>
      </Prop>
    </dl>
  );
}

function PlanTable({ items, open, setItem, remove, people, setApprover }: { items: Item[]; open: (i: Item) => void; setItem: (i: Item, p: Partial<Item>) => void; remove: (i: Item) => void; people: Teammate[]; setApprover: (i: Item, who: string | null) => void }) {
  if (!items.length) return <p className="text-[13px] text-muted">Nothing planned yet. Ask Tia, or add a piece.</p>;
  return (
    <div className="min-w-0 overflow-x-auto rounded-xl bg-card shadow-rest">
      <table className="w-full min-w-[480px] text-[13px] xl:min-w-[680px]">
        <thead>
          <tr>
            <Th>Name</Th>
            <Th className="hidden xl:table-cell">App</Th>
            <Th>Goes out</Th>
            <Th>Status</Th>
            <Th>Approver</Th>
            <Th className="hidden xl:table-cell">Made by</Th>
            <Th className="w-10">
              <span className="sr-only">Remove</span>
            </Th>
          </tr>
        </thead>
        <tbody>
          {items.map((i) => (
            <tr key={i.id} className="hover:bg-hover">
              <Td className="py-1.5 whitespace-normal!">
                <button type="button" onClick={() => open(i)} disabled={!pieceTarget(i)} className="flex min-w-0 items-center gap-2 rounded-sm text-left break-words text-ink focus-visible:shadow-focus enabled:hover:underline disabled:cursor-default">
                  <span className="shrink-0 text-muted">{KIND_ICON[i.kind]}</span>
                  <span className="min-w-0">
                    {i.title}
                    <span className="block text-[12px] text-muted">{KIND_LABEL[i.kind]}{i.channel ? `, ${i.channel}` : ""}<span className="xl:hidden">{`, ${APP_LABEL[i.app]}`}</span></span>
                  </span>
                </button>
              </Td>
              <Td className="hidden whitespace-nowrap text-muted xl:table-cell">{APP_LABEL[i.app]}</Td>
              <Td className="whitespace-nowrap">
                <DatePick label="Goes out" value={i.goes_out?.slice(0, DAY_CHARS) ?? ""} onChange={(v) => setItem(i, { goes_out: v ? new Date(`${v}T${i.goes_out?.slice(TIME_FROM, TIME_TO) || "09:00"}:00`).toISOString() : null })} placeholder={i.goes_out ? undefined : "Pick a day"} />
              </Td>
              <Td>
                <Select<ItemStatus> ariaLabel="Status" value={i.status} onChange={(status) => setItem(i, { status })} options={(Object.keys(STATUS_LABEL) as ItemStatus[]).map((s) => ({ value: s, label: STATUS_LABEL[s] }))} shown={<Badge tone={ITEM_TONE[i.status]}>{STATUS_LABEL[i.status]}</Badge>} down className={IN_PLACE} />
              </Td>
              <Td>
                <Select<string>
                  ariaLabel="Approver"
                  value={i.approver ?? ""}
                  onChange={(v) => setApprover(i, v || null)}
                  options={[{ value: "", label: "Nobody" }, ...people.map((m) => ({ value: m.user_id, label: shortName(m.email) }))]}
                  shown={i.approver ? <span className="inline-flex items-center gap-1.5">{shortName(people.find((m) => m.user_id === i.approver)?.email ?? "")}{i.approved_at ? <Check size={12} /> : null}</span> : <span className="text-faint">Nobody</span>}
                  down
                  className={IN_PLACE}
                />
              </Td>
              <Td className="hidden xl:table-cell">{i.made_by === "tia" ? <AiTag /> : <span className="text-muted">Person</span>}</Td>
              <Td>
                <IconButton label={`Remove ${i.title}`} onClick={() => remove(i)}>
                  <Trash size={14} />
                </IconButton>
              </Td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Months from the campaign's start (or its first piece) to its end, three at most, each a grid of weeks. */
function PlanCalendar({ plan, items, open }: { plan: Plan; items: Item[]; open: (i: Item) => void }) {
  const months = useMemo(() => {
    const dated = items.filter((i) => i.goes_out).map((i) => i.goes_out!.slice(0, DAY_CHARS));
    const first = plan.starts_on ?? dated[0] ?? new Date().toISOString().slice(0, DAY_CHARS);
    const last = plan.ends_on ?? dated.at(-1) ?? first;
    const start = new Date(`${first.slice(0, DAY_CHARS)}T12:00:00Z`);
    const end = new Date(`${last.slice(0, DAY_CHARS)}T12:00:00Z`);
    const monthsApart = (end.getUTCFullYear() - start.getUTCFullYear()) * 12 + end.getUTCMonth() - start.getUTCMonth();
    const count = Math.min(MAX_MONTHS, Math.max(1, monthsApart + 1));
    return Array.from({ length: count }, (_, n) => {
      const d = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + n, 1));
      return { y: d.getUTCFullYear(), m: d.getUTCMonth() };
    });
  }, [plan.starts_on, plan.ends_on, items]);
  const byDay = useMemo(() => {
    const map = new Map<string, Item[]>();
    items.filter((i) => i.goes_out).forEach((i) => {
      const d = new Date(i.goes_out!);
      const key = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
      map.set(key, [...(map.get(key) ?? []), i]);
    });
    return map;
  }, [items]);
  const undated = items.filter((i) => !i.goes_out);
  return (
    <div className="flex min-w-0 flex-col gap-4">
      {months.map(({ y, m }) => {
        const firstDay = new Date(y, m, 1).getDay();
        const days = new Date(y, m + 1, 0).getDate();
        const cells = [...Array(firstDay).fill(null), ...Array.from({ length: days }, (_, d) => d + 1)];
        return (
          <section key={`${y}-${m}`} className="min-w-0 overflow-x-auto rounded-xl bg-card shadow-rest">
            <h3 className="border-b border-line px-3 py-2 text-[13px] font-medium text-ink">{new Date(y, m, 1).toLocaleDateString(undefined, { month: "long", year: "numeric" })}</h3>
            <div className="grid min-w-[640px] grid-cols-7">
              {Array.from({ length: WEEK_DAYS }, (_, d) => (
                <div key={d} className="border-b border-line px-2 py-1 text-[12px] text-muted">
                  {new Date(SUNDAY + d * DAY_MS).toLocaleDateString(undefined, { weekday: "short", timeZone: "UTC" })}
                </div>
              ))}
              {cells.map((d, n) => (
                <div key={n} className="min-h-[84px] min-w-0 border-b border-l border-line p-1.5 first:border-l-0 [&:nth-child(7n+1)]:border-l-0">
                  {d ? <span className="text-[12px] text-muted tabular-nums">{d}</span> : null}
                  <div className="mt-1 flex min-w-0 flex-col gap-1">
                    {(d ? (byDay.get(`${y}-${m}-${d}`) ?? []) : []).map((i) => (
                      <button key={i.id} type="button" onClick={() => open(i)} title={`${i.title}, ${fmtWhen(i.goes_out)}`} className="flex min-w-0 items-start gap-1 rounded-sm bg-paper px-1.5 py-1 text-left text-[12px] leading-snug break-words text-ink shadow-chip hover:bg-hover focus-visible:shadow-focus">
                        <span className="mt-px shrink-0 text-muted [&_svg]:size-3">{KIND_ICON[i.kind]}</span>
                        <span className="min-w-0 [overflow-wrap:anywhere]">{i.title}</span>
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </section>
        );
      })}
      {undated.length ? <p className="text-[13px] text-muted">No date yet: {undated.map((i) => i.title).join(", ")}</p> : null}
      <p className="sr-only">{fmtDay(plan.starts_on)}</p>
    </div>
  );
}

function AddPiece({ add }: { add: (kind: ItemKind, title: string) => Promise<void> }) {
  const [kind, setKind] = useState<ItemKind>("email");
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const go = async () => {
    if (!title.trim()) return;
    setBusy(true);
    await add(kind, title.trim());
    setTitle("");
    setBusy(false);
  };
  return (
    <form
      className="flex min-w-0 flex-wrap items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        void go();
      }}
    >
      <Select<ItemKind> ariaLabel="Kind" value={kind} onChange={setKind} options={NEW_ITEM_KINDS.map((k) => ({ value: k, label: KIND_LABEL[k] }))} down />
      <Input aria-label="New piece" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Add a piece" className="h-8 min-w-0 flex-1" />
      <Button type="submit" variant="ghost" size="sm" busy={busy} disabled={!title.trim()}>
        <Plus size={14} />
        Add
      </Button>
    </form>
  );
}

function Results({ plan, signups }: { plan: Plan; signups: Signups }) {
  return (
    <section className="flex min-w-0 flex-col gap-3">
      <h2 className="text-[16px] font-bold tracking-[-0.018em] text-ink">Where sign-ups came from</h2>
      {signups.by_source.length ? (
        <div className="min-w-0 overflow-x-auto rounded-xl bg-card shadow-rest">
          <table className="w-full text-[13px]">
            <thead>
              <tr>
                <Th>Source</Th>
                <Th>Piece</Th>
                <Th className="text-right">Sign-ups</Th>
              </tr>
            </thead>
            <tbody>
              {signups.by_source.map((s) => (
                <tr key={`${s.source}:${s.content}`}>
                  <Td>{s.source || "Direct"}</Td>
                  <Td className="text-muted">{s.content}</Td>
                  <Td className="text-right tabular-nums">{s.n}</Td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="text-[13px] text-muted">Sign-ups show here once form fills carry the tag {plan.tag || "of this campaign"}.</p>
      )}
    </section>
  );
}
