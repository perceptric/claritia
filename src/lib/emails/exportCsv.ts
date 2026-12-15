// The export file (docs/transactional-newsletter-v4-plan.md K10): email, name, status, stars, joined, source, tags and
// every field, one reader a line. Safe for screens (a small export is made in the browser) and for the worker.

import { toCsv } from "../contacts/csv.ts";

export type ExportRow = { id: string; email: string; name: string | null; status: string | null; stars: number | null; joined: string | null; source: string | null; tags: string | null; fields: Record<string, unknown> | null };
export type ExportField = { key: string; label: string };

/** Rows that download at once; more run as a job and the link comes by email. */
export const EXPORT_NOW_MAX = 5000;
const DAY_CHARS = 10;
const HEAD = ["email", "name", "status", "stars", "joined", "source", "tags"];

/** The header row: the fixed columns, then each field by its name. */
export const exportHead = (fields: ExportField[]) => [...HEAD, ...fields.map((f) => f.label || f.key)];

/** Rows as CSV lines (no header). */
export function exportLines(rows: ExportRow[], fields: ExportField[]): string {
  if (!rows.length) return "";
  return toCsv(
    rows.map((r) => [r.email, r.name ?? "", r.status ?? "", r.stars ?? "", (r.joined ?? "").slice(0, DAY_CHARS), r.source ?? "", r.tags ?? "", ...fields.map((f) => r.fields?.[f.key] ?? "")]),
  );
}

/** A whole small export: the header and the rows. */
export const exportCsv = (rows: ExportRow[], fields: ExportField[]) => toCsv([exportHead(fields)]) + exportLines(rows, fields);
