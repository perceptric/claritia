"use client";

// Settings › Workspace: the team's own logo and name, then the facts about the workspace, each opening the page that
// changes it. The plan comes from the same query as Settings › Billing.

import { planById } from "@/lib/plans";
import type { SettingsTab } from "@/lib/settingsTabs";
import { ArrowRight, CalendarIcon, Card, Globe, Palette, Users } from "../../Icons";
import { BrandTile, useBrandLook } from "../BrandLook";
import { Badge, Button, must, Panel, useQuery, type ViewProps } from "../ui";
import { planStatusKey, type PlanStatus } from "./BillingSettings";

const DATE = new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", year: "numeric" });
const ICON = 16;

function Fact({ icon, label, value, onOpen }: { icon: React.ReactNode; label: string; value: string; onOpen?: () => void }) {
  const line = (
    <>
      <span className="shrink-0 text-muted">{icon}</span>
      <span className="w-[120px] shrink-0 text-muted">{label}</span>
      <span className="min-w-0 flex-1 font-semibold break-words text-ink">{value}</span>
      {onOpen ? <ArrowRight size={14} className="shrink-0 text-faint group-hover:text-ink" /> : null}
    </>
  );
  const look = "flex w-full min-w-0 items-center gap-3 px-5 py-3.5 text-left text-[14px]";
  return (
    <li className="border-t border-line-light">
      {onOpen ? (
        <button type="button" onClick={onOpen} className={`group ${look} hover:bg-paper focus-visible:shadow-focus`}>
          {line}
        </button>
      ) : (
        <span className={look}>{line}</span>
      )}
    </li>
  );
}

export function WorkspacePage({ sb, ws, role, members, onOpen, onRename }: Pick<ViewProps, "sb" | "ws" | "role"> & { members?: number; onOpen: (tab: SettingsTab) => void; onRename: () => void }) {
  const look = useBrandLook();
  const plan = useQuery(planStatusKey(ws.id), async () => must(await sb.rpc("plan_status", { p_ws: ws.id })) as PlanStatus, { staleMs: 0 });
  const made = useQuery(`workspace_made:${ws.id}`, async () => (must(await sb.from("workspaces").select("created_at").eq("id", ws.id).single()) as { created_at: string }).created_at);
  return (
    <Panel>
      <div className="flex min-w-0 flex-wrap items-center gap-4 px-5 py-5">
        <BrandTile look={{ ...look, name: ws.name }} size={56} />
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          <h3 className="min-w-0 text-[22px] leading-[1.25] font-bold tracking-[-0.028em] break-words text-ink">{ws.name}</h3>
          <Badge>{role === "owner" ? "Owner" : "Member"}</Badge>
        </div>
        {role === "owner" ? (
          <Button variant="ghost" onClick={onRename}>
            Rename
          </Button>
        ) : null}
      </div>
      <ul>
        {members ? <Fact icon={<Users size={ICON} />} label="Team" value={members === 1 ? "1 member" : `${members} members`} onOpen={() => onOpen("team")} /> : null}
        {plan.data ? <Fact icon={<Card size={ICON} />} label="Plan" value={planById(plan.data.plan).name} onOpen={() => onOpen("billing")} /> : null}
        <Fact icon={<Palette size={ICON} />} label="Brand" value="Logo, colors, fonts and voice" onOpen={() => onOpen("brand")} />
        {look.site ? <Fact icon={<Globe size={ICON} />} label="Website" value={look.site} /> : null}
        {made.data ? <Fact icon={<CalendarIcon size={ICON} />} label="Created" value={DATE.format(new Date(made.data))} /> : null}
      </ul>
    </Panel>
  );
}
