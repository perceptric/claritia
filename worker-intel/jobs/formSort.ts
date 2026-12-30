// form_sort: a long answer that names contact fields to fill (269, docs/smart-form-fields.md). Haiku picks from each
// field's own options, and the picks are saved as AI's, which never replace anyone else's. The fill and its emails are
// done before this runs, so a model that's down costs a retry and nothing more.

import type Anthropic from "@anthropic-ai/sdk";
import { sortText, type Picks, type SortField, type SortModel } from "../../src/lib/forms/sort.ts";
import { call, JobError, type Handler, type Rpc } from "../../src/lib/jobs.ts";
import { isUuid } from "../../src/lib/uuid.ts";

type Row = {
  ws: string;
  values: Record<string, unknown>;
  questions: { key: string; sort: string[] }[];
  fields: { key: string; label: string; options: (string | { value: string; label?: string })[] }[];
} | null;

/** Haiku for the job, or null without ANTHROPIC_API_KEY: fills are then saved as they are, with nothing sorted. */
export const sortModel = (client: Anthropic | null): SortModel | null => client && ((p) => client.beta.messages.create(p));

export const formSort =
  (rpc: Rpc, model: SortModel | null): Handler =>
  async (job) => {
    const sid = String(job.payload.submission ?? "");
    if (!isUuid(sid)) throw new JobError("form_sort needs a submission", { retry: false });
    if (!model) return;
    const row = await call<Row>(rpc, "form_sort_read", { p_sid: sid });
    if (!row) return;
    const fields: SortField[] = row.fields.map((f) => ({
      key: f.key,
      label: f.label,
      options: f.options.map((o) => (typeof o === "string" ? { value: o, label: o } : { value: o.value, label: o.label ?? o.value })),
    }));
    const picks: Picks = {};
    for (const q of row.questions) {
      const text = row.values[q.key];
      const wanted = fields.filter((f) => q.sort.includes(f.key) && f.options.length);
      if (typeof text === "string") Object.assign(picks, await sortText(rpc, row.ws, model, text, wanted));
    }
    if (Object.keys(picks).length) await call(rpc, "form_sorted", { p_sid: sid, p_picks: picks });
  };
