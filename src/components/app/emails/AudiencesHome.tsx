"use client";

// Audiences opens on one table (docs/audiences-table-plan.md, docs/audiences-calm-ui.md): Everyone as the first row, then
// the lists and segments in no folder, each folder's line with its rows set in under it, and the ready-made views under
// Prebuilt. Each row shows what it is, how many people it holds and when it last changed; Ads shows once a list goes to
// an ad platform. A click opens a row on its own page. Its icon turns into a checkbox and its … shows when it's pointed
// at. Tabs (All, Lists, Segments) and a search sit over the table, and the headers sort it; picked rows move to a
// folder. The header has … (Imports, Blocked addresses), Import and one black New. With no one yet, the start screen
// shows four ways to add people.

import { useState } from "react";
import { audienceViewId, type AudienceView } from "@/lib/nav";
import { audienceItems, groupItems, KIND_LABEL, shownItems, tabCounts, TAB_LABEL, type AudienceItem, type AudienceSort, type AudienceTab, type Folder, type Overview } from "@/lib/emails/audienceTable";
import { whenWords, type ReadyKey } from "@/lib/emails/audienceWords";
import { emptyRule, type Rule } from "@/lib/emails/segmentSql";
import type { AdPlatform } from "@/lib/ads/types";
import { Ban, ChevronRight, Folder as FolderIcon, FolderPlus, Funnel, ListIcon, Plus, Upload, Users } from "../../Icons";
import { AiMark } from "../Ai";
import { BrandLogo } from "../BrandLogo";
import { isoDay } from "../DatePick";
import { askConfirm, askText } from "../Dialogs";
import { Select } from "../Select";
import { toast } from "../Toaster";
import { PLATFORM } from "../ads/AdsView";
import { Button, Checkbox, Empty, ErrorNote, errorText, invalidate, Loading, must, Page, postJson, Tabs, Td, Th, useQuery, type ViewProps } from "../ui";
import { FileRuns } from "./AudienceParts";
import { ButtonMenu, ImportMenu, MoreMenu, type MenuItem } from "./AudienceMenus";
import { PickSlot, ROW, ROW_MENU, SortHead } from "./AudienceRow";
import { SegmentEditor, segmentsKey } from "./AudienceSetup";
import { AudienceStart } from "./AudienceStart";
import { PersonSheet } from "./AudienceTable";
import { ImportSheet } from "./ImportSheet";
import { ListBar, PickedBar, SearchBox } from "./ListBar";

const TABS: AudienceTab[] = ["all", "lists", "segments"];
const ICON = 14;
/** An ad platform's logo in a row, in px. */
const LOGO = 16;
/** A row's icon box, in px. */
const SLOT = 24;
/** A row, a little lower than a contact's two lines. */
const CELL = "h-[44px]!";
/** On phones only the name and the count show. */
const WIDE = "max-sm:hidden";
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
  const text = (await askText("Describe the audience", { picture: "people", placeholder: "Opened an email in the last 30 days and tagged vip", ok: "Ask Tia" }))?.trim();
  if (!text) return null;
  const r = await postJson<{ rule: Rule | null }>(session, "/api/emails/rule", { workspaceId: ws, text: text.slice(0, TIA_MAX), rule: start, today: isoDay(new Date()) });
  return r.rule ?? emptyRule();
}

export function AudiencesHome({ sb, session, ws, navigate }: ViewProps) {
  const [tab, setTab] = useState<AudienceTab>("all");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<{ key: AudienceSort; turned: boolean }>({ key: "updated", turned: false });
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [shut, setShut] = useState<Set<string>>(new Set());
  const [error, setError] = useState("");
  const [importing, setImporting] = useState<{ id: string; name: string; members: number } | null>(null);
  const [importMenu, setImportMenu] = useState<HTMLElement | null>(null);
  const [adding, setAdding] = useState(false);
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
    const name = (await askText("List name", { picture: "list", placeholder: "Workshop waitlist", ok: "Create" }))?.trim();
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
  /** Import: pick a list (or make one) from a menu under the button; with no lists yet, make one. */
  const startImport = (el: HTMLElement) => {
    if (!data.data?.lists.length) return void importCsv();
    setImportMenu(importMenu ? null : el);
  };
  const newFolder = () =>
    run(async () => {
      const name = (await askText("Folder name", { placeholder: "Customers", ok: "Create" }))?.trim();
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
      {importMenu ? (
        <ImportMenu
          anchor={importMenu}
          lists={(data.data?.lists ?? []).map((l) => ({ id: l.id, name: l.name, members: l.people }))}
          onClose={() => setImportMenu(null)}
          onPick={(l) => (l ? setImporting(l) : void importCsv())}
        />
      ) : null}
      {adding ? (
        <PersonSheet
          sb={sb}
          session={session}
          ws={ws.id}
          person={null}
          list={null}
          onClose={() => setAdding(false)}
          onSaved={(msg) => {
            setAdding(false);
            toast(msg);
            changed();
          }}
        />
      ) : null}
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
        <AudienceStart onImport={startImport} onForms={() => navigate("forms")} onApps={() => navigate("apps")} onAdd={() => setAdding(true)} />
        {sheets}
      </Page>
    );

  const items = audienceItems(o, readyCounts.data);
  const shown = shownItems(items, tab, q, sort.key, sort.turned);
  const hasAds = items.some((i) => i.ads.length);
  const cols = hasAds ? 6 : 5;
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
      const name = (await askText(i.kind === "list" ? "Rename list" : "Rename segment", { picture: "list", initial: i.name, ok: "Save" }))?.trim();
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
      const body = i.kind === "list" ? "The list is deleted. Its contacts are kept." : "Emails already sent to it stay as they are.";
      if (!(await askConfirm(`Delete ${i.name}`, { body, ok: "Delete", danger: true }))) return;
      if (i.kind === "list") must(await sb.rpc("list_delete", { p_ws: ws.id, p_id: i.id }));
      else must(await sb.rpc("audience_segment_delete", { p_ws: ws.id, p_id: i.id }));
      toast("Deleted");
      changed();
    });
  const renameFolder = (f: Folder) =>
    run(async () => {
      const name = (await askText("Rename folder", { initial: f.name, ok: "Save" }))?.trim();
      if (!name || name === f.name) return;
      must(await sb.rpc("audience_folder_save", { p_ws: ws.id, p_id: f.id, p_name: name }));
      changed();
    });
  const deleteFolder = (f: Folder, has: boolean) =>
    run(async () => {
      if (!(await askConfirm(`Delete ${f.name}`, { body: has ? "The folder is deleted. Its contents are kept." : undefined, ok: "Delete", danger: true }))) return;
      must(await sb.rpc("audience_folder_delete", { p_ws: ws.id, p_id: f.id }));
      changed();
    });
  const moveFolder = (f: Folder, by: number) =>
    run(async () => {
      must(await sb.rpc("audience_folder_move", { p_ws: ws.id, p_id: f.id, p_by: by }));
      changed();
    });
  const rowMenu = (i: AudienceItem): MenuItem[] => [
    { label: "Rename", run: () => void rename(i) },
    ...o.folders.filter((f) => f.id !== i.folder_id).map((f) => ({ label: `Move to ${f.name}`, run: () => void moveTo([key(i)], f.id) })),
    ...(i.folder_id ? [{ label: "Remove from folder", run: () => void moveTo([key(i)], null) }] : []),
    { label: "Delete", danger: true, run: () => void remove(i) },
  ];

  const ads = (list: string[]) => (
    <span className="flex flex-wrap items-center gap-1">
      {list.map((p) => {
        const pl = PLATFORM[p as AdPlatform];
        return pl ? <BrandLogo key={p} domain={pl.domain} name={pl.name} size={LOGO} /> : null;
      })}
    </span>
  );
  const link = (label: string, view: AudienceView) => (
    <a
      href={`/emails/${audienceViewId(view)}`}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        open(view);
      }}
      className="min-w-0 rounded-sm font-medium break-words text-ink focus-visible:shadow-focus"
    >
      {label}
    </a>
  );
  const row = (i: AudienceItem, inside: boolean) => {
    const k = key(i);
    const ready = i.kind === "ready";
    return (
      <tr key={k} data-audience={i.name} className={`${ROW} cursor-pointer hover:[&>td]:bg-paper ${picked.has(k) ? "[&>td]:bg-paper" : ""}`} onClick={() => open(viewOf(i))}>
        <Td className={`${CELL} whitespace-normal!`}>
          <span className={`flex items-center gap-2.5 ${inside ? "pl-[34px]" : ""}`}>
            {ready ? (
              <span className="flex size-[24px] shrink-0 items-center justify-center text-muted">{KIND_ICON[i.kind]}</span>
            ) : (
              <PickSlot on={picked.has(k)} any={picked.size > 0} label={`Select ${i.name}`} size={SLOT} onChange={() => toggle(k, setPicked)}>
                <span className="text-muted">{KIND_ICON[i.kind]}</span>
              </PickSlot>
            )}
            {link(i.name, viewOf(i))}
          </span>
        </Td>
        <Td className={`${CELL} ${WIDE} text-muted!`}>{KIND_LABEL[i.kind]}</Td>
        <Td className={`${CELL} text-right tabular-nums ${i.people ? "" : "text-faint!"}`}>{i.people == null ? "" : n(i.people)}</Td>
        {hasAds ? <Td className={`${CELL} ${WIDE} pl-8`}>{ads(i.ads)}</Td> : null}
        <Td className={`${CELL} ${WIDE} pl-8 text-muted!`}>{i.updated_at ? whenWords(i.updated_at) : ""}</Td>
        <Td className={`${CELL} pr-3 text-right`}>
          {ready ? null : (
            <span onClick={(e) => e.stopPropagation()} className={ROW_MENU}>
              <MoreMenu label={`${i.name} options`} items={rowMenu(i)} />
            </span>
          )}
        </Td>
      </tr>
    );
  };
  /** A folder's line, or Prebuilt's: a click opens and closes it. */
  const folderLine = (id: string, label: string, count: number, icon: React.ReactNode, menu: React.ReactNode) => {
    const isShut = shut.has(id);
    return (
      <tr data-folder={id} className={`${ROW} cursor-pointer hover:[&>td]:bg-paper`} onClick={() => toggle(id, setShut)}>
        <td colSpan={cols} className="h-[44px] border-b border-line-light pr-3 pl-4 md:pl-6">
          <span className="flex min-w-0 items-center gap-2.5">
            <button type="button" aria-expanded={!isShut} aria-label={`${isShut ? "Open" : "Close"} ${label}`} onClick={(e) => (e.stopPropagation(), toggle(id, setShut))} className="flex size-[24px] shrink-0 items-center justify-center rounded-sm text-muted">
              <ChevronRight size={14} className={`transition-transform duration-[150ms] ease-out motion-reduce:transition-none ${isShut ? "" : "rotate-90"}`} />
            </button>
            {icon}
            <span className="min-w-0 text-[14px] font-semibold break-words text-ink">{label}</span>
            <span className="text-[13px] text-faint tabular-nums">{count}</span>
            <span className="flex-1" />
            {menu ? (
              <span onClick={(e) => e.stopPropagation()} className={ROW_MENU}>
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
      <Td className={`${CELL} whitespace-normal!`}>
        <span className="flex items-center gap-2.5">
          <span className="flex size-[24px] shrink-0 items-center justify-center text-muted">
            <Users size={ICON} />
          </span>
          {link("Everyone", "everyone")}
        </span>
      </Td>
      <Td className={`${CELL} ${WIDE}`}>{null}</Td>
      <Td className={`${CELL} text-right tabular-nums`}>{n(o.everyone)}</Td>
      {hasAds ? <Td className={`${CELL} ${WIDE}`}>{null}</Td> : null}
      <Td className={`${CELL} ${WIDE}`}>{null}</Td>
      <Td className={CELL}>{null}</Td>
    </tr>
  );
  /** A header that sorts: a second click turns the order around. Names start at A, dates and counts with the most. */
  const head = (k: AudienceSort, label: string, right = false) => (
    <SortHead label={label} right={right} on={sort.key === k} desc={(k !== "name") !== (sort.key === k && sort.turned)} onSort={() => setSort((s) => ({ key: k, turned: s.key === k && !s.turned }))} />
  );

  const table = (
    <table className="w-full border-collapse">
      <thead>
        <tr>
          <Th>
            <span className="flex items-center gap-2.5">
              <Checkbox on={allPicked} label="Select all audiences" onChange={() => setPicked(allPicked ? new Set() : new Set(pickable.map(key)))} className="size-[24px] items-center! justify-center" />
              {head("name", "Name")}
            </span>
          </Th>
          <Th className={`w-[14%] ${WIDE}`}>Type</Th>
          <Th className="w-[12%] text-right!">{head("people", "Contacts", true)}</Th>
          {hasAds ? <Th className={`w-[14%] pl-8 ${WIDE}`}>Ads</Th> : null}
          <Th className={`w-[18%] pl-8 ${WIDE}`}>{head("updated", "Updated")}</Th>
          <Th className="w-[56px]">
            <span className="sr-only">Actions</span>
          </Th>
        </tr>
      </thead>
      <tbody>
        {everyoneRow}
        {groups.loose.map((i) => row(i, false))}
      </tbody>
      {groups.folders.map((g, at) => (
        <tbody key={g.folder.id}>
          {folderLine(
            g.folder.id,
            g.folder.name,
            g.total,
            <FolderIcon size={ICON} className="-mr-0.5 shrink-0 text-muted" />,
            <MoreMenu
              label={`${g.folder.name} folder`}
              items={[
                { label: "Rename", run: () => void renameFolder(g.folder) },
                ...(at > 0 ? [{ label: "Move up", run: () => void moveFolder(g.folder, -1) }] : []),
                ...(at < o.folders.length - 1 ? [{ label: "Move down", run: () => void moveFolder(g.folder, 1) }] : []),
                { label: "Delete", danger: true, run: () => void deleteFolder(g.folder, g.total > 0) },
              ]}
            />,
          )}
          {shut.has(g.folder.id) ? null : g.items.map((i) => row(i, true))}
        </tbody>
      ))}
      {groups.ready.length ? (
        <tbody>
          {folderLine("ready", "Prebuilt", groups.ready.length, null, null)}
          {shut.has("ready") ? null : groups.ready.map((i) => row(i, true))}
        </tbody>
      ) : null}
    </table>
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
      {q.trim() ? `No audiences match “${q.trim()}”.` : "No items yet."}
    </Empty>
  );

  return (
    <Page
      title="Audiences"
      flush
      actions={
        <>
          <MoreMenu
            label="More for Audiences"
            items={[
              { label: "Imports", icon: <Upload size={ICON} />, run: () => open("imports") },
              { label: "Blocked addresses", icon: <Ban size={ICON} />, run: () => open("blocked") },
            ]}
          />
          <Button variant="ghost" aria-haspopup="menu" onClick={(e) => startImport(e.currentTarget)}>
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
                ariaLabel="Move to folder"
                value=""
                placeholder="Move to folder"
                plainPlaceholder
                onChange={(fid) => void moveTo([...picked], fid)}
                options={o.folders.map((f) => ({ value: f.id, label: f.name }))}
                menuWidth={220}
                className="h-7 rounded-sm bg-card px-3 text-[13px] font-medium text-ink shadow-chip"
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
          </ListBar>
        )}
        {error ? <ErrorNote message={error} onClose={() => setError("")} className="mx-4 mt-3" /> : null}
        <FileRuns sb={sb} ws={ws.id} />
        {nothing ? noMatch : table}
      </div>
      {sheets}
    </Page>
  );
}
