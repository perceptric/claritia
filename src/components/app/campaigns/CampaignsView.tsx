"use client";

// Campaigns (docs/tia-campaigns-plan.md Part 5): headless. The page opens on one prompt: Tia plans the campaign, makes
// every piece in its app and the campaign opens as soon as she has made it. The campaigns sit in a table under it; a campaign opens on its own page (CampaignPage);
// a social or blog piece opens in its editor (PieceEditor); Tia's notes have a page of their own (NotesPage).

import { useEffect, useMemo, useRef, useState } from "react";
import { campaignsPage } from "@/lib/nav";
import type { SocialView } from "@/lib/social/shape";
import { PLAN_STATUS_LABEL, type PlanRow, type PlanStatus } from "@/lib/campaigns/shape";
import { Megaphone, Plus } from "../../Icons";
import { AiAvatar, AiTag } from "../Ai";
import { TiaInput, TiaThread, useTiaChat } from "../AgentBar";
import { Badge, Button, Empty, ErrorNote, errorText, getJson, invalidate, Loading, must, Page, Tabs, Td, Th, useQuery, type Tone, type ViewProps } from "../ui";
import { CampaignPage } from "./CampaignPage";
import { NotesPage } from "./NotesPage";
import { AccountsPage, socialKey } from "./AccountsPage";
import { PieceEditor } from "./PieceEditor";
import { openHref } from "./TiaPanel";

export const STATUS_TONE: Record<PlanStatus, Tone> = { planning: "amber", running: "green", done: "gray" };
const IDEAS = ["A webinar next month for 300 sign-ups", "A product launch with emails, LinkedIn and a blog post", "A 3-email welcome series for new trials"];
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
  if (p.page === "accounts") return <AccountsPage {...props} />;
  return <CampaignsList {...props} />;
}

/** Where Tia makes each piece: the social accounts built in, and Arrowsterr connected in Apps. */
function usePlaces(props: ViewProps) {
  const { sb, ws, session } = props;
  const social = useQuery(socialKey(ws.id), () => getJson<SocialView>(session, `/api/social?workspaceId=${ws.id}`));
  const blog = useQuery(`blog_app:${ws.id}`, async () => (must(await sb.from("sources").select("kind").eq("workspace_id", ws.id).eq("kind", "arrowsterr").neq("status", "disconnected")) as unknown[]).length > 0);
  return { social: social.data, blog: blog.data };
}

/** The networks of the connected accounts, each once: "LinkedIn, X". */
const networksOf = (v: SocialView | null | undefined) => [...new Set((v?.channels ?? []).map((c) => v?.networks.find((n) => n.id === c.network)?.name ?? c.network))].join(", ");

function Place({ live, what, where, action, onAction }: { live: boolean; what: string; where: string; action?: string; onAction?: () => void }) {
  return (
    <li className="flex min-w-0 items-center gap-2 rounded-sm bg-card py-1 pr-1 pl-2.5 text-[12.5px] shadow-chip">
      <span aria-hidden="true" className={`size-1.5 shrink-0 rounded-full ${live ? "bg-sage" : "bg-line-strong"}`} />
      <span className="text-muted">{what}</span>
      <span className="min-w-0 font-medium break-words text-ink">{where}</span>
      {action ? (
        <button type="button" onClick={onAction} className="press rounded-sm px-1.5 py-0.5 font-medium text-ink underline-offset-2 hover:bg-hover hover:underline focus-visible:shadow-focus">
          {action}
        </button>
      ) : (
        <span className="pr-1.5" />
      )}
    </li>
  );
}

/** Where Tia makes each kind of piece, with a way to connect what isn't connected yet. */
function Places({ places, navigate }: { places: ReturnType<typeof usePlaces>; navigate: ViewProps["navigate"] }) {
  const nets = networksOf(places.social);
  const socialOn = places.social?.on !== false;
  return (
    <ul aria-label="Where Tia makes each piece" className="flex min-w-0 flex-wrap justify-center gap-2">
      <Place live what="Emails, forms and pages" where="Claritia" />
      {socialOn ? <Place live={!!nets} what="Social posts" where={nets || "No accounts yet"} action={nets ? "Manage" : "Connect accounts"} onAction={() => navigate("campaigns", "accounts")} /> : null}
      <Place live={!!places.blog} what="Blog posts" where="Arrowsterr" action={places.blog ? undefined : "Connect"} onAction={() => navigate("apps")} />
    </ul>
  );
}

function CampaignsList(props: ViewProps) {
  const { sb, ws, navigate } = props;
  const rows = useQuery(plansKey(ws.id), async () => must(await sb.rpc("campaign_plans_overview", { p_ws: ws.id })) as PlanRow[]);
  const places = usePlaces(props);
  const [tab, setTab] = useState<TabKey>("all");
  const list = useMemo(() => (rows.data ?? []).filter((r) => tab === "all" || r.status === tab), [rows.data, tab]);
  const count = (s: PlanStatus) => (rows.data ?? []).filter((r) => r.status === s).length;
  // A fresh chat each visit (on: false loads nothing); the campaign it makes opens as soon as it's made.
  const t = useTiaChat({ session: props.session, ws, on: false, page: { route: "campaigns", id: "", title: "New campaign" } });
  const input = useRef<HTMLTextAreaElement | null>(null);
  useEffect(() => {
    if (!t.madePlan) return;
    invalidate(plansKey(ws.id));
    navigate("campaigns", t.madePlan);
  }, [t.madePlan, navigate, ws.id]);
  const focusAsk = () => {
    input.current?.scrollIntoView({ block: "center", behavior: "smooth" });
    input.current?.focus();
  };
  const some = !!rows.data?.length;

  const table = () => {
    if (rows.error) return <ErrorNote message={errorText(rows.error)} onRetry={rows.reload} />;
    if (!rows.data) return <Loading />;
    if (!rows.data.length) return null;
    return (
      <section aria-label="Your campaigns" className="flex min-w-0 flex-col gap-3">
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
        {list.length ? (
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
        ) : (
          <Empty drawing="nomatch" title="No campaigns here" />
        )}
      </section>
    );
  };

  return (
    <Page
      icon={<Megaphone size={16} />}
      title="Campaigns"
      count={rows.data?.length || undefined}
      actions={
        <>
          <Button variant="ghost" size="sm" onClick={() => navigate("campaigns", "accounts")}>
            Social accounts
          </Button>
          <Button variant="ghost" size="sm" onClick={() => navigate("campaigns", "notes")}>
            Tia&apos;s notes
          </Button>
          {some ? (
            <Button size="sm" onClick={focusAsk}>
              <Plus size={14} />
              New
            </Button>
          ) : null}
        </>
      }
    >
      <div className="mx-auto flex w-full max-w-[1080px] min-w-0 flex-col gap-10 pb-16">
        <section aria-label="New campaign" className={`mx-auto flex w-full max-w-[680px] min-w-0 flex-col gap-5 ${some ? "pt-4" : "pt-[10vh]"}`}>
          <div className="flex min-w-0 flex-col items-center gap-2 text-center">
            <AiAvatar size={32} />
            <h1 className="text-[22px] font-semibold tracking-tight text-balance text-ink">What are we launching?</h1>
            {some ? null : <p className="max-w-[520px] text-[13.5px] text-pretty text-muted">Give Tia the goal and the date. She plans the campaign, writes every piece and puts it all on one calendar for your OK.</p>}
          </div>
          <TiaInput t={t} size="lg" rows={3} inputRef={input} placeholder="A webinar on Jan 20 for 300 sign-ups, with emails, LinkedIn posts and a blog post" />
          <TiaThread t={t} size="lg" ideas={IDEAS} onOpen={openHref(navigate)} />
          <Places places={places} navigate={navigate} />
        </section>
        {table()}
      </div>
    </Page>
  );
}
