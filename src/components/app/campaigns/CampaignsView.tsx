"use client";

// Campaigns (docs/tia-campaigns-plan.md Part 4): Tia plans a campaign from one prompt, and people finish it in each
// piece's own editor. The list is a table of campaigns beside Tia; a campaign opens on its own page (CampaignPage);
// a social or blog piece opens in its editor (PieceEditor); Tia's notes have a page of their own (NotesPage).

import { useMemo, useState } from "react";
import { campaignsPage } from "@/lib/nav";
import { tagOf, PLAN_STATUS_LABEL, type PlanRow, type PlanStatus } from "@/lib/campaigns/shape";
import { Megaphone, Plus } from "../../Icons";
import { AiTag } from "../Ai";
import { askText } from "../Dialogs";
import { Badge, Button, Empty, ErrorNote, errorText, Loading, must, Page, Tabs, Td, Th, useQuery, type Tone, type ViewProps } from "../ui";
import { ToolIntro } from "../ToolIntro";
import { CampaignPage } from "./CampaignPage";
import { NotesPage } from "./NotesPage";
import { PieceEditor } from "./PieceEditor";
import { TiaPanel } from "./TiaPanel";

export const STATUS_TONE: Record<PlanStatus, Tone> = { planning: "amber", running: "green", done: "gray" };
const IDEAS = ["Plan a webinar on Dec 10 with 300 sign-ups", "Plan a product launch for next month", "How are my campaigns doing?"];
type TabKey = "all" | PlanStatus;

const DAY_CHARS = 10;
/** "2026-11-23" → "Nov 23, 2026". */
export const fmtDay = (d: string | null) => (d ? new Date(`${d.slice(0, DAY_CHARS)}T12:00:00Z`).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : "");
/** A time → "Nov 24, 9:00 AM". */
export const fmtWhen = (t: string | null) => (t ? new Date(t).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "");
export const plansKey = (ws: string) => `campaign_plans:${ws}`;

export function CampaignsView(props: ViewProps) {
  const p = campaignsPage(props.id);
  if (p.page === "plan") return <CampaignPage {...props} planId={p.plan} />;
  if (p.page === "piece") return <PieceEditor {...props} planId={p.plan} pieceId={p.piece} />;
  if (p.page === "notes") return <NotesPage {...props} />;
  return <CampaignsList {...props} />;
}

function CampaignsList(props: ViewProps) {
  const { sb, ws, navigate } = props;
  const rows = useQuery(plansKey(ws.id), async () => must(await sb.rpc("campaign_plans_overview", { p_ws: ws.id })) as PlanRow[]);
  const [tab, setTab] = useState<TabKey>("all");
  const [error, setError] = useState("");
  const list = useMemo(() => (rows.data ?? []).filter((r) => tab === "all" || r.status === tab), [rows.data, tab]);
  const count = (s: PlanStatus) => (rows.data ?? []).filter((r) => r.status === s).length;

  const create = async () => {
    const name = (await askText("New campaign", { placeholder: "Name", ok: "Create" }))?.trim();
    if (!name) return;
    try {
      const { data, error: e } = await sb.from("campaign_plans").insert({ workspace_id: ws.id, name, tag: tagOf(name), made_by: "person", created_by: props.session.user.id, owner_id: props.session.user.id }).select("id").single();
      if (e) throw e;
      navigate("campaigns", (data as { id: string }).id);
    } catch (err) {
      setError(errorText(err));
    }
  };

  const body = () => {
    if (rows.error) return <ErrorNote message={errorText(rows.error)} onRetry={rows.reload} />;
    if (!rows.data) return <Loading />;
    if (!rows.data.length) return <ToolIntro drawing="campaigns" title="Plan a campaign with Tia" lead="Tell Tia the goal and the date. She plans the emails, posts and blog posts on one calendar." action={<Button onClick={() => void create()}>New campaign</Button>} />;
    if (!list.length) return <Empty drawing="nomatch" title="No campaigns here" />;
    return (
      <div className="min-w-0 overflow-x-auto rounded-xl bg-card shadow-rest">
        <table className="w-full min-w-[720px] text-[13px]">
          <thead>
            <tr>
              <Th>Name</Th>
              <Th>Status</Th>
              <Th>Dates</Th>
              <Th className="text-right">Pieces</Th>
              <Th>Next</Th>
              <Th className="text-right">Sign-ups</Th>
            </tr>
          </thead>
          <tbody>
            {list.map((r) => (
              <tr key={r.id} className="cursor-pointer hover:bg-hover" onClick={() => navigate("campaigns", r.id)}>
                <Td>
                  <button type="button" onClick={() => navigate("campaigns", r.id)} className="flex min-w-0 items-center gap-2 rounded-sm text-left font-medium break-words text-ink focus-visible:shadow-focus">
                    <Megaphone size={14} className="shrink-0 text-muted" />
                    {r.name}
                    {r.made_by === "tia" ? <AiTag /> : null}
                  </button>
                </Td>
                <Td>
                  <Badge tone={STATUS_TONE[r.status]}>{PLAN_STATUS_LABEL[r.status]}</Badge>
                </Td>
                <Td className="whitespace-nowrap text-muted">{r.starts_on ? `${fmtDay(r.starts_on)} to ${fmtDay(r.ends_on)}` : ""}</Td>
                <Td className="text-right tabular-nums">{r.items}</Td>
                <Td className="whitespace-nowrap text-muted">{fmtWhen(r.next)}</Td>
                <Td className="text-right tabular-nums">
                  {r.signups}
                  {r.goal_count ? <span className="text-faint"> / {r.goal_count}</span> : null}
                </Td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  };

  return (
    <div className="flex h-full min-h-0 flex-col lg:flex-row">
      <div className="min-h-0 min-w-0 flex-1">
        <Page
          icon={<Megaphone size={16} />}
          title="Campaigns"
          count={rows.data?.length || undefined}
          actions={
            <>
              <Button variant="ghost" size="sm" onClick={() => navigate("campaigns", "notes")}>
                Tia&apos;s notes
              </Button>
              <Button size="sm" onClick={() => void create()}>
                <Plus size={14} />
                New
              </Button>
            </>
          }
        >
          {rows.data?.length ? (
            <div className="mb-4">
              <Tabs
                value={tab}
                onChange={setTab}
                tabs={[
                  { value: "all", label: "All", count: rows.data.length },
                  { value: "planning", label: "Planning", count: count("planning") },
                  { value: "running", label: "Running", count: count("running") },
                  { value: "done", label: "Done", count: count("done") },
                ]}
              />
            </div>
          ) : null}
          <ErrorNote message={error} onClose={() => setError("")} className="mb-3" />
          {body()}
        </Page>
      </div>
      <TiaPanel session={props.session} ws={ws} navigate={navigate} title="New campaign" ideas={IDEAS} onChanged={rows.reload} />
    </div>
  );
}
