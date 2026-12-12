"use client";

// Home (docs/audienceful-gaps-plan.md G9): where the app opens. The Get started list until it's done; this week's
// meetings booked, form fills, people added and emails sent (from workspace_analytics, 189), each opening its page;
// what's next (upcoming meetings, scheduled sends, drafts not sent yet); and New form, New email, New newsletter.

import { useState } from "react";
import { newBlock, newSection, readEmailDoc } from "@/lib/design/email/doc";
import { Check, Plus } from "../../Icons";
import { askText } from "../Dialogs";
import { useAppCounts } from "../appCounts";
import { startTasks } from "../GetStarted";
import { analyticsKey, type Analytics } from "../emails/Analytics";
import { Button, ErrorNote, errorText, invalidate, must, Page, useQuery, type Route, type ViewProps } from "../ui";

const WEEK = "7";
const NEXT_LIMIT = 4;
const num = (x: number) => x.toLocaleString("en-US");
const when = (iso: string) => new Date(iso).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

type Next = {
  meetings: { id: string; start_at: string; guest_name: string | null; guest_email: string }[];
  scheduled: { id: string; name: string; send_at: string | null }[];
  drafts: { id: string; name: string; updated_at: string }[];
  draftCount: number;
};

export function HomeView(props: ViewProps) {
  const { sb, ws, role, navigate } = props;
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const a = useQuery(analyticsKey(ws.id, WEEK), async () => must(await sb.rpc("workspace_analytics", { p_ws: ws.id, p_days: Number(WEEK) })) as Analytics);
  const next = useQuery(`home_next:${ws.id}`, async (): Promise<Next> => {
    const now = new Date().toISOString();
    const [m, s, d] = await Promise.all([
      sb.from("meetings").select("id, start_at, guest_name, guest_email").eq("workspace_id", ws.id).eq("status", "booked").gte("start_at", now).order("start_at").limit(NEXT_LIMIT),
      sb.from("emails").select("id, name, send_at").eq("workspace_id", ws.id).eq("status", "scheduled").order("send_at").limit(NEXT_LIMIT),
      sb.from("emails").select("id, name, updated_at", { count: "exact" }).eq("workspace_id", ws.id).eq("kind", "broadcast").eq("status", "draft").order("updated_at", { ascending: false }).limit(NEXT_LIMIT),
    ]);
    return { meetings: must(m) ?? [], scheduled: must(s) ?? [], drafts: must(d) ?? [], draftCount: d.count ?? 0 } as Next;
  });
  const counts = useAppCounts(sb, ws.id).data?.start;
  const tasks = counts ? startTasks(counts) : [];
  const left = tasks.filter((t) => !t.done);
  const week = a.data?.week;

  const newEmail = async () => {
    setBusy("email");
    setError("");
    try {
      const doc = { ...readEmailDoc({}), sections: [newSection([newBlock("footer")])] };
      const id = must(await sb.rpc("email_draft_save", { p_ws: ws.id, p_id: null, p_name: "Untitled email", p_subject: "", p_preheader: "", p_doc: doc })) as string;
      invalidate(`email_campaigns:${ws.id}`);
      navigate("emails", `campaigns/${id}`);
    } catch (e) {
      setError(errorText(e));
      setBusy("");
    }
  };
  const newNewsletter = async () => {
    const name = (await askText("Name the newsletter", { placeholder: "Field Notes", ok: "Create" }))?.trim();
    if (!name) return;
    setBusy("newsletter");
    setError("");
    try {
      const id = must(await sb.rpc("publication_save", { p_ws: ws.id, p_topic: null, p_values: { name } })) as string;
      navigate("emails", `newsletters/${id}`);
    } catch (e) {
      setError(errorText(e));
      setBusy("");
    }
  };

  const tiles: { label: string; n: number | undefined; go: [Route, string] }[] = [
    { label: "Meetings booked", n: week?.meetings, go: ["scheduling", "upcoming"] },
    { label: "Form fills", n: week?.fills, go: ["forms", ""] },
    { label: "People added", n: week?.people, go: ["emails", "audiences"] },
    { label: "Emails sent", n: week?.sent, go: ["emails", "analytics"] },
  ];

  return (
    <Page
      title="Home"
      actions={
        <span className="flex flex-wrap items-center gap-2">
          <Button variant="ghost" size="sm" onClick={() => navigate("forms", "new")}>
            <Plus size={14} /> New form
          </Button>
          <Button variant="ghost" size="sm" onClick={() => void newEmail()} busy={busy === "email"}>
            {busy === "email" ? null : <Plus size={14} />} New email
          </Button>
          {role === "owner" ? (
            <Button variant="ghost" size="sm" onClick={() => void newNewsletter()} busy={busy === "newsletter"}>
              {busy === "newsletter" ? null : <Plus size={14} />} New newsletter
            </Button>
          ) : null}
        </span>
      }
    >
      <div className="mx-auto flex w-full max-w-5xl min-w-0 flex-col gap-5">
        <ErrorNote message={error || a.error || next.error || ""} onClose={error ? () => setError("") : undefined} />
        {left.length ? (
          <section aria-label="Get started" className="flex min-w-0 flex-col gap-3 rounded-xl bg-card p-5 shadow-rest">
            <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
              <h2 className="text-[14px] font-medium text-ink">Get started</h2>
              <span className="text-[12.5px] text-muted tabular-nums">
                {tasks.length - left.length} of {tasks.length} done
              </span>
            </div>
            <ul className="grid min-w-0 gap-1 sm:grid-cols-2">
              {tasks.map((t) => (
                <li key={t.key}>
                  <button type="button" onClick={() => navigate(t.go[0], t.go[1])} className="press flex w-full min-w-0 items-center gap-2.5 rounded-md px-2 py-2 text-left text-[13.5px] hover:bg-hover focus-visible:shadow-focus">
                    <span className={`flex size-4 shrink-0 items-center justify-center rounded-full ${t.done ? "bg-sage text-paper" : "shadow-outline"}`}>{t.done ? <Check size={10} /> : null}</span>
                    <span className={`min-w-0 ${t.done ? "text-faint line-through" : "text-ink"}`}>{t.label}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <section aria-label="This week" className="flex min-w-0 flex-col gap-3">
          <h2 className="text-[14px] font-medium text-ink">This week</h2>
          <ul className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {tiles.map((t) => (
              <li key={t.label}>
                <button type="button" onClick={() => navigate(t.go[0], t.go[1])} className="press flex w-full min-w-0 flex-col gap-2 rounded-2xl bg-card px-5 py-4 text-left shadow-rest hover:shadow-hover focus-visible:shadow-focus">
                  <span className="text-[12.5px] text-muted">{t.label}</span>
                  {t.n === undefined ? (
                    <span className="anim-shimmer inline-block h-7 w-12 rounded-full bg-paper-deep" />
                  ) : (
                    <span className="text-[30px] leading-none font-semibold tracking-[-0.04em] text-ink tabular-nums">{num(t.n)}</span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        </section>

        <div className="grid min-w-0 items-start gap-4 lg:grid-cols-3">
          <NextCard title="Upcoming meetings" empty="Nothing booked" more={() => navigate("scheduling", "upcoming")}>
            {(next.data?.meetings ?? []).map((m) => ({ key: m.id, name: m.guest_name || m.guest_email, sub: when(m.start_at) }))}
          </NextCard>
          <NextCard title="Scheduled sends" empty="Nothing scheduled" more={() => navigate("emails", "")}>
            {(next.data?.scheduled ?? []).map((e) => ({ key: e.id, name: e.name, sub: e.send_at ? when(e.send_at) : "", open: () => navigate("emails", `campaigns/${e.id}`) }))}
          </NextCard>
          <NextCard title={next.data?.draftCount ? `Drafts (${num(next.data.draftCount)})` : "Drafts"} empty="No drafts" more={() => navigate("emails", "")}>
            {(next.data?.drafts ?? []).map((e) => ({ key: e.id, name: e.name, sub: `Edited ${when(e.updated_at)}`, open: () => navigate("emails", `campaigns/${e.id}`) }))}
          </NextCard>
        </div>
      </div>
    </Page>
  );
}

function NextCard({ title, empty, more, children }: { title: string; empty: string; more: () => void; children: { key: string; name: string; sub: string; open?: () => void }[] }) {
  return (
    <section className="flex min-w-0 flex-col gap-2 rounded-xl bg-card p-5 shadow-rest">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <h2 className="text-[13.5px] font-medium text-ink">{title}</h2>
        <button type="button" onClick={more} className="text-[12.5px] text-muted underline-offset-2 hover:text-ink hover:underline">
          See all
        </button>
      </div>
      {children.length ? (
        <ul className="-mx-2 flex min-w-0 flex-col">
          {children.map((r) => (
            <li key={r.key} className="border-b border-line last:border-b-0">
              <button type="button" onClick={r.open ?? more} className="press flex w-full min-w-0 flex-col rounded-md px-2 py-2 text-left hover:bg-hover focus-visible:shadow-focus">
                <span className="min-w-0 text-[13.5px] text-ink">{r.name}</span>
                <span className="text-[12px] text-muted tabular-nums">{r.sub}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-[13px] text-muted">{empty}</p>
      )}
    </section>
  );
}
