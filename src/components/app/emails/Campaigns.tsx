"use client";

// Email › Campaigns (docs/redesign-plan.md R2): one-off emails in a quiet table, with tabs for All, Drafts, Scheduled
// and Sent, and a search. Each row shows the campaign and its subject, its state, who it went to, when, how many
// people, and the open and click rates. Groups (each a card that opens its canvas) stay one click away, remembered on
// this computer (docs/email-canvas-b5.md section 6.1). A row opens the campaign: a draft on its group's canvas, a sent
// one on its results. Workflow emails live in Workflows.

import { useState } from "react";
import { newBlock, newSection, readEmailDoc, type EmailDoc } from "@/lib/design/email/doc";
import { FolderPlus, Plus } from "../../Icons";
import { askConfirm, askText } from "../Dialogs";
import { MoreMenu } from "../StatCards";
import { ToolIntro } from "../ToolIntro";
import { GroupCards } from "./canvas/GroupCards";
import { dayWords, ListBar, PickedBar, SearchBox } from "./ListBar";
import { Badge, Button, Checkbox, Empty, ErrorNote, errorText, IconButton, invalidate, Loading, must, Page, Segmented, Tabs, Td, Th, useQuery, type Tone, type ViewProps } from "../ui";
import { dbError } from "@/lib/errors";

export type Campaign = { id: string; name: string; subject: string; status: string; updated_at: string; first_sent: string | null; recipients: number; sent: number; delivered: number; clicked: number; unsubscribed: number; bounced: number; complained: number; send_at: string | null; waiting: number; opened: number; meetings: number; forms: number; ab?: { pick_at?: string; winner?: string; by?: string } | null };
export const CAMPAIGN_TONE: Record<string, Tone> = { sent: "green", sending: "sky", testing: "sky", scheduled: "violet", paused: "amber", draft: "gray" };
export const CAMPAIGN_LABEL: Record<string, string> = { sent: "Sent", sending: "Sending", testing: "Testing", scheduled: "Scheduled", paused: "Paused", draft: "Draft" };

type Tab = "all" | "drafts" | "scheduled" | "sent";
const IN_TAB: Record<Tab, (s: string) => boolean> = {
  all: () => true,
  drafts: (s) => s === "draft",
  scheduled: (s) => s === "scheduled",
  sent: (s) => s === "sent" || s === "sending" || s === "testing" || s === "paused",
};
type Audience = { lists?: string[]; everyone?: boolean; rule?: object | null } | null;
type Placed = Record<string, { audience: Audience }>;

const n = (x: number) => x.toLocaleString("en-US");
const PER_MILLE = 1000;
const TENTHS = 10;
const pct = (part: number, whole: number) => (whole ? `${Math.round((part / whole) * PER_MILLE) / TENTHS}%` : "");

/** A new email: only the footer, so Tia can start it from any template without asking first. */
export const blankDoc = (): EmailDoc => ({ ...readEmailDoc({}), sections: [newSection([newBlock("footer")])] });

/** email_campaigns answers this many when it isn't told how many. */
const PAGE = 200;
const VIEW_KEY = "claritia:campaigns-view";

export function Campaigns({ sb, session, ws, navigate }: ViewProps) {
  // The newest 200 under the key the other screens share; Show more reads 200 more.
  const [limit, setLimit] = useState(PAGE);
  const list = useQuery(limit === PAGE ? `email_campaigns:${ws.id}` : `email_campaigns:${ws.id}:${limit}`, async () => (must(await sb.rpc("email_campaigns", limit === PAGE ? { p_ws: ws.id } : { p_ws: ws.id, p_limit: limit })) ?? []) as Campaign[]);
  // Who each campaign went to (emails.audience, frozen when it was sent) and the lists' names.
  const placed = useQuery(`email_audiences:${ws.id}`, async () => {
    const rows = (must(await sb.from("emails").select("id, audience").eq("workspace_id", ws.id).eq("kind", "broadcast").neq("status", "archived")) ?? []) as { id: string; audience: Audience }[];
    return Object.fromEntries(rows.map((r) => [r.id, { audience: r.audience }])) as Placed;
  });
  const lists = useQuery(`lists:${ws.id}`, async () => (must(await sb.rpc("lists_overview", { p_ws: ws.id })) ?? []) as { id: string; name: string; members: number }[]);
  // Groups (cards) or List (every campaign), remembered on this computer.
  const [view, setViewRaw] = useState<"groups" | "list">(() => {
    try {
      return typeof window !== "undefined" && window.localStorage.getItem(VIEW_KEY) === "groups" ? "groups" : "list";
    } catch {
      return "list";
    }
  });
  const setView = (v: "groups" | "list") => {
    setViewRaw(v);
    try {
      window.localStorage.setItem(VIEW_KEY, v);
    } catch {
      /* private window: just not remembered */
    }
  };
  const [tab, setTab] = useState<Tab>("all");
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const create = async () => {
    setBusy(true);
    setError("");
    try {
      const id = must(await sb.rpc("email_draft_save", { p_ws: ws.id, p_id: null, p_name: "Untitled email", p_subject: "", p_preheader: "", p_doc: blankDoc() })) as string;
      invalidate(`email_campaigns:${ws.id}`);
      navigate("emails", `campaigns/${id}`);
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  };
  const remove = async (cs: Campaign[]) => {
    const drafts = cs.filter((c) => c.status === "draft");
    if (!drafts.length) return;
    const one = drafts.length === 1 ? drafts[0]! : null;
    if (!(await askConfirm(one ? `Delete ${one.name}` : `Delete ${n(drafts.length)} drafts`, { ok: "Delete", danger: true }))) return;
    setError("");
    const ids = new Set(drafts.map((c) => c.id));
    try {
      await list.mutate(
        (l) => l.filter((x) => !ids.has(x.id)),
        async () => {
          const results = await Promise.all(drafts.map((c) => sb.rpc("email_draft_delete", { p_ws: ws.id, p_id: c.id })));
          results.forEach((r) => must(r));
        },
      );
      setPicked(new Set());
    } catch (e) {
      setError(errorText(e));
    }
  };
  // Pause, Resume and Cancel act at once; the list reads again after.
  const act = async (fn: "pause" | "resume" | "cancel", c: Campaign) => {
    if (fn === "cancel" && !(await askConfirm(`Cancel ${c.name}`, { body: "The email returns to draft and won't be sent.", ok: "Cancel sending", danger: true }))) return;
    setError("");
    try {
      const r = fn === "cancel" ? await sb.rpc("email_campaign_cancel", { p_ws: ws.id, p_email: c.id }) : await sb.rpc("email_campaign_pause", { p_ws: ws.id, p_email: c.id, p_pause: fn === "pause" });
      if (r.error) setError(errorText(dbError(r.error)));
    } catch (e) {
      setError(errorText(e));
    }
    void list.reload();
  };
  const newGroup = async () => {
    setError("");
    try {
      const name = (await askText("Group name", { placeholder: "Welcome series", ok: "Create" }))?.trim();
      if (!name) return;
      const id = must(await sb.rpc("email_group_save", { p_ws: ws.id, p_id: null, p_name: name })) as string;
      invalidate(`email_groups:${ws.id}`);
      navigate("emails", `campaigns/group/${id}`);
    } catch (e) {
      setError(errorText(e));
    }
  };
  const open = (c: Campaign) => navigate("emails", `campaigns/${c.id}`);

  if (list.error) return <ErrorNote message={list.error} onRetry={list.reload} />;
  if (!list.data) return <Loading />;
  const all = list.data;
  const more = all.length >= limit;
  const newButton = (
    <Button onClick={() => void create()} busy={busy}>
      {busy ? null : <Plus size={14} />} New campaign
    </Button>
  );
  if (!all.length)
    return (
      <Page title="Emails">
        <ErrorNote message={error} />
        <ToolIntro drawing="campaigns" title="Send your first campaign" lead="Create an email and send it to a list." action={newButton} />
      </Page>
    );

  const term = q.trim().toLowerCase();
  const shown = all.filter((c) => IN_TAB[tab](c.status) && (!term || c.name.toLowerCase().includes(term) || (c.subject ?? "").toLowerCase().includes(term)));
  const count = (t: Tab) => all.filter((c) => IN_TAB[t](c.status)).length;
  const listNames = new Map((lists.data ?? []).map((l) => [l.id, l.name]));
  const sentTo = (c: Campaign) => {
    const a = placed.data?.[c.id]?.audience;
    if (!a) return "";
    if (a.everyone) return "Everyone";
    if (a.rule) return "Filtered";
    return (a.lists ?? []).map((id) => listNames.get(id)).filter(Boolean).join(", ");
  };
  // What the Date column says for each state.
  const WHEN: Record<string, (c: Campaign) => string> = {
    draft: () => "",
    scheduled: (c) => (c.send_at ? dayWords(c.send_at, true) : ""),
    testing: (c) => (c.ab?.pick_at ? `Winner ${dayWords(c.ab.pick_at, true)}` : `${n(c.waiting)} remaining`),
    sending: (c) => `${n(c.waiting)} remaining`,
    paused: (c) => `${n(c.waiting)} remaining`,
  };
  const when = (c: Campaign) => (WHEN[c.status] ?? ((x: Campaign) => dayWords(x.first_sent ?? x.updated_at)))(c);
  const pickedRows = all.filter((c) => picked.has(c.id));
  const allPicked = shown.length > 0 && shown.every((c) => picked.has(c.id));
  const toggle = (id: string) =>
    setPicked((s) => {
      const x = new Set(s);
      if (x.has(id)) x.delete(id);
      else x.add(id);
      return x;
    });
  const viewSwitch = (
    <Segmented<"groups" | "list">
      value={view}
      onChange={(v) => (setView(v), setPicked(new Set()))}
      label="View"
      size="sm"
      options={[
        { value: "list", label: "List" },
        { value: "groups", label: "Groups" },
      ]}
    />
  );
  const rowMenu = (c: Campaign) => [
    c.status === "draft" ? { label: "Delete", danger: true, run: () => void remove([c]) } : null,
    c.status === "scheduled" || c.status === "sending" || c.status === "testing" ? { label: "Pause", run: () => void act("pause", c) } : null,
    c.status === "paused" ? { label: "Resume", run: () => void act("resume", c) } : null,
    (c.status === "scheduled" || c.status === "sending" || c.status === "testing" || c.status === "paused") && c.sent === 0 ? { label: "Cancel sending", danger: true, run: () => void act("cancel", c) } : null,
  ];

  const body = () => {
    if (view === "groups")
      return (
        <div className="p-4 md:p-6">
          <GroupCards sb={sb} ws={ws.id} me={session.user?.id ?? ""} show="campaigns" onOpen={(id) => navigate("emails", `campaigns/group/${id}`)} />
        </div>
      );
    if (!shown.length)
      return (
        <Empty
          drawing="nomatch"
          title="No matches"
          action={
            <Button variant="ghost" onClick={() => (setQ(""), setTab("all"))}>
              Clear filters
            </Button>
          }
        >
          {term ? `No campaigns match “${q.trim()}”.` : "No items yet."}
        </Empty>
      );
    return (
      <div className="overflow-x-auto">
        <table className="w-full min-w-[880px] border-collapse">
          <thead>
            <tr>
              <Th className="w-10">
                <Checkbox on={allPicked} label="Select all campaigns" onChange={() => setPicked(allPicked ? new Set() : new Set(shown.map((c) => c.id)))} />
              </Th>
              <Th>Campaign</Th>
              <Th>Status</Th>
              <Th>Sent to</Th>
              <Th>Date</Th>
              <Th className="text-right">Contacts</Th>
              <Th className="text-right">Opened</Th>
              <Th className="text-right">Clicked</Th>
              <Th className="w-12">
                <span className="sr-only">Actions</span>
              </Th>
            </tr>
          </thead>
          <tbody>
            {shown.map((c) => {
              const base = c.delivered || c.sent;
              const menu = rowMenu(c);
              return (
                <tr key={c.id} data-campaign={c.id} className="cursor-pointer hover:[&>td]:bg-paper" onClick={() => open(c)}>
                  <Td>
                    <span onClick={(e) => e.stopPropagation()} className="flex">
                      <Checkbox on={picked.has(c.id)} label={`Select ${c.name}`} onChange={() => toggle(c.id)} />
                    </span>
                  </Td>
                  <Td className="py-2 whitespace-normal">
                    <span className="flex min-w-[220px] flex-col">
                      <a
                        href={`/emails/campaigns/${c.id}`}
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          open(c);
                        }}
                        className="w-fit rounded-sm font-medium break-words text-ink focus-visible:shadow-focus"
                      >
                        {c.name}
                      </a>
                      {c.subject ? <span className="break-words text-muted">{c.subject}</span> : null}
                    </span>
                  </Td>
                  <Td>
                    <Badge tone={CAMPAIGN_TONE[c.status] ?? "gray"} dot>
                      {CAMPAIGN_LABEL[c.status] ?? c.status}
                    </Badge>
                  </Td>
                  <Td className="max-w-[240px] truncate text-muted">
                    <span title={sentTo(c)}>{sentTo(c)}</span>
                  </Td>
                  <Td className="text-muted">{when(c)}</Td>
                  <Td className="text-right tabular-nums">{c.recipients ? n(c.recipients) : ""}</Td>
                  <Td className="text-right tabular-nums">{c.sent ? pct(c.opened, base) : ""}</Td>
                  <Td className="text-right tabular-nums">{c.sent ? pct(c.clicked, base) : ""}</Td>
                  <Td className="pr-3 text-right">
                    {menu.some(Boolean) ? (
                      <span onClick={(e) => e.stopPropagation()} className="inline-flex">
                        <MoreMenu small label={`${c.name} options`} items={menu} />
                      </span>
                    ) : null}
                  </Td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  };

  return (
    <Page
      title="Emails"
      count={`${n(all.length)}${more ? "+" : ""}`}
      flush
      actions={
        <>
          <IconButton label="New group" onClick={() => void newGroup()}>
            <FolderPlus size={15} />
          </IconButton>
          {newButton}
        </>
      }
    >
      {view === "list" && picked.size ? (
        <PickedBar count={picked.size} onClear={() => setPicked(new Set())}>
          {pickedRows.some((c) => c.status === "draft") ? (
            <Button size="sm" variant="danger" onClick={() => void remove(pickedRows)}>
              Delete drafts
            </Button>
          ) : null}
        </PickedBar>
      ) : (
        <ListBar>
          {view === "list" ? (
            <Tabs<Tab>
              inline
              value={tab}
              onChange={(t) => (setTab(t), setPicked(new Set()))}
              tabs={[
                { value: "all", label: "All", count: all.length },
                { value: "drafts", label: "Drafts", count: count("drafts") },
                { value: "scheduled", label: "Scheduled", count: count("scheduled") },
                { value: "sent", label: "Sent", count: count("sent") },
              ]}
            />
          ) : null}
          <span className="flex-1" />
          {view === "list" ? <SearchBox value={q} onChange={setQ} placeholder="Search campaigns" /> : null}
          {viewSwitch}
        </ListBar>
      )}
      {error ? <ErrorNote message={error} onClose={() => setError("")} className="mx-4 mt-3" /> : null}
      {body()}
      {view === "list" && more ? (
        <div className="flex justify-center px-4 py-4">
          <Button variant="ghost" size="sm" busy={list.fetching} onClick={() => setLimit(limit + PAGE)}>
            Show more
          </Button>
        </div>
      ) : null}
    </Page>
  );
}
