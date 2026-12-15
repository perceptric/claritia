"use client";

// Email › Transactional › API (docs/transactional-newsletter-v4-plan.md T5, T11): the call to send one email in curl,
// Node, Python and PHP, filled with the email's ID and its sample event. The sample event is saved on the email; it
// fills the canvas preview, test sends and this code. A chip names each field the email uses that the sample lacks.

import { useState } from "react";
import { sendSnippet, SNIPPET_LANGS, type SnippetLang } from "@/lib/api/snippets";
import { usedData } from "@/lib/workflows/merge";
import { Sheet } from "../Sheet";
import { CodeBox } from "../SharePieces";
import { toast } from "../Toaster";
import { Badge, Button, ErrorNote, errorText, Loading, must, Segmented, useQuery, type ViewProps } from "../ui";
import { origin } from "./newsletterParts";

type Row = { id: string; name: string; slug: string | null; subject: string; preheader: string | null; html: string; sample_data: Record<string, unknown> | null };

const JSON_INDENT = 2;

/** The sample as an object, or the reason it isn't one. */
export function readSample(text: string): { sample?: Record<string, unknown>; error?: string } {
  if (!text.trim()) return { sample: {} };
  try {
    const v: unknown = JSON.parse(text);
    if (!v || typeof v !== "object" || Array.isArray(v)) return { error: "Use a JSON object, like {\"order\": \"1042\"}." };
    return { sample: v as Record<string, unknown> };
  } catch {
    return { error: "That isn't valid JSON." };
  }
}

/** The fields the email uses that the sample doesn't have. */
export function missingFields(used: string[], sample: Record<string, unknown>): string[] {
  return used.filter((k) => !(k in sample));
}

export function ApiSheet({ sb, wsId, emailId, onClose }: { sb: ViewProps["sb"]; wsId: string; emailId: string; onClose: () => void }) {
  const row = useQuery(`tx_api:${emailId}`, async () => must(await sb.from("emails").select("id, name, slug, subject, preheader, html, sample_data").eq("workspace_id", wsId).eq("id", emailId).maybeSingle()) as Row | null);
  if (!row.data) return <Sheet title="API" onClose={onClose}>{row.error ? <ErrorNote message={row.error} /> : <Loading />}</Sheet>;
  return <ApiBody sb={sb} wsId={wsId} row={row.data} onClose={onClose} onSaved={row.reload} />;
}

function ApiBody({ sb, wsId, row, onClose, onSaved }: { sb: ViewProps["sb"]; wsId: string; row: Row; onClose: () => void; onSaved: () => void }) {
  const [lang, setLang] = useState<SnippetLang>("curl");
  const [text, setText] = useState(JSON.stringify(row.sample_data ?? {}, null, JSON_INDENT));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const read = readSample(text);
  const sample = read.sample ?? row.sample_data ?? {};
  const missing = missingFields(usedData(row.subject, row.preheader ?? "", row.html), sample);
  const changed = text !== JSON.stringify(row.sample_data ?? {}, null, JSON_INDENT);
  const save = async () => {
    if (!read.sample) return;
    setBusy(true);
    setError("");
    try {
      must(await sb.rpc("transactional_sample_save", { p_ws: wsId, p_id: row.id, p_sample: read.sample }));
      toast("Sample saved");
      onSaved();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const code = sendSnippet(lang, { base: origin(), email: row.slug ?? row.id, data: sample });
  return (
    <Sheet title={`Send ${row.name}`} onClose={onClose}>
      <div className="flex min-w-0 flex-col gap-5 p-5">
        <CodeBox code={code} bar={<Segmented size="sm" value={lang} options={SNIPPET_LANGS.map((l) => ({ value: l.id, label: l.label }))} onChange={setLang} label="Language" />} />
        <div className="flex min-w-0 flex-col gap-2">
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
            <span className="text-[13px] font-medium text-ink">Sample event</span>
            <Button size="sm" variant="ghost" disabled={!changed || !read.sample || busy} onClick={() => void save()}>
              Save sample
            </Button>
          </div>
          <textarea
            aria-label="Sample event"
            spellCheck={false}
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={8}
            className="w-full resize-y rounded-md bg-card px-3 py-2.5 font-mono text-[12px] leading-[1.6] text-ink shadow-input outline-none placeholder:text-faint focus-visible:outline-none"
          />
          <ErrorNote message={read.error ?? error} />
          {missing.length ? (
            <div className="flex min-w-0 flex-wrap items-center gap-1.5">
              <span className="text-[12.5px] text-muted">Not in the sample:</span>
              {missing.map((k) => (
                <Badge key={k} tone="amber">
                  {k}
                </Badge>
              ))}
            </div>
          ) : null}
        </div>
      </div>
    </Sheet>
  );
}
