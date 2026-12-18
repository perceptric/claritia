"use client";

// Scheduling › Meeting types with Kind set to Links and polls (docs/scheduling-simplify-plan.md): a table of every single-use link,
// one-off meeting and poll, with All, Open, Links and Polls tabs and a search. Each row shows its kind, its state
// (Waiting, Voting, Booked, Closed, Expired), where it stands, who made it and when, Share, and for polls the votes per
// time with Book this time. ?create=single_use|one_off|poll opens the new-link dialog (from the Create menu).

import { Fragment, useEffect, useMemo, useState } from "react";
import { BarChart, Check, ChevronDown, Plus, Search } from "../../Icons";
import { askConfirm } from "../Dialogs";
import { Popover } from "../FilterBar";
import { MoreMenu } from "../StatCards";
import { ToolIntro } from "../ToolIntro";
import { Badge, Button, Empty, ErrorNote, errorText, Input, Loading, must, Page, postJson, Td, Th, useQuery, type ViewProps } from "../ui";
import { useMeetingTypes } from "../meetings/TypesList";
import { LinkDialog } from "../meetings/LinkDialog";
import { PersonAvatar, usePeople } from "../meetings/parts";
import { ShareMenu } from "../meetings/Share";
import { Select } from "../Select";
import { LINK_KIND, LINK_STATE, linkState, type LinkRow, type LinkState } from "./model";

type Filter = "all" | "open" | "links" | "polls";
type Kind = LinkRow["kind"];
type Vote = { email: string; name: string | null; picks: string[] };

const FILTERS: { value: Filter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "open", label: "Open" },
  { value: "links", label: "Links" },
  { value: "polls", label: "Polls" },
];

const KIND_SHORT: Record<Kind, string> = { single_use: "Link", one_off: "Meeting", poll: "Poll" };

function fits(l: LinkRow, f: Filter): boolean {
  if (f === "open") return ["waiting", "voting"].includes(linkState(l));
  if (f === "links") return l.kind !== "poll";
  if (f === "polls") return l.kind === "poll";
  return true;
}

const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** The line under a link's name: what it is, or how many times it offers and how many voted. */
function subLine(l: LinkRow, votes: number): string {
  if (l.kind === "single_use") return "One-time link";
  const times = plural(l.offered.length, "time offered", "times offered");
  return l.kind === "poll" ? `${times}, ${plural(votes, "vote", "votes")}` : times;
}

/** Where a link stands, in a few words: not used yet, when a poll closes, when it was booked or ended. */
function standing(l: LinkRow, s: LinkState): string {
  if (s === "booked") return l.used_at ? `Booked ${day(l.used_at)}` : "Booked";
  if (s === "closed") return l.closed_at ? `Closed ${day(l.closed_at)}` : "Closed";
  if (s === "expired") return l.expires_at && Date.parse(l.expires_at) <= Date.now() ? `Ended ${day(l.expires_at)}` : "Ended";
  if (l.expires_at) return `${s === "voting" ? "Closes" : "Open until"} ${day(l.expires_at)}`;
  return s === "voting" ? "No time picked yet" : "Not used yet";
}

const createKind = (): Kind | null => {
  if (typeof window === "undefined") return null;
  const k = new URLSearchParams(window.location.search).get("create");
  return k === "single_use" || k === "one_off" || k === "poll" ? k : null;
};

/** `kindPick` is Meeting types' Kind dropdown: links and polls show on that page (docs/scheduling-simplify-plan.md). */
export function LinksPage(props: ViewProps & { kindPick?: React.ReactNode }) {
  const { sb, session, ws, role } = props;
  const me = session.user.id;
  const people = usePeople(sb, ws.id);
  // The links with their own poll votes (one query; votes only for these links).
  const links = useQuery(`meeting_links:${ws.id}`, async () =>
    (must(
      await sb
        .from("meeting_links")
        .select("id, kind, type_id, owner_user_id, title, offered, length_min, used_at, meeting_id, closed_at, expires_at, created_at, votes:poll_votes(email, name, picks)")
        .eq("workspace_id", ws.id)
        .order("created_at", { ascending: false })
        .limit(500),
    ) ?? []) as (LinkRow & { votes: Vote[] })[],
  );
  const typeRows = useMeetingTypes(sb, ws.id);
  const types = useMemo(() => (typeRows.data ? [...typeRows.data].sort((a, b) => a.name.localeCompare(b.name)).map((t) => ({ ...t, lengths: t.settings.lengths })) : null), [typeRows.data]);
  const data = { data: links.data && types ? { links: links.data, types } : null, error: links.error || typeRows.error, reload: links.reload };
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [making, setMaking] = useState<Kind | null>(createKind);
  const [open, setOpen] = useState<string | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (createKind()) history.replaceState(null, "", window.location.pathname);
  }, []);

  const act = async (fn: () => Promise<unknown>) => {
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(errorText(e));
    }
  };
  const call = (action: string, id: string) => postJson<{ url?: string }>(session, "/api/book/links", { workspaceId: ws.id, action, id });
  const typeName = useMemo(() => new Map((data.data?.types ?? []).map((t) => [t.id, t.name])), [data.data]);
  const all = useMemo(() => data.data?.links ?? [], [data.data]);
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return all.filter((l) => {
      if (!fits(l, filter)) return false;
      const name = (l.title || (l.type_id ? typeName.get(l.type_id) : "") || "").toLowerCase();
      return !q || name.includes(q);
    });
  }, [all, filter, query, typeName]);

  // One primary button: New link, with what to make.
  const newButton = <NewMenu onPick={setMaking} />;
  const dialog = making ? (
    <LinkDialog
      sb={sb}
      session={session}
      ws={ws}
      types={data.data?.types ?? []}
      initialKind={making}
      onClose={() => {
        setMaking(null);
        data.reload();
      }}
    />
  ) : null;

  if (data.data && !data.data.links.length)
    return (
      <Page title="Meeting types">
        {dialog}
        {props.kindPick ? <div className="flex min-h-12 items-center border-b border-line px-4 py-2">{props.kindPick}</div> : null}
        <ToolIntro
          drawing="links"
          title="Make a link or a poll"
          lead="Send a one-time link, or let a group vote on a time."
          action={
            <>
              {newButton}
              <Button variant="ghost" onClick={() => setMaking("poll")}>
                <BarChart size={14} />
                New poll
              </Button>
            </>
          }
        />
      </Page>
    );

  const count = (f: Filter) => all.filter((l) => fits(l, f)).length;
  return (
    <Page title="Meeting types" count={data.data ? all.length : undefined} actions={newButton} flush>
      {dialog}
      <div className="flex min-w-0 flex-wrap items-center gap-2 border-b border-line px-4 py-2">
        {props.kindPick}
        <Select<Filter>
          ariaLabel="Show"
          value={filter}
          onChange={setFilter}
          className="h-8 rounded-sm bg-card px-3 text-[13px] text-ink shadow-input"
          options={FILTERS.map((f) => ({ value: f.value, label: f.label, hint: data.data ? String(count(f.value)) : undefined }))}
        />
        <label className="relative ml-auto flex w-full items-center sm:w-60">
          <Search size={14} className="pointer-events-none absolute left-3 text-faint" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search" aria-label="Search links and polls" className="h-8 pl-8" />
        </label>
      </div>
      {error || data.error ? (
        <div className="px-4 pt-3">
          <ErrorNote message={error || data.error} onRetry={!error && data.error ? () => (links.reload(), typeRows.reload()) : undefined} />
        </div>
      ) : null}
      {!data.data ? (
        <Loading />
      ) : !rows.length ? (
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
      ) : (
        <div className="min-w-0 overflow-x-auto">
          <table aria-label="Links and polls" className="w-full min-w-[760px] border-separate border-spacing-0">
            <thead>
              <tr>
                <Th>Name</Th>
                <Th>Kind</Th>
                <Th>Status</Th>
                <Th>Where it stands</Th>
                <Th>Made</Th>
                <Th className="w-[88px]">
                  <span className="sr-only">Actions</span>
                </Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((l) => {
                const s = linkState(l);
                const st = LINK_STATE[s];
                const votes = (l as LinkRow & { votes?: Vote[] }).votes ?? [];
                const owner = people.data?.byId.get(l.owner_user_id);
                const host = owner?.name ?? "Former teammate";
                const mine = l.owner_user_id === me || role === "owner";
                const name = l.title || (l.type_id ? typeName.get(l.type_id) : null) || LINK_KIND[l.kind];
                const live = s === "waiting" || s === "voting";
                const expands = l.kind !== "single_use";
                const isOpen = open === l.id;
                return (
                  <Fragment key={l.id}>
                    <tr aria-expanded={expands ? isOpen : undefined} onClick={() => expands && setOpen(isOpen ? null : l.id)} className={`${expands ? "cursor-pointer" : ""} ${isOpen ? "bg-hover" : "hover:bg-hover"}`}>
                      <Td className="whitespace-normal">
                        <span className="flex min-w-0 items-center gap-2">
                          <span className="flex min-w-0 flex-col">
                            <span className="font-medium break-words text-ink">{name}</span>
                            <span className="text-muted">{subLine(l, votes.length)}</span>
                          </span>
                          {expands ? <ChevronDown size={12} className={`shrink-0 text-faint transition-transform duration-[140ms] ${isOpen ? "rotate-180" : ""}`} /> : null}
                        </span>
                      </Td>
                      <Td>
                        <Badge>{KIND_SHORT[l.kind]}</Badge>
                      </Td>
                      <Td>
                        <Badge tone={st.tone} dot>
                          {st.label}
                        </Badge>
                      </Td>
                      <Td className="text-muted">{standing(l, s)}</Td>
                      <Td className="text-muted tabular-nums">
                        <span className="flex items-center gap-2" title={host}>
                          <PersonAvatar person={owner} label={host} size={20} />
                          {day(l.created_at)}
                        </span>
                      </Td>
                      <Td>
                        <span onClick={(e) => e.stopPropagation()} className="flex items-center justify-end gap-0.5">
                          {live ? <ShareMenu name={name} get={async () => (await call("url", l.id)).url ?? ""} onError={setError} /> : null}
                          {mine ? (
                            <MoreMenu
                              items={[
                                live ? { label: "Close", run: () => void act(() => links.mutate((ls) => ls.map((x) => (x.id === l.id ? { ...x, closed_at: new Date().toISOString() } : x)), () => call("close", l.id))) } : null,
                                {
                                  label: "Delete",
                                  danger: true,
                                  run: () =>
                                    void act(async () => {
                                      if (!(await askConfirm(`Delete this ${LINK_KIND[l.kind].toLowerCase()}?`, { body: s === "booked" ? "The meeting it booked stays." : undefined, ok: "Delete", danger: true }))) return;
                                      await links.mutate((ls) => ls.filter((x) => x.id !== l.id), () => call("delete", l.id));
                                    }),
                                },
                              ]}
                            />
                          ) : null}
                        </span>
                      </Td>
                    </tr>
                    {isOpen && expands ? (
                      <tr>
                        <td colSpan={6} className="border-b border-line-light bg-paper p-0">
                          {l.kind === "poll" ? (
                            <PollGrid
                              link={l}
                              votes={votes}
                              canBook={s === "voting" && mine}
                              onBook={(start) =>
                                act(async () => {
                                  if (!(await askConfirm(`Book ${new Date(start).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}?`, { body: "Everyone who voted gets the invite.", ok: "Book" }))) return;
                                  await postJson(session, "/api/book/polls", { workspaceId: ws.id, linkId: l.id, start });
                                  data.reload();
                                })
                              }
                            />
                          ) : (
                            <Times link={l} />
                          )}
                        </td>
                      </tr>
                    ) : null}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Page>
  );
}

/** New link, with a menu of what to make: a single-use link, a one-off meeting or a poll. */
function NewMenu({ onPick }: { onPick: (k: Kind) => void }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  return (
    <>
      <Button aria-haspopup="menu" aria-expanded={!!anchor} onClick={(e) => setAnchor(anchor ? null : e.currentTarget)}>
        <Plus size={14} />
        New link
      </Button>
      {anchor ? (
        <Popover anchor={anchor} onClose={() => setAnchor(null)} width={200}>
          <div role="menu" className="flex flex-col p-1">
            {(["single_use", "one_off", "poll"] as Kind[]).map((k) => (
              <button key={k} type="button" role="menuitem" onClick={() => (setAnchor(null), onPick(k))} className="flex h-8 items-center rounded-md px-2.5 text-left text-[13px] text-ink hover:bg-hover">
                {LINK_KIND[k]}
              </button>
            ))}
          </div>
        </Popover>
      ) : null}
    </>
  );
}

/** A one-off meeting's offered times. */
function Times({ link }: { link: LinkRow }) {
  return (
    <ul className="anim-rise-sm flex flex-wrap gap-2 px-4 py-3">
      {link.offered.map((o) => (
        <li key={o.start} className="rounded-sm bg-card shadow-chip px-3 py-1 text-[12.5px] text-ink tabular-nums">
          {new Date(o.start).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
        </li>
      ))}
    </ul>
  );
}

/**
 * A poll's results: a row a voter, a column a time, a shaded cell for each yes. The time with the most votes is
 * marked, and Book this time sits under it (and under every time, for the owner).
 */
export function PollGrid({ link, votes, canBook, onBook }: { link: LinkRow; votes: Vote[]; canBook: boolean; onBook: (start: string) => void | Promise<unknown> }) {
  // The time being booked, for its button's spinner.
  const [going, setGoing] = useState("");
  const tally = link.offered.map((o) => votes.filter((v) => v.picks.includes(o.start)).length);
  const max = Math.max(0, ...tally);
  return (
    <div className="anim-rise-sm overflow-x-auto px-4 py-3">
      <table className="border-separate border-spacing-1 text-[12.5px]">
        <thead>
          <tr>
            <th className="w-40" />
            {link.offered.map((o, i) => (
              <th key={o.start} className={`min-w-[96px] rounded-md px-2 py-1.5 text-center font-medium tabular-nums ${tally[i] === max && max > 0 ? "bg-signal-soft text-signal-text" : "text-ink"}`}>
                <span className="block text-[11px] font-normal text-muted">{new Date(o.start).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}</span>
                {new Date(o.start).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {votes.length ? (
            votes.map((v) => (
              <tr key={v.email}>
                <td className="truncate pr-2 text-ink">{v.name || v.email}</td>
                {link.offered.map((o) => {
                  const yes = v.picks.includes(o.start);
                  return (
                    <td key={o.start} aria-label={yes ? "Yes" : "No"} className={`h-7 rounded-md text-center ${yes ? "bg-signal-line text-signal-text" : "bg-paper-deep"}`}>
                      {yes ? <Check size={12} className="inline" /> : null}
                    </td>
                  );
                })}
              </tr>
            ))
          ) : (
            <tr>
              <td colSpan={link.offered.length + 1} className="py-2 text-muted">
                No votes yet
              </td>
            </tr>
          )}
          <tr>
            <td className="pt-1 text-muted">Votes</td>
            {link.offered.map((o, i) => (
              <td key={o.start} className="pt-1 text-center font-semibold text-ink tabular-nums">
                {tally[i]}
              </td>
            ))}
          </tr>
          {canBook ? (
            <tr>
              <td />
              {link.offered.map((o, i) => (
                <td key={o.start} className="pt-1 text-center">
                  <Button
                    size="sm"
                    variant={tally[i] === max && max > 0 ? "primary" : "ghost"}
                    busy={going === o.start}
                    disabled={!!going}
                    onClick={async () => {
                      setGoing(o.start);
                      try {
                        await onBook(o.start);
                      } finally {
                        setGoing("");
                      }
                    }}
                  >
                    Book this time
                  </Button>
                </td>
              ))}
            </tr>
          ) : null}
        </tbody>
      </table>
    </div>
  );
}
