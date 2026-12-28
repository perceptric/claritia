"use client";

/* eslint-disable react-hooks/preserve-manual-memoization -- advice for the React Compiler, which the build does not use; the memos here are kept by hand. */

// One group's emails on a canvas (docs/email-canvas-b1.md): side by side in the group's order, as they'd arrive, on a
// surface you can pan and zoom (canvas/Surface.tsx), each on desktop beside phone when asked (boards.ts). It takes the
// whole window: one top bar (TopBar.tsx), Layers, Insert and Tia on the left (LeftPanel.tsx), settings on the right
// (Inspector.tsx), ⌘K for everything (editorCommands.tsx); docs/email-editor-framer.md. Click picks an email (Shift adds), ← and → step, Enter or a
// double-click on its name zooms to it (campaign drafts are edited here, docs/email-canvas-b5.md 6.2). The top bar holds the pick's Check, Comment, Test, Send
// and More (Rename, Duplicate, Code, Move to group, Take out of the group, Delete); a sent email offers Results and
// Duplicate; several picked, Move to group and Delete. Drag an email by its name or grip to reorder it; drag a side
// handle to resize it (600, 640 or 700 px). Add email makes a new draft, uses a template or brings one in from
// Campaigns. "Ungrouped" is every email in no group, newest first; it can't be renamed or reordered.
//
// Editing (docs/email-canvas-b2.md): a click inside an email picks the element under the pointer, with its outline,
// tag, padding and margin to drag, and element bar; Shift adds parts. Escape steps out, Enter steps in,
// ↑ and ↓ follow reading order, Tab goes to siblings, Alt+Shift+↑ and ↓ move, ⌘D duplicates, Delete removes, ⌘Z and
// ⇧⌘Z undo and redo in that email. Changes show in the frame at once and save 800 ms after the last one.

import { MenuIcon } from "../../actionIcons";
import type { SupabaseClient } from "@supabase/supabase-js";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { boundsOf, dropSlot, firstView, nearView, readableView, rowLayout, snapWidth, toolbarSpot, toScreen, toWorld, type Box, type Camera, type Size } from "@/lib/canvas/view";
import { distances, dragColumns, dragSpace } from "@/lib/canvas/measure";
import { boardKey, boardOf, PAIR_GAP, PHONE, type ViewMode } from "./boards";
import { setEmailProp } from "@/lib/design/email/edit";
import { dropMany, duplicateMany, moveMany, rangeOf, removeMany, setMany } from "@/lib/design/email/many";
import { insertReady } from "@/lib/design/email/sections";
import { copyStyles, pasteStyles, type StyleClip } from "@/lib/design/email/styleClip";
import { emailPartsOf } from "@/lib/design/email/parts";
import { setColumns } from "@/lib/design/email/ops";
import type { Client, Prop } from "@/lib/design/props";
import { useFullWindow } from "../../fullWindow";
import { TopBar } from "./TopBar";
import { Breadcrumb } from "./Breadcrumb";
import { EditorSearch, type Act } from "./editorCommands";
import { literal } from "@/lib/design/cascade";
import { newBlock, newEmailId, newWidget, readBlock, readEmailDoc, type Block, type EmailDoc } from "@/lib/design/email/doc";
import { addBlock, duplicateEl, findEl, removeEl, updateBlock, updateSection, type Place } from "@/lib/design/email/ops";
import { insertComponent } from "@/lib/design/email/components";
import { editStops } from "@/lib/design/email/editCheck";
import { pastePlace, transferEl } from "@/lib/design/email/clip";
import type { EmailPartKey } from "@/lib/design/email/parts";
import { paddingZones, partFromClasses, type Box as LocalBox, type Zone } from "@/lib/design/email/pick";
import { resolveEmail, type EmailState } from "@/lib/design/email/style";
import { applyDrop, firstChildOf, KIND_LABEL, kindOf, layerTree, moveStep, nextInOrder, parentOf, siblingOf } from "@/lib/design/email/tree";
import { allVariables } from "@/lib/design/model";
import { ChevronDown, Code, Grip, Layers, Mail, MoreHorizontal, Plus, Send, Undo } from "../../../Icons";
import { Surface, type SurfaceApi } from "../../canvas/Surface";
import { askConfirm, askText } from "../../Dialogs";
import { Popover } from "../../FilterBar";
import { Drawing } from "../../Drawing";
import { CodeView } from "../../email/CodeView";
import { imageFiles, MIN_IMAGE, uploadImage } from "../../email/uploadImage";
import { Badge, Button, ErrorBoundary, ErrorNote, errorText, invalidate, Loading, must, Page, postJson, setLeaveGuard, useQuery, type Tone, type ViewProps } from "../../ui";
import { toast } from "../../Toaster";
import type { Kit } from "../../forms/shared";
import { Artboard } from "./Artboard";
import { CanvasSend } from "./CanvasSend";
import { Inspector } from "./Inspector";
import { LayerTree } from "./LayerTree";
import { Overlay } from "./Overlay";
import { docOf, previewHtml, sourceHtml, widthOf, type CanvasKit, type CanvasRow } from "./preview";
import type { DesignSystem } from "@/lib/design/model";
import { useCanvasEditor } from "./useCanvasEditor";
import { useCanvasDrag } from "./useCanvasDrag";
import { DragLayer } from "./DragLayer";
import { InsertPanel, type AddItem } from "./AddPanel";
import { LeftPanel, type LeftTab } from "./LeftPanel";
import { CanvasChat, type PlanItem } from "./CanvasChat";
import { addChip, type Chip } from "@/lib/design/email/turn";
import { AiAvatar, AiMark } from "../../Ai";
import { Avatars, Cursors, HeldMark } from "./Presence";
import { useCollab } from "./useCollab";
import { VersionPill, versionTime, type Version } from "./VersionPill";
import { Composer, Pin, ThreadCard, type CommentRow } from "./Comments";
import { Check, Message, Warn } from "../../../Icons";
import { compileEmail } from "@/lib/design/email/compile";
import { useImageResize } from "./useImageResize";
import { ComposeDialog } from "./ComposeDialog";
import { useTemplateBrand } from "../templates/brand";
import { TemplateGallery } from "../templates/lazy";
import type { MadeEmail } from "../templates/TemplateGallery";
import { blankEmail } from "@/lib/design/email/compose";
import { useCanvasClipboard } from "./useCanvasClipboard";
import { FormatBar } from "./FormatBar";
import { useTyping } from "./useTyping";
import { typable } from "@/lib/design/email/typing";
import { cleanBody } from "@/lib/workflows/check";
import { emailSteps, sameEmail } from "@/lib/workflows/stepEmails";
import { MERGE_KEYS } from "@/lib/workflows/merge";
import { detailsOf, sampleOf, txEmails } from "@/lib/workflows/tx";
import { EmailBuilder } from "../../email/EmailBuilder";
import { kitsBrandFirst } from "@/lib/brand/workspaceKit";
import { emailTokens } from "@/lib/design/email/look";
import { savesDone } from "@/lib/emails/leaving";
import { cache } from "@/lib/queryCache";
import { UserError } from "@/lib/errors";

export const UNGROUPED = "ungrouped";
/** The workspace's System emails (docs/system-emails.md): one canvas, "campaigns/group/system". */
/** The old System emails group (164): its meeting emails went with Scheduling, so it opens as not found. */
const OLD_SYSTEM_GROUP = "system";
const TONE: Record<string, Tone> = { sent: "green", sending: "amber", scheduled: "sky", paused: "amber", draft: "gray" };
const LABEL: Record<string, string> = { sent: "Sent", sending: "Sending", testing: "Testing", scheduled: "Scheduled", paused: "Paused", draft: "Draft" };
type Menu = { anchor: HTMLElement; items: { label: string; run: () => void; danger?: boolean; hint?: string; group?: string; disabled?: boolean }[] } | null;
/** The element picked inside the email being edited; null is the whole email. */
type El = { email: string; id: string; part: EmailPartKey | null };
type Edges = Record<"top" | "right" | "bottom" | "left", number>;
type Boxes = {
  picked: LocalBox | null;
  hover: LocalBox | null;
  pad: Zone[];
  img: LocalBox | null;
  pins: Record<string, { email: string; x: number; y: number }>;
  /** Padding and margin of the picked part, and the box its padding sits in, for the spacing handles. */
  space: { padding: Edges; margin: Edges | null; inner: LocalBox } | null;
  /** The lines between the columns of the picked section. */
  cols: { box: LocalBox; row: number }[];
  /** Every picked part, when there are several. */
  many: { id: string; box: LocalBox }[];
  /** The picked part on the other board, and what the picked part sits in. */
  twin: LocalBox | null;
  outer: LocalBox | null;
};
const NO_BOXES: Boxes = { picked: null, hover: null, pad: [], img: null, pins: {}, space: null, cols: [], many: [], twin: null, outer: null };
// Built emails, by document and styles, so a change rebuilds only the emails it touched.
const built = new WeakMap<EmailDoc, { system: DesignSystem; dark: boolean; client: Client | null; kits: unknown; status: string; html: string }>();
function htmlFor(row: CanvasRow, kits: CanvasKit[], doc: EmailDoc, system: DesignSystem, dark: boolean, client: Client | null = null): string {
  const c = built.get(doc);
  if (c && c.system === system && c.dark === dark && c.client === client && c.kits === kits && c.status === row.status) return c.html;
  const k = kits.find((x) => x.id === doc.kitId) ?? kits[0];
  const html = previewHtml(row, kits, { doc, system, tokens: emailTokens(k?.tokens), dark, ...(client ? { client } : {}) });
  built.set(doc, { system, dark, client, kits, status: row.status, html });
  return html;
}
const sameBox = (a: LocalBox | null, b: LocalBox | null) => (!a || !b ? a === b : a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h);

/** Someone else's live copy of an email, read like a saved one (once per copy). */
const liveDocs = new WeakMap<object, EmailDoc>();
function liveDoc(raw: unknown): EmailDoc | null {
  if (!raw || typeof raw !== "object") return null;
  const hit = liveDocs.get(raw);
  if (hit) return hit;
  const d = readEmailDoc(raw, { allowHtml: true });
  liveDocs.set(raw, d);
  return d;
}

/** Each row's draft revision (177), read on its own so the canvas still loads where the database doesn't have it yet:
 * then saves go without one, as before. */
async function withRevs(sb: SupabaseClient, ws: string, list: CanvasRow[]): Promise<CanvasRow[]> {
  if (!list.length) return list;
  const { data, error } = await sb.from("emails").select("id, draft_rev").eq("workspace_id", ws).in("id", list.map((r) => r.id));
  if (error || !data) return list;
  const revs = new Map((data as { id: string; draft_rev: number }[]).map((x) => [x.id, x.draft_rev]));
  return list.map((r) => (revs.has(r.id) ? { ...r, draft_rev: revs.get(r.id) } : r));
}

/** One transactional email's canvas (docs/transactional-build.md): its buttons, the line when it can't send, and whether it follows the marketing rules. */
/** An upload's note stays until it ends; what went wrong stays long enough to read. */
const UPLOAD_NOTE_MS = 60_000;
const UPLOAD_ERROR_MS = 6000;
export type TxHead = { actions: React.ReactNode; notice: React.ReactNode; marketing: boolean };

export function EmailCanvasPage({ sb, session, ws, role, navigate, groupId, pick, tx }: ViewProps & { groupId: string; pick?: string | null; tx?: TxHead }) {
  const ungrouped = groupId === UNGROUPED;
  // An automation's emails (docs/email-unify-plan.md, E3): "wf:<workflow id>". They come and go with their steps and
  // are sent by the automation, so this canvas has no Send, Add email, Duplicate, Delete or moving between groups.
  const wfId = groupId.startsWith("wf:") ? groupId.slice(3) : null;
  const auto = !!wfId;
  // One transactional email: "tx:<id>". It's added and removed in Workflows; its words change here.
  const txId = groupId.startsWith("tx:") ? groupId.slice(3) : null;
  // One campaign's email, from its Design tab: "em:<id>" (docs/email-editor-framer.md).
  const emId = groupId.startsWith("em:") ? groupId.slice(3) : null;
  const fixed = auto || !!txId || !!emId;
  const oneId = txId ?? emId;
  useFullWindow();
  const FIXED_NOTE = emId ? "This email belongs to its campaign." : txId ? "This email is managed on its own page. Create additional emails in Workflows." : "Workflow emails are managed by their steps. Edit them in the workflow.";
  const group = useQuery(
    `email_group:${groupId}`,
    async () =>
      ungrouped
        ? { id: UNGROUPED, name: "Ungrouped" }
        : groupId === OLD_SYSTEM_GROUP
          ? null
          : txId
          ? await (async () => {
              const e = must(await sb.from("emails").select("id, name").eq("id", txId).eq("workspace_id", ws.id).eq("kind", "transactional").neq("status", "archived").maybeSingle()) as { id: string; name: string } | null;
              return e ? { id: groupId, name: e.name } : null;
            })()
          : emId
          ? await (async () => {
              const e = must(await sb.from("emails").select("id, name").eq("id", emId).eq("workspace_id", ws.id).eq("kind", "broadcast").neq("status", "archived").maybeSingle()) as { id: string; name: string } | null;
              return e ? { id: groupId, name: e.name } : null;
            })()
          : wfId
          ? await (async () => {
              const w = must(await sb.from("workflows").select("id, name").eq("id", wfId).eq("workspace_id", ws.id).maybeSingle()) as { id: string; name: string } | null;
              return w ? { id: groupId, name: w.name } : null;
            })()
          : (must(await sb.from("email_groups").select("id, name").eq("id", groupId).eq("workspace_id", ws.id).maybeSingle()) as { id: string; name: string } | null),
    { staleMs: 0 },
  );
  async function loadRows(): Promise<CanvasRow[]> {
    const base = "id, name, subject, preheader, status, doc, html, group_id, group_position, updated_at, step_id";
    if (groupId === OLD_SYSTEM_GROUP) return [];
    // A transactional email's sample data fills its preview and its Data menu.
    const q = sb.from("emails").select(txId ? `${base}, sample_data` : base).eq("workspace_id", ws.id);
    const r = txId
      ? await q.eq("id", txId).eq("kind", "transactional").neq("status", "archived")
      : emId
      ? await q.eq("id", emId).eq("kind", "broadcast").neq("status", "archived")
      : wfId
      ? await q.eq("kind", "journey").eq("workflow_id", wfId).order("group_position")
      : ungrouped
        ? await q.eq("kind", "broadcast").neq("status", "archived").is("group_id", null).is("ab_of", null).order("updated_at", { ascending: false }).limit(300)
        : await q.eq("kind", "broadcast").neq("status", "archived").eq("group_id", groupId).order("group_position").order("created_at");
    const found = (must(r) ?? []) as unknown as CanvasRow[];
    if (!wfId || !found.length) return found;
    // A transactional workflow's emails (docs/transactional-workflows.md) show the details the app sends as samples, and their Data menu lists them.
    const w = must(await sb.from("workflows").select("draft").eq("id", wfId).maybeSingle()) as { draft: unknown } | null;
    const body = cleanBody(w?.draft);
    const sends = txEmails(body);
    const sample = { ...Object.fromEntries(MERGE_KEYS.map((k) => [k, sampleOf(k)])), ...Object.fromEntries(detailsOf(body).map((d) => [d.key, sampleOf(d.key)])) };
    return found.map((x) => (x.step_id && sends.has(x.step_id) ? { ...x, sample_data: sample } : x));
  }
  const rows = useQuery(`email_canvas:${groupId}`, async () => (await savesDone(), withRevs(sb, ws.id, await loadRows())), { staleMs: 0 });
  // Back on the campaign's own page, the email is read again.
  useEffect(() => (emId ? () => cache.drop(`campaign:${emId}`) : undefined), [emId]);
  // What the automation's live version sends, to mark emails edited since it was published.
  const liveBody = useQuery(wfId ? `wf_live:${wfId}` : null, async () => {
    const w = must(await sb.from("workflows").select("live_version").eq("id", wfId!).maybeSingle()) as { live_version: number | null } | null;
    if (!w?.live_version) return null;
    const v = must(await sb.from("workflow_versions").select("body").eq("workflow_id", wfId!).eq("version", w.live_version).maybeSingle()) as { body: unknown } | null;
    return v ? cleanBody(v.body) : null;
  });
  const changedSinceLive = (r: CanvasRow) => {
    if (!liveBody.data || !r.step_id) return false;
    const was = emailSteps(liveBody.data).find((s) => s.id === r.step_id);
    return !!was && !sameEmail(was.email, { subject: r.subject, doc: r.doc });
  };
  // The state people see (Paused, Sent once everything went) comes from email_campaigns.
  const states = useQuery(`email_campaigns:${ws.id}`, async () => (must(await sb.rpc("email_campaigns", { p_ws: ws.id })) ?? []) as { id: string; status: string }[]);
  const kits = useQuery(`email_canvas_kits:${ws.id}`, async () =>
    ((must(await kitsBrandFirst(sb, ws.id, "id, name, tokens, logo_url, design, design_live, design_rev")) ?? []) as Omit<Kit, "notes" | "source_url" | "scan_status" | "scan_error" | "scanned_at">[]).map(
      (k): Kit & { design: unknown } => ({ notes: [], source_url: null, scan_status: null, scan_error: null, scanned_at: null, ...k, tokens: k.tokens ?? {}, design: k.design ?? null }),
    ),
  );
  const groups = useQuery(`email_groups_list:${ws.id}`, async () => (must(await sb.from("email_groups").select("id, name").eq("workspace_id", ws.id).order("created_at")) ?? []) as { id: string; name: string }[]);

  const surface = useRef<SurfaceApi>(null);
  // Desktop and phone side by side, or one of them, remembered on this computer. One email opens as the pair.
  const [mode, setModeRaw] = useState<ViewMode>(() => {
    try {
      const v = typeof window !== "undefined" ? window.localStorage.getItem("claritia:canvas-view") : null;
      if (v === "both" || v === "desktop" || v === "phone") return v;
    } catch {
      /* private window */
    }
    return pick || oneId ? "both" : "desktop";
  });
  // The side being edited: what's picked, dragged and typed is on this one, and styles go to its screen size.
  const [phone, setPhone] = useState(mode === "phone");
  const side = useRef(phone);
  /** Shows the emails as one mail app draws them; null as they're made. */
  const [client, setClient] = useState<Client | null>(null);
  const [picked, setPicked] = useState<string[]>(() => (pick ? [pick] : []));
  const [hover, setHover] = useState<string | null>(null);
  const [heights, setHeights] = useState<Record<string, number>>({});
  const [widths, setWidths] = useState<Record<string, number>>({});
  const [drag, setDrag] = useState<{ id: string; x0: number; y0: number; on: boolean; dx: number; dy: number; slot: number; shift: Record<string, number>; lineX: number } | null>(null);
  const [resize, setResize] = useState<{ id: string; side: "l" | "r"; x0: number; w0: number } | null>(null);
  const [menu, setMenu] = useState<Menu>(null);
  // New email: Tia writes it from what it's about (ComposeDialog); null when closed.
  const [compose, setCompose] = useState<{ busy: boolean; error: string | null } | null>(null);
  // The email template gallery (docs/email-templates-plan.md): on one template, on all of them, or closed.
  const [gallery, setGallery] = useState<{ start: string | null } | null>(null);
  const templateBrand = useTemplateBrand(sb, ws.id, ws.name);
  // The draft a failed write made, so trying again fills it in place of making another.
  const composed = useRef<string | null>(null);
  const [sending, setSending] = useState<CanvasRow | null>(null);
  const [code, setCode] = useState<{ html: string; name: string } | null>(null);
  // The classic editor (the block builder) open on one email.
  const [classic, setClassic] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [publishing, setPublishing] = useState(false);
  const [tbw, setTbw] = useState(260);
  // Which emails load their frame: near the view, and kept until three screens away. Before the camera is placed,
  // the first few (and the one asked for) load so the first view can measure them.
  const [loaded, setLoaded] = useState<Set<string>>(() => new Set(pick ? [pick] : []));
  const toolbar = useRef<HTMLDivElement>(null);
  // Editing inside one email (B2).
  const [el, setEl] = useState<El | null>(null);
  const [elHover, setElHover] = useState<string | null>(null);
  // Several parts of one email picked at once: they count while the last one picked is the one in `el`.
  const [more, setMore] = useState<{ anchor: string; ids: string[] }>({ anchor: "", ids: [] });
  const [overPhone, setOverPhone] = useState(false);
  // Alt shows distances to what's under the pointer.
  const [alt, setAlt] = useState(false);
  const [spacing, setSpacing] = useState<{ kind: "padding" | "margin"; side: keyof Edges } | null>(null);
  const [colDrag, setColDrag] = useState<number | null>(null);
  const [finding, setFinding] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [styleClip, setStyleClip] = useState<StyleClip | null>(null);
  // Under 1,024 px the settings are a sheet that opens with a pick and closes with its X.
  // On a small window the settings are a sheet over the email, so they wait for a click.
  const [panel, setPanel] = useState(() => typeof window === "undefined" || window.innerWidth >= 1024);
  // The left panel (Tia and the + panel's Add tab), remembered per canvas on this computer (B4, B5).
  const leftKey = `claritia:editor-left:${oneId ? "one" : groupId}`;
  const [left, setLeftRaw] = useState<LeftTab | null>(() => {
    try {
      const v = typeof window !== "undefined" ? window.localStorage.getItem(leftKey) : null;
      if (v === "tia" || v === "insert" || v === "layers") return v;
      return v === "" ? null : typeof window !== "undefined" && window.innerWidth >= 1024 ? "layers" : null;
    } catch {
      return null;
    }
  });
  const setLeft = (v: LeftTab | null) => {
    setLeftRaw(v);
    try {
      window.localStorage.setItem(leftKey, v ?? "");
    } catch {
      /* private window: just not remembered */
    }
  };
  // Tia (B5): the chips that say what she may change, emails she just changed (a green ring), and new emails she writes.
  const [chips, setChips] = useState<Chip[]>([]);
  const [flash, setFlash] = useState<string[]>([]);
  const [writing, setWriting] = useState<{ key: string; name: string; failed: boolean; retry?: () => void }[]>([]);
  // Versions and comments (B5c, B5d).
  const [viewing, setViewing] = useState<{ email: string; v: Version; hold: boolean } | null>(null);
  const [commentMode, setCommentMode] = useState(false);
  const [composer, setComposer] = useState<{ email: string; element: string | null; x: number; y: number } | null>(null);
  const [openThread, setOpenThread] = useState<{ id: string; anchor: HTMLElement } | null>(null);
  const [showResolved, setShowResolved] = useState(false);
  // Emails changed by hand since their last version: a saved point when the pick leaves them (B5c).
  const versionDirty = useRef(new Set<string>());
  const threadsRef = useRef<CommentRow[][]>([]);
  // A new text block types at once, after its frame shows it.
  const pendingType = useRef<{ email: string; id: string } | null>(null);
  const [look, setLook] = useState<EmailState | undefined>(undefined);
  const [boxes, setBoxes] = useState<Boxes>(NO_BOXES);
  const [undoNote, setUndoNote] = useState<string>("");
  // What a screen reader hears after each change.
  const [announce, setAnnounce] = useState("");
  // Every board's frame by its key (desktop and phone), and the edited side's by email.
  const allFrames = useRef(new Map<string, HTMLIFrameElement>());
  const frames = useRef(new Map<string, HTMLIFrameElement>());
  const switchSide = useCallback((ph: boolean) => {
    side.current = ph;
    frames.current.clear();
    for (const [k, f] of allFrames.current) {
      const b = boardOf(k);
      if (b.phone === ph) frames.current.set(b.email, f);
    }
    setPhone(ph);
  }, []);
  const [, setFrameTick] = useState(0);
  // Opens the picture library in the panel (a double-click on a picture, a new Image block), for one element.
  const [library, setLibrary] = useState<{ id: string; n: number } | null>(null);

  const status = useCallback((r: CanvasRow) => states.data?.find((s) => s.id === r.id)?.status ?? r.status, [states.data]);
  const list = useMemo(() => rows.data ?? [], [rows.data]);
  const kitList = useMemo(() => kits.data ?? [], [kits.data]);
  // The email being edited: the one picked, alone.
  const editId = picked.length === 1 ? picked[0]! : null;
  const setRows = rows.set;
  const onSaved = useCallback(
    (id: string, doc: EmailDoc, subject: string, name: string) => {
      versionDirty.current.add(id);
      setRows((prev) => prev.map((r) => (r.id === id ? { ...r, doc, subject, preheader: doc.settings.preheader, name } : r)));
    },
    [setRows],
  );
  // One editor for every email on the canvas, with one undo history (docs/email-canvas-b4.md section 4).
  // Its own messages (an email sent meanwhile, styles changed elsewhere) show like the canvas's, a little longer.
  // Who else has this canvas open, their cursors and what they're changing (docs/optimize-plan.md O4).
  const collabRef = useRef<{ changed: (what: string, email: string | null) => void; denied: (name: string) => void }>({ changed: () => undefined, denied: () => undefined });
  const collab = useCollab({ sb, ws: ws.id, group: groupId, onChanged: (what, email) => collabRef.current.changed(what, email), onDenied: (_email, by) => collabRef.current.denied(by.name) });
  // Live editing: others' emails can't change here while they change them; each change here shows to them as it's
  // made; a save someone else beat takes their copy.
  const editor = useCanvasEditor({
    sb,
    session,
    ws: ws.id,
    rows: list,
    kits: kitList,
    onSaved: (id, doc, subject, name) => {
      onSaved(id, doc, subject, name);
      collab.changed("saved", id);
    },
    onNotice: (t) => say(t, 5000),
    held: collab.heldIds,
    onChange: (ids) => ids.forEach((id) => collab.doc(id, editorRef.current?.latest(id))),
    onStale: () => void rows.reload(),
  });
  const { unsaved, saveAll } = editor;
  const editorRef = useRef<typeof editor | null>(null);
  useEffect(() => {
    editorRef.current = editor;
  });
  const draft = editor.draft(editId);
  const editDoc = draft.id === editId ? draft.doc : null;
  const draftRef = useRef(draft);
  const listRef = useRef(list);
  useEffect(() => {
    listRef.current = list;
  });
  // The rows as they are after a save that just finished (onSaved updates them before the next render).
  const rowsNow = () => cache.get<CanvasRow[]>(`email_canvas:${groupId}`).data ?? listRef.current;
  useEffect(() => {
    draftRef.current = draft;
  });
  // A picked element that's gone (undo, another tab) falls back to the email.
  const elNow = el && editDoc && el.email === editId && findEl(editDoc, el.id) ? el : null;
  /** Every picked part, the last one picked at the end. */
  const picks = elNow ? (more.anchor === elNow.id && editDoc ? [...more.ids.filter((x) => x !== elNow.id && findEl(editDoc, x)), elNow.id] : [elNow.id]) : [];
  // Each email as the canvas shows it: its document now, in its kit's styles as edited now (an "Every heading" change
  // shows on every email of that kit). Built again only when its document, styles or dark view change.
  const htmls: Record<string, string> = {};
  for (const r of list) {
    const doc = liveDoc(collab.held[r.id] ? collab.docs[r.id] : undefined) ?? editor.docOf(r.id);
    const k = doc ? editor.kitFor(doc) : null;
    htmls[r.id] = doc && k?.state ? htmlFor(r, kitList, doc, k.state.system, look === "dark" && (r.id === editId || list.length === 1), client) : previewHtml(r, kitList);
  }
  // A version being looked at shows in place of the email (B5c).
  const viewingDoc = useMemo(() => (viewing ? readEmailDoc(viewing.v.doc, { allowHtml: true }) : null), [viewing]);
  if (viewing && viewingDoc) {
    const row = list.find((r) => r.id === viewing.email);
    const k = editor.kitFor(viewingDoc).state;
    if (row && k) htmls[viewing.email] = htmlFor({ ...row, status: "draft" }, kitList, viewingDoc, k.system, false);
  }
  // One place in the row per email, holding its desktop board, its phone board or both.
  /** How wide the desktop email is in a slot that also holds the phone one. */
  const leadOf = (w: number) => (mode === "both" ? w - PAIR_GAP - PHONE : w);
  const slots = useMemo(
    () =>
      rowLayout(
        list.map((r) => {
          const w = widths[r.id] ?? widthOf(r);
          const h = (ph: boolean) => heights[boardKey(r.id, ph)] ?? 900;
          return mode === "both" ? { id: r.id, w: w + PAIR_GAP + PHONE, h: Math.max(h(false), h(true)) } : { id: r.id, w: mode === "phone" ? PHONE : w, h: h(mode === "phone") };
        }),
      ),
    [list, mode, widths, heights],
  );
  const boards = useMemo(
    () =>
      slots.flatMap((s) => {
        const one = (ph: boolean, x: number, w: number) => ({ id: boardKey(s.id, ph), email: s.id, phone: ph, x, y: s.y, w, h: heights[boardKey(s.id, ph)] ?? 900 });
        if (mode !== "both") return [one(mode === "phone", s.x, s.w)];
        const w = s.w - PAIR_GAP - PHONE;
        return [one(false, s.x, w), one(true, s.x + w + PAIR_GAP, PHONE)];
      }),
    [slots, mode, heights],
  );
  // The edited side's boards, by email: what picks, handles, comments and drops are placed on.
  const rects = useMemo(() => boards.filter((b) => b.phone === phone).map(({ email, x, y, w, h }) => ({ id: email, x, y, w, h })), [boards, phone]);
  const all = useMemo(() => boundsOf(slots), [slots]);
  const pickedBox = useMemo(() => boundsOf(slots.filter((r) => picked.includes(r.id))), [slots, picked]);
  const firstIds = useMemo(() => (pick && list.some((r) => r.id === pick) ? [pick] : list.slice(0, 4).map((r) => r.id)), [list, pick]);
  const measured = list.length === 0 || firstIds.every((id) => (mode === "both" ? heights[id] && heights[boardKey(id, true)] : heights[boardKey(id, mode === "phone")]));
  const onView = useCallback(
    (c: Camera, view: Size) => {
      const near1 = nearView(slots, c, view, 1);
      const far3 = nearView(slots, c, view, 3);
      setLoaded((cur) => {
        let changed = false;
        const next = new Set(cur);
        for (const id of near1) if (!next.has(id)) (next.add(id), (changed = true));
        for (const id of cur) if (!far3.has(id)) (next.delete(id), (changed = true));
        return changed ? next : cur;
      });
    },
    [slots],
  );
  // A workflow's emails go back to the workflow; any other group to Workflows.
  const back = () => (wfId ? navigate("emails", `automations/${wfId}`) : emId ? navigate("emails", `campaigns/${emId}/overview`) : txId ? navigate("emails", "transactional") : navigate("emails"));
  const backLabel = wfId ? "Workflow" : emId ? "Campaign" : txId ? "Transactional" : "Workflows";
  const setMode = (m: ViewMode) => {
    setModeRaw(m);
    if (m !== "both") switchSide(m === "phone");
    try {
      window.localStorage.setItem("claritia:canvas-view", m);
    } catch {
      /* private window: just not remembered */
    }
  };
  /** Which screen size styles go to: the other board of the pair, or the other view. */
  const say = useCallback((t: string, ms = 2600) => {
    setNotice(t);
    window.setTimeout(() => setNotice((n) => (n === t ? "" : n)), ms);
  }, []);
  const reload = () => {
    void rows.reload();
    invalidate(`email_campaigns:${ws.id}`);
    invalidate(`email_groups:${ws.id}`);
  };
  const run = async (fn: () => Promise<unknown>) => {
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(errorText(e));
    }
  };
  const place = (id: string, gid: string | null, pos: number | null) => sb.rpc("email_group_place", { p_ws: ws.id, p_email: id, p_group: gid, p_position: pos }).then(must);
  const focusId = (id: string) => {
    const r = slots.find((x) => x.id === id);
    if (r) surface.current?.focus({ x: r.x, y: r.y, r: r.x + r.w, b: r.y + r.h });
  };

  const onHeight = useCallback((id: string, h: number) => setHeights((m) => (m[id] === h ? m : { ...m, [id]: h })), []);
  const onHover = useCallback((id: string | null) => {
    setHover(id);
    if (!id) setElHover(null);
  }, []);
  // Campaign drafts are edited here (B5e): "opening" an email zooms to it.
  // The top bar's place for the canvas's tools and zoom.
  const [tools, setTools] = useState<HTMLElement | null>(null);
  /** Clears the pick; with one email on the canvas it stays picked, so its settings stay open. */
  const clearPick = () => {
    if (list.length !== 1) setPicked([]);
    setEl(null);
  };
  const onlyId = list.length === 1 ? list[0]!.id : null;
  if (onlyId && !picked.length) setPicked([onlyId]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Alt") setAlt(e.type === "keydown");
      if (e.type === "keydown" && (e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "k") {
        // The editor's own search, ahead of the app's.
        e.preventDefault();
        e.stopImmediatePropagation();
        setFinding((v) => !v);
      }
    };
    const off = () => setAlt(false);
    window.addEventListener("keydown", key, true);
    window.addEventListener("keyup", key, true);
    window.addEventListener("blur", off);
    return () => {
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("keyup", key, true);
      window.removeEventListener("blur", off);
    };
  }, []);
  const zoomRef = useRef<(id: string) => void>(() => undefined);
  const open = useCallback((id: string) => zoomRef.current(id), []);

  // The element under the pointer, found through the email's own frame: the innermost marked element that's in the
  // document (a component's inner blocks climb to their section), and the part clicked.
  const docFor = (email: string): EmailDoc | null => editor.latest(email);
  const hitAt = (email: string, x: number, y: number, ph = side.current): El | null => {
    const f = allFrames.current.get(boardKey(email, ph));
    const d = f?.contentDocument;
    const doc = docFor(email);
    if (!f || !d || !doc) return null;
    const box = f.getBoundingClientRect();
    const z = surface.current?.camera().z ?? 1;
    const t = d.elementFromPoint((x - box.left) / z, (y - box.top) / z);
    for (let n: Element | null = t; n; n = n.parentElement) {
      const id = n.getAttribute("data-eid");
      if (!id || id === "email") continue;
      const found = findEl(doc, id);
      if (!found) continue;
      if (found.section.component && !found.section.component.edit) return { email, id: found.section.id, part: null };
      let part: EmailPartKey | null = null;
      for (let m: Element | null = t; m && m !== n.parentElement; m = m.parentElement) {
        part = partFromClasses(m.classList, id);
        if (part) break;
      }
      return { email, id, part };
    }
    return null;
  };
  const onFrame = useCallback((id: string, f: HTMLIFrameElement | null) => {
    const b = boardOf(id);
    if (f) allFrames.current.set(id, f);
    else allFrames.current.delete(id);
    if (b.phone === side.current) {
      if (f) frames.current.set(b.email, f);
      else frames.current.delete(b.email);
    }
    setFrameTick((t) => t + 1);
  }, []);
  // Typing { in a transactional email opens its Data menu.
  const [dataMenu, setDataMenu] = useState(false);
  const wfSample = wfId ? list.find((x) => x.id === editId)?.sample_data : undefined;
  const dataFields = txId
    ? Object.keys(list[0]?.sample_data ?? {}).map((k) => ({ tag: k, label: k }))
    : wfSample
      ? Object.keys(wfSample).map((k) => ({ tag: (MERGE_KEYS as readonly string[]).includes(k) ? `${k}|` : `event.${k}`, label: k }))
      : undefined;
  // Typing in place (B3): the frame's HTML is held while typing, so the caret stays.
  const typer = useTyping({
    onTrigger: dataFields ? () => setDataMenu(true) : undefined,
    frames,
    doc: () => draftRef.current.latest(),
    apply: (d, merge) => draftRef.current.apply({ doc: d }, merge),
    zoom: () => surface.current?.camera().z ?? 1,
    onPick: (id) => {
      const e = draftRef.current.id;
      if (e) setEl(id ? { email: e, id, part: null } : null);
    },
  });
  const typingHere = typer.typing && typer.typing.email === editId ? typer.typing : null;
  const shown = useMemo(() => (typingHere ? { ...htmls, [typingHere.email]: typingHere.html } : htmls), [htmls, typingHere]);
  const canType = (id: string) => {
    const b = editDoc ? findEl(editDoc, id)?.block : undefined;
    return !!b && typable(b) && !draft.readOnly;
  };
  // Dragging blocks and sections, inside an email and between emails (B4).
  /** An element's kind as people say it, for tags, the drag chip and messages. */
  const labelFor = (email: string, id: string) => {
    const doc = editor.latest(email);
    const f = doc ? findEl(doc, id) : null;
    if (!doc || !f) return "Element";
    if (!f.block && !f.column && f.section.component && !f.section.component.edit) {
      const name = editor.kitNow(doc).system.email?.components?.find((c) => c.id === f.section.component!.id)?.name;
      return name ? `${name} (component)` : "Component";
    }
    const k = kindOf(doc, id);
    return k && k !== "email" ? KIND_LABEL[k] : "Email";
  };
  /** What a press on an element drags: a block; a column's or locked component's section; a picked section. */
  const dragIdOf = (email: string, id: string, picked: boolean) => {
    const doc = editor.latest(email);
    const f = doc ? findEl(doc, id) : null;
    if (!f) return null;
    if (f.block) return id;
    if (f.column) return picked ? f.section.id : null;
    return picked || (f.section.component && !f.section.component.edit) ? f.section.id : null;
  };
  /** Whether `child` is `parent` or inside it. */
  const within = (email: string, parent: string, child: string) => {
    if (parent === child) return true;
    const doc = editor.latest(email);
    const f = doc ? findEl(doc, child) : null;
    return !!f && (f.section.id === parent || f.column?.id === parent);
  };
  const dragger = useCanvasDrag({
    surface,
    frames: allFrames,
    rects: boards,
    editor,
    labelOf: labelFor,
    onDone: (email, id, said) => {
      setPicked([email]);
      setEl({ email, id, part: null });
      setAnnounce(said);
    },
    onRefuse: (t) => say(t),
  });
  const resizer = useImageResize({ surface, frames, editor, onTick: () => setFrameTick((t) => t + 1) });

  // The + panel (B4): where a new block goes, making it, and what happens after.
  /** The email a click adds to: the one being edited, or the one nearest the middle of the view. */
  const targetEmail = (): string | null => {
    if (editId) return editId;
    const sf = surface.current;
    if (!sf || !rects.length) return rects[0]?.id ?? null;
    const c = sf.camera();
    const v = sf.size();
    const mid = toWorld(c, v.w / 2, v.h / 2);
    return [...rects].sort((a, b) => Math.hypot(a.x + a.w / 2 - mid.x, a.y + a.h / 2 - mid.y) - Math.hypot(b.x + b.w / 2 - mid.x, b.y + b.h / 2 - mid.y))[0]!.id;
  };
  const makeItem = (item: AddItem, doc: EmailDoc, at: Place, email: string): { doc: EmailDoc; id: string } | null => {
    const index = "section" in at ? at.section : (() => {
      const f = findEl(doc, at.column);
      return f ? f.si + 1 : doc.sections.length;
    })();
    if (item.kind === "block") {
      const kitRow = kitList.find((k) => k.id === editor.kitNow(doc).kitId);
      const b = item.type === "social" && kitRow?.social?.length ? (readBlock({ ...newBlock("social"), links: kitRow.social }, new Set(), false) ?? newBlock("social")) : item.widget ? newWidget(item.widget) : newBlock(item.type);
      const next = addBlock(doc, b, at);
      return next === doc ? null : { doc: next, id: b.id };
    }
    if (doc.sections.length >= 40) return null;
    if (item.kind === "columns") {
      const sec = { id: newEmailId(), stackOnPhone: true, columns: item.widths.map((w) => ({ id: newEmailId(), width: w, blocks: [] })) };
      return { doc: { ...doc, sections: [...doc.sections.slice(0, index), sec, ...doc.sections.slice(index)] }, id: sec.id };
    }
    void email;
    if (item.kind === "ready") {
      const kit = editor.kitNow(doc);
      const r = insertReady(doc, item.ready, index, { sameKit: true, system: kit.system, tokens: kit.tokens });
      return "error" in r ? null : r;
    }
    return insertComponent(doc, editor.kitNow(doc).system, item.componentId, index);
  };
  const afterAdd = (email: string, id: string, item: AddItem) => {
    setPicked([email]);
    setEl({ email, id, part: null });
    setAnnounce(`${item.label} added`);
    if (item.kind !== "block") return;
    if (["heading", "text", "button", "list", "quote"].includes(item.type)) pendingType.current = { email, id };
    else if (item.type === "image") setPanel(true);
  };
  const addClick = (item: AddItem) => {
    const email = targetEmail();
    if (!email) return;
    if (editor.readOnly(email)) return say("Sent emails can't be edited. Duplicate the email to make changes.");
    const doc = editor.latest(email);
    if (!doc) return;
    const at = pastePlace(doc, editId === email && elNow ? elNow.id : null, item.kind === "block" ? "block" : "section");
    const r = makeItem(item, doc, at, email);
    if (!r) return say("This email has reached its size limit.");
    editor.change({ emails: { [email]: { doc: r.doc } } }, { label: `Add ${item.label}` });
    afterAdd(email, r.id, item);
  };
  /** Pictures from the computer. One dropped on a picture replaces it; the rest, and pasted ones, go in as Image blocks. */
  const addPictures = async (files: File[], email: string, on: string | null, replace = true) => {
    if (editor.readOnly(email)) return say("Sent emails can't be edited. Duplicate the email to make changes.");
    say(files.length > 1 ? `Uploading ${files.length} images…` : "Uploading image…", UPLOAD_NOTE_MS);
    const done = await Promise.allSettled(files.map((f) => uploadImage(session, ws.id, f)));
    const failed = done.find((r) => r.status === "rejected");
    const got = done.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
    // The email as it is now: it may have changed while they uploaded.
    let doc = editor.latest(email);
    let last = "";
    if (doc && got.length) {
      const start = doc;
      const onto = replace && got.length === 1 && on ? findEl(doc, on)?.block : undefined;
      if (onto?.type === "image" || onto?.type === "logo") {
        doc = updateBlock(doc, onto.id, { src: got[0]!.url });
        last = onto.id;
      } else {
        let at = pastePlace(doc, on, "block");
        for (const p of got) {
          const b = { ...newBlock("image"), src: p.url, ...(p.width && p.width < doc.settings.width ? { width: Math.max(MIN_IMAGE, p.width) } : {}) };
          const next: EmailDoc = addBlock(doc, b, at);
          if (next === doc) break;
          doc = next;
          last = b.id;
          const f = findEl(doc, b.id)!;
          at = { column: f.column!.id, index: f.bi! + 1 };
        }
      }
      if (doc === start) return say("This email has reached its size limit.");
      editor.change({ emails: { [email]: { doc } } }, { label: got.length > 1 ? "Add images" : "Add Image" });
      setPicked([email]);
      setEl({ email, id: last, part: null });
      setPanel(true);
      setAnnounce(got.length > 1 ? `${got.length} images added` : "Image added");
    }
    say(failed ? errorText(failed.reason) : "", UPLOAD_ERROR_MS);
  };
  const addPress = (item: AddItem, e: React.PointerEvent) =>
    dragger.press(
      {
        kind: "new",
        label: item.label,
        section: item.kind !== "block",
        adds: item.kind === "block" ? 1 : 0,
        make: (doc, at, email) => makeItem(item, doc, at, email),
        after: (email, id) => afterAdd(email, id, item),
      },
      e,
      () => addClick(item),
    );
  // Check (B5e): what's wrong with the picked email, as the Email Studio's check list shows it; a note picks its part.
  const plainTx = (!!tx && !tx.marketing) || !!wfSample;
  const checks = useMemo(() => {
    if (!editDoc || draft.readOnly) return [];
    const seen = new Set<string>();
    const notes = compileEmail(draft.system, editDoc, { tokens: draft.tokens })
      .notes.map((n) => ({ text: n.text, id: n.id ?? null }))
      // The stops below say this one, and about links that go nowhere too.
      .filter((n) => !n.text.endsWith("has no link."))
      .concat(editStops(editDoc, draft.subject))
      // A transactional email needs the footer only when it follows the marketing rules.
      .filter((n) => !plainTx || !n.text.includes("Footer block"))
      .filter((n) => !seen.has(`${n.id}:${n.text}`) && !!seen.add(`${n.id}:${n.text}`));
    return draft.subject.trim() ? notes : [{ text: "The subject is empty.", id: null }, ...notes];
  }, [editDoc, draft.system, draft.tokens, draft.subject, draft.readOnly, plainTx]);
  const checkMenu = (anchor: HTMLElement) =>
    setMenu({
      anchor,
      items: checks.length
        ? checks.map((n) => ({ label: n.text, run: () => (n.id && editId ? (setEl({ email: editId, id: n.id, part: null }), setPanel(true)) : (setPanel(true), setEl(null))) }))
        : [{ label: "No issues found", run: () => undefined, disabled: true }],
    });
  useEffect(() => {
    zoomRef.current = (id: string) => {
      const r = slots.find((x) => x.id === id);
      const sf = surface.current;
      if (r && sf) sf.glide(readableView({ x: r.x, y: r.y, r: r.x + r.w, b: r.y + r.h }, sf.size(), leadOf(r.w)));
    };
  });

  // Another view (Desktop, Both, Phone) is brought into sight again, since its boards stand elsewhere.
  const lastMode = useRef(mode);
  useEffect(() => {
    if (lastMode.current === mode || !measured) return;
    lastMode.current = mode;
    if (editId) zoomRef.current(editId);
    else surface.current?.fit();
  }, [mode, measured, editId]);

  // Tia (B5): Add to chat, the green ring on emails she changed, and new emails from a plan.
  const addToChat = (email: string, id: string | null) => {
    if (editor.readOnly(email)) return say("Sent emails can't be edited. Duplicate the email to make changes.");
    const r = addChip(chips, { email, id });
    if ("error" in r) return say(r.error);
    setChips(r.chips);
    setLeft("tia");
  };
  const flashTimer = useRef(0);
  const flashEmails = (ids: string[]) => {
    setFlash(ids);
    window.clearTimeout(flashTimer.current);
    flashTimer.current = window.setTimeout(() => setFlash([]), 900);
  };
  /** Write them on a plan card: placeholders at the end of the row, filled in as each email is written and saved. */
  const writeSeries = (items: PlanItem[], message: string) => {
    const base = list.length;
    const firstDoc = list[0] ? editor.latest(list[0].id) : null;
    const kitId = firstDoc ? editor.kitNow(firstDoc).kitId : (kitList[0]?.id ?? null);
    const stamp = Date.now();
    const keys = items.map((_, i) => `w${stamp}${i}`);
    setWriting((w) => [...w, ...items.map((it, i) => ({ key: keys[i]!, name: it.name, failed: false }))]);
    const sf = surface.current;
    if (sf && slots.length) {
      const endAt = Math.max(...slots.map((r) => r.x + r.w)) + 80;
      sf.focus({ x: Math.max(0, endAt - 700), y: 0, r: endAt + items.length * 680, b: 700 }, 0.6);
    }
    const one = async (i: number): Promise<void> => {
      setWriting((w) => w.map((x) => (x.key === keys[i] ? { ...x, failed: false } : x)));
      try {
        const r = await postJson<{ doc: EmailDoc; subject: string }>(session, "/api/email/series", { workspaceId: ws.id, step: "build", items, index: i, message, ...(kitId ? { kitId } : {}) });
        const id = must(await sb.rpc("email_draft_save", { p_ws: ws.id, p_id: null, p_name: items[i]!.name.slice(0, 200), p_subject: r.subject, p_preheader: r.doc.settings?.preheader ?? "", p_doc: r.doc })) as string;
        if (!ungrouped) await place(id, groupId, base + i);
        await rows.reload();
        invalidate(`email_campaigns:${ws.id}`);
        setWriting((w) => w.filter((x) => x.key !== keys[i]));
      } catch {
        setWriting((w) => w.map((x) => (x.key === keys[i] ? { ...x, failed: true, retry: () => void one(i) } : x)));
      }
    };
    void (async () => {
      let next = 0;
      await Promise.all(
        Array.from({ length: Math.min(3, items.length) }, async () => {
          while (next < items.length) await one(next++);
        }),
      );
    })();
  };
  // A new text block starts typing once its frame shows it (its words selected, so typing replaces them).
  useEffect(() => {
    const p = pendingType.current;
    if (!p) return;
    const d = frames.current.get(p.email)?.contentDocument;
    if (d?.querySelector(`[data-eid="${CSS.escape(p.id)}"]`)) {
      pendingType.current = null;
      typer.start(p.email, p.id, shown[p.email] ?? "", undefined, { selectAll: true });
    }
  });
  const isPicture = (email: string, id: string) => {
    const b = editor.latest(email) ? findEl(editor.latest(email)!, id)?.block : undefined;
    return (b?.type === "image" || b?.type === "logo") && !editor.readOnly(email);
  };
  // Set once the menu code below is defined (handlers read it at event time).
  const openMenuRef = useRef<(email: string, id: string | null, x: number, y: number) => void>(() => undefined);
  const handlers = useRef({ hitAt, editId, el: elNow, picks, start: typer.start, canType, htmls: shown, press: dragger.press, dragIdOf, within, isPicture, commentMode, openMenu: (email: string, id: string | null, x: number, y: number) => openMenuRef.current(email, id, x, y) });
  useEffect(() => {
    handlers.current = { hitAt, editId, el: elNow, picks, start: typer.start, canType, htmls: shown, press: dragger.press, dragIdOf, within, isPicture, commentMode, openMenu: (email, id, x, y) => openMenuRef.current(email, id, x, y) };
  });
  // Files over the editor: an email shows where they land. Dropped anywhere else they do nothing, where the browser
  // would leave the editor to open them.
  const [dropping, setDropping] = useState<string | null>(null);
  const filesRef = useRef({ addPictures, endTyping: typer.end });
  useEffect(() => {
    filesRef.current = { addPictures, endTyping: typer.end };
  });
  useEffect(() => {
    const has = (e: DragEvent) => !!e.dataTransfer?.types.includes("Files");
    const boardAt = (e: DragEvent) => (e.target as Element | null)?.closest?.("[data-board]")?.getAttribute("data-board") ?? null;
    // The email being typed in takes the pointer itself, so typing ends before a drop.
    const enter = (e: DragEvent) => has(e) && filesRef.current.endTyping();
    const over = (e: DragEvent) => {
      if (!has(e)) return;
      const board = e.defaultPrevented ? null : boardAt(e);
      if (!e.defaultPrevented) {
        e.preventDefault();
        e.dataTransfer!.dropEffect = board ? "copy" : "none";
      }
      const email = board ? boardOf(board) : null;
      setDropping(email?.email ?? null);
      const hit = email ? handlers.current.hitAt(email.email, e.clientX, e.clientY, email.phone) : null;
      setElHover(hit && email?.email === handlers.current.editId ? hit.id : null);
    };
    const leave = (e: DragEvent) => {
      if (!e.relatedTarget) setDropping(null);
    };
    const drop = (e: DragEvent) => {
      setDropping(null);
      if (!has(e) || e.defaultPrevented) return;
      e.preventDefault();
      const board = boardAt(e);
      if (!board) return;
      const { email, phone: ph } = boardOf(board);
      const files = imageFiles(e.dataTransfer);
      if (!files.length) return say("Use a PNG, JPEG, GIF or WebP image.");
      void filesRef.current.addPictures(files, email, handlers.current.hitAt(email, e.clientX, e.clientY, ph)?.id ?? null);
    };
    window.addEventListener("dragenter", enter);
    window.addEventListener("dragover", over);
    window.addEventListener("dragleave", leave);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragenter", enter);
      window.removeEventListener("dragover", over);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("drop", drop);
    };
  }, [say]);
  // Typing ends when the pick moves, and on a press anywhere outside the email's frame (but the format bar).
  const endTyping = typer.end;
  useEffect(() => {
    const t = typer.typing;
    if (t && (t.email !== editId || elNow?.id !== t.id)) endTyping();
  });
  // Leaving saves first, and asks when a save fails.
  useEffect(() => {
    setLeaveGuard(async () => {
      endTyping();
      if (!unsaved()) return true;
      setLeaving(true);
      const ok = (await saveAll()) || (await askConfirm("Leave without saving", { body: "Your latest changes couldn't be saved.", ok: "Leave", danger: true }));
      setLeaving(false);
      return ok;
    });
    const before = (e: BeforeUnloadEvent) => {
      endTyping();
      if (unsaved()) e.preventDefault();
    };
    window.addEventListener("beforeunload", before);
    return () => {
      setLeaveGuard(null);
      window.removeEventListener("beforeunload", before);
    };
  }, [unsaved, saveAll, endTyping]);
  useEffect(() => {
    if (!typer.typing) return;
    const down = (e: PointerEvent) => {
      if ((e.target as Element | null)?.closest?.("[data-typing-keep], [role='dialog'], [role='menu']")) return;
      endTyping();
    };
    window.addEventListener("pointerdown", down, true);
    return () => window.removeEventListener("pointerdown", down, true);
  }, [typer.typing, endTyping]);
  const onDown = useCallback((board: string, e: React.PointerEvent) => {
    if (e.button !== 0) return;
    const { email: id, phone: ph } = boardOf(board);
    // A press on the other board of a pair moves the editing there.
    if (ph !== side.current) switchSide(ph);
    if (e.shiftKey) {
      // With a part picked, Shift adds or takes away parts of that email; otherwise whole emails.
      const h = handlers.current;
      const add = h.el && h.editId === id ? h.hitAt(id, e.clientX, e.clientY) : null;
      if (add) {
        const has = h.picks.includes(add.id);
        const ids = has ? h.picks.filter((x) => x !== add.id) : [...h.picks.filter((x) => !h.within(id, x, add.id) && !h.within(id, add.id, x)), add.id];
        const last = ids[ids.length - 1];
        if (!last) return setEl(null);
        setEl({ email: id, id: last, part: null });
        return setMore({ anchor: last, ids });
      }
      setEl(null);
      return setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
    }
    const h = handlers.current;
    const hit = h.hitAt(id, e.clientX, e.clientY);
    // Comment mode (C): the click places a new comment on the part under it, or on the email (B5d).
    if (h.commentMode) {
      setCommentMode(false);
      const at = { email: id, element: hit?.id ?? null, x: e.clientX, y: e.clientY };
      // Opened once the click is over, so the click itself doesn't close the box.
      window.addEventListener("click", () => setComposer(at), { once: true });
      return;
    }
    const here = h.el && h.el.email === id && h.editId === id ? h.el : null;
    // A press inside the picked element keeps it picked, so a drag moves it; a click without a drag picks what was hit.
    if (here && hit && h.within(id, here.id, hit.id)) {
      const drag = h.dragIdOf(id, here.id, true);
      return h.press(drag ? { kind: "el", email: id, id: drag } : null, e, () => setEl(hit));
    }
    setPicked([id]);
    setEl(hit);
    setPanel(true);
    const drag = hit ? h.dragIdOf(id, hit.id, false) : null;
    h.press(drag ? { kind: "el", email: id, id: drag } : null, e);
  }, [switchSide]);
  const onContext = useCallback((board: string, e: React.MouseEvent) => {
    e.preventDefault();
    const { email: id, phone: ph } = boardOf(board);
    if (ph !== side.current) switchSide(ph);
    const h = handlers.current;
    const hit = h.hitAt(id, e.clientX, e.clientY);
    setPicked([id]);
    // A right-click on one of several picked parts keeps them all.
    if (!hit || h.editId !== id || !h.picks.some((x) => h.within(id, x, hit.id))) setEl(hit);
    h.openMenu(id, hit?.id ?? null, e.clientX, e.clientY);
  }, [switchSide]);
  const onMove = useCallback((board: string, e: React.PointerEvent) => {
    const { email: id, phone: ph } = boardOf(board);
    const h = handlers.current;
    const hit = id === h.editId ? h.hitAt(id, e.clientX, e.clientY, ph) : null;
    setOverPhone(ph);
    setAlt(e.altKey);
    setElHover((cur) => (cur === (hit?.id ?? null) ? cur : (hit?.id ?? null)));
  }, []);
  const onBoardOpen = useCallback(
    (board: string, e: React.MouseEvent) => {
      const { email: id } = boardOf(board);
      const h = handlers.current;
      // A double-click on a block that types starts typing where it landed.
      const hit = h.editId === id ? h.hitAt(id, e.clientX, e.clientY) : null;
      if (hit && h.canType(hit.id)) {
        setEl(hit);
        h.start(id, hit.id, h.htmls[id] ?? "", { x: e.clientX, y: e.clientY });
        return;
      }
      // A picture: its library in the panel, to replace it.
      if (hit && h.isPicture(id, hit.id)) {
        setEl(hit);
        setPanel(true);
        setLibrary((l) => ({ id: hit.id, n: (l?.n ?? 0) + 1 }));
        return;
      }
      // Other parts: their first field in the panel.
      if (h.el && h.editId === id) {
        setPanel(true);
        window.setTimeout(() => document.querySelector<HTMLElement>("[data-canvas-panel] textarea, [data-canvas-panel] input:not([type='hidden']):not([type='file']), [data-canvas-panel] [contenteditable='true']")?.focus(), 0);
        return;
      }
      open(id);
    },
    [open],
  );

  // The boxes of the picked and hovered elements and the picked one's padding, read from inside the frame after
  // each change (never while rendering). A pick made by keys pans into view.
  const shownFor = useRef<string | null>(null);
  useEffect(() => {
    const f = editId ? frames.current.get(editId) : undefined;
    const d = f?.contentDocument;
    let next = NO_BOXES;
    if (d && editDoc) {
      const nodeOf = (id: string) => d.querySelector(`[data-eid="${CSS.escape(id)}"]`);
      const boxOf = (n: Element): LocalBox => {
        const b = n.getBoundingClientRect();
        return { x: Math.round(b.left), y: Math.round(b.top), w: Math.round(b.width), h: Math.round(b.height) };
      };
      const pn = elNow ? nodeOf(elNow.id) : null;
      const hd = overPhone === phone ? d : allFrames.current.get(boardKey(editId!, overPhone))?.contentDocument;
      const hn = elHover && (elHover !== elNow?.id || overPhone !== phone) ? hd?.querySelector(`[data-eid="${CSS.escape(elHover)}"]`) : null;
      let pad: Zone[] = [];
      let space: Boxes["space"] = null;
      let pickedBoxNow = pn ? boxOf(pn) : null;
      const cols: Boxes["cols"] = [];
      const found = elNow ? findEl(editDoc, elNow.id) : null;
      const kind = elNow ? kindOf(editDoc, elNow.id) : null;
      if (pn && elNow && found && kind && kind !== "body" && kind !== "container") {
        const win = d.defaultView!;
        const parts = emailPartsOf(kind);
        const part = elNow.part && parts.includes(elNow.part) ? elNow.part : parts[0];
        // The node the part's own styles sit on: the cell itself for a section or column, a node inside for a block.
        const inner = part ? (pn.matches(`.c${CSS.escape(elNow.id)}-${part}`) ? pn : (pn.querySelector(`.c${CSS.escape(elNow.id)}-${part}`) ?? pn)) : pn;
        const edges = (n: Element): Edges => {
          const cs = win.getComputedStyle(n);
          return { top: parseFloat(cs.paddingTop) || 0, right: parseFloat(cs.paddingRight) || 0, bottom: parseFloat(cs.paddingBottom) || 0, left: parseFloat(cs.paddingLeft) || 0 };
        };
        // A block's margin is its cell's padding, so its own box is what's left.
        const margin = found.block && inner !== pn ? edges(pn) : null;
        if (margin && pickedBoxNow) pickedBoxNow = { x: pickedBoxNow.x + Math.round(margin.left), y: pickedBoxNow.y + Math.round(margin.top), w: pickedBoxNow.w - Math.round(margin.left + margin.right), h: pickedBoxNow.h - Math.round(margin.top + margin.bottom) };
        if (inner !== pn || !found.block) {
          const padding = edges(inner);
          pad = paddingZones(boxOf(inner), padding).map((z) => ({ ...z, value: Math.round(z.value) }));
          if (!draft.readOnly && part && (part !== "image" || found.block?.type !== "video")) space = { padding, margin, inner: boxOf(inner) };
        }
        // The lines between columns, where they stand side by side.
        if (found.section.columns.length > 1 && (!found.section.component || found.section.component.edit) && !(phone && found.section.stackOnPhone)) {
          const bs = found.section.columns.map((c) => nodeOf(c.id)).filter((n): n is Element => !!n).map(boxOf);
          if (bs.length === found.section.columns.length) {
            const top = Math.min(...bs.map((x) => x.y));
            const bottom = Math.max(...bs.map((x) => x.y + x.h));
            const row = bs[bs.length - 1]!.x + bs[bs.length - 1]!.w - bs[0]!.x;
            for (let i = 0; i < bs.length - 1; i++) cols.push({ box: { x: Math.round((bs[i]!.x + bs[i]!.w + bs[i + 1]!.x) / 2), y: top, w: 0, h: Math.max(24, bottom - top) }, row });
          }
        }
      }
      // A picked picture's own box, for its corner handles (B4).
      const imgEl = pn && elNow ? d.querySelector(`.c${CSS.escape(elNow.id)}-image`) : null;
      const many = picks.length > 1 ? picks.flatMap((x) => { const n = nodeOf(x); return n ? [{ id: x, box: boxOf(n) }] : []; }) : [];
      /** A block's box without the margin its cell adds. */
      const tight = (n: Element | null | undefined): LocalBox | null => {
        if (!n) return null;
        const b = boxOf(n);
        if (!found?.block || !space?.margin) return b;
        const cs = n.ownerDocument.defaultView!.getComputedStyle(n);
        const [t, r, bt, l] = [cs.paddingTop, cs.paddingRight, cs.paddingBottom, cs.paddingLeft].map((x) => Math.round(parseFloat(x) || 0)) as [number, number, number, number];
        return { x: b.x + l, y: b.y + t, w: b.w - l - r, h: b.h - t - bt };
      };
      const td = mode === "both" ? allFrames.current.get(boardKey(editId!, !phone))?.contentDocument : null;
      const tn = elNow ? td?.querySelector(`[data-eid="${CSS.escape(elNow.id)}"]`) : null;
      const on = elNow ? parentOf(editDoc, elNow.id) : null;
      const outerNode = on ? nodeOf(on) : null;
      next = { picked: pickedBoxNow, hover: hn ? boxOf(hn) : null, pad, img: imgEl ? boxOf(imgEl) : null, pins: {}, space, cols, many, twin: tight(tn), outer: outerNode ? boxOf(outerNode) : null };
    }
    // Each comment pin at its part's top right, or its email's when the part is gone (B5d).
    const pinsNext: Boxes["pins"] = {};
    for (const t of threadsRef.current) {
      const c = t[0]!;
      const fd = frames.current.get(c.email_id)?.contentDocument;
      const at = fd ? ((c.element_id ? fd.querySelector(`[data-eid="${CSS.escape(c.element_id)}"]`) : null) ?? fd.querySelector(`[data-eid="email"]`)) : null;
      if (!at) continue;
      const b = at.getBoundingClientRect();
      pinsNext[c.thread_id] = { email: c.email_id, x: Math.round(b.left + b.width - 6), y: Math.round(b.top + 6) };
    }
    next = { ...next, pins: pinsNext };
    if (!sameBox(next.picked, boxes.picked) || !sameBox(next.hover, boxes.hover) || JSON.stringify(next) !== JSON.stringify(boxes)) setBoxes(next);
    // Keys moved the pick out of view: pan to it at the same zoom.
    if (elNow && next.picked && shownFor.current !== elNow.id) {
      shownFor.current = elNow.id;
      const sf = surface.current;
      const r = rects.find((x) => x.id === editId);
      const host = document.querySelector("[data-email-canvas] [role='application']") as HTMLElement | null;
      if (sf && r && host) {
        const c = sf.camera();
        const a = toScreen(c, r.x + next.picked.x, r.y + next.picked.y);
        const w = next.picked.w * c.z;
        const h = next.picked.h * c.z;
        const vw = host.clientWidth;
        const vh = host.clientHeight;
        const off = a.y < 48 || a.y + Math.min(h, vh / 2) > vh - 48 || a.x + w < 24 || a.x > vw - 24;
        if (off) sf.glide({ ...c, x: a.x + w < 24 || a.x > vw - 24 ? c.x + vw / 2 - (a.x + w / 2) : c.x, y: c.y + vh * 0.3 - a.y });
      }
    } else if (!elNow) shownFor.current = null;
  });

  // Dragging an email by its name or grip: past 4 px it lifts, the others make room, and the drop saves the order.
  const startDrag = (id: string, e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    setEl(null);
    if (ungrouped || fixed) return setPicked((p) => (e.shiftKey ? (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]) : [id]));
    setDrag({ id, x0: e.clientX, y0: e.clientY, on: false, dx: 0, dy: 0, slot: 0, shift: {}, lineX: 0 });
  };
  useEffect(() => {
    if (!drag) return;
    const move = (e: PointerEvent) => {
      const s = surface.current;
      if (!s) return;
      if (!drag.on && Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 4) return;
      const c = s.camera();
      const p = s.point(e.clientX, e.clientY);
      const w = toWorld(c, p.x, p.y);
      const me = slots.find((r) => r.id === drag.id);
      if (!me) return;
      const d = dropSlot(slots, drag.id, w.x);
      if (!drag.on) setPicked([drag.id]);
      setDrag({ ...drag, on: true, dx: w.x - me.x - me.w / 2, dy: w.y - 24, ...d });
    };
    const up = () => {
      const d = drag;
      setDrag(null);
      if (!d.on) return setPicked([d.id]);
      const from = list.findIndex((r) => r.id === d.id);
      if (d.slot === from) return;
      void run(async () => {
        await place(d.id, groupId, d.slot);
        reload();
        say("Order saved");
      });
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDrag(null);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("keydown", key);
    };
  });

  // Resizing from a side handle: the width snaps to 600, 640 or 700 and saves on release.
  useEffect(() => {
    if (!resize) return;
    const move = (e: PointerEvent) => {
      const z = surface.current?.camera().z ?? 1;
      const want = resize.w0 + ((e.clientX - resize.x0) / z) * (resize.side === "l" ? -1 : 1);
      setWidths((m) => (m[resize.id] === snapWidth(want) ? m : { ...m, [resize.id]: snapWidth(want) }));
    };
    const up = () => {
      const r = list.find((x) => x.id === resize.id);
      const w = widths[resize.id];
      setResize(null);
      if (!r || !w || w === widthOf(r)) return;
      const doc = docOf(r);
      const d = draftRef.current;
      void run(async () => {
        // The email being edited takes the width through its own editor, so its next save keeps it (and Undo works).
        if (d.id === r.id && d.doc && !d.readOnly) {
          d.apply({ doc: { ...d.doc, settings: { ...d.doc.settings, width: w as EmailDoc["settings"]["width"] } } });
          if (!(await d.flush())) throw new UserError(d.error || "The width couldn't be saved.");
        } else must(await sb.rpc("email_draft_save", { p_ws: ws.id, p_id: r.id, p_name: r.name, p_subject: r.subject, p_preheader: r.preheader ?? "", p_doc: { ...doc, settings: { ...doc.settings, width: w } } }));
        await rows.reload();
        setWidths((m) => {
          const n = { ...m };
          delete n[r.id];
          return n;
        });
        say(`${w} px wide`);
      });
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
  });

  // Actions ----------------------------------------------------------------------------------------------------------
  const rowOf = (id: string) => list.find((r) => r.id === id);
  // Actions on a whole email save the change being typed first, and stop when it can't be saved.
  const saved = async (id: string) => {
    typer.end();
    if (!unsaved(id)) return;
    await saveAll();
    if (unsaved(id)) throw new UserError("Your latest changes couldn't be saved. Try again in a moment.");
  };
  const duplicate = (id: string) =>
    run(async () => {
      if (fixed) return say(FIXED_NOTE);
      await saved(id);
      const r = rowsNow().find((x) => x.id === id);
      if (!r) return;
      if (!r.doc) throw new UserError("This email has no blocks to copy.");
      const nid = must(await sb.rpc("email_draft_save", { p_ws: ws.id, p_id: null, p_name: `${r.name} copy`.slice(0, 200), p_subject: r.subject, p_preheader: r.preheader ?? "", p_doc: r.doc })) as string;
      if (!ungrouped) await place(nid, groupId, list.findIndex((x) => x.id === id) + 1);
      await rows.reload();
      invalidate(`email_campaigns:${ws.id}`);
      setPicked([nid]);
      say(`Created ${r.name} copy`);
    });
  const rename = (id: string) =>
    run(async () => {
      await saved(id);
      const r = rowsNow().find((x) => x.id === id);
      if (!r) return;
      const name = (await askText("Rename the email", { picture: "email", initial: r.name, ok: "Save" }))?.trim();
      if (!name || name === r.name) return;
      await renameTo(id, name);
    });
  /** Names a draft; it saves with its document, the way a hand edit does. */
  const renameTo = (id: string, name: string) =>
    run(async () => {
      await saved(id);
      const r = rowsNow().find((x) => x.id === id);
      if (!r) return;
      must(await sb.rpc("email_draft_save", { p_ws: ws.id, p_id: r.id, p_name: name, p_subject: r.subject, p_preheader: r.preheader ?? "", p_doc: r.doc }));
      group.reload();
      reload();
    });
  const remove = (ids: string[]) =>
    run(async () => {
      if (fixed) return say(FIXED_NOTE);
      const drafts = ids.map(rowOf).filter((r): r is CanvasRow => !!r && status(r) === "draft");
      if (!drafts.length) return say("Sent emails are kept. Only drafts can be deleted");
      const title = drafts.length === 1 ? `Delete ${drafts[0]!.name}` : `Delete ${drafts.length} drafts`;
      if (!(await askConfirm(title, { body: drafts.length < ids.length ? "Sent emails are kept." : undefined, ok: "Delete", danger: true }))) return;
      for (const r of drafts) must(await sb.rpc("email_draft_delete", { p_ws: ws.id, p_id: r.id }));
      setPicked([]);
      reload();
    });
  const moveTo = (ids: string[], gid: string | null) =>
    run(async () => {
      if (fixed) return say(FIXED_NOTE);
      for (const id of ids) await place(id, gid, null);
      setPicked([]);
      reload();
      say(gid ? `Moved to ${groups.data?.find((g) => g.id === gid)?.name ?? "the group"}` : "Moved to Ungrouped");
    });
  const newGroupFor = (ids: string[]) =>
    run(async () => {
      const name = (await askText("Group name", { placeholder: "Spring series", ok: "Create" }))?.trim();
      if (!name) return;
      const gid = must(await sb.rpc("email_group_save", { p_ws: ws.id, p_id: null, p_name: name })) as string;
      void groups.reload();
      await moveTo(ids, gid);
    });
  const moveMenu = (anchor: HTMLElement, ids: string[]) =>
    setMenu({
      anchor,
      items: [...(groups.data ?? []).filter((g) => g.id !== groupId).map((g) => ({ label: g.name, run: () => void moveTo(ids, g.id) })), ...(ungrouped ? [] : [{ label: "Ungrouped", run: () => void moveTo(ids, null) }]), { label: "New group", run: () => void newGroupFor(ids) }],
    });
  const test = (id: string) =>
    run(async () => {
      await saved(id);
      const r = rowsNow().find((x) => x.id === id);
      if (!r) return;
      await postJson(session, "/api/email/test", { workspaceId: ws.id, subject: r.subject, doc: r.doc });
      say("Test email sent");
    });
  /** A new draft in this group: Tia writes it from `about`, or it starts with only the header and footer. */
  const addNew = async (about: string | null) => {
    setCompose({ busy: true, error: null });
    try {
      const doc = blankEmail();
      const made = composed.current;
      const nid = made ?? (must(await sb.rpc("email_draft_save", { p_ws: ws.id, p_id: null, p_name: "Untitled email", p_subject: "", p_preheader: "", p_doc: doc })) as string);
      if (!made && !ungrouped) await place(nid, groupId, null);
      composed.current = nid;
      if (about) {
        try {
          const r = await postJson<{ doc?: unknown; subject?: string; ask?: unknown }>(session, "/api/email/chat", { workspaceId: ws.id, ref: `em:${nid}`, doc, subject: "", message: `Write a new email. ${about}` });
          if (r.doc && !r.ask) must(await sb.rpc("email_draft_save", { p_ws: ws.id, p_id: nid, p_name: (r.subject || "Untitled email").slice(0, 200), p_subject: r.subject ?? "", p_preheader: "", p_doc: r.doc }));
        } catch (e) {
          // The draft is made; Tia's words didn't come back. Say so and keep the dialog's words for another try.
          await rows.reload();
          invalidate(`email_campaigns:${ws.id}`);
          setPicked([nid]);
          return setCompose({ busy: false, error: `Tia couldn't write it: ${errorText(e)}` });
        }
      }
      await rows.reload();
      invalidate(`email_campaigns:${ws.id}`);
      setPicked([nid]);
      composed.current = null;
      setCompose(null);
    } catch (e) {
      setCompose({ busy: false, error: errorText(e) });
    }
  };
  /** A new draft in this group from a template. */
  const addMade = async (e: MadeEmail) => {
    const nid = must(await sb.rpc("email_draft_save", { p_ws: ws.id, p_id: null, p_name: e.name, p_subject: e.subject, p_preheader: e.preheader, p_doc: e.doc })) as string;
    if (!ungrouped) await place(nid, groupId, null);
    await rows.reload();
    invalidate(`email_campaigns:${ws.id}`);
    setPicked([nid]);
    setGallery(null);
  };
  const addMenu = (anchor: HTMLElement) => {
    const loose = ungrouped ? [] : null;
    void (async () => {
      const others = loose ?? ((must(await sb.from("emails").select("id, name, status").eq("workspace_id", ws.id).eq("kind", "broadcast").is("group_id", null).neq("status", "archived").is("ab_of", null).order("updated_at", { ascending: false }).limit(30)) ?? []) as { id: string; name: string; status: string }[]);
      setMenu({
        anchor,
        items: [
          { label: "New email", run: () => setCompose({ busy: false, error: null }) },
          ...others.map((o, i) => ({ label: o.name, hint: LABEL[o.status] ?? o.status, group: i === 0 ? "From Campaigns" : undefined, run: () => void run(async () => (await place(o.id, groupId, null), await rows.reload(), setPicked([o.id]))) })),
        ],
      });
    })().catch((e) => setError(errorText(e)));
  };
  const moreMenu = (anchor: HTMLElement, id: string) => {
    const r = rowOf(id);
    if (!r) return;
    const draft = status(r) === "draft";
    setMenu({
      anchor,
      items: fixed
        ? [
            ...(draft ? [{ label: "Add to chat", hint: "⌘L", run: () => addToChat(id, null) }] : []),
            { label: "Open in the classic editor", run: () => void saved(id).then(() => setClassic(id)) },
            { label: "Code", run: () => setCode({ html: sourceHtml(r, kits.data ?? []), name: r.name }) },
            { label: showResolved ? "Hide resolved comments" : "Show resolved comments", run: () => setShowResolved((v) => !v) },
            ...(wfId ? [{ label: "Open the workflow", run: () => navigate("emails", `automations/${wfId}`) }] : []),
          ]
        : [
            ...(draft ? [{ label: "Add to chat", hint: "⌘L", run: () => addToChat(id, null) }] : []),
            ...(draft ? [{ label: "Rename", run: () => void rename(id) }] : []),
            ...(draft && r.doc ? [{ label: "Open in the classic editor", run: () => void saved(id).then(() => setClassic(id)) }] : []),
            { label: "Duplicate", hint: "⌘D", run: () => void duplicate(id) },
            { label: "Code", run: () => setCode({ html: sourceHtml(r, kits.data ?? []), name: r.name }) },
            { label: showResolved ? "Hide resolved comments" : "Show resolved comments", run: () => setShowResolved((v) => !v) },
            { label: "Move to group", run: () => moveMenu(anchor, [id]) },
            ...(ungrouped ? [] : [{ label: "Remove from group", run: () => void moveTo([id], null) }]),
            ...(draft ? [{ label: "Delete", hint: "⌫", danger: true, run: () => void remove([id]) }] : []),
          ],
    });
  };

  // Editing the picked element (B2) ---------------------------------------------------------------------------------
  const editable = !!editDoc && !draft.readOnly;
  const setPicks = (ids: string[]) => {
    const last = ids[ids.length - 1];
    if (!editId) return;
    setEl(last ? { email: editId, id: last, part: null } : null);
    setMore({ anchor: last ?? "", ids });
  };
  /** Picks a part from the layer list: Shift takes everything between, ⌘ adds or takes away one. */
  const pickLayer = (id: string, part: EmailPartKey | null, mod: { shift: boolean; cmd: boolean }) => {
    if (id !== "email" && elNow && editDoc && mod.shift) return setPicks(rangeOf(editDoc, elNow.id, id));
    if (id !== "email" && elNow && mod.cmd) return setPicks(picks.includes(id) ? picks.filter((x) => x !== id) : [...picks, id]);
    pickEl(id, part);
  };
  const pickEl = (id: string | null, part: EmailPartKey | null = null) => (editId ? setEl(id && id !== "email" ? { email: editId, id, part } : null) : undefined);
  const stepOut = () => {
    if (!elNow || !editDoc) return;
    const p = parentOf(editDoc, elNow.id);
    pickEl(p);
  };
  const moveEl = (id: string, dir: 1 | -1) => {
    if (!editable || !editDoc) return;
    const several = picks.length > 1 && picks.includes(id);
    const n = several ? moveMany(editDoc, picks, dir) : moveStep(editDoc, id, dir);
    if (n !== editDoc) draft.apply({ doc: n });
  };
  const duplicateElement = (id: string) => {
    if (!editable || !editDoc) return;
    if (picks.length > 1 && picks.includes(id)) {
      const r = duplicateMany(editDoc, picks);
      if (!r.ids.length) return;
      draft.apply({ doc: r.doc });
      return setPicks(r.ids);
    }
    const r = duplicateEl(editDoc, id);
    if (!r.id) return;
    draft.apply({ doc: r.doc });
    pickEl(r.id);
  };
  const noteTimer = useRef(0);
  const removeElement = (id: string) => {
    if (!editable || !editDoc) return;
    const several = picks.length > 1 && picks.includes(id);
    const p = parentOf(editDoc, id);
    const n = several ? removeMany(editDoc, picks) : removeEl(editDoc, id);
    if (n === editDoc) return;
    draft.apply({ doc: n });
    pickEl(p && findEl(n, p) ? p : null);
    showUndo("Deleted");
  };
  const showUndo = (text: string) => {
    setUndoNote(text);
    window.clearTimeout(noteTimer.current);
    noteTimer.current = window.setTimeout(() => setUndoNote(""), 5000);
  };

  // Spacing and columns dragged on the canvas (docs/email-editor-framer.md). Each move is worked out from how the email
  // was at the press, and the whole drag is one step to undo.
  const follow = (e: React.PointerEvent, move: (dx: number, dy: number, m: PointerEvent) => void, done: () => void) => {
    const x0 = e.clientX;
    const y0 = e.clientY;
    const on = (m: PointerEvent) => {
      const z = surface.current?.camera().z ?? 1;
      move((m.clientX - x0) / z, (m.clientY - y0) / z, m);
    };
    const up = () => {
      window.removeEventListener("pointermove", on);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      done();
    };
    window.addEventListener("pointermove", on);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  };
  const dragSpacing = (kind: "padding" | "margin", at: keyof Edges, e: React.PointerEvent) => {
    const sp = boxes.space;
    if (!elNow || !editDoc || !editable || !sp) return;
    const from = kind === "padding" ? sp.padding : sp.margin;
    if (!from) return;
    const base = { system: draft.system, doc: editDoc };
    const k = kindOf(editDoc, elNow.id);
    const parts = k && k !== "body" && k !== "container" ? emailPartsOf(k) : [];
    const part = elNow.part && parts.includes(elNow.part) ? elNow.part : parts[0];
    if (!part) return;
    const ids = picks;
    const one = elNow.id;
    const stamp = Math.round(e.timeStamp);
    const out = kind === "margin" ? -1 : 1;
    const opposite = { top: "bottom", bottom: "top", left: "right", right: "left" } as const;
    setSpacing({ kind, side: at });
    follow(
      e,
      (dx, dy, m) => {
        const d = (at === "top" ? dy : at === "bottom" ? -dy : at === "left" ? dx : -dx) * out;
        const v = dragSpace(from[at], d, m.shiftKey && !m.altKey ? 8 : 1);
        const sides: (keyof Edges)[] = m.altKey && m.shiftKey ? ["top", "right", "bottom", "left"] : m.altKey ? [at, opposite[at]] : [at];
        let next: typeof base | null = base;
        for (const x of sides) {
          const prop = `${kind}-${x}` as Prop;
          next = next && (ids.length > 1 ? setMany(next, draft.tokens, ids, part, phone ? "phone" : "base", undefined, prop, `${v}px`) : setEmailProp(next, draft.tokens, { kind: "element" }, one, part, phone ? "phone" : "base", undefined, prop, `${v}px`));
        }
        if (next) draftRef.current.apply(next, `space:${stamp}`, kind === "padding" ? "Padding" : "Margin");
      },
      () => setSpacing(null),
    );
  };
  const dragColumn = (i: number, e: React.PointerEvent) => {
    const f = elNow && editDoc ? findEl(editDoc, elNow.id) : null;
    const line = boxes.cols[i];
    if (!f || !editDoc || !editable || !line) return;
    const doc = editDoc;
    const widthsNow = f.section.columns.map((c) => c.width);
    const stamp = Math.round(e.timeStamp);
    setColDrag(i);
    follow(
      e,
      (dx, _dy, m) => draftRef.current.apply({ doc: setColumns(doc, f.section.id, dragColumns(widthsNow, i, (dx / Math.max(1, line.row)) * 100, m.altKey ? 1 : 5)) }, `cols:${stamp}`, "Column widths"),
      () => setColDrag(null),
    );
  };
  // Copied styles go on any part, in this email or another (⌘⌥C, ⌘⌥V).
  const copyLook = () => {
    if (!elNow || !editDoc) return say("Select an element first");
    const c = copyStyles({ system: draft.system, doc: editDoc }, elNow.id, elNow.part);
    if (!c) return say("This element has no styles");
    setStyleClip(c);
    say("Styles copied");
  };
  const pasteLook = () => {
    if (!styleClip) return say("Copy styles from an element first");
    if (!elNow || !editDoc || !editable) return say("Select an element first");
    let next = { system: draft.system, doc: editDoc };
    for (const x of picks) next = pasteStyles(next, draft.tokens, x, styleClip);
    draft.apply(next, undefined, "Paste styles");
    say("Styles pasted");
  };

  // Copy, cut and paste (B4).
  const clipboard = useCanvasClipboard({
    editor,
    ws: ws.id,
    active: () => !typer.typing && !dragger.dragging && !resizer.resizing && !document.querySelector("[role='dialog'][aria-modal='true']") && !document.activeElement?.closest("input, textarea, [contenteditable='true']"),
    picked: () => (editId ? { email: editId, id: elNow?.id ?? null } : null),
    fallback: targetEmail,
    onPictures: (files, email, id) => void addPictures(files, email, id, false),
    labelOf: labelFor,
    onDone: (email, id, said) => {
      setPicked([email]);
      setEl({ email, id, part: null });
      setAnnounce(said);
    },
    onCut: (said) => {
      showUndo("Cut");
      setAnnounce(said);
    },
    say: (t) => say(t),
  });

  // The right-click menu (B4), at the pointer, on the app's own menu.
  const menuPoint = useRef<HTMLSpanElement>(null);
  const [composerAnchor, setComposerAnchor] = useState<HTMLSpanElement | null>(null);
  const [menuAt, setMenuAt] = useState({ x: 0, y: 0 });

  // Comments (B5d): threads by email and part, pins at their parts, a composer and thread cards.
  const me = session.user?.id ?? "";
  const listIds = list.map((r) => r.id);
  const comments = useQuery(listIds.length ? `email_comments:${ws.id}:${groupId}:${listIds.length}` : null, async () => (must(await sb.from("email_comments").select("id, email_id, element_id, thread_id, author, body, created_at, resolved_at").eq("workspace_id", ws.id).in("email_id", listIds).order("created_at")) ?? []) as CommentRow[], { staleMs: 5000 });
  const threads = useMemo(() => {
    const by = new Map<string, CommentRow[]>();
    for (const c of comments.data ?? []) by.set(c.thread_id, [...(by.get(c.thread_id) ?? []), c]);
    return [...by.values()].filter((t) => showResolved || !t[0]!.resolved_at);
  }, [comments.data, showResolved]);
  useLayoutEffect(() => {
    threadsRef.current = threads;
  });
  const openCount = (email: string) => threads.filter((t) => t[0]!.email_id === email && !t[0]!.resolved_at).length;
  const pins = boxes.pins;
  /** False when it failed (the error shows as a toast), so a comment box keeps its words. */
  const commentCall = async (fn: string, args: Record<string, unknown>) => {
    try {
      must(await sb.rpc(fn, { p_ws: ws.id, ...args }));
      await comments.reload();
      collab.changed("comments", null);
      return true;
    } catch (e) {
      toast({ text: errorText(e), tone: "error" });
      return false;
    }
  };

  // What others did on this canvas (live editing): new comments, versions, a save (their copy is read again), and a
  // change refused because someone else is editing that email.
  useEffect(() => {
    collabRef.current = {
      changed: (what, email) => {
        if (what === "comments") void comments.reload();
        else if (what === "versions" && email) invalidate(`email_versions:${ws.id}:em:${email}`);
        else if (what === "saved") rows.reload();
      },
      denied: (name) => say(`${name} is editing this email.`),
    };
  });

  // Versions (B5c): look at one in place, Restore it, and saved points for hand edits.
  const pickVersion = (email: string, v: Version) => {
    if (viewing?.hold) editor.lock([viewing.email], false);
    editor.lock([email], true);
    setViewing({ email, v, hold: true });
  };
  const hoverVersion = (email: string, v: Version | null) => {
    if (viewing?.hold) return;
    setViewing(v ? { email, v, hold: false } : null);
  };
  const backToLatest = () => {
    if (viewing?.hold) editor.lock([viewing.email], false);
    setViewing(null);
  };
  const restoreVersion = () => {
    if (!viewing || !viewingDoc) return;
    const { email, v } = viewing;
    editor.lock([email], false);
    editor.change({ emails: { [email]: { doc: viewingDoc, subject: v.subject } } }, { label: "Restore version" });
    setViewing(null);
    setAnnounce("Version restored");
    toast("Restored");
    // The saved point for the restore; the restore itself saves like any change (and shows if it can't).
    void (async () => {
      await draftRef.current.flush();
      versionDirty.current.delete(email);
      await sb.rpc("email_version_save", { p_ws: ws.id, p_email: email, p_note: `Restored from ${versionTime(v.created_at)}` });
      invalidate(`email_versions:${ws.id}:em:${email}`);
      collab.changed("versions", email);
    })().catch(() => undefined);
  };
  /** A saved point for an email changed by hand: after its changes save, if any came since the last version. */
  const savePoint = useCallback(
    (email: string) => {
      if (!versionDirty.current.has(email)) return;
      versionDirty.current.delete(email);
      void draftRef.current.flush().then(() => sb.rpc("email_version_save", { p_ws: ws.id, p_email: email, p_note: "Edited" }).then(() => (invalidate(`email_versions:${ws.id}:em:${email}`), collab.changed("versions", email))));
    },
    [sb, ws.id],
  );
  const prevEdit = useRef<string | null>(null);
  useEffect(() => {
    const prev = prevEdit.current;
    prevEdit.current = editId;
    if (prev && prev !== editId) savePoint(prev);
  }, [editId, savePoint]);
  useEffect(() => {
    const t = window.setInterval(() => {
      const id = prevEdit.current;
      if (id) savePoint(id);
    }, 10 * 60_000);
    return () => {
      window.clearInterval(t);
      for (const id of [...versionDirty.current]) savePoint(id);
    };
  }, [savePoint]);
  /** Actions on an element of any email, by its ids (they never rely on what's picked when the menu opened). */
  const elementAct = {
    duplicate: (email: string, id: string) => {
      const doc = editor.latest(email);
      const r = doc ? duplicateEl(doc, id) : null;
      if (!doc || !r?.id) return;
      editor.change({ emails: { [email]: { doc: r.doc } } }, { label: `Duplicate ${labelFor(email, id)}` });
      setEl({ email, id: r.id, part: null });
    },
    remove: (email: string, id: string) => {
      const doc = editor.latest(email);
      if (!doc) return;
      const label = labelFor(email, id);
      const p = parentOf(doc, id);
      const n = removeEl(doc, id);
      if (n === doc) return;
      editor.change({ emails: { [email]: { doc: n } } }, { label: `Delete ${label}` });
      setEl(p && p !== "email" && findEl(n, p) ? { email, id: p, part: null } : null);
      showUndo("Deleted");
    },
    move: (email: string, id: string, dir: 1 | -1) => {
      const doc = editor.latest(email);
      const n = doc ? moveStep(doc, id, dir) : null;
      if (doc && n && n !== doc) editor.change({ emails: { [email]: { doc: n } } }, { label: `Move ${labelFor(email, id)}` });
    },
  };
  const openMenu = (email: string, id: string | null, x: number, y: number) => {
    const doc = editor.latest(email);
    const sent = editor.readOnly(email);
    const f = id && doc ? findEl(doc, id) : null;
    const locked = !!f && !!f.section.component && !f.section.component.edit && f.section.id !== id;
    const items: NonNullable<Menu>["items"] = sent
      ? [...(id ? [{ label: "Copy", hint: "⌘C", run: () => void clipboard.copy({ email, id }) }] : []), { label: "Duplicate email", run: () => void duplicate(email) }]
      : id && doc
        ? [
            { label: "Add to chat", hint: "⌘L", run: () => addToChat(email, id) },
            { label: "Comment", hint: "C", run: () => setComposer({ email, element: id, x, y }) },
            { label: "Copy", hint: "⌘C", run: () => void clipboard.copy({ email, id }) },
            { label: "Cut", hint: "⌘X", disabled: locked, run: () => clipboard.cut({ email, id }) },
            { label: "Paste", hint: "⌘V", disabled: !clipboard.hasClip, run: () => void clipboard.paste({ email, id }) },
            { label: "Copy styles", hint: "⌥⌘C", run: copyLook },
            { label: "Paste styles", hint: "⌥⌘V", disabled: !styleClip || locked, run: pasteLook },
            { label: "Duplicate", hint: "⌘D", disabled: locked || (!!f?.column && !f.block), run: () => elementAct.duplicate(email, id) },
            { label: "Delete", hint: "⌫", danger: true, disabled: locked, run: () => elementAct.remove(email, id) },
            { label: "Move up", hint: "⌥⇧↑", disabled: moveStep(doc, id, -1) === doc, run: () => elementAct.move(email, id, -1) },
            { label: "Move down", hint: "⌥⇧↓", disabled: moveStep(doc, id, 1) === doc, run: () => elementAct.move(email, id, 1) },
            { label: "Select parent", hint: "Esc", run: () => setEl((cur) => (cur && doc ? (() => { const p = parentOf(doc, id); return p && p !== "email" ? { email, id: p, part: null } : null; })() : cur)) },
          ]
        : [{ label: "Paste", hint: "⌘V", disabled: !clipboard.hasClip, run: () => void clipboard.paste({ email, id: null }) }];
    setMenuAt({ x, y });
    if (menuPoint.current) setMenu({ anchor: menuPoint.current, items });
  };
  useEffect(() => {
    openMenuRef.current = openMenu;
  });
  /** Shift+F10 or the menu key: the menu for the picked element, at its top left. */
  const openMenuForPick = () => {
    if (!editId || !elNow) return;
    const r = rects.find((x) => x.id === editId);
    const sf = surface.current;
    const host = document.querySelector("[data-email-canvas] [role='application']") as HTMLElement | null;
    if (!r || !sf || !host || !boxes.picked) return;
    const c = sf.camera();
    const a = toScreen(c, r.x + boxes.picked.x, r.y + boxes.picked.y);
    const hb = host.getBoundingClientRect();
    openMenu(editId, elNow.id, hb.left + a.x, hb.top + a.y);
  };
  /** Alt+Shift+← and →: the picked block or section to the email before or after, before its footer. */
  const moveToNeighbor = (dir: 1 | -1) => {
    if (!editId || !elNow || !editDoc) return;
    const at = rects.findIndex((r) => r.id === editId);
    const to = rects[at + dir]?.id;
    if (!to) return;
    if (editor.readOnly(to)) return say("Sent emails can't be edited. Duplicate the email to make changes.");
    const id = dragIdOf(editId, elNow.id, true);
    const fromDoc = editor.latest(editId);
    const toDoc = editor.latest(to);
    if (!id || !fromDoc || !toDoc) return;
    const f = findEl(fromDoc, id);
    const fk = editor.kitNow(fromDoc);
    const tk = editor.kitNow(toDoc);
    const r = transferEl(fromDoc, toDoc, id, pastePlace(toDoc, null, f?.block ? "block" : "section"), { sameKit: fk.kitId === tk.kitId, system: tk.system, tokens: tk.tokens });
    if ("error" in r) return say(r.error === "full" ? "This email has reached its size limit." : "The item couldn't be moved.");
    const label = labelFor(editId, id);
    const name = editor.nameOf(to);
    editor.change({ emails: { [editId]: { doc: r.from }, [to]: { doc: r.to } } }, { label: `Move ${label} to ${name}` });
    setPicked([to]);
    setEl({ email: to, id: r.id, part: null });
    setAnnounce(`${label} moved to ${name}`);
    panTo(to);
  };
  const hideElement = (id: string, on: "phone" | "desktop") => {
    if (!editable || !editDoc) return;
    const f = findEl(editDoc, id);
    if (!f) return;
    if (f.block) draft.apply({ doc: updateBlock(editDoc, id, { hideOn: f.block.hideOn === on ? undefined : on } as Partial<Block>) });
    else if (!f.column) draft.apply({ doc: updateSection(editDoc, id, { hideOn: f.section.hideOn === on ? undefined : on }) });
  };
  const tagOf = (id: string) => {
    if (!editDoc) return "";
    const f = findEl(editDoc, id);
    if (f && !f.block && !f.column && f.section.component && !f.section.component.edit) {
      const name = draft.system.email?.components?.find((c) => c.id === f.section.component!.id)?.name;
      return name ? `Component: ${name}` : "Component";
    }
    const k = kindOf(editDoc, id);
    return k && k !== "email" ? KIND_LABEL[k] : "Email";
  };

  // Undo and redo on the canvas: the step's emails change; one out of view is panned to and picked.
  const historyGo = (dir: "undo" | "redo") => {
    const r = dir === "undo" ? editor.undo() : editor.redo();
    if (!r) return;
    setAnnounce(`${dir === "undo" ? "Undone" : "Redone"}: ${r.label}`);
    const first = r.ids[0];
    if (!first) return;
    if (first !== editId) {
      setPicked([first]);
      setEl(null);
    }
    panTo(first);
  };
  /** Pans to an email at the same zoom when it's out of view. */
  const panTo = (id: string) => {
    const r = slots.find((x) => x.id === id);
    const sf = surface.current;
    const host = document.querySelector("[data-email-canvas] [role='application']") as HTMLElement | null;
    if (!r || !sf || !host) return;
    const c = sf.camera();
    const a = toScreen(c, r.x, r.y);
    const w = r.w * c.z;
    if (a.x + w < 0 || a.x > host.clientWidth || a.y > host.clientHeight || a.y + r.h * c.z < 0) sf.glide({ ...c, x: host.clientWidth / 2 - (r.x + r.w / 2) * c.z, y: Math.min(c.y, 64 - r.y * c.z) });
  };

  // Keys the page handles before the surface's own.
  const onKey = (e: KeyboardEvent): boolean => {
    const mod = e.metaKey || e.ctrlKey;
    if (mod && e.key.toLowerCase() === "z") {
      e.preventDefault();
      historyGo(e.shiftKey ? "redo" : "undo");
      return true;
    }
    if (mod && e.key.toLowerCase() === "l" && editId) {
      e.preventDefault();
      addToChat(editId, elNow?.id ?? null);
      return true;
    }
    if (!mod && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "a") {
      setLeft("insert");
      return true;
    }
    if (mod && e.key === "\\") {
      e.preventDefault();
      setLeft(left ? null : "layers");
      return true;
    }
    // By the key's place: Alt changes its letter on a Mac.
    if (mod && e.altKey && (e.code === "KeyC" || e.code === "KeyV")) {
      e.preventDefault();
      if (e.code === "KeyC") copyLook();
      else pasteLook();
      return true;
    }
    if (e.key === "Escape" && (viewing?.hold || commentMode)) {
      if (viewing?.hold) backToLatest();
      setCommentMode(false);
      return true;
    }
    if (!mod && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "c") {
      setCommentMode(true);
      return true;
    }
    if (e.key === "Escape") {
      if (drag) setDrag(null);
      else if (elNow) stepOut();
      else clearPick();
      return true;
    }
    if (elNow && editDoc) {
      const id = elNow.id;
      if (e.altKey && e.shiftKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) return (e.preventDefault(), moveEl(id, e.key === "ArrowDown" ? 1 : -1), true);
      if (e.key === "ArrowUp" || e.key === "ArrowDown") {
        e.preventDefault();
        const n = nextInOrder(editDoc, id, e.key === "ArrowDown" ? 1 : -1);
        if (n) pickEl(n);
        return true;
      }
      if (e.key === "Tab") {
        e.preventDefault();
        const n = siblingOf(editDoc, id, e.shiftKey ? -1 : 1);
        if (n) pickEl(n);
        return true;
      }
      if (e.key === "Enter") {
        e.preventDefault();
        if (canType(id)) return (typer.start(editId!, id, shown[editId!] ?? ""), true);
        const n = firstChildOf(editDoc, id);
        if (n) pickEl(n);
        return true;
      }
      if (mod && e.key.toLowerCase() === "d") return (e.preventDefault(), duplicateElement(id), true);
      if (e.key === "Delete" || e.key === "Backspace") return (e.preventDefault(), removeElement(id), true);
    } else if (editDoc && e.key === "Enter") {
      const n = firstChildOf(editDoc, "email");
      if (n) (pickEl(n), setPanel(true));
      return true;
    }
    if ((e.key === "F10" && e.shiftKey) || e.key === "ContextMenu") {
      e.preventDefault();
      openMenuForPick();
      return true;
    }
    if (elNow && e.altKey && e.shiftKey && (e.key === "ArrowRight" || e.key === "ArrowLeft")) {
      e.preventDefault();
      moveToNeighbor(e.key === "ArrowRight" ? 1 : -1);
      return true;
    }
    if ((e.key === "ArrowRight" || e.key === "ArrowLeft") && rects.length) {
      e.preventDefault();
      const dir = e.key === "ArrowRight" ? 1 : -1;
      const at = rects.findIndex((r) => r.id === picked[picked.length - 1]);
      if (e.altKey && e.shiftKey && !ungrouped && at >= 0) {
        const to = Math.max(0, Math.min(rects.length - 1, at + dir));
        if (to !== at) void run(async () => (await place(rects[at]!.id, groupId, to), reload()));
        return true;
      }
      const next = rects[Math.max(0, Math.min(rects.length - 1, at < 0 ? 0 : at + dir))]!;
      setPicked([next.id]);
      setEl(null);
      const s = surface.current;
      if (s) {
        const c = s.camera();
        const a = toScreen(c, next.x, next.y);
        const host = document.querySelector("[data-email-canvas]") as HTMLElement | null;
        const vw = host?.clientWidth ?? 1000;
        if (a.x < 0 || a.x + next.w * c.z > vw) s.glide({ ...c, x: vw / 2 - (next.x + next.w / 2) * c.z });
      }
      return true;
    }
    if (e.key === "Enter" && picked.length === 1) return (open(picked[0]!), true);
    if (mod && e.key.toLowerCase() === "d" && picked.length === 1) return (e.preventDefault(), void duplicate(picked[0]!), true);
    if ((e.key === "Delete" || e.key === "Backspace") && picked.length) return (e.preventDefault(), void remove(picked), true);
    return false;
  };

  // The toolbar's width, so it stays inside the view.
  useEffect(() => {
    const w = toolbar.current?.offsetWidth;
    if (w && Math.abs(w - tbw) > 2) setTbw(w);
  });

  if (group.error || rows.error || kits.error)
    return (
      <ErrorNote
        message={group.error || rows.error || kits.error}
        onRetry={() => {
          group.reload();
          rows.reload();
          kits.reload();
        }}
      />
    );
  if (!group.loaded || !rows.data || !kits.data) return <Loading />;
  if (!group.data)
    return (
      <Page title="Emails" back={{ label: backLabel, onClick: back }}>
        <ErrorNote message={txId ? "This email no longer exists." : "This group no longer exists."} />
      </Page>
    );
  const g = group.data;

  const screen = (c: Camera, view: Size) => {
    const z = c.z;
    const c0 = c;
    const near = nearView(slots, c, view);
    const one = picked.length === 1 ? rowOf(picked[0]!) : undefined;
    return (
      <>
        {slots.map((r) => {
          if (drag?.on && r.id === drag.id) return null;
          const row = rowOf(r.id)!;
          const shift = drag?.on ? (drag.shift[r.id] ?? 0) : 0;
          const a = toScreen(c, r.x + shift, r.y);
          const on = picked.includes(r.id);
          const st = status(row);
          return (
            <div key={r.id} className="contents">
              {z >= 0.2 && near.has(r.id) ? (
                <div
                  data-canvas-item=""
                  onPointerDown={(e) => startDrag(r.id, e)}
                  onDoubleClick={() => open(r.id)}
                  className={`pointer-events-auto absolute flex items-center gap-1.5 pb-[7px] text-[13px] leading-snug font-medium ${ungrouped ? "cursor-pointer" : "cursor-grab"} ${on ? "text-ink" : "text-muted"}`}
                  style={{ left: a.x, top: a.y, width: r.w * z, transform: "translateY(-100%)" }}
                >
                  <span className="min-w-0 break-words">{row.name}</span>
                  {auto ? (
                    changedSinceLive(row) ? <Badge tone="violet">Changed since publish</Badge> : null
                  ) : txId ? null : (
                    <Badge tone={TONE[st] ?? "gray"}>{LABEL[st] ?? st}</Badge>
                  )}
                  {row.doc ? <VersionPill sb={sb} ws={ws.id} email={r.id} viewing={viewing?.email === r.id ? viewing.v : null} onHover={(v) => hoverVersion(r.id, v)} onPick={(v) => pickVersion(r.id, v)} /> : null}
                  {openCount(r.id) ? (
                    <span className="inline-flex h-5 shrink-0 items-center gap-1 rounded-sm bg-paper-deep px-1.5 text-[12px] text-muted">
                      <Message size={11} />
                      {openCount(r.id)}
                    </span>
                  ) : null}
                </div>
              ) : null}
              {hover === r.id && !on && !drag?.on ? <div className="absolute shadow-[0_0_0_1px_var(--color-signal)]" style={{ left: a.x, top: a.y, width: r.w * z, height: r.h * z }} /> : null}
              {flash.includes(r.id) ? <div aria-hidden="true" data-flash="" className="absolute shadow-[0_0_0_3px_var(--color-signal-line)] motion-safe:animate-pulse" style={{ left: a.x, top: a.y, width: r.w * z, height: r.h * z }} /> : null}
              {collab.held[r.id] && !editor.locked.includes(r.id) ? <HeldMark by={collab.held[r.id]!} left={a.x} top={a.y} width={r.w * z} height={r.h * z} /> : null}
              {editor.locked.includes(r.id) && !(viewing?.hold && viewing.email === r.id) ? (
                <span data-tia-writing="" className="absolute flex items-center gap-1.5 rounded-full bg-card py-0.5 pr-2.5 pl-0.5 text-[12px] font-medium whitespace-nowrap text-ink shadow-chip" style={{ left: a.x + r.w * z, top: a.y - 34, transform: "translateX(-100%)" }}>
                  <AiAvatar size={20} working />
                  Tia is writing
                </span>
              ) : null}
              {dropping === r.id ? (
                <div aria-hidden="true" className="absolute flex items-start justify-center shadow-[0_0_0_3px_var(--color-signal)]" style={{ left: a.x, top: a.y, width: r.w * z, height: r.h * z }}>
                  <span className="mt-3 rounded-sm bg-ink px-2.5 py-1 text-[13px] font-medium text-paper">Drop to add</span>
                </div>
              ) : null}
              {on && !drag?.on
                ? boards
                    .filter((b) => b.email === r.id)
                    .map((b) => {
                      const at = toScreen(c, b.x, b.y);
                      const strong = !elNow && (list.length > 1 || mode === "both") && b.phone === phone;
                      return <div key={b.id} data-board-ring={b.phone ? "phone" : "desktop"} className={`absolute ${strong ? "shadow-[0_0_0_2px_var(--color-signal)]" : "shadow-[0_0_0_1px_var(--color-signal-line)]"}`} style={{ left: at.x, top: at.y, width: b.w * z, height: b.h * z }} />;
                    })
                : null}
            </div>
          );
        })}
        <Cursors store={collab.cursors} peers={collab.peers} camera={c} />
        {one && !drag?.on
          ? (() => {
              const r = rects.find((x) => x.id === one.id)!;
              const a = toScreen(c, r.x, r.y);
              const mid = Math.max(a.y + 12, Math.min(a.y + r.h * z - 12, Math.max(40, Math.min(view.h - 40, a.y + (r.h * z) / 2))));
              const canResize = status(one) === "draft" && !phone && !!one.doc;
              return (
                <>
                  {!ungrouped && list.length > 1 ? (
                    <button type="button" data-canvas-item="" aria-label={`Move ${one.name}`} title="Drag to move" onPointerDown={(e) => startDrag(one.id, e)} className="pointer-events-auto absolute flex h-8 w-[18px] cursor-grab items-center justify-center rounded-md bg-card text-muted shadow-chip hover:text-ink" style={{ left: a.x - 28, top: Math.max(a.y, 8) }}>
                      <Grip size={12} />
                    </button>
                  ) : null}
                  {canResize
                    ? (["l", "r"] as const).map((side) => (
                        <span
                          key={side}
                          data-canvas-item=""
                          role="separator"
                          aria-label={`Resize ${one.name}`}
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            setResize({ id: one.id, side, x0: e.clientX, w0: r.w });
                          }}
                          className="pointer-events-auto absolute size-2.5 cursor-ew-resize rounded-[2px] bg-card shadow-[0_0_0_1.5px_var(--color-signal)] before:absolute before:-inset-2.5 before:content-['']"
                          style={{ left: (side === "l" ? a.x : a.x + r.w * z) - 5, top: mid - 5 }}
                        />
                      ))
                    : null}
                  {resize ? (
                    <span className="absolute rounded-sm bg-signal px-1.5 py-0.5 text-[12px] font-medium text-white tabular-nums" style={{ left: a.x + (r.w * z) / 2 - 26, top: a.y + 8 }}>
                      {r.w} px
                    </span>
                  ) : null}
                </>
              );
            })()
          : null}
        {drag?.on ? (() => {
          const a = toScreen(c, drag.lineX, 0);
          return <div className="absolute w-0.5 rounded-full bg-signal" style={{ left: a.x - 1, top: a.y, height: Math.min(view.h, Math.max(...slots.map((r) => r.h)) * z) }} />;
        })() : null}
        {editId && editDoc && !drag?.on && !resize
          ? (() => {
              const r = rects.find((x) => x.id === editId);
              if (!r) return null;
              const id = elNow?.id;
              const several = picks.length > 1;
              const columnsNow = id ? (findEl(editDoc, id)?.section.columns ?? []) : [];
              const to = (overPhone === phone ? boxes.hover : null) ?? boxes.outer ?? { x: 0, y: 0, w: r.w, h: r.h };
              const measureTo = boxes.picked ? distances(boxes.picked, to) : null;
              const round = several && boxes.many.length ? boundsOf(boxes.many.map((m) => m.box)) : null;
              return (
                <Overlay
                  c={c}
                  at={r}
                  image={
                    id && boxes.img && !phone && !typingHere && !dragger.dragging && !draft.readOnly && (findEl(editDoc, id)?.block?.type === "image" || findEl(editDoc, id)?.block?.type === "logo")
                      ? { box: boxes.img, tag: resizer.tag, onCorner: (corner, e) => resizer.start(editId, id, corner, e) }
                      : undefined
                  }
                  onGrip={id && !several && !spacing && colDrag === null && !typingHere && !dragger.dragging && !resizer.resizing ? (e) => {
                    const d = dragIdOf(editId, id, true);
                    if (d) dragger.press({ kind: "el", email: editId, id: d }, e);
                  } : undefined}
                  hover={boxes.hover && elHover && !dragger.dragging && overPhone === phone && !spacing && colDrag === null ? { box: boxes.hover, tag: tagOf(elHover) } : null}
                  many={boxes.many}
                  space={boxes.space && editable && !several && !typingHere && !dragger.dragging && !resizer.resizing && z >= 0.4 ? { ...boxes.space, active: spacing, onDrag: dragSpacing } : null}
                  cols={boxes.cols.length && editable && !several && !typingHere && !dragger.dragging && !spacing ? { lines: boxes.cols.map((l, i) => ({ i, box: l.box, left: columnsNow[i]?.width ?? 0, right: columnsNow[i + 1]?.width ?? 0 })), active: colDrag, onDrag: dragColumn } : null}
                  lines={alt && !spacing && !dragger.dragging && boxes.picked ? measureTo : null}
                  picked={boxes.picked && id ? { id, box: round ? { x: round.x, y: round.y, w: round.r - round.x, h: round.b - round.y } : boxes.picked, tag: typingHere ? "" : several ? `${picks.length} elements` : tagOf(id) } : null}
                  pad={several ? [] : boxes.pad}
                  actions={
                    typingHere || dragger.dragging || spacing || colDrag !== null
                      ? null
                      : id && editable
                      ? {
                          chat: several ? undefined : () => addToChat(editId, id),
                          parent: several ? undefined : stepOut,
                          up: (several ? moveMany(editDoc, picks, -1) : moveStep(editDoc, id, -1)) !== editDoc ? () => moveEl(id, -1) : undefined,
                          down: (several ? moveMany(editDoc, picks, 1) : moveStep(editDoc, id, 1)) !== editDoc ? () => moveEl(id, 1) : undefined,
                          duplicate: findEl(editDoc, id)?.column && !findEl(editDoc, id)?.block ? undefined : () => duplicateElement(id),
                          remove: () => removeElement(id),
                        }
                      : id
                        ? { parent: stepOut }
                        : null
                  }
                />
              );
            })()
          : null}
        {/* The same part on the board beside it, and what's under the pointer there. */}
        {editId && editDoc && mode === "both" && !drag?.on && !dragger.dragging
          ? (() => {
              const o = boards.find((b) => b.email === editId && b.phone !== phone);
              if (!o) return null;
              const ring = (b: LocalBox) => {
                const at = toScreen(c, o.x + b.x, o.y + b.y);
                return { left: at.x, top: at.y, width: b.w * z, height: b.h * z };
              };
              return (
                <>
                  {boxes.twin ? <div data-canvas-twin="" aria-hidden="true" className="absolute shadow-[0_0_0_1px_var(--color-signal-line)]" style={ring(boxes.twin)} /> : null}
                  {boxes.hover && overPhone !== phone ? <div data-canvas-hover="" aria-hidden="true" className="absolute shadow-[0_0_0_1px_var(--color-signal)]" style={ring(boxes.hover)} /> : null}
                </>
              );
            })()
          : null}
        {threads.map((t) => {
          const c = t[0]!;
          const pin = pins[c.thread_id];
          const r = pin ? rects.find((x) => x.id === pin.email) : null;
          if (!pin || !r || z < 0.25) return null;
          const at = toScreen(c0, r.x + pin.x, r.y + pin.y);
          return <Pin key={c.thread_id} x={at.x} y={at.y} count={t.length} resolved={!!c.resolved_at} onOpen={(anchor) => setOpenThread({ id: c.thread_id, anchor })} />;
        })}
        {viewing?.hold
          ? (() => {
              const r = rects.find((x) => x.id === viewing.email);
              if (!r) return null;
              const at = toScreen(c0, r.x, r.y);
              const sent = editor.readOnly(viewing.email) && !editor.locked.includes(viewing.email);
              return (
                <div data-canvas-ui="" data-version-bar="" className="pointer-events-auto absolute flex -translate-x-1/2 flex-wrap items-center gap-1 rounded-sm bg-card p-1 pl-3 text-[13px] font-medium text-ink shadow-float" style={{ left: at.x + (r.w * z) / 2, top: at.y + 10 }}>
                  Version from {versionTime(viewing.v.created_at)}
                  {!sent ? (
                    <Button size="sm" onClick={restoreVersion}>
                      Restore
                    </Button>
                  ) : null}
                  <Button size="sm" variant="plain" onClick={backToLatest}>
                    Back to latest
                  </Button>
                </div>
              );
            })()
          : null}
        {dragger.view ? <DragLayer view={dragger.view} /> : null}
        {typingHere && boxes.picked && !drag?.on
          ? (() => {
              const r = rects.find((x) => x.id === editId);
              if (!r) return null;
              const a = toScreen(c, r.x + boxes.picked.x, r.y + boxes.picked.y);
              return <FormatBar box={{ left: a.x, top: a.y, width: boxes.picked.w * z, height: boxes.picked.h * z }} below={boxes.picked.y * z < 48} mode={typingHere.mode} marks={typer.marks} onExec={typer.exec} onLink={() => void typer.link()} onInsert={typer.insert} dataFields={dataFields} menu={dataMenu} onMenuDone={() => setDataMenu(false)} />;
            })()
          : null}
        {pickedBox && picked.length > 1 && !drag?.on && !resize ? toolbarFor(pickedBox, c, view) : null}
      </>
    );
  };
  const toolbarFor = (b: Box, c: Camera, view: Size) => {
    const spot = toolbarSpot(b, c, view, tbw);
    const docked = view.w < 640;
    return (
      <div
        ref={toolbar}
        data-canvas-ui=""
        role="toolbar"
        aria-label="Email actions"
        className="anim-rise-sm pointer-events-auto absolute flex flex-wrap items-center gap-0.5 rounded-lg bg-card p-1 shadow-float"
        style={docked ? { left: "50%", bottom: 64, transform: "translateX(-50%)" } : { left: spot.x, top: spot.y, transform: "translateX(-50%)" }}
      >
        <span className="px-2.5 text-[13px] font-medium text-ink">{picked.length} emails</span>
        {fixed ? null : (
          <>
            <span className="mx-0.5 h-4 w-px bg-line" />
            <Button size="sm" variant="plain" onClick={(e) => moveMenu(e.currentTarget, picked)}>
              Move to group
            </Button>
            <Button size="sm" variant="plain" onClick={() => void remove(picked)}>
              Delete
            </Button>
          </>
        )}
      </div>
    );
  };

  // The picked email's own actions, in the top bar.
  const cur = picked.length === 1 ? rowOf(picked[0]!) : undefined;
  const curDraft = !!cur && status(cur) === "draft";
  const oneDark = look === "dark";
  const toggleDark = cur ? () => setLook(oneDark ? undefined : "dark") : undefined;
  const sendNow = (r: CanvasRow) => void run(async () => (await saved(r.id), setSending(rowsNow().find((x) => x.id === r.id) ?? r)));
  const round = "flex size-8 shrink-0 items-center justify-center rounded-full text-body hover:bg-hover hover:text-ink";
  const emailActions = cur ? (
    <span role="toolbar" aria-label="Email actions" className="flex min-w-0 flex-wrap items-center gap-1">
      {curDraft && cur.id === editId ? (
        <button type="button" aria-label={`Check${checks.length ? `, ${checks.length} to fix` : ""}`} title="Check" onClick={(e) => checkMenu(e.currentTarget)} className={`flex h-8 items-center gap-1 rounded-sm px-2 text-[13px] font-medium hover:bg-hover ${checks.length ? "text-warning" : "text-body hover:text-ink"}`}>
          {checks.length ? <Warn size={14} /> : <Check size={14} />}
          {checks.length ? checks.length : null}
        </button>
      ) : null}
      <button type="button" aria-label="Comment" title="Comment (C)" aria-pressed={commentMode} onClick={() => setCommentMode(!commentMode)} className={`${round} ${commentMode ? "bg-hover" : ""}`}>
        <Message size={15} />
      </button>
      <button type="button" aria-label="More" title="More" onClick={(e) => moreMenu(e.currentTarget, cur.id)} className={round}>
        <MoreHorizontal size={16} />
      </button>
      {!curDraft ? (
        <>
          {emId ? null : (
            <Button size="sm" variant="ghost" onClick={() => navigate("emails", `campaigns/${cur.id}`)}>
              Results
            </Button>
          )}
          {emId ? null : (
            <Button size="sm" variant="ghost" onClick={() => void duplicate(cur.id)}>
              Duplicate
            </Button>
          )}
        </>
      ) : txId ? null : (
        <Button size="sm" variant="ghost" onClick={() => void test(cur.id)}>
          Test
        </Button>
      )}
    </span>
  ) : null;
  const components = (() => {
    const em = editId ?? list[0]?.id ?? null;
    const doc = em ? editor.docOf(em) : null;
    const kit = doc ? editor.kitNow(doc) : null;
    return {
      list: kit?.system.email?.components?.map((c) => ({ id: c.id, name: c.name })) ?? [],
      look: { system: kit?.system ?? draft.system, tokens: kit?.tokens ?? draft.tokens, kits: kitList, kitId: kit?.kitId ?? null },
    };
  })();
  const acts = (): Act[] => {
    const id = elNow?.id;
    return [
      ...(id && editId
        ? [
            ...(editable
              ? [
                  { label: "Duplicate", keys: "⌘D", run: () => duplicateElement(id) },
                  { label: "Delete", keys: "⌫", run: () => removeElement(id) },
                  { label: "Copy styles", keys: "⌥⌘C", run: copyLook },
                  ...(styleClip ? [{ label: "Paste styles", keys: "⌥⌘V", run: pasteLook }] : []),
                ]
              : []),
            { label: "Add to chat", keys: "⌘L", run: () => addToChat(editId, id) },
          ]
        : []),
      ...(cur && curDraft && !id ? [{ label: "Add to chat", keys: "⌘L", run: () => addToChat(cur.id, null) }] : []),
      ...(cur ? [{ label: "Comment", keys: "C", icon: <Message size={14} />, run: () => setCommentMode(true) }, { label: "Code", icon: <Code size={14} />, run: () => setCode({ html: sourceHtml(cur, kits.data ?? []), name: cur.name }) }] : []),
      ...(cur && curDraft && !txId ? [{ label: "Test", run: () => void test(cur.id) }] : []),
      ...(cur && curDraft && !fixed ? [{ label: "Send", run: () => sendNow(cur) }] : []),
    ];
  };

  // New emails Tia is writing (B5b): placeholders after the row, each with its name and the loader.
  const endX = slots.length ? Math.max(...slots.map((r) => r.x + r.w)) + 80 : 0;
  const placeholders = writing.map((w, i) => (
    <div key={w.key} data-writing={w.failed ? "failed" : "writing"} className="absolute top-0 flex flex-col items-center justify-center gap-3 bg-card shadow-rest" style={{ left: endX + i * 680, width: 600, height: 700 }}>
      <span className="absolute -top-8 left-0 text-[13px] font-medium text-muted">{w.name}</span>
      {w.failed ? (
        <>
          <p className="text-[13px] text-body">This email couldn&apos;t be written</p>
          <Button size="sm" variant="ghost" onClick={w.retry}>
            Try again
          </Button>
        </>
      ) : (
        <>
          <AiAvatar size={32} working />
          <Loading />
        </>
      )}
    </div>
  ));
  const world = boards.map((r) => {
    const row = rowOf(r.email)!;
    const lifted = drag?.on && drag.id === r.email ? { dx: drag.dx, dy: drag.dy } : null;
    return (
      <Artboard
        key={r.id}
        id={r.id}
        email={r.email}
        name={mode === "both" ? `${row.name}, ${r.phone ? "phone" : "desktop"}` : row.name}
        html={(r.phone === phone ? shown : htmls)[r.email] ?? ""}
        typing={typingHere?.email === r.email && r.phone === phone}
        x={r.x}
        w={r.w}
        h={r.h}
        shift={drag?.on ? (drag.shift[r.email] ?? 0) : 0}
        lift={lifted}
        live={loaded.has(r.email) || r.email === editId || (!measured && firstIds.includes(r.email))}
        onHeight={onHeight}
        onDown={onDown}
        onMove={onMove}
        onOpen={onBoardOpen}
        onHover={onHover}
        onContext={onContext}
        onFrame={onFrame}
      />
    );
  });

  return (
    <>
      <div className="flex h-full min-h-0 min-w-0 flex-col">
        <TopBar
          back={{ label: backLabel, onClick: back }}
          name={g.name}
          onRename={txId ? (name) => void run(async () => (await editor.flush(), must(await sb.rpc("transactional_update", { p_ws: ws.id, p_id: txId, p_name: name, p_slug: null, p_archive: false })), void group.reload(), rows.reload(), invalidate(`tx_emails:${ws.id}`))) : emId ? (list[0] && status(list[0]) === "draft" ? (name) => void renameTo(emId, name) : undefined) : ungrouped || fixed ? undefined : (name) => void run(async () => (must(await sb.rpc("email_group_save", { p_ws: ws.id, p_id: groupId, p_name: name })), void group.reload(), invalidate(`email_groups:${ws.id}`), void groups.reload()))}
          undo={{ can: editor.canUndo, label: editor.undoLabel ?? null, run: () => historyGo("undo") }}
          redo={{ can: editor.canRedo, label: editor.redoLabel ?? null, run: () => historyGo("redo") }}
          onTools={setTools}
          mode={mode}
          onMode={setMode}
          dark={oneDark}
          onDark={toggleDark}
          client={client}
          onClient={setClient}
          onSearch={() => setFinding(true)}
          state={
            <>
              <Avatars peers={collab.peers} />
              {editor.saving ? <span className="text-[13px] text-muted">Saving…</span> : null}
              {editor.failed.length ? (
                <span role="alert" className="flex min-w-0 flex-wrap items-center gap-1.5 text-[13px] text-warning">
                  <span className="min-w-0 break-words">{editor.failed.length === 1 ? `${editor.failed[0]!.name} couldn't be saved` : `${editor.failed.length} emails couldn't be saved`}</span>
                  <button type="button" onClick={editor.retry} className="font-medium text-ink underline underline-offset-2">
                    Try again
                  </button>
                </span>
              ) : null}
            </>
          }
        >
          {emailActions}
          {editor.stylesChanged() ? (
            <Button
              size="sm"
              variant="ghost"
              busy={publishing}
              onClick={() => {
                setPublishing(true);
                void run(async () => {
                  const ok = await editor.publishAll();
                  kits.reload();
                  if (ok) toast("Styles published");
                }).finally(() => setPublishing(false));
              }}
            >
              Publish styles
            </Button>
          ) : null}
          {txId ? (
            tx?.actions
          ) : auto ? (
            <Button size="sm" onClick={back}>
              Back to workflow
            </Button>
          ) : emId ? (
            <Button size="sm" busy={leaving} onClick={back}>
              Done
            </Button>
          ) : (
            <>
              <Button size="sm" variant={cur && curDraft ? "ghost" : undefined} onClick={(e) => addMenu(e.currentTarget)}>
                Add email <ChevronDown size={13} />
              </Button>
              {cur && curDraft ? (
                <Button size="sm" onClick={() => sendNow(cur)}>
                  <Send size={13} /> Send
                </Button>
              ) : null}
            </>
          )}
        </TopBar>
      {tx?.notice}
      <div data-email-canvas="" className="relative flex min-h-0 min-w-0 flex-1 flex-wrap lg:flex-nowrap">
        <div aria-live="polite" className="sr-only">
          {announce}
        </div>
        {left ? (
          <LeftPanel
            tab={left}
            onTab={setLeft}
            onClose={() => {
              setLeft(null);
              (document.querySelector("[data-email-canvas] [role='application']") as HTMLElement | null)?.focus();
            }}
          >
            {left === "insert" ? (
              <InsertPanel components={components.list} look={components.look} onAdd={addClick} onPress={addPress} />
            ) : left === "layers" ? (
              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-4">
                {list.length > 1 ? (
                  <div role="listbox" aria-label="Emails" className="flex flex-col gap-px px-2 pb-2">
                    {list.map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        role="option"
                        aria-selected={picked.includes(r.id)}
                        onClick={() => {
                          setPicked([r.id]);
                          setEl(null);
                          panTo(r.id);
                        }}
                        onDoubleClick={() => open(r.id)}
                        className={`flex min-h-8 items-center gap-2 rounded-md px-2 py-1 text-left text-[13px] font-medium ${picked.includes(r.id) ? "bg-signal-pale text-ink" : "text-body hover:bg-hover hover:text-ink"}`}
                      >
                        <Mail size={13} className="shrink-0 text-muted" />
                        <span className="min-w-0 break-words">{r.name}</span>
                      </button>
                    ))}
                  </div>
                ) : null}
                {editId && editDoc ? (
                  <LayerTree
                    tree={layerTree(editDoc, (cid) => draft.system.email?.components?.find((c) => c.id === cid)?.name)}
                    picked={elNow ? { id: elNow.id, part: null } : { id: "email", part: "content" }}
                    also={picks}
                    readOnly={!editable}
                    dot={(id) => {
                      const v = resolveEmail(draft.system, editDoc, { id, part: "button" }, "base")["background-color"]?.value;
                      return v ? literal(v, new Map(allVariables(draft.system, draft.tokens).map((x) => [x.id, x]))) : undefined;
                    }}
                    onPick={(id, _part, mod) => pickLayer(id, null, mod ?? { shift: false, cmd: false })}
                    onHover={(id) => (setOverPhone(phone), setElHover(id))}
                    onDrop={(id, d) => editable && draft.apply({ doc: picks.length > 1 && picks.includes(id) ? dropMany(editDoc, picks, d) : applyDrop(editDoc, id, d) })}
                    onStep={moveEl}
                    onDelete={removeElement}
                    onDuplicate={duplicateElement}
                    onHide={hideElement}
                    clip={{
                      copy: (id) => void clipboard.copy({ email: editId, id }),
                      cut: (id) => clipboard.cut({ email: editId, id }),
                      paste: (id) => void clipboard.paste({ email: editId, id }),
                      canPaste: clipboard.hasClip,
                    }}
                  />
                ) : (
                  <p className="px-4 py-6 text-[13px] text-muted">Select an email to view its layers</p>
                )}
              </div>
            ) : (
              <CanvasChat
                session={session}
                ws={ws.id}
                editor={editor}
                chips={chips}
                onChips={setChips}
                picked={editId && !editor.readOnly(editId) ? editId : null}
                groupName={g.name}
                nameOf={(id) => editor.nameOf(id)}
                subjectOf={(id) => editor.draft(id).subject}
                onPick={(email, id) => {
                  setPicked([email]);
                  setEl(id ? { email, id, part: null } : null);
                  panTo(email);
                }}
                onFlash={flashEmails}
                onWrite={txId ? () => say(FIXED_NOTE) : auto ? () => say("To add an email, add a step in the workflow.") : writeSeries}
              />
            )}
          </LeftPanel>
        ) : null}
        <div
          className="relative flex min-h-0 min-w-0 flex-1 flex-col"
          onPointerMove={(e) => {
            const sf = surface.current;
            if (!collab.on || !sf) return;
            const p = sf.point(e.clientX, e.clientY);
            collab.cursor(toWorld(sf.camera(), p.x, p.y));
          }}
          onPointerLeave={() => collab.cursor(null)}
        >
        {error ? (
          <div className="absolute top-3 left-1/2 z-[5] -translate-x-1/2 rounded-lg bg-card p-1 shadow-float">
            <ErrorNote message={error} onClose={() => setError("")} />
          </div>
        ) : null}
        <ErrorBoundary className="min-h-0 flex-1 p-4">
        <Surface
          ref={surface}
          storageKey={`claritia:editor:${groupId}`}
          fresh={!!pick || !!emId || !!txId}
          bar={tools}
          label={`${g.name}: ${list.length} ${list.length === 1 ? "email" : "emails"}`}
          all={all}
          picked={pickedBox}
          ready={measured}
          first={(view) => {
            const r = pick ? slots.find((x) => x.id === pick) : slots.length === 1 ? slots[0] : undefined;
            return r ? readableView({ x: r.x, y: r.y, r: r.x + r.w, b: r.y + r.h }, view, leadOf(r.w)) : firstView(slots, view);
          }}
          world={
            <>
              {world}
              {placeholders}
            </>
          }
          screen={screen}
          onView={onView}
          onKey={onKey}
          onBackground={clearPick}
        >
          {left ? null : (
            <div data-canvas-ui="" className="absolute top-3 left-3 z-[4] flex flex-col gap-1 rounded-lg bg-card p-1 shadow-float">
              {(
                [
                  ["layers", "Layers", <Layers key="l" size={15} />, "⌘\\"],
                  ["insert", "Insert", <Plus key="i" size={15} />, "A"],
                  ["tia", "Tia", <AiMark key="t" size={15} />, "⌘L"],
                ] as const
              ).map(([id, label, icon, keys]) => (
                <button key={id} type="button" aria-label={label} title={`${label} (${keys})`} onClick={() => setLeft(id)} className="flex size-8 items-center justify-center rounded-sm text-body hover:bg-hover hover:text-ink">
                  {icon}
                </button>
              ))}
            </div>
          )}
          {editId && editDoc ? <Breadcrumb doc={editDoc} id={elNow?.id ?? null} count={picks.length} onPick={(id) => pickEl(id)} onHover={(id) => (setOverPhone(phone), setElHover(id))} /> : null}
          {!list.length ? (
            <div className="absolute inset-0 z-[2] flex min-w-0 flex-wrap items-center justify-center">
              <div data-canvas-ui="" className="flex flex-col items-center gap-4 px-6 text-center">
                <Drawing kind="campaigns" size={220} />
                <h2 className="text-[22px] leading-[1.25] font-bold tracking-[-0.028em] text-ink">Add the first email to {g.name}</h2>
                <div className="flex flex-wrap justify-center gap-2">
                  <Button onClick={() => setCompose({ busy: false, error: null })}>New email</Button>
                  {!ungrouped ? (
                    <Button variant="ghost" onClick={(e) => addMenu(e.currentTarget)}>
                      From Campaigns
                    </Button>
                  ) : null}
                </div>
              </div>
            </div>
          ) : null}
          {notice ? (
            <div role="status" className="anim-rise-sm pointer-events-none absolute bottom-14 left-3 z-[4] max-w-[calc(100%-32px)] rounded-full bg-brand px-3.5 py-1.5 text-[13px] font-medium text-on-brand shadow-float">
              {notice}
            </div>
          ) : null}
          {undoNote ? (
            <div data-canvas-ui="" role="status" className="anim-rise-sm absolute bottom-14 left-3 z-[4] flex items-center gap-2 rounded-full bg-brand py-1 pr-1 pl-3.5 text-[13px] font-medium text-on-brand shadow-float">
              {undoNote}
              <button
                type="button"
                onClick={() => {
                  historyGo("undo");
                  setUndoNote("");
                }}
                className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 hover:bg-brand-hover"
              >
                <Undo size={12} />
                Undo
              </button>
            </div>
          ) : null}
        </Surface>
        </ErrorBoundary>
        </div>
        {list.length ? (
          <div data-canvas-panel="" className={panel && editId && editDoc ? "contents" : "contents max-lg:hidden"}>
            <ErrorBoundary className="w-[320px] max-w-full shrink-0 bg-card p-4">
              <Inspector
                draft={editId && editDoc ? draft : null}
                heldWhy={viewing?.hold && viewing.email === editId ? "Restore this version or go back to the latest to make changes." : editId && collab.held[editId] ? `${collab.held[editId]!.name} is editing this email` : undefined}
                kits={kitList.map((k) => ({ id: k.id, name: k.name }))}
                pick={elNow ? { id: elNow.id, part: elNow.part } : { id: "email", part: null }}
                ids={picks}
                onPick={(id, part) => pickEl(id, part ?? null)}
                phone={phone}
                look={look}
                onState={setLook}
                onClose={() => setPanel(false)}
                assets={{ session, sb, workspaceId: ws.id, latest: () => (editId ? editor.latest(editId) : null), ...(library && elNow?.id === library.id ? { openLibrary: library.n } : {}) }}
              />
            </ErrorBoundary>
          </div>
        ) : null}
      </div>
      </div>
      <span ref={menuPoint} aria-hidden="true" className="pointer-events-none fixed size-0" style={{ left: menuAt.x, top: menuAt.y }} />
      <span ref={setComposerAnchor} aria-hidden="true" className="pointer-events-none fixed size-0" style={{ left: composer?.x ?? 0, top: composer?.y ?? 0 }} />
      {composer && composerAnchor ? (
        <Popover anchor={composerAnchor} onClose={() => setComposer(null)} width={280}>
          <Composer
            onCancel={() => setComposer(null)}
            onSubmit={async (body) => {
              if (!(await commentCall("email_comment_add", { p_email: composer.email, p_element: composer.element, p_thread: null, p_body: body }))) return false;
              setComposer(null);
            }}
          />
        </Popover>
      ) : null}
      {openThread && threads.some((t) => t[0]!.thread_id === openThread.id) ? (
        <Popover anchor={openThread.anchor} onClose={() => setOpenThread(null)} width={300}>
          <ThreadCard
            comments={threads.find((t) => t[0]!.thread_id === openThread.id)!}
            me={me}
            owner={role === "owner"}
            onReply={(body) => commentCall("email_comment_add", { p_email: threads.find((t) => t[0]!.thread_id === openThread.id)![0]!.email_id, p_element: null, p_thread: openThread.id, p_body: body })}
            onResolve={(on) => {
              void commentCall("email_comment_resolve", { p_thread: openThread.id, p_resolved: on });
              if (on && !showResolved) setOpenThread(null);
            }}
            onDelete={(c) =>
              void (async () => {
                if (!(await askConfirm("Delete this comment", { body: c.id === c.thread_id ? "Its replies are also deleted." : undefined, ok: "Delete", danger: true }))) return;
                await commentCall("email_comment_delete", { p_id: c.id });
              })()
            }
          />
        </Popover>
      ) : null}
      {menu ? (
        <Popover anchor={menu.anchor} onClose={() => setMenu(null)} width={240}>
          <div role="menu" className="flex flex-col p-1" data-canvas-ui="">
            {menu.items.map((i, n) => (
              <div key={`${i.label}${n}`} className="contents">
                {i.group ? <p className="px-2.5 pt-2 pb-1 text-[12px] text-faint">{i.group}</p> : null}
                <button
                  type="button"
                  role="menuitem"
                  disabled={i.disabled}
                  onClick={() => {
                    setMenu(null);
                    i.run();
                  }}
                  className={`flex min-h-8 items-center justify-between gap-3 rounded-md px-2.5 py-1 text-left text-[13px] hover:bg-hover disabled:pointer-events-none disabled:opacity-40 ${i.danger ? "text-rose" : "text-ink"}`}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <MenuIcon label={i.label} danger={i.danger} />
                    <span className="min-w-0 break-words">{i.label}</span>
                  </span>
                  {i.hint ? <span className="shrink-0 text-[12px] text-faint">{i.hint}</span> : null}
                </button>
              </div>
            ))}
          </div>
        </Popover>
      ) : null}
      {sending ? (
        <CanvasSend
          sb={sb}
          session={session}
          ws={ws.id}
          row={sending}
          onClose={() => setSending(null)}
          onSent={() => {
            setSending(null);
            reload();
          }}
        />
      ) : null}
      {finding ? (
        <EditorSearch
          onClose={() => setFinding(false)}
          options={() => ({
            canAdd: !!list.length && !(editId && editor.readOnly(editId)),
            components: components.list,
            onAdd: addClick,
            tree: editDoc ? layerTree(editDoc, (cid) => draft.system.email?.components?.find((c) => c.id === cid)?.name) : null,
            onPart: (id) => pickEl(id),
            emails: list.map((r) => ({ id: r.id, name: r.name })),
            onEmail: (id) => (setPicked([id]), setEl(null), open(id)),
            onMode: setMode,
            onDark: toggleDark,
            onClient: setClient,
            onFit: () => surface.current?.fit(),
            onPanel: setLeft,
            ...(editor.canUndo ? { undo: () => historyGo("undo") } : {}),
            ...(editor.canRedo ? { redo: () => historyGo("redo") } : {}),
            acts: acts(),
          })}
        />
      ) : null}
      {code ? <CodeView html={code.html} name={code.name} onClose={() => setCode(null)} /> : null}
      {compose ? <ComposeDialog busy={compose.busy} error={compose.error} onWrite={(about) => void addNew(about)} onBlank={() => void addNew(null)} onClose={() => ((composed.current = null), setCompose(null))} brand={templateBrand} onTemplate={(t) => ((composed.current = null), setCompose(null), setGallery({ start: t }))} /> : null}
      {gallery ? <TemplateGallery session={session} ws={ws.id} brand={templateBrand} start={gallery.start} onMade={addMade} onBack={() => (setGallery(null), setCompose({ busy: false, error: null }))} onClose={() => setGallery(null)} /> : null}
      {classic
        ? (() => {
            const r = rowOf(classic);
            const d = editor.latest(classic);
            if (!r || !d) return null;
            // Its changes go through the canvas's own save and undo, like any edit here.
            return (
              <EmailBuilder
                session={session}
                sb={sb}
                workspaceId={ws.id}
                subject={r.subject}
                doc={d}
                title={`${r.name} in the classic editor`}
                versionRef={`em:${r.id}`}
                onChange={(doc, subject) => editor.change({ emails: { [r.id]: { doc, ...(subject ? { subject } : {}) } } }, { label: "Classic editor", merge: `classic:${r.id}` })}
                onClose={() => setClassic(null)}
              />
            );
          })()
        : null}
    </>
  );
}
