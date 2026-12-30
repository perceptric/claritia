"use client";

// Forms (docs/forms.md): the list, and one form's screen. A form's screen is a header (Forms › the name to type in,
// its state, the tabs, Saved, the more menu and Publish) over the open tab (docs/redesign-plan.md R2,
// docs/forms-guided.md). The tabs go in the order the work does and are kept in the address as ?tab=: Build (Form
// Studio, docs/forms-chat-plan.md), Logic (the Studio's flow), Share (SharePage.tsx), Submissions and Settings, which
// has sending answers to your tools (the old ?tab=sync opens it there). A form made before the Studio moves into it the
// first time it opens. A form that reads the site's own form has no page, so it has no Build or Logic, opens on Share
// and keeps Sync as a tab. Drafts save as you go; Publish checks the form, lists what goes out, and makes the draft live.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { applyOp, type Op } from "@/lib/forms/ops";
import { checkForm, emptyForm, type Form } from "@/lib/forms/schema";
import type { CustomField } from "@/lib/records/fields";
import { askConfirm, tell } from "../Dialogs";
import { Button, cache, ErrorNote, errorText, IconButton, invalidate, Loading, must, postJson, setLeaveGuard, useQuery, type ViewProps } from "../ui";
import { useLiveBody } from "../shared";
import { Wizard } from "../Wizard";
import { NAVIGATE_EVENT } from "../wizardStack";
import { BrowserPicture } from "../WizardPictures";
import { Plug } from "../../Icons";
import { FormHome } from "./FormHome";
import { OwnAi } from "./OwnAi";
import { confirmPause } from "./pause";
import { publishChecks } from "./formModel";
import { Ic } from "./ic";
import { Menu } from "./Menu";
import { GHOST_SM, useNote } from "./parts";
import { Setup, type SetupSub } from "./Setup";
import { Share } from "./Share";
import { SharePage, type Way } from "./SharePage";
import type { Destination, FormRow, Kit, SourceRow } from "./shared";
import { Submissions } from "./Submissions";
import { Sync, SyncGroup } from "./Sync";
import { useCrm } from "./useCrm";
import { Studio } from "./studio/Studio";
import type { StudioControl, StudioState } from "./studio/studio";
import { FormCheck, FormHeader, PublishList, type FormTab, type HeaderAction, type HeaderState } from "./FormHeader";
import { changesOf } from "@/lib/forms/changes";
import { pageForm } from "@/lib/studio/page";
import { sameJson } from "@/lib/sameJson";
import { UserError } from "@/lib/errors";

export function FormsView(props: ViewProps) {
  const [fresh, setFresh] = useState(0);
  // New form is Form Studio (docs/forms-chat-plan.md): chat with Tia on the left, the live form on the right.
  if (props.id === "studio") return <StudioPage key={`studio:${chatParam()}`} {...props} />;
  if (props.id === "new") return <StudioPage key={`new:${fresh}`} {...props} fresh onAgain={() => setFresh((n) => n + 1)} />;
  // Old folder pages (folders are gone) open the forms list.
  if (props.id.startsWith("folder:")) return <FormHome key={props.id} {...props} />;
  if (props.id && props.id !== "overview") return <FormPage key={props.id} {...props} />;
  return <FormHome {...props} />;
}

export type FormData = {
  row: FormRow & { kind?: "built" | "captured" };
  published: Form | null;
  kits: Kit[];
  sources: SourceRow[];
  dests: Destination[];
  custom: CustomField[];
  site: string;
  subs: number;
  failed: Record<string, number>;
  pages: number;
  /** The form's own workflow, which sends its emails (234). */
  flow: { id: string } | null;
  /** A Studio form's chat state (112): "changed" when the page has edits that aren't live. */
  chatState: string | null;
};

const chatParam = () => (typeof window === "undefined" ? "" : (new URLSearchParams(window.location.search).get("chat") ?? ""));

/** A version from before the form's workflow (234) kept its team emails on the page's ending; drafts no longer do, so without this it would read as changed. */
function withoutOldEmails(f: Form): Form {
  const after = f.page?.after as (NonNullable<Form["page"]>["after"] & { always?: unknown }) | undefined;
  if (!f.page || !after || !("always" in after)) return f;
  const kept = { ...after };
  delete kept.always;
  return { ...f, page: { ...f.page, after: kept } };
}

/** The form as it goes live: the Studio's page as it is now, with the settings kept beside it (as api/studio saves it). */
function toPublish(control: StudioControl | null, base: Form): Form {
  const page = control?.draft();
  if (!page) return base;
  const made = pageForm(page).form as unknown as Form;
  const next = { ...base, steps: made.steps, page: made.page };
  const r = checkForm(next);
  return "form" in r ? r.form : next;
}

/** The sidebar folds to its icons while a form is open, so the form has the room (Sidebar.tsx's useRail). */
function useFoldedSidebar() {
  useEffect(() => {
    const say = (on: boolean) => window.dispatchEvent(new CustomEvent("claritia:studio", { detail: on }));
    say(true);
    return () => {
      say(false);
    };
  }, []);
}

/**
 * Form Studio before its form exists (New form, or a chat picked from the Studio): the same header, with the tabs
 * once the chat has a form. Its tabs open the form's own page.
 */
function StudioPage(props: ViewProps & { fresh?: boolean; onAgain?: () => void }) {
  const { navigate, onAgain } = props;
  const [st, setSt] = useState<StudioState | null>(null);
  const control = useRef<StudioControl | null>(null);
  const actionRef = useRef<HTMLButtonElement>(null);
  const [checkAt, setCheckAt] = useState<HTMLElement | null>(null);
  const [going, setGoing] = useState<{ form: Form; at: HTMLElement | null } | null>(null);
  useFoldedSidebar();
  const [chatId] = useState(chatParam);
  const [ownAi, setOwnAi] = useState(false);
  // ?ask=<words>: the gallery's Describe your form, put in the message box of the new chat.
  const [ask] = useState(() => (typeof window === "undefined" ? "" : (new URLSearchParams(window.location.search).get("ask") ?? "")));
  // Once New form has made its form, the address is the form's own, so a reload opens it. Only the address changes: the
  // Studio stays as it is, with its undo steps. New form picked again from here (the app still has this page open) starts another.
  const made = props.fresh ? st?.formId : "";
  useEffect(() => {
    if (!made) return;
    const atNew = () => window.location.pathname === "/forms/new";
    if (atNew()) window.history.replaceState(null, "", `/forms/${made}`);
    const again = () => { if (atNew()) onAgain?.(); };
    window.addEventListener(NAVIGATE_EVENT, again);
    return () => window.removeEventListener(NAVIGATE_EVENT, again);
  }, [made, onAgain]);
  const pill: HeaderState = !st || st.state === "new" || st.state === "draft" ? "draft" : st.state === "changed" ? "changed" : "live";
  const go = (t: FormTab) => {
    if (t === "build" || t === "logic") control.current?.logic(t === "logic");
    else if (st?.formId) navigate("forms", st.formId, `tab=${t}`);
  };
  const run = async () => {
    const r = await control.current?.publish();
    if (r === "blocked") setCheckAt(actionRef.current);
  };
  const problems = st?.issues.filter((i) => i.level === "error").length ?? 0;
  const askPublish = () => (problems ? setCheckAt(actionRef.current) : setGoing({ form: toPublish(control.current, emptyForm()), at: actionRef.current }));
  const action: HeaderAction | undefined = st?.publishing
    ? { label: "Publishing", onClick: () => undefined, disabled: true, busy: true }
    : pill === "live"
      ? undefined
      : { label: pill === "changed" ? "Publish changes" : "Publish", onClick: askPublish, disabled: !st?.canPublish, problems };
  return (
    <div className="relative flex h-full min-h-0 flex-col bg-card">
      <FormHeader navigate={navigate} name={st?.name || "New form"} onRename={st?.ready ? (n) => control.current?.rename(n) : undefined} state={pill} tab={st?.logic ? "logic" : "build"} onTab={go} tabs={!!st?.formId} logic={!!st?.canLogic} tools={<StudioTools st={st} control={control} />} action={action} actionRef={actionRef} />
      {st?.msg && !/first$/.test(st.msg) ? (
        <div className="shrink-0 border-b border-line px-[16px] py-[8px]">
          <ErrorNote message={st.msg} />
        </div>
      ) : null}
      <div className="relative flex min-h-0 flex-1 flex-col">
        <Studio {...props} fresh={props.fresh} chatId={chatId} text={props.fresh ? ask : ""} onState={setSt} onPublish={() => (pill === "live" ? go("share") : askPublish())} onOwnAi={() => setOwnAi(true)} controlRef={control} />
      </div>
      {checkAt && st ? <FormCheck anchor={checkAt} issues={st.issues} onGo={(w) => control.current?.go(w)} onClose={() => setCheckAt(null)} /> : null}
      {going && st ? <PublishList anchor={going.at} live={pill === "changed"} changes={changesOf(null, going.form)} notes={st.issues} onGo={(w) => control.current?.go(w)} onPublish={() => void run()} onClose={() => setGoing(null)} /> : null}
      {ownAi ? <OwnAi onClose={() => setOwnAi(false)} /> : null}
    </div>
  );
}

function FormPage(props: ViewProps) {
  const { sb, ws, id } = props;
  // Everything the form's page needs, in one round of calls side by side (counts come from form_page_stats).
  const data = useQuery(`form:${ws.id}:${id}`, async (): Promise<FormData | { none: true }> => {
    const [f, kits, sources, dests, custom, sites, stats, chat, flow] = await Promise.all([
      // "*": live_kit_id (109) when the database has it, and the rest as before when it doesn't yet.
      sb.from("forms").select("*").eq("id", id).maybeSingle(),
      // "*": the skin (111) and the brand book (108) when the database has them.
      sb.from("brand_kits").select("*").eq("workspace_id", ws.id).order("created_at"),
      sb.from("sources").select("id, kind, name, status").eq("workspace_id", ws.id).order("name"),
      sb.from("form_destinations").select("id, kind, source_id, name, config, paused, position").eq("form_id", id).order("position"),
      sb.from("fields").select("key, label, type, options").eq("workspace_id", ws.id).eq("object", "contact").order("position"),
      sb.from("sites").select("domain").eq("workspace_id", ws.id).order("created_at").limit(1),
      sb.rpc("form_page_stats", { p_form: id }),
      // A Studio form's chat (112); before 112 there's none and the page reads as published.
      sb.from("form_chats").select("state").eq("form_id", id).order("updated_at", { ascending: false }).limit(1),
      sb.from("workflows").select("id").eq("form_id", id).maybeSingle(),
    ]);
    const row = must(f) as FormData["row"] | null;
    if (!row) return { none: true };
    const list = (must(dests) ?? []) as Destination[];
    const st = must(stats) as { published: Form | null; subs: number; failed: Record<string, number>; pages: number };
    return {
      row,
      published: st.published ? withoutOldEmails(st.published) : null,
      kits: (must(kits) ?? []) as Kit[],
      sources: (must(sources) ?? []) as SourceRow[],
      dests: list,
      custom: (must(custom) ?? []) as CustomField[],
      site: ((sites.data ?? []) as { domain: string }[])[0]?.domain ?? "",
      subs: st.subs ?? 0,
      failed: st.failed ?? {},
      pages: st.pages ?? 0,
      flow: (flow.data as { id: string } | null) ?? null,
      chatState: ((chat.data ?? []) as { state: string }[])[0]?.state ?? null,
    };
  });
  if (data.error && !data.data) return <div className="p-[16px]"><ErrorNote message={data.error} onRetry={data.reload} /></div>;
  if (!data.data) return <Loading />;
  if ("none" in data.data) return <div className="p-[24px] text-muted">Form not found</div>;
  // An older form moves into the Studio the first time it opens; a form that reads the site's own form has no page.
  const r0 = data.data.row as FormData["row"] & { kind?: string };
  const d0 = (r0.draft ?? {}) as { page?: unknown; capture?: unknown };
  if (!d0.page && !d0.capture && r0.kind !== "captured")
    return (
      <MoveToStudio
        {...props}
        onDone={(lost) => {
          data.reload();
          if (lost.length) void tell("Form converted", `Not converted: ${lost.join("; ")}.`);
        }}
      />
    );
  const patchRow = (p: Partial<FormData["row"]>) => data.set((d) => ("none" in d ? d : { ...d, row: { ...d.row, ...p } }));
  const patchKits = (fn: (kits: Kit[]) => Kit[]) => data.set((d) => ("none" in d ? d : { ...d, kits: fn(d.kits) }));
  const patchDests = (fn: (d: Destination[]) => Destination[]) => data.set((d) => ("none" in d ? d : { ...d, dests: fn(d.dests) }));
  return <Editor {...props} data={data.data} reload={data.reload} patchRow={patchRow} patchKits={patchKits} patchDests={patchDests} />;
}

/** An older form's draft, turned into a studio page on the server (docs/forms-chat-plan.md Part 8). */
function MoveToStudio({ session, ws, id, onDone }: ViewProps & { onDone: (lost: string[]) => void }) {
  const [error, setError] = useState("");
  const [tries, setTries] = useState(0);
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  });
  useEffect(() => {
    let live = true;
    postJson<{ lost?: string[] }>(session, "/api/studio", { workspaceId: ws.id, mode: "convert", formId: id }).then(
      (r) => live && done.current(r.lost ?? []),
      (e) => live && setError(errorText(e)),
    );
    return () => {
      live = false;
    };
  }, [session, ws.id, id, tries]);
  return error ? <div className="p-[16px]"><ErrorNote message={error} onRetry={() => (setError(""), setTries((n) => n + 1))} /></div> : <Loading />;
}

export type Tab = FormTab;
const TABS: Tab[] = ["build", "logic", "submissions", "share", "sync", "settings"];
/** The tab in ?tab=, with the old names opening their new homes. */
function tabOf(search: string): Tab {
  const t = new URLSearchParams(search).get("tab") ?? "";
  if ((TABS as string[]).includes(t)) return t as Tab;
  return t === "results" ? "submissions" : t === "connect" ? "sync" : "build";
}

type Saving = "saved" | "saving" | "offline";

function Editor(props: ViewProps & { data: FormData; reload: () => void; patchRow: (p: Partial<FormData["row"]>) => void; patchKits: (fn: (kits: Kit[]) => Kit[]) => void; patchDests: (fn: (d: Destination[]) => Destination[]) => void }) {
  const { sb, session, ws, navigate, data, reload, patchRow, patchDests } = props;
  const row = data.row;
  // A Form Studio form: Build is the Studio, and its page goes live through the Studio's publish. A form that reads
  // the site's own form has no page: no Build, and it opens on Share, where its fields are matched.
  const [isStudio] = useState(() => !!row.draft && typeof row.draft === "object" && "page" in (row.draft as object));
  const own = !isStudio;
  const [studio, setStudio] = useState<StudioState | null>(null);
  const [ownAi, setOwnAi] = useState(false);
  const control = useRef<StudioControl | null>(null);
  const wantPublish = useRef(false);
  const wantGo = useRef("");
  // The Studio opened this form's chat once; only after that does picking another chat open another page.
  const matched = useRef(false);
  const openAfter = useRef(typeof window !== "undefined" && new URLSearchParams(window.location.search).get("open") === "submission");
  const actionRef = useRef<HTMLButtonElement>(null);
  // The form check found something that blocks publishing.
  const stuck = useRef(false);
  const [checkAt, setCheckAt] = useState<HTMLElement | null>(null);
  // The list of what goes live, open under the button.
  const [going, setGoing] = useState<{ form: Form; at: HTMLElement | null } | null>(null);
  useFoldedSidebar();
  const start = useMemo(() => {
    const d = row.draft as Partial<Form>;
    return d && Array.isArray(d.steps) ? (d as Form) : emptyForm();
  }, [row.draft]);
  const [form, setFormState] = useState<Form>(start);
  const [name, setName] = useState(row.name);
  const [kitId] = useState<string | null>(row.brand_kit_id);
  const [custom] = useState<CustomField[]>(data.custom);
  const [saving, setSaving] = useState<Saving>("saved");
  const [error, setError] = useState("");
  // Share is a page of the form like its tabs (docs/forms-tidy.md), at ?tab=share; the older ?share=1 opens it too.
  const [tab, setTabRaw] = useState<Tab>(() => {
    const search = typeof window === "undefined" ? "" : window.location.search;
    const t = new URLSearchParams(search).get("share") === "1" ? "share" : tabOf(search);
    if (own) return t === "build" || t === "logic" ? "share" : t;
    // Sending to your tools moved into Settings.
    return t === "sync" ? "settings" : t;
  });
  useEffect(() => {
    const u = new URL(window.location.href);
    if (!u.searchParams.has("share")) return;
    u.searchParams.delete("share");
    u.searchParams.set("tab", "share");
    history.replaceState(null, "", u);
  }, []);
  // Logic is the Studio's flow view: asked for before the Studio is ready (?tab=logic, or from another tab), it opens
  // once the Studio has the form.
  const wantLogic = useRef(tab === "logic");
  const tabNow = useRef(tab);
  useEffect(() => {
    tabNow.current = tab;
  }, [tab]);
  const [sub, setSub] = useState<SetupSub>(() => (typeof window !== "undefined" && !own && tabOf(window.location.search) === "sync" ? "tools" : "open"));
  const [dialog, setDialog] = useState<"publish" | null>(null);
  const [menu, setMenu] = useState<HTMLElement | null>(null);
  const [subsView, setSubsView] = useState<"leads" | "spam">("leads");
  const [shareWay, setShareWay] = useState<Way>("link");
  const note = useNote();
  const rev = useRef(row.draft_rev);
  const dirty = useRef(false);
  const latest = useRef(form);
  // One save at a time, so a slow save never sends an old revision next to a new one.
  const inflight = useRef<Promise<boolean> | null>(null);
  const saveErr = useRef(false);
  const crm = useCrm(data.sources, session, ws.id);
  const live = useLiveBody(sb, ws.id);
  const kit = data.kits.find((k) => k.id === kitId) ?? null;

  const setTab = useCallback(
    (to: Tab) => {
      const t = own && (to === "build" || to === "logic") ? "share" : to;
      tabNow.current = t;
      setTabRaw(t);
      try {
        const u = new URL(window.location.href);
        if (t === "build") u.searchParams.delete("tab");
        else u.searchParams.set("tab", t);
        history.replaceState(null, "", u);
      } catch {}
    },
    [own],
  );
  /** A tab from the header: Build and Logic switch the open Studio between the form and its flow. */
  const pickTab = (t: Tab) => {
    const inStudio = tab === "build" || tab === "logic";
    if (isStudio && (t === "build" || t === "logic")) {
      if (inStudio && control.current) control.current.logic(t === "logic");
      else wantLogic.current = t === "logic";
    }
    setTab(t);
  };

  const put = (f: Form) => {
    latest.current = f;
    setFormState(f);
    dirty.current = true;
    setSaving("saving");
  };

  /** Apply ops as one change. Returns false when one can't apply (its reason shows as the error). */
  const apply = useCallback((input: Op | Op[]): boolean => {
    const ops = Array.isArray(input) ? input : [input];
    if (!ops.length) return true;
    let next = latest.current;
    for (const op of ops) {
      const r = applyOp(next, op);
      if ("error" in r) {
        setError(r.error);
        return false;
      }
      next = r.form;
    }
    put(next);
    return true;
  }, []);

  // Save the draft a moment after the last change; when it doesn't go, keep it here and try again every 5 seconds.
  const save = useCallback(async (): Promise<boolean> => {
    while (inflight.current) await inflight.current;
    if (!dirty.current) return true;
    dirty.current = false;
    const sent = latest.current;
    const run = (async () => {
      try {
        rev.current = must(await sb.rpc("form_save", { p_id: row.id, p_name: name, p_draft: sent, p_rev: rev.current, p_brand_kit: kitId })) as number;
        if (!dirty.current) setSaving("saved");
        if (saveErr.current) {
          saveErr.current = false;
          setError("");
        }
        return true;
      } catch (e) {
        dirty.current = true;
        const msg = errorText(e);
        setSaving("offline");
        if (!/fetch|network|failed to|timeout|load failed/i.test(msg)) {
          saveErr.current = true;
          setError(msg);
        }
        return false;
      }
    })();
    inflight.current = run;
    try {
      return await run;
    } finally {
      if (inflight.current === run) inflight.current = null;
    }
  }, [sb, row.id, name, kitId]);
  useEffect(() => {
    if (saving !== "saving") return;
    const t = setTimeout(() => void save(), 700);
    return () => clearTimeout(t);
  }, [saving, save, form, name]);
  useEffect(() => {
    if (saving !== "offline") return;
    const t = setInterval(() => void save(), 5000);
    return () => clearInterval(t);
  }, [saving, save]);
  useEffect(() => {
    setLeaveGuard(async () => (!dirty.current || (await save()) ? true : askConfirm("Leave without saving", { ok: "Leave", danger: true })));
    const before = (e: BeforeUnloadEvent) => {
      if (dirty.current) e.preventDefault();
    };
    window.addEventListener("beforeunload", before);
    return () => {
      setLeaveGuard(null);
      window.removeEventListener("beforeunload", before);
    };
  }, [save]);
  const rename = (n: string) => {
    setName(n);
    dirty.current = true;
    setSaving("saving");
    // The Studio's chat keeps the same name, so its next publish doesn't put the old one back.
    control.current?.rename(n);
  };
  /**
   * Form Studio wrote and published the draft on the server: this page takes it, with its revision, so its next save
   * doesn't meet "changed in another window". Its own changes saved just before the publish.
   */
  const takeServerDraft = useCallback(async () => {
    const r = must(await sb.from("forms").select("name, draft, draft_rev").eq("id", row.id).maybeSingle()) as { name: string; draft: Partial<Form> | null; draft_rev: number } | null;
    if (!r || dirty.current) return;
    if (r.draft && Array.isArray(r.draft.steps)) {
      latest.current = r.draft as Form;
      setFormState(r.draft as Form);
    }
    rev.current = r.draft_rev;
    setName(r.name);
  }, [sb, row.id]);

  const checked = useMemo(() => checkForm(form, { custom }), [form, custom]);
  const isLive = row.status === "live";
  // Another brand kit is a change to publish too: the live form keeps the kit it was published with (109).
  const liveKit = (row as { live_kit_id?: string | null }).live_kit_id;
  // Compared whatever order the keys come back in from the database.
  const changed = !data.published || !sameJson("form" in checked ? checked.form : form, data.published) || (liveKit !== undefined && (liveKit ?? null) !== (kitId ?? null));
  const issueCtx = useMemo(() => ({ custom, crm: crm.ctx }), [custom, crm.ctx]);
  const failedWeek = Object.values(data.failed).reduce((a, b) => a + b, 0);

  const publish = async () => {
    setError("");
    try {
      if (!(await save())) throw new UserError("The draft couldn't be saved. Try again.");
      await postJson<{ version: number }>(session, "/api/forms/publish", { workspaceId: ws.id, id: row.id });
      // Publishing a paused form resumes it.
      if (row.status === "paused") must(await sb.rpc("form_set_status", { p_id: row.id, p_status: "live" }));
      setDialog(null);
      reload();
      invalidate(`forms:${ws.id}`);
      invalidate("app_counts");
      note.show(data.pages ? `Published. ${data.pages} ${data.pages === 1 ? "page updates" : "pages update"} within a minute.` : "Published.");
    } catch (e) {
      setError(errorText(e));
    }
  };
  const setStatus = async (s: "live" | "paused") => {
    if (s === "paused" && !(await confirmPause(name))) return;
    // The status changes on click; it goes back, with the error, if the save fails.
    const was = row.status;
    patchRow({ status: s });
    try {
      must(await sb.rpc("form_set_status", { p_id: row.id, p_status: s }));
      invalidate(`forms:${ws.id}`);
      invalidate("app_counts");
      note.show(s === "paused" ? "Paused" : "Resumed");
    } catch (e) {
      patchRow({ status: was });
      setError(errorText(e));
    }
  };
  const remove = async () => {
    const body = row.status === "draft" ? "This draft has never been published." : `The form is removed from every page where it's embedded. Data from its ${data.subs.toLocaleString("en-US")} submissions stays on your contacts.`;
    if (!(await askConfirm(`Delete ${name}`, { body, ok: "Delete", danger: true }))) return;
    try {
      must(await sb.rpc("form_delete", { p_id: row.id }));
      dirty.current = false;
      setLeaveGuard(null);
      cache.set<{ overview: { forms: { id: string }[] } } | undefined>(`forms:${ws.id}:home`, (d) => (d ? { ...d, overview: { ...d.overview, forms: d.overview.forms.filter((x) => x.id !== row.id) } } : d));
      invalidate(`forms:${ws.id}`);
      invalidate("app_counts");
      navigate("forms");
    } catch (e) {
      setError(errorText(e));
    }
  };
  const duplicate = async () => {
    try {
      await save();
      const copy = must(await sb.rpc("form_create", { p_ws: ws.id, p_name: `${name} (copy)`.slice(0, 120), p_draft: latest.current, p_brand_kit: kitId, p_kind: row.kind ?? "built" })) as string;
      must(await sb.rpc("form_flow_copy", { p_from: row.id, p_to: copy }));
      note.show("Form duplicated as a draft");
    } catch (e) {
      setError(errorText(e));
    }
  };
  /** Sync's Fix and a check's Fix: where the question is made (the Studio, or Share's field list for the site's own form). */
  const goto = () => {
    setDialog(null);
    wantLogic.current = false;
    setTab("build");
  };


  const checks = useMemo(() => publishChecks(form, "errors" in checked ? checked.errors : [], issueCtx, data.pages), [form, checked, issueCtx, data.pages]);

  // ── The header's state and its one button ──
  // A Studio form's page has edits that aren't live: known from the Studio while it's open, from its chat before.
  const studioUnpublished = isStudio && (studio ? studio.state !== "live" : data.chatState === "changed" || data.chatState === "draft");
  const pill: HeaderState = !row.version ? "draft" : row.status === "paused" ? "offline" : changed || studioUnpublished ? "changed" : "live";
  const studioPublish = useCallback(async () => {
    setError("");
    if (!(await save())) return setError("The draft couldn't be saved. Try again.");
    const r = await control.current?.publish();
    if (r === "live") {
      await takeServerDraft().catch((e) => setError(errorText(e)));
      reload();
      invalidate(`forms:${ws.id}`);
      invalidate("app_counts");
    } else if (r === "blocked") setCheckAt(actionRef.current);
  }, [save, reload, ws.id, takeServerDraft]);
  /** The form check when something blocks it, else the list of what goes live. */
  const askPublish = useCallback(() => {
    if (control.current && stuck.current) return setCheckAt(actionRef.current);
    setGoing({ form: toPublish(control.current, latest.current), at: actionRef.current });
  }, []);
  const onPublish = () => {
    if (!isStudio) return setDialog("publish");
    // The page itself changed (or was never live): the Studio publishes it, from Build.
    if (studioUnpublished || !row.version) {
      if ((tab !== "build" && tab !== "logic") || !control.current) {
        wantPublish.current = true;
        wantLogic.current = false;
        setTab("build");
        return;
      }
    }
    askPublish();
  };
  // Only the form's settings changed (Share, Settings): the draft goes live as it is.
  const publishNow = () => void (studioUnpublished || !row.version ? studioPublish() : publish());
  const onStudio = useCallback(
    (s: StudioState) => {
      // Only this form's chat, once loaded, speaks for the header (no flash of "Changes not live" while it loads).
      if (!s.ready) return;
      if (s.formId !== row.id) {
        // Another chat was picked in the Studio: it opens on its own page. Before this form's chat opened (a load
        // that failed), nothing moves.
        if (!matched.current) return;
        if (s.formId) navigate("forms", s.formId);
        else if (s.state === "new") navigate("forms", "new");
        else navigate("forms", "studio", `chat=${s.chatId}`);
        return;
      }
      matched.current = true;
      setStudio(s);
      // The header's Build and Logic follow the Studio (Esc or a rule's Edit in Logic moves it too).
      if (wantLogic.current) {
        wantLogic.current = false;
        if (s.canLogic) control.current?.logic(true);
        else if (tabNow.current === "logic") setTab("build");
      } else if (s.logic && tabNow.current === "build") setTab("logic");
      else if (!s.logic && tabNow.current === "logic") setTab("build");
      if (openAfter.current) {
        openAfter.current = false;
        control.current?.go("after");
      }
      if (wantGo.current) {
        const where = wantGo.current;
        wantGo.current = "";
        control.current?.go(where);
      }
      if (wantPublish.current) {
        wantPublish.current = false;
        stuck.current = s.issues.some((i) => i.level === "error");
        if (s.canPublish) askPublish();
      }
    },
    [row.id, navigate, askPublish, setTab],
  );
  const stuckNow = !!studio?.issues.some((i) => i.level === "error");
  useEffect(() => {
    stuck.current = stuckNow;
  }, [stuckNow]);
  const problems = isStudio ? (studio?.issues.filter((i) => i.level === "error").length ?? 0) : checks.filter((c) => c.blocks).length;
  const action: HeaderAction | undefined =
    isStudio && studio?.publishing
      ? { label: "Publishing", onClick: () => undefined, disabled: true, busy: true }
      : pill === "live"
        ? undefined
        : { label: pill === "changed" ? "Publish changes" : "Publish", onClick: onPublish, problems };
  // A form with only its brand kit changed has nothing else to name.
  const goingChanges = useMemo(() => {
    if (!going) return [];
    const list = changesOf(data.published, going.form);
    return list.length ? list : [{ icon: "palette", text: "Form brand" }];
  }, [going, data.published]);
  /** To the spot in the Studio where something is fixed, from whichever tab is open. */
  const goFix = (where: string) => {
    if (control.current) return control.current.go(where);
    wantGo.current = where;
    wantLogic.current = false;
    setTab("build");
  };
  const studioMsg = isStudio && studio?.msg && !/first$/.test(studio.msg) ? studio.msg : "";

  const syncProps = { ...props, form, formId: row.id, dests: data.dests, sources: data.sources, crm, failed: data.failed, reload, patchDests, onFix: goto, issueCtx };
  return (
    <div className="relative flex h-full min-h-0 flex-col bg-card">
      <FormHeader
        navigate={navigate}
        name={name}
        onRename={rename}
        state={pill}
        saving={saving === "saving"}
        tab={tab}
        onTab={pickTab}
        build={isStudio}
        logic={!studio || !!studio.canLogic}
        subs={data.subs}
        tools={(tab === "build" || tab === "logic") && isStudio ? <StudioTools st={studio} control={control} /> : undefined}
        syncDot={failedWeek ? `${failedWeek} ${failedWeek === 1 ? "lead failed to sync" : "leads failed to sync"} to the CRM` : undefined}
        more={
          <IconButton label="More" onClick={(e) => setMenu(menu ? null : e.currentTarget)} aria-haspopup="menu" aria-expanded={!!menu}>
            <Ic n="more" />
          </IconButton>
        }
        action={action}
        actionRef={actionRef}
      />
      {ownAi ? <OwnAi onClose={() => setOwnAi(false)} /> : null}
      {menu ? (
        <Menu
          anchor={menu}
          width={228}
          onClose={() => setMenu(null)}
          items={[
            ...(isStudio ? [{ icon: <Plug size={14} />, label: "Design from your own AI", run: () => setOwnAi(true) }] : []),
            ...(isStudio ? [{ icon: "check", label: studio?.issues.length ? `Form check (${studio.issues.length})` : "Form check", disabled: !studio, run: () => setCheckAt(actionRef.current ?? menu) }] : []),
            // The form's one menu (the Studio has none of its own): the live form opens in a new tab once it's published.
            ...(row.version ? [{ icon: "ext", label: "View live form", run: () => void window.open(`${window.location.origin}/f/${row.id}`, "_blank", "noopener") }] : []),
            ...(isStudio && (tab === "build" || tab === "logic") ? [{ icon: "globe", label: "Languages", disabled: !studio, run: () => control.current?.go("langs") }] : []),
            { icon: "dup", label: "Duplicate", run: () => void duplicate() },
            row.status === "paused" ? { icon: "eye", label: "Resume form", run: () => void setStatus("live") } : { icon: "clock", label: "Pause form", disabled: !isLive, run: () => void setStatus("paused") },
            "hr",
            { icon: "trash", label: "Delete form", danger: true, run: () => void remove() },
          ]}
        />
      ) : null}
      {saving === "offline" ? (
        <div className="flex min-h-[44px] shrink-0 flex-wrap items-center gap-[10px] border-b border-line bg-paper py-[6px] pr-[12px] pl-[16px] text-[13px]">
          <span className="inline-flex size-[24px] shrink-0 items-center justify-center rounded-[7px] bg-butter-wash text-butter">
            <Ic n="warn" s={13} />
          </span>
          <b className="font-semibold text-ink">Not saved</b>
          <span className="min-w-0 flex-1 text-body">{error || "Your changes are stored on this device and will be saved when the connection is restored"}</span>
          <button type="button" className={GHOST_SM} onClick={() => void save()}>
            Retry now
          </button>
        </div>
      ) : error || studioMsg ? (
        <div className="shrink-0 border-b border-line px-[16px] py-[8px]">
          <ErrorNote message={error || studioMsg} />
        </div>
      ) : null}
      <div className="relative flex min-h-0 flex-1 flex-col">
        {(tab === "build" || tab === "logic") && isStudio ? (
          <Studio sb={sb} session={session} ws={ws} navigate={navigate} formId={row.id} noChat={data.chatState === null} onState={onStudio} onPublish={() => (pill === "live" ? pickTab("share") : onPublish())} onOwnAi={() => setOwnAi(true)} controlRef={control} />
        ) : tab === "submissions" ? (
          <Submissions key={subsView} total={data.subs} {...props} form={form} formId={row.id} name={name} dests={data.dests} sources={data.sources} onFix={goto} start={subsView} live={!!row.version} onShare={(way) => (setShareWay(way), pickTab("share"))} onJunk={() => (setSub("junk"), pickTab("settings"))} />
        ) : tab === "share" ? (
          isStudio ? (
            <SharePage way={shareWay} onWay={setShareWay} {...props} form={form} row={row} apply={apply} kit={kit} site={data.site} quiet={pill !== "live"} changed={pill === "changed"} />
          ) : (
            <Share {...props} form={form} row={row} apply={apply} kit={kit} site={data.site} />
          )
        ) : tab === "sync" ? (
          <Sync {...syncProps} />
        ) : (
          <Setup {...props} form={form} apply={apply} sub={sub} onSub={setSub} onEmails={data.flow ? () => navigate("workflows", data.flow!.id, "from=form") : undefined} tools={isStudio ? <SyncGroup {...syncProps} /> : undefined} formId={row.id} routing={live.data?.body ?? null} onReview={() => (setSubsView("spam"), setTab("submissions"))} subs={data.subs} name={name} paused={row.version ? row.status === "paused" : null} onStatus={(st) => void setStatus(st)} />
        )}
      </div>
      {dialog === "publish" ? <PublishDialog name={row.name} checks={checks} live={!!row.version} onClose={() => setDialog(null)} onPublish={publish} onGo={goto} error={error} /> : null}
      {checkAt && isStudio && studio ? <FormCheck anchor={checkAt} issues={studio.issues} onGo={goFix} onClose={() => setCheckAt(null)} /> : null}
      {going ? <PublishList anchor={going.at} live={!!row.version} changes={goingChanges} notes={studio?.issues ?? []} onGo={goFix} onPublish={publishNow} onClose={() => setGoing(null)} /> : null}
      {note.node}
    </div>
  );
}

/** Publish: what to look at first. A missing email or a form the checker refuses can't go live; the rest can. */
function PublishDialog({ name, checks, live, onClose, onPublish, onGo, error }: { name: string; checks: ReturnType<typeof publishChecks>; live: boolean; onClose: () => void; onPublish: () => Promise<void>; onGo: (q: string) => void; error: string }) {
  const [busy, setBusy] = useState(false);
  const bad = checks.filter((c) => c.lvl !== "ok");
  const blocks = checks.some((c) => c.blocks);
  return (
    <Wizard
      name={live ? "Publish changes" : "Publish"}
      title={bad.length ? `${bad.length} ${bad.length === 1 ? "thing" : "things"} to review` : "Ready to publish"}
      label={live ? "Publish changes" : "Publish"}
      stage={<BrowserPicture url={typeof window === "undefined" ? "" : window.location.host} title={name} shows="form" />}
      onClose={onClose}
      footer={
        <Button
          disabled={blocks}
          busy={busy}
          onClick={async () => {
            setBusy(true);
            await onPublish();
            setBusy(false);
          }}
        >
          {bad.length && !blocks ? "Publish anyway" : live ? "Publish changes" : "Publish"}
        </Button>
      }
    >
      <div className="flex flex-col gap-[8px]">
        {checks.map((c, i) => (
          <div key={`${c.t}${i}`} className="flex items-start gap-[10px] rounded-lg shadow-rest px-[12px] py-[10px]">
            <span className={`inline-flex size-[24px] shrink-0 items-center justify-center rounded-[7px] ${c.lvl === "ok" ? "bg-signal-soft text-signal" : c.lvl === "warn" ? "bg-butter-wash text-butter" : "bg-rose-wash text-rose"}`}>
              <Ic n={c.lvl === "ok" ? "check" : "warn"} s={12} />
            </span>
            <span className="min-w-0 flex-1">
              <b className="block font-medium text-ink">{c.t}</b>
              {c.s ? <span className="text-[13px] text-muted">{c.s}</span> : null}
            </span>
            {c.q ? (
              <button type="button" className={GHOST_SM} onClick={() => onGo(c.q!)}>
                Open
              </button>
            ) : null}
          </div>
        ))}
      </div>
      <ErrorNote message={error} className="mt-3" />
    </Wizard>
  );
}

/**
 * The Studio's buttons in the page's header: undo and redo while editing, then Preview, which shows the form on the
 * whole Studio as a visitor fills it; Back to editor goes back. They wait while there's no form yet.
 */
function StudioTools({ st, control }: { st: StudioState | null; control: React.RefObject<StudioControl | null> }) {
  if (st?.previewing)
    return (
      <Button variant="ghost" data-form-preview="" aria-pressed onClick={() => control.current?.preview()}>
        <Ic n="back" />
        Back to editor
      </Button>
    );
  return (
    <>
      <span className="inline-flex items-center" role="group" aria-label="History">
        <IconButton label="Undo" data-studio-undo="" disabled={!st?.canUndo} onClick={() => control.current?.undo()}>
          <Ic n="undo" />
        </IconButton>
        <IconButton label="Redo" data-studio-redo="" disabled={!st?.canRedo} onClick={() => control.current?.redo()}>
          <Ic n="redo" />
        </IconButton>
      </span>
      <Button variant="ghost" data-form-preview="" aria-label="Preview" title="Preview the form as a visitor" className="max-[1400px]:w-[36px] max-[1400px]:px-0" aria-pressed={false} disabled={!st?.canPreview} onClick={() => control.current?.preview()}>
        <Ic n="eye" />
        <span className="max-[1400px]:hidden">Preview</span>
      </Button>
    </>
  );
}
