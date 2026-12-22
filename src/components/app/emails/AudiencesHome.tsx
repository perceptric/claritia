"use client";

// Audiences opens on one table (docs/audiences-table-plan.md, 215), laid out like Conversion's: Everyone as the first
// row, then the lists and segments in no folder, each folder's line with its rows under it, and the ready-made
// views under Ready-made. Each row shows its type (Static for a list, Live for a segment), its people, the ad platforms
// a list goes to and when it last changed; a click opens it on its own page. Tabs (All, Lists, Segments), a search and
// a sort sit over the table; picked rows move to a folder. The header has Import and one black New (List, Segment,
// Segment with Tia, Import CSV, Folder). Imports and Blocked addresses are links at the bottom. With no one yet, the
// start screen shows four ways to add people.

import { useState } from "react";
import { audienceViewId, type AudienceView } from "@/lib/nav";
import { audienceItems, groupItems, isLive, shownItems, SORT_LABEL, tabCounts, TAB_LABEL, type AudienceItem, type AudienceSort, type AudienceTab, type Folder, type Overview } from "@/lib/emails/audienceTable";
import type { ReadyKey } from "@/lib/emails/audienceWords";
import { emptyRule, type Rule } from "@/lib/emails/segmentSql";
import type { AdPlatform } from "@/lib/ads/types";
import { Ban, ChevronDown, ChevronRight, Folder as FolderIcon, FolderPlus, Funnel, ListIcon, Plus, Upload, Users } from "../../Icons";
import { AiMark } from "../Ai";
import { BrandLogo } from "../BrandLogo";
import { isoDay } from "../DatePick";
import { askConfirm, askText } from "../Dialogs";
import { Select } from "../Select";
import { MoreMenu } from "../StatCards";
import { toast } from "../Toaster";
import { PLATFORM } from "../ads/AdsView";
import { Badge, Button, Checkbox, Empty, ErrorNote, errorText, invalidate, Loading, must, Page, postJson, Tabs, Td, Th, useQuery, type ViewProps } from "../ui";
import { FileRuns } from "./AudienceParts";
import { ButtonMenu } from "./AudienceMenus";
import { SegmentEditor, segmentsKey } from "./AudienceSetup";
import { AudienceStart } from "./AudienceStart";
import { ImportSheet } from "./ImportSheet";
import { dayWords, ListBar, PickedBar, SearchBox } from "./ListBar";

const TABS: AudienceTab[] = ["all", "lists", "segments"];
const SORTS: AudienceSort[] = ["updated", "name", "people"];
const ICON = 14;
/** An ad platform's logo in a row, in px. */
const LOGO = 16;
const COLS = 7;
const TIA_MAX = 500;
const n = (x: number) => x.toLocaleString("en-US");

export const overviewKey = (ws: string) => `audiences_overview:${ws}`;
/** Everything the table and the audience pages count, read again after a change. */
export function refreshAudiences(ws: string) {
  invalidate(overviewKey(ws));
  invalidate(`lists:${ws}`);
  invalidate(`audience_count:${ws}`);
  invalidate(`audience_ready:${ws}`);
  invalidate(segmentsKey(ws));
}
/** The row's own page. */
const viewOf = (i: AudienceItem): AudienceView => {
  if (i.kind === "list") return `list:${i.id}`;
  return i.kind === "segment" ? `seg:${i.id}` : `ready:${i.id}`;
};
const KIND_ICON: Record<AudienceItem["kind"], React.ReactNode> = { list: <ListIcon size={ICON} />, segment: <Funnel size={ICON} />, ready: <Funnel size={ICON} /> };

/** Asks Tia for a segment's rule from a sentence; null when the box was left empty. */
export async function ruleFromTia(session: ViewProps["session"], ws: string, start: Rule | null): Promise<Rule | null> {
  const text = (await askText("Describe who's in it", { picture: "people", placeholder: "Opened an email in the last 30 days and tagged vip", ok: "Ask Tia" }))?.trim();
  if (!text) return null;
  const r = await postJson<{ rule: Rule | null }>(session, "/api/emails/rule", { workspaceId: ws, text: text.slice(0, TIA_MAX), rule: start, today: isoDay(new Date()) });
  return r.rule ?? emptyRule();
}

export function AudiencesHome({ sb, session, ws, navigate }: ViewProps) {
  const [tab, setTab] = useState<AudienceTab>("all");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<AudienceSort>("updated");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [shut, setShut] = useState<Set<string>>(new Set());
  const [error, setError] = useState("");
  const [importing, setImporting] = useState<{ id: string; name: string; members: number } | null>(null);
  const [editing, setEditing] = useState<{ id: string | null; name: string; rule: Rule } | null>(null);
  const data = useQuery(overviewKey(ws.id), async () => must(await sb.rpc("audiences_overview", { p_ws: ws.id })) as Overview);
  const readyCounts = useQuery(`audience_ready:${ws.id}`, async () => must(await sb.rpc("audience_ready_counts", { p_ws: ws.id })) as Record<ReadyKey, number>);

  const run = async (fn: () => Promise<unknown>) => {
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(errorText(e));
    }
  };
  const changed = () => {
    refreshAudiences(ws.id);
    void data.reload();
  };
  const open = (v: AudienceView) => navigate("emails", audienceViewId(v));
  const makeList = async () => {
    const name = (await askText("Name the list", { picture: "list", placeholder: "Workshop waitlist", ok: "Create" }))?.trim();
    if (!name) return null;
    const id = must(await sb.rpc("list_save", { p_ws: ws.id, p_id: null, p_name: name })) as string;
    changed();
    return { id, name, members: 0 };
  };
  const newList = () =>
    run(async () => {
      const l = await makeList();
      if (l) open(`list:${l.id}`);
    });
  const importCsv = () =>
    run(async () => {
      const l = await makeList();
      if (l) setImporting(l);
    });
  const newFolder = () =>
    run(async () => {
      const name = (await askText("Name the folder", { placeholder: "Customers", ok: "Create" }))?.trim();
      if (!name) return;
      must(await sb.rpc("audience_folder_save", { p_ws: ws.id, p_id: null, p_name: name }));
      changed();
    });
  const segmentWithTia = () =>
    run(async () => {
      const rule = await ruleFromTia(session, ws.id, null);
      if (rule) setEditing({ id: null, name: "", rule });
    });

  const sheets = (
    <>
      {importing ? (
        <ImportSheet
          session={session}
          sb={sb}
          ws={ws.id}
          list={importing}
          onClose={() => setImporting(null)}
          onDone={() => {
            const to = importing;
            setImporting(null);
            changed();
            invalidate(`contact_import_log:${ws.id}`);
            invalidate(`contact_files:${ws.id}`);
            open(`list:${to.id}`);
          }}
        />
      ) : null}
      {editing ? (
        <SegmentEditor
          sb={sb}
          ws={ws.id}
          start={editing}
          onClose={() => setEditing(null)}
          onSaved={(sid) => {
            changed();
            open(`seg:${sid}`);
          }}
        />
      ) : null}
    </>
  );

  const newMenu = (
    <ButtonMenu
      label="New"
      icon={<Plus size={ICON} />}
      items={[
        { label: "List", icon: <ListIcon size={ICON} />, run: () => void newList() },
        { label: "Segment", icon: <Funnel size={ICON} />, run: () => setEditing({ id: null, name: "", rule: emptyRule() }) },
        { label: "Segment with Tia", icon: <AiMark size={ICON} />, run: () => void segmentWithTia() },
        { label: "Import CSV", icon: <Upload size={ICON} />, run: () => void importCsv() },
        { label: "Folder", icon: <FolderPlus size={ICON} />, run: () => void newFolder() },
      ]}
    />
  );

  if (!data.data)
    return (
      <Page title="Audiences">
        <ErrorNote message={data.error} onRetry={data.reload} />
        {data.error ? null : <Loading />}
      </Page>
    );
  const o = data.data;
  if (!o.everyone)
    return (
      <Page title="Audiences" flush actions={newMenu}>
        <FileRuns sb={sb} ws={ws.id} />
        <AudienceStart onImport={() => void importCsv()} onForms={() => navigate("forms")} onApps={() => navigate("apps")} onAdd={() => open("everyone")} />
        {sheets}
      </Page>
    );

  const items = audienceItems(o, readyCounts.data);
  const shown = shownItems(items, tab, q, sort);
  const narrowed = tab !== "all" || !!q.trim();
  const groups = groupItems(shown, items, o.folders, narrowed);
  const counts = tabCounts(items);
  const pickable = shown.filter((i) => i.kind !== "ready");
  const key = (i: AudienceItem) => `${i.kind}:${i.id}`;
  const allPicked = pickable.length > 0 && pickable.every((i) => picked.has(key(i)));
  const toggle = (k: string, set: React.Dispatch<React.SetStateAction<Set<string>>>) =>
    set((s) => {
      const x = new Set(s);
      if (x.has(k)) x.delete(k);
      else x.add(k);
      return x;
    });

  const moveTo = (keys: string[], folder: string | null) =>
    run(async () => {
      await Promise.all(
        keys.map(async (k) => {
          const [kind = "", id = ""] = k.split(":");
          must(await sb.rpc("audience_set_folder", { p_ws: ws.id, p_kind: kind, p_id: id, p_folder: folder }));
        }),
      );
      setPicked(new Set());
      changed();
    });
  const rename = (i: AudienceItem) =>
    run(async () => {
      const name = (await askText(i.kind === "list" ? "Rename the list" : "Rename the segment", { picture: "list", initial: i.name, ok: "Save" }))?.trim();
      if (!name || name === i.name) return;
      if (i.kind === "list") must(await sb.rpc("list_save", { p_ws: ws.id, p_id: i.id, p_name: name }));
      else {
        const seg = must(await sb.from("segments").select("rule").eq("id", i.id).single()) as { rule: Rule };
        must(await sb.rpc("audience_segment_save", { p_ws: ws.id, p_id: i.id, p_name: name, p_rule: seg.rule }));
      }
      changed();
    });
  const remove = (i: AudienceItem) =>
    run(async () => {
      const body = i.kind === "list" ? "The people stay; only the list goes." : "Emails already sent to it stay as they are.";
      if (!(await askConfirm(`Delete ${i.name}?`, { body, ok: "Delete", danger: true }))) return;
      if (i.kind === "list") must(await sb.rpc("list_delete", { p_ws: ws.id, p_id: i.id }));
      else must(await sb.rpc("audience_segment_delete", { p_ws: ws.id, p_id: i.id }));
      toast("Deleted");
      changed();
    });
  const renameFolder = (f: Folder) =>
    run(async () => {
      const name = (await askText("Rename the folder", { initial: f.name, ok: "Save" }))?.trim();
      if (!name || name === f.name) return;
      must(await sb.rpc("audience_folder_save", { p_ws: ws.id, p_id: f.id, p_name: name }));
      changed();
    });
  const deleteFolder = (f: Folder, has: boolean) =>
    run(async () => {
      if (!(await askConfirm(`Delete ${f.name}?`, { body: has ? "What's in it stays, outside any folder." : undefined, ok: "Delete", danger: true }))) return;
      must(await sb.rpc("audience_folder_delete", { p_ws: ws.id, p_id: f.id }));
      changed();
    });
  const moveFolder = (f: Folder, by: number) =>
    run(async () => {
      must(await sb.rpc("audience_folder_move", { p_ws: ws.id, p_id: f.id, p_by: by }));
      changed();
    });
  const rowMenu = (i: AudienceItem) => [
    { label: "Rename", run: () => void rename(i) },
    ...o.folders.filter((f) => f.id !== i.folder_id).map((f) => ({ label: `Move to ${f.name}`, run: () => void moveTo([key(i)], f.id) })),
    i.folder_id ? { label: "Take out of the folder", run: () => void moveTo([key(i)], null) } : null,
    { label: "Delete", danger: true, run: () => void remove(i) },
  ];

  const ads = (list: string[]) =>
    list.length ? (
      <span className="flex flex-wrap items-center gap-1">
        {list.map((p) => {
          const pl = PLATFORM[p as AdPlatform];
          return pl ? <BrandLogo key={p} domain={pl.domain} name={pl.name} size={LOGO} /> : null;
        })}
      </span>
    ) : (
      <span className="text-faint">None</span>
    );
  const nameCell = (icon: React.ReactNode, label: string, href: string, go: () => void) => (
    <span className="flex min-w-[200px] items-center gap-2.5">
      <span className="flex size-6 shrink-0 items-center justify-center rounded-md bg-paper-deep text-muted">{icon}</span>
      <a
        href={href}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          go();
        }}
        className="min-w-0 rounded-sm font-medium break-words text-ink focus-visible:shadow-focus"
      >
        {label}
      </a>
    </span>
  );
  const row = (i: AudienceItem) => {
    const k = key(i);
    const ready = i.kind === "ready";
    return (
      <tr key={k} data-audience={i.name} className="cursor-pointer hover:[&>td]:bg-paper" onClick={() => open(viewOf(i))}>
        <Td>
          {ready ? null : (
            <span onClick={(e) => e.stopPropagation()} className="flex">
              <Checkbox on={picked.has(k)} label={`Pick ${i.name}`} onChange={() => toggle(k, setPicked)} />
            </span>
          )}
        </Td>
        <Td className="py-2 whitespace-normal">{nameCell(KIND_ICON[i.kind], i.name, `/emails/${audienceViewId(viewOf(i))}`, () => open(viewOf(i)))}</Td>
        <Td>
          {isLive(i.kind) ? (
            <Badge tone="green" dot>
              Live
            </Badge>
          ) : (
            <Badge dot>Static</Badge>
          )}
        </Td>
        <Td className="text-right tabular-nums">{i.people == null ? <span className="text-faint">–</span> : n(i.people)}</Td>
        <Td>{i.kind === "list" ? ads(i.ads) : <span className="text-faint">None</span>}</Td>
        <Td className="text-muted">{i.updated_at ? dayWords(i.updated_at) : <span className="text-faint">–</span>}</Td>
        <Td className="pr-3 text-right">
          {ready ? null : (
            <span onClick={(e) => e.stopPropagation()} className="inline-flex">
              <MoreMenu small label={`${i.name} options`} items={rowMenu(i)} />
            </span>
          )}
        </Td>
      </tr>
    );
  };
  const folderLine = (id: string, label: React.ReactNode, count: number, menu: React.ReactNode) => {
    const isShut = shut.has(id);
    return (
      <tr data-folder={id} className="cursor-pointer hover:[&>td]:bg-paper-deep" onClick={() => toggle(id, setShut)}>
        <td colSpan={COLS} className="h-9 border-b border-line-light bg-paper px-4">
          <span className="flex min-w-0 items-center gap-2">
            <button type="button" aria-expanded={!isShut} aria-label={isShut ? "Open folder" : "Close folder"} onClick={(e) => (e.stopPropagation(), toggle(id, setShut))} className="flex shrink-0 rounded-sm text-muted">
              {isShut ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
            </button>
            <FolderIcon size={14} className="shrink-0 text-muted" />
            <span className="min-w-0 text-[12.5px] font-medium break-words text-ink">{label}</span>
            <span className="text-[12px] text-faint tabular-nums">{count}</span>
            <span className="flex-1" />
            {menu ? (
              <span onClick={(e) => e.stopPropagation()} className="inline-flex">
                {menu}
              </span>
            ) : null}
          </span>
        </td>
      </tr>
    );
  };
  const everyoneRow = narrowed ? null : (
    <tr data-audience="Everyone" className="cursor-pointer hover:[&>td]:bg-paper" onClick={() => open("everyone")}>
      <Td>{null}</Td>
      <Td className="py-2 whitespace-normal">{nameCell(<Users size={ICON} />, "Everyone", "/emails/audiences/everyone", () => open("everyone"))}</Td>
      <Td className="text-muted">All people</Td>
      <Td className="text-right tabular-nums">{n(o.everyone)}</Td>
      <Td>
        <span className="text-faint">None</span>
      </Td>
      <Td>{null}</Td>
      <Td>{null}</Td>
    </tr>
  );

  const table = (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[820px] border-collapse">
        <thead>
          <tr>
            <Th className="w-10">
              <Checkbox on={allPicked} label="Pick every audience shown" onChange={() => setPicked(allPicked ? new Set() : new Set(pickable.map(key)))} />
            </Th>
            <Th>Name</Th>
            <Th>Type</Th>
            <Th className="text-right">People</Th>
            <Th>Ads</Th>
            <Th>Updated</Th>
            <Th className="w-12">
              <span className="sr-only">Actions</span>
            </Th>
          </tr>
        </thead>
        <tbody>
          {everyoneRow}
          {groups.loose.map(row)}
        </tbody>
        {groups.folders.map((g, at) => (
          <tbody key={g.folder.id}>
            {folderLine(
              g.folder.id,
              g.folder.name,
              g.total,
              <MoreMenu
                small
                label={`${g.folder.name} folder`}
                items={[
                  { label: "Rename", run: () => void renameFolder(g.folder) },
                  at > 0 ? { label: "Move up", run: () => void moveFolder(g.folder, -1) } : null,
                  at < o.folders.length - 1 ? { label: "Move down", run: () => void moveFolder(g.folder, 1) } : null,
                  { label: "Delete", danger: true, run: () => void deleteFolder(g.folder, g.total > 0) },
                ]}
              />,
            )}
            {shut.has(g.folder.id) ? null : g.items.map(row)}
          </tbody>
        ))}
        {groups.ready.length ? (
          <tbody>
            {folderLine("ready", "Ready-made", groups.ready.length, null)}
            {shut.has("ready") ? null : groups.ready.map(row)}
          </tbody>
        ) : null}
      </table>
    </div>
  );
  const nothing = !everyoneRow && !shown.length;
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
      {q.trim() ? `No audience fits “${q.trim()}”.` : "None here yet."}
    </Empty>
  );

  return (
    <Page
      title="Audiences"
      flush
      actions={
        <>
          <Button variant="ghost" onClick={() => void importCsv()}>
            <Upload size={ICON} /> Import
          </Button>
          {newMenu}
        </>
      }
    >
      <div className="flex min-h-full flex-col">
        {picked.size ? (
          <PickedBar count={picked.size} onClear={() => setPicked(new Set())}>
            {o.folders.length ? (
              <Select<string>
                ariaLabel="Move to a folder"
                value=""
                placeholder="Move to a folder"
                plainPlaceholder
                onChange={(fid) => void moveTo([...picked], fid)}
                options={o.folders.map((f) => ({ value: f.id, label: f.name }))}
                menuWidth={220}
                className="h-7 rounded-sm bg-card px-3 text-[12.5px] font-medium text-ink shadow-chip"
              />
            ) : (
              <Button size="sm" variant="ghost" onClick={() => void newFolder()}>
                <FolderPlus size={13} /> New folder
              </Button>
            )}
          </PickedBar>
        ) : (
          <ListBar>
            <Tabs<AudienceTab> inline value={tab} onChange={(t) => (setTab(t), setPicked(new Set()))} tabs={TABS.map((t) => ({ value: t, label: TAB_LABEL[t], count: counts[t] }))} />
            <span className="flex-1" />
            <SearchBox value={q} onChange={setQ} placeholder="Search audiences" />
            <Select<AudienceSort>
              ariaLabel="Sort"
              value={sort}
              onChange={setSort}
              options={SORTS.map((s) => ({ value: s, label: SORT_LABEL[s] }))}
              menuWidth={200}
              className="h-8 rounded-sm bg-card px-3 text-[13px] font-medium text-ink shadow-chip"
            />
          </ListBar>
        )}
        {error ? <ErrorNote message={error} onClose={() => setError("")} className="mx-4 mt-3" /> : null}
        <FileRuns sb={sb} ws={ws.id} />
        {nothing ? noMatch : table}
        <div className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line px-4 py-2.5">
          <button type="button" onClick={() => open("imports")} className="inline-flex items-center gap-1.5 rounded-sm text-[13px] text-body hover:text-ink">
            <Upload size={ICON} /> Imports
          </button>
          <button type="button" onClick={() => open("blocked")} className="inline-flex items-center gap-1.5 rounded-sm text-[13px] text-body hover:text-ink">
            <Ban size={ICON} /> Blocked addresses
          </button>
        </div>
      </div>
      {sheets}
    </Page>
  );
}
