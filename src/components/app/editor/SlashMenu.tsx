"use client";

// The `/` menu: typing a slash opens the blocks (text, headings, lists, to-do, quote, divider, code), Task to make a
// real task from the line, and Piece and Task link to drop in a card. Typing filters; arrows, Enter and Escape work.

import { Extension, type ChainedCommands, type Editor, type Range } from "@tiptap/core";
import { PluginKey } from "@tiptap/pm/state";
import Suggestion from "@tiptap/suggestion";
import { useState } from "react";
import { TASK_STATUS_LABEL, type TaskStatus } from "@/lib/campaigns/shape";
import { ArrowLeft, Check, CheckSquare, ChevronRight, Code, FileText, Link, ListIcon, Minus, QuoteIcon, TypeIcon } from "../../Icons";
import { cardIcon, PENDING, type CardAttrs } from "./CampaignCard";
import { FloatMenu, Glyph, matches, MenuHead, MenuRow, suggestRender, useMenuKeys, type Bridge, type SuggestOpen } from "./menu";
import type { EditorCards } from "./types";

const ICON = 15;
const H2 = 2;
const H3 = 3;

/** A kind of block: how it looks in menus and the command that makes the line one. */
export type BlockKind = { id: string; label: string; icon: React.ReactNode; keywords: string; make: (c: ChainedCommands) => ChainedCommands; turnable: boolean };

export const BLOCKS: BlockKind[] = [
  { id: "text", label: "Text", icon: <TypeIcon size={ICON} />, keywords: "paragraph plain", make: (c) => c.setParagraph(), turnable: true },
  { id: "h1", label: "Heading 1", icon: <Glyph>H1</Glyph>, keywords: "title big h1", make: (c) => c.setHeading({ level: 1 }), turnable: true },
  { id: "h2", label: "Heading 2", icon: <Glyph>H2</Glyph>, keywords: "subtitle h2", make: (c) => c.setHeading({ level: H2 }), turnable: true },
  { id: "h3", label: "Heading 3", icon: <Glyph>H3</Glyph>, keywords: "small h3", make: (c) => c.setHeading({ level: H3 }), turnable: true },
  { id: "todo", label: "To-do list", icon: <CheckSquare size={ICON} />, keywords: "todo checkbox check", make: (c) => c.toggleTaskList(), turnable: true },
  { id: "bullet", label: "Bulleted list", icon: <ListIcon size={ICON} />, keywords: "bullet unordered ul", make: (c) => c.toggleBulletList(), turnable: true },
  { id: "numbered", label: "Numbered list", icon: <Glyph>1.</Glyph>, keywords: "number ordered ol", make: (c) => c.toggleOrderedList(), turnable: true },
  { id: "quote", label: "Quote", icon: <QuoteIcon size={ICON} />, keywords: "blockquote", make: (c) => c.toggleBlockquote(), turnable: true },
  { id: "divider", label: "Divider", icon: <Minus size={ICON} />, keywords: "line rule hr separator", make: (c) => c.setHorizontalRule(), turnable: false },
  { id: "code", label: "Code", icon: <Code size={ICON} />, keywords: "codeblock snippet", make: (c) => c.toggleCodeBlock(), turnable: true },
];

export const slashKey = new PluginKey("slash");

/** The `/` key for the editor; what it opens is drawn by `SlashMenu` through the bridge. */
export function slashCommand(bridge: Bridge) {
  return Extension.create({
    name: "slashCommand",
    addProseMirrorPlugins() {
      return [
        Suggestion({
          editor: this.editor,
          char: "/",
          pluginKey: slashKey,
          items: () => [],
          // Not inside code, where a slash is just a slash.
          allow: ({ state, range }) => !state.doc.resolve(range.from).parent.type.spec.code,
          render: suggestRender(bridge),
        }),
      ];
    },
  });
}

/** The words on the slash's line, without the slash and what follows it. */
export function lineText(editor: Editor, range: Range): string {
  const $from = editor.state.doc.resolve(range.from);
  const start = $from.start();
  const parent = $from.parent;
  const leaf = " ";
  return `${parent.textBetween(0, range.from - start, undefined, leaf)}${parent.textBetween(Math.min(range.to - start, parent.content.size), parent.content.size, undefined, leaf)}`.trim();
}

/** Put the card for a made task right: its real id once it exists, or the words back if it couldn't be made. */
function settleTask(editor: Editor, tmp: string, id: string | null) {
  if (editor.isDestroyed) return;
  const found: { pos: number; attrs: CardAttrs }[] = [];
  editor.state.doc.descendants((n, pos) => {
    if (n.type.name === "campaignCard" && n.attrs.id === tmp) found.push({ pos, attrs: n.attrs as CardAttrs });
  });
  const hit = found[0];
  if (!hit) return;
  const tr = editor.state.tr;
  if (id) tr.setNodeMarkup(hit.pos, undefined, { ...hit.attrs, id });
  else tr.replaceWith(hit.pos, hit.pos + 1, editor.schema.text(hit.attrs.label || " "));
  editor.view.dispatch(tr);
}

type Row = { key: string; label: string; sub?: string; icon: React.ReactNode; more?: boolean; run: () => void };
type Sub = { kind: "piece" | "task"; from: number } | null;

type SlashProps = { editor: Editor; open: SuggestOpen; cards?: EditorCards; onMakeTask?: (text: string) => Promise<string | null>; bridge: Bridge };

/** The menu for one slash: a new slash starts it fresh, back on the blocks. */
export function SlashMenu(props: SlashProps) {
  return <SlashList key={props.open.range.from} {...props} />;
}

function SlashList({ editor, open, cards, onMakeTask, bridge }: SlashProps) {
  const [sub, setSub] = useState<Sub>(null);
  // Deleting back past where a list opened goes back to the blocks.
  const inSub = sub && open.query.length >= sub.from ? sub : null;
  const query = inSub ? open.query.slice(inSub.from) : open.query;
  const chain = () => editor.chain().focus().deleteRange(open.range);
  const insertCard = (attrs: CardAttrs) => chain().insertContent([{ type: "campaignCard", attrs }, { type: "text", text: " " }]).run();

  const makeTask = async () => {
    if (!onMakeTask) return;
    const text = lineText(editor, open.range);
    const $from = editor.state.doc.resolve(open.range.from);
    const tmp = `${PENDING}${crypto.randomUUID()}`;
    editor
      .chain()
      .focus()
      .insertContentAt({ from: $from.start(), to: $from.end() }, [{ type: "campaignCard", attrs: { kind: "task", id: tmp, label: text, sub: "todo" } }, { type: "text", text: " " }])
      .run();
    try {
      settleTask(editor, tmp, await onMakeTask(text));
    } catch {
      settleTask(editor, tmp, null);
    }
  };

  const rootRows = (): Row[] => {
    const blocks: Row[] = BLOCKS.filter((b) => matches(query, b.label, b.keywords)).map((b) => ({ key: b.id, label: b.label, icon: b.icon, run: () => b.make(chain()).run() }));
    const line = onMakeTask ? lineText(editor, open.range) : "";
    const task: Row[] = line && matches(query, "Task", "make todo assign") ? [{ key: "task", label: "Task", icon: <Check size={ICON} />, run: () => void makeTask() }] : [];
    const enter = (kind: "piece" | "task") => () => setSub({ kind, from: open.query.length });
    const pieces: Row[] = cards && matches(query, "Piece", "email social form page workflow card") ? [{ key: "piece", label: "Piece", icon: <FileText size={ICON} />, more: true, run: enter("piece") }] : [];
    const links: Row[] = cards && matches(query, "Task link", "card") ? [{ key: "tasklink", label: "Task link", icon: <Link size={ICON} />, more: true, run: enter("task") }] : [];
    return [...blocks, ...task, ...pieces, ...links];
  };
  const subRows = (kind: "piece" | "task"): Row[] =>
    kind === "piece"
      ? (cards?.pieces ?? [])
          .filter((p) => matches(query, p.title))
          .map((p) => ({ key: p.id, label: p.title, icon: cardIcon("piece", p.kind), run: () => insertCard({ kind: "piece", id: p.id, label: p.title, sub: p.kind }) }))
      : (cards?.tasks ?? [])
          .filter((t) => matches(query, t.text))
          .map((t) => ({ key: t.id, label: t.text, sub: TASK_STATUS_LABEL[t.status as TaskStatus], icon: cardIcon("task", t.status), run: () => insertCard({ kind: "task", id: t.id, label: t.text, sub: t.status }) }));

  const rows = inSub ? subRows(inSub.kind) : rootRows();
  const [at, setAt] = useMenuKeys(bridge, rows.length, (i) => rows[i]?.run(), `${inSub?.kind ?? ""}:${query}`);
  const subTitle = inSub?.kind === "piece" ? "Pieces" : "Tasks";
  const empty = inSub ? `No ${subTitle.toLowerCase()}` : "No blocks";
  return (
    <FloatMenu rect={open.rect} label="Blocks">
      {inSub ? (
        <button type="button" onClick={() => setSub(null)} className="flex min-h-8 w-full items-center gap-2 rounded-md px-2 text-left text-[12px] font-medium text-muted hover:bg-hover hover:text-ink">
          <ArrowLeft size={13} />
          {subTitle}
        </button>
      ) : (
        <MenuHead first>Blocks</MenuHead>
      )}
      {rows.map((r, i) => (
        <MenuRow key={r.key} icon={r.icon} label={r.label} sub={r.sub} active={i === at} onPick={r.run} onHover={() => setAt(i)} trail={r.more ? <ChevronRight size={14} className="text-faint" /> : null} />
      ))}
      {rows.length ? null : <div className="px-2 py-2 text-muted">{empty}</div>}
    </FloatMenu>
  );
}
