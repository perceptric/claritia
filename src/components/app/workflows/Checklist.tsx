"use client";

// What a workflow still needs before it can go live (docs/b2b-workflows.md), beside its canvas. It's read from
// the draft and the workspace, so it works for every workflow: the details its emails leave open, filled in once for
// all of them; links that open nothing yet; the form it starts on and the ones its emails link to; the list or the
// event that starts it; the address it sends from; where the alerts go; and a test of every email to the person setting
// it up. Each line has the one thing that settles it.

import type { Session, SupabaseClient } from "@supabase/supabase-js";
import { useState } from "react";
import type { ViewProps } from "../ui";
import { readCalendar, wantsCalendar, withCalendar } from "@/lib/studio/calendar";
import { blanksIn, dateWords, EVENT_DATE, eventDate, fillBlanks, fillLinks, openLinks, setEventDate } from "@/lib/workflows/blanks";
import { leftOutWords } from "@/lib/emails/campaignRule";
import { linkedForms } from "@/lib/workflows/formLinks";
import { RECIPES } from "@/lib/workflows/recipes";
import { emailSteps, withFooter } from "@/lib/workflows/stepEmails";
import { walk } from "@/lib/workflows/tree";
import type { Body } from "@/lib/workflows/types";
import { Check } from "../../Icons";
import { DatePick, isoDay } from "../DatePick";
import { BoxIcon, FieldName } from "../fieldIcons";
import { formsChanged } from "../templates/formsChanged";
import { Button, ErrorNote, errorText, Input, must, postJson, useQuery } from "../ui";
import type { Names } from "./model";

type FormRow = { id: string; name: string; status: string; draft: { page?: { html?: string } | null } | null; draft_rev: number; brand_kit_id: string | null };
/** A list's contacts, and how many of them the emails can go to (email_campaign_preview). */
type Reach = { total: number; ready: number; suppressed: number; no_consent: number; not_subscribed: number; invalid: number };
type Ready = { from: string | null; verified: boolean; paused: boolean; slack: string | null; slackOffered: boolean };
/** An example for each blank a complete workflow leaves, shown in its empty box. */
const EXAMPLES: Record<string, string> = Object.assign({}, ...RECIPES.map((r) => r.blanks));

const count = (n: number) => `${n.toLocaleString("en-US")} ${n === 1 ? "contact" : "contacts"}`;

/** `done` null while it's read; `optional` lines never hold the workflow back. */
function Item({ done, optional, title, line, children }: { done: boolean | null; optional?: boolean; title: string; line?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <li className="flex min-w-0 gap-3 border-b border-line py-4 last:border-b-0">
      <span
        role="img"
        aria-label={done ? "Done" : optional ? "Optional" : "To do"}
        className={`mt-px flex size-[18px] shrink-0 items-center justify-center rounded-full transition-colors duration-[var(--duration-calm)] ${done ? "bg-signal text-card" : "shadow-outline"}`}
      >
        {done ? <Check size={11} className="anim-pop" /> : null}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="text-[14px] font-medium break-words text-ink">{title}</span>
        {line ? <span className="text-[13px] leading-5 break-words text-muted">{line}</span> : null}
        {children ? <div className="mt-2 flex min-w-0 flex-col items-start gap-3">{children}</div> : null}
      </div>
    </li>
  );
}

export function Checklist({ sb, session, ws, role, workflowId, body, names, live, onChange, onApi, navigate }: { sb: SupabaseClient; session: Session; ws: string; role: string; workflowId: string; body: Body; names: Names; /** Whether a version of it is live. */ live: boolean; onChange: (b: Body) => void; /** Opens the call an event trigger waits for. */ onApi: () => void; navigate: ViewProps["navigate"] }) {
  const [values, setValues] = useState<Record<string, string>>({});
  const [link, setLink] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [tested, setTested] = useState(0);

  const date = eventDate(body);
  // The date has its own line: it moves the waits as well as the words.
  const blanks = blanksIn(body).filter((b) => date === null || b.name !== EVENT_DATE);
  const links = openLinks(body);
  // The line stays after it's settled, with its check.
  const [had] = useState({ blanks: blanks.length > 0, links: links > 0 });
  const mails = emailSteps(body);
  const t = body.trigger;
  const startIds = t.kind === "form" ? t.forms : [];
  const formIds = [...new Set([...startIds, ...linkedForms(body)])];
  const listId = t.kind === "list" ? t.lists[0] : undefined;
  let alerts = false;
  walk(body.steps, (s) => void (alerts ||= s.kind === "slack"));

  const ready = useQuery(`workflow_ready:${ws}`, () => postJson<Ready>(session, "/api/workflows/ready", { workspaceId: ws }));
  const forms = useQuery(`workflow_forms:${ws}:${formIds.join()}`, async () => (formIds.length ? ((must(await sb.from("forms").select("id, name, status, draft, draft_rev, brand_kit_id").in("id", formIds)) ?? []) as FormRow[]) : []));
  const draftForm = forms.data?.find((f) => f.status === "draft");
  const reach = useQuery(listId ? `email_campaign_preview:${ws}:list:${listId}` : null, async () => must(await sb.rpc("email_campaign_preview", { p_ws: ws, p_rule: { groups: [{ match: "all", exclude: false, conds: [{ kind: "list", op: "is", list: listId }] }] }, p_topic: null, p_important: false })) as Reach);
  // A published form is only changed by whoever opens it, so its missing calendar is said, not filled in.
  const bare = (f: FormRow) => !!body.stopOn && wantsCalendar(f.draft?.page?.html ?? "");
  const r = ready.data;
  const sender = r ? !!r.from && r.verified && !r.paused : null;

  const run = async (what: string, fn: () => Promise<void>) => {
    setBusy(what);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(errorText(e));
    }
    setBusy(null);
  };
  const filled = Object.values(values).some((v) => v.trim());
  const calendar = readCalendar(link);

  const needed = [...(date === null ? [] : [!!date]), blanks.length === 0, links === 0, ...(formIds.length ? [!!forms.data && !draftForm] : []), !!sender];
  const left = needed.filter((x) => !x).length;

  return (
    <div className="flex min-w-0 flex-col">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-[16px] font-semibold text-ink">Setup</h3>
        <span className="text-[13px] text-muted" role="status">
          {left ? `${left} remaining` : "Ready"}
        </span>
      </div>
      <div aria-hidden="true" className="mt-3 h-1 overflow-hidden rounded-full bg-data-soft">
        <span className="block h-full origin-left rounded-full bg-data transition-transform duration-[var(--duration-slow)] ease-out motion-reduce:transition-none" style={{ transform: `scaleX(${(needed.length - left) / needed.length})` }} />
      </div>
      <ErrorNote message={error || (ready.error ? ready.error : "")} className="mt-3" onClose={error ? () => setError("") : undefined} />
      <ul className="flex flex-col">
        {date !== null ? (
          <Item done={!!date} title="Event date" line={date ? `${dateWords(date)}, in every email and reminder.` : "Used in every email and reminder."}>
            <DatePick label="Event date" value={date} min={isoDay(new Date())} onChange={(d) => d && onChange(setEventDate(body, d))} />
          </Item>
        ) : null}
        {had.blanks || blanks.length ? (
          <Item done={!blanks.length} title="Your details" line={blanks.length ? "Filled in once, used in every email." : "Used in every email."}>
            {blanks.length ? (
              <form
                className="flex w-full min-w-0 flex-col gap-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!filled) return;
                  onChange(fillBlanks(body, values));
                  setValues({});
                }}
              >
                {blanks.map((b) => (
                  <label key={b.name} className="flex min-w-0 flex-col gap-1.5">
                    <FieldName>{b.name}</FieldName>
                    <Input value={values[b.name] ?? ""} onChange={(e) => setValues({ ...values, [b.name]: e.target.value })} placeholder={EXAMPLES[b.name] ?? ""} maxLength={300} className="h-10 w-full" />
                  </label>
                ))}
                <Button size="sm" type="submit" disabled={!filled} className="self-start">
                  Add to emails
                </Button>
              </form>
            ) : null}
          </Item>
        ) : null}
        {had.links || links ? (
          <Item done={!links} title="Booking calendar" line={links ? `${links} ${links === 1 ? "email has" : "emails have"} a button with no link.` : "Every button opens a link."}>
            {links ? (
              <form
                className="flex w-full min-w-0 flex-col items-start gap-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!calendar) return;
                  // The emails and the form's thank-you take the same calendar.
                  void run("calendar", async () => {
                    for (const f of (forms.data ?? []).filter((x) => x.status === "draft" && bare(x)))
                      must(await sb.rpc("form_save", { p_id: f.id, p_name: f.name, p_draft: { ...f.draft, page: { ...f.draft!.page, html: withCalendar(f.draft!.page!.html!, calendar) } }, p_rev: f.draft_rev, p_brand_kit: f.brand_kit_id }));
                    onChange(fillLinks(body, "calendar" in calendar ? calendar.calendar : calendar.link));
                    await forms.reload();
                  });
                }}
              >
                <BoxIcon label="Calendar link">
                  <Input value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://calendly.com/yourcompany/demo" aria-label="Calendar link" className="h-10 w-full pl-10" />
                </BoxIcon>
                <Button size="sm" type="submit" busy={busy === "calendar"} disabled={!calendar || !forms.data}>
                  Add calendar
                </Button>
              </form>
            ) : null}
          </Item>
        ) : null}
        {t.kind === "list" && listId ? (
          <Item done={live && (reach.data?.total ?? 0) > 0} optional title={names.lists?.find((l) => l.id === listId)?.name ?? "Contact list"} line={live ? `${count(reach.data?.total ?? 0)} on the list.` : "Contacts added after publishing start the workflow."}>
            {reach.data && reach.data.total > reach.data.ready ? <span className="text-[13px] leading-5 break-words text-body">{`${leftOutWords(reach.data).join(", ")}: no emails.`}</span> : null}
            <Button size="sm" variant="ghost" onClick={() => navigate("emails", `list:${listId}`)}>
              Open list
            </Button>
          </Item>
        ) : null}
        {t.kind === "event" && t.name ? (
          <Item done={!!names.apiEvents?.some((e) => e.name === t.name)} optional title="API event" line={names.apiEvents?.some((e) => e.name === t.name) ? `${t.name} was received.` : `Your system sends ${t.name} for each contact. Contacts without consent get no emails.`}>
            <Button size="sm" variant="ghost" onClick={onApi}>
              Open API call
            </Button>
          </Item>
        ) : null}
        {formIds.map((fid) => {
          const f = forms.data?.find((x) => x.id === fid);
          const starting = startIds.includes(fid);
          const open = (
            <Button size="sm" variant="ghost" onClick={() => navigate("forms", fid)}>
              Open form
            </Button>
          );
          const noCalendar = !!f && links === 0 && bare(f);
          return (
            <Item key={fid} done={forms.data ? !!f && f.status !== "draft" : null} title={starting ? "Form" : (f?.name ?? "Linked form")} line={!f ? undefined : f.status === "draft" ? (starting ? `${f.name} is a draft. Leads arrive once it's published.` : "A draft. The emails link to it.") : noCalendar ? "Published, with no calendar on its thank-you page." : "Published."}>
              {f?.status === "draft" ? (
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    busy={busy === fid}
                    onClick={() =>
                      void run(fid, async () => {
                        await postJson(session, "/api/forms/publish", { workspaceId: ws, id: fid });
                        formsChanged(ws);
                        await forms.reload();
                      })
                    }
                  >
                    Publish form
                  </Button>
                  {open}
                </div>
              ) : noCalendar ? (
                open
              ) : null}
            </Item>
          );
        })}
        <Item done={sender} title="Sender" line={!r ? undefined : !r.from ? "Emails are sent from your own domain." : r.paused ? "Sending is paused." : r.verified ? r.from : `${r.from.split("@")[1]} isn't verified yet.`}>
          {r && !sender ? (
            <Button size="sm" variant="ghost" onClick={() => navigate("emails", "domains")}>
              {r.from ? "Open domains" : "Add domain"}
            </Button>
          ) : null}
        </Item>
        {alerts ? (
          <Item done={r ? true : null} title={startIds.length ? "Lead alerts" : "Team alerts"} line={!r ? undefined : r.slack ? `Sent in Slack, ${r.slack}.` : "Sent by email."}>
            {r && !r.slack && r.slackOffered && role === "owner" ? (
              <Button size="sm" variant="ghost" busy={busy === "slack"} onClick={() => void run("slack", async () => window.location.assign((await postJson<{ url: string }>(session, "/api/slack/install", { workspaceId: ws, workflowId })).url))}>
                Connect Slack
              </Button>
            ) : null}
          </Item>
        ) : null}
        <Item done={tested > 0} optional title="Test emails" line={tested ? `${tested} sent to ${session.user.email}.` : `All ${mails.length} emails, sent to ${session.user.email}.`}>
          {sender ? (
            <Button
              size="sm"
              variant="ghost"
              busy={busy === "test"}
              onClick={() =>
                void run("test", async () => {
                  setTested(0);
                  // One after another, so they arrive in the workflow's order.
                  for (const [i, s] of mails.entries()) {
                    if (s.email.doc) await postJson(session, "/api/email/test", { workspaceId: ws, subject: s.email.subject, doc: withFooter(s.email.doc) });
                    setTested(i + 1);
                  }
                })
              }
            >
              Send test emails
            </Button>
          ) : null}
        </Item>
      </ul>
    </div>
  );
}
