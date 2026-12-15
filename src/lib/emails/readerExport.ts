// Exports of readers and segments (docs/transactional-newsletter-v4-plan.md K10, supabase/migrations/202): a CSV with
// email, name, status, stars, joined, source, tags and every field. Under 5,000 rows it downloads at once in the
// browser (exportCsv). Bigger ones run as the reader_export job: the rows are read 2,000 at a time, the file goes to
// the private exports bucket, and the person who asked gets an email with a link that lasts 5 days. The link is sent
// once: reader_export_mailed marks it, so a retry after the email never sends a second.

import { toCsv } from "../contacts/csv.ts";
import { call, JobError, type Handler, type Rpc } from "../jobs.ts";
import { mime, validAddress } from "../meetings/emails.ts";
import { isUuid } from "../uuid.ts";

export type ExportRow = { id: string; email: string; name: string | null; status: string | null; stars: number | null; joined: string | null; source: string | null; tags: string | null; fields: Record<string, unknown> | null };
export type ExportField = { key: string; label: string };

/** Rows that download at once; more run as a job. */
export const EXPORT_NOW_MAX = 5000;
const PAGE = 2000;
const DAY_S = 86_400;
const LINK_DAYS = 5;
const LINK_S = LINK_DAYS * DAY_S;
const REASON_MAX = 300;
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

export type ExportStorage = {
  /** Saves the file in the exports bucket. */
  put: (path: string, csv: string) => Promise<void>;
  /** A link to the file that works for `seconds`. */
  sign: (path: string, seconds: number) => Promise<string>;
};
type Mail = { from: string; to: string; raw: string; tags: Record<string, string> };
export type ExportOpts = { storage: ExportStorage; mailer: { send(m: Mail): Promise<string> } | null; from: string };

type Info = { id: string; workspace_id: string; state: string; path: string | null; rows: number; mailed_at: string | null; to: string | null; workspace: string; what: string; fields: ExportField[] };

// Slashes at the end of an address. Matches "//" in "https://x.co//"; rejects "https://x.co".
// https://regex101.com/?flavor=javascript&regex=%2F%2B%24&testString=https%3A%2F%2Fx.co%2F%2F
const TRAILING_SLASHES = /\/+$/;
const OK = 200;

/** The exports bucket through the storage API with the service key. */
export function exportStorageFromEnv(env: NodeJS.ProcessEnv = process.env, fetcher: typeof fetch = fetch): ExportStorage {
  const url = env.SUPABASE_URL?.trim().replace(TRAILING_SLASHES, "");
  const key = (env.SUPABASE_SECRET_KEY || env.SUPABASE_SERVICE_ROLE_KEY)?.trim();
  const auth = () => {
    if (!url || !key) throw new JobError("File storage isn't set up on the worker (SUPABASE_URL and SUPABASE_SECRET_KEY).", { retry: false });
    return { url, headers: { authorization: `Bearer ${key}`, apikey: key } };
  };
  return {
    put: async (path, csv) => {
      const a = auth();
      const res = await fetcher(`${a.url}/storage/v1/object/exports/${path}`, { method: "POST", headers: { ...a.headers, "content-type": "text/csv", "x-upsert": "true" }, body: csv });
      if (!res.ok) throw new Error(`File storage answered ${res.status}.`);
    },
    sign: async (path, seconds) => {
      const a = auth();
      const res = await fetcher(`${a.url}/storage/v1/object/sign/exports/${path}`, { method: "POST", headers: { ...a.headers, "content-type": "application/json" }, body: JSON.stringify({ expiresIn: seconds }) });
      if (res.status !== OK) throw new Error(`File storage answered ${res.status}.`);
      const j = (await res.json()) as { signedURL?: string; signedUrl?: string };
      const signed = j.signedURL ?? j.signedUrl ?? "";
      if (!signed) throw new Error("File storage gave no link.");
      return signed.startsWith("http") ? signed : `${a.url}/storage/v1${signed}`;
    },
  };
}

const esc = (s: string) => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");

/** The email with the link. */
export function exportEmail(i: { what: string; workspace: string; rows: number; link: string }) {
  const subject = `Your export of ${i.what} is ready`;
  const count = `${i.rows.toLocaleString("en-US")} ${i.rows === 1 ? "row" : "rows"}`;
  const text = `${subject}.\n\n${count} from ${i.workspace}. Download it here (the link works for ${LINK_DAYS} days):\n${i.link}\n`;
  const html = `<p>${esc(subject)}.</p><p>${esc(count)} from ${esc(i.workspace)}.</p><p><a href="${esc(i.link)}">Download the CSV</a></p><p style="color:#6b6b6b">The link works for ${LINK_DAYS} days.</p>`;
  return { subject, text, html };
}

/** Reads every row a page at a time and returns the file. */
async function build(rpc: Rpc, info: Info, signal: AbortSignal): Promise<{ csv: string; rows: number }> {
  const parts: string[] = [toCsv([exportHead(info.fields)])];
  const page = async (after: string | null, rows: number): Promise<number> => {
    if (signal.aborted) throw new Error("The worker is stopping.");
    const got = (await call<ExportRow[] | null>(rpc, "reader_export_page", { p_id: info.id, p_after: after, p_limit: PAGE })) ?? [];
    parts.push(exportLines(got, info.fields));
    const total = rows + got.length;
    return got.length < PAGE ? total : page(got[got.length - 1]!.id, total);
  };
  const rows = await page(null, 0);
  return { csv: parts.join(""), rows };
}

export const readerExport =
  (rpc: Rpc, o: ExportOpts): Handler =>
  async (job, signal) => {
    const id = typeof job.payload.export === "string" ? job.payload.export : "";
    if (!isUuid(id)) throw new JobError("reader_export needs an export", { retry: false });
    const first = await call<Info | null>(rpc, "reader_export_get", { p_id: id });
    if (!first || first.state === "failed" || (first.state === "done" && first.mailed_at)) return;
    try {
      const info = first.state === "done" ? first : await make(rpc, first, o, signal);
      if (!info.path || info.mailed_at) return;
      if (!info.to || !validAddress(info.to)) return;
      if (!o.mailer) throw new JobError("Resend isn't set up on the worker (RESEND_API_KEY).", { retry: false });
      const link = await o.storage.sign(info.path, LINK_S);
      const mail = exportEmail({ what: info.what, workspace: info.workspace, rows: info.rows, link });
      if (!(await call<boolean>(rpc, "reader_export_mailed", { p_id: id }))) return;
      const raw = mime({ from: { name: "Claritia", email: o.from }, to: info.to, subject: mail.subject, html: mail.html, text: mail.text });
      await o.mailer.send({ from: o.from, to: info.to, raw, tags: { export: id } });
    } catch (e) {
      const msg = String((e as Error).message ?? e).slice(0, REASON_MAX);
      const final = (e instanceof JobError && !e.retry) || job.attempts >= job.max_attempts;
      if (!final) throw e;
      await call(rpc, "reader_export_finish", { p_id: id, p_path: null, p_rows: 0, p_error: msg });
      throw new JobError(msg, { retry: false });
    }
  };

/** Builds and saves the file, then marks the export done. */
async function make(rpc: Rpc, info: Info, o: ExportOpts, signal: AbortSignal): Promise<Info> {
  await call(rpc, "reader_export_running", { p_id: info.id });
  const { csv, rows } = await build(rpc, info, signal);
  const path = `${info.workspace_id}/${info.id}.csv`;
  await o.storage.put(path, csv);
  await call(rpc, "reader_export_finish", { p_id: info.id, p_path: path, p_rows: rows, p_error: null });
  return { ...info, state: "done", path, rows };
}
