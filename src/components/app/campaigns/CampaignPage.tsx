"use client";

// One campaign (docs/tia-campaigns-plan.md Part 4): its name, one line of facts (Facts.tsx), then its tabs. Overview is
// the pieces in the order they go out (Agenda.tsx) beside the brief, and Calendar is Social's own (PlanCalendar.tsx).
// Every tab shows a piece as the post or email it became really is. Tia is on the right in the campaign's own chat. Everything Tia made can be changed here by hand; a piece a person changed
// is marked theirs, and Tia leaves it alone unless asked.

import { useEffect, useRef, useState } from "react";
import { addTask, approveItem, homeKey, loadPage, loadTasks, loadTeam, loadViews, pageKey, planKey, savePlan, saveTemplate, sendBack, setApprover, starPlan, tasksKey, teamKey, viewsKey } from "@/lib/campaigns/client";
import { docFromText } from "@/lib/campaigns/doc";
import { noteParts } from "@/lib/campaigns/note";
import { byDate, isSocialPost, livePieces, pieceKind, pieceName, pieceTarget, planned, readSpan, unwritten, type EmailTime } from "@/lib/campaigns/pieces";
import { finishedBy, handedBack, openFor, stuck, working } from "@/lib/campaigns/tiaWork";
import { APP_OF, NEW_ITEM_KINDS, KIND_LABEL, STATUS_LABEL, type DocJson, type Item, type ItemKind, type ItemStatus, type PageData, type Plan, type Signups, type Task, type TaskRow, type Teammate } from "@/lib/campaigns/shape";
import { PLAN_TABS, type PlanTab } from "@/lib/nav";
import { rankBetween } from "@/lib/rank";
import { BarChart, CalendarIcon, Check, CheckCircle, Clock, FileText, History, HomeIcon, Layers, ListIcon, Megaphone, Plus, Star, Trash } from "../../Icons";
import { AiAvatar, AiMark, AiTag } from "../Ai";
import { DbView } from "../db/DbView";
import { askConfirm, askText } from "../Dialogs";
import { DatePick, isoDay } from "../DatePick";
import { DocEditor } from "../editor/DocEditor";
import { MoreMenu } from "../emails/AudienceMenus";
import { Select } from "../Select";
import { isPostKey, usePostActions, usePosts } from "../social/parts";
import { toast } from "../Toaster";
import { Badge, Button, ErrorNote, errorText, IconButton, Input, invalidate, Loading, must, Page, postJson, Tabs, Td, Th, useQuery, type ViewProps } from "../ui";
import { PersonAvatar } from "../people";
import { Agenda } from "./Agenda";
import { fmtDay, fmtWhen, plansKey } from "./CampaignsView";
import { Docs } from "./Docs";
import { Facts } from "./Facts";
import { movePiece, PieceMark, PieceTag } from "./pieceParts";
import { PlanCalendar } from "./PlanCalendar";
import { TaskPeek } from "./TaskPeek";
import { peopleOf, taskActions, taskColumns } from "./tasks";
import { ActivityFeed, Comments, shortName } from "./Thread";
import { TiaWork } from "./TiaWork";
import { handTia, openHref, TiaPanel, useCampaignTia, useTiaHandle } from "./TiaPanel";
import { useViewConfig, ViewTabs } from "./ViewTabs";

type Full = { plan: Plan; items: Item[]; tasks: Task[]; signups: Signups };
const IDEAS = ["Write all remaining pieces", "Postpone everything by one week", "Summarize this campaign's performance"];
const TAB_ICON: Record<PlanTab, React.ReactNode> = {
  overview: <HomeIcon size={14} />,
  tasks: <CheckCircle size={14} />,
  pieces: <Layers size={14} />,
  calendar: <CalendarIcon size={14} />,
  docs: <FileText size={14} />,
  results: <BarChart size={14} />,
  activity: <History size={14} />,
};
/** campaign_plans.brief holds at most 20,000 characters; the plain text of the brief doc goes there for Tia. */
const BRIEF_MAX = 20_000;
/** A brief taller than this folds. */
const BRIEF_HEIGHT = 360;
/** How often the page looks again while Tia is at work. */
const WORKING_MS = 8000;
/** A time's hour and minute on this computer's clock, "09:30". */
const clockOf = (iso: string) => `${String(new Date(iso).getHours()).padStart(2, "0")}:${String(new Date(iso).getMinutes()).padStart(2, "0")}`;
/** A property or table cell changed where it stands: plain text until the pointer is on it. */
const IN_PLACE = "-mx-1.5 rounded-sm px-1.5 py-0.5 text-[14px] text-ink hover:bg-hover";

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
  // What became of each piece: its post in Social, or its email here, says when it really goes out.
  const rows = q.data?.items ?? [];
  const span = readSpan(q.data?.plan ?? { starts_on: null, ends_on: null }, rows);
  const social = usePosts(props, span.from, span.to, rows.some(isSocialPost));
  const mails = rows.filter((i) => i.kind === "email" && i.ref).map((i) => i.ref);
  const emails = useQuery(mails.length ? `campaign_emails:${planId}:${mails.join()}` : null, async () => must(await sb.from("emails").select("id, status, send_at").in("id", mails)) as EmailTime[]);
  const act = usePostActions(props);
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
  // While Tia is at work her drafts come in one by one, so the page looks again until she's done.
  const busyTia = working(tq.data ?? []);
  const look = useRef(reload);
  useEffect(() => {
    look.current = reload;
  });
  useEffect(() => {
    if (!busyTia) return;
    const t = setInterval(() => document.visibilityState === "visible" && look.current(), WORKING_MS);
    return () => clearInterval(t);
  }, [busyTia]);
  const [asking, setAsking] = useState(false);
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

  if (q.error) return <Page title="Campaign" trail={[back]}><ErrorNote message={q.error} onRetry={q.reload} /></Page>;
  if (!q.data) return <Page title="Campaign" trail={[back]}><Loading /></Page>;
  const { plan, signups } = q.data;
  const items = livePieces(q.data.items, social.data?.posts ?? [], emails.data ?? [], new Map(social.data?.channels.map((c) => [c.id, c.network]))).sort(byDate);
  const tasks = tq.data ?? [];
  const people = team.data ?? [];
  const handed = handedBack(tasks, items);
  const shown = new Set(handed.flatMap((h) => h.drafts.flatMap((d) => (d.item ? [d.item.id] : []))));
  const setPlan = (patch: Partial<Plan> & Record<string, unknown>) => {
    q.set({ ...q.data!, plan: { ...plan, ...patch } });
    void tryRun(() => savePlan(sb, plan.id, patch));
  };
  const setItem = (i: Item, patch: Partial<Item>) => void run(() => sb.from("campaign_items").update({ ...patch, made_by: "person", updated_at: new Date().toISOString() }).eq("id", i.id));
  // An OK changes only the status: the words stay Tia's, so she may still polish them. A social post's OK schedules
  // it in Social, at its own time or the next free slot. A piece with an approver goes through its approval.
  const approve = (list: Item[]) => {
    for (const t of finishedBy(handed, list)) actions.set(t, { status: "done" });
    const posts = list.filter(isSocialPost);
    const rest = list.filter((i) => !isSocialPost(i));
    q.set({ ...q.data!, items: q.data!.items.map((i) => (rest.some((x) => x.id === i.id) ? { ...i, status: "ready" } : i)) });
    if (rest.length) void tryRun(() => Promise.all(rest.map((i) => approveItem(sb, i.id))));
    if (posts.length)
      void postJson<{ failed: { error: string }[] }>(session, "/api/social/posts", { workspaceId: ws.id, action: "approve", ids: posts.map((i) => i.ref) })
        .then((r) => setError(r.failed[0]?.error ?? ""))
        .catch((e) => setError(errorText(e)))
        .finally(() => {
          invalidate(isPostKey(ws.id));
          reload();
        });
  };
  /** A new day for a piece. One that is a post by now moves in Social too. */
  const setDay = (i: Item, day: string) => {
    const at = day ? new Date(`${day}T${i.goes_out ? clockOf(i.goes_out) : "09:00"}`).toISOString() : null;
    const post = isSocialPost(i) ? social.data?.posts.find((p) => p.id === i.ref) : undefined;
    void (post && at ? act.move(post, at) : movePiece(sb, ws.id, i, at));
  };
  /** Tia writes them, one task each, so each comes back on its own. */
  const write = async (list: Item[]) => {
    setAsking(true);
    await tryRun(() => postJson(session, "/api/campaigns/tasks", { workspaceId: ws.id, planId, pieces: list.map((i) => i.id) }));
    setAsking(false);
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

  const askChanges = async (id: string) => {
    const note = await askText("Describe what to change", { ok: "Request changes" });
    if (note !== null) await tryRun(() => sendBack(sb, id, note));
  };
  const finish = (id: string) => {
    const t = tasks.find((x) => x.id === id);
    if (t) actions.set(t, { status: "done" });
  };
  const needs = pageData && {
    review: pageData.needs.review.filter((t) => t.assignee !== "tia"),
    approve: pageData.needs.approve.filter((i) => !shown.has(i.id) && !unwritten({ ...(items.find((x) => x.id === i.id) ?? { app: "claritia", ref: "x", status: "ready" }), kind: i.kind })),
    late: pageData.needs.late,
    stuck: stuck(tasks),
  };
  const waiting = needs ? (
    <WaitingRows
      needs={needs}
      people={people}
      me={me}
      items={items}
      openTask={openTask}
      open={open}
      done={finish}
      approve={(id) => void tryRun(() => approveItem(sb, id))}
      sendBack={(id) => void askChanges(id)}
    />
  ) : null;
  const overview = (
    <div className="@container min-w-0">
      <div className="flex min-w-0 max-w-[1320px] flex-col gap-10 @[940px]:flex-row">
        <div className="min-w-0 flex-1 empty:hidden">
          <Agenda
            items={items}
            waiting={waiting}
            waitingCount={needs ? needs.review.length + needs.approve.length + needs.late.length + needs.stuck.length : 0}
            work={
              handed.length ? (
                <TiaWork
                  sb={sb}
                  ws={ws.id}
                  handed={handed}
                  me={me}
                  who={(id) => shortName(people.find((m) => m.user_id === id)?.email ?? "a team member")}
                  open={(d) => (d.item ? open(d.item) : openHref(navigate)(d.href))}
                  openTask={openTask}
                  change={(i) => handTia(tia, `Change "${i.title}": `)}
                  sendBack={(id) => void askChanges(id)}
                  approve={approve}
                  done={finish}
                />
              ) : null
            }
            workCount={handed.length ? Math.max(1, shown.size) : 0}
            shown={shown}
            tia={openFor(tasks)}
            busy={asking}
            open={open}
            change={(i) => handTia(tia, `Change "${i.title}": `)}
            write={(list) => void write(list)}
            openTask={openTask}
            approve={approve}
            schedule={() => void tia.t.ask("Schedule every piece that's ready.")}
            social={() => navigate("social")}
          />
        </div>
        <section aria-label="Brief" className="flex min-w-0 flex-1 flex-col gap-2 @[940px]:max-w-[440px] @[940px]:only:max-w-[760px]">
          <h2 className="flex min-h-8 items-center text-[16px] font-bold tracking-[-0.018em] text-ink">Brief</h2>
          {full ? (
            <Brief>
              <DocEditor
                docKey={plan.id}
                value={full.doc ?? (plan.brief ? (docFromText(plan.brief) as DocJson) : null)}
                onSave={(doc, text) => tryRun(() => savePlan(sb, plan.id, { doc, brief: text.slice(0, BRIEF_MAX) }))}
                people={peopleOf(people)}
                cards={cards}
                onOpenCard={openCard}
                onMakeTask={makeTask}
                placeholder="Audience, call to action, offer and key dates. Type / for blocks."
              />
            </Brief>
          ) : (
            <Loading />
          )}
        </section>
      </div>
    </div>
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
        <PlanTable items={items} open={open} setItem={setItem} setDay={setDay} remove={(i) => void run(() => sb.from("campaign_items").delete().eq("id", i.id))} people={people} setApprover={(i, who) => void tryRun(() => setApprover(sb, i.id, who))} />
        <AddPiece add={(kind, title) => run(() => sb.from("campaign_items").insert({ plan_id: plan.id, workspace_id: ws.id, kind, app: APP_OF[kind], title, made_by: "person", position: items.length }))} />
      </div>
    ),
    calendar: <PlanCalendar {...props} plan={plan} items={items} busy={asking} write={(i) => void write([i])} />,
    docs: <Docs sb={sb} ws={ws.id} plan={planId} docId={props.docId ?? ""} me={me} team={people} cards={cards} open={(id) => navigate("campaigns", id ? `${planId}/doc/${id}` : `${planId}/docs`)} onOpenCard={openCard} onMakeTask={makeTask} write={(what) => void tia.t.ask(what)} busy={!!tia.t.busy} />,
    results: <Results plan={plan} signups={signups} />,
    activity: (
      <div className="flex max-w-[760px] min-w-0 flex-col gap-8">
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
          <div className="flex min-w-0 flex-col gap-5 pb-28">
            <ErrorNote message={error || act.error} onClose={() => (setError(""), act.clearError())} />
            <Facts plan={plan} signups={signups.total} setPlan={setPlan} people={people} />
            <Tabs inline value={tab} onChange={go} tabs={PLAN_TABS.map((t) => ({ value: t, label: TAB_LABEL[t], count: TAB_COUNT[t], icon: TAB_ICON[t] }))} />
            <div className="min-w-0">{body[tab]}</div>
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
    if (!(await askConfirm(`Delete ${plan.name}`, { body: "Its emails, posts and drafts are kept.", ok: "Delete", danger: true }))) return;
    await run(() => sb.from("campaign_plans").delete().eq("id", plan.id));
    navigate("campaigns");
  }
}

/** The brief, folded when it's long: the work beside it is what the page is for. Writing in it opens it. */
function Brief({ children }: { children: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  /** Where it folds: after the last whole line of the doc that fits, so no words are cut. 0 when it all fits. */
  const [fold, setFold] = useState(0);
  useEffect(() => {
    const inner = box.current?.firstElementChild;
    if (!inner) return;
    const size = new ResizeObserver(() => {
      if (inner.scrollHeight <= BRIEF_HEIGHT) return setFold(0);
      const top = inner.getBoundingClientRect().top;
      const ends = [...inner.querySelectorAll(".ProseMirror :is(p, h1, h2, h3, li, img, hr)")].map((c) => c.getBoundingClientRect().bottom - top).filter((y) => y <= BRIEF_HEIGHT);
      setFold(Math.ceil(ends.at(-1) ?? BRIEF_HEIGHT));
    });
    size.observe(inner);
    return () => size.disconnect();
  }, []);
  const folded = fold > 0 && !open;
  return (
    <>
      <div ref={box} onFocusCapture={() => setOpen(true)} className={`-ml-[28px] min-w-0 ${folded ? "overflow-hidden" : ""}`} style={folded ? { maxHeight: fold } : undefined}>
        {children}
      </div>
      {fold ? (
        <Button variant="plain" size="sm" className="w-fit" icon={<FileText size={13} />} aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? "Show less" : "Show full brief"}
        </Button>
      ) : null}
    </>
  );
}

type Needs = PageData["needs"] & { stuck: TaskRow[] };
/** What waits on someone besides pieces to write: a teammate's task to review, pieces to approve, late tasks, and what Tia is stuck on. */
function WaitingRows({ needs, people, me, items, openTask, open, done, approve, sendBack }: { needs: Needs; people: Teammate[]; me: string; items: Item[]; openTask: (id: string) => void; open: (i: Item) => void; done: (id: string) => void; approve: (id: string) => void; sendBack: (id: string) => void }) {
  const { review, approve: toApprove, late, stuck: blocked } = needs;
  const person = (id: string) => people.find((m) => m.user_id === id);
  const who = (id: string) => (id === "tia" ? "Tia" : shortName(person(id)?.email ?? ""));
  const line = ROW;
  return (
    <>
        {review.map((t) => (
          <li key={t.id} className={line}>
            <PersonAvatar photo={person(t.assignee)?.photo} label={who(t.assignee)} size={18} />
            <span className="min-w-[180px] flex-1 text-[14px] break-words text-ink">
              <button type="button" onClick={() => openTask(t.id)} className="text-left font-medium hover:underline">{t.text}</button>
            </span>
            <span className="flex shrink-0 flex-wrap gap-1.5">
              <Button size="sm" variant="ghost" onClick={() => openTask(t.id)}>Review</Button>
              <Button size="sm" variant="ghost" icon={<Check size={13} />} onClick={() => done(t.id)}>Done</Button>
            </span>
          </li>
        ))}
        {blocked.map((t) => (
          <li key={t.id} className={line}>
            <AiAvatar size={18} />
            <span className="min-w-[180px] flex-1 text-[14px] break-words text-ink">
              <button type="button" onClick={() => openTask(t.id)} className="text-left font-medium hover:underline">{t.text}</button>
              <span className="block text-[13px] text-muted">{noteParts(t.tia_note).summary}</span>
            </span>
            <Button size="sm" variant="ghost" icon={<AiMark size={13} />} onClick={() => openTask(t.id)}>Help Tia</Button>
          </li>
        ))}
        {toApprove.map((i) => {
          const item = items.find((x) => x.id === i.id);
          return (
            <li key={i.id} className={line}>
              <PieceMark piece={{ ...i, channel: item?.channel ?? "" }} />
              <span className="min-w-[180px] flex-1 text-[14px] break-words text-ink">
                {item && pieceTarget(item) ? <button type="button" onClick={() => open(item)} className="text-left font-medium hover:underline">{i.title}</button> : <span className="font-medium">{i.title}</span>}
                <span className="mt-0.5 flex flex-wrap items-center gap-1.5"><Badge tone="violet">Approval</Badge>{i.approver === me ? null : <WhoChip name={who(i.approver)} photo={person(i.approver)?.photo} />}</span>
              </span>
              {i.approver === me ? (
                <span className="flex shrink-0 flex-wrap gap-1.5">
                  <Button size="sm" variant="ghost" onClick={() => sendBack(i.id)}>Request changes</Button>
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
                {t.assignee ? <WhoChip name={who(t.assignee)} photo={person(t.assignee)?.photo} /> : null}
              </span>
            </span>
          </li>
        ))}
    </>
  );
}

const ROW = "flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-line-light px-4 py-3 last:border-b-0";

/** A person as a small avatar and their name. */
function WhoChip({ name, photo }: { name: string; photo?: string | null }) {
  return name === "Tia" ? (
    <span className="inline-flex items-center gap-1 text-[12px] text-muted"><AiAvatar size={14} />Tia</span>
  ) : (
    <span className="inline-flex items-center gap-1 text-[12px] text-muted">
      <PersonAvatar photo={photo} label={name} size={14} />
      {name}
    </span>
  );
}

/** The pieces as a table. A post or email that is set to go shows what it is; the rest can be changed here. */
function PlanTable({ items, open, setItem, setDay, remove, people, setApprover }: { items: Item[]; open: (i: Item) => void; setItem: (i: Item, p: Partial<Item>) => void; setDay: (i: Item, day: string) => void; remove: (i: Item) => void; people: Teammate[]; setApprover: (i: Item, who: string | null) => void }) {
  if (!items.length) return <p className="text-[13px] text-muted">No content planned. Ask Tia or add a piece.</p>;
  return (
    <div className="min-w-0 overflow-x-auto rounded-xl bg-card shadow-rest">
      <table className="w-full min-w-[480px] text-[13px]">
        <thead>
          <tr>
            <Th>Name</Th>
            <Th>Send date</Th>
            <Th>Status</Th>
            <Th>Approver</Th>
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
                  <PieceMark piece={i} size={16} />
                  <span className="min-w-0">
                    <span className="flex flex-wrap items-center gap-1.5">
                      {pieceName(i)}
                      {i.made_by === "tia" ? <AiTag /> : null}
                    </span>
                    <span className="block text-[12px] text-muted">{pieceKind(i)}</span>
                  </span>
                </button>
              </Td>
              <Td className="whitespace-nowrap">
                {planned(i) || (isSocialPost(i) && i.status === "scheduled") ? (
                  <DatePick label="Send date" value={i.goes_out ? isoDay(new Date(i.goes_out)) : ""} onChange={(v) => setDay(i, v)} placeholder={i.goes_out ? undefined : "Select a date"} />
                ) : (
                  <span className="text-ink tabular-nums">{i.goes_out ? fmtWhen(i.goes_out) : "No date"}</span>
                )}
              </Td>
              <Td>
                {isSocialPost(i) || (i.kind === "email" && i.ref && !planned(i)) ? (
                  <PieceTag status={i.status} />
                ) : (
                  <Select<ItemStatus> ariaLabel="Status" value={i.status} onChange={(status) => setItem(i, { status })} options={(Object.keys(STATUS_LABEL) as ItemStatus[]).map((s) => ({ value: s, label: STATUS_LABEL[s] }))} shown={<PieceTag status={i.status} />} down className={IN_PLACE} />
                )}
              </Td>
              <Td>
                <Select<string>
                  ariaLabel="Approver"
                  value={i.approver ?? ""}
                  onChange={(v) => setApprover(i, v || null)}
                  options={[{ value: "", label: "Unassigned" }, ...people.map((m) => ({ value: m.user_id, label: shortName(m.email) }))]}
                  shown={i.approver ? <span className="inline-flex items-center gap-1.5">{shortName(people.find((m) => m.user_id === i.approver)?.email ?? "")}{i.approved_at ? <Check size={12} /> : null}</span> : <span className="text-faint">Unassigned</span>}
                  down
                  className={IN_PLACE}
                />
              </Td>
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
      <Select<ItemKind> ariaLabel="Type" value={kind} onChange={setKind} options={NEW_ITEM_KINDS.map((k) => ({ value: k, label: KIND_LABEL[k] }))} down />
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
      <h2 className="text-[16px] font-bold tracking-[-0.018em] text-ink">Sign-up sources</h2>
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
        <p className="text-[13px] text-muted">Sign-ups appear after form submissions include the tag {plan.tag || "of this campaign"}.</p>
      )}
    </section>
  );
}
