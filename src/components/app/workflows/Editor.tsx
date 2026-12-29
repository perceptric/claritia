"use client";

// The Workflows editor (docs/enrich-workflows-reports.md 2.4): the column of cards on the left, the picked card's
// settings on the right. One reducer holds the draft and its undo history; the draft saves itself 800 ms after the
// last change, with the revision, so a second person's save shows as a conflict instead of being overwritten.

import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { cleanBody, goneProblems, problems as checkProblems } from "@/lib/workflows/check";
import { find } from "@/lib/workflows/tree";
import { newStep, type Body, type Step, type StepKind } from "@/lib/workflows/types";
import { FormIcon, History, ListIcon, Play, Redo, Trash, Undo } from "../../Icons";
import { eventOf, missingIn } from "@/lib/workflows/connect/events";
import { askConfirm } from "../Dialogs";
import { toast } from "../Toaster";
import { Badge, Button, ErrorBoundary, ErrorNote, IconButton, invalidate, Page, postJson, Segmented, setLeaveGuard, Toggle, useQuery, type Tone, type ViewProps } from "../ui";
import type { Loaded, Version } from "./data";
import { Flow, type Sel } from "./Flow";
import { StepPanel, TriggerPanel } from "./Inspector";
import { addStep, byId, duplicateStep, editorReducer, moveStep, nudge, patchStep, removeStep, startEditor } from "./model";
import { FlowCanvas } from "./FlowCanvas";
import { FormFlowPanel } from "./FormSteps";
import { flowOn, flowWord, setFlow } from "./formFlow";
import { StepTest } from "./StepTest";
import { previewHtml, shownParts, type CanvasKit } from "../emails/canvas/preview";
import { Checklist } from "./Checklist";
import { HistoryDrawer, PublishDialog, TryPanel, VersionsDrawer } from "./Panels";
import { useEmailCopies } from "./emailCopies";
import { designOf, emailSteps, sameEmail, withFooter } from "@/lib/workflows/stepEmails";
import { kitsBrandFirst } from "@/lib/brand/workspaceKit";
import { sampleData } from "@/lib/workflows/sampleData";
import { detailsOf, isTx, txEmails } from "@/lib/workflows/tx";
import { CallSheet } from "./CallSheet";
import { TxTest } from "./TxTest";
import { draftSync } from "@/lib/workflows/draftSync";
import { errorText } from "@/lib/attempt";
import { dbError } from "@/lib/errors";

type SaveState = "idle" | "saving" | "saved" | "retry" | "conflict";
const STATUS: Record<"draft" | "live" | "paused", [string, Tone]> = {
  draft: ["Draft", "gray"],
  live: ["Live", "green"],
  paused: ["Paused", "amber"],
};
const typing = (t: EventTarget | null) => !!(t as HTMLElement | null)?.closest?.("input, textarea, [contenteditable]");

export function WorkflowEditor({
  sb,
  session,
  ws,
  role,
  navigate,
  data,
  reload,
  patch,
  home,
}: Pick<ViewProps, "sb" | "session" | "ws" | "role" | "navigate"> & {
  data: Loaded;
  reload: () => Promise<void>;
  /** Change the loaded workflow on screen (a status flip shows at once). */
  patch?: (fn: (d: Loaded) => Loaded) => void;
  /** Where Back and Delete lead: Workflows, or the screen this editor sits in (Emails › Journeys). */
  home?: { label: string; go: () => void };
}) {
  const goHome = home?.go ?? (() => navigate("workflows"));
  const id = data.wf.id;
  const [st, dispatch] = useReducer(editorReducer, data.draft, startEditor);
  const [name, setName] = useState(data.wf.name);
  const [nameN, setNameN] = useState(0);
  const [sel, setSel] = useState<Sel | null>("trigger");
  const [error, setError] = useState("");
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [attempt, setAttempt] = useState(0);
  const [savedN, setSavedN] = useState(0);
  const [panel, setPanel] = useState<"try" | "history" | "versions" | "publish" | "api" | null>(null);
  const [lit, setLit] = useState<Set<string> | null>(null);
  const [viewing, setViewing] = useState<Version | null>(null);
  // The panel shows the picked node's settings or what it would do for one person (docs/email-unify-plan.md, E4).
  // A draft that never went live has its checklist too, and a complete workflow always does: its draft opens on it
  // (docs/b2b-workflows.md).
  const fresh = data.wf.live_version === null;
  const listed = (fresh || !!data.draft.stopOn) && !data.form && !isTx(data.draft) && emailSteps(data.draft).length > 0;
  const [tab, setTab] = useState<"checklist" | "settings" | "test">(listed && fresh && data.draft.stopOn ? "checklist" : "settings");

  const body = st.body;
  const gone = useMemo(() => goneProblems(body, data.words), [body, data.words]);
  const probs = useMemo(() => [...checkProblems(body), ...gone], [body, gone]);
  const edit = useCallback((b: Body, key?: string) => dispatch({ type: "set", body: b, key }), []);
  const sync = useCallback((fn: (b: Body) => Body) => dispatch({ type: "sync", fn }), []);
  // Each email step's editing copy on the Emails canvas (docs/email-unify-plan.md, E3).
  const revRef = useRef(data.wf.draft_revision);
  const mail = useEmailCopies({ sb, ws: ws.id, id, body, revRef, sync, readOnly: false });
  // Small pictures of the emails on their cards, in the brand kit they use.
  const kits = useQuery(`email_canvas_kits:${ws.id}`, async () => ((await kitsBrandFirst(sb, ws.id, "id, tokens, logo_url, design")).data ?? []) as CanvasKit[]);
  const samples = useMemo(() => sampleData(body), [body]);
  const thumbs = useMemo(() => {
    const out: Record<string, string> = {};
    if (!kits.data) return out;
    // With no logo, or no brand yet, an email says the team's name (loadKits in design/email/server.ts).
    const team = ws.name;
    const shown: CanvasKit[] = kits.data.length ? kits.data.map((k) => ({ ...k, brand_name: team })) : [{ id: "", tokens: null, logo_url: null, design: null, brand_name: team }];
    // A transactional email has no footer added, and shows its details as samples.
    const tx = txEmails(body);
    for (const s of emailSteps(body)) if (s.email.doc) out[s.id] = tx.has(s.id) ? shownParts(previewHtml({ doc: s.email.doc, status: "draft", html: "", sample_data: samples }, shown), samples) : previewHtml({ doc: withFooter(s.email.doc), status: "draft", html: "" }, shown);
    return out;
  }, [body, kits.data, ws.name, samples]);
  // Emails whose words differ from the live version's.
  const changedSinceLive = useMemo(() => {
    if (!data.live) return new Set<string>();
    const was = new Map(emailSteps(data.live).map((s) => [s.id, s]));
    return new Set(emailSteps(body).filter((s) => was.has(s.id) && !sameEmail(was.get(s.id)!.email, { subject: s.email.subject, doc: designOf(s.email) })).map((s) => s.id));
  }, [data.live, body]);

  // Autosave --------------------------------------------------------------------------------------------------------
  const n = st.n + nameN;
  const latest = useRef({ body, name, n });
  const savedRef = useRef(0);
  const inflight = useRef<Promise<boolean> | null>(null);
  useEffect(() => {
    latest.current = { body, name, n };
  });

  // Use the newer version: once it has been read, the editor starts from it in place (no remount).
  const [taking, setTaking] = useState(false);
  // Keep my changes: the next save goes through even though the draft changed elsewhere.
  const force = useRef(false);
  useEffect(() => {
    if (!taking || data.wf.draft_revision === revRef.current) return;
    setTaking(false);
    revRef.current = data.wf.draft_revision;
    dispatch({ type: "reset", body: data.draft });
    setName(data.wf.name);
    setNameN(0);
    savedRef.current = 0;
    setSavedN(0);
    setSaveState("idle");
  }, [taking, data]);

  const save = useCallback(async (): Promise<boolean> => {
    if (inflight.current) await inflight.current;
    const cur = latest.current;
    if (cur.n === savedRef.current) return true;
    const p = (async () => {
      setSaveState("saving");
      const { data: r, error: e } = await sb.rpc("workflow_save", {
        p_ws: ws.id,
        p_id: id,
        p_name: cur.name.trim() || "Untitled workflow",
        p_draft: cur.body,
        p_revision: force.current ? null : revRef.current,
      });
      if (!e && r) {
        force.current = false;
        revRef.current = (r as { revision: number }).revision;
        // The saved copy on screen keeps up, so opening this workflow again starts from this revision.
        const rev = revRef.current;
        patch?.((d) => ({ ...d, wf: { ...d.wf, draft_revision: rev, name: cur.name.trim() || "Untitled workflow" }, draft: cur.body }));
        savedRef.current = cur.n;
        setSavedN(cur.n);
        setAttempt(0);
        setSaveState("saved");
        return true;
      }
      if (e?.message.includes("Someone else")) {
        setSaveState("conflict");
        return false;
      }
      setSaveState("retry");
      setAttempt((a) => a + 1);
      return false;
    })();
    inflight.current = p;
    try {
      return await p;
    } finally {
      if (inflight.current === p) inflight.current = null;
    }
  }, [sb, ws.id, id, patch]);

  // A newer draft than the one on screen (the saved copy was old, or another tab saved): taken quietly when nothing
  // here is unsaved (draftSync.ts).
  useEffect(() => {
    if (taking) return;
    const unsaved = latest.current.n !== savedRef.current;
    if (draftSync({ server: data.wf.draft_revision, editor: revRef.current, unsaved, saving: !!inflight.current }) !== "take") return;
    revRef.current = data.wf.draft_revision;
    dispatch({ type: "reset", body: data.draft });
    setName(data.wf.name);
    setNameN(0);
    savedRef.current = 0;
    setSavedN(0);
  }, [data, taking]);

  useEffect(() => {
    if (saveState === "conflict" || saveState === "saving" || n === savedN) return;
    const t = setTimeout(() => void save(), saveState === "retry" ? Math.min(30_000, 2000 * 2 ** Math.max(0, attempt - 1)) : 800);
    return () => clearTimeout(t);
  }, [n, savedN, saveState, attempt, save]);

  useEffect(() => {
    setLeaveGuard(async () => {
      if (latest.current.n === savedRef.current) return true;
      if (await save()) return true;
      return askConfirm("Leave without saving", { ok: "Leave", danger: true });
    });
    const before = (e: BeforeUnloadEvent) => {
      if (latest.current.n !== savedRef.current) e.preventDefault();
    };
    window.addEventListener("beforeunload", before);
    return () => {
      setLeaveGuard(null);
      window.removeEventListener("beforeunload", before);
    };
  }, [save]);

  // Undo and redo from the keyboard.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== "z") return;
      if (typing(e.target) || document.querySelector('[aria-modal="true"]') || viewing) return;
      e.preventDefault();
      dispatch({ type: e.shiftKey ? "redo" : "undo" });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [viewing]);

  // Edits -------------------------------------------------------------------------------------------------------------
  const onAdd = (at: Parameters<typeof addStep>[1], kind: StepKind) => {
    const s = newStep(kind);
    edit(addStep(body, at, s));
    setSel(s.id);
  };
  const onRemove = async (sid: string) => {
    const w = find(body.steps, sid);
    const inside = w && "yes" in w.step ? w.step.yes.length + w.step.no.length : w && "a" in w.step ? w.step.a.length + w.step.b.length : 0;
    if (
      inside &&
      !(await askConfirm("Delete this step and its nested steps", {
        ok: "Delete",
        danger: true,
      }))
    )
      return;
    edit(removeStep(body, sid));
    if (sel === sid) setSel("trigger");
  };
  const onCopy = (sid: string) => {
    const r = duplicateStep(body, sid);
    edit(r.body);
    if (r.id) setSel(r.id);
  };
  /** Keys on the canvas: Delete removes the picked step, ⌘D copies it, Escape goes back to the trigger. */
  const canvasKey = (e: KeyboardEvent) => {
    if (viewing) return false;
    const step = sel && sel !== "trigger" ? sel : null;
    if (step && (e.key === "Delete" || e.key === "Backspace")) return (e.preventDefault(), void onRemove(step), true);
    if (step && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "d") return (e.preventDefault(), onCopy(step), true);
    if (e.key === "Escape" && step) return (setSel("trigger"), true);
    return false;
  };

  // Status ------------------------------------------------------------------------------------------------------------
  const setStatus = async (status: "live" | "paused") => {
    if (
      status === "paused" &&
      !(await askConfirm("Pause this workflow", {
        body: "Enrolled contacts hold their position until you resume.",
        ok: "Pause",
      }))
    )
      return;
    // The status shows at once; it goes back, with the error, if the change fails.
    const was = data.wf.status;
    patch?.((d) => ({ ...d, wf: { ...d.wf, status } }));
    const { error: e } = await sb.rpc("workflow_set_status", {
      p_id: id,
      p_status: status,
    });
    if (e) {
      patch?.((d) => ({ ...d, wf: { ...d.wf, status: was } }));
      return setError(errorText(dbError(e)));
    }
    invalidate(`workflows:${ws.id}`);
    if (!patch) await reload();
  };
  const del = async () => {
    if (
      !(await askConfirm(`Delete ${name || "this workflow"}`, {
        body: "Its run history is also deleted.",
        ok: "Delete",
        danger: true,
      }))
    )
      return;
    const { error: e } = await sb.rpc("workflow_delete", { p_id: id });
    if (e) return setError(errorText(dbError(e)));
    savedRef.current = latest.current.n;
    toast(`Deleted ${name || "the workflow"}`);
    goHome();
  };
  // A form's own workflow (234) is on or off, or waits for its form; it has no Draft or Pause.
  const form = data.form;
  const formDraft = form?.status === "draft";
  const [turning, setTurning] = useState(false);
  /** The draft and its emails' copies have both saved. Publish reads the copies. */
  const saveAll = async (): Promise<boolean> => {
    if (!(await save())) {
      setError("Not saved. Try again.");
      return false;
    }
    const ok = await mail.flush().catch(() => null);
    if (!ok) setError(ok === null ? "The email couldn't be saved. Try again." : "An email changed. Review it and try again.");
    return !!ok;
  };
  const turn = async (on: boolean) => {
    if (on ? !(await saveAll()) : !(await save())) return on ? undefined : setError("Not saved. Try again.");
    setError("");
    setTurning(true);
    const was = data.wf.status;
    if (!on) patch?.((d) => ({ ...d, wf: { ...d.wf, status: "paused" } }));
    try {
      const now = await setFlow({ sb, session, id, on, formDraft, stale: changed });
      patch?.((d) => ({ ...d, wf: { ...d.wf, status: now } }));
      toast(!on ? "Workflow off. No emails are sent" : formDraft ? "Activates when the form is published" : "On");
      invalidate(`workflows:${ws.id}`);
      await reload();
    } catch (e) {
      patch?.((d) => ({ ...d, wf: { ...d.wf, status: was } }));
      setError(errorText(e));
    } finally {
      setTurning(false);
    }
  };
  const openPublish = async () => {
    setError("");
    if (!(await saveAll())) return;
    if (form) {
      setTurning(true);
      try {
        await postJson(session, "/api/workflows/publish", { workflowId: id });
        toast("Published");
        await reload();
      } catch (e) {
        setError(errorText(e));
      } finally {
        setTurning(false);
      }
      return;
    }
    // Live, and an email now needs a detail the app doesn't send: it would stop.
    const sent = data.wf.status === "live" && body.trigger.kind === "event" ? data.names.appEvents?.find((e) => e.name === eventOf(body) && e.last_at) : null;
    const gone = sent ? missingIn({ details: detailsOf(body), marketing: false }, sent) : [];
    if (gone.length && !(await askConfirm("Publish with a missing detail", { body: `Your app doesn't send ${gone.join(", ")} yet. Emails stop until it does.`, ok: "Continue" }))) return;
    setPanel("publish");
  };
  /** Open the email on the Emails canvas, once the draft and the copy have both saved. */
  const editEmail = async (stepId: string) => {
    setError("");
    if (!(await saveAll())) return;
    const c = mail.copies.get(stepId);
    if (!c) return setError("The email is still being linked to the Emails page. Try again in a moment.");
    navigate("emails", `campaigns/group/wf:${id}`, `pick=${c.id}`);
  };
  const onPublished = async (v: number) => {
    setPanel(null);
    toast({ text: `Published v${v}` });
    await reload();
  };
  const copyToDraft = async (v: Version) => {
    if (
      !(await askConfirm(`Copy v${v.version} to the draft`, {
        body: "This replaces the current draft. You can undo this action.",
        ok: "Copy",
      }))
    )
      return;
    edit(cleanBody(v.body));
    setViewing(null);
    setPanel(null);
  };

  const live = data.live;
  const changed = !live || JSON.stringify(live) !== JSON.stringify(body);
  const dirty = n !== savedN;
  const status = data.wf.status;
  const next = Math.max(0, ...data.versions.map((v) => v.version)) + 1;
  const shown = viewing ? cleanBody(viewing.body) : body;
  const selStep: Step | null = sel && sel !== "trigger" && !viewing ? (find(body.steps, sel)?.step ?? null) : null;

  const tx = txEmails(shown);
  // What Test sends in a transactional workflow: the picked email, or the first one while the trigger is picked.
  const firstTx = emailSteps(shown).find((s) => tx.has(s.id));
  const txStep = selStep ? (selStep.kind === "email" && tx.has(selStep.id) ? selStep : null) : (firstTx ?? null);
  /** Test: a transactional workflow tests its picked email (or its first) with sample details; the rest walk one person through. */
  const test = () => {
    if (!isTx(body)) return setPanel("try");
    const first = txStep ?? firstTx;
    if (!first) return setPanel("try");
    setSel(first.id);
    setTab("test");
  };

  const word = form ? flowWord({ status, formDraft }) : STATUS[status];
  const actions = (
    <>
      <Badge tone={word[1]} dot>
        {word[0]}
      </Badge>
      {live && changed && !(form && status !== "live") ? (
        <Badge tone="amber" dot>
          Unpublished changes
        </Badge>
      ) : null}
      {saveState === "retry" ? (
        <span role="status" className="text-[13px] text-warning">
          Not saved. Retrying…
        </span>
      ) : saveState === "saved" && !dirty ? (
        <span key={savedN} role="status" className="anim-fade text-[13px] text-muted">
          Saved
        </span>
      ) : null}
      <span className="hidden items-center sm:flex">
        <IconButton label="Undo" onClick={() => dispatch({ type: "undo" })} disabled={!st.past.length || !!viewing}>
          <Undo size={14} />
        </IconButton>
        <IconButton label="Redo" onClick={() => dispatch({ type: "redo" })} disabled={!st.future.length || !!viewing}>
          <Redo size={14} />
        </IconButton>
      </span>
      {form ? null : (
        <IconButton label="Delete workflow" onClick={() => void del()}>
          <Trash size={14} />
        </IconButton>
      )}
      <IconButton label="Run history" onClick={() => setPanel("history")}>
        <ListIcon size={14} />
      </IconButton>
      <IconButton label="Versions" onClick={() => setPanel("versions")}>
        <History size={14} />
      </IconButton>
      <Button variant="ghost" aria-pressed={panel === "try"} disabled={!!viewing} onClick={test}>
        <Play size={13} /> Test
      </Button>
      {form ? (
        <>
          <Button variant="ghost" onClick={() => navigate("forms", form.id)}>
            <FormIcon size={13} /> Open the form
          </Button>
          <Toggle label="Workflow on" on={flowOn({ status, formDraft })} onChange={(on) => void turn(on)} disabled={turning || !!viewing} />
        </>
      ) : status === "live" ? (
        <Button variant="ghost" onClick={() => void setStatus("paused")}>
          Pause
        </Button>
      ) : status === "paused" ? (
        <Button variant="ghost" onClick={() => void setStatus("live")}>
          Resume
        </Button>
      ) : null}
      {form && (status !== "live" || !changed) ? null : (
        <span title={probs.length ? `${probs.length} to fix` : undefined}>
          <Button disabled={!!probs.length || !changed || !!viewing || turning} onClick={() => void openPublish()}>
            Publish
          </Button>
        </span>
      )}
    </>
  );

  return (
    <Page
      title={form?.name || name || "Untitled workflow"}
      onRename={
        form
          ? undefined
          : (v: string) => {
              setName(v);
              setNameN((x) => x + 1);
            }
      }
      back={{ label: home?.label ?? "Workflows", onClick: goHome }}
      actions={actions}
      flush
    >
      <div className="flex h-full min-h-0 flex-col">
        {saveState === "conflict" ? (
          <Bar text="This workflow was updated in another tab or by another user. Your latest edit isn't saved.">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                force.current = true;
                setSaveState("idle");
              }}
            >
              Keep my changes
            </Button>
            <Button
              size="sm"
              onClick={() => {
                setTaking(true);
                void reload();
              }}
            >
              Use latest version
            </Button>
          </Bar>
        ) : viewing ? (
          <Bar text={`Viewing v${viewing.version}`}>
            <Button variant="ghost" size="sm" onClick={() => setViewing(null)}>
              Back to the draft
            </Button>
            <Button size="sm" onClick={() => void copyToDraft(viewing)}>
              Copy to draft
            </Button>
          </Bar>
        ) : null}
        {error || mail.error ? (
          <div className="px-4 pt-3 md:px-6">
            <ErrorNote message={error || mail.error} onRetry={error ? undefined : mail.relink} onClose={error ? () => setError("") : mail.seen} />
          </div>
        ) : null}

        <div className="grid min-h-0 flex-1 lg:grid-cols-[minmax(0,1fr)_400px]">
          <div className="relative flex min-h-[480px] min-w-0 flex-col lg:min-h-0">
            <ErrorBoundary>
            <FlowCanvas storageKey={`claritia:flow-canvas:${id}`} onKey={canvasKey}>
            <Flow
              body={shown}
              names={data.words}
              triggerProblems={viewing ? [] : gone.map((x) => x.text)}
              changedSinceLive={viewing ? undefined : changedSinceLive}
              sel={viewing ? null : sel}
              onSelect={(s) => {
                if (viewing) return;
                setSel(s);
                if (tab === "checklist") setTab("settings");
              }}
              onAdd={onAdd}
              onRemove={(sid) => void onRemove(sid)}
              onCopy={onCopy}
              onNudge={(sid, d) => edit(nudge(body, sid, d))}
              counts={data.stats.steps}
              entered={data.stats.entered}
              lit={lit}
              readOnly={!!viewing}
              form={!!form}
              onMove={(sid, at) => edit(moveStep(body, sid, at))}
              thumbs={thumbs}
              samples={viewing ? undefined : samples}
            />
            </FlowCanvas>
            </ErrorBoundary>
          </div>
          <aside className="min-h-[480px] overflow-y-auto border-t border-line p-5 lg:min-h-0 lg:border-t-0 lg:border-l">
            <ErrorBoundary className="">
            {viewing ? null : (
              <div className="mb-4 flex flex-wrap items-center gap-2">
                <Segmented<"checklist" | "settings" | "test">
                  value={tab}
                  onChange={setTab}
                  label="Panel"
                  size="sm"
                  options={[
                    ...(listed ? [{ value: "checklist" as const, label: "Checklist" }] : []),
                    { value: "settings", label: "Settings" },
                    { value: "test", label: "Test" },
                  ]}
                />
              </div>
            )}
            {viewing ? null : tab === "checklist" && listed ? (
              <Checklist sb={sb} session={session} ws={ws.id} role={role} workflowId={id} body={body} names={data.names} live={data.wf.live_version !== null} onChange={edit} onApi={() => setPanel("api")} navigate={navigate} />
            ) : tab === "test" && txStep ? (
              <TxTest key={txStep.id} sb={sb} session={session} ws={ws.id} workflowId={id} body={body} step={txStep} kits={kits.data ?? []} navigate={navigate} />
            ) : tab === "test" ? (
              <StepTest sb={sb} session={session} ws={ws.id} body={body} sel={sel ?? "trigger"} names={data.words} form={form?.name} />
            ) : selStep ? (
              <StepPanel
                key={selStep.id}
                step={selStep}
                names={data.names}
                onPatch={(patch, key) => edit(patchStep(body, selStep.id, patch), key ? `${selStep.id}:${key}` : undefined)}
                readOnly={false}
                session={session}
                ws={ws.id}
                sb={sb}
                workflowId={id}
                onRemove={() => void onRemove(selStep.id)}
                onEditEmail={mail.copies.has(selStep.id) ? () => void editEmail(selStep.id) : undefined}
                changedSinceLive={changedSinceLive.has(selStep.id)}
                kits={kits.data ?? undefined}
                samples={samples}
                body={body}
                form={form}
              />
            ) : form ? (
              <FormFlowPanel body={body} words={data.words} waiting={formDraft && status === "draft"} onSelect={setSel} />
            ) : (
              <TriggerPanel body={body} names={data.names} problems={[...gone, ...(isTx(body) ? probs.filter((x) => !x.step) : [])].map((x) => x.text)} onApi={() => setPanel("api")} onChange={(b, key) => edit(b, key ? `trigger:${key}` : undefined)} readOnly={false} />
            )}
            </ErrorBoundary>
          </aside>
        </div>

        {panel === "try" ? <TryPanel sb={sb} session={session} ws={ws.id} body={body} names={data.words} form={form?.name} onPath={setLit} onClose={() => setPanel(null)} /> : null}
        {panel === "api" ? <CallSheet session={session} ws={ws} role={role} body={body} onClose={() => setPanel(null)} /> : null}
        {panel === "history" ? <HistoryDrawer sb={sb} id={id} versions={data.versions} live={live} names={data.words} onClose={() => setPanel(null)} /> : null}
        {panel === "versions" ? (
          <VersionsDrawer
            versions={data.versions}
            live={data.wf.live_version}
            people={byId(data.names.members)}
            onOpen={(v) => {
              setViewing(v);
              setPanel(null);
            }}
            onCopy={(v) => void copyToDraft(v)}
            onClose={() => setPanel(null)}
          />
        ) : null}
        {panel === "publish" ? (
          <PublishDialog session={session} id={id} live={live} draft={body} names={data.words} next={next} thumbs={thumbs} onDone={(v) => void onPublished(v)} onFailed={() => void mail.resync().catch(() => undefined) /* a background re-read; the email's own error shows above */} onClose={() => setPanel(null)} />
        ) : null}
      </div>
    </Page>
  );
}

function Bar({ text, children }: { text: string; children: React.ReactNode }) {
  return (
    <div role="status" className="anim-rise-sm flex flex-wrap items-center gap-3 border-b border-line bg-butter-wash px-4 py-2.5 text-[13px] text-ink md:px-6">
      <span className="flex-1">{text}</span>
      {children}
    </div>
  );
}
