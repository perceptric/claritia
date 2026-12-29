"use client";

// One task over the page (docs/campaigns-notion-plan.md N5): its properties, what it waits on, its description,
// subtasks, comments and changes. "Ask Tia" gives it to her; she works on it and hands it back for review.

import { useState } from "react";
import type { Session, SupabaseClient } from "@supabase/supabase-js";
import { loadTaskDoc, removeTask } from "@/lib/campaigns/client";
import { noteParts } from "@/lib/campaigns/note";
import { inTurn, taskLists, writeTask } from "@/lib/campaigns/taskWrites";
import { KIND_LABEL, PRIORITIES, PRIORITY_LABEL, TASK_STATUSES, TASK_STATUS_LABEL, type ItemKind, type Priority, type TaskRow, type TaskStatus, type Teammate } from "@/lib/campaigns/shape";
import { CalendarIcon, CircleDot, Flag, Link, ListIcon, Tag, Trash, User } from "../../Icons";
import { AiAvatar, AiMark } from "../Ai";
import { DatePick } from "../DatePick";
import { LineInput } from "../LineInput";
import { askConfirm } from "../Dialogs";
import { toast } from "../Toaster";
import { DocEditor } from "../editor/DocEditor";
import { Select } from "../Select";
import { Sheet } from "../Sheet";
import { Badge, Button, Checkbox, errorText, Input, invalidate, useQuery } from "../ui";
import { PersonAvatar } from "../people";
import { ActivityFeed, Comments } from "./Thread";
import { Checks } from "./TiaWork";
import { usePage } from "./usePage";
import { peopleOf, TASK_TONE, type taskActions } from "./tasks";

type Actions = ReturnType<typeof taskActions>;
type Piece = { id: string; title: string; kind: ItemKind };
const PEEK_WIDTH = 620;
const ICON = 14;
const NONE = "";

/** Her note in plain words, with what she asks a person to check as a list. */
function TiaNote({ note }: { note: string }) {
  const { summary, more, checks } = noteParts(note);
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-1 text-[13px] break-words text-body">
      {[summary, ...more].filter(Boolean).map((l) => (
        <p key={l}>{l}</p>
      ))}
      <Checks list={checks} />
    </div>
  );
}

function Row({ icon, label, children }: { icon: React.ReactNode; label: string; children: React.ReactNode }) {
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

export function TaskPeek({ sb, session, ws, me, team, task, siblings, pieces, actions, onClose, onOpenTask, onOpenPiece }: { sb: SupabaseClient; session: Session; ws: string; me: string; team: Teammate[]; task: TaskRow; siblings: TaskRow[]; pieces: Piece[]; actions: Actions; onClose: () => void; onOpenTask: (id: string) => void; onOpenPiece?: (id: string) => void }) {
  void session;
  /** What's typed in the title until it's saved. */
  const [title, setTitle] = useState<string | null>(null);
  const [was, setWas] = useState(task.id);
  const [sub, setSub] = useState("");
  if (was !== task.id) {
    setWas(task.id);
    setTitle(null);
  }
  const doc = useQuery(`campaign_task_doc:${task.id}`, () => loadTaskDoc(sb, task.id));
  const people = peopleOf(team);
  const subtasks = siblings.filter((t) => t.parent_id === task.id);
  const others = siblings.filter((t) => t.id !== task.id && t.parent_id === null);
  const waiting = others.filter((t) => task.waits_on.includes(t.id));
  const blockedBy = waiting.filter((t) => t.status !== "done");
  const set = (patch: Parameters<Actions["set"]>[1]) => actions.set(task, patch);
  const page = usePage(`campaign_task_doc:${task.id}`, doc.data?.doc ?? null, {
    read: () => loadTaskDoc(sb, task.id),
    write: (json, rev) => writeTask(sb, ws, task.id, { doc: json }, () => rev),
  });
  const remove = async () => {
    if (!(await askConfirm(`Delete "${task.text}"`, { ok: "Delete", danger: true }))) return;
    try {
      await inTurn(task.id, () => removeTask(sb, task.id));
    } catch (e) {
      return toast(errorText(e));
    }
    onClose();
    invalidate(taskLists(ws));
  };
  const person = (id: string) => people.find((p) => p.id === id);
  return (
    <Sheet
      title={task.text}
      onClose={onClose}
      width={PEEK_WIDTH}
      head={<span className="text-[12px] text-muted">{task.plan_name}</span>}
      actions={
        <>
          {task.assignee !== "tia" && task.status !== "done" ? (
            <Button size="sm" variant="ghost" icon={<AiMark size={13} />} onClick={() => set({ assignee: "tia", status: task.status === "blocked" ? "todo" : task.status })}>
              Ask Tia
            </Button>
          ) : null}
          <Button size="sm" variant="ghost" icon={<Trash size={13} />} onClick={() => void remove()}>
            Delete
          </Button>
        </>
      }
    >
      <div className="flex min-w-0 flex-col gap-6 px-5 py-5">
        <textarea
          aria-label="Task"
          value={title ?? task.text}
          rows={1}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={() => {
            const next = title?.trim();
            if (next && next !== task.text) set({ text: next });
            setTitle(null);
          }}
          onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), (e.target as HTMLTextAreaElement).blur())}
          className="w-full resize-none bg-transparent text-[22px] leading-tight font-semibold tracking-[-0.02em] text-ink outline-none [field-sizing:content]"
        />
        {task.tia_note && (task.status === "review" || task.status === "blocked") ? (
          <div className="flex min-w-0 items-start gap-2.5 rounded-lg bg-paper px-3 py-2.5 shadow-chip">
            <AiAvatar size={20} />
            <TiaNote note={task.tia_note} />
            {task.status === "review" ? (
              <Button size="sm" variant="primary" onClick={() => set({ status: "done" })}>
                Done
              </Button>
            ) : task.assignee === "tia" ? (
              <Button size="sm" variant="primary" icon={<AiMark size={13} />} onClick={() => set({ status: "todo" })}>
                Try again
              </Button>
            ) : null}
          </div>
        ) : null}
        <dl className="grid min-w-0 grid-cols-[minmax(100px,130px)_minmax(0,1fr)] gap-x-4">
          <Row icon={<CircleDot size={ICON} />} label="Status">
            <Select<TaskStatus> ariaLabel="Status" value={task.status} onChange={(status) => set({ status })} options={TASK_STATUSES.map((s) => ({ value: s, label: TASK_STATUS_LABEL[s] }))} shown={<Badge tone={TASK_TONE[task.status]}>{TASK_STATUS_LABEL[task.status]}</Badge>} down />
            {blockedBy.length ? <span className="text-[12px] text-muted">{`Blocked by ${blockedBy.length}`}</span> : null}
          </Row>
          <Row icon={<User size={ICON} />} label="Assignee">
            <Select<string>
              ariaLabel="Assignee"
              value={task.assignee}
              onChange={(assignee) => set({ assignee })}
              options={[{ value: NONE, label: "Unassigned" }, ...people.map((p) => ({ value: p.id, label: p.label }))]}
              shown={
                task.assignee ? (
                  <span className="inline-flex items-center gap-1.5">
                    {task.assignee === "tia" ? <AiAvatar size={18} /> : <PersonAvatar photo={person(task.assignee)?.photo} label={person(task.assignee)?.label} size={18} />}
                    {person(task.assignee)?.label ?? "A team member"}
                  </span>
                ) : (
                  <span className="text-faint">Unassigned</span>
                )
              }
              down
            />
          </Row>
          <Row icon={<CalendarIcon size={ICON} />} label="Dates">
            <DatePick plain label="Starts" value={task.starts_on ?? ""} onChange={(v) => set({ starts_on: v || null })} placeholder={task.starts_on ? undefined : "Start"} />
            <span className="text-faint">to</span>
            <DatePick plain label="Due" value={task.due ?? ""} min={task.starts_on ?? undefined} onChange={(v) => set({ due: v || null })} placeholder={task.due ? undefined : "Due"} />
          </Row>
          <Row icon={<Flag size={ICON} />} label="Priority">
            <Select<Priority> ariaLabel="Priority" value={task.priority} onChange={(priority) => set({ priority })} options={PRIORITIES.map((p) => ({ value: p, label: PRIORITY_LABEL[p] }))} down />
          </Row>
          <Row icon={<Tag size={ICON} />} label="Labels">
            <LabelsField value={task.labels} onSave={(labels) => set({ labels })} />
          </Row>
          <Row icon={<Link size={ICON} />} label="Piece">
            <Select<string> ariaLabel="Piece" value={task.item_id ?? NONE} onChange={(v) => set({ item_id: v || null })} options={[{ value: NONE, label: "None" }, ...pieces.map((p) => ({ value: p.id, label: `${KIND_LABEL[p.kind]}: ${p.title}` }))]} down />
            {task.item_id && onOpenPiece ? (
              <Button size="sm" variant="plain" onClick={() => onOpenPiece(task.item_id!)}>
                Open
              </Button>
            ) : null}
          </Row>
          <Row icon={<ListIcon size={ICON} />} label="Blocked by">
            {waiting.map((t) => (
              <span key={t.id} className="inline-flex items-center gap-1 rounded-sm bg-paper px-1.5 py-0.5 shadow-chip">
                <button type="button" onClick={() => onOpenTask(t.id)} className={`text-left hover:underline ${t.status === "done" ? "text-faint line-through" : ""}`}>
                  {t.text}
                </button>
                <button type="button" aria-label={`Remove dependency on ${t.text}`} onClick={() => set({ waits_on: task.waits_on.filter((x) => x !== t.id) })} className="text-faint hover:text-ink">
                  ×
                </button>
              </span>
            ))}
            {others.length > waiting.length ? (
              <Select<string> ariaLabel="Add a dependency" value={NONE} placeholder="Add" plainPlaceholder onChange={(id) => id && set({ waits_on: [...task.waits_on, id] })} options={others.filter((t) => !task.waits_on.includes(t.id)).map((t) => ({ value: t.id, label: t.text }))} down />
            ) : null}
          </Row>
        </dl>
        <section aria-label="Description" className="flex min-w-0 flex-col gap-2">
          {page.note}
          {doc.loaded ? <DocEditor docKey={task.id} value={page.value} onSave={page.onSave} follow people={people} placeholder="Add a description" compact /> : null}
        </section>
        <section aria-label="Subtasks" className="flex min-w-0 flex-col gap-1.5">
          <h3 className="text-[13px] font-semibold text-ink">
            Subtasks <span className="font-normal text-faint tabular-nums">{subtasks.length ? `${subtasks.filter((s) => s.status === "done").length}/${subtasks.length}` : ""}</span>
          </h3>
          {subtasks.map((s) => (
            <div key={s.id} className="flex min-w-0 items-center gap-2">
              <Checkbox on={s.status === "done"} onChange={(on) => actions.set(s, { status: on ? "done" : "todo" })} label={s.text} />
              <button type="button" onClick={() => onOpenTask(s.id)} className={`min-w-0 flex-1 text-left text-[13px] break-words hover:underline ${s.status === "done" ? "text-faint line-through" : "text-ink"}`}>
                {s.text}
              </button>
              {s.assignee ? <span className="text-[12px] text-muted">{person(s.assignee)?.label}</span> : null}
            </div>
          ))}
          {task.parent_id ? null : (
            <Input
              aria-label="Add a subtask"
              value={sub}
              placeholder="Add a subtask"
              onChange={(e) => setSub(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== "Enter" || !sub.trim()) return;
                void actions.add(task.plan_id, sub.trim(), { parent_id: task.id });
                setSub("");
              }}
              className="h-8"
            />
          )}
        </section>
        <section aria-label="Comments" className="flex min-w-0 flex-col gap-3">
          <h3 className="text-[13px] font-semibold text-ink">Comments</h3>
          <Comments sb={sb} ws={ws} plan={task.plan_id} target="task" targetId={task.id} me={me} team={team} onTia={() => task.assignee !== "tia" && set({ assignee: "tia" })} />
        </section>
        <section aria-label="Changes" className="flex min-w-0 flex-col gap-2">
          <h3 className="text-[13px] font-semibold text-ink">Changes</h3>
          <ActivityFeed sb={sb} ws={ws} plan={task.plan_id} task={task.id} team={team} />
        </section>
        {task.made_by === "tia" ? <p className="text-[12px] text-faint">Created by Tia</p> : null}
      </div>
    </Sheet>
  );
}

/** Labels as a comma list that saves when you leave the box. */
function LabelsField({ value, onSave }: { value: string[]; onSave: (v: string[]) => void }) {
  const [text, setText] = useState(value.join(", "));
  const [was, setWas] = useState(value);
  if (was !== value) {
    setWas(value);
    setText(value.join(", "));
  }
  return (
    <LineInput
      aria-label="Labels"
      value={text}
      placeholder="Empty"
      onChange={(e) => setText(e.target.value)}
      onBlur={() => {
        const next = text.split(",").map((s) => s.trim()).filter(Boolean);
        if (next.join(",") !== value.join(",")) onSave(next);
      }}
      className="max-w-full flex-1"
    />
  );
}
