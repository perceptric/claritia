"use client";

// The page editor (docs/campaigns-notion-plan.md N4) for a campaign's brief, its docs and a task's description: blocks,
// `/` for blocks and cards, `@` for people and Tia, a grip on each block, and a save 600ms after typing stops and on
// blur. It keeps no data: it loads `value` when `docKey` changes (or it does, with `follow`) and hands back changes through `onSave`.

import { Placeholder } from "@tiptap/extension-placeholder";
import { TaskItem } from "@tiptap/extension-task-item";
import { TaskList } from "@tiptap/extension-task-list";
import { EditorContent, useEditor, type Editor, type JSONContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { useEffect, useRef, useState } from "react";
import { docText } from "@/lib/campaigns/doc";
import type { DocJson } from "@/lib/campaigns/shape";
import { sameJson } from "@/lib/sameJson";
import { BlockHandle } from "./BlockHandle";
import { CampaignCard } from "./CampaignCard";
import { makeBridge, type SuggestOpen } from "./menu";
import { MentionMenu, mentions } from "./Mentions";
import { slashCommand, SlashMenu } from "./SlashMenu";
import type { DocEditorProps } from "./types";

/** Wait after the last change before saving, in ms. */
export const SAVE_DELAY = 600;
export const DEFAULT_PLACEHOLDER = "Type / for blocks, @ for team members";
const H2 = 2;
const H3 = 3;
const EMPTY: DocJson = { type: "doc", content: [{ type: "paragraph" }] };

/** The saved JSON when it looks like a page; an empty page otherwise. */
function contentOf(value: DocJson | null): JSONContent {
  return (value && value.type === "doc" && Array.isArray(value.content) && value.content.length ? value : EMPTY) as JSONContent;
}

/** Load a page without it counting as a change; content the schema can't read leaves the page empty. */
function load(editor: Editor, value: DocJson | null) {
  try {
    editor.commands.setContent(contentOf(value), { emitUpdate: false });
  } catch {
    editor.commands.setContent(EMPTY as JSONContent, { emitUpdate: false });
  }
}

/** A box for the latest props, read by the editor's callbacks (the editor is made once). */
function latest<T>(first: T) {
  const held = { now: first };
  return {
    get: () => held.now,
    set: (next: T) => {
      held.now = next;
    },
  };
}

type Pending = { timer: ReturnType<typeof setTimeout>; editor: Editor; save: DocEditorProps["onSave"] };

export function DocEditor({ value, docKey, onSave, people, placeholder, cards, onOpenCard, onMakeTask, follow = false, readOnly = false, compact = false }: DocEditorProps) {
  const [slash, setSlash] = useState<SuggestOpen | null>(null);
  const [mention, setMention] = useState<SuggestOpen | null>(null);
  const [slashBridge] = useState(() => makeBridge(setSlash));
  const [mentionBridge] = useState(() => makeBridge(setMention));
  const [wrap, setWrap] = useState<HTMLDivElement | null>(null);
  const [live] = useState(() => latest({ value, onSave, onOpenCard, placeholder }));
  useEffect(() => live.set({ value, onSave, onOpenCard, placeholder }));
  const pending = useRef<Pending | null>(null);
  /** The copy the page shows, before what's typed and not handed back yet. */
  const shown = useRef(value);

  /** Save now what's waiting, with the save of the page it was typed in. */
  const flush = () => {
    const p = pending.current;
    if (!p) return;
    clearTimeout(p.timer);
    pending.current = null;
    const json = p.editor.getJSON() as DocJson;
    const base = shown.current;
    shown.current = json;
    void p.save(json, docText(json), base);
  };
  const flushRef = useRef(flush);
  useEffect(() => {
    flushRef.current = flush;
  });

  const editor = useEditor(
    {
      immediatelyRender: false,
      editable: !readOnly,
      content: contentOf(value),
      enableContentCheck: true,
      // Content the schema can't read leaves the page empty rather than breaking it.
      onContentError: () => {},
      extensions: [
        StarterKit.configure({
          heading: { levels: [1, H2, H3] },
          link: { openOnClick: readOnly, autolink: true, defaultProtocol: "https", HTMLAttributes: { rel: "noopener noreferrer nofollow", target: "_blank" } },
          dropcursor: { class: "doc-drop", color: false },
        }),
        TaskList,
        TaskItem.configure({ nested: true }),
        Placeholder.configure({
          placeholder: ({ node }) => (node.type.name === "heading" ? `Heading ${node.attrs.level}` : (live.get().placeholder ?? DEFAULT_PLACEHOLDER)),
        }),
        CampaignCard.configure({ onOpen: (kind, id) => live.get().onOpenCard?.(kind, id) }),
        mentions(mentionBridge),
        slashCommand(slashBridge),
      ],
      editorProps: { attributes: { class: "doc-prose", "aria-label": "Page" } },
      onUpdate: ({ editor: ed }) => {
        if (pending.current) clearTimeout(pending.current.timer);
        pending.current = { timer: setTimeout(() => flushRef.current(), SAVE_DELAY), editor: ed, save: live.get().onSave };
      },
      onBlur: () => flushRef.current(),
    },
    [],
  );

  // A new page: save what's waiting on the old one, then load the new one.
  const loaded = useRef(docKey);
  useEffect(() => {
    if (!editor || loaded.current === docKey) return;
    loaded.current = docKey;
    flushRef.current();
    shown.current = live.get().value;
    load(editor, shown.current);
  }, [editor, docKey, live]);

  useEffect(() => {
    if (!editor || !follow || pending.current || sameJson(value, shown.current)) return;
    shown.current = value;
    load(editor, value);
  }, [editor, follow, value]);

  useEffect(() => {
    if (editor && editor.isEditable === readOnly) editor.setEditable(!readOnly, false);
  }, [editor, readOnly]);

  // Leaving the page saves what's waiting.
  useEffect(() => () => flushRef.current(), []);

  return (
    <div ref={setWrap} className={`doc-editor relative min-w-0 ${compact ? "doc-compact" : "doc-full"} ${readOnly ? "doc-readonly" : ""}`}>
      <EditorContent editor={editor} />
      {editor && !readOnly ? <BlockHandle editor={editor} wrap={wrap} /> : null}
      {editor && slash ? <SlashMenu editor={editor} open={slash} cards={cards} onMakeTask={onMakeTask} bridge={slashBridge} /> : null}
      {editor && mention ? <MentionMenu open={mention} people={people} bridge={mentionBridge} /> : null}
    </div>
  );
}
