"use client";

// The writer at full width (docs/newsletter-v3-plan.md, The writer), and the welcome email in the same writer with
// its On/Off switch. A post that was laid out in columns on the canvas stays there: the writer offers to open it.

import { useCallback, useEffect, useRef, useState } from "react";
import { canWrite } from "@/lib/newsletters/writerDoc";
import { readEmailDoc } from "@/lib/design/email/doc";
import { homePath } from "@/lib/newsletters/paths";
import { abTestLink } from "@/lib/newsletters/postTest";
import { welcomeBody } from "@/lib/newsletters/welcome";
import { UserError } from "@/lib/errors";
import { askConfirm } from "../../Dialogs";
import { toast } from "../../Toaster";
import { Button, ErrorNote, errorText, invalidate, Loading, must, Page, postJson, Toggle, useQuery } from "../../ui";
import { origin, overviewKey } from "../newsletterParts";
import { PostEditor, SaveNote, type Draft, type SaveState } from "./PostEditor";
import { PostMenu, SaveTemplateDialog } from "./Templates";
import { postsKey } from "./data";
import { WelcomeSeries } from "./WelcomeSeries";
import { writerAdds } from "./writerAdds";
import type { ShellProps } from "./Shell";

type Row = { id: string; name: string; subject: string; preheader: string | null; doc: unknown; status: string; draft_rev: number | null; group_id: string | null; ab_of?: string | null };
const COLUMNS = "id, name, subject, preheader, doc, status, draft_rev, group_id";
const POST_COLUMNS = `${COLUMNS}, ab_of`;

const toDraft = (r: Row, title = ""): Draft => ({ id: r.id, name: r.name, subject: r.subject || title, preheader: r.preheader ?? "", doc: readEmailDoc(r.doc, { allowHtml: true }), rev: r.draft_rev });

function useSaveState() {
  const [save, setSave] = useState<{ state: SaveState; words: number }>({ state: "saved", words: 0 });
  const onState = useCallback((state: SaveState, words: number) => setSave({ state, words }), []);
  const flush = useRef<() => Promise<void>>(async () => {});
  const onReady = useCallback((f: () => Promise<void>) => {
    flush.current = f;
  }, []);
  return { save, onState, flush, onReady };
}

/** A post that's no longer a draft opens where it is now. */
function Moved({ to, navigate }: { to: string; navigate: ShellProps["navigate"] }) {
  useEffect(() => navigate("emails", to), [to, navigate]);
  return <Loading />;
}

function Canvased({ props, row }: { props: ShellProps; row: Row }) {
  return (
    <div className="mx-auto flex max-w-[560px] flex-col items-start gap-3 rounded-xl bg-card p-6 shadow-rest">
      <p className="text-[15px] font-medium text-ink">This post is laid out in columns.</p>
      <p className="text-[13.5px] text-muted">Edit it on the canvas to keep its layout.</p>
      <Button onClick={() => props.navigate("emails", `campaigns/group/${row.group_id}`, `pick=${row.id}`)}>Open on the canvas</Button>
    </div>
  );
}

export function WriterScreen(props: ShellProps & { post: string }) {
  const { sb, pub, navigate, post } = props;
  const base = `newsletters/${pub.topic_id}`;
  const row = useQuery(`post_draft:${post}`, async () => must(await sb.from("emails").select(POST_COLUMNS).eq("id", post).maybeSingle()) as Row | null, { staleMs: 0 });
  const { save, onState, flush, onReady } = useSaveState();
  const [moving, setMoving] = useState(false);
  const [saving, setSaving] = useState(false);
  const title = typeof window === "undefined" ? "" : (new URLSearchParams(window.location.search).get("title") ?? "");
  const r = row.data;
  const back = { label: "Posts", onClick: () => navigate("emails", `${base}/posts`) };
  if (!row.loaded) return <Loading />;
  if (row.error) return <ErrorNote message={row.error} onRetry={row.reload} />;
  if (!r) return <ErrorNote message="This post was deleted." />;
  // Version B of a content test (207) goes back to its post's Publish step.
  const publishOf = r.ab_of ?? r.id;
  if (r.status !== "draft") return <Moved to={r.status === "scheduled" || r.ab_of ? `${base}/publish/${publishOf}` : `${base}/issues/${r.id}`} navigate={navigate} />;
  const draft = toDraft(r, title);
  const next = async () => {
    setMoving(true);
    await flush.current();
    invalidate(postsKey(pub.topic_id));
    navigate("emails", `${base}/publish/${publishOf}`);
  };
  return (
    <Page
      title={r.ab_of ? "Version B" : r.subject || "New post"}
      back={r.ab_of ? { label: "Publish", onClick: () => navigate("emails", `${base}/publish/${publishOf}`) } : back}
      actions={
        <>
          <SaveNote state={save.state} words={save.words} />
          <PostMenu onSaveTemplate={() => setSaving(true)} />
          <Button onClick={() => void next()} busy={moving} disabled={save.state === "conflict"}>
            Continue
          </Button>
        </>
      }
    >
      {saving ? (
        <SaveTemplateDialog
          sb={sb}
          ws={props.ws}
          topicId={pub.topic_id}
          onClose={() => setSaving(false)}
          read={async () => {
            await flush.current();
            const now = must(await sb.from("emails").select("subject, preheader, doc").eq("id", post).maybeSingle()) as { subject: string; preheader: string | null; doc: unknown } | null;
            return { subject: now?.subject ?? "", preheader: now?.preheader ?? "", doc: readEmailDoc(now?.doc ?? {}, { allowHtml: true }) };
          }}
        />
      ) : null}
      {save.state === "conflict" ? <ErrorNote message="Someone else changed this post. Reload to see their copy." onRetry={() => window.location.reload()} /> : null}
      {canWrite(draft.doc) ? (
        <PostEditor
          {...props}
          draft={draft}
          subscribeUrl={`${origin()}${homePath(pub.slug)}`}
          topicId={pub.topic_id}
          onAbTest={async (titles) => {
            await flush.current();
            const to = abTestLink(pub.topic_id, r.id, titles);
            navigate("emails", to.path, to.query);
          }}
          onSent={() => navigate("emails", `${base}/issues/${r.id}`)}
          onState={onState}
          onReady={onReady}
          dirtyOnOpen={draft.subject !== r.subject}
          adds={() => writerAdds(sb, pub.topic_id, pub.slug)}
        />
      ) : (
        <Canvased props={props} row={r} />
      )}
    </Page>
  );
}

// The welcome email ----------------------------------------------------------------------------------------------------

type Welcome = { id: string; status: string; subject: string | null; sent: number; opened: number } | null;

export function WelcomeScreen(props: ShellProps) {
  const { sb, ws, pub, navigate, session } = props;
  const base = `newsletters/${pub.topic_id}`;
  const wf = useQuery(`publication_welcome:${pub.topic_id}:${pub.welcome_workflow ?? ""}`, async () => must(await sb.rpc("publication_welcome", { p_topic: pub.topic_id })) as Welcome);
  const [step, setStep] = useState<string | null>(null);
  const mail = useQuery(wf.data && step ? `welcome_email:${wf.data.id}:${step}` : null, async () => must(await sb.from("emails").select(COLUMNS).eq("workflow_id", wf.data!.id).eq("step_id", step!).eq("kind", "journey").maybeSingle()) as Row | null, { staleMs: 0 });
  const { save, onState, flush, onReady } = useSaveState();
  const pick = useCallback((next: string) => void flush.current().then(() => setStep(next)), [flush]);
  const [edited, setEdited] = useState(false);
  const onWelcomeState = useCallback(
    (state: SaveState, words: number) => {
      onState(state, words);
      if (state === "saving") setEdited(true);
    },
    [onState],
  );
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy("");
    }
  };
  const back = { label: pub.name, onClick: () => navigate("emails", base) };
  const add = () =>
    run("add", async () => {
      if (!pub.list_id) throw new UserError("This newsletter has no subscriber list.");
      const body = welcomeBody(pub.list_id, pub.name, pub.archive_on ? `${origin()}${homePath(pub.slug)}` : null);
      const saved = must(await sb.rpc("workflow_save", { p_ws: ws.id, p_id: null, p_name: `Welcome to ${pub.name}`, p_draft: body, p_revision: null })) as { id: string };
      must(await sb.rpc("publication_save", { p_ws: ws.id, p_topic: pub.topic_id, p_values: { welcome_workflow: saved.id } }));
      invalidate(overviewKey(ws.id));
      props.reload();
      wf.reload();
    });
  const publish = (note: string) =>
    run("publish", async () => {
      await flush.current();
      await postJson(session, "/api/workflows/publish", { workflowId: wf.data!.id, note });
      setEdited(false);
      toast("The welcome email is live");
      invalidate(overviewKey(ws.id));
      wf.reload();
    });
  const turn = async (on: boolean) => {
    if (on) return publish("Turned on from Newsletters");
    if (!(await askConfirm("Turn off the welcome email?", { body: "New subscribers won't get it until you turn it back on.", ok: "Turn off" }))) return;
    await run("off", async () => {
      must(await sb.rpc("workflow_set_status", { p_id: wf.data!.id, p_status: "paused" }));
      invalidate(overviewKey(ws.id));
      wf.reload();
    });
  };
  if (!wf.loaded) return <Loading />;
  if (wf.error) return <ErrorNote message={wf.error} onRetry={wf.reload} />;
  if (!wf.data)
    return (
      <Page title="Welcome email" back={back}>
        <div className="mx-auto flex max-w-[560px] flex-col items-start gap-3 rounded-xl bg-card p-6 shadow-rest">
          <p className="text-[15px] font-medium text-ink">Greet every new subscriber.</p>
          <ErrorNote message={error} onClose={() => setError("")} />
          <Button onClick={() => void add()} busy={busy === "add"}>
            Write a welcome email
          </Button>
        </div>
      </Page>
    );
  const live = wf.data.status === "live";
  const r = mail.data;
  return (
    <Page
      title="Welcome email"
      back={back}
      actions={
        <>
          {r ? <SaveNote state={save.state} words={save.words} /> : null}
          <span className="flex items-center gap-2 text-[13px] text-ink">
            <Toggle label="Welcome email on" on={live} disabled={!!busy} onChange={(v) => void turn(v)} />
            {live ? "On" : "Off"}
          </span>
          {live && edited ? (
            <Button onClick={() => void publish("Edited from Newsletters")} busy={busy === "publish"}>
              Publish changes
            </Button>
          ) : null}
          <Button variant="ghost" onClick={() => navigate("emails", `automations/${wf.data!.id}`)}>
            Open workflow
          </Button>
        </>
      }
    >
      <ErrorNote message={error} onClose={() => setError("")} />
      <WelcomeSeries
        sb={sb}
        ws={ws.id}
        topic={pub.topic_id}
        wfId={wf.data.id}
        picked={step}
        onPick={pick}
        onSaved={() => {
          setEdited(true);
          mail.reload();
        }}
      />
      {step && !mail.loaded ? <Loading /> : null}
      {step && mail.loaded && !r ? <ErrorNote message="This welcome workflow has no email yet. Add one in the workflow." /> : null}
      {r && canWrite(readEmailDoc(r.doc)) ? (
        <PostEditor key={r.id} {...props} draft={toDraft(r)} titleLabel="Subject" subtitleLabel="Preview text" onSent={() => mail.reload()} onState={onWelcomeState} onReady={onReady} />
      ) : null}
      {r && !canWrite(readEmailDoc(r.doc)) ? <Canvased props={props} row={r} /> : null}
    </Page>
  );
}
