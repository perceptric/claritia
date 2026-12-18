"use client";

// Scheduling › Meeting types (docs/scheduling-simplify-plan.md Part B): a quiet table, one row a type, with its length
// and the forms that book it, its hosts, who takes it, where, and how many booked in the last 30 days. A Kind dropdown
// switches to links and polls (LinksPage), with a search and a Host filter beside it. A row opens its one editor, the
// panel on the right (/scheduling/types/<id>); New meeting type asks name, length and who, then opens the same panel
// (/scheduling/types/new). Your booking page opens from the header as a sheet (/scheduling/types/booking). Copy link is
// on each row; its menu holds sharing (embed, one-time link, suggest times, poll), on and off, Use in a form, duplicate
// and delete. With no types yet, the tool's first screen: Connect a calendar until one is connected, then Add your
// first meeting type.

import { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import type { Availability, Kind } from "@/lib/meetings/types";
import { Check, FormIcon, Globe, Link as LinkIcon, Plus, Search, X } from "../../Icons";
import { askConfirm } from "../Dialogs";
import { MoreMenu } from "../StatCards";
import { ToolIntro } from "../ToolIntro";
import { Badge, Button, Empty, ErrorNote, errorText, IconButton, Input, invalidate, Loading, must, Page, Td, Th, useQuery, type ViewProps } from "../ui";
import { bookedBy } from "./hosts";
import { LinkDialog } from "../meetings/LinkDialog";
import { ShareMeeting, type Pane as SharePane } from "./ShareMeeting";
import { AvatarStack, copyText, meetingsApi, Modal, ownZone, usePeople, useWorkspaceSlug } from "../meetings/parts";
import { PillFilters } from "../meetings/PillFilters";
import { slugify } from "../meetings/model";
import { Select } from "../Select";
import { BookingPage } from "./BookingPage";
import { LinksPage } from "./LinksPage";
import { TAB_X } from "./frame";
import { count, MEMBER } from "@/lib/words";
import { TYPE_COLS, useMeetingTypes, type TypeRow } from "../meetings/TypesList";
import { useLiveBody } from "../routing/screenParts";
import { lengthWords, PLACE_WORDS } from "./model";
import { newDraft, placeIcon, TypePanel, type HostStatus, type Named, type PanelData } from "./TypePanel";
import { KindTip } from "../meetings/KindTip";
import { ConnectCalendarButton, useCalendarAccounts } from "./ConnectCalendar";
import { bookingBase } from "@/lib/meetings/handles";
import { UserError, dbError } from "@/lib/errors";
import { toast } from "../Toaster";

/** What New meeting type asks: a name, a length and who takes it. */
export type Starter = { name: string; length: number; who: "me" | "team" };

/** A new meeting from the New dialog, opened in the panel to check and save. A team takes turns among everyone. */
export function starterDraft(s: Starter | null, me: string, team: string[]) {
  const base = newDraft(me, false);
  if (!s) return base;
  const settings = { ...base.settings, lengths: [s.length] };
  const named = { ...base, name: s.name, slug: slugify(s.name) || base.slug, settings };
  if (s.who === "team") return { ...named, kind: "round_robin" as Kind, owner_user_id: null, hosts: [...new Set([me, ...team])].map((user_id) => ({ user_id })) };
  return named;
}

const LENGTHS = [15, 30, 45, 60, 90];
const BOX = "h-9 w-full rounded-sm bg-card px-3.5 text-[13px] text-ink shadow-input";
type ShowKind = "types" | "links";

/** Who takes a meeting, in the table's words. */
const WHO: Record<Kind, string> = { one: "One host", round_robin: "Round robin", collective: "Everyone joins", group: "Group", owner_first: "Account owner first", double: "Paired round robin" };

/** Yours: types you own, and one-person types with no owner that you host. */
export const isMine = (t: Pick<TypeRow, "owner_user_id" | "kind" | "hosts">, me: string) => t.owner_user_id === me || (!t.owner_user_id && (t.kind === "one" || t.kind === "group") && t.hosts[0]?.user_id === me);

export function TypesPage(props: ViewProps & { open: string }) {
  const { sb, session, ws, navigate, open } = props;
  const me = session.user.id;
  const people = usePeople(sb, ws.id);
  const slug = useWorkspaceSlug(session, ws.id);
  const live = useLiveBody(sb, ws.id);
  const list = useMeetingTypes(sb, ws.id);
  const calendars = useCalendarAccounts({ sb, session, ws });
  // Hours, schedules, the last 30 days' bookings and who can host, for the rows' gray words and the panel.
  const extra = useQuery(`meeting_types:${ws.id}:page`, async () => {
    const monthAgo = new Date(Date.now() - 30 * 86_400_000).toISOString();
    const [hours, named, booked, cals, reps] = await Promise.all([
      sb.from("availability").select("user_id, tz, weekly, overrides").eq("workspace_id", ws.id),
      sb.from("availability_schedules").select("user_id, name, tz, weekly, overrides").eq("workspace_id", ws.id),
      sb.from("meetings").select("type_id").eq("workspace_id", ws.id).not("type_id", "is", null).neq("status", "canceled").gte("created_at", monthAgo).limit(5000),
      sb.from("calendar_accounts").select("user_id, provider, status").eq("workspace_id", ws.id),
      sb.from("router_reps").select("user_id, out_dates").eq("workspace_id", ws.id),
    ]);
    const status = new Map<string, HostStatus>();
    const at = (u: string) => status.get(u) ?? (status.set(u, { cal: false, out: [] }), status.get(u)!);
    for (const c of (cals.data ?? []) as { user_id: string; provider: string; status: string }[]) if (c.provider !== "zoom" && c.status === "ok") at(c.user_id).cal = true;
    for (const r of (reps.data ?? []) as { user_id: string; out_dates: { from: string; to: string }[] | null }[]) at(r.user_id).out = r.out_dates ?? [];
    if (booked.error) throw dbError(booked.error);
    const perType = new Map<string, number>();
    for (const r of (booked.data ?? []) as { type_id: string }[]) perType.set(r.type_id, (perType.get(r.type_id) ?? 0) + 1);
    return {
      hours: new Map(((must(hours) ?? []) as ({ user_id: string } & Availability)[]).map((h) => [h.user_id, h])),
      // Named schedules; a table missing before 066 reads as none.
      named: (named.data ?? []) as Named[],
      month: perType,
      status,
    };
  });
  // The forms that book each meeting on submission.
  const forms = useQuery(`meeting_types:${ws.id}:forms`, async () => (must(await sb.from("forms").select("id, name, status, meeting:draft->after->schedule->>meetingTypeId, routes:draft->after->schedule->routes").eq("workspace_id", ws.id).order("name")) ?? []) as { id: string; name: string; status: string; meeting: string | null; routes: { meet: string }[] | null }[]);
  const [useFor, setUseFor] = useState<string | null>(null);
  // A template picked from the empty page or the picker: the new panel opens already filled in.
  const [starter, setStarter] = useState<Starter | null>(null);
  const [picking, setPicking] = useState(false);
  const startWith = (s: Starter) => {
    setPicking(false);
    setStarter(s);
    navigate("scheduling", "types/new");
  };
  const data = { data: list.data && extra.data ? { ...extra.data, types: list.data } : null, error: list.error || extra.error };
  const [error, setError] = useState("");
  const [linkFor, setLinkFor] = useState<string | null>(null);
  // Share open for one type, on a pane (⋯ › Embed on a website opens the code).
  const [shareFor, setShareFor] = useState<string | null>(null);
  const [sharePane, setSharePane] = useState<SharePane>("link");
  const [copied, setCopied] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [f, setF] = useState<Record<string, string>>({});

  const types = data.data?.types;
  const row = open && open !== "new" ? (types?.find((t) => t.id === open) ?? null) : null;
  const [kind, setKind] = useState<ShowKind>(open === "links" ? "links" : "types");
  const kindPick = (
    <Select<ShowKind>
      ariaLabel="Kind"
      value={kind}
      onChange={(k) => (setKind(k), navigate("scheduling", k === "links" ? "types/links" : "types"))}
      className="h-8 rounded-sm bg-card px-3 text-[13px] text-ink shadow-input"
      options={[
        { value: "types", label: "Meeting types" },
        { value: "links", label: "Links and polls" },
      ]}
    />
  );
  // Your booking page, as a sheet over the page.
  // Drawn on document.body, so the sidebar and the page panel can't sit over it.
  const sheet = (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-card">
      <BookingPage {...props} back={{ label: "Meeting types", onClick: () => navigate("scheduling", "types") }} />
    </div>
  );
  const onBody = typeof document === "undefined" ? sheet : createPortal(sheet, document.body);
  const bookingSheet = open === "booking" ? onBody : null;

  const act = async (fn: () => Promise<unknown>) => {
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(errorText(e));
    }
  };
  const nameOf = (id: string) => people.data?.byId.get(id)?.name ?? "Former teammate";
  const queues = useMemo(() => live.data?.body.queues ?? [], [live.data]);
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  const typeUrl = (s: string) => (slug.data ? `${bookingBase(origin)}/book/${slug.data}/${s}` : "");
  // Copied from a menu that has closed: the toast says so.
  const flash = (id: string, words: string) => {
    setCopied(id);
    setTimeout(() => setCopied((c) => (c === id ? null : c)), 1600);
    toast(words);
  };
  const noCopy = () => toast({ text: "Couldn't copy. Try again.", tone: "error" });
  // The switch moves on click; it goes back, with the error, if the save fails.
  const setActive = (t: TypeRow, active: boolean) =>
    act(async () => {
      const { name, slug: s, kind: k, hosts, settings, secret, locked, owner_user_id } = t;
      await list.mutate(
        (rows) => rows.map((x) => (x.id === t.id ? { ...x, active } : x)),
        () => meetingsApi(session, ws.id, "types", { action: "save", id: t.id, type: { name, slug: s, kind: k, hosts, settings, secret, active, locked, owner_user_id } }),
      );
    });
  const remove = (t: TypeRow) =>
    act(async () => {
      if (!(await askConfirm(`Delete ${t.name}?`, { body: "Its booking link stops working. Booked meetings stay.", ok: "Delete", danger: true }))) return;
      if (open === t.id) navigate("scheduling", "types");
      await list.mutate(
        (rows) => rows.filter((x) => x.id !== t.id),
        () => meetingsApi(session, ws.id, "types", { action: "delete", id: t.id }),
      );
      invalidate("app_counts");
    });
  // A copy opens at once: it shows as the server names it, then the saved row replaces it.
  const duplicate = (t: TypeRow) =>
    act(async () => {
      const r = await meetingsApi<{ id: string }>(session, ws.id, "types", { action: "duplicate", id: t.id });
      list.set((rows) => [...rows.filter((x) => x.id !== r.id), { ...t, id: r.id, name: `${t.name} copy`.slice(0, 120), slug: `${t.slug}-copy`, owner_user_id: t.template_id ? me : t.owner_user_id }]);
      navigate("scheduling", `types/${r.id}`);
      const saved = must(await sb.from("meeting_types").select(TYPE_COLS).eq("id", r.id).maybeSingle()) as TypeRow | null;
      if (saved) list.set((rows) => rows.map((x) => (x.id === saved.id ? saved : x)));
    });
  // After the panel saves, only the types list is read again.
  // Made from a form's On Submission (?back=<form id>): once saved, back to that form where they left off.
  const [back] = useState(() => (typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("back")));
  const saved = () => {
    list.reload();
    invalidate("app_counts");
    if (back && open === "new") navigate("forms", back, "step=submit");
  };

  const panelData: PanelData | null =
    data.data && people.data
      ? { people: people.data.list, byId: people.data.byId, hours: data.data.hours, named: data.data.named, status: data.data.status, queues, wsSlug: slug.data ?? null }
      : null;
  const close = () => navigate("scheduling", "types");
  const panel =
    panelData && open === "new" ? (
      <TypePanel key={`new-${starter?.name ?? ""}`} {...props} row={null} start={starterDraft(starter, me, people.data?.list.map((p) => p.id) ?? [me])} data={panelData} onClose={close} onSaved={saved} />
    ) : panelData && row ? (
      <TypePanel key={row.id} {...props} row={row} start={newDraft(me, false)} data={panelData} onClose={close} onSaved={saved} onDuplicate={() => duplicate(row)} />
    ) : null;

  const newButton = (
    <Button onClick={() => setPicking(true)}>
      <Plus size={14} />
      New meeting type
    </Button>
  );
  const actions = (
    <>
      <Button variant="ghost" onClick={() => navigate("scheduling", "types/booking")}>
        <Globe size={14} />
        Your booking page
      </Button>
      {newButton}
    </>
  );
  const hasCalendar = (calendars.data ?? []).some((a) => a.provider !== "zoom" && a.status === "ok");
  const picker = picking ? <NewTypeDialog onStart={startWith} onClose={() => setPicking(false)} /> : null;
  if (kind === "links")
    return (
      <>
        {bookingSheet}
        <LinksPage {...props} kindPick={kindPick} />
      </>
    );
  if (types && !types.length)
    return (
      <Page title="Meeting types" flush>
        <div className="relative h-full min-h-0 overflow-y-auto">
          {!calendars.data ? (
            <Loading />
          ) : hasCalendar ? (
            <ToolIntro drawing="meetings" mini="people" title="Add your first meeting type" lead="Set how long it runs and who takes it." action={newButton} />
          ) : (
            <ToolIntro drawing="meetings" mini="people" title="No meeting types yet" lead="Connect a calendar to start offering meeting types." action={<ConnectCalendarButton session={props.session} ws={props.ws.id} />} />
          )}
          {picker}
          {panel}
          {bookingSheet}
        </div>
      </Page>
    );

  const q = query.trim().toLowerCase();
  const shown = (types ?? []).filter((t) => (!q || t.name.toLowerCase().includes(q)) && (!f.host || t.hosts.some((h) => h.user_id === f.host)));
  const hostOptions = (people.data?.list ?? []).map((p) => ({ value: p.id, label: p.id === me ? `${p.name} (you)` : p.name }));
  const menu = (t: TypeRow, url: string) => [
    url ? { label: "Share", run: () => (setSharePane("link"), setShareFor(t.id)) } : null,
    url ? { label: "Embed on a website", run: () => (setSharePane("site"), setShareFor(t.id)) } : null,
    url ? { label: "Open booking page", run: () => window.open(url, "_blank", "noopener") } : null,
    { label: "One-time link", run: () => setLinkFor(t.id) },
    { label: "Poll", run: () => navigate("scheduling", "types/links", "create=poll") },
    {
      label: "Suggest times by email",
      run: () =>
        void act(async () => {
          const r = await meetingsApi<{ text: string }>(session, ws.id, "times", { typeId: t.id, tz: ownZone() });
          if (!r.text) throw new UserError(`${t.name} has no free times in its window.`);
          if (await copyText(r.text)) flash(t.id, "Times copied");
          else noCopy();
        }),
    },
    { label: t.active ? "Turn off" : "Turn on", run: () => void setActive(t, !t.active) },
    { label: "Use in a form", run: () => setUseFor(t.id) },
    { label: "Duplicate", run: () => void duplicate(t) },
    { label: "Delete", danger: true, run: () => void remove(t) },
  ];

  return (
    <Page title="Meeting types" count={types?.length} actions={actions} flush>
      {picker}
      {bookingSheet}
      {useFor ? (
        <Modal title="Use in a form" onClose={() => setUseFor(null)}>
          <div className="flex flex-col">
            {(forms.data ?? []).length ? (
              (forms.data ?? []).map((f) => (
                <button key={f.id} type="button" onClick={() => navigate("forms", f.id, `open=submission&use=${useFor}`)} className="flex min-h-[44px] items-center gap-2.5 border-b border-line px-1 text-left text-ink last:border-b-0 hover:bg-hover">
                  <FormIcon size={14} />
                  <span className="min-w-0 flex-1 truncate">{f.name}</span>
                  {f.meeting === useFor ? <Badge>Uses it</Badge> : null}
                </button>
              ))
            ) : (
              <span className="text-muted">No forms yet</span>
            )}
          </div>
        </Modal>
      ) : null}
      {shareFor && slug.data && types?.some((t) => t.id === shareFor) ? (
        <ShareMeeting session={session} ws={ws} type={types.find((t) => t.id === shareFor)!} wsSlug={slug.data} start={sharePane} onClose={() => setShareFor(null)} onSingleUse={() => (setLinkFor(shareFor), setShareFor(null))} onEditPage={() => (setShareFor(null), navigate("scheduling", "types/booking"))} />
      ) : null}
      {linkFor ? <LinkDialog sb={sb} session={session} ws={ws} types={(types ?? []).map((t) => ({ ...t, lengths: t.settings.lengths }))} initialType={linkFor} onClose={() => setLinkFor(null)} /> : null}
      <div className="relative h-full min-h-0 overflow-hidden">
        <div className={`flex h-full flex-col overflow-y-auto transition-[padding] duration-[320ms] ease-out ${panel ? "md:pr-[480px] xl:pr-[560px]" : ""}`}>
          <div className={`flex min-h-12 shrink-0 flex-wrap items-center gap-2 border-b border-line ${TAB_X} py-2`}>
            {kindPick}
            <label className="relative flex w-full items-center sm:w-60">
              <Search size={14} className="pointer-events-none absolute left-2.5 text-faint" />
              <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search meeting types" aria-label="Search meeting types" className="h-8 pl-8 text-[13px]" />
            </label>
            <PillFilters values={f} onChange={setF} fields={[{ key: "host", label: "Host", options: hostOptions }]} />
          </div>
          {error || data.error || slug.error ? (
            <div className={`${TAB_X} pt-3`}>
              <ErrorNote message={error || data.error || slug.error} onRetry={!error && (data.error || slug.error) ? () => (list.reload(), extra.reload(), slug.reload()) : undefined} />
            </div>
          ) : null}
          {!data.data ? (
            <Loading />
          ) : !shown.length ? (
            <Empty drawing="nomatch" title="No matches" action={<Button variant="ghost" onClick={() => (setQuery(""), setF({}))}><X size={14} />Clear filters</Button>}>
              No meeting type fits these filters.
            </Empty>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] border-separate border-spacing-0">
                <thead>
                  <tr>
                    <Th>Meeting type</Th>
                    <Th>Hosts</Th>
                    <Th>Who takes it</Th>
                    <Th>Where</Th>
                    <Th className="text-right">Booked, 30 days</Th>
                    <Th className="w-[88px]">
                      <span className="sr-only">Actions</span>
                    </Th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((t) => {
                    const url = typeUrl(t.slug);
                    const used = bookedBy(live.data?.body, t.id);
                    const usedBy = (forms.data ?? []).filter((x) => x.meeting === t.id || (x.routes ?? []).some((r) => r.meet === t.id));
                    const dyn = t.settings.dynamic;
                    const sel = open === t.id;
                    const booked = data.data!.month.get(t.id) ?? 0;
                    return (
                      <tr key={t.id} onClick={() => navigate("scheduling", `types/${t.id}`)} aria-selected={sel} className={`cursor-pointer transition-colors duration-[120ms] ${sel ? "bg-hover" : "hover:bg-hover"}`}>
                        <Td className="!h-14 !whitespace-normal">
                          <span className="flex min-w-0 flex-col py-1.5">
                            <span className="flex flex-wrap items-center gap-1.5">
                              <button type="button" onClick={(e) => (e.stopPropagation(), navigate("scheduling", `types/${t.id}`))} className={`text-left font-medium [overflow-wrap:anywhere] ${t.active ? "text-ink" : "text-muted"}`}>
                                {t.name}
                              </button>
                              {!t.active ? <Badge>Off</Badge> : null}
                              {t.secret ? <Badge>Secret</Badge> : null}
                            </span>
                            <span className="flex flex-wrap items-center gap-x-1.5 text-[12.5px] text-muted">
                              {lengthWords(t.settings.lengths)}
                              {usedBy.map((x) => (
                                <button key={x.id} type="button" title={`Open ${x.name}`} onClick={(e) => (e.stopPropagation(), navigate("forms", x.id, "open=submission"))} className="inline-flex items-center gap-1 rounded-sm hover:text-ink">
                                  <FormIcon size={11} />
                                  {x.name}
                                </button>
                              ))}
                              {used.length ? <span title={used.join(", ")}>{count(used.length, "rule")}</span> : null}
                            </span>
                          </span>
                        </Td>
                        <Td>
                          <span title={dyn ? `${count(t.hosts.length, MEMBER)}, ${count(dyn.rules.length, "rule")}` : t.hosts.map((h) => nameOf(h.user_id)).join(", ")} className="inline-flex">
                            <AvatarStack ids={t.hosts.map((h) => h.user_id)} people={people.data?.byId} max={4} size={22} />
                          </span>
                        </Td>
                        <Td>
                          <KindTip kind={dyn ? "dynamic" : "individual"}>
                            <Badge tone={dyn ? "violet" : "gray"}>{dyn ? "Dynamic" : WHO[t.kind]}</Badge>
                          </KindTip>
                        </Td>
                        <Td className="text-muted">
                          <span className="inline-flex items-center gap-2">
                            {placeIcon(t.settings.location.kind, 16)}
                            {PLACE_WORDS[t.settings.location.kind]}
                          </span>
                        </Td>
                        <Td className="text-right tabular-nums">{booked}</Td>
                        <Td>
                          <span onClick={(e) => e.stopPropagation()} className="flex items-center justify-end">
                            {url ? (
                              <IconButton label={copied === t.id ? "Copied" : "Copy link"} onClick={() => void copyText(url).then((ok) => (ok ? flash(t.id, "Link copied") : noCopy()))}>
                                {copied === t.id ? <Check size={14} /> : <LinkIcon size={14} />}
                              </IconButton>
                            ) : null}
                            <MoreMenu items={menu(t, url)} />
                          </span>
                        </Td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
        {panel}
      </div>
    </Page>
  );
}

/** New meeting type: a name, a length and who takes it; the panel opens with the rest. */
function NewTypeDialog({ onStart, onClose }: { onStart: (s: Starter) => void; onClose: () => void }) {
  const [name, setName] = useState("");
  const [length, setLength] = useState(30);
  const [who, setWho] = useState<Starter["who"]>("me");
  const go = () => name.trim() && onStart({ name: name.trim(), length, who });
  return (
    <Modal
      title="New meeting type"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={go} disabled={!name.trim()}>
            <Plus size={14} />
            Create
          </Button>
        </>
      }
    >
      <form className="flex flex-col gap-4" onSubmit={(e) => (e.preventDefault(), go())}>
        <label className="flex flex-col gap-1.5">
          <span className="text-[13px] font-medium text-ink">Name</span>
          <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Intro call" aria-label="Name" />
        </label>
        <span className="flex flex-col gap-1.5">
          <span className="text-[13px] font-medium text-ink">Length</span>
          <Select<number> ariaLabel="Length" value={length} onChange={setLength} className={BOX} options={LENGTHS.map((m) => ({ value: m, label: lengthWords([m]) }))} />
        </span>
        <span className="flex flex-col gap-1.5">
          <span className="text-[13px] font-medium text-ink">Who takes it</span>
          <Select<Starter["who"]>
            ariaLabel="Who takes it"
            value={who}
            onChange={setWho}
            className={BOX}
            options={[
              { value: "me", label: "Just me" },
              { value: "team", label: "My team, taking turns" },
            ]}
          />
        </span>
      </form>
    </Modal>
  );
}
