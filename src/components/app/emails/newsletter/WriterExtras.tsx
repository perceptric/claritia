"use client";

// The writer's smaller parts (docs/transactional-newsletter-v4-plan.md K1, K2): the snippet picker behind /snippet, the
// word count at the bottom right, and Tia's subject ideas beside the title, whose "Make A/B test" hands 2 to 5 titles to
// the post's A/B test row (K4) through the writer's `onAbTest`.

import { useState } from "react";
import { AB_MAX, AB_MIN, abTitles } from "@/lib/newsletters/subjects";
import { AiMark } from "../../Ai";
import { Badge, Button, Checkbox, errorText, postJson, type ViewProps } from "../../ui";
import { Modal } from "./CardDialog";

export type SnippetRowLite = { id: string; name: string; kind: "block" | "inline"; archived_at: string | null };

const WORDS_PER_MINUTE = 230;

export function SnippetPicker({ snippets, onPick, onManage, onClose }: { snippets: SnippetRowLite[] | null; onPick: (s: SnippetRowLite) => void; onManage: () => void; onClose: () => void }) {
  const live = (snippets ?? []).filter((s) => !s.archived_at);
  return (
    <Modal
      title="Add a snippet"
      onClose={onClose}
      footer={
        <>
          <Button variant="plain" onClick={onManage}>
            Manage snippets
          </Button>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
        </>
      }
    >
      {snippets === null ? <p className="text-[13px] text-muted">Loading</p> : null}
      {snippets !== null && !live.length ? <p className="text-[13px] text-muted">No snippets yet.</p> : null}
      <div className="flex max-h-[50vh] flex-col gap-1 overflow-y-auto">
        {live.map((s) => (
          <button key={s.id} type="button" onClick={() => onPick(s)} className="flex min-w-0 items-center justify-between gap-3 rounded-sm px-2.5 py-2 text-left text-[13.5px] text-ink hover:bg-hover">
            <span className="min-w-0 break-words">{s.name}</span>
            <Badge>{s.kind === "block" ? "Block" : "Inline"}</Badge>
          </button>
        ))}
      </div>
    </Modal>
  );
}

export function WordCount({ stats }: { stats: { characters: number; words: number; paragraphs: number } }) {
  const [open, setOpen] = useState(false);
  const minutes = Math.max(1, Math.round(stats.words / WORDS_PER_MINUTE));
  const rows: [string, number][] = [
    ["Characters", stats.characters],
    ["Words", stats.words],
    ["Paragraphs", stats.paragraphs],
  ];
  return (
    <div className="pointer-events-none fixed right-5 bottom-5 z-30 flex flex-col items-end gap-2">
      {open ? (
        <dl className="pointer-events-auto anim-rise-sm grid grid-cols-[auto_auto] gap-x-6 gap-y-1 rounded-xl bg-card px-4 py-3 text-[13px] shadow-float">
          {rows.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-muted">{k}</dt>
              <dd className="text-right text-ink tabular-nums">{v.toLocaleString("en-US")}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="press pointer-events-auto rounded-sm bg-card px-3 py-1.5 text-[12.5px] text-muted tabular-nums shadow-chip hover:text-ink"
      >
        {stats.words.toLocaleString("en-US")} words · {minutes} min read
      </button>
    </div>
  );
}

type IdeasState = { busy: boolean; error: string; titles: string[]; picked: string[] };

export function SubjectIdeas({ session, topicId, title, readWords, onUse, onAbTest }: Pick<ViewProps, "session"> & { topicId: string; title: string; readWords: () => string; onUse: (t: string) => void; onAbTest?: (titles: string[]) => void }) {
  const [state, setState] = useState<IdeasState | null>(null);
  const ask = async () => {
    setState({ busy: true, error: "", titles: [], picked: [] });
    try {
      const out = await postJson<{ titles: string[] }>(session, "/api/newsletters/subjects", { topicId, title, words: readWords() });
      setState({ busy: false, error: "", titles: out.titles, picked: [] });
    } catch (e) {
      setState({ busy: false, error: errorText(e), titles: [], picked: [] });
    }
  };
  const toggle = (t: string, on: boolean) => setState((s) => (s ? { ...s, picked: on ? [...s.picked, t].slice(0, AB_MAX) : s.picked.filter((x) => x !== t) } : s));
  const ab = state ? abTitles(state.picked) : null;
  return (
    <div className="relative shrink-0">
      <button type="button" aria-label="Title ideas from Tia" title="Title ideas from Tia" onClick={() => void ask()} className="press inline-flex size-9 items-center justify-center rounded-full hover:bg-lilac-wash">
        <AiMark size={17} working={state?.busy} />
      </button>
      {state && !state.busy ? (
        <div role="dialog" aria-label="Title ideas" className="anim-rise-sm absolute top-11 right-0 z-40 flex w-[min(420px,calc(100vw-32px))] flex-col gap-2 rounded-xl bg-card p-3 shadow-float">
          {state.error ? <p className="px-1 text-[13px] text-butter">{state.error}</p> : null}
          {state.titles.map((t) => (
            <div key={t} className="flex min-w-0 items-start gap-2 rounded-sm px-1 py-1 hover:bg-hover">
              {onAbTest ? <Checkbox label={`Use "${t}" in an A/B test`} on={state.picked.includes(t)} onChange={(on) => toggle(t, on)} /> : null}
              <button
                type="button"
                onClick={() => {
                  onUse(t);
                  setState(null);
                }}
                className="min-w-0 flex-1 text-left text-[14px] leading-snug break-words text-ink"
              >
                {t}
              </button>
            </div>
          ))}
          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
            {onAbTest && state.titles.length ? (
              <Button
                size="sm"
                variant="ghost"
                disabled={!ab}
                title={ab ? undefined : `Pick ${AB_MIN} to ${AB_MAX} titles`}
                onClick={() => {
                  if (!ab) return;
                  onAbTest(ab);
                  setState(null);
                }}
              >
                Make A/B test
              </Button>
            ) : null}
            <Button size="sm" variant="plain" onClick={() => setState(null)}>
              Close
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
