"use client";

// Landing pages, the list (docs/redesign-plan.md R2, docs/landing-sites-plan.md section 4): a table of pages with All,
// Live and Drafts tabs and a search, each page with Draft or Live, where it's live, its visits, sign-ups and rate, and
// when it last changed. The header shows the workspace's domain with its state (or Connect domain), which opens
// Publishing at the custom domain, beside New page. New page asks what the page is for and Tia writes the first version. Before there are
// pages, the first screen says how they're published, once.

import { useMemo, useState } from "react";
import { ExternalLink, Plus, Search } from "../../Icons";
import { AiMark } from "../Ai";
import { askConfirm, askText } from "../Dialogs";
import { MoreMenu } from "../StatCards";
import { toast } from "../Toaster";
import { Badge, Button, Empty, ErrorNote, errorText, Input, invalidate, Loading, Page, Tabs, Td, Th, useQuery, type ViewProps } from "../ui";
import { appHost, deletePage, fetchPages, listKey, writePage, type PageRow } from "./data";
import { PagesStart, type SitesCard } from "./PagesStart";
import { DomainChip, WhereMark } from "./SiteParts";
import { fetchLinkDomain, linkDomainKey } from "./sitesApi";
import { liveOn } from "@/lib/pages/siteWords";

type Filter = "all" | "live" | "draft";

const n = (v: number) => v.toLocaleString("en-US");
const PERCENT = 100;
/** How long the header's domain state is good for before it is fetched again. */
const DOMAIN_STALE_MS = 60_000;
const rate = (p: PageRow) => (p.visits ? `${((p.signups / p.visits) * PERCENT).toFixed(1)}%` : "");
const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });

function useNewPage({ session, ws, navigate }: ViewProps) {
  const [busy, setBusy] = useState(false);
  const create = async () => {
    const about = (await askText("What's this page for?", { picture: "page", placeholder: "A free first class at our yoga studio", ok: "Write it" }))?.trim();
    if (!about) return;
    setBusy(true);
    try {
      const page = await writePage(session, ws.id, about);
      invalidate("landing_pages");
      navigate("pages", page.id);
    } catch (e) {
      toast({ text: errorText(e), tone: "error" });
    } finally {
      setBusy(false);
    }
  };
  const button = (
    <Button onClick={() => void create()} busy={busy}>
      {busy ? (
        <>
          <AiMark size={14} working /> Tia is writing
        </>
      ) : (
        <>
          <Plus size={14} /> New page
        </>
      )}
    </Button>
  );
  return button;
}

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast("Link copied");
  } catch (e) {
    toast({ text: errorText(e), tone: "error" });
  }
}

function Row({ p, open, onDelete }: { p: PageRow; open: () => void; onDelete: () => void }) {
  const live = p.status === "live";
  const where = liveOn(p, appHost());
  const address = where.href;
  const unseen = !live && !p.visits;
  return (
    <tr onClick={open} className="cursor-pointer hover:bg-hover">
      <Td className="whitespace-normal">
        <button type="button" className="flex min-w-0 flex-col rounded-sm text-left focus-visible:shadow-focus focus-visible:outline-none">
          <span className="font-medium break-words text-ink">{p.name}</span>
        </button>
      </Td>
      <Td>
        <Badge tone={live ? "green" : "gray"} dot>
          {live ? "Live" : "Draft"}
        </Badge>
      </Td>
      <Td>
        <span className="flex max-w-[360px] min-w-0 items-center gap-1.5">
          <WhereMark icon={where.icon} />
          <span className="min-w-0 truncate text-muted" title={where.full || undefined}>
            {where.text}
          </span>
        </span>
      </Td>
      <Td className="text-right tabular-nums">{unseen ? <span className="text-faint">None yet</span> : n(p.visits)}</Td>
      <Td className="text-right tabular-nums">{unseen ? "" : n(p.signups)}</Td>
      <Td className="text-right tabular-nums">{rate(p)}</Td>
      <Td className="text-muted tabular-nums">{day(p.updated_at)}</Td>
      <Td className="w-[88px]">
        <span onClick={(e) => e.stopPropagation()} className="flex items-center justify-end gap-0.5">
          {live ? (
            <a href={address} target="_blank" rel="noopener noreferrer" aria-label="Open the page" title="Open the page" className="inline-flex size-8 shrink-0 items-center justify-center rounded-full text-muted hover:bg-hover hover:text-ink focus-visible:shadow-focus focus-visible:outline-none">
              <ExternalLink size={14} />
            </a>
          ) : null}
          <MoreMenu
            items={[
              { label: "Edit", run: open },
              live ? { label: "Copy link", run: () => void copy(address) } : null,
              { label: "Delete", danger: true, run: onDelete },
            ]}
          />
        </span>
      </Td>
    </tr>
  );
}

/** The header's domain chip, once the link domain has answered (none on an error: New page stays). */
function useDomainChip({ session, ws, navigate }: ViewProps) {
  const d = useQuery(linkDomainKey(ws.id), () => fetchLinkDomain(session, ws.id), { staleMs: DOMAIN_STALE_MS });
  if (!d.data) return null;
  const domain = d.data.domain;
  return <DomainChip hostname={domain?.hostname ?? null} status={domain?.status ?? ""} onOpen={() => navigate("pages", "sites", "card=domain")} />;
}

export function PagesList(props: ViewProps) {
  const { sb, session, ws, navigate } = props;
  const q = useQuery(listKey(ws.id), () => fetchPages(sb, ws.id));
  const action = useNewPage(props);
  const chip = useDomainChip(props);
  const openSites = (card: SitesCard) => navigate("pages", "sites", `card=${card}`);
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const pages = useMemo(() => q.data ?? [], [q.data]);
  const rows = useMemo(() => {
    const words = query.trim().toLowerCase();
    return pages.filter((p) => (filter === "all" || p.status === filter) && (!words || p.name.toLowerCase().includes(words) || p.slug.includes(words)));
  }, [pages, filter, query]);

  const remove = async (p: PageRow) => {
    const ok = await askConfirm(`Delete ${p.name}?`, { body: "The page and its numbers go away, and its address stops working.", ok: "Delete", danger: true });
    if (!ok) return;
    try {
      await q.mutate((ps) => ps.filter((x) => x.id !== p.id), () => deletePage(session, ws.id, p.id));
    } catch (e) {
      toast({ text: errorText(e), tone: "error" });
    }
  };

  if (q.error && !q.data)
    return (
      <Page title="Landing pages">
        <ErrorNote message={q.error} onRetry={q.reload} />
      </Page>
    );
  if (!q.loaded && !q.data)
    return (
      <Page title="Landing pages">
        <Loading />
      </Page>
    );
  if (pages.length === 0)
    return (
      <Page title="Landing pages">
        <PagesStart action={action} onWay={openSites} />
      </Page>
    );
  const live = pages.filter((p) => p.status === "live").length;
  return (
    <Page
      title="Landing pages"
      count={pages.length}
      actions={
        <>
          {chip}
          {action}
        </>
      }
      flush
    >
      <div className="flex min-w-0 flex-wrap items-center gap-2 border-b border-line px-4 py-2">
        <Tabs<Filter>
          inline
          value={filter}
          onChange={setFilter}
          tabs={[
            { value: "all", label: "All", count: pages.length },
            { value: "live", label: "Live", count: live },
            { value: "draft", label: "Drafts", count: pages.length - live },
          ]}
        />
        <label className="relative ml-auto flex w-full items-center sm:w-60">
          <Search size={14} className="pointer-events-none absolute left-3 text-faint" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search pages" aria-label="Search pages" className="h-8 pl-8" />
        </label>
      </div>
      {rows.length ? (
        <div className="min-w-0 overflow-x-auto">
          <table aria-label="Landing pages" className="w-full min-w-[880px] border-separate border-spacing-0">
            <thead>
              <tr>
                <Th>Page</Th>
                <Th>Status</Th>
                <Th>Live on</Th>
                <Th className="text-right">Visits</Th>
                <Th className="text-right">Sign-ups</Th>
                <Th className="text-right">Rate</Th>
                <Th>Changed</Th>
                <Th className="w-[88px]">
                  <span className="sr-only">Actions</span>
                </Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => (
                <Row key={p.id} p={p} open={() => navigate("pages", p.id)} onDelete={() => void remove(p)} />
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty
          drawing="nomatch"
          title="No matches"
          action={
            <Button
              variant="ghost"
              onClick={() => {
                setFilter("all");
                setQuery("");
              }}
            >
              Clear filters
            </Button>
          }
        />
      )}
    </Page>
  );
}
