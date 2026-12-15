"use client";

// The writer's page (docs/newsletter-v3-plan.md, The writer): a title, a subtitle and one editable page with a slim
// toolbar (bold, italic, link, headings, quote, lists, line, picture, button, subscribe) and Tia, who rewrites the
// words you select. Saves 800 ms after the last change through email_draft_save, with the draft's revision so a save
// from someone else is never overwritten. Used for posts and for the welcome email.
// v4 (docs/transactional-newsletter-v4-plan.md K1, K2, docs/v4-kb.md): `/` on an empty line or the + opens the block
// menu; cards (widgets, videos, HTML) open their edit box on a click; /snippet adds a saved snippet; ⌘⇧F is Focus mode;
// the word count sits at the bottom right; a paste from Google Docs, Notion or Word is cleaned and its pictures uploaded;
// the sparkle beside the title gives 5 title ideas.

import { useCallback, useEffect, useRef, useState } from "react";
import { newEmailId, newWidget, readEmailDoc, type Block, type EmailDoc } from "@/lib/design/email/doc";
import { widgetDef } from "@/lib/design/email/widgets";
import { escapeAttr, escapeText, safeHref } from "@/lib/design/email/html";
import { blockToPage, carried, docToPage, pageStats, pageToBlocks, pageToDoc, pageWords, snippetChip, type WNode } from "@/lib/newsletters/writerDoc";
import { NL_LABEL } from "@/lib/design/email/newsletterBlocks";
import type { MenuItem } from "@/lib/newsletters/blockMenu";
import { cleanPasteNodes, outsidePictures, PASTE_ATTRS } from "@/lib/newsletters/paste";
import type { RewriteHow } from "@/lib/newsletters/tia";
import { UserError } from "@/lib/errors";
import { AlignLeft, ImageIcon, Link, ListIcon, Minus, Plus, QuoteIcon, Upload } from "../../../Icons";
import { AiMark } from "../../Ai";
import { askText } from "../../Dialogs";
import { Button, errorText, postJson, type ViewProps } from "../../ui";
import { Select } from "../../Select";
import type { WriterAdd } from "./writerAdds";
import { BlockMenu } from "./BlockMenu";
import { CardDialog } from "./CardDialog";
import { SnippetPicker, SubjectIdeas, WordCount, type SnippetRowLite } from "./WriterExtras";

export type SaveState = "saved" | "saving" | "failed" | "conflict" | "sent";
export type Draft = { id: string; name: string; subject: string; preheader: string; doc: EmailDoc; rev: number | null };

const SAVE_DELAY_MS = 800;
const RETRY_MS = 3000;
const WORDS_PER_MINUTE = 230;
const KEEP_ATTRS = new Set(["href", "data-id", "data-kind", "data-level", "data-cite", "data-src", "data-alt", "data-url", "data-width", "data-align", "data-label", "data-full", "data-widget", "data-props", "data-slot", "data-snippet", "data-type", "data-block"]);
const FOCUS_WIDTH = 680;
// "Changed elsewhere" from the database when someone else saved first; any other words don't match.
// https://regex101.com/?regex=Changed%20elsewhere&testString=Changed%20elsewhere
const CONFLICT = /Changed elsewhere/i;
// "This email is not a draft anymore" once it was sent or scheduled; "Saved" doesn't match.
// https://regex101.com/?regex=not%20a%20draft&testString=This%20email%20is%20not%20a%20draft%20anymore
const NOT_DRAFT = /not a draft/i;
// Two or more line breaks between paragraphs: "a\n\nb" matches; "a\nb" doesn't. https://regex101.com/?regex=%5Cn%5Cs*%5Cn&testString=a%0A%0Ab
const PARAGRAPH_BREAK = /\n\s*\n/;
// The image types the upload takes: "image/png" matches; "image/svg+xml" doesn't. https://regex101.com/?regex=%5Eimage%5C%2F(png%7Cjpe%3Fg%7Cgif%7Cwebp)%24&testString=image%2Fpng
const IMAGE_TYPE = /^image\/(png|jpe?g|gif|webp)$/;
// An address that names its own scheme: "mailto:a@b.com" matches; "example.com" doesn't. https://regex101.com/?regex=%5E%5Ba-z%5D%2B%3A&testString=mailto%3Aa%40b.com
const HAS_SCHEME = /^[a-z]+:/i;
// Line breaks typed or pasted into a one-line field: "a\nb" matches; "a b" doesn't. https://regex101.com/?regex=%5Cn&testString=a%0Ab
const NEWLINES = /\n/g;
const FULL_WIDTH = 100;
const DOUBLE_CLICK = 2;
const TOOL_TEXT: Record<string, string> = { B: "font-bold", I: "italic" };

/** A link people typed, as one the email can carry: "example.com" becomes https://example.com. */
const toHref = (typed: string) => safeHref(HAS_SCHEME.test(typed) ? typed : `https://${typed}`);

/** The editable page as WNodes, the shape the doc converter reads. */
export function domNodes(root: Node): WNode[] {
  return Array.from(root.childNodes).flatMap((n): WNode[] => {
    if (n.nodeType === Node.TEXT_NODE) return [{ text: n.textContent ?? "" }];
    if (n.nodeType !== Node.ELEMENT_NODE) return [];
    const el = n as Element;
    const attrs = Object.fromEntries(Array.from(el.attributes).filter((a) => KEEP_ATTRS.has(a.name)).map((a) => [a.name, a.value]));
    return [{ tag: el.tagName.toLowerCase(), attrs, children: domNodes(el) }];
  });
}

/** Pasted HTML as WNodes, keeping the few attributes paste cleanup reads (and never a card's data). */
function pasteNodes(root: Node): WNode[] {
  return Array.from(root.childNodes).flatMap((n): WNode[] => {
    if (n.nodeType === Node.TEXT_NODE) return [{ text: n.textContent ?? "" }];
    if (n.nodeType !== Node.ELEMENT_NODE) return [];
    const el = n as Element;
    const attrs = Object.fromEntries(Array.from(el.attributes).filter((a) => PASTE_ATTRS.has(a.name)).map((a) => [a.name, a.value]));
    return [{ tag: el.tagName.toLowerCase(), attrs, children: pasteNodes(el) }];
  });
}

/** Pasted HTML made into the writer's own parts, so a paste from a doc brings its words and headings, not its styles. */
function cleanPaste(html: string): string {
  const parsed = new DOMParser().parseFromString(html, "text/html");
  const blocks = pageToBlocks(cleanPasteNodes(pasteNodes(parsed.body)), readEmailDoc({}));
  return docToPage(readEmailDoc({ v: 1, sections: [{ id: "paste", columns: [{ id: "col", width: FULL_WIDTH, blocks }] }] }));
}

const paragraphsHtml = (text: string) =>
  text
    .split(PARAGRAPH_BREAK)
    .map((p) => `<p>${escapeText(p.trim()).split("\n").join("<br>")}</p>`)
    .join("");

/** Saves somewhere other than an email draft (a website page, v4 K12): the same fields, its own call. */
export type SaveWith = (now: Omit<Draft, "id" | "rev">) => Promise<{ error: { message: string } | null }>;

function useDraftSave({ sb, ws }: Pick<ViewProps, "sb" | "ws">, draft: Draft, onSent: () => void, saveWith?: SaveWith) {
  const [state, setState] = useState<SaveState>("saved");
  const rev = useRef(draft.rev);
  const timer = useRef(0);
  const flying = useRef<Promise<void> | null>(null);
  const latest = useRef<(() => Omit<Draft, "id" | "rev">) | null>(null);
  const dirty = useRef(false);
  const run = useCallback(async () => {
    window.clearTimeout(timer.current);
    if (!latest.current || !dirty.current) return;
    if (flying.current) {
      await flying.current;
      return run();
    }
    dirty.current = false;
    const now = latest.current();
    setState("saving");
    flying.current = (async () => {
      const r = saveWith ? await saveWith(now) : await sb.rpc("email_draft_save", { p_ws: ws.id, p_id: draft.id, p_name: now.name, p_subject: now.subject, p_preheader: now.preheader, p_doc: now.doc, ...(rev.current !== null ? { p_rev: rev.current } : {}) });
      if (!r.error) {
        if (rev.current !== null) rev.current += 1;
        setState(dirty.current ? "saving" : "saved");
        return;
      }
      if (NOT_DRAFT.test(r.error.message)) {
        setState("sent");
        onSent();
        return;
      }
      if (CONFLICT.test(r.error.message)) return setState("conflict");
      dirty.current = true;
      setState("failed");
      timer.current = window.setTimeout(() => void run(), RETRY_MS);
    })();
    await flying.current;
    flying.current = null;
    if (dirty.current) timer.current = window.setTimeout(() => void run(), SAVE_DELAY_MS);
  }, [sb, ws.id, draft.id, onSent, saveWith]);
  const change = useCallback(
    (read: () => Omit<Draft, "id" | "rev">) => {
      latest.current = read;
      dirty.current = true;
      setState("saving");
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => void run(), SAVE_DELAY_MS);
    },
    [run],
  );
  useEffect(() => {
    const leave = (e: BeforeUnloadEvent) => {
      if (dirty.current || flying.current) e.preventDefault();
    };
    window.addEventListener("beforeunload", leave);
    return () => {
      window.removeEventListener("beforeunload", leave);
      void run();
    };
  }, [run]);
  return { state, change, flush: run };
}

const SAVE_WORDS: Record<SaveState, string> = { saved: "Saved", saving: "Saving", failed: "Not saved, trying again", conflict: "Changed by someone else", sent: "Sent" };

export function SaveNote({ state, words }: { state: SaveState; words: number }) {
  const minutes = Math.max(1, Math.round(words / WORDS_PER_MINUTE));
  return (
    <span className={`text-[12.5px] tabular-nums ${state === "failed" || state === "conflict" ? "text-butter" : "text-muted"}`} aria-live="polite">
      {SAVE_WORDS[state]}, {words.toLocaleString("en-US")} words, {minutes} min read
    </span>
  );
}

type Tool = { label: string; icon?: React.ReactNode; text?: string; run: () => void; on?: () => boolean };

function ToolButton({ t }: { t: Tool }) {
  const on = t.on?.() ?? false;
  return (
    <button
      type="button"
      title={t.label}
      aria-label={t.label}
      aria-pressed={t.on ? on : undefined}
      onMouseDown={(e) => e.preventDefault()}
      onClick={t.run}
      className={`press inline-flex h-8 min-w-8 shrink-0 items-center justify-center rounded-sm px-2 text-[13px] ${on ? "bg-hover text-ink" : "text-body hover:bg-hover hover:text-ink"}`}
    >
      {t.icon ?? <span className={TOOL_TEXT[t.text ?? ""] ?? "font-semibold"}>{t.text}</span>}
    </button>
  );
}

type Suggestion = { range: Range; was: string; text: string } | null;
const HOW_LABEL: { how: RewriteHow; label: string }[] = [
  { how: "shorter", label: "Shorter" },
  { how: "clearer", label: "Clearer" },
  { how: "friendlier", label: "Friendlier" },
  { how: "fix", label: "Fix spelling" },
  { how: "ask", label: "Ask Tia" },
];

/** Where the caret is, for the block menu: its own box, or its paragraph's when the line is empty. */
function caretPoint(r: Range | null): { x: number; y: number } {
  const box = r?.getBoundingClientRect();
  if (box && (box.width || box.height)) return { x: box.left, y: box.bottom };
  const host = r?.startContainer instanceof Element ? r.startContainer : r?.startContainer.parentElement;
  const b = host?.getBoundingClientRect();
  return b ? { x: b.left, y: b.bottom } : { x: 0, y: 0 };
}

/** The top-level part of the page the caret is in. */
function topPart(root: HTMLElement | null, r: Range | null): HTMLElement | null {
  const at = r?.startContainer ?? null;
  if (!root || !at || !root.contains(at)) return null;
  return Array.from(root.children).find((c): c is HTMLElement => c instanceof HTMLElement && c.contains(at)) ?? null;
}
const emptyLine = (el: HTMLElement | null) => !!el && !el.dataset.kind && !(el.textContent ?? "").trim() && !el.querySelector("img,hr,[data-kind],[data-snippet]");

export function PostEditor(props: Pick<ViewProps, "sb" | "ws" | "session"> & Partial<Pick<ViewProps, "role" | "navigate">> & {
  /** The newsletter, for Tia's title ideas (none without it). */
  topicId?: string;
  /** "Make A/B test" in the title ideas hands 2 to 5 titles here (K4's A/B row); hidden when not given. */
  onAbTest?: (titles: string[]) => void;
  draft: Draft;
  subscribeUrl?: string;
  titleLabel?: string;
  subtitleLabel?: string;
  onSent: () => void;
  onState?: (s: SaveState, words: number) => void;
  /** Hands the parent a way to save now, before it moves on. */
  onReady?: (flush: () => Promise<void>) => void;
  /** The draft opened with words not saved yet (a Tia idea's title): save them. */
  dirtyOnOpen?: boolean;
  /** Save through this in place of the email draft (a website page). */
  saveWith?: SaveWith;
  /** The newsletter's own blocks for the Add menu (writerAdds.ts), read when it opens. */
  adds?: () => Promise<WriterAdd[]>;
}) {
  const { draft, session, ws } = props;
  const page = useRef<HTMLDivElement>(null);
  const [subject, setSubject] = useState(draft.subject);
  const [preheader, setPreheader] = useState(draft.preheader);
  const [words, setWords] = useState(0);
  const [empty, setEmpty] = useState(true);
  const [, setTick] = useState(0);
  const [tia, setTia] = useState<{ busy: boolean; error: string }>({ busy: false, error: "" });
  const [suggestion, setSuggestion] = useState<Suggestion>(null);
  const [picking, setPicking] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const saver = useDraftSave(props, draft, props.onSent, props.saveWith);
  const [menu, setMenu] = useState<{ at: { x: number; y: number }; range: Range | null } | null>(null);
  const [card, setCard] = useState<{ block: Block; range: Range | null } | null>(null);
  // The card being edited in its dialog (none for a new one).
  const cardEl = useRef<HTMLElement | null>(null);
  const [snippets, setSnippets] = useState<SnippetRowLite[] | null>(null);
  const [picker, setPicker] = useState<Range | null | false>(false);
  const [focus, setFocus] = useState(false);
  const [stats, setStats] = useState({ characters: 0, words: 0, paragraphs: 0 });
  const [plusTop, setPlusTop] = useState<number | null>(null);
  const owner = props.role === "owner";
  const fields = useRef({ subject, preheader });
  fields.current = { subject, preheader };
  const { onState, onReady } = props;

  useEffect(() => onState?.(saver.state, words), [onState, saver.state, words]);
  useEffect(() => onReady?.(saver.flush), [onReady, saver.flush]);

  const measure = () => {
    const nodes = page.current ? domNodes(page.current) : [];
    setStats(pageStats(nodes));
    setWords(pageWords(nodes) + (fields.current.subject.trim() ? fields.current.subject.trim().split(" ").length : 0));
    setEmpty(!page.current?.textContent?.trim() && !page.current?.querySelector("figure,[data-kind],hr"));
  };

  useEffect(() => {
    if (!page.current) return;
    page.current.innerHTML = docToPage(draft.doc);
    document.execCommand("defaultParagraphSeparator", false, "p");
    if (props.dirtyOnOpen) changed();
    else measure();
    // The draft's page is set once, when it opens; React leaves the editable page alone after that.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft.id]);

  const changed = () => {
    measure();
    saver.change(() => {
      const nodes = page.current ? domNodes(page.current) : [];
      const s = fields.current.subject.trim();
      const doc = pageToDoc(nodes, draft.doc, fields.current.preheader.trim(), { allowHtml: owner });
      return { name: s || draft.name, subject: s, preheader: fields.current.preheader.trim(), doc };
    });
  };

  const exec = (cmd: string, value?: string) => {
    page.current?.focus();
    document.execCommand(cmd, false, value);
    changed();
    setTick((t) => t + 1);
  };
  const blockIs = (tag: string) => {
    if (typeof document === "undefined") return false;
    const v = String(document.queryCommandValue("formatBlock") || "").toLowerCase();
    return v === tag;
  };
  const toggleBlock = (tag: string) => exec("formatBlock", blockIs(tag) ? "p" : tag);
  const insert = (html: string) => exec("insertHTML", html);

  const saveRange = () => {
    const sel = window.getSelection();
    return sel && sel.rangeCount && page.current?.contains(sel.anchorNode) ? sel.getRangeAt(0).cloneRange() : null;
  };
  const restore = (r: Range | null) => {
    if (!r) return;
    page.current?.focus();
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(r);
  };

  const addLink = async () => {
    const r = saveRange();
    const url = (await askText("Link to", { placeholder: "https://", ok: "Add link" }))?.trim();
    if (!url) return;
    const href = toHref(url);
    if (!href) return setTia({ busy: false, error: "Use a web address, like https://example.com." });
    restore(r);
    if (r && !r.collapsed) exec("createLink", href);
    else insert(`<a href="${escapeAttr(href)}">${escapeText(url)}</a>`);
  };
  const addButton = async (label?: string, url?: string) => {
    const r = saveRange();
    const words = label ?? (await askText("Button words", { placeholder: "Read more", ok: "Next" }))?.trim();
    if (!words) return;
    const to = url ?? (await askText("Button link", { placeholder: "https://", ok: "Add button" }))?.trim();
    const href = to ? toHref(to) : null;
    if (!href) return;
    restore(r);
    insert(`<div contenteditable="false" data-kind="button" data-label="${escapeAttr(words)}" data-url="${escapeAttr(href)}" data-align="left"><span>${escapeText(words)}</span></div><p><br></p>`);
  };
  const addImage = (src: string) => insert(`<figure contenteditable="false" data-kind="image" data-src="${escapeAttr(src)}" data-alt="" data-align="center"><img src="${escapeAttr(src)}" alt=""></figure><p><br></p>`);
  const [addMenu, setAddMenu] = useState<WriterAdd[] | null>(null);
  const addRange = useRef<Range | null>(null);
  const { adds } = props;
  const openAdds = async () => {
    if (!adds) return;
    addRange.current = saveRange();
    try {
      setAddMenu(await adds());
    } catch (e) {
      setTia({ busy: false, error: errorText(e) });
    }
  };
  const addBlock = (value: string) => {
    const pick = addMenu?.find((a) => a.value === value);
    setAddMenu(null);
    const b = pick?.make();
    if (!b) return;
    restore(addRange.current);
    if (b.type === "button") insert(`<div contenteditable="false" data-kind="button" data-label="${escapeAttr(b.label)}" data-url="${escapeAttr(b.url)}" data-align="left"><span>${escapeText(b.label)}</span></div><p><br></p>`);
    else insert(`${carried(b, b.type === "newsletter" ? NL_LABEL[b.kind] : "Product", "title" in b ? b.title : undefined)}<p><br></p>`);
  };
  const pickedRange = useRef<Range | null>(null);
  const upload = async (file: File | undefined) => {
    if (!file) return;
    if (!IMAGE_TYPE.test(file.type)) return setTia({ busy: false, error: "Use a PNG, JPEG, GIF or WebP image." });
    setPicking(true);
    try {
      const body = new FormData();
      body.append("workspaceId", ws.id);
      body.append("file", file, file.name);
      const res = await fetch("/api/assets", { method: "POST", headers: { Authorization: `Bearer ${session.access_token}` }, body });
      const out = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!res.ok || !out.url) throw new UserError(out.error ?? "The picture didn't upload. Try again.");
      restore(pickedRange.current);
      addImage(out.url);
    } catch (e) {
      setTia({ busy: false, error: errorText(e) });
    } finally {
      setPicking(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  };

  const rewrite = async (how: RewriteHow) => {
    const r = saveRange();
    const was = r?.toString().trim() ?? "";
    if (!r || !was) return setTia({ busy: false, error: "Select the words Tia should rewrite." });
    const note = how === "ask" ? (await askText("What should Tia change?", { placeholder: "Make it punchier", ok: "Rewrite" }))?.trim() : "";
    if (how === "ask" && !note) return;
    setTia({ busy: true, error: "" });
    try {
      const out = await postJson<{ text: string }>(session, "/api/newsletters/rewrite", { workspaceId: ws.id, text: was, how, note });
      setSuggestion({ range: r, was, text: out.text });
      setTia({ busy: false, error: "" });
    } catch (e) {
      setTia({ busy: false, error: errorText(e) });
    }
  };
  const accept = () => {
    if (!suggestion) return;
    restore(suggestion.range);
    if (PARAGRAPH_BREAK.test(suggestion.text)) insert(paragraphsHtml(suggestion.text));
    else exec("insertText", suggestion.text);
    setSuggestion(null);
  };

  const onClickPage = async (e: React.MouseEvent) => {
    const target = e.target as HTMLElement;
    const cardEl = target.closest<HTMLElement>("[data-kind=widget],[data-kind=block]");
    if (cardEl && !target.closest("[data-slot]")) return openCard(cardEl);
    const card = target.closest<HTMLElement>("[data-kind=button]");
    if (!card || e.detail < DOUBLE_CLICK) return;
    const label = (await askText("Button words", { initial: card.dataset.label ?? "", ok: "Next" }))?.trim();
    if (!label) return;
    const to = (await askText("Button link", { initial: card.dataset.url ?? "", ok: "Save" }))?.trim();
    const href = to ? toHref(to) : null;
    if (!href) return;
    card.dataset.label = label;
    card.dataset.url = href;
    card.innerHTML = `<span>${escapeText(label)}</span>`;
    changed();
  };

  // Snippets: loaded once, for the picker and the chips' names.
  const loadSnippets = useCallback(async () => {
    const r = await props.sb.rpc("snippet_list", { p_ws: ws.id });
    const list = (r.error ? [] : (r.data as SnippetRowLite[])) ?? [];
    setSnippets(list);
    return list;
  }, [props.sb, ws.id]);
  // The workspace's snippets, and each chip on the page named as the snippet is now.
  useEffect(() => {
    let live = true;
    const name = async () => {
      const r = await props.sb.rpc("snippet_list", { p_ws: ws.id });
      const list = (r.error ? [] : (r.data as SnippetRowLite[])) ?? [];
      if (!live) return;
      setSnippets(list);
      const names = new Map(list.map((x) => [x.id, x.name]));
      page.current?.querySelectorAll<HTMLElement>("[data-snippet]").forEach((chip) => {
        const found = names.get(chip.dataset.snippet ?? "");
        if (found) chip.textContent = found;
      });
    };
    void name();
    return () => {
      live = false;
    };
  }, [props.sb, ws.id, draft.id]);

  // Focus mode: ⌘⇧F (Ctrl+Shift+F) turns it on and off, Esc leaves it.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === "f") {
        e.preventDefault();
        setFocus((f) => !f);
      } else if (e.key === "Escape" && focus && !menu && !card && picker === false) setFocus(false);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [focus, menu, card, picker]);

  const placePlus = () => {
    const part = topPart(page.current, saveRange());
    setPlusTop(part && emptyLine(part) && page.current ? part.offsetTop : null);
  };
  const openMenu = (r: Range | null) => setMenu({ at: caretPoint(r), range: r });

  const insertCard = (b: Block, r: Range | null) => {
    restore(r);
    insert(`${blockToPage(b)}<p><br></p>`);
  };
  const newCard = (b: Block, r: Range | null) => {
    const def = b.type === "widget" ? widgetDef(b.kind) : null;
    if (b.type === "widget" && !def?.fields.length) return insertCard(b, r);
    cardEl.current = null;
    setCard({ block: b, range: r });
  };
  const ACTIONS: Record<MenuItem["action"]["kind"], (a: MenuItem["action"], r: Range | null) => void> = {
    format: (a, r) => {
      restore(r);
      if (a.kind === "format") exec("formatBlock", a.tag);
    },
    list: (a, r) => {
      restore(r);
      if (a.kind === "list") exec(a.ordered ? "insertOrderedList" : "insertUnorderedList");
    },
    insert: (a, r) => {
      if (a.kind !== "insert") return;
      const runs: Record<typeof a.what, () => void> = {
        line: () => {
          restore(r);
          insert("<hr><p><br></p>");
        },
        picture: () => {
          pickedRange.current = r;
          fileInput.current?.click();
        },
        button: () => {
          restore(r);
          void addButton();
        },
        video: () => newCard({ id: newEmailId(), type: "video", url: "", thumb: "", alt: "" }, r),
        html: () => newCard({ id: newEmailId(), type: "html", html: "" }, r),
      };
      runs[a.what]();
    },
    widget: (a, r) => {
      if (a.kind === "widget") newCard(newWidget(a.widget), r);
    },
    snippet: (_a, r) => {
      setPicker(r);
      void loadSnippets();
    },
  };
  const pick = (item: MenuItem) => {
    const r = menu?.range ?? null;
    setMenu(null);
    ACTIONS[item.action.kind](item.action, r);
  };
  const pickSnippet = (x: SnippetRowLite) => {
    const r = picker || null;
    setPicker(false);
    if (x.kind === "block") return insertCard({ id: newEmailId(), type: "widget", kind: "snippet", props: { snippetId: x.id, name: x.name } }, r);
    restore(r);
    insert(`${snippetChip(x.id, x.name)}&nbsp;`);
  };
  const saveCard = (b: Block) => {
    const c = card;
    const el = cardEl.current;
    setCard(null);
    cardEl.current = null;
    if (!c) return;
    if (!el) return insertCard(b, c.range);
    el.outerHTML = blockToPage(b);
    changed();
  };
  const openCard = (el: HTMLElement) => {
    const wrap = document.createElement("div");
    wrap.appendChild(el.cloneNode(true));
    const b = pageToBlocks(domNodes(wrap), draft.doc, { allowHtml: true })[0];
    if (!b) return;
    if (b.type === "widget" && !widgetDef(b.kind)?.fields.length) return;
    cardEl.current = el;
    setCard({ block: b, range: null });
  };

  // Pictures pasted from Google Docs, Notion or Word: each one from outside Claritia's storage is uploaded and swapped.
  const uploadPasted = async () => {
    const root = page.current;
    if (!root) return;
    const storage = props.sb.storage.from("assets").getPublicUrl("").data.publicUrl;
    const figures = Array.from(root.querySelectorAll<HTMLElement>("figure[data-kind=image]"));
    const outside = outsidePictures(figures.map((f) => f.dataset.src ?? ""), storage);
    if (!outside.length) return;
    setPicking(true);
    const one = async (src: string) => {
      const body = new FormData();
      body.append("workspaceId", ws.id);
      if (src.startsWith("data:")) body.append("file", await (await fetch(src)).blob(), "pasted");
      else body.append("url", src);
      const res = await fetch("/api/assets", { method: "POST", headers: { Authorization: `Bearer ${session.access_token}` }, body });
      const out = (await res.json().catch(() => ({}))) as { url?: string };
      const swap = (f: HTMLElement) => {
        if (out.url) {
          f.dataset.src = out.url;
          f.querySelector("img")?.setAttribute("src", out.url);
        } else if (src.startsWith("data:")) f.remove();
      };
      figures.filter((f) => f.dataset.src === src).forEach(swap);
    };
    await Promise.all(outside.map((src) => one(src).catch(() => undefined)));
    setPicking(false);
    changed();
  };

  const onPageKey = (e: React.KeyboardEvent) => {
    if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
    const r = saveRange();
    if (!emptyLine(topPart(page.current, r)) && !(page.current && !page.current.textContent?.trim() && !page.current.querySelector("[data-kind]"))) return;
    e.preventDefault();
    openMenu(r);
  };

  const tools: (Tool | "|")[] = [
    { label: "Add a block", icon: <Plus size={15} />, run: () => openMenu(saveRange()) },
    "|",
    { label: "Bold", text: "B", run: () => exec("bold"), on: () => typeof document !== "undefined" && document.queryCommandState("bold") },
    { label: "Italic", text: "I", run: () => exec("italic"), on: () => typeof document !== "undefined" && document.queryCommandState("italic") },
    { label: "Link", icon: <Link size={15} />, run: () => void addLink() },
    "|",
    { label: "Heading", text: "H2", run: () => toggleBlock("h2"), on: () => blockIs("h2") },
    { label: "Small heading", text: "H3", run: () => toggleBlock("h3"), on: () => blockIs("h3") },
    { label: "Quote", icon: <QuoteIcon size={15} />, run: () => toggleBlock("blockquote"), on: () => blockIs("blockquote") },
    { label: "Bulleted list", icon: <ListIcon size={15} />, run: () => exec("insertUnorderedList") },
    { label: "Numbered list", icon: <AlignLeft size={15} />, run: () => exec("insertOrderedList") },
    { label: "Line", icon: <Minus size={15} />, run: () => insert('<hr><p><br></p>') },
    "|",
    {
      label: "Picture",
      icon: <ImageIcon size={15} />,
      run: () => {
        pickedRange.current = saveRange();
        fileInput.current?.click();
      },
    },
    { label: "Button", text: "Button", run: () => void addButton() },
    ...(props.subscribeUrl ? [{ label: "Subscribe button", text: "Subscribe", run: () => void addButton("Subscribe", props.subscribeUrl) }] : []),
    ...(adds ? [{ label: "Add", text: "Add", run: () => void openAdds() }] : []),
  ];

  return (
    <div className={focus ? "fixed inset-0 z-[70] overflow-y-auto bg-card px-5 pt-16" : "contents"}>
    <div className={`mx-auto flex w-full flex-col gap-2 ${focus ? "max-w-[680px]" : "max-w-[720px]"}`}>
      {focus ? (
        <Button variant="plain" size="sm" className="fixed top-4 right-4" onClick={() => setFocus(false)}>
          Leave focus
        </Button>
      ) : null}
      <div className="flex min-w-0 items-start gap-2">
      <textarea
        aria-label={props.titleLabel ?? "Title"}
        placeholder={props.titleLabel ?? "Title"}
        rows={1}
        value={subject}
        maxLength={300}
        onChange={(e) => {
          setSubject(e.target.value.replace(NEWLINES, " "));
          fields.current.subject = e.target.value;
          changed();
        }}
        onInput={(e) => {
          const t = e.currentTarget;
          t.style.height = "auto";
          t.style.height = `${t.scrollHeight}px`;
        }}
        className="w-full min-w-0 resize-none overflow-hidden bg-transparent text-[32px] leading-tight font-semibold tracking-[-0.025em] text-ink outline-none placeholder:text-faint"
      />
      {props.topicId ? (
        <SubjectIdeas
          session={session}
          topicId={props.topicId}
          title={subject}
          readWords={() => page.current?.innerText ?? ""}
          onUse={(t) => {
            setSubject(t);
            fields.current.subject = t;
            changed();
          }}
          onAbTest={props.onAbTest}
        />
      ) : null}
      </div>
      <textarea
        aria-label={props.subtitleLabel ?? "Subtitle"}
        placeholder={props.subtitleLabel ?? "Add a subtitle"}
        rows={1}
        value={preheader}
        maxLength={200}
        onChange={(e) => {
          setPreheader(e.target.value.replace(NEWLINES, " "));
          fields.current.preheader = e.target.value;
          changed();
        }}
        className="w-full resize-none overflow-hidden bg-transparent text-[18px] leading-snug text-muted outline-none placeholder:text-faint"
      />
      <div role="toolbar" aria-label="Formatting" hidden={focus} className="sticky top-0 z-10 -mx-2 mt-2 flex flex-wrap items-center gap-0.5 rounded-sm bg-card px-2 py-1 shadow-chip">
        {tools.map((t, i) => (t === "|" ? <span key={i} aria-hidden="true" className="mx-1 h-4 w-px bg-line" /> : <ToolButton key={t.label} t={t} />))}
        {addMenu ? (
          <Select<string> value="" options={addMenu.map((a) => ({ value: a.value, label: a.label }))} onChange={addBlock} ariaLabel="Add" placeholder="Add" autoOpen onClose={() => setAddMenu(null)} className="h-8 w-[180px]" />
        ) : null}
        <span aria-hidden="true" className="mx-1 h-4 w-px bg-line" />
        <span className="flex flex-wrap items-center gap-0.5">
          <span className="flex items-center px-1.5" title="Tia rewrites the words you select">
            <AiMark size={14} working={tia.busy} />
          </span>
          {HOW_LABEL.map((h) => (
            <button
              key={h.how}
              type="button"
              disabled={tia.busy}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => void rewrite(h.how)}
              className="press inline-flex h-8 shrink-0 items-center rounded-sm px-2.5 text-[12.5px] text-lilac hover:bg-lilac-wash disabled:opacity-50"
            >
              {h.label}
            </button>
          ))}
        </span>
      </div>
      {picking ? (
        <p className="flex items-center gap-2 text-[12.5px] text-muted">
          <Upload size={13} /> Uploading the picture
        </p>
      ) : null}
      {tia.error ? (
        <p role="alert" className="flex flex-wrap items-center gap-2 text-[13px] text-butter">
          {tia.error}
          <Button variant="plain" size="sm" onClick={() => setTia({ busy: false, error: "" })}>
            Close
          </Button>
        </p>
      ) : null}
      {suggestion ? (
        <section aria-label="Tia's version" className="flex flex-col gap-3 rounded-xl bg-card p-4 shadow-pop">
          <p className="flex items-center gap-1.5 text-[12px] font-medium text-lilac">
            <AiMark size={13} /> Tia&apos;s version
          </p>
          <p className="text-[15px] leading-relaxed break-words whitespace-pre-wrap text-ink">{suggestion.text}</p>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" onClick={accept}>
              Replace
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setSuggestion(null)}>
              Keep mine
            </Button>
          </div>
        </section>
      ) : null}
      <div className="relative mt-2">
        {plusTop !== null && !focus ? (
          <button
            type="button"
            aria-label="Add a block"
            title="Add a block"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => openMenu(saveRange())}
            style={{ top: plusTop }}
            className="press absolute -left-10 hidden size-7 items-center justify-center rounded-sm text-faint hover:bg-hover hover:text-ink md:inline-flex"
          >
            <Plus size={15} />
          </button>
        ) : null}
        {empty ? <p className="pointer-events-none absolute top-0 left-0 text-[17px] text-faint">Start writing, or type / for blocks</p> : null}
        <div
          ref={page}
          contentEditable
          suppressContentEditableWarning
          role="textbox"
          aria-multiline="true"
          aria-label="Post"
          onInput={changed}
          onKeyDown={onPageKey}
          onKeyUp={() => {
            setTick((t) => t + 1);
            placePlus();
          }}
          onMouseUp={() => {
            setTick((t) => t + 1);
            placePlus();
          }}
          onClick={(e) => void onClickPage(e)}
          onPaste={(e) => {
            const html = e.clipboardData.getData("text/html");
            const text = e.clipboardData.getData("text/plain");
            e.preventDefault();
            if (html) {
              insert(cleanPaste(html));
              void uploadPasted();
            }
            else if (text) insert(paragraphsHtml(text));
          }}
          className={[
            "min-h-[50vh] pb-24 text-[17px] leading-[1.7] text-ink outline-none",
            "[&_p]:my-4 [&_a]:text-ink [&_a]:underline [&_a]:decoration-line-strong [&_a]:underline-offset-2",
            "[&_h2]:mt-8 [&_h2]:mb-3 [&_h2]:text-[24px] [&_h2]:leading-snug [&_h2]:font-semibold [&_h2]:tracking-[-0.02em]",
            "[&_h3]:mt-6 [&_h3]:mb-2 [&_h3]:text-[19px] [&_h3]:font-semibold",
            "[&_blockquote]:my-5 [&_blockquote]:pl-5 [&_blockquote]:text-body [&_blockquote]:italic [&_blockquote]:shadow-[inset_3px_0_0_var(--color-line-strong)]",
            "[&_ul]:my-4 [&_ul]:list-disc [&_ul]:pl-6 [&_ol]:my-4 [&_ol]:list-decimal [&_ol]:pl-6 [&_li]:my-1",
            "[&_hr]:my-8 [&_hr]:border-0 [&_hr]:h-px [&_hr]:bg-line",
            "[&_figure]:my-6 [&_figure_img]:mx-auto [&_figure_img]:max-w-full [&_figure_img]:rounded-lg",
            "[&_[data-kind=button]]:my-5 [&_[data-kind=button]]:flex [&_[data-kind=button]]:cursor-pointer [&_[data-kind=button]_span]:rounded-full [&_[data-kind=button]_span]:bg-brand [&_[data-kind=button]_span]:px-5 [&_[data-kind=button]_span]:py-2.5 [&_[data-kind=button]_span]:text-[15px] [&_[data-kind=button]_span]:font-medium [&_[data-kind=button]_span]:text-on-brand",
            "[&_[data-kind=widget]]:my-5 [&_[data-kind=widget]]:cursor-pointer [&_[data-kind=widget]]:rounded-lg [&_[data-kind=widget]]:bg-paper [&_[data-kind=widget]]:p-4 [&_[data-kind=widget]]:shadow-rest [&_[data-kind=block]]:my-5 [&_[data-kind=block]]:cursor-pointer [&_[data-kind=block]]:rounded-lg [&_[data-kind=block]]:bg-paper [&_[data-kind=block]]:p-4 [&_[data-kind=block]]:shadow-rest",
            "[&_.w-label]:mb-2 [&_.w-label]:block [&_.w-label]:text-[11.5px] [&_.w-label]:font-medium [&_.w-label]:text-faint [&_.w-muted]:text-muted [&_.w-q]:font-semibold [&_.w-btn]:mt-2 [&_.w-btn]:block [&_.w-btn]:rounded-sm [&_.w-btn]:bg-card [&_.w-btn]:px-3 [&_.w-btn]:py-2 [&_.w-btn]:text-[15px] [&_.w-btn]:shadow-outline",
            "[&_.w-cols]:grid [&_.w-cols]:grid-cols-1 [&_.w-cols]:gap-4 sm:[&_.w-cols]:grid-flow-col sm:[&_.w-cols]:auto-cols-fr [&_.w-cols_img]:rounded-md [&_.w-count]:text-center [&_.w-count_b]:block [&_.w-count_b]:text-[28px] [&_.w-count_b]:tabular-nums [&_.w-rule]:mb-2 [&_.w-rule]:text-[12.5px] [&_.w-rule]:text-muted",
            "[&_.w-snip]:rounded-md [&_.w-snip]:border [&_.w-snip]:border-dashed [&_.w-snip]:border-line-strong [&_.w-snip]:px-3 [&_.w-snip]:py-2 [&_.w-snip]:text-[14px] [&_.w-video]:relative [&_.w-video]:block [&_.w-video_img]:w-full [&_.w-video_img]:rounded-md [&_.w-video_i]:absolute [&_.w-video_i]:top-1/2 [&_.w-video_i]:left-1/2 [&_.w-video_i]:size-12 [&_.w-video_i]:-translate-x-1/2 [&_.w-video_i]:-translate-y-1/2 [&_.w-video_i]:rounded-full [&_.w-video_i]:bg-ink/70 [&_.w-card_img]:mt-2 [&_.w-card_img]:max-w-full [&_.w-card_img]:rounded-md",
            "[&_[data-slot]]:outline-none [&_[data-slot]]:cursor-text [&_[data-snippet]]:rounded-sm [&_[data-snippet]]:bg-lilac-wash [&_[data-snippet]]:px-1.5 [&_[data-snippet]]:py-0.5 [&_[data-snippet]]:text-[15px] [&_[data-snippet]]:text-lilac [&_[data-snippet]]:outline-dashed [&_[data-snippet]]:outline-1 [&_[data-snippet]]:outline-lilac/40",
            "[&_[data-kind=locked]]:my-5 [&_[data-kind=locked]]:rounded-lg [&_[data-kind=locked]]:bg-paper-deep [&_[data-kind=locked]]:px-4 [&_[data-kind=locked]]:py-3 [&_[data-kind=locked]]:text-[13px] [&_[data-kind=locked]]:text-muted",
          ].join(" ")}
        />
      </div>
      <input ref={fileInput} type="file" accept="image/png,image/jpeg,image/gif,image/webp" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => void upload(e.target.files?.[0])} />
      <WordCount stats={stats} />
      {menu ? (
        <BlockMenu
          at={menu.at}
          owner={owner}
          onPick={pick}
          onClose={() => {
            const r = menu.range;
            setMenu(null);
            restore(r);
          }}
        />
      ) : null}
      {card ? (
        <CardDialog
          block={card.block}
          allowHtml={owner}
          snippets={(snippets ?? []).filter((x) => !x.archived_at)}
          onSave={saveCard}
          onClose={() => setCard(null)}
        />
      ) : null}
      {picker !== false ? (
        <SnippetPicker
          snippets={snippets}
          onPick={pickSnippet}
          onManage={() => props.navigate?.("emails", "brand/snippets")}
          onClose={() => setPicker(false)}
        />
      ) : null}
    </div>
    </div>
  );
}
