"use client";

// A campaign's brief as one card beside its action items (docs/campaigns-notion-plan.md, The brief): each line's name
// over its words, to read at a glance. Edit opens the same brief as the doc it is, and Done closes it.

import { useState } from "react";
import { briefRows, docText } from "@/lib/campaigns/doc";
import type { DocJson } from "@/lib/campaigns/shape";
import { DocEditor } from "../editor/DocEditor";
import { FieldName } from "../fieldIcons";
import { Button } from "../ui";

/** More rows than this and the last ones wait behind Show all. */
const ROWS = 8;

type EditorProps = React.ComponentProps<typeof DocEditor>;
export function BriefCard({ value, onSave, ...editor }: Pick<EditorProps, "docKey" | "onSave" | "people" | "cards" | "onOpenCard" | "onMakeTask"> & { value: DocJson | null }) {
  /** What was just typed, until the page has read it back. */
  const [typed, setTyped] = useState<DocJson | null>(null);
  const now = JSON.stringify(value);
  const [seen, setSeen] = useState(now);
  if (seen !== now) {
    setSeen(now);
    setTyped(null);
  }
  const [editing, setEditing] = useState(false);
  const [all, setAll] = useState(false);
  const doc = typed ?? value;
  const empty = !docText(doc);
  const rows = briefRows(doc);
  const shown = rows && !all ? rows.slice(0, ROWS) : rows;
  const save: EditorProps["onSave"] = (d, text) => {
    setTyped(d);
    return onSave(d, text);
  };
  return (
    <section aria-label="Brief" className="flex min-w-0 flex-col gap-3">
      <header className="flex min-h-8 min-w-0 flex-wrap items-center justify-between gap-2">
        <h2 className="text-[16px] font-bold tracking-[-0.018em] text-ink">Brief</h2>
        <Button size="sm" variant="ghost" onClick={() => setEditing(!editing)}>
          {editing ? "Done" : empty ? "Write" : "Edit"}
        </Button>
      </header>
      <div className="min-w-0 rounded-xl bg-card shadow-rest">
        {editing ? (
          <div className="py-3 pr-4">
            <DocEditor {...editor} compact value={doc} onSave={save} placeholder="Audience, call to action, offer and key dates. Type / for blocks." />
          </div>
        ) : empty ? (
          <p className="px-4 py-3.5 text-[13px] text-muted">No brief yet.</p>
        ) : shown ? (
          <>
            <dl className="flex min-w-0 flex-col px-4">
              {shown.map((r, i) => (
                <div key={i} className="flex min-w-0 flex-col gap-1 border-b border-line-light py-3 last:border-b-0">
                  {r.label ? (
                    <dt>
                      <FieldName>{r.label}</FieldName>
                    </dt>
                  ) : null}
                  <dd className="min-w-0 text-[14px] leading-[21px] text-pretty break-words text-ink">{r.text}</dd>
                </div>
              ))}
            </dl>
            {rows!.length > ROWS ? (
              <div className="border-t border-line-light px-2 py-1.5">
                <Button size="sm" variant="plain" aria-expanded={all} onClick={() => setAll(!all)}>
                  {all ? "Show less" : `Show all ${rows!.length}`}
                </Button>
              </div>
            ) : null}
          </>
        ) : (
          <div className="px-4 py-3">
            <DocEditor {...editor} key={JSON.stringify(doc)} compact readOnly value={doc} onSave={() => {}} />
          </div>
        )}
      </div>
    </section>
  );
}
