"use client";

// Emails › Workflows (docs/email-workflows-plan.md): every workflow and every one-time send in one list. A rail of
// folders on the left (Workflows for all of them, each folder with its count and menu, New folder), tabs for All,
// Live, Scheduled, Paused and Drafts and a search over the table. Each row shows what starts it, its state, its
// emails, how many went and the share opened and clicked, and when it last changed; its menu opens, renames,
// duplicates, moves, tests, pauses, resumes or deletes it. Meeting workflows made for one meeting type sit under that
// type's row, each with its switch; the three that carry the calendar invite are Always on. Picking rows shows Move,
// Duplicate, Pause and Delete. New workflow asks what starts it. A workflow opens in the editor at full width, a
// one-time send on its own page. Addresses: /emails/automations (all), /emails/automations/folder/<id> (one folder;
// "none" for no folder), /emails/automations/<id>.

import { useCallback, useState } from "react";
import { isRequiredFlow } from "@/lib/workflows/meetingFlows";
import type { Trigger } from "@/lib/workflows/types";
import { Bolt, CalendarIcon, ChevronRight, Code, Cursor, Folder, FolderPlus, FormIcon, ListIcon, Lock, Plus, Send, Signpost } from "../../Icons";
import { AiMark } from "../Ai";
import { askConfirm, askText } from "../Dialogs";
import { Select } from "../Select";
import { MoreMenu } from "../StatCards";
import { ToolIntro } from "../ToolIntro";
import { Badge, Button, Checkbox, Empty, ErrorNote, Loading, Page, postJson, Tabs, Td, Th, Toggle, useQuery, type Tone, type ViewProps } from "../ui";
import { Modal } from "../meetings/parts";
import { useToast } from "../routing/screenParts";
import { CAMPAIGN_LABEL, CAMPAIGN_TONE } from "../emails/Campaigns";
import { dayWords, ListBar, PickedBar, SearchBox } from "../emails/ListBar";
import { loadWorkflow } from "./data";
import { WorkflowEditor } from "./Editor";
import { inTab, itemsOf, LIST_TABS, linesOf, loadList, loadStats, numbersOf, startsWords, TAB_LABEL, type FolderRow, type Item, type ListData, type ListTab, type Stats } from "./listData";
import { NewWorkflowDialog } from "./NewWorkflow";
import { isUuid } from "@/lib/uuid";
import { errorText } from "@/lib/attempt";
import { dbError } from "@/lib/errors";

type Result = { error: { message: string } | null };
type IconT = (p: { size?: number; className?: string }) => React.ReactNode;

const NONE = "none";
const ALL = "";
const FOLDER_PREFIX = "folder/";
const PER_MILLE = 1000;
const TENTHS = 10;
const STATS_STALE_MS = 60_000;
const FLOW_STATUS: Record<string, [string, Tone]> = { live: ["Live", "green"], paused: ["Paused", "amber"], draft: ["Draft", "gray"] };
const TRIGGER_ICON: Record<Trigger["kind"], IconT> = { form: FormIcon, not_booked: FormIcon, meeting: CalendarIcon, routed: Signpost, clicked: Cursor, list: ListIcon, product: Bolt, event: Code };
const n = (x: number) => x.toLocaleString("en-US");
const plural = (k: number, one: string, many: string) => `${n(k)} ${k === 1 ? one : many}`;
const rate = (part: number, whole: number) => `${Math.round((part / whole) * PER_MILLE) / TENTHS}%`;

/** A row's state: a workflow's Live, Paused or Draft, a one-time send's Sent, Scheduled and the rest. */
function statusOf(it: Item): [string, Tone] {
  if (it.kind === "send") return [CAMPAIGN_LABEL[it.status] ?? it.status, CAMPAIGN_TONE[it.status] ?? "gray"];
  return FLOW_STATUS[it.status] ?? FLOW_STATUS.draft!;
}

/** The folders in order, then "No folder" when some rows have none, each with its count. */
function railOf(items: Item[], folders: FolderRow[]) {
  const ids = new Set(folders.map((f) => f.id));
  const out = [...folders].sort((a, b) => a.position - b.position).map((f) => ({ id: f.id, name: f.name, folder: f as FolderRow | null, count: items.filter((r) => r.folder === f.id).length }));
  const loose = items.filter((r) => !r.folder || !ids.has(r.folder)).length;
  return loose ? [...out, { id: NONE, name: "No folder", folder: null, count: loose }] : out;
}

export function WorkflowsHome(props: ViewProps & { describe?: (done: () => void) => React.ReactNode }) {
  const { sb, ws, navigate } = props;
  const id = props.id ?? "";
  const data = useQuery(`workflows_home:${ws.id}`, () => loadList(sb, ws.id), { staleMs: 0 });
  const flows = data.data?.flows ?? null;
  const stats = useQuery(flows?.length ? `workflows_stats:${ws.id}:${flows.map((r) => r.id).join(",")}` : null, () => loadStats(sb, ws.id, flows ?? []), { staleMs: STATS_STALE_MS });

  // One workflow, at full width.
  if (isUuid(id)) {
    const row = data.data?.flows.find((r) => r.id === id);
    const folder = row?.folder_id ? data.data?.folders.find((f) => f.id === row.folder_id) : null;
    const back = () => (data.reload(), navigate("workflows", folder ? `${FOLDER_PREFIX}${folder.id}` : ALL));
    return <OpenWorkflow key={id} {...props} id={id} back={{ label: folder?.name ?? "Workflows", go: back }} />;
  }
  if (!data.data)
    return (
      <Page title="Workflows">
        <ErrorNote message={data.error} onRetry={data.reload} />
        {data.error ? null : <Loading />}
      </Page>
    );
  return <WorkflowList {...props} data={data.data} stats={stats.data ?? undefined} reload={data.reload} at={id.startsWith(FOLDER_PREFIX) ? id.slice(FOLDER_PREFIX.length) : null} />;
}

type ListProps = ViewProps & { describe?: (done: () => void) => React.ReactNode; data: ListData; stats: Stats | undefined; reload: () => void; at: string | null };

function WorkflowList({ sb, session, ws, navigate, describe, data, stats, reload, at }: ListProps) {
  const [dialog, setDialog] = useState<"new" | "describe" | null>(null);
  const [moving, setMoving] = useState<Item[] | null>(null);
  const [tab, setTab] = useState<ListTab>("all");
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [error, setError] = useState("");
  const toast = useToast();
  const { folders, types } = data;
  const items = itemsOf(data);
  const known = new Set(folders.map((f) => f.id));
  const folderOf = (it: Item) => (it.folder && known.has(it.folder) ? it.folder : NONE);
  const folder = at ? (folders.find((f) => f.id === at) ?? null) : null;
  const folderId = folder?.id ?? null;

  const act = useCallback(
    async (fn: () => PromiseLike<Result | Result[]>) => {
      setError("");
      try {
        const out = await fn();
        const failed = (Array.isArray(out) ? out : [out]).find((r) => r.error);
        if (failed?.error) setError(errorText(dbError(failed.error)));
      } catch (e) {
        setError(errorText(e));
      }
      setPicked(new Set());
      reload();
    },
    [reload],
  );

  const openItem = (it: Item) => (it.kind === "send" ? navigate("emails", `campaigns/${it.id}`) : navigate("workflows", it.id));
  const rpcFor = {
    rename: (it: Item, name: string) => (it.kind === "send" ? sb.rpc("email_rename", { p_ws: ws.id, p_id: it.id, p_name: name }) : sb.rpc("workflow_rename", { p_id: it.id, p_name: name })),
    duplicate: (it: Item) => (it.kind === "send" ? sb.rpc("email_duplicate", { p_ws: ws.id, p_id: it.id }) : sb.rpc("workflow_duplicate", { p_id: it.id })),
    move: (it: Item, to: string | null) => (it.kind === "send" ? sb.rpc("email_set_folder", { p_ws: ws.id, p_id: it.id, p_folder: to }) : sb.rpc("workflow_set_folder", { p_ws: ws.id, p_id: it.id, p_folder: to })),
    pause: (it: Item, pause: boolean) =>
      it.kind === "send" ? sb.rpc("email_campaign_pause", { p_ws: ws.id, p_email: it.id, p_pause: pause }) : sb.rpc("workflow_set_status", { p_id: it.id, p_status: pause ? "paused" : "live" }),
    remove: (it: Item) => (it.kind === "send" ? sb.rpc("email_draft_delete", { p_ws: ws.id, p_id: it.id }) : sb.rpc("workflow_delete", { p_id: it.id })),
  };
  const can = {
    duplicate: (it: Item) => it.kind === "send" || !it.meetingKind,
    pause: (it: Item) => (it.kind === "send" ? ["scheduled", "sending", "testing"].includes(it.status) : it.status === "live" && !isRequiredFlow(it.meetingKind)),
    resume: (it: Item) => it.status === "paused",
    // Meeting workflows are switched off, never deleted: setup would make a deleted one again.
    remove: (it: Item) => (it.kind === "send" ? it.status === "draft" : !it.meetingKind),
  };

  const rename = async (it: Item) => {
    const name = (await askText("Rename", { initial: it.name, ok: "Save" }))?.trim();
    if (name && name !== it.name) await act(() => rpcFor.rename(it, name));
  };
  const pause = async (list: Item[], on: boolean) => {
    const one = list.length === 1 ? list[0]! : null;
    const title = one ? `Pause ${one.name}?` : `Pause ${plural(list.length, "item", "items")}?`;
    if (on && !(await askConfirm(title, { body: "People in it stay where they are until you resume.", ok: "Pause" }))) return;
    await act(() => Promise.all(list.map((it) => rpcFor.pause(it, on))));
  };
  const remove = async (list: Item[]) => {
    const one = list.length === 1 ? list[0]! : null;
    const title = one ? `Delete ${one.name}?` : `Delete ${plural(list.length, "item", "items")}?`;
    if (!(await askConfirm(title, { body: "Its history goes too.", ok: "Delete", danger: true }))) return;
    await act(() => Promise.all(list.map(rpcFor.remove)));
  };
  const cancel = async (it: Item) => {
    if (!(await askConfirm(`Cancel ${it.name}?`, { body: "It goes back to a draft and nobody gets it.", ok: "Cancel sending", danger: true }))) return;
    await act(() => sb.rpc("email_campaign_cancel", { p_ws: ws.id, p_email: it.id }));
  };
  const sendTest = async (it: Item) => {
    setError("");
    try {
      const row = await sb.from("emails").select("subject, doc").eq("id", it.id).eq("workspace_id", ws.id).maybeSingle();
      if (row.error) throw dbError(row.error);
      const email = row.data as { subject: string; doc: unknown } | null;
      await postJson(session, "/api/email/test", { workspaceId: ws.id, subject: email?.subject ?? "", doc: email?.doc });
      toast.show("Test sent");
    } catch (e) {
      setError(errorText(e));
    }
  };
  const menuOf = (it: Item) => [
    { label: "Open", run: () => openItem(it) },
    { label: "Rename", run: () => void rename(it) },
    can.duplicate(it) ? { label: "Duplicate", run: () => void act(() => rpcFor.duplicate(it)) } : null,
    { label: "Move to folder", run: () => setMoving([it]) },
    it.kind === "send" ? { label: "Send a test", run: () => void sendTest(it) } : null,
    can.pause(it) ? { label: "Pause", run: () => void pause([it], true) } : null,
    can.resume(it) ? { label: "Resume", run: () => void pause([it], false) } : null,
    it.kind === "send" && ["scheduled", "sending", "testing", "paused"].includes(it.status) ? { label: "Cancel sending", danger: true, run: () => void cancel(it) } : null,
    can.remove(it) ? { label: "Delete", danger: true, run: () => void remove([it]) } : null,
  ];

  const newFolder = async () => {
    const name = (await askText("Name the folder", { placeholder: "Onboarding", ok: "Create" }))?.trim();
    if (name) await act(() => sb.rpc("workflow_folder_save", { p_ws: ws.id, p_id: null, p_name: name }));
  };
  const renameFolder = async (f: FolderRow) => {
    const name = (await askText("Rename the folder", { initial: f.name, ok: "Save" }))?.trim();
    if (name && name !== f.name) await act(() => sb.rpc("workflow_folder_save", { p_ws: ws.id, p_id: f.id, p_name: name }));
  };
  const deleteFolder = async (f: FolderRow) => {
    const body = items.some((r) => r.folder === f.id) ? "What's in it stays, outside any folder." : undefined;
    if (!(await askConfirm(`Delete ${f.name}?`, { body, ok: "Delete", danger: true }))) return;
    await act(() => sb.rpc("workflow_folder_delete", { p_ws: ws.id, p_id: f.id }));
    if (at) navigate("workflows");
  };
  const folderMenu = (f: FolderRow, i: number) => [
    { label: "Rename", run: () => void renameFolder(f) },
    i > 0 ? { label: "Move up", run: () => void act(() => sb.rpc("workflow_folder_move", { p_ws: ws.id, p_id: f.id, p_by: -1 })) } : null,
    i < folders.length - 1 ? { label: "Move down", run: () => void act(() => sb.rpc("workflow_folder_move", { p_ws: ws.id, p_id: f.id, p_by: 1 })) } : null,
    { label: "Delete", danger: true, run: () => void deleteFolder(f) },
  ];

  const newButton = (
    <Button onClick={() => setDialog("new")}>
      <Plus size={14} /> New workflow
    </Button>
  );
  const dialogs = (
    <>
      {toast.node}
      {dialog === "new" ? (
        <NewWorkflowDialog
          sb={sb}
          ws={ws.id}
          folder={folderId}
          onClose={() => setDialog(null)}
          open={(to) => navigate(to.route, to.id)}
          onDescribe={describe ? () => setDialog("describe") : undefined}
          onTemplates={() => navigate("workflows", "new", folderId ? `folder=${folderId}` : undefined)}
        />
      ) : null}
      {dialog === "describe" && describe ? (
        <Modal title="Describe a workflow" onClose={() => setDialog(null)} wide>
          {describe(() => setDialog(null))}
        </Modal>
      ) : null}
      {moving ? <MoveDialog folders={folders} onClose={() => setMoving(null)} onMove={(to) => (setMoving(null), void act(() => Promise.all(moving.map((it) => rpcFor.move(it, to)))))} /> : null}
    </>
  );

  if (!items.length)
    return (
      <Page title="Workflows">
        {dialogs}
        <ToolIntro
          drawing="workflow"
          mini="clock"
          title="Make your first workflow"
          lead="Send an email once, or on its own when someone fills a form, books a meeting or joins a list."
          action={
            <>
              {newButton}
              {describe ? (
                <Button variant="ghost" onClick={() => setDialog("describe")}>
                  <AiMark size={13} /> Describe a workflow
                </Button>
              ) : null}
            </>
          }
        />
      </Page>
    );

  const scope = at ? items.filter((it) => folderOf(it) === at) : items;
  const term = q.trim().toLowerCase();
  const fits = (it: Item) => !term || it.name.toLowerCase().includes(term) || startsWords(it).toLowerCase().includes(term);
  const shown = scope.filter((it) => inTab(tab, it.status) && fits(it));
  const pickedItems = items.filter((it) => picked.has(it.key));
  const allPicked = shown.length > 0 && shown.every((it) => picked.has(it.key));
  const toggle = (key: string) =>
    setPicked((s) => {
      const x = new Set(s);
      if (x.has(key)) x.delete(key);
      else x.add(key);
      return x;
    });
  const flip = (typeId: string) =>
    setOpen((s) => {
      const x = new Set(s);
      if (x.has(typeId)) x.delete(typeId);
      else x.add(typeId);
      return x;
    });
  const rail = railOf(items, folders);
  const go = (to: string) => (setPicked(new Set()), navigate("workflows", to ? `${FOLDER_PREFIX}${to}` : ALL));

  const row = (it: Item, nested = false) => {
    const nums = numbersOf(it, stats);
    const [label, tone] = statusOf(it);
    const required = isRequiredFlow(it.meetingKind);
    const Icon = it.trigger ? TRIGGER_ICON[it.trigger.kind] : Send;
    const switchable = !!it.meetingKind && it.status !== "draft";
    return (
      <tr key={it.key} data-item={it.key} className="cursor-pointer hover:[&>td]:bg-paper" onClick={() => openItem(it)}>
        <Td>
          <span onClick={(e) => e.stopPropagation()} className="flex">
            <Checkbox on={picked.has(it.key)} label={`Pick ${it.name}`} onChange={() => toggle(it.key)} />
          </span>
        </Td>
        <Td className="py-2 whitespace-normal">
          <span className={`flex min-w-[200px] flex-wrap items-center gap-x-2 gap-y-0.5 ${nested ? "pl-7" : ""}`}>
            <a
              href={it.kind === "send" ? `/emails/campaigns/${it.id}` : `/emails/automations/${it.id}`}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                openItem(it);
              }}
              className="rounded-sm font-medium break-words text-ink focus-visible:shadow-focus"
            >
              {it.name}
            </a>
            {required ? (
              <span className="inline-flex items-center gap-1 text-[12px] text-faint" title="Sends the calendar invite">
                <Lock size={12} /> Always on
              </span>
            ) : null}
          </span>
        </Td>
        <Td className="whitespace-normal text-muted">
          <span className="flex min-w-[160px] items-center gap-2">
            <Icon size={14} className="shrink-0 text-faint" />
            <span className="break-words">{startsWords(it)}</span>
          </span>
        </Td>
        <Td>
          {switchable ? (
            <span onClick={(e) => e.stopPropagation()} className="inline-flex">
              <Toggle on={it.status === "live"} disabled={required} label={`${it.name} on`} onChange={(on) => void act(() => rpcFor.pause(it, !on))} />
            </span>
          ) : (
            <Badge tone={tone} dot>
              {label}
            </Badge>
          )}
        </Td>
        <Td className="text-right text-muted tabular-nums">{it.emails ? n(it.emails) : null}</Td>
        <Td className="text-right tabular-nums">{nums && it.status !== "draft" ? n(nums.sent) : null}</Td>
        <Td className="text-right tabular-nums">{nums?.sent ? rate(nums.opened, nums.sent) : null}</Td>
        <Td className="text-right tabular-nums">{nums?.sent ? rate(nums.clicked, nums.sent) : null}</Td>
        <Td className="text-muted">{it.changed ? dayWords(it.changed) : null}</Td>
        <Td className="pr-3 text-right">
          <span onClick={(e) => e.stopPropagation()} className="inline-flex">
            <MoreMenu small label={`${it.name} options`} items={menuOf(it)} />
          </span>
        </Td>
      </tr>
    );
  };

  // A meeting type's row: its workflows, how many are on, and the rows under it when opened.
  const typeRows = (t: { id: string; name: string }, list: Item[]) => {
    const expanded = open.has(t.id) || !!term;
    const on = list.filter((it) => it.status === "live").length;
    const sent = list.reduce((sum, it) => sum + (numbersOf(it, stats)?.sent ?? 0), 0);
    return [
      <tr key={`t:${t.id}`} data-type={t.id} className="cursor-pointer hover:[&>td]:bg-paper" onClick={() => flip(t.id)}>
        <Td>{null}</Td>
        <Td className="py-2 whitespace-normal">
          <span className="flex min-w-[200px] items-center gap-2">
            <button type="button" aria-expanded={expanded} aria-label={`${expanded ? "Hide" : "Show"} ${t.name} workflows`} onClick={(e) => (e.stopPropagation(), flip(t.id))} className="press grid size-5 shrink-0 place-items-center rounded-sm text-muted hover:bg-hover hover:text-ink">
              <ChevronRight size={14} className={`transition-transform duration-[160ms] ${expanded ? "rotate-90" : ""}`} />
            </button>
            <span className="font-medium break-words text-ink">{t.name}</span>
          </span>
        </Td>
        <Td className="whitespace-normal text-muted">
          <span className="flex min-w-[160px] items-center gap-2">
            <CalendarIcon size={14} className="shrink-0 text-faint" />
            {plural(list.length, "workflow", "workflows")}
          </span>
        </Td>
        <Td className="text-muted tabular-nums">
          {n(on)} of {n(list.length)} on
        </Td>
        <Td className="text-right text-muted tabular-nums">{n(list.reduce((sum, it) => sum + it.emails, 0))}</Td>
        <Td className="text-right tabular-nums">{stats ? n(sent) : null}</Td>
        <Td>{null}</Td>
        <Td>{null}</Td>
        <Td>{null}</Td>
        <Td>{null}</Td>
      </tr>,
      ...(expanded ? list.map((it) => row(it, true)) : []),
    ];
  };

  const table = (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[1040px] border-collapse">
        <thead>
          <tr>
            <Th className="w-10">
              <Checkbox on={allPicked} label="Pick every row shown" onChange={() => setPicked(allPicked ? new Set() : new Set(shown.map((it) => it.key)))} />
            </Th>
            <Th>Workflow</Th>
            <Th>Starts when</Th>
            <Th>Status</Th>
            <Th className="text-right">Emails</Th>
            <Th className="text-right">Sent</Th>
            <Th className="text-right">Opened</Th>
            <Th className="text-right">Clicked</Th>
            <Th>Changed</Th>
            <Th className="w-12">
              <span className="sr-only">Actions</span>
            </Th>
          </tr>
        </thead>
        <tbody>{linesOf(shown, types).flatMap((l) => ("type" in l ? typeRows(l.type, l.items) : [row(l.item)]))}</tbody>
      </table>
    </div>
  );
  const noMatch = (
    <Empty
      drawing="nomatch"
      title="No matches"
      action={
        <Button variant="ghost" onClick={() => (setQ(""), setTab("all"))}>
          Clear filters
        </Button>
      }
    >
      {term ? `Nothing fits “${q.trim()}”.` : "None here yet."}
    </Empty>
  );
  const railButton = (key: string, name: string, count: number, menu: React.ReactNode, icon: React.ReactNode) => {
    const on = (at ?? ALL) === key;
    return (
      <div key={key || "all"} className={`group flex min-h-8 items-center gap-1 rounded-sm pr-1 ${on ? "bg-hover" : "hover:bg-hover"}`}>
        <button type="button" data-rail={key || "all"} aria-current={on ? "page" : undefined} onClick={() => go(key)} className={`flex min-w-0 flex-1 items-center gap-2 rounded-sm py-1.5 pl-2.5 text-left text-[13px] focus-visible:shadow-focus ${on ? "font-medium text-ink" : "text-muted group-hover:text-ink"}`}>
          {icon}
          <span className="min-w-0 flex-1 break-words">{name}</span>
          <span className="text-[12px] text-faint tabular-nums">{n(count)}</span>
        </button>
        {menu ? <span className="inline-flex opacity-0 group-focus-within:opacity-100 group-hover:opacity-100">{menu}</span> : <span className="w-6" />}
      </div>
    );
  };
  const folderIcon = <Folder size={14} className="shrink-0 text-faint" />;

  return (
    <Page
      title={at ? (folder?.name ?? "No folder") : "Workflows"}
      count={n(scope.length)}
      flush
      actions={
        <>
          <Button variant="ghost" onClick={() => navigate("workflows", "new", folderId ? `folder=${folderId}` : undefined)}>
            Templates
          </Button>
          {newButton}
        </>
      }
    >
      {dialogs}
      <div className="flex min-h-full flex-col md:flex-row">
        <nav aria-label="Folders" className="hidden w-56 shrink-0 flex-col gap-0.5 border-r border-line px-2 py-3 md:flex">
          {railButton(ALL, "Workflows", items.length, null, <Folder size={14} className="shrink-0 text-faint" />)}
          <span className="h-2" />
          {rail.map((g) => railButton(g.id, g.name, g.count, g.folder ? <MoreMenu small label={`${g.name} folder`} items={folderMenu(g.folder, folders.findIndex((f) => f.id === g.id))} /> : null, folderIcon))}
          <button type="button" onClick={() => void newFolder()} className="press mt-1 flex min-h-8 items-center gap-2 rounded-sm px-2.5 text-left text-[13px] text-muted hover:bg-hover hover:text-ink focus-visible:shadow-focus">
            <FolderPlus size={14} className="shrink-0" /> New folder
          </button>
        </nav>
        <div className="min-w-0 flex-1">
          {pickedItems.length ? (
            <PickedBar count={pickedItems.length} onClear={() => setPicked(new Set())}>
              <Button size="sm" variant="ghost" onClick={() => setMoving(pickedItems)}>
                Move
              </Button>
              {pickedItems.some(can.duplicate) ? (
                <Button size="sm" variant="ghost" onClick={() => void act(() => Promise.all(pickedItems.filter(can.duplicate).map(rpcFor.duplicate)))}>
                  Duplicate
                </Button>
              ) : null}
              {pickedItems.some(can.pause) ? (
                <Button size="sm" variant="ghost" onClick={() => void pause(pickedItems.filter(can.pause), true)}>
                  Pause
                </Button>
              ) : null}
              {pickedItems.some(can.remove) ? (
                <Button size="sm" variant="ghost" onClick={() => void remove(pickedItems.filter(can.remove))}>
                  Delete
                </Button>
              ) : null}
            </PickedBar>
          ) : (
            <ListBar>
              <span className="md:hidden">
                <Select<string>
                  ariaLabel="Folder"
                  value={at ?? ALL}
                  onChange={go}
                  options={[{ value: ALL, label: "Workflows" }, ...rail.map((g) => ({ value: g.id, label: g.name }))]}
                  menuWidth={220}
                  className="h-7 rounded-sm bg-card px-3 text-[12.5px] font-medium text-ink shadow-chip"
                />
              </span>
              <Tabs<ListTab> inline value={tab} onChange={(t) => (setTab(t), setPicked(new Set()))} tabs={LIST_TABS.map((t) => ({ value: t, label: TAB_LABEL[t], count: scope.filter((it) => inTab(t, it.status)).length }))} />
              <span className="flex-1" />
              <SearchBox value={q} onChange={setQ} placeholder="Search workflows" />
            </ListBar>
          )}
          {error ? <ErrorNote message={error} onClose={() => setError("")} className="mx-4 mt-3" /> : null}
          {shown.length ? table : noMatch}
        </div>
      </div>
    </Page>
  );
}

/** Move to folder: each folder, and No folder. */
function MoveDialog({ folders, onClose, onMove }: { folders: FolderRow[]; onClose: () => void; onMove: (to: string | null) => void }) {
  const choices = [...folders.map((f) => ({ id: f.id as string | null, name: f.name })), { id: null, name: "No folder" }];
  return (
    <Modal title="Move to folder" onClose={onClose}>
      <div className="flex flex-col gap-1 pb-4">
        {choices.map((c) => (
          <button key={c.id ?? NONE} type="button" data-move={c.id ?? NONE} onClick={() => onMove(c.id)} className="press flex min-h-9 items-center gap-2 rounded-sm px-3 text-left text-[13px] text-ink hover:bg-hover focus-visible:shadow-focus">
            <Folder size={14} className="shrink-0 text-faint" />
            <span className="min-w-0 break-words">{c.name}</span>
          </button>
        ))}
      </div>
    </Modal>
  );
}

function OpenWorkflow({ sb, session, ws, navigate, id, back }: ViewProps & { id: string; back: { label: string; go: () => void } }) {
  const res = useQuery(`workflow:${ws.id}:${id}`, () => loadWorkflow(sb, ws.id, id), { staleMs: 0 });
  const { reload, set } = res;
  if (!res.data)
    return (
      <Page title="Workflow" back={{ label: back.label, onClick: back.go }}>
        <ErrorNote message={res.error} onRetry={reload} />
        {res.error ? null : <Loading />}
      </Page>
    );
  return <WorkflowEditor patch={set} sb={sb} session={session} ws={ws} navigate={navigate} data={res.data} reload={async () => reload()} home={back} />;
}
