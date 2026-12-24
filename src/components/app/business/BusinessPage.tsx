"use client";

// Settings › Business (docs/tia-business-map-plan.md Part 2): the workspace's business map. What the website or Tia found waits
// in To review until a person confirms it, and only confirmed items reach Tia. Items are grouped by type with what
// they connect to; a click opens one in a side sheet, with the page and words it came from.

import { useEffect, useRef, useState } from "react";
import { cleanSteps } from "@/lib/brand/readSteps";
import { importState, isImporting, siteAt, type Asked } from "@/lib/business/importState";
import { ITEM_COLS, ITEM_KINDS, ITEMS_MAX, KIND_WORD, KIND_WORDS, LINK_COLS, linkKindsFor, LINKS_MAX, linksOf, NAME_MAX, SUMMARY_MAX, type BusinessItem, type BusinessLink, type ItemKind, type LinkKind, type Status } from "@/lib/business/types";
import { Check, Pencil, Plus, Undo, Upload, X } from "../../Icons";
import { AiTag } from "../Ai";
import { askConfirm, askText } from "../Dialogs";
import type { Head } from "../emails/AudienceSetup";
import { FieldName } from "../fieldIcons";
import { Menu } from "../forms/Menu";
import { Sheet } from "../Sheet";
import { toast } from "../Toaster";
import { ToolIntro } from "../ToolIntro";
import { ImportProgress } from "./ImportProgress";
import { Button, Checkbox, cleanUrl, ErrorNote, errorText, Field, hostOf, IconButton, Input, invalidate, Loading, must, postJson, Tabs, Td, Th, useKept, usePoll, useQuery, type ViewProps } from "../ui";

const READ_POLL_MS = 3000;
const DECIDE_MAX = 200;
/** Dismissed items don't count toward the limit, so there can be more of them. */
const ROWS_MAX = ITEMS_MAX * 3;
const MENU_ICON: Record<ItemKind, string> = { offer: "box", audience: "user", problem: "bell", proof: "check", competitor: "bldg", goal: "radio" };
const TABS: { value: Status; label: string; empty: string }[] = [
  { value: "suggested", label: "To review", empty: "Nothing to review." },
  { value: "confirmed", label: "Confirmed", empty: "Nothing confirmed yet." },
  { value: "dismissed", label: "Dismissed", empty: "Nothing dismissed." },
];
type Kit = { id: string; source_url: string | null; read_steps: unknown };
type MapData = { items: BusinessItem[]; links: BusinessLink[]; kit: Kit | null };

export function BusinessPage({ sb, session, ws, head }: Pick<ViewProps, "sb" | "session" | "ws"> & { head: Head }) {
  const data = useQuery(
    `business_map:${ws.id}`,
    async (): Promise<MapData> => {
      const [items, links, w, kits] = await Promise.all([
        sb.from("business_items").select(ITEM_COLS).eq("workspace_id", ws.id).order("created_at").order("name").limit(ROWS_MAX),
        sb.from("business_links").select(LINK_COLS).eq("workspace_id", ws.id).neq("status", "dismissed").limit(LINKS_MAX),
        sb.from("workspaces").select("brand_kit_id").eq("id", ws.id).maybeSingle(),
        sb.from("brand_kits").select("id, source_url, read_steps").eq("workspace_id", ws.id).order("created_at"),
      ]);
      const all = (must(kits) ?? []) as Kit[];
      const own = (must(w) as { brand_kit_id: string | null } | null)?.brand_kit_id;
      return { items: (must(items) ?? []) as BusinessItem[], links: (must(links) ?? []) as BusinessLink[], kit: all.find((k) => k.id === own) ?? all[0] ?? null };
    },
  );
  const [picked, setPicked] = useState<Status | null>(null);
  const [menu, setMenu] = useState<HTMLElement | null>(null);
  const [open, setOpen] = useState<BusinessItem | null>(null);
  const [busy, setBusy] = useState(false);

  const map = data.data;
  const items = map?.items ?? [];
  const links = map?.links ?? [];
  // Kept while they look at another page, so coming back still shows how the import went.
  const [asked, setAsked] = useKept<(Asked & { url: string }) | null>(`business_import:${ws.id}`, null);
  const steps = cleanSteps(map?.kit?.read_steps);
  // The clock moves with each check, so an import nobody picked up ends too.
  const [now, setNow] = useState(() => Date.now());
  const state = importState(steps, asked, now);
  const reading = !!map && isImporting(state);
  const { reload } = data;
  usePoll(() => (setNow(Date.now()), reload()), reading, { every: READ_POLL_MS });
  // One more look when it ends: the last suggestions and the last step can arrive in the same moment.
  const was = useRef(reading);
  useEffect(() => {
    if (was.current && !reading) reload();
    was.current = reading;
  }, [reading, reload]);
  const found = asked ? items.length - asked.items : 0;
  const site = hostOf(asked?.url ?? map?.kit?.source_url ?? "");
  const count = (s: Status) => items.filter((i) => i.status === s).length;
  const tab = picked ?? (count("suggested") || !count("confirmed") ? "suggested" : "confirmed");
  const shown = items.filter((i) => i.status === tab);

  /** Runs one change, reads the map again and reports it. */
  const run = async (what: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try {
      await what();
      data.reload();
      if (done) toast(done);
      return true;
    } catch (e) {
      toast({ text: errorText(e), tone: "error" });
      return false;
    } finally {
      setBusy(false);
    }
  };
  const decide = (list: BusinessItem[], status: Status, done: string) =>
    run(async () => must(await sb.rpc("business_decide", { p_ws: ws.id, p_ids: list.slice(0, DECIDE_MAX).map((i) => i.id), p_status: status })), done);
  const add = async (kind: ItemKind) => {
    const name = await askText(`New ${KIND_WORD[kind].toLowerCase()}`, { ok: "Add", placeholder: "Name" });
    if (!name) return;
    let id = "";
    const ok = await run(async () => (id = must(await sb.rpc("business_save", { p_ws: ws.id, p_id: null, p_kind: kind, p_name: name.slice(0, NAME_MAX), p_summary: "", p_links: null, p_rev: null })) as string), "");
    if (!ok) return;
    setPicked("confirmed");
    // The rest of it (description and connections) is filled in its sheet.
    const r = await sb.from("business_items").select(ITEM_COLS).eq("workspace_id", ws.id).eq("id", id).maybeSingle();
    if (r.data) setOpen(r.data as BusinessItem);
  };
  const importSite = async () => {
    const kit = map?.kit;
    let url = kit?.source_url ?? "";
    if (kit && url) {
      // The same read also refreshes the brand, so it says so first.
      if (!(await askConfirm(`Import ${hostOf(url)}`, { body: "This also updates your brand's logo, colors and fonts from the site.", ok: "Import" }))) return;
    } else {
      const typed = await askText("Import website", { ok: "Import", placeholder: "yourcompany.com", picture: "address" });
      if (!typed) return;
      const clean = cleanUrl(typed);
      if (!clean) return void toast({ text: "Enter a valid website address", tone: "error" });
      url = clean;
    }
    // Shown at once: the request itself takes a few seconds.
    setNow(Date.now());
    setAsked({ before: siteAt(steps), at: Date.now(), items: items.length, url });
    setPicked(null);
    const ok = await run(async () => {
      const r = await postJson<{ kitId: string }>(session, "/api/forms/scan", { workspaceId: ws.id, url, ...(kit ? { kitId: kit.id } : {}) });
      if (!kit) must(await sb.rpc("workspace_brand_set", { p_ws: ws.id, p_kit: r.kitId }));
      invalidate(`brand:${ws.id}`);
    }, "");
    if (!ok) setAsked(null);
  };

  const importButton = (variant?: "ghost") => (
    <Button variant={variant} onClick={() => void importSite()} busy={reading} disabled={busy || reading} icon={<Upload size={14} />}>
      {reading ? "Importing" : "Import from website"}
    </Button>
  );
  const newButton = (variant?: "ghost") => (
    <Button variant={variant} aria-haspopup="menu" aria-expanded={!!menu} onClick={(e) => setMenu(menu ? null : e.currentTarget)}>
      <Plus size={14} /> New
    </Button>
  );
  const first = !!map && !items.length && !reading;

  return (
    <>
      {head(first || !map ? null : <>{importButton("ghost")}{newButton()}</>)}
      {data.error ? <ErrorNote message={data.error} onRetry={data.reload} /> : null}
      {reading ? <ImportProgress site={site} phase={state.phase} rows={!items.length} /> : null}
      {state.phase === "failed" ? <ErrorNote message={state.note} onRetry={() => void importSite()} onClose={() => setAsked(null)} /> : null}
      {asked && state.phase === "done" ? (
        <p role="status" className="text-[13px] break-words text-muted">
          {found > 0 ? `${found} new ${found === 1 ? "suggestion" : "suggestions"} from ${site}` : `No new suggestions from ${site}`}
        </p>
      ) : null}
      {!map ? (
        data.error ? null : <Loading />
      ) : first ? (
        <ToolIntro drawing="hub" title="Map your business" lead="Offers, audiences, problems, proof, competitors and goals. Tia uses what you confirm in every chat and campaign." action={<>{importButton()}{newButton("ghost")}</>} />
      ) : !items.length ? null : (
        <>
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <Tabs inline value={tab} onChange={setPicked} tabs={TABS.map((t) => ({ value: t.value, label: t.label, count: count(t.value) }))} />
            {tab === "suggested" && shown.length > 1 ? (
              <span className="ml-auto">
                <Button variant="ghost" disabled={busy} onClick={() => void decide(shown, "confirmed", `${Math.min(shown.length, DECIDE_MAX)} confirmed`)}>
                  Confirm all
                </Button>
              </span>
            ) : null}
          </div>
          {shown.length ? (
            <div className="overflow-hidden rounded-xl bg-card shadow-rest">
              <table className="w-full table-fixed border-collapse [&_tbody:last-child_tr:last-child_td]:border-b-0">
                <thead>
                  <tr>
                    <Th>Name</Th>
                    <Th className="hidden w-[30%] lg:table-cell">Connected to</Th>
                    <Th className="hidden w-[170px] sm:table-cell">Source</Th>
                    <Th className="w-[124px] pr-4">{""}</Th>
                  </tr>
                </thead>
                {ITEM_KINDS.filter((k) => shown.some((i) => i.kind === k)).map((k) => (
                  <tbody key={k}>
                    <tr>
                      <th scope="rowgroup" colSpan={4} className="border-b border-line-light bg-paper px-3 py-2 text-left text-[13px] font-semibold text-ink first:pl-4 md:first:pl-6">
                        {KIND_WORDS[k]}
                      </th>
                    </tr>
                    {shown.filter((i) => i.kind === k).map((i) => (
                      <Row key={i.id} item={i} items={items} links={links} busy={busy} onOpen={() => setOpen(i)} onDecide={(s, done) => void decide([i], s, done)} />
                    ))}
                  </tbody>
                ))}
              </table>
            </div>
          ) : (
            <p className="text-[13px] text-muted">{TABS.find((t) => t.value === tab)!.empty}</p>
          )}
        </>
      )}
      {menu ? <Menu anchor={menu} onClose={() => setMenu(null)} items={ITEM_KINDS.map((k) => ({ icon: MENU_ICON[k], label: KIND_WORD[k], run: () => (setMenu(null), void add(k)) }))} /> : null}
      {open ? (
        <ItemSheet
          key={`${open.id}:${open.rev}`}
          item={open}
          items={items}
          links={links}
          onClose={() => setOpen(null)}
          onSave={(name, summary, joined) =>
            run(async () => must(await sb.rpc("business_save", { p_ws: ws.id, p_id: open.id, p_kind: open.kind, p_name: name, p_summary: summary, p_links: joined, p_rev: open.rev })), open.status === "confirmed" ? "Saved" : "Confirmed").then((ok) => {
              if (ok) setOpen(null);
            })
          }
        />
      ) : null}
    </>
  );
}

function Row({ item, items, links, busy, onOpen, onDecide }: { item: BusinessItem; items: BusinessItem[]; links: BusinessLink[]; busy: boolean; onOpen: () => void; onDecide: (s: Status, done: string) => void }) {
  const joined = linksOf(item, items, links);
  return (
    <tr className="group cursor-pointer hover:bg-hover" onClick={onOpen}>
      <Td className="py-2.5">
        <button type="button" onClick={(e) => (e.stopPropagation(), onOpen())} className="flex max-w-full min-w-0 flex-col gap-0.5 text-left whitespace-normal">
          <span className="font-medium break-words text-ink">{item.name}</span>
          {item.summary ? <span className="text-[13px] break-words text-muted">{item.summary}</span> : null}
        </button>
      </Td>
      <Td className="hidden py-2.5 lg:table-cell">
        <span className="block text-[13px] break-words whitespace-normal text-body">{joined.map((j) => j.other.name).join(", ")}</span>
      </Td>
      <Td className="hidden py-2.5 sm:table-cell">
        <span className="block text-[13px] break-words whitespace-normal text-muted">
          {item.source === "tia" ? <AiTag /> : item.source === "website" && item.source_url ? <SourceLink url={item.source_url} short /> : item.source === "website" ? "Website" : "Team"}
        </span>
      </Td>
      <Td className="py-2.5 pr-4">
        <span className="flex justify-end gap-0.5" onClick={(e) => e.stopPropagation()}>
          {item.status === "suggested" ? (
            <IconButton label={`Confirm ${item.name}`} disabled={busy} onClick={() => onDecide("confirmed", "Confirmed")}>
              <Check size={14} />
            </IconButton>
          ) : null}
          {item.status === "dismissed" ? (
            <IconButton label={`Restore ${item.name}`} disabled={busy} onClick={() => onDecide("suggested", "Restored")}>
              <Undo size={14} />
            </IconButton>
          ) : (
            <>
              <IconButton label={`Edit ${item.name}`} onClick={onOpen}>
                <Pencil size={14} />
              </IconButton>
              <IconButton label={`Dismiss ${item.name}`} disabled={busy} onClick={() => onDecide("dismissed", "Dismissed")}>
                <X size={14} />
              </IconButton>
            </>
          )}
        </span>
      </Td>
    </tr>
  );
}

/** The page's address, or with `short` only its path: a list's pages are nearly always on one site. */
const pathOf = (url: string, short = false) => {
  try {
    const u = new URL(url);
    if (short && u.pathname !== "/") return u.pathname;
    return `${u.hostname.replace(/^www\./, "")}${u.pathname === "/" ? "" : u.pathname}`;
  } catch {
    return url;
  }
};
/** Only a web page opens; anything else is shown as text. */
function SourceLink({ url, short = false }: { url: string; short?: boolean }) {
  if (!/^https?:\/\//i.test(url)) return <span className="break-all">{url}</span>;
  return (
    <a href={url} target="_blank" rel="noreferrer" title={url} onClick={(e) => e.stopPropagation()} className="block max-w-full truncate underline decoration-line-strong underline-offset-2 hover:text-ink">
      {pathOf(url, short)}
    </a>
  );
}

const FORM = "business-item";
type Joined = { kind: LinkKind; item: string };
const same = (a: Joined, b: Joined) => a.kind === b.kind && a.item === b.item;

function ItemSheet({ item, items, links, onClose, onSave }: { item: BusinessItem; items: BusinessItem[]; links: BusinessLink[]; onClose: () => void; onSave: (name: string, summary: string, links: Joined[]) => Promise<unknown> }) {
  const [name, setName] = useState(item.name);
  const [summary, setSummary] = useState(item.summary);
  const [joined, setJoined] = useState<Joined[]>(() => linksOf(item, items, links).map((j) => ({ kind: j.kind, item: j.other.id })));
  const [busy, setBusy] = useState(false);
  const flip = (j: Joined) => setJoined(joined.some((x) => same(x, j)) ? joined.filter((x) => !same(x, j)) : [...joined, j]);
  const groups = linkKindsFor(item.kind).map((g) => ({ ...g, options: items.filter((i) => i.kind === g.other && i.status !== "dismissed") })).filter((g) => g.options.length);
  return (
    <Sheet
      title={KIND_WORD[item.kind]}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form={FORM} busy={busy} disabled={!name.trim()}>
            {item.status === "confirmed" ? "Save" : "Confirm"}
          </Button>
        </>
      }
    >
      <form
        id={FORM}
        className="flex flex-col gap-5 p-5"
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim() || busy) return;
          setBusy(true);
          void onSave(name.trim(), summary.trim(), joined).finally(() => setBusy(false));
        }}
      >
        <Field label="Name">
          <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={NAME_MAX} />
        </Field>
        <Field label="Description">
          <textarea value={summary} onChange={(e) => setSummary(e.target.value)} maxLength={SUMMARY_MAX} rows={3} className="w-full resize-y rounded-md bg-card px-3 py-2 text-[14px] text-ink shadow-input outline-none placeholder:text-faint focus-visible:outline-none" />
        </Field>
        {groups.map((g) => (
          <div key={g.kind} role="group" aria-label={KIND_WORDS[g.other]} className="flex flex-col gap-2">
            <FieldName>{KIND_WORDS[g.other]}</FieldName>
            {g.options.map((o) => (
              <Checkbox key={o.id} on={joined.some((x) => same(x, { kind: g.kind, item: o.id }))} onChange={() => flip({ kind: g.kind, item: o.id })}>
                {o.name}
              </Checkbox>
            ))}
          </div>
        ))}
        {item.source_url || item.quote ? (
          <div className="flex min-w-0 flex-col gap-1.5">
            <FieldName>Source</FieldName>
            {item.quote ? <p className="text-[13px] break-words text-body">“{item.quote}”</p> : null}
            {item.source_url ? (
              <span className="text-[13px] text-muted">
                <SourceLink url={item.source_url} />
              </span>
            ) : null}
          </div>
        ) : null}
      </form>
    </Sheet>
  );
}
