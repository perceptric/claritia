"use client";

// One person's panel (docs/audiences-clean-plan.md): a click on a person in Audiences opens it on the right
// (audience_person). Their name, then one list of facts (email, status, engagement, emails, forms, lists, tags and their
// record in Salesforce), then what they did, newest first. A fact they don't have is left out. Edit opens the person's
// sheet; Erase, for owners, deletes everything about them for good (contact_erase, 267); Escape and the X close it.

import { useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { dbError } from "@/lib/errors";
import { activityLine, shortDate, starsWord, type Activity } from "@/lib/emails/audienceWords";
import { FieldName } from "../fieldIcons";
import { CalendarIcon, FileText, Link, ListIcon, MailOpen, Pencil, Ban, Trash, Upload, UserMinus, UserPlus } from "../../Icons";
import { BrandLogo } from "../BrandLogo";
import { askConfirm } from "../Dialogs";
import { Sheet } from "../Sheet";
import { toast } from "../Toaster";
import { Avatar, Badge, Button, ErrorNote, errorText, Loading, must, useQuery } from "../ui";
import { StatusWord } from "./AudienceStats";

/** What audience_person gives (212). */
export type PersonCard = {
  id: string;
  email: string;
  first_name: string | null;
  last_name: string | null;
  status: string;
  stars: number | null;
  received: number;
  opened: number;
  clicked: number;
  forms: number;
  meetings: number;
  lists: string[];
  tags: string[];
  activity: Activity[];
};

/** Sizes in px: the panel, its icons and the avatar. */
const WIDTH = 440;
const ICON = 14;
const AVATAR = 28;
const ACTIVITY_ICON: Record<string, React.ReactNode> = {
  joined: <ListIcon size={ICON} />,
  opened: <MailOpen size={ICON} />,
  clicked: <Link size={ICON} />,
  form: <FileText size={ICON} />,
  meeting: <CalendarIcon size={ICON} />,
  unsubscribed: <UserMinus size={ICON} />,
  stopped: <Ban size={ICON} />,
};
/** Someone added by an import shows the upload; anyone else added shows a person with a +. */
const activityIcon = (a: Activity) => {
  if (a.kind === "added") return a.text === "import" ? <Upload size={ICON} /> : <UserPlus size={ICON} />;
  return ACTIVITY_ICON[a.kind] ?? <UserPlus size={ICON} />;
};
const count = (x: number) => x.toLocaleString("en-US");
export const personKey = (ws: string, id: string) => `audience_person:${ws}:${id}`;

/** Salesforce opens any record by its id from its sign-in address, whatever the org's own address is. */
const SALESFORCE_RECORD = "https://login.salesforce.com/";
const LOGO = 14;
type CrmLink = { kind: string; external_id: string };
/** A workflow still following up with them (238). */
type FollowUp = { id: string; workflow_id: string; name: string };

export function PersonPanel({ sb, ws, id, name, owner, onEdit, onErased, onClose }: { sb: SupabaseClient; ws: string; id: string; name: string; owner: boolean; onEdit: () => void; onErased: () => void; onClose: () => void }) {
  const card = useQuery(personKey(ws, id), async () => must(await sb.rpc("audience_person", { p_ws: ws, p_contact: id })) as PersonCard, { staleMs: 0 });
  const crm = useQuery(`contact_crm:${ws}:${id}`, async () => must(await sb.rpc("contact_crm_links", { p_contact: id })) as CrmLink[]);
  const runs = useQuery(`contact_followups:${ws}:${id}`, async () => must(await sb.rpc("contact_followups", { p_contact: id })) as FollowUp[], { staleMs: 0 });
  const [stopping, setStopping] = useState(false);
  const [erasing, setErasing] = useState(false);
  const [error, setError] = useState("");
  const stop = async () => {
    if (!(await askConfirm("Stop follow-ups", { body: "No more workflow emails or texts go to this person.", ok: "Stop follow-ups" }))) return;
    setStopping(true);
    setError("");
    try {
      const { error: e } = await sb.rpc("contact_followups_stop", { p_contact: id });
      if (e) throw dbError(e);
      toast("Follow-ups stopped");
      runs.reload();
      card.reload();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setStopping(false);
    }
  };
  const erase = async () => {
    if (!(await askConfirm(`Erase ${shown}`, { body: "Their contact, form answers and activity are deleted for good. They can't be emailed, or added again by an import or a sync. Your CRM keeps its own record.", ok: "Erase", danger: true }))) return;
    setErasing(true);
    setError("");
    try {
      const { error: e } = await sb.rpc("contact_erase", { p_contact: id });
      if (e) throw dbError(e);
      toast("Contact erased");
      onErased();
    } catch (e) {
      setError(errorText(e));
      setErasing(false);
    }
  };
  const p = card.data;
  const shown = (p && [p.first_name, p.last_name].filter(Boolean).join(" ")) || p?.email || name;
  const head = (
    <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
      <Avatar label={shown} size={AVATAR} />
      <h2 className="min-w-0 text-[14px] font-semibold break-words text-ink">{shown}</h2>
    </div>
  );
  const actions = (
    <>
      {owner ? (
        <Button size="sm" variant="ghost" busy={erasing} onClick={() => void erase()}>
          <Trash size={13} /> Erase
        </Button>
      ) : null}
      <Button size="sm" variant="ghost" onClick={onEdit}>
        <Pencil size={13} /> Edit
      </Button>
    </>
  );
  return (
    <Sheet title={shown} head={head} actions={actions} width={WIDTH} onClose={onClose}>
      {card.error ? <ErrorNote message={card.error} onRetry={card.reload} className="m-4" /> : null}
      {!p && !card.error ? <Loading /> : null}
      <ErrorNote message={error} className="m-4" />
      {p ? <PersonBody p={p} crm={crm.data ?? []} runs={runs.data ?? []} stopping={stopping} onStop={() => void stop()} /> : null}
    </Sheet>
  );
}

/** One fact: its name on the left, what it is on the right. */
function Fact({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    <div className="grid min-h-[32px] grid-cols-[120px_minmax(0,1fr)] items-center gap-2">
      <dt>
        <FieldName>{name}</FieldName>
      </dt>
      <dd className="min-w-0 text-[13px] wrap-anywhere text-ink">{children}</dd>
    </div>
  );
}

const chips = (items: string[]) => (
  <span className="flex flex-wrap gap-1.5">
    {items.map((t) => (
      <Badge key={t}>{t}</Badge>
    ))}
  </span>
);

function PersonBody({ p, crm, runs, stopping, onStop }: { p: PersonCard; crm: CrmLink[]; runs: FollowUp[]; stopping: boolean; onStop: () => void }) {
  const word = starsWord(p.stars);
  const emails = p.received ? `Opened ${count(p.opened)} of ${count(p.received)}${p.clicked ? `, clicked ${count(p.clicked)}` : ""}` : "";
  return (
    <div className="flex flex-col gap-5 p-4">
      <dl className="flex flex-col">
        <Fact name="Email">{p.email}</Fact>
        <Fact name="Status">
          <StatusWord status={p.status} />
        </Fact>
        {word ? <Fact name="Engagement">{word}</Fact> : null}
        {emails ? <Fact name="Emails">{emails}</Fact> : null}
        {p.forms ? <Fact name="Forms">{`${count(p.forms)} submitted`}</Fact> : null}
        {runs.length ? (
          <Fact name="Workflows">
            <span className="flex flex-wrap items-center gap-1.5">
              {[...new Set(runs.map((r) => r.name))].map((name) => (
                <Badge key={name}>{name}</Badge>
              ))}
              <Button size="sm" variant="ghost" busy={stopping} onClick={onStop}>
                <Ban size={13} /> Stop follow-ups
              </Button>
            </span>
          </Fact>
        ) : null}
        {p.lists.length ? <Fact name="Lists">{chips(p.lists)}</Fact> : null}
        {p.tags.length ? <Fact name="Tags">{chips(p.tags)}</Fact> : null}
        {crm.length ? (
          <Fact name="CRM">
            {crm.map((l) => (
              <a key={l.external_id} href={`${SALESFORCE_RECORD}${encodeURIComponent(l.external_id)}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-sm font-medium text-ink hover:underline focus-visible:shadow-focus">
                <BrandLogo domain="salesforce.com" name="Salesforce" size={LOGO} />
                Salesforce
              </a>
            ))}
          </Fact>
        ) : null}
      </dl>
      <section aria-label="Activity" className="flex flex-col">
        <h3 className="mb-1.5">
          <FieldName>Activity</FieldName>
        </h3>
        {p.activity.length ? (
          <ol className="flex flex-col">
            {p.activity.map((a, i) => (
              <li key={`${a.kind}:${a.at}:${i}`} className="flex items-start gap-2 py-1.5">
                <span className="flex h-[20px] shrink-0 items-center text-muted">{activityIcon(a)}</span>
                <span className="min-w-0 flex-1 text-[13px] break-words text-ink">{activityLine(a)}</span>
                <time dateTime={a.at} className="shrink-0 text-[13px] whitespace-nowrap text-faint tabular-nums">
                  {shortDate(a.at)}
                </time>
              </li>
            ))}
          </ol>
        ) : (
          <p className="py-2 text-[13px] text-faint">None</p>
        )}
      </section>
    </div>
  );
}
