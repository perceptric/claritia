"use client";

// What a campaign is, in one line under its name: status, dates, owner, goal, audience and channels. Status, dates and
// owner change where they stand; the rest opens one small form with the link tag beside it.

import { useState } from "react";
import { CHANNELS, channelId, channelName } from "@/lib/campaigns/pieces";
import { PLAN_STATUSES, PLAN_STATUS_LABEL, type Plan, type PlanStatus, type Teammate } from "@/lib/campaigns/shape";
import { Mail, Target, User, Users } from "../../Icons";
import { Meter } from "../Chart";
import { CopyButton } from "../CopyButton";
import { DatePick } from "../DatePick";
import { FieldName } from "../fieldIcons";
import { Popover } from "../FilterBar";
import { NetworkLogo } from "../NetworkLogo";
import { Select } from "../Select";
import { PersonAvatar } from "../people";
import { Badge, Button, Field, Input, NumberField } from "../ui";
import { STATUS_TONE } from "./CampaignsView";
import { shortName } from "./Thread";

/** The most a goal can count. */
const GOAL_MAX = 100_000_000;
/** A goal longer than this is a sentence, and shows in the form alone. */
const GOAL_WORDS = 28;
const LOGO = 16;
const WIDTH = 360;
const FACT = "inline-flex min-h-8 min-w-0 items-center gap-1.5 rounded-sm px-2 py-1 text-left text-[13px] font-medium text-ink hover:bg-hover focus-visible:shadow-focus";
const DATE = "h-8! border-b-0! rounded-sm! px-1! font-medium hover:bg-hover";

const ChannelMark = ({ id, size = LOGO }: { id: string; size?: number }) => (id === "email" ? <Mail size={size - 1} className="text-muted" /> : CHANNELS.includes(id) ? <NetworkLogo id={id} size={size} /> : null);

export function Facts({ plan, signups, setPlan, people }: { plan: Plan; signups: number; setPlan: (p: Partial<Plan>) => void; people: Teammate[] }) {
  const [form, setForm] = useState<HTMLElement | null>(null);
  const edit = (e: React.MouseEvent<HTMLElement>) => setForm(form ? null : e.currentTarget);
  const owner = people.find((m) => m.user_id === plan.owner_id);
  const goal = plan.goal_count ?? 0;
  const channels = [...new Set(plan.channels.map(channelId))];
  return (
    <div role="group" aria-label="Campaign details" className="-mx-2 flex min-w-0 flex-wrap items-center gap-x-1 gap-y-0.5">
      <Select<PlanStatus> ariaLabel="Status" value={plan.status} onChange={(status) => setPlan({ status })} options={PLAN_STATUSES.map((s) => ({ value: s, label: PLAN_STATUS_LABEL[s] }))} shown={<Badge tone={STATUS_TONE[plan.status]}>{PLAN_STATUS_LABEL[plan.status]}</Badge>} down className={FACT} />
      <span className="flex min-w-0 items-center px-1">
        <DatePick plain label="Starts" value={plan.starts_on ?? ""} onChange={(v) => setPlan({ starts_on: v || null })} placeholder={plan.starts_on ? undefined : "Start"} className={DATE} />
        <span className="text-[13px] text-faint">to</span>
        <DatePick plain label="Ends" value={plan.ends_on ?? ""} min={plan.starts_on ?? undefined} onChange={(v) => setPlan({ ends_on: v || null })} placeholder={plan.ends_on ? undefined : "End"} className={DATE} />
      </span>
      <Select<string>
        ariaLabel="Owner"
        value={plan.owner_id ?? ""}
        onChange={(v) => setPlan({ owner_id: v || null })}
        options={[{ value: "", label: "Unassigned" }, ...people.map((m) => ({ value: m.user_id, label: shortName(m.email) }))]}
        shown={<span className="flex min-w-0 items-center gap-1.5">{owner ? <PersonAvatar photo={owner.photo} label={shortName(owner.email)} size={18} /> : <User size={14} className="text-muted" />}{owner ? shortName(owner.email) : "Unassigned"}</span>}
        down
        className={FACT}
      />
      <button type="button" aria-haspopup="dialog" title="Goal" onClick={edit} className={FACT}>
        <Target size={14} className="shrink-0 text-muted" />
        {goal ? <Meter label="Goal progress" value={signups} max={goal} className="w-20" /> : null}
        <span className="min-w-0 break-words tabular-nums">
          {goal ? `${signups} / ${goal}` : plan.goal ? signups : "Add a goal"}
          {plan.goal && plan.goal.length <= GOAL_WORDS ? <span className="font-normal text-muted">{` ${plan.goal}`}</span> : null}
        </span>
      </button>
      <button type="button" aria-haspopup="dialog" title={plan.audience.join(", ") || "Audience"} onClick={edit} className={FACT}>
        <Users size={14} className="shrink-0 text-muted" />
        <span className="min-w-0 break-words">{plan.audience.length > 1 ? `${plan.audience.length} audiences` : (plan.audience[0] ?? "Add an audience")}</span>
      </button>
      <button type="button" aria-haspopup="dialog" aria-label={channels.length ? `Channels: ${channels.map(channelName).join(", ")}` : undefined} title={channels.map(channelName).join(", ") || "Channels"} onClick={edit} className={FACT}>
        {channels.length ? channels.map((c) => <ChannelMark key={c} id={c} />) : "Add channels"}
      </button>
      {form ? (
        <Popover anchor={form} onClose={() => setForm(null)} width={WIDTH}>
          <DetailsForm
            plan={plan}
            channels={channels}
            save={(patch) => {
              setForm(null);
              setPlan(patch);
            }}
          />
        </Popover>
      ) : null}
    </div>
  );
}

function DetailsForm({ plan, channels, save }: { plan: Plan; channels: string[]; save: (p: Partial<Plan>) => void }) {
  const [goal, setGoal] = useState(plan.goal);
  const [count, setCount] = useState(plan.goal_count ?? 0);
  const [audience, setAudience] = useState(plan.audience.join(", "));
  const [picked, setPicked] = useState(channels);
  const flip = (id: string) => setPicked(picked.includes(id) ? picked.filter((c) => c !== id) : [...picked, id]);
  const tag = `utm_campaign=${plan.tag}`;
  return (
    <form
      className="flex min-w-0 flex-col gap-4 p-4"
      onSubmit={(e) => {
        e.preventDefault();
        save({ goal: goal.trim(), goal_count: count || null, audience: audience.split(",").map((s) => s.trim()).filter(Boolean), channels: picked });
      }}
    >
      <div className="flex min-w-0 items-end gap-2">
        <div className="min-w-0 flex-1">
          <Field label="Goal">
            <Input value={goal} onChange={(e) => setGoal(e.target.value)} placeholder="Sign-ups" />
          </Field>
        </div>
        <NumberField label="Goal count" value={count} onChange={setCount} max={GOAL_MAX} className="w-[132px] shrink-0" />
      </div>
      <Field label="Audience">
        <Input value={audience} onChange={(e) => setAudience(e.target.value)} placeholder="List or segment names" />
      </Field>
      <div className="flex min-w-0 flex-col gap-1.5">
        <FieldName>Channels</FieldName>
        <div role="group" aria-label="Channels" className="flex min-w-0 flex-wrap gap-1.5">
          {[...CHANNELS, ...channels.filter((c) => !CHANNELS.includes(c))].map((c) => (
            <button key={c} type="button" aria-pressed={picked.includes(c)} onClick={() => flip(c)} className={`press inline-flex h-8 items-center gap-1.5 rounded-sm px-2 text-[13px] focus-visible:shadow-focus ${picked.includes(c) ? "bg-tile font-medium text-ink shadow-picked" : "bg-card text-muted shadow-chip hover:bg-hover hover:text-ink"}`}>
              <ChannelMark id={c} size={14} />
              {channelName(c)}
            </button>
          ))}
        </div>
      </div>
      {plan.tag ? (
        <div className="flex min-w-0 flex-col gap-1.5">
          <FieldName>Link tag</FieldName>
          <span className="flex min-w-0 items-center gap-1">
            <code className="min-w-0 flex-1 font-mono text-[12px] break-all text-muted">{tag}</code>
            <CopyButton text={tag} label="Copy link tag" />
          </span>
        </div>
      ) : null}
      <Button type="submit" size="sm" className="w-fit">
        Save
      </Button>
    </form>
  );
}
