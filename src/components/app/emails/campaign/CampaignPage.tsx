"use client";

// A campaign's own page (docs/campaign-page-plan.md), laid out like Conversion's: the name with its status, Send test
// and Send (or Schedule) on the right, and four tabs. Overview holds every setting, who gets it included; Design
// opens the email in the full-window editor (canvas/EmailCanvasPage.tsx, group em:<id>), whose Done comes back here; Performance and Recipients show what happened once it's sent. A draft opens on
// Overview, a sent email on Performance; each tab has its own address (campaigns/<id>/<tab>).
//
// The shell owns the draft and its settings so every tab sees the same email: changes to the subject, preview text or
// blocks save with email_draft_save 800 ms after the last one (someone else's save since this page read it is refused,
// and the page takes their copy); settings save with email_setup_save 500 ms after the last one. Send saves what's
// left, asks once, and runs /api/emails/send with setup: true, which reads who gets it from the saved settings. It
// stops when a save failed or the saved copy isn't the one on screen. After it's sent the page pauses, resumes and
// cancels it.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { readEmailDoc, type EmailDoc } from "@/lib/design/email/doc";
import { withCap } from "@/lib/emails/campaignRule";
import { checkRule } from "@/lib/emails/segmentSql";
import type { CampaignTab } from "@/lib/nav";
import { keepSaving, savesDone } from "@/lib/emails/leaving";
import { askConfirm } from "../../Dialogs";
import { useNow } from "../../people";
import { dbError } from "@/lib/errors";
import { sameJson } from "@/lib/sameJson";
import { toast } from "../../Toaster";
import { abBody, abInTest, readAb, type AbState } from "../AbTest";
import { CAMPAIGN_LABEL, CAMPAIGN_TONE } from "../Campaigns";
import { Badge, Button, ErrorNote, errorText, invalidate, Loading, must, Page, postJson, Tabs, useQuery, type ViewProps } from "../../ui";
import { Overview } from "./Overview";
import { Performance, resultsKey, useResults } from "./Performance";
import { readiness, replyOk, sendAtOf } from "./ready";
import { Recipients } from "./Recipients";
import type { CampaignProps, CampaignRow, Preview, Sender, Setup } from "./types";

const COLS = "id, name, subject, preheader, doc, status, group_id, setup, draft_rev, send_at, from_name, from_email, reply_to, audience";
const DRAFT_SAVE_MS = 800;
const SETUP_SAVE_MS = 500;
const TABS: { value: CampaignTab; label: string }[] = [
  { value: "overview", label: "Overview" },
  { value: "design", label: "Design" },
  { value: "performance", label: "Performance" },
  { value: "recipients", label: "Recipients" },
];
const n = (x: number) => x.toLocaleString("en-US");
/** Still has emails to send, so it can be paused, resumed or canceled. */
const UNSENT = new Set(["scheduled", "sending", "testing", "paused"]);
export const campaignKey = (id: string) => `campaign:${id}`;

export function CampaignPage(props: ViewProps & { emailId: string; tab?: CampaignTab }) {
  const { sb, ws, navigate, emailId } = props;
  const row = useQuery(campaignKey(emailId), async () => (await savesDone(), must(await sb.from("emails").select(COLS).eq("id", emailId).eq("workspace_id", ws.id).eq("kind", "broadcast").maybeSingle()) as CampaignRow | null), { staleMs: 0 });
  // Counts the times the page starts over on a copy saved elsewhere.
  const [copy, setCopy] = useState(0);
  const setRow = row.set;
  const adopt = useCallback(
    (r: CampaignRow) => {
      setRow(r);
      setCopy((c) => c + 1);
    },
    [setRow],
  );
  const back = { label: "Emails", onClick: () => navigate("emails", "campaigns") };
  if (row.error) return <ErrorNote message={row.error} onRetry={row.reload} />;
  if (!row.loaded) return <Loading />;
  if (!row.data)
    return (
      <Page title="Campaign" back={back}>
        <ErrorNote message="This email no longer exists." />
      </Page>
    );
  return <Loaded key={`${row.data.id}:${row.data.status}:${copy}`} {...props} row={row.data} reload={row.reload} adopt={adopt} />;
}

function Loaded(props: ViewProps & { emailId: string; tab?: CampaignTab; row: CampaignRow; reload: () => void; adopt: (r: CampaignRow) => void }) {
  const { sb, session, ws, navigate, row, reload, adopt } = props;
  const draft = row.status === "draft";
  const tab = props.tab && props.tab !== "design" ? props.tab : draft ? "overview" : "performance";
  const now = useNow();

  // The draft ---------------------------------------------------------------------------------------------------------
  const [subject, setSubject] = useState(row.subject ?? "");
  const [preheader, setPreheader] = useState(row.preheader ?? "");
  const [doc, setDoc] = useState<EmailDoc>(() => readEmailDoc(row.doc ?? {}, { allowHtml: true }));
  const [name, setName] = useState(row.name);
  const rev = useRef(row.draft_rev);
  const dirty = useRef(false);
  const draftTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef({ subject, preheader, doc, name });
  useLayoutEffect(() => {
    latest.current = { subject, preheader, doc, name };
  });

  const readRow = useCallback(async () => must(await sb.from("emails").select(COLS).eq("id", row.id).eq("workspace_id", ws.id).maybeSingle()) as CampaignRow | null, [sb, row.id, ws.id]);
  // One save at a time, in order. Resolves to whether the draft is saved.
  const saving = useRef<Promise<boolean>>(Promise.resolve(true));
  const saveDraft = useCallback(() => {
    if (draftTimer.current) clearTimeout(draftTimer.current);
    draftTimer.current = null;
    const run = async (): Promise<boolean> => {
      if (!dirty.current || !draft) return true;
      dirty.current = false;
      const d = latest.current;
      try {
        const { error } = await sb.rpc("email_draft_save", { p_ws: ws.id, p_id: row.id, p_name: d.name, p_subject: d.subject, p_preheader: d.preheader, p_doc: { ...d.doc, settings: { ...d.doc.settings, preheader: d.preheader } }, p_rev: rev.current });
        if (!error) {
          rev.current += 1;
          return true;
        }
        if (!error.message.includes("Changed elsewhere")) throw dbError(error);
        const now = await readRow();
        if (now) adopt(now);
        toast("Another user updated this email. Showing the latest version.");
      } catch (e) {
        dirty.current = true;
        toast({ text: errorText(e), tone: "error" });
      }
      return false;
    };
    saving.current = saving.current.then(run);
    return saving.current;
  }, [sb, ws.id, row.id, draft, readRow, adopt]);

  const edit = useCallback(
    (p: { subject?: string; preheader?: string; doc?: EmailDoc }) => {
      if (!draft) return;
      if (p.subject !== undefined) setSubject(p.subject);
      if (p.preheader !== undefined) setPreheader(p.preheader);
      if (p.doc !== undefined) setDoc(p.doc);
      dirty.current = true;
      if (draftTimer.current) clearTimeout(draftTimer.current);
      draftTimer.current = setTimeout(() => void saveDraft(), DRAFT_SAVE_MS);
    },
    [draft, saveDraft],
  );
  const rename = async (v: string) => {
    setName(v);
    latest.current = { ...latest.current, name: v };
    dirty.current = true;
    await saveDraft();
    invalidate(`email_campaigns:${ws.id}`);
  };

  // The settings ------------------------------------------------------------------------------------------------------
  const [setup, setSetup] = useState<Setup>(row.setup ?? {});
  const pending = useRef<Setup>({});
  const setupTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const settling = useRef<Promise<boolean>>(Promise.resolve(true));
  const flushSetup = useCallback(() => {
    if (setupTimer.current) clearTimeout(setupTimer.current);
    setupTimer.current = null;
    const run = async (): Promise<boolean> => {
      const patch = pending.current;
      if (!Object.keys(patch).length || !draft) return true;
      pending.current = {};
      try {
        must(await sb.rpc("email_setup_save", { p_ws: ws.id, p_email: row.id, p_setup: patch }));
        return true;
      } catch (e) {
        pending.current = { ...patch, ...pending.current };
        toast({ text: errorText(e), tone: "error" });
        return false;
      }
    };
    settling.current = settling.current.then(run);
    return settling.current;
  }, [sb, ws.id, row.id, draft]);
  const saveSetup = useCallback(
    (patch: Setup) => {
      if (!draft) return;
      setSetup((s) => ({ ...s, ...patch }));
      pending.current = { ...pending.current, ...patch };
      // Half an address waits on the screen for the rest of it.
      if (!replyOk(pending.current.reply_to)) delete pending.current.reply_to;
      if (setupTimer.current) clearTimeout(setupTimer.current);
      setupTimer.current = setTimeout(() => void flushSetup(), SETUP_SAVE_MS);
    },
    [draft, flushSetup],
  );

  // Leaving saves what's left.
  useEffect(
    () => () => {
      keepSaving(saveDraft());
      keepSaving(flushSetup());
    },
    [saveDraft, flushSetup],
  );

  // The sender and who gets it ------------------------------------------------------------------------------------------
  const senderQ = useQuery(`email_sender:${ws.id}`, async () => must(await sb.rpc("email_sender_options", { p_ws: ws.id })) as Sender, { staleMs: 0 });
  const sender = senderQ.data ?? null;
  const from = useMemo(() => fromOf(setup, sender, row), [setup, sender, row]);
  const rule = setup.rule ? checkRule(setup.rule) : { rule: null };
  const ruleOk = "rule" in rule ? rule.rule : undefined;
  const previewQ = useQuery(
    draft && ruleOk !== undefined ? `email_campaign_preview:${ws.id}:${JSON.stringify(ruleOk)}:${setup.topic_id ?? ""}:${setup.important === true}` : null,
    async () => must(await sb.rpc("email_campaign_preview", { p_ws: ws.id, p_rule: ruleOk, p_topic: setup.topic_id ?? null, p_important: setup.important === true })) as Preview,
    { staleMs: 0 },
  );
  // Only this filter's own count: while a new one loads the last one's still in data.
  const preview = { data: previewQ.loaded && !previewQ.error && previewQ.data ? withCap(previewQ.data, setup) : null, error: ("error" in rule ? rule.error : "") || previewQ.error, reload: previewQ.reload };
  const ab = useMemo(() => readAb(setup.ab), [setup.ab]);
  const setAb = (x: AbState) => saveSetup({ ab: x });
  const ready = readiness({ subject, doc, sender, from, setup, preview: preview.data, previewError: preview.error, ab, now });

  // Send ----------------------------------------------------------------------------------------------------------------
  const [busy, setBusy] = useState<"" | "send" | "test">("");
  const when = setup.when ?? "now";
  const sendLabel = when === "later" ? "Schedule" : "Send";
  const send = async () => {
    if (ready.problem) return void toast({ text: ready.problem, tone: "error" });
    const people = preview.data?.ready ?? 0;
    const at = sendAtOf(setup, now);
    const words = at ? `Schedule for ${n(people)} ${people === 1 ? "contact" : "contacts"} on ${at.toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}` : `Send to ${n(people)} ${people === 1 ? "contact" : "contacts"} now`;
    const test = ab.on ? `A/B test with ${n(abInTest(ab, people))} contacts first. The winning version goes to the rest.` : undefined;
    if (!(await askConfirm(words, { ok: at ? "Schedule" : "Send now", body: test }))) return;
    setBusy("send");
    try {
      if (!(await saveDraft()) || !(await flushSetup())) return void setBusy("");
      const saved = await readRow();
      if (saved?.status !== "draft") {
        toast("This email was already sent or scheduled.");
        return void reload();
      }
      // What goes is the saved copy, so it has to be the one that was just confirmed.
      if (saved.draft_rev !== rev.current || !sameJson(saved.setup ?? {}, setup)) {
        toast("This email was updated elsewhere. Review the latest version, then send.");
        return adopt(saved);
      }
      await postJson<{ status: string }>(session, "/api/emails/send", {
        workspaceId: ws.id,
        emailId: row.id,
        setup: true,
        sendAt: at?.toISOString() ?? null,
        fromName: from.name.trim(),
        fromEmail: from.email,
        // Blank falls back to the workspace's reply-to, so "Same as from" names the address.
        replyTo: from.reply.trim() || from.email,
        spreadHours: when === "gradual" ? (setup.hours ?? DEFAULT_HOURS) : null,
        smart: when === "smart",
        ab: abBody(ab),
      });
      toast(at ? "Scheduled" : "Sending");
      invalidate(`email_campaigns:${ws.id}`);
      invalidate(resultsKey(row.id));
      navigate("emails", `campaigns/${row.id}/performance`);
      reload();
    } catch (e) {
      toast({ text: errorText(e), tone: "error" });
      setBusy("");
    }
  };
  const sendTest = async () => {
    setBusy("test");
    try {
      await postJson(session, "/api/email/test", { workspaceId: ws.id, subject, doc: { ...doc, settings: { ...doc.settings, preheader } }, fromName: from.name.trim(), fromEmail: from.email });
      toast("Test email sent");
    } catch (e) {
      toast({ text: errorText(e), tone: "error" });
    } finally {
      setBusy("");
    }
  };

  // Once it's sent ---------------------------------------------------------------------------------------------------------
  const counts = useResults(sb, ws.id, draft ? null : row.id).data?.counts ?? null;
  const status = draft ? "draft" : (counts?.status ?? row.status);
  const [acting, setActing] = useState(false);
  const act = async (fn: "pause" | "resume" | "cancel") => {
    if (fn === "cancel" && !(await askConfirm(`Cancel ${row.name}`, { body: "The email returns to draft and won't be sent.", ok: "Cancel sending", danger: true }))) return;
    setActing(true);
    try {
      must(fn === "cancel" ? await sb.rpc("email_campaign_cancel", { p_ws: ws.id, p_email: row.id }) : await sb.rpc("email_campaign_pause", { p_ws: ws.id, p_email: row.id, p_pause: fn === "pause" }));
      if (fn === "cancel") navigate("emails", `campaigns/${row.id}/overview`);
    } catch (e) {
      toast({ text: errorText(e), tone: "error" });
    } finally {
      setActing(false);
    }
    invalidate(`email_campaigns:${ws.id}`);
    invalidate(resultsKey(row.id));
    reload();
  };

  const openTab = (t: CampaignTab) => navigate("emails", `campaigns/${row.id}/${t}`);
  const shared: CampaignProps = { ...props, row, draft, subject, preheader, doc, edit, setup, saveSetup, from, sender, preview, ab, setAb, openTab };
  const BODY: Record<Exclude<CampaignTab, "design">, React.ReactNode> = {
    overview: <Overview {...shared} />,
    performance: <Performance {...shared} />,
    recipients: <Recipients {...shared} />,
  };

  return (
    <Page
      title={name}
      back={{ label: "Emails", onClick: () => navigate("emails", "campaigns") }}
      onRename={draft ? (v) => void rename(v) : undefined}
      badge={
        <Badge tone={CAMPAIGN_TONE[status] ?? "gray"} dot>
          {CAMPAIGN_LABEL[status] ?? status}
        </Badge>
      }
      actions={
        draft ? (
          <>
            <Button variant="ghost" onClick={() => void sendTest()} busy={busy === "test"}>
              Send test
            </Button>
            <Button onClick={() => void send()} busy={busy === "send"} title={ready.problem || undefined}>
              {sendLabel}
            </Button>
          </>
        ) : counts && UNSENT.has(status) ? (
          <>
            {counts.sent === 0 ? (
              <Button variant="ghost" onClick={() => void act("cancel")} disabled={acting}>
                Cancel sending
              </Button>
            ) : null}
            <Button variant="ghost" onClick={() => void act(status === "paused" ? "resume" : "pause")} disabled={acting}>
              {status === "paused" ? "Resume" : "Pause"}
            </Button>
          </>
        ) : null
      }
      flush
    >
      <div className="flex h-full min-h-0 flex-col">
        <div className="shrink-0 border-b border-line px-3 py-1.5">
          <Tabs value={tab} tabs={TABS} onChange={openTab} bare inline />
        </div>
        <div className="min-h-0 flex-1 overflow-auto" data-campaign-tab={tab}>
          {BODY[tab]}
        </div>
      </div>
    </Page>
  );
}

const DEFAULT_HOURS = 6;

/** The sender as it will go: the draft's own choices over Settings › Sender, on a verified domain. */
function fromOf(setup: Setup, sender: Sender | null, row: CampaignRow) {
  const [defLocal = "hello", defDomain = ""] = (row.from_email ?? sender?.from_email ?? "").split("@");
  const domains = sender?.domains ?? [];
  const domain = setup.from_domain ?? (domains.some((d) => d.domain === defDomain) ? defDomain : (domains[0]?.domain ?? ""));
  const local = setup.from_local ?? defLocal;
  const name = setup.from_name ?? row.from_name ?? sender?.from_name ?? "";
  // An earlier send of this draft with "Same as from" left the From address there.
  const reply = setup.reply_to ?? (row.reply_to && row.reply_to === row.from_email ? "" : row.reply_to) ?? sender?.reply_to ?? "";
  return { name, local, domain, email: domain ? `${local}@${domain}` : "", reply };
}
