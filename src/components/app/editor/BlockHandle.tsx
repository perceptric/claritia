"use client";

// The grip beside each top-level block on hover: drag it to move the block (ProseMirror's own drop, with the drop line),
// or click it for Move up, Move down, Delete and Turn into.

import type { Editor } from "@tiptap/core";
import type { Node as PmNode } from "@tiptap/pm/model";
import { NodeSelection, TextSelection } from "@tiptap/pm/state";
import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, Grip, Trash } from "../../Icons";
import { Popover } from "../FilterBar";
import { BLOCKS } from "./SlashMenu";

const HANDLE = 24;
const MENU_WIDTH = 220;
const ICON = 14;
/** How far right of the text's left edge the pointer is read, so hovering the gutter finds the block beside it. */
const INSET = 2;
const HALF = 2;

type Spot = { pos: number; top: number };

/** The top-level block holding a document position, as the position before it. */
function blockAt(doc: PmNode, p: number): number | null {
  const $p = doc.resolve(Math.min(p, doc.content.size));
  if ($p.depth >= 1) return $p.before(1);
  return doc.nodeAt(p) ? p : null;
}

/** Where the grip sits: centered on the block's first line. */
function spotFor(editor: Editor, wrap: HTMLElement, pos: number): Spot | null {
  const dom = editor.view.nodeDOM(pos);
  if (!(dom instanceof HTMLElement)) return null;
  const r = dom.getBoundingClientRect();
  const line = parseFloat(getComputedStyle(dom).lineHeight);
  const first = Number.isFinite(line) ? Math.min(line, r.height) : r.height;
  return { pos, top: r.top - wrap.getBoundingClientRect().top + (first - HANDLE) / HALF };
}

/** Swap a block with the one above (-1) or below (1). */
function move(editor: Editor, pos: number, dir: -1 | 1) {
  const { state } = editor;
  const node = state.doc.nodeAt(pos);
  if (!node) return;
  const index = state.doc.resolve(pos).index(0);
  const other = index + dir >= 0 && index + dir < state.doc.childCount ? state.doc.child(index + dir) : null;
  if (!other) return;
  const to = dir < 0 ? pos - other.nodeSize : pos + other.nodeSize;
  const tr = state.tr.delete(pos, pos + node.nodeSize).insert(to, node);
  tr.setSelection(NodeSelection.create(tr.doc, to));
  editor.view.dispatch(tr.scrollIntoView());
  editor.view.focus();
}

function remove(editor: Editor, pos: number) {
  const node = editor.state.doc.nodeAt(pos);
  if (!node) return;
  editor.view.dispatch(editor.state.tr.delete(pos, pos + node.nodeSize));
  editor.view.focus();
}

/** Make the whole block another kind: lift it to plain lines first, then make those the new kind. */
function turnInto(editor: Editor, pos: number, id: string) {
  const node = editor.state.doc.nodeAt(pos);
  const kind = BLOCKS.find((b) => b.id === id);
  if (!node || !kind) return;
  const chain = editor
    .chain()
    .focus()
    .command(({ tr }) => {
      tr.setSelection(TextSelection.between(tr.doc.resolve(pos + 1), tr.doc.resolve(pos + node.nodeSize - 1)));
      return true;
    })
    .clearNodes();
  kind.make(chain).run();
}

function startDrag(editor: Editor, pos: number, e: React.DragEvent) {
  const { view } = editor;
  const sel = NodeSelection.create(view.state.doc, pos);
  view.dispatch(view.state.tr.setSelection(sel));
  const slice = sel.content();
  const { dom, text } = view.serializeForClipboard(slice);
  const data = e.dataTransfer;
  data.clearData();
  data.setData("text/html", dom.innerHTML);
  data.setData("text/plain", text);
  data.effectAllowed = "copyMove";
  const block = view.nodeDOM(pos);
  if (block instanceof HTMLElement) data.setDragImage(block, 0, 0);
  view.dragging = { slice, move: true };
}

export function BlockHandle({ editor, wrap }: { editor: Editor; wrap: HTMLElement | null }) {
  const [spot, setSpot] = useState<Spot | null>(null);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);

  useEffect(() => {
    if (!wrap) return;
    const track = (e: MouseEvent) => {
      if (anchor || editor.isDestroyed) return;
      const { view } = editor;
      const box = view.dom.getBoundingClientRect();
      const left = box.left + parseFloat(getComputedStyle(view.dom).paddingLeft) + INSET;
      const hit = view.posAtCoords({ left: Math.max(e.clientX, left), top: e.clientY });
      const pos = hit ? blockAt(view.state.doc, hit.inside >= 0 ? hit.inside : hit.pos) : null;
      setSpot(pos === null ? null : spotFor(editor, wrap, pos));
    };
    const leave = () => {
      if (!anchor) setSpot(null);
    };
    wrap.addEventListener("mousemove", track);
    wrap.addEventListener("mouseleave", leave);
    return () => {
      wrap.removeEventListener("mousemove", track);
      wrap.removeEventListener("mouseleave", leave);
    };
  }, [wrap, editor, anchor]);

  if (!spot) return null;
  const node = editor.state.doc.nodeAt(spot.pos);
  const index = editor.state.doc.resolve(spot.pos).index(0);
  const last = editor.state.doc.childCount - 1;
  const close = () => {
    setAnchor(null);
    setSpot(null);
  };
  const act = (fn: () => void) => () => {
    close();
    fn();
  };
  const rows = [
    { key: "up", label: "Move up", icon: <ArrowUp size={ICON} />, off: index <= 0, run: () => move(editor, spot.pos, -1) },
    { key: "down", label: "Move down", icon: <ArrowDown size={ICON} />, off: index >= last, run: () => move(editor, spot.pos, 1) },
    { key: "delete", label: "Delete", icon: <Trash size={ICON} />, off: false, run: () => remove(editor, spot.pos), danger: true },
  ];
  const turnable = node?.isTextblock || (node?.childCount ?? 0) > 0;
  return (
    <>
      <button
        type="button"
        aria-label="Block menu"
        title="Drag to move, click for more"
        draggable
        onDragStart={(e) => startDrag(editor, spot.pos, e)}
        onDragEnd={() => setSpot(null)}
        onClick={(e) => setAnchor(anchor ? null : e.currentTarget)}
        style={{ top: spot.top, height: HANDLE }}
        className="doc-grip absolute left-0.5 flex w-5 cursor-grab items-center justify-center rounded-sm text-faint hover:bg-hover hover:text-muted focus-visible:shadow-focus active:cursor-grabbing"
      >
        <Grip size={ICON} />
      </button>
      {anchor ? (
        <Popover anchor={anchor} onClose={close} width={MENU_WIDTH}>
          <div role="menu" className="flex flex-col p-1">
            {rows.map((r) => (
              <button key={r.key} type="button" role="menuitem" disabled={r.off} onClick={act(r.run)} className={`flex min-h-8 items-center gap-2 rounded-md px-2.5 py-1.5 text-left hover:bg-hover disabled:opacity-40 disabled:hover:bg-transparent ${r.danger ? "text-rose" : "text-ink"}`}>
                <span className="flex w-4 shrink-0 justify-center">{r.icon}</span>
                <span className="min-w-0 break-words">{r.label}</span>
              </button>
            ))}
            {turnable ? (
              <>
                <div className="mx-1 mt-1 border-t border-line px-1.5 pt-2 pb-1 text-[12px] font-medium text-muted">Turn into</div>
                {BLOCKS.filter((b) => b.turnable).map((b) => (
                  <button key={b.id} type="button" role="menuitem" onClick={act(() => turnInto(editor, spot.pos, b.id))} className="flex min-h-8 items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-ink hover:bg-hover">
                    <span className="flex w-4 shrink-0 justify-center text-body">{b.icon}</span>
                    <span className="min-w-0 break-words">{b.label}</span>
                  </button>
                ))}
              </>
            ) : null}
          </div>
        </Popover>
      ) : null}
    </>
  );
}
