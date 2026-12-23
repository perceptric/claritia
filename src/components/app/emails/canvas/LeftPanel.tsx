"use client";

// The editor's left panel (docs/email-editor-framer.md): Layers (every part of the picked email, and the emails when
// there are several), Insert (blocks and ready-made sections to drag in) and Tia. A sheet from the bottom under 1,024 px.

import { Layers, Plus, X } from "../../../Icons";
import { AiMark } from "../../Ai";

export type LeftTab = "layers" | "insert" | "tia";
const TABS: { id: LeftTab; label: string; icon: React.ReactNode }[] = [
  { id: "layers", label: "Layers", icon: <Layers size={13} /> },
  { id: "insert", label: "Insert", icon: <Plus size={13} /> },
  { id: "tia", label: "Tia", icon: <AiMark size={13} /> },
];

export function LeftPanel({ tab, onTab, onClose, children }: { tab: LeftTab; onTab: (t: LeftTab) => void; onClose: () => void; children: React.ReactNode }) {
  const name = TABS.find((t) => t.id === tab)!.label;
  return (
    <aside
      data-canvas-ui=""
      aria-label={name}
      className={`z-[6] flex min-h-0 shrink-0 flex-col bg-card max-lg:absolute max-lg:inset-x-0 max-lg:bottom-0 max-lg:max-h-[55%] max-lg:rounded-t-xl max-lg:shadow-float lg:order-first ${tab === "tia" ? "lg:w-[340px]" : "lg:w-[280px]"} lg:shadow-[1px_0_0_var(--color-line)]`}
    >
      <div className="flex shrink-0 items-center gap-1 px-3 pt-3 pb-2">
        <div role="tablist" aria-label="Left panel" className="flex h-8 min-w-0 flex-1 items-center gap-0.5 rounded-sm bg-paper-deep p-0.5">
          {TABS.map((t) => (
            <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => onTab(t.id)} className={`flex h-7 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-sm px-1.5 text-[13px] font-medium transition-colors duration-[140ms] ${tab === t.id ? "bg-tile text-ink shadow-tile" : "text-muted hover:text-ink"}`}>
              {t.icon}
              {t.label}
            </button>
          ))}
        </div>
        <button type="button" aria-label="Close the left panel" title={"Close (⌘\\)"} onClick={onClose} className="flex size-7 shrink-0 items-center justify-center rounded-full text-muted hover:bg-hover hover:text-ink">
          <X size={14} />
        </button>
      </div>
      {children}
    </aside>
  );
}
