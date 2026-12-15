"use client";

// Workflows (docs/workflows.md, laid out as docs/redesign-plan.md R2): every workflow in one quiet table, with tabs for
// All, Live, Paused and Drafts and a search. Rows sit under their folder's line; a folder's line opens the folder on
// its own (its workflows only, with the folder as the way back), and its menu makes a workflow there, renames, moves
// or deletes it. Each row shows the workflow and its trigger, its state, its steps, the people in it now, the share of
// its emails opened and when it last changed; its menu pauses, resumes, moves or deletes it. The three meeting
// workflows that carry the calendar invite are Always on: no Pause, no Delete. A workflow opens in the editor at full
// width. Addresses: /emails/automations (all), /emails/automations/folder/<id> (one folder; "none" for workflows in no
// folder), /emails/automations/<id>.

import { useCallback, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cleanBody } from "@/lib/workflows/check";
import { triggerTitle } from "@/lib/workflows/explain";
import { flowKeys, isRequiredFlow } from "@/lib/workflows/meetingFlows";
import { startingItems } from "@/lib/workflows/templates";
import type { Step } from "@/lib/workflows/types";
import { Folder, FolderPlus, Plus } from "../../Icons";
import { AiMark } from "../Ai";
import { askConfirm, askText } from "../Dialogs";
import { Select } from "../Select";
import { MoreMenu } from "../StatCards";
import { ToolIntro } from "../ToolIntro";
import { Badge, Button, Checkbox, Empty, ErrorNote, IconButton, Loading, must, Page, Tabs, Td, Th, useQuery, type Tone, type ViewProps } from "../ui";
import { Modal } from "../meetings/parts";
import { dayWords, ListBar, PickedBar, SearchBox } from "../emails/ListBar";
import { loadWorkflow } from "./data";
import { WorkflowEditor } from "./Editor";
import { ensureMeetingSetup } from "./meetingSetup";
import { isUuid } from "@/lib/uuid";
import { errorText } from "@/lib/attempt";
import { dbError } from "@/lib/errors";

type Status = "draft" | "live" | "paused";
type Row = { id: string; name: string; status: Status; folder_id: string | null; meeting_kind: string | null; draft: unknown; updated_at: string };
type FolderRow = { id: string; name: string; position: number };
type HomeData = { rows: Row[]; folders: FolderRow[] };
type Stats = Record<string, { active: number; sent: number; opened: number }>;
type Tab = "all" | Status;

const NONE = "none";
const PER_MILLE = 1000;
const TENTHS = 10;
const STATS_STALE_MS = 60_000;
const STATUS: Record<Status, [string, Tone]> = { live: ["Live", "green"], paused: ["Paused", "amber"], draft: ["Draft", "gray"] };
const TAB_LABEL: Record<Tab, string> = { all: "All", live: "Live", paused: "Paused", draft: "Drafts" };
const TABS: Tab[] = ["all", "live", "paused", "draft"];
const n = (x: number) => x.toLocaleString("en-US");
const plural = (k: number, one: string, many: string) => `${n(k)} ${k === 1 ? one : many}`;

/** The folders in order, then "No folder" when some workflows have none. */
export function groupsOf(rows: Pick<Row, "folder_id">[], folders: FolderRow[]): { id: string; name: string; folder: FolderRow | null; count: number }[] {
  const ids = new Set(folders.map((f) => f.id));
  const out = [...folders].sort((a, b) => a.position - b.position).map((f) => ({ id: f.id, name: f.name, folder: f, count: rows.filter((r) => r.folder_id === f.id).length }));
  const loose = rows.filter((r) => !r.folder_id || !ids.has(r.folder_id)).length;
  return loose ? [...out, { id: NONE, name: "No folder", folder: null, count: loose }] : out;
}

/** Every step, the ones inside branches, splits and waits included. */
const allSteps = (steps: Step[]): Step[] =>
  steps.flatMap((s) => {
    if (s.kind === "branch" || s.kind === "wait_until") return [s, ...allSteps(s.yes), ...allSteps(s.no)];
    if (s.kind === "split") return [s, ...allSteps(s.a), ...allSteps(s.b)];
    return [s];
  });

/** "3 emails", or the count of steps when there's no email. */
function stepWords(draft: unknown) {
  const steps = allSteps(cleanBody(draft).steps);
  const emails = steps.filter((s) => s.kind === "email" || s.kind === "meeting_email").length;
  if (emails) return plural(emails, "email", "emails");
  return steps.length ? plural(steps.length, "step", "steps") : "";
}

/** People in the workflow now: none for a draft, blank until the numbers come. */
function inNow(draft: boolean, st: Stats[string] | undefined): React.ReactNode {
  if (draft) return <span className="text-faint">None</span>;
  return st ? n(st.active) : null;
}

/** The share of its emails opened, "None yet" before any went, blank until the numbers come. */
function openedWords(st: Stats[string] | undefined): React.ReactNode {
  if (!st) return null;
  if (!st.sent) return <span className="text-faint">None yet</span>;
  return `${Math.round((st.opened / st.sent) * PER_MILLE) / TENTHS}%`;
}

async function loadHome(sb: SupabaseClient, ws: string): Promise<HomeData> {
  // Folders from the old groups the first time (100), the two starting form drafts (119), and the meeting workflows
  // with their emails (164, 165). Each call that fails leaves what's there.
  const started = await sb.rpc("workflow_folders_start", { p_ws: ws });
  if (!started.error) await sb.rpc("workflow_defaults", { p_ws: ws, p_items: startingItems() });
  await ensureMeetingSetup(sb, ws);
  const [rows, folders] = await Promise.all([
    sb.from("workflows").select("id, name, status, folder_id, meeting_kind, draft, updated_at").eq("workspace_id", ws).order("created_at"),
    sb.from("workflow_folders").select("id, name, position").eq("workspace_id", ws).order("position"),
  ]);
  return { rows: (must(rows) ?? []) as Row[], folders: (folders.data ?? []) as FolderRow[] };
}

/**
 * The people in each workflow now (workflows_overview), and how many of its emails went and were opened: the emails a
 * published version sends (workflow_emails), or the System emails a meeting workflow sends. Opens from bots don't
 * count. A number that can't be read shows as none; it never stops the list.
 */
async function loadStats(sb: SupabaseClient, ws: string, rows: Row[]): Promise<Stats> {
  const [overview, sent, system] = await Promise.all([
    sb.rpc("workflows_overview", { p_ws: ws }),
    sb.from("workflow_emails").select("workflow_id, email_id").in("workflow_id", rows.map((r) => r.id)),
    sb.from("emails").select("id, system_key").eq("workspace_id", ws).eq("kind", "system"),
  ]);
  const active = (overview.data ?? {}) as Record<string, { active?: number }>;
  const links = (sent.data ?? []) as { workflow_id: string; email_id: string }[];
  const sys = (system.data ?? []) as { id: string; system_key: string }[];
  const messages = (ids: string[]) => sb.from("email_messages").select("id", { count: "exact", head: true }).eq("workspace_id", ws).eq("test", false).in("email_id", ids).not("sent_at", "is", null);
  const counted = (r: { error: unknown; count: number | null }) => (r.error ? 0 : (r.count ?? 0));
  const each = await Promise.all(
    rows.map(async (r) => {
      const keys: string[] = r.meeting_kind ? flowKeys(cleanBody(r.draft)) : [];
      const ids = [...new Set([...links.filter((l) => l.workflow_id === r.id).map((l) => l.email_id), ...sys.filter((m) => keys.includes(m.system_key)).map((m) => m.id)])];
      const [s, o] = ids.length ? (await Promise.all([messages(ids), messages(ids).not("first_open_at", "is", null).eq("bot_open", false)])).map(counted) : [0, 0];
      return [r.id, { active: active[r.id]?.active ?? 0, sent: s, opened: o }] as const;
    }),
  );
  return Object.fromEntries(each);
}

export function WorkflowsHome(props: ViewProps & { describe?: (done: () => void) => React.ReactNode }) {
  const { sb, ws, navigate, describe } = props;
  const id = props.id ?? "";
  const data = useQuery(`workflows_home:${ws.id}`, () => loadHome(sb, ws.id), { staleMs: 0 });
  const rowsNow = data.data?.rows ?? null;
  const stats = useQuery(rowsNow?.length ? `workflows_stats:${ws.id}:${rowsNow.map((r) => r.id).join(",")}` : null, () => loadStats(sb, ws.id, rowsNow ?? []), { staleMs: STATS_STALE_MS });
  const [describing, setDescribing] = useState(false);
  const [tab, setTab] = useState<Tab>("all");
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [error, setError] = useState("");
  const reload = data.reload;
  const act = useCallback(
    async (fn: () => PromiseLike<{ error: { message: string } | null }>) => {
      setError("");
      try {
        const { error: e } = await fn();
        if (e) setError(errorText(dbError(e)));
      } catch (e) {
        setError(errorText(e));
      }
      reload();
    },
    [reload],
  );

  // One workflow, at full width.
  if (isUuid(id)) {
    const row = data.data?.rows.find((r) => r.id === id);
    const folder = row?.folder_id ? data.data?.folders.find((f) => f.id === row.folder_id) : null;
    return <OpenWorkflow key={id} {...props} id={id} back={{ label: folder?.name ?? "Workflows", go: () => (reload(), navigate("workflows", folder ? `folder/${folder.id}` : "")) }} />;
  }
  if (!data.data)
    return (
      <Page title="Workflows">
        <ErrorNote message={data.error} onRetry={data.reload} />
        {data.error ? null : <Loading />}
      </Page>
    );
  const { rows, folders } = data.data;
  const newIn = (folder: string | null) => navigate("workflows", "new", folder ? `folder=${folder}` : undefined);
  const newFolder = async () => {
    const name = (await askText("Name the folder", { placeholder: "Onboarding", ok: "Create" }))?.trim();
    if (name) await act(() => sb.rpc("workflow_folder_save", { p_ws: ws.id, p_id: null, p_name: name }));
  };
  const describeModal =
    describing && describe ? (
      <Modal title="Describe a workflow" onClose={() => setDescribing(false)} wide>
        {describe(() => setDescribing(false))}
      </Modal>
    ) : null;
  const describeButton = describe ? (
    <IconButton label="Describe a workflow" onClick={() => setDescribing(true)}>
      <AiMark size={15} />
    </IconButton>
  ) : null;
  const newButton = (folder: string | null) => (
    <Button onClick={() => newIn(folder)}>
      <Plus size={14} /> New workflow
    </Button>
  );

  if (!rows.length)
    return (
      <Page title="Workflows">
        {describeModal}
        <ToolIntro
          drawing="workflow"
          mini="clock"
          title="Make your first workflow"
          lead="Send emails on their own when someone joins a list or books a meeting."
          action={
            <>
              {newButton(null)}
              {describe ? (
                <Button variant="ghost" onClick={() => setDescribing(true)}>
                  <AiMark size={13} /> Describe a workflow
                </Button>
              ) : null}
            </>
          }
        />
      </Page>
    );

  const known = new Set(folders.map((f) => f.id));
  const folderOf = (r: Row) => (r.folder_id && known.has(r.folder_id) ? r.folder_id : NONE);
  const inFolder = id.startsWith("folder/") ? id.slice("folder/".length) : null;
  const folder = inFolder ? (folders.find((f) => f.id === inFolder) ?? null) : null;
  const scope = inFolder ? rows.filter((r) => folderOf(r) === inFolder) : rows;
  const term = q.trim().toLowerCase();
  const shown = scope.filter((r) => (tab === "all" || r.status === tab) && (!term || r.name.toLowerCase().includes(term) || triggerTitle(cleanBody(r.draft).trigger).toLowerCase().includes(term)));
  const allPicked = shown.length > 0 && shown.every((r) => picked.has(r.id));
  const toggle = (rid: string) =>
    setPicked((s) => {
      const x = new Set(s);
      if (x.has(rid)) x.delete(rid);
      else x.add(rid);
      return x;
    });
  const moveTo = (ids: string[], fid: string) => act(async () => {
    const results = await Promise.all(ids.map((wid) => sb.rpc("workflow_set_folder", { p_ws: ws.id, p_id: wid, p_folder: fid })));
    setPicked(new Set());
    return results.find((r) => r.error) ?? { error: null };
  });
  const setStatus = async (r: Row, status: "live" | "paused") => {
    if (status === "paused" && !(await askConfirm(`Pause ${r.name}?`, { body: "People in it stay where they are until you resume.", ok: "Pause" }))) return;
    await act(() => sb.rpc("workflow_set_status", { p_id: r.id, p_status: status }));
  };
  const remove = async (r: Row) => {
    if (!(await askConfirm(`Delete ${r.name}?`, { body: "Its history goes too.", ok: "Delete", danger: true }))) return;
    await act(() => sb.rpc("workflow_delete", { p_id: r.id }));
  };
  const rowMenu = (r: Row) => {
    // Booking confirmed, Meeting moved and Meeting canceled carry the calendar invite: no Pause, no Delete (165).
    const required = isRequiredFlow(r.meeting_kind);
    return [
      r.status === "live" && !required ? { label: "Pause", run: () => void setStatus(r, "paused") } : null,
      r.status === "paused" ? { label: "Resume", run: () => void setStatus(r, "live") } : null,
      ...folders.filter((f) => f.id !== r.folder_id).map((f) => ({ label: `Move to ${f.name}`, run: () => void moveTo([r.id], f.id) })),
      required ? null : { label: "Delete", danger: true, run: () => void remove(r) },
    ];
  };
  const renameFolder = async (f: FolderRow) => {
    const name = (await askText("Rename the folder", { initial: f.name, ok: "Save" }))?.trim();
    if (name && name !== f.name) await act(() => sb.rpc("workflow_folder_save", { p_ws: ws.id, p_id: f.id, p_name: name }));
  };
  const deleteFolder = async (f: FolderRow) => {
    const body = rows.some((r) => r.folder_id === f.id) ? "Its workflows stay, outside any folder." : undefined;
    if (!(await askConfirm(`Delete ${f.name}?`, { body, ok: "Delete", danger: true }))) return;
    await act(() => sb.rpc("workflow_folder_delete", { p_ws: ws.id, p_id: f.id }));
    if (inFolder) navigate("workflows");
  };
  const folderMenu = (f: FolderRow, at: number) => [
    { label: "New workflow here", run: () => newIn(f.id) },
    { label: "Rename", run: () => void renameFolder(f) },
    at > 0 ? { label: "Move up", run: () => void act(() => sb.rpc("workflow_folder_move", { p_ws: ws.id, p_id: f.id, p_by: -1 })) } : null,
    at < folders.length - 1 ? { label: "Move down", run: () => void act(() => sb.rpc("workflow_folder_move", { p_ws: ws.id, p_id: f.id, p_by: 1 })) } : null,
    { label: "Delete", danger: true, run: () => void deleteFolder(f) },
  ];
  const tabCount = (t: Tab) => scope.filter((r) => t === "all" || r.status === t).length;

  const row = (r: Row) => {
    const st = stats.data?.[r.id];
    const draft = r.status === "draft";
    const menu = rowMenu(r);
    return (
      <tr key={r.id} data-workflow={r.id} className="cursor-pointer hover:[&>td]:bg-paper" onClick={() => navigate("workflows", r.id)}>
        <Td>
          <span onClick={(e) => e.stopPropagation()} className="flex">
            <Checkbox on={picked.has(r.id)} label={`Pick ${r.name}`} onChange={() => toggle(r.id)} />
          </span>
        </Td>
        <Td className="py-2 whitespace-normal">
          <span className="flex min-w-[220px] flex-col">
            <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <a
                href={`/emails/automations/${r.id}`}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  navigate("workflows", r.id);
                }}
                className="rounded-sm font-medium break-words text-ink focus-visible:shadow-focus"
              >
                {r.name}
              </a>
              {isRequiredFlow(r.meeting_kind) ? <Badge tone="violet">Always on</Badge> : null}
            </span>
            <span className="break-words text-muted">{triggerTitle(cleanBody(r.draft).trigger)}</span>
          </span>
        </Td>
        <Td>
          <Badge tone={STATUS[r.status][1]} dot>
            {STATUS[r.status][0]}
          </Badge>
        </Td>
        <Td className="text-muted">{stepWords(r.draft)}</Td>
        <Td className="text-right tabular-nums">{inNow(draft, st)}</Td>
        <Td className="text-right tabular-nums">{openedWords(st)}</Td>
        <Td className="text-muted">{r.updated_at ? dayWords(r.updated_at) : null}</Td>
        <Td className="pr-3 text-right">
          {menu.some(Boolean) ? (
            <span onClick={(e) => e.stopPropagation()} className="inline-flex">
              <MoreMenu small label={`${r.name} options`} items={menu} />
            </span>
          ) : null}
        </Td>
      </tr>
    );
  };
  const COLS = 8;
  // The rows, under their folder's line on the main list; a folder shows only its own.
  const groups = inFolder ? null : groupsOf(rows, folders).map((g, gi) => ({ ...g, at: gi, rows: shown.filter((r) => folderOf(r) === g.id) })).filter((g) => g.rows.length);
  const table = (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[900px] border-collapse">
        <thead>
          <tr>
            <Th className="w-10">
              <Checkbox on={allPicked} label="Pick every workflow shown" onChange={() => setPicked(allPicked ? new Set() : new Set(shown.map((r) => r.id)))} />
            </Th>
            <Th>Workflow</Th>
            <Th>Status</Th>
            <Th>Steps</Th>
            <Th className="text-right">In it now</Th>
            <Th className="text-right">Opened</Th>
            <Th>Changed</Th>
            <Th className="w-12">
              <span className="sr-only">Actions</span>
            </Th>
          </tr>
        </thead>
        {groups ? (
          groups.map((g) => (
            <tbody key={g.id}>
              <tr data-folder={g.id} className="cursor-pointer hover:[&>td]:bg-paper-deep" onClick={() => navigate("workflows", `folder/${g.id}`)}>
                <td colSpan={COLS} className="h-9 border-b border-line-light bg-paper px-4">
                  <span className="flex items-center gap-2">
                    <Folder size={14} className="text-muted" />
                    <a
                      href={`/emails/automations/folder/${g.id}`}
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        navigate("workflows", `folder/${g.id}`);
                      }}
                      className="rounded-sm text-[12.5px] font-medium break-words text-ink focus-visible:shadow-focus"
                    >
                      {g.name}
                    </a>
                    <span className="text-[12px] text-faint tabular-nums">{g.count}</span>
                    <span className="flex-1" />
                    {g.folder ? (
                      <span onClick={(e) => e.stopPropagation()} className="inline-flex">
                        <MoreMenu small label={`${g.name} folder`} items={folderMenu(g.folder, g.at)} />
                      </span>
                    ) : null}
                  </span>
                </td>
              </tr>
              {g.rows.map(row)}
            </tbody>
          ))
        ) : (
          <tbody>{shown.map(row)}</tbody>
        )}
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
      {term ? `No workflow fits “${q.trim()}”.` : "None here yet."}
    </Empty>
  );
  const folderActions = folder ? <MoreMenu label={`${folder.name} folder`} items={folderMenu(folder, folders.findIndex((f) => f.id === folder.id)).slice(1)} /> : null;

  return (
    <Page
      title={inFolder ? (folder?.name ?? "No folder") : "Workflows"}
      count={n(scope.length)}
      back={inFolder ? { label: "Workflows", onClick: () => navigate("workflows") } : undefined}
      flush
      actions={
        <>
          {folderActions}
          {describeButton}
          {inFolder ? null : (
            <IconButton label="New folder" onClick={() => void newFolder()}>
              <FolderPlus size={15} />
            </IconButton>
          )}
          {newButton(folder?.id ?? null)}
        </>
      }
    >
      {describeModal}
      {picked.size ? (
        <PickedBar count={picked.size} onClear={() => setPicked(new Set())}>
          {folders.length ? (
            <Select<string>
              ariaLabel="Move to a folder"
              value=""
              placeholder="Move to a folder"
              plainPlaceholder
              onChange={(fid) => void moveTo([...picked], fid)}
              options={folders.map((f) => ({ value: f.id, label: f.name }))}
              menuWidth={220}
              className="h-7 rounded-sm bg-card px-3 text-[12.5px] font-medium text-ink shadow-chip"
            />
          ) : null}
        </PickedBar>
      ) : (
        <ListBar>
          <Tabs<Tab> inline value={tab} onChange={(t) => (setTab(t), setPicked(new Set()))} tabs={TABS.map((t) => ({ value: t, label: TAB_LABEL[t], count: tabCount(t) }))} />
          <span className="flex-1" />
          <SearchBox value={q} onChange={setQ} placeholder="Search workflows" />
        </ListBar>
      )}
      {error ? <ErrorNote message={error} onClose={() => setError("")} className="mx-4 mt-3" /> : null}
      {shown.length ? table : noMatch}
    </Page>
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
