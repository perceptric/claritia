"use client";

// The landing page editor (docs/conversion-layout-plan.md Part 5), shaped like Form Studio: the page in the middle,
// drawn as the public page draws it (render.tsx). A click picks a block: a green tag with its name and a small dark bar
// to move it up or down, duplicate or delete it. The picked block's settings sit on the right (the page's own when
// nothing is picked). The + under the page adds a block, and the Ask Tia bar under it changes the page from plain
// words. Changes save on their own; Publish asks where the page goes (PublishDialog.tsx: the workspace's domain, a path on
// the team's site, WordPress or Shopify, or an embed) and makes the page as it is now live there.

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, CalendarIcon, Columns, Copy, Cursor, ExternalLink, Footer, FormIcon, ImageIcon, Layers, Plus, QuoteIcon, AlignLeft, Send, Trash, Undo } from "../../Icons";
import { AiAvatar, AiMark, Dots } from "../Ai";
import { askConfirm } from "../Dialogs";
import { CopyButton } from "../CopyButton";
import { Popover } from "../FilterBar";
import { toast } from "../Toaster";
import { Badge, Button, Empty, ErrorNote, errorText, Field, IconButton, Input, invalidate, Loading, Page, setLeaveGuard, useQuery, type ViewProps } from "../ui";
import { BlockSettings } from "./BlockSettings";
import { appHost, changePage, deletePage, fetchForms, fetchMeetings, fetchPage, formsKey, meetingsKey, pageKey, publicAddress, publishPage, savePage, type PageFull, type PageStatus, type Pickable } from "./data";
import { PublishDialog } from "./PublishDialog";
import type { Published } from "./sitesApi";
import { anchorFor, anchorsOf, BlockView, type RenderCtx } from "./render";
import { ASK_MAX, BLOCK_KINDS, blockLabel, checkDoc, cleanSlug, copyBlock, moveBlock, newBlock, readDoc, slugProblem, type Block, type BlockType, type PageDoc } from "@/lib/pages/blocks";
import { liveAddress, type Target } from "@/lib/pages/siteWords";

const SAVE_DELAY_MS = 800;
const HISTORY_MAX = 50;
const MENU_WIDTH = 220;
const n = (v: number) => v.toLocaleString("en-US");

const KIND_ICON: Record<BlockType, React.ReactNode> = {
  hero: <Layers size={15} />,
  text: <AlignLeft size={15} />,
  picture: <ImageIcon size={15} />,
  points: <Columns size={15} />,
  quote: <QuoteIcon size={15} />,
  form: <FormIcon size={15} />,
  booking: <CalendarIcon size={15} />,
  button: <Cursor size={15} />,
  footer: <Footer size={15} />,
};

export function PageEditor(props: ViewProps) {
  const { sb, id, navigate } = props;
  const q = useQuery(pageKey(id), () => fetchPage(sb, id));
  const back = { label: "Landing pages", onClick: () => navigate("pages") };
  if (q.error && !q.data)
    return (
      <Page title="Landing page" back={back}>
        <ErrorNote message={q.error} onRetry={q.reload} />
      </Page>
    );
  if (!q.loaded)
    return (
      <Page title="Landing page" back={back}>
        <Loading />
      </Page>
    );
  if (!q.data)
    return (
      <Page title="Landing page" back={back}>
        <Empty title="This page was deleted." />
      </Page>
    );
  // What the editor saved goes back in the cache, so coming back to the page opens it as it was left.
  const keep = (change: Partial<PageFull>) => q.set((prev) => (prev ? { ...prev, ...change } : prev));
  return <Editor key={id} {...props} page={q.data} keep={keep} />;
}

/** The + under the page: a menu of blocks. */
function AddBlock({ onAdd, label }: { onAdd: (t: BlockType) => void; label: string }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  return (
    <div className="flex justify-center">
      <Button
        variant="ghost"
        size="sm"
        aria-haspopup="menu"
        aria-expanded={!!anchor}
        onClick={(e) => {
          e.stopPropagation();
          setAnchor(anchor ? null : e.currentTarget);
        }}
      >
        <Plus size={14} /> {label}
      </Button>
      {anchor ? (
        <Popover anchor={anchor} onClose={() => setAnchor(null)} width={MENU_WIDTH}>
          <div role="menu" className="flex flex-col p-1">
            {BLOCK_KINDS.map((k) => (
              <button
                key={k.type}
                type="button"
                role="menuitem"
                onClick={() => {
                  setAnchor(null);
                  onAdd(k.type);
                }}
                className="flex h-8 items-center gap-2.5 rounded-md px-2.5 text-left text-[13px] text-ink hover:bg-hover focus-visible:shadow-focus focus-visible:outline-none"
              >
                <span className="text-muted">{KIND_ICON[k.type]}</span>
                {k.label}
              </button>
            ))}
          </div>
        </Popover>
      ) : null}
    </div>
  );
}

/** The small dark bar on the picked block. */
function BlockBar({ first, last, act }: { first: boolean; last: boolean; act: (a: "up" | "down" | "copy" | "delete") => void }) {
  const btn = "inline-flex size-7 items-center justify-center rounded-full text-paper transition-colors duration-quick hover:bg-paper/15 disabled:opacity-40 disabled:hover:bg-transparent focus-visible:shadow-focus focus-visible:outline-none";
  const items: { a: "up" | "down" | "copy" | "delete"; label: string; icon: React.ReactNode; off: boolean }[] = [
    { a: "up", label: "Move up", icon: <ArrowUp size={14} />, off: first },
    { a: "down", label: "Move down", icon: <ArrowDown size={14} />, off: last },
    { a: "copy", label: "Duplicate", icon: <Copy size={14} />, off: false },
    { a: "delete", label: "Delete", icon: <Trash size={14} />, off: false },
  ];
  return (
    <div className="absolute -top-4 right-3 z-10 flex gap-0.5 rounded-full bg-ink p-[3px] shadow-menu" onClick={(e) => e.stopPropagation()}>
      {items.map((i) => (
        <button key={i.a} type="button" aria-label={i.label} title={i.label} disabled={i.off} onClick={() => act(i.a)} className={btn}>
          {i.icon}
        </button>
      ))}
    </div>
  );
}

/** A form block's stand-in in the editor: the form's name and a few gray lines. */
function FormStandIn({ form }: { form: Pickable | undefined }) {
  return (
    <div className="flex min-w-0 flex-col gap-3 rounded-xl bg-card p-5 shadow-rest">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <FormIcon size={15} />
        <span className="min-w-0 break-words text-[14px] font-medium text-ink">{form ? form.name : "Pick a form"}</span>
        {form && !form.live ? <Badge tone="amber">Not published</Badge> : null}
      </div>
      <div className="h-9 rounded-md bg-paper shadow-input" />
      <div className="h-9 rounded-md bg-paper shadow-input" />
      <div className="h-10 w-28 rounded-full bg-chip" />
    </div>
  );
}

function PageSettings({ name, slug, status, visits, signups, onName, onSlug, onDelete }: { name: string; slug: string; status: PageStatus; visits: number; signups: number; onName: (v: string) => void; onSlug: (v: string) => Promise<string>; onDelete: () => void }) {
  const [title, setTitle] = useState(name);
  const [was, setWas] = useState(name);
  const [address, setAddress] = useState(slug);
  const [error, setError] = useState("");
  if (name !== was) {
    setWas(name);
    setTitle(name);
  }
  const commitSlug = async () => {
    const next = cleanSlug(address);
    if (next === slug) return setAddress(slug);
    const wrong = slugProblem(next);
    if (wrong) return setError(wrong);
    const failed = await onSlug(next);
    setError(failed);
    setAddress(failed ? address : next);
  };
  return (
    <div className="flex min-w-0 flex-col gap-4 p-4">
      <h2 className="text-[13.5px] font-medium text-ink">Page</h2>
      <Field label="Name">
        <Input value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} onBlur={() => (title.trim() ? onName(title.trim()) : setTitle(name))} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} />
      </Field>
      <Field label="Address">
        <div className="flex min-w-0 flex-col gap-1.5">
          <div className="flex min-w-0 items-center gap-1.5">
            <span className="shrink-0 text-[13px] text-muted">/l/</span>
            <Input value={address} maxLength={60} aria-label="Address" onChange={(e) => setAddress(e.target.value)} onBlur={() => void commitSlug()} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} />
          </div>
          {error ? <p className="text-[12.5px] text-rose">{error}</p> : null}
        </div>
      </Field>
      <div className="grid grid-cols-2 gap-2">
        {[
          { label: "Visits", value: visits },
          { label: "Sign-ups", value: signups },
        ].map((s) => (
          <div key={s.label} className="flex min-w-0 flex-col gap-0.5 rounded-lg bg-paper px-3 py-2.5">
            <span className="text-[12px] text-muted">{s.label}</span>
            <span className="text-[17px] font-medium text-ink tabular-nums">{n(s.value)}</span>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2 border-t border-line pt-4">
        <Badge tone={status === "live" ? "green" : "gray"} dot>
          {status === "live" ? "Live" : "Draft"}
        </Badge>
        <Button variant="danger" size="sm" className="ml-auto" onClick={onDelete}>
          <Trash size={14} /> Delete page
        </Button>
      </div>
    </div>
  );
}

function TiaBar({ busy, picked, say, onAsk, onUndo }: { busy: boolean; picked: Block | undefined; say: string; onAsk: (text: string) => Promise<boolean>; onUndo: () => void }) {
  const [text, setText] = useState("");
  const send = async () => {
    const t = text.trim();
    if (!t || busy) return;
    if (await onAsk(t)) setText("");
  };
  return (
    <div className="sticky bottom-4 z-20 flex min-w-0 flex-col gap-2" onClick={(e) => e.stopPropagation()}>
      {say ? (
        <div className="anim-rise-sm flex min-w-0 flex-wrap items-center gap-2 rounded-xl bg-card px-3 py-2 shadow-chip">
          <AiAvatar size={22} />
          <span className="min-w-0 flex-1 break-words text-[13px] text-body">{say}</span>
          <Button variant="plain" size="sm" onClick={onUndo}>
            <Undo size={13} /> Undo
          </Button>
        </div>
      ) : null}
      <form
        className="flex min-w-0 items-end gap-2 rounded-2xl bg-card p-2 shadow-menu"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <span className="flex h-9 shrink-0 items-center pl-1.5">
          <AiMark size={16} working={busy} />
        </span>
        <textarea
          value={text}
          rows={1}
          maxLength={ASK_MAX}
          disabled={busy}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void send();
            }
          }}
          placeholder={picked ? `Ask Tia to change this ${blockLabel(picked.type).toLowerCase()} block` : "Ask Tia to change the page"}
          aria-label="Ask Tia"
          className="max-h-40 min-h-9 min-w-0 flex-1 resize-none bg-transparent px-1 py-2 text-[13.5px] text-ink outline-none placeholder:text-faint"
        />
        {busy ? <Dots className="h-9 px-2" /> : null}
        <IconButton label="Send" type="submit" disabled={!text.trim() || busy} className="bg-brand text-on-brand hover:bg-brand-hover hover:text-on-brand">
          <Send size={14} />
        </IconButton>
      </form>
    </div>
  );
}

function Editor(props: ViewProps & { page: PageFull; keep: (change: Partial<PageFull>) => void }) {
  const { sb, session, ws, navigate, page, keep } = props;
  const forms = useQuery(formsKey(ws.id), () => fetchForms(sb, ws.id)).data ?? [];
  const meetings = useQuery(meetingsKey(ws.id), () => fetchMeetings(sb, ws.id)).data ?? [];

  const [doc, setDoc] = useState<PageDoc>(() => readDoc(page.doc));
  const [name, setName] = useState(page.name);
  const [slug, setSlug] = useState(page.slug);
  const [status, setStatus] = useState<PageStatus>(page.status);
  const [published, setPublished] = useState(() => (page.published ? JSON.stringify(readDoc(page.published)) : ""));
  const [picked, setPicked] = useState("");
  const [past, setPast] = useState<PageDoc[]>([]);
  const [rev, setRev] = useState(0);
  const [saving, setSaving] = useState<"" | "saving" | "saved">("");
  const [busy, setBusy] = useState<"" | "unpublish" | "tia">("");
  const [place, setPlace] = useState<{ target: Target; target_url: string | null }>({ target: page.target, target_url: page.target_url });
  const [asking, setAsking] = useState(false);
  const [say, setSay] = useState("");

  const docRef = useRef(doc);
  const nameRef = useRef(name);
  const lastField = useRef("");
  const dirty = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inFlight = useRef<Promise<boolean> | null>(null);
  const keepRef = useRef(keep);
  useEffect(() => {
    keepRef.current = keep;
  });

  const run = useCallback(async (): Promise<boolean> => {
    dirty.current = false;
    setSaving("saving");
    try {
      await savePage(session, ws.id, { id: page.id, name: nameRef.current, slug: "", doc: docRef.current });
      setSaving("saved");
      keepRef.current({ name: nameRef.current, doc: docRef.current });
      invalidate("landing_pages");
      return true;
    } catch (e) {
      dirty.current = true;
      setSaving("");
      toast({ text: errorText(e), tone: "error" });
      return false;
    }
  }, [session, ws.id, page.id]);

  /** Save now if anything changed. Saves line up, so each starts after the one before it ends. */
  const saveNow = useCallback(async (): Promise<boolean> => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const before = inFlight.current;
    const next = (async () => {
      if (before) await before;
      return dirty.current ? run() : true;
    })();
    inFlight.current = next;
    const ok = await next;
    if (inFlight.current === next) inFlight.current = null;
    return ok;
  }, [run]);

  const touch = () => {
    dirty.current = true;
    setSaving("");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void saveNow(), SAVE_DELAY_MS);
  };

  useEffect(() => {
    setLeaveGuard(async () => {
      await saveNow();
      return true;
    });
    return () => {
      setLeaveGuard(null);
      if (dirty.current) void saveNow();
    };
  }, [saveNow]);

  /** Change the page. Typing in one field is one undo step; anything else is its own. */
  const apply = (next: PageDoc, field = "") => {
    const before = docRef.current;
    if (!field || field !== lastField.current) setPast((p) => [...p.slice(1 - HISTORY_MAX), before]);
    lastField.current = field;
    docRef.current = next;
    setDoc(next);
    touch();
  };

  const undo = () => {
    const prev = past[past.length - 1];
    if (!prev) return;
    setPast(past.slice(0, -1));
    lastField.current = "";
    docRef.current = prev;
    setDoc(prev);
    setRev((r) => r + 1);
    setSay("");
    if (!prev.blocks.some((b) => b.id === picked)) setPicked("");
    touch();
  };

  const add = (type: BlockType) => {
    const blocks = docRef.current.blocks;
    const at = picked ? blocks.findIndex((b) => b.id === picked) + 1 : blocks.length;
    const b = newBlock(type);
    const form = type === "form" && forms.length === 1 ? { formId: forms[0].id } : {};
    const meeting = type === "booking" && meetings.length === 1 ? { meetingTypeId: meetings[0].id } : {};
    apply({ ...docRef.current, blocks: [...blocks.slice(0, at), { ...b, ...form, ...meeting } as Block, ...blocks.slice(at)] });
    setPicked(b.id);
  };

  const act = (index: number, a: "up" | "down" | "copy" | "delete") => {
    const blocks = docRef.current.blocks;
    if (a === "up" || a === "down") return apply({ ...docRef.current, blocks: moveBlock(blocks, index, a === "up" ? -1 : 1) });
    if (a === "copy") {
      const c = copyBlock(blocks[index]);
      apply({ ...docRef.current, blocks: [...blocks.slice(0, index + 1), c, ...blocks.slice(index + 1)] });
      return setPicked(c.id);
    }
    apply({ ...docRef.current, blocks: blocks.filter((_, i) => i !== index) });
    setPicked("");
  };

  const patch = (bid: string, change: Partial<Block>, field: string) =>
    apply({ ...docRef.current, blocks: docRef.current.blocks.map((b) => (b.id === bid ? ({ ...b, ...change } as Block) : b)) }, `${bid}:${field}`);

  const rename = (v: string) => {
    nameRef.current = v;
    setName(v);
    touch();
  };

  const changeSlug = async (next: string): Promise<string> => {
    try {
      await saveNow();
      const r = await savePage(session, ws.id, { id: page.id, name: nameRef.current, slug: next, doc: docRef.current });
      setSlug(r.slug);
      keep({ slug: r.slug });
      invalidate("landing_pages");
      return "";
    } catch (e) {
      return errorText(e);
    }
  };

  /** Publish asks where the page goes, once its blocks are ready. */
  const publish = () => {
    const problems = checkDoc(docRef.current);
    if (problems.length > 0) {
      if (problems[0].id) setPicked(problems[0].id);
      return toast({ text: problems[0].text, tone: "error" });
    }
    setAsking(true);
  };

  const markLive = (r: Published) => {
    const next = { target: r.target, target_url: r.targetUrl || null };
    setStatus("live");
    setPlace(next);
    keep({ status: "live", published: docRef.current, ...next });
    setPublished(JSON.stringify(docRef.current));
    invalidate("landing_pages");
  };

  const unpublish = async () => {
    const ok = await askConfirm("Unpublish this page?", { body: "Its address stops working until you publish it again.", ok: "Unpublish" });
    if (!ok) return;
    setBusy("unpublish");
    try {
      await publishPage(session, ws.id, page.id, false);
      setStatus("draft");
      keep({ status: "draft" });
      invalidate("landing_pages");
    } catch (e) {
      toast({ text: errorText(e), tone: "error" });
    } finally {
      setBusy("");
    }
  };

  const remove = async () => {
    const ok = await askConfirm(`Delete ${name}?`, { body: "The page and its numbers go away, and its address stops working.", ok: "Delete", danger: true });
    if (!ok) return;
    try {
      if (timer.current) clearTimeout(timer.current);
      dirty.current = false;
      await deletePage(session, ws.id, page.id);
      invalidate("landing_pages");
      invalidate(pageKey(page.id));
      navigate("pages");
    } catch (e) {
      toast({ text: errorText(e), tone: "error" });
    }
  };

  const askTia = async (text: string): Promise<boolean> => {
    setBusy("tia");
    setSay("");
    try {
      const r = await changePage(session, ws.id, text, docRef.current, picked);
      const next = readDoc(r.doc);
      apply(next);
      setRev((v) => v + 1);
      setSay(r.say || "Done.");
      if (!next.blocks.some((b) => b.id === picked)) setPicked("");
      return true;
    } catch (e) {
      toast({ text: errorText(e), tone: "error" });
      return false;
    } finally {
      setBusy("");
    }
  };

  const live = status === "live";
  const changed = live && JSON.stringify(doc) !== published;
  const address = live ? liveAddress({ status: "live", slug, ...place }, appHost()) : publicAddress(slug);
  const pickedBlock = doc.blocks.find((b) => b.id === picked);
  const anchors = anchorsOf(doc);
  const ctx: RenderCtx = {
    mode: "edit",
    team: ws.name,
    year: new Date().getFullYear(),
    form: (b) => <FormStandIn form={forms.find((f) => f.id === b.formId)} />,
    bookingHref: () => "",
  };

  return (
    <Page
      title={name}
      onRename={rename}
      back={{ label: "Landing pages", onClick: () => navigate("pages") }}
      badge={
        <Badge tone={live ? "green" : "gray"} dot>
          {live ? "Live" : "Draft"}
        </Badge>
      }
      flush
      actions={
        <>
          {saving ? <span className="text-[12.5px] text-muted">{saving === "saving" ? "Saving" : "Saved"}</span> : null}
          <span className="flex h-8 min-w-0 items-center gap-0.5 rounded-sm bg-paper-deep pl-3 pr-0.5">
            <span className="min-w-0 max-w-[260px] truncate text-[12.5px] text-muted" title={address}>
              {address.replace("https://", "")}
            </span>
            <CopyButton text={address} label="Copy address" />
            {live ? (
              <a href={address} target="_blank" rel="noopener noreferrer" aria-label="Open the page" title="Open the page" className="inline-flex size-8 shrink-0 items-center justify-center rounded-full text-muted hover:bg-hover hover:text-ink focus-visible:shadow-focus focus-visible:outline-none">
                <ExternalLink size={14} />
              </a>
            ) : null}
          </span>
          <IconButton label="Undo" disabled={past.length === 0} onClick={undo}>
            <Undo size={15} />
          </IconButton>
          {live ? (
            <Button variant="ghost" onClick={() => void unpublish()} busy={busy === "unpublish"}>
              Unpublish
            </Button>
          ) : null}
          {!live || changed ? (
            <Button onClick={publish}>
              {live ? "Publish changes" : "Publish"}
            </Button>
          ) : null}
        </>
      }
    >
      <div className="flex h-full min-h-0 flex-col lg:flex-row">
        <div className="min-h-0 min-w-0 flex-1 overflow-auto" onClick={() => setPicked("")}>
          <div className="mx-auto flex w-full max-w-[920px] min-w-0 flex-col gap-4 px-4 pt-8 pb-4 md:px-8">
            <div className={`min-w-0 rounded-2xl bg-card shadow-rest transition-opacity duration-calm ease-calm ${busy === "tia" ? "opacity-60" : ""}`} aria-busy={busy === "tia"}>
              {doc.blocks.length === 0 ? (
                <p className="px-6 py-16 text-center text-[13.5px] text-muted">Add a block to start.</p>
              ) : (
                doc.blocks.map((b, i) => {
                  const on = b.id === picked;
                  return (
                    <div
                      key={b.id}
                      id={anchorFor(b, anchors)}
                      role="button"
                      tabIndex={0}
                      aria-pressed={on}
                      aria-label={`${blockLabel(b.type)} block`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setPicked(b.id);
                      }}
                      onKeyDown={(e) => {
                        if (e.target !== e.currentTarget) return;
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setPicked(b.id);
                        }
                        if ((e.key === "Delete" || e.key === "Backspace") && on) act(i, "delete");
                      }}
                      className="group relative cursor-pointer outline-none focus-visible:shadow-focus"
                    >
                      <BlockView block={b} ctx={ctx} />
                      <span aria-hidden="true" className={`pointer-events-none absolute inset-0 rounded-[4px] ${on ? "border-2 border-signal" : "border border-transparent group-hover:border-signal-line"}`} />
                      {on ? (
                        <>
                          <span aria-hidden="true" className="pointer-events-none absolute -top-5 left-0 h-[18px] rounded-t-[4px] rounded-br-[4px] bg-signal px-1.5 text-[11px] leading-[18px] font-medium whitespace-nowrap text-white">
                            {blockLabel(b.type)}
                          </span>
                          <BlockBar first={i === 0} last={i === doc.blocks.length - 1} act={(a) => act(i, a)} />
                        </>
                      ) : null}
                    </div>
                  );
                })
              )}
            </div>
            <div onClick={(e) => e.stopPropagation()}>
              <AddBlock onAdd={add} label={pickedBlock ? "Add a block below" : "Add a block"} />
            </div>
            <TiaBar busy={busy === "tia"} picked={pickedBlock} say={say} onAsk={askTia} onUndo={undo} />
          </div>
        </div>
        <aside aria-label={pickedBlock ? "Block settings" : "Page settings"} className="max-h-[45%] min-w-0 shrink-0 overflow-auto border-t border-line bg-card lg:max-h-none lg:w-[320px] lg:border-t-0 lg:border-l">
          {pickedBlock ? (
            <BlockSettings key={`${pickedBlock.id}:${rev}`} block={pickedBlock} patch={(change, field) => patch(pickedBlock.id, change, field)} forms={forms} meetings={meetings} session={session} ws={ws} navigate={navigate} />
          ) : (
            <PageSettings name={name} slug={slug} status={status} visits={page.visits} signups={page.signups} onName={rename} onSlug={changeSlug} onDelete={() => void remove()} />
          )}
        </aside>
      </div>
      {asking ? (
        <PublishDialog
          session={session}
          ws={ws}
          page={{ id: page.id, name, slug, ...place }}
          save={saveNow}
          onSlug={changeSlug}
          onPublished={markLive}
          openSites={(card, connect) => navigate("pages", "sites", [`card=${card}`, connect ? `connect=${connect}` : "", `page=${page.id}`].filter(Boolean).join("&"))}
          onClose={() => setAsking(false)}
        />
      ) : null}
    </Page>
  );
}
