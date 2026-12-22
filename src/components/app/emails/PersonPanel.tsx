"use client";

// One person's panel (docs/audiences-clean-plan.md): a click on a person in Audiences opens it on the right
// (audience_person). Their name and status, email, stars and a word for them, four numbers (opened of got, clicked,
// forms), their lists and tags, and what they did, newest first. Edit opens the person's sheet; Escape and
// the X close it.

import type { SupabaseClient } from "@supabase/supabase-js";
import { activityLine, shortDate, starsWord, type Activity } from "@/lib/emails/audienceWords";
import { FieldName } from "../fieldIcons";
import { CalendarIcon, FileText, Link, ListIcon, MailOpen, Pencil, Upload, UserMinus, UserPlus } from "../../Icons";
import { BrandLogo } from "../BrandLogo";
import { Sheet } from "../Sheet";
import { Avatar, Badge, Button, ErrorNote, Loading, must, useQuery } from "../ui";
import { Stars, STATUS_LABEL, STATUS_TONE } from "./AudienceStats";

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

export function PersonPanel({ sb, ws, id, name, onEdit, onClose }: { sb: SupabaseClient; ws: string; id: string; name: string; onEdit: () => void; onClose: () => void }) {
  const card = useQuery(personKey(ws, id), async () => must(await sb.rpc("audience_person", { p_ws: ws, p_contact: id })) as PersonCard, { staleMs: 0 });
  const crm = useQuery(`contact_crm:${ws}:${id}`, async () => must(await sb.rpc("contact_crm_links", { p_contact: id })) as CrmLink[]);
  const p = card.data;
  const shown = (p && [p.first_name, p.last_name].filter(Boolean).join(" ")) || p?.email || name;
  const head = (
    <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
      <Avatar label={shown} size={AVATAR} />
      <h2 className="min-w-0 text-[14px] font-semibold break-words text-ink">{shown}</h2>
      {p ? (
        <Badge tone={STATUS_TONE[p.status] ?? "gray"} dot>
          {STATUS_LABEL[p.status] ?? p.status}
        </Badge>
      ) : null}
      {(crm.data ?? []).map((l) => (
        <a
          key={l.external_id}
          href={`${SALESFORCE_RECORD}${encodeURIComponent(l.external_id)}`}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 rounded-sm px-1.5 py-0.5 text-[12px] font-medium text-ink shadow-chip hover:bg-hover focus-visible:shadow-focus"
        >
          <BrandLogo domain="salesforce.com" name="Salesforce" size={LOGO} />
          Salesforce
        </a>
      ))}
    </div>
  );
  const actions = (
    <Button size="sm" variant="ghost" onClick={onEdit}>
      <Pencil size={13} /> Edit
    </Button>
  );
  return (
    <Sheet title={shown} head={head} actions={actions} width={WIDTH} onClose={onClose}>
      {card.error ? <ErrorNote message={card.error} onRetry={card.reload} className="m-4" /> : null}
      {!p && !card.error ? <Loading /> : null}
      {p ? <PersonBody p={p} /> : null}
    </Sheet>
  );
}

function PersonBody({ p }: { p: PersonCard }) {
  const word = starsWord(p.stars);
  const numbers: [string, string][] = [
    ["Opened", `${count(p.opened)} of ${count(p.received)}`],
    ["Clicked", count(p.clicked)],
    ["Forms", count(p.forms)],
  ];
  return (
    <div className="flex flex-col gap-4 p-4">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="min-w-0 flex-1 text-[13px] wrap-anywhere text-muted">{p.email}</span>
        {word ? (
          <span className="flex items-center gap-2">
            <Stars stars={p.stars} />
            <span className="text-[13px] font-medium text-ink">{word}</span>
          </span>
        ) : null}
      </div>
      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-[10px] bg-line-light shadow-rest sm:grid-cols-4">
        {numbers.map(([label, value]) => (
          <div key={label} className="flex min-w-0 flex-col bg-card px-3 py-2.5">
            <dt className="text-[12px] text-muted">{label}</dt>
            <dd className="text-[16px] font-semibold text-ink tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      <section aria-label="Lists and tags" className="flex flex-col gap-1.5">
        <h3>
          <FieldName>Lists and tags</FieldName>
        </h3>
        {p.lists.length || p.tags.length ? (
          <div className="flex flex-wrap gap-1.5">
            {p.lists.map((l) => (
              <Badge key={`l:${l}`}>
                <ListIcon size={12} />
                {l}
              </Badge>
            ))}
            {p.tags.map((t) => (
              <Badge key={`t:${t}`}>{t}</Badge>
            ))}
          </div>
        ) : (
          <p className="text-[13px] text-faint">None</p>
        )}
      </section>
      <section aria-label="Activity" className="flex flex-col">
        <h3 className="mb-0.5">
          <FieldName>Activity</FieldName>
        </h3>
        {p.activity.length ? (
          <ol className="flex flex-col">
            {p.activity.map((a, i) => (
              <li key={`${a.kind}:${a.at}:${i}`} className="flex items-start gap-2.5 py-2">
                <span className="flex size-[26px] shrink-0 items-center justify-center rounded-full bg-paper-deep text-body">{activityIcon(a)}</span>
                <span className="min-w-0 flex-1 pt-1 text-[13px] break-words text-ink">{activityLine(a)}</span>
                <time dateTime={a.at} className="shrink-0 pt-1 text-[12.5px] whitespace-nowrap text-faint tabular-nums">
                  {shortDate(a.at)}
                </time>
              </li>
            ))}
          </ol>
        ) : (
          <p className="py-2 text-[13px] text-faint">Nothing yet</p>
        )}
      </section>
    </div>
  );
}
