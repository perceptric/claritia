"use client";

// One campaign (docs/tia-campaigns-plan.md Part 4), laid out like a Notion page: its name, the properties (status,
// dates, goal, audience, channels, link tag), the brief, the plan as a table or a calendar, tasks and results, with Tia
// on the right in the campaign's own chat. Everything Tia made can be changed here by hand; a piece a person changed
// is marked theirs, and Tia leaves it alone unless asked.

import { useMemo, useState } from "react";
import { APP_OF, ITEM_KINDS, KIND_LABEL, PLAN_STATUSES, PLAN_STATUS_LABEL, STATUS_LABEL, type Item, type ItemKind, type ItemStatus, type Plan, type PlanStatus, type Signups, type Task } from "@/lib/campaigns/shape";
import { CalendarIcon, FileText, FormIcon, ListIcon, Mail, Megaphone, Message, Plus, Trash, Branch, Users } from "../../Icons";
import { AiTag } from "../Ai";
import { askConfirm } from "../Dialogs";
import { DatePick } from "../DatePick";
import { Select } from "../Select";
import { Badge, Button, Checkbox, ErrorNote, errorText, IconButton, Input, invalidate, Loading, must, NumberField, Page, Segmented, Td, Th, useQuery, type Tone, type ViewProps } from "../ui";
import { fmtDay, fmtWhen, plansKey, STATUS_TONE } from "./CampaignsView";
import { TiaPanel } from "./TiaPanel";

type Full = { plan: Plan; items: Item[]; tasks: Task[]; signups: Signups };
const ITEM_TONE: Record<ItemStatus, Tone> = { idea: "gray", draft: "gray", ready: "violet", scheduled: "sky", live: "green", done: "green", failed: "red" };
const APP_LABEL = { claritia: "Claritia", capybaroar: "Capybaroar", arrowsterr: "Arrowsterr" } as const;
const KIND_ICON: Record<ItemKind, React.ReactNode> = {
  email: <Mail size={14} />,
  social: <Message size={14} />,
  blog: <FileText size={14} />,
  form: <FormIcon size={14} />,
  page: <FileText size={14} />,
  workflow: <Branch size={14} />,
  meeting: <CalendarIcon size={14} />,
  other: <ListIcon size={14} />,
};
const IDEAS = ["Write the invite email", "Draft a LinkedIn post for this", "How is this campaign doing?"];
const PERCENT = 100;
const WEEK_DAYS = 7;
const DAY_CHARS = 10;
const MAX_MONTHS = 3;
const MIN_BRIEF_ROWS = 4;
/** "2026-11-24T09:00:00.000Z" → "09:00": characters 11 to 16. */
const TIME_FROM = DAY_CHARS + 1;
const TIME_TO = TIME_FROM + 5;
/** A week known to start on a Sunday (Feb 1, 2026), for the weekday names. */
const SUNDAY = Date.UTC(2026, 1, 1);
const DAY_MS = 86_400_000;
export const planKey = (id: string) => `campaign_plan:${id}`;

/** Where a piece opens: its own page in Claritia, or its editor here for Capybaroar and Arrowsterr. */
export function pieceTarget(i: Item): { route: "emails" | "forms" | "pages" | "campaigns"; id: string } | null {
  if (i.app !== "claritia") return { route: "campaigns", id: `${i.plan_id}/piece/${i.id}` };
  if (!i.ref) return null;
  if (i.kind === "email") return { route: "emails", id: `campaigns/${i.ref}` };
  if (i.kind === "form") return { route: "forms", id: i.ref };
  if (i.kind === "page") return { route: "pages", id: i.ref };
  return null;
}

export function CampaignPage(props: ViewProps & { planId: string }) {
  const { sb, ws, navigate, planId } = props;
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
  const [error, setError] = useState("");
  const [view, setView] = useState<"table" | "calendar">("table");
  const reload = () => {
    q.reload();
    invalidate(plansKey(ws.id));
  };
  const run = async (f: () => PromiseLike<{ error: { message: string } | null }>) => {
    setError("");
    const r = await f();
    if (r.error) setError(r.error.message);
    reload();
  };
  const back = { label: "Campaigns", onClick: () => navigate("campaigns") };

  if (q.error) return <Page title="Campaign" trail={[back]}><ErrorNote message={errorText(q.error)} onRetry={q.reload} /></Page>;
  if (!q.data) return <Page title="Campaign" trail={[back]}><Loading /></Page>;
  const { plan, items, tasks, signups } = q.data;
  const setPlan = (patch: Partial<Plan>) => {
    q.set({ ...q.data!, plan: { ...plan, ...patch } });
    void run(() => sb.from("campaign_plans").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", plan.id));
  };
  const setItem = (i: Item, patch: Partial<Item>) => void run(() => sb.from("campaign_items").update({ ...patch, made_by: "person", updated_at: new Date().toISOString() }).eq("id", i.id));
  const open = (i: Item) => {
    const t = pieceTarget(i);
    if (t) navigate(t.route, t.id);
  };

  return (
    <div className="flex h-full min-h-0 flex-col lg:flex-row">
      <div className="min-h-0 min-w-0 flex-1">
        <Page
          icon={<Megaphone size={16} />}
          title={plan.name}
          trail={[back]}
          onRename={(name) => setPlan({ name })}
          badge={plan.made_by === "tia" ? <AiTag /> : null}
          actions={
            <Button
              variant="ghost"
              size="sm"
              onClick={async () => {
                if (!(await askConfirm(`Delete ${plan.name}?`, { body: "Its emails, posts and drafts stay in their apps.", ok: "Delete", danger: true }))) return;
                await run(() => sb.from("campaign_plans").delete().eq("id", plan.id));
                navigate("campaigns");
              }}
            >
              Delete
            </Button>
          }
        >
          <div className="mx-auto flex max-w-[880px] min-w-0 flex-col gap-8 pb-16">
            <ErrorNote message={error} onClose={() => setError("")} />
            <Props plan={plan} signups={signups.total} setPlan={setPlan} />
            <Brief plan={plan} setPlan={setPlan} />
            <section className="flex min-w-0 flex-col gap-3">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <h2 className="text-[15px] font-semibold text-ink">Plan</h2>
                <span className="text-[13px] text-faint tabular-nums">{items.length}</span>
                <span className="flex-1" />
                <Segmented size="sm" label="View" value={view} onChange={setView} options={[{ value: "table", label: "Table" }, { value: "calendar", label: "Calendar" }]} />
              </div>
              {view === "table" ? <PlanTable items={items} open={open} setItem={setItem} remove={(i) => void run(() => sb.from("campaign_items").delete().eq("id", i.id))} /> : <PlanCalendar plan={plan} items={items} open={open} />}
              <AddPiece add={(kind, title) => run(() => sb.from("campaign_items").insert({ plan_id: plan.id, workspace_id: ws.id, kind, app: APP_OF[kind], title, made_by: "person", position: items.length }))} />
            </section>
            <Tasks tasks={tasks} toggle={(t, done) => void run(() => sb.from("campaign_tasks").update({ done }).eq("id", t.id))} add={(text) => run(() => sb.from("campaign_tasks").insert({ plan_id: plan.id, workspace_id: ws.id, text, position: tasks.length }))} remove={(t) => void run(() => sb.from("campaign_tasks").delete().eq("id", t.id))} />
            <Results plan={plan} signups={signups} />
          </div>
        </Page>
      </div>
      <TiaPanel session={props.session} ws={ws} navigate={navigate} planId={plan.id} title={plan.name} ideas={IDEAS} onChanged={reload} />
    </div>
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
    <Input
      aria-label={label}
      value={text}
      placeholder={placeholder}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => {
        const next = text.split(",").map((s) => s.trim()).filter(Boolean);
        if (next.join(",") !== value.join(",")) onSave(next);
      }}
      className="h-8 max-w-full min-w-0 flex-1"
    />
  );
}

function Props({ plan, signups, setPlan }: { plan: Plan; signups: number; setPlan: (p: Partial<Plan>) => void }) {
  const [goal, setGoal] = useState(plan.goal);
  return (
    <dl className="grid min-w-0 grid-cols-[minmax(110px,140px)_minmax(0,1fr)] gap-x-4">
      <Prop icon={<ListIcon size={14} />} label="Status">
        <Select<PlanStatus> ariaLabel="Status" value={plan.status} onChange={(status) => setPlan({ status })} options={PLAN_STATUSES.map((s) => ({ value: s, label: PLAN_STATUS_LABEL[s] }))} shown={<Badge tone={STATUS_TONE[plan.status]}>{PLAN_STATUS_LABEL[plan.status]}</Badge>} down />
      </Prop>
      <Prop icon={<CalendarIcon size={14} />} label="Dates">
        <DatePick label="Starts" value={plan.starts_on ?? ""} onChange={(v) => setPlan({ starts_on: v || null })} placeholder={plan.starts_on ? undefined : "Start"} />
        <span className="text-faint">to</span>
        <DatePick label="Ends" value={plan.ends_on ?? ""} min={plan.starts_on ?? undefined} onChange={(v) => setPlan({ ends_on: v || null })} placeholder={plan.ends_on ? undefined : "End"} />
      </Prop>
      <Prop icon={<Megaphone size={14} />} label="Goal">
        <Input aria-label="Goal" value={goal} placeholder="Sign-ups" onChange={(e) => setGoal(e.target.value)} onBlur={() => goal !== plan.goal && setPlan({ goal: goal.trim() })} className="h-8 w-40 min-w-0" />
        <NumberField label="Goal count" value={plan.goal_count ?? 0} max={100_000_000} onChange={(n) => setPlan({ goal_count: n || null })} />
        <span className="text-muted tabular-nums">{signups} so far</span>
      </Prop>
      <Prop icon={<Users size={14} />} label="Audience">
        <ListField label="Audience" value={plan.audience} onSave={(audience) => setPlan({ audience })} placeholder="Lists or segments, by name" />
      </Prop>
      <Prop icon={<Message size={14} />} label="Channels">
        <ListField label="Channels" value={plan.channels} onSave={(channels) => setPlan({ channels })} placeholder="Email, LinkedIn, X, Blog" />
      </Prop>
      <Prop icon={<FileText size={14} />} label="Link tag">
        <code className="rounded-sm bg-paper px-1.5 py-0.5 font-mono text-[12px] break-all shadow-chip">utm_campaign={plan.tag || "none"}</code>
      </Prop>
    </dl>
  );
}

function Brief({ plan, setPlan }: { plan: Plan; setPlan: (p: Partial<Plan>) => void }) {
  const [text, setText] = useState(plan.brief);
  const [was, setWas] = useState(plan.brief);
  if (was !== plan.brief) {
    setWas(plan.brief);
    setText(plan.brief);
  }
  return (
    <section className="flex min-w-0 flex-col gap-2">
      <h2 className="text-[15px] font-semibold text-ink">Brief</h2>
      <textarea
        aria-label="Brief"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => text !== plan.brief && setPlan({ brief: text })}
        rows={Math.max(MIN_BRIEF_ROWS, text.split("\n").length + 1)}
        placeholder="Who it's for, the one thing they should do, the offer, the dates, the tone"
        className="min-w-0 resize-y rounded-lg bg-transparent px-0 py-1 text-[14px] leading-relaxed text-body outline-none placeholder:text-faint hover:bg-hover/40 focus:bg-paper focus:px-3"
      />
    </section>
  );
}

function PlanTable({ items, open, setItem, remove }: { items: Item[]; open: (i: Item) => void; setItem: (i: Item, p: Partial<Item>) => void; remove: (i: Item) => void }) {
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
                <Select<ItemStatus> ariaLabel="Status" value={i.status} onChange={(status) => setItem(i, { status })} options={(Object.keys(STATUS_LABEL) as ItemStatus[]).map((s) => ({ value: s, label: STATUS_LABEL[s] }))} shown={<Badge tone={ITEM_TONE[i.status]}>{STATUS_LABEL[i.status]}</Badge>} down />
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
                <div key={d} className="border-b border-line px-2 py-1 text-[11.5px] text-muted">
                  {new Date(SUNDAY + d * DAY_MS).toLocaleDateString(undefined, { weekday: "short", timeZone: "UTC" })}
                </div>
              ))}
              {cells.map((d, n) => (
                <div key={n} className="min-h-[84px] min-w-0 border-b border-l border-line p-1.5 first:border-l-0 [&:nth-child(7n+1)]:border-l-0">
                  {d ? <span className="text-[11.5px] text-muted tabular-nums">{d}</span> : null}
                  <div className="mt-1 flex min-w-0 flex-col gap-1">
                    {(d ? (byDay.get(`${y}-${m}-${d}`) ?? []) : []).map((i) => (
                      <button key={i.id} type="button" onClick={() => open(i)} title={`${i.title}, ${fmtWhen(i.goes_out)}`} className="flex min-w-0 items-start gap-1 rounded-sm bg-paper px-1.5 py-1 text-left text-[11.5px] leading-snug break-words text-ink shadow-chip hover:bg-hover focus-visible:shadow-focus">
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
      <Select<ItemKind> ariaLabel="Kind" value={kind} onChange={setKind} options={ITEM_KINDS.map((k) => ({ value: k, label: KIND_LABEL[k] }))} down />
      <Input aria-label="New piece" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Add a piece" className="h-8 min-w-0 flex-1" />
      <Button type="submit" variant="ghost" size="sm" busy={busy} disabled={!title.trim()}>
        <Plus size={14} />
        Add
      </Button>
    </form>
  );
}

function Tasks({ tasks, toggle, add, remove }: { tasks: Task[]; toggle: (t: Task, done: boolean) => void; add: (text: string) => Promise<void>; remove: (t: Task) => void }) {
  const [text, setText] = useState("");
  return (
    <section className="flex min-w-0 flex-col gap-2">
      <h2 className="text-[15px] font-semibold text-ink">Tasks</h2>
      <ul className="flex min-w-0 flex-col">
        {tasks.map((t) => (
          <li key={t.id} className="group flex min-w-0 items-center gap-2 border-b border-line py-1.5">
            <Checkbox on={t.done} onChange={(v) => toggle(t, v)} label={t.text} />
            <span className={`min-w-0 flex-1 text-[13.5px] break-words ${t.done ? "text-muted line-through" : "text-ink"}`}>{t.text}</span>
            {t.who ? <span className="text-[12px] text-muted">{t.who}</span> : null}
            {t.due ? <span className="text-[12px] text-muted">{fmtDay(t.due)}</span> : null}
            <IconButton label={`Remove ${t.text}`} onClick={() => remove(t)} className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100">
              <Trash size={14} />
            </IconButton>
          </li>
        ))}
      </ul>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (!text.trim()) return;
          await add(text.trim());
          setText("");
        }}
      >
        <Input aria-label="New task" value={text} onChange={(e) => setText(e.target.value)} placeholder="Add a task" className="h-8 w-full" />
      </form>
    </section>
  );
}

function Results({ plan, signups }: { plan: Plan; signups: Signups }) {
  const share = plan.goal_count ? Math.round((signups.total / plan.goal_count) * PERCENT) : null;
  return (
    <section className="flex min-w-0 flex-col gap-3">
      <h2 className="text-[15px] font-semibold text-ink">Results</h2>
      <div className="flex min-w-0 flex-wrap items-baseline gap-2">
        <span className="text-[24px] font-semibold text-ink tabular-nums">{signups.total}</span>
        <span className="text-[13px] text-muted">
          {plan.goal_count ? `of ${plan.goal_count} ${plan.goal || "sign-ups"}, ${share}%` : plan.goal || "sign-ups"}
        </span>
      </div>
      {plan.goal_count ? (
        <div className="h-1.5 min-w-0 overflow-hidden rounded-full bg-paper-deep" role="progressbar" aria-valuenow={share ?? 0} aria-valuemin={0} aria-valuemax={PERCENT} aria-label="Toward the goal">
          <div className="h-full rounded-full bg-brand" style={{ width: `${Math.min(PERCENT, share ?? 0)}%` }} />
        </div>
      ) : null}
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
