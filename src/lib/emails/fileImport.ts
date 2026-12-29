// The contacts_import job (supabase/migrations/196_contact_files.sql, docs/conversion-layout-plan.md Part 3): a CSV
// of up to 250 MB read from storage part by part, never whole. The header row is left out, rows already saved are
// skipped, and each batch of 1,000 rows is cleaned (cleanPeople, dead domains) and saved with contact_file_apply,
// which moves the saved count on in the same transaction. A crash, a deploy or a new round reads the file again from
// the top and skips what's saved, so no one is added twice. It runs in rounds of a few minutes in the bulk lane; the
// last try that fails marks the import failed. The parts are deleted once it's done or failed.

import { budget, call, JobError, type Handler, type Rpc } from "../jobs.ts";
import type { DnsLookup } from "../email/check.ts";
import type { Field } from "./csv.ts";
import { eachCsvRows, personFrom } from "./csvStream.ts";
import { dropDeadDomains } from "./deadDomains.ts";
import { partPath } from "./fileParts.ts";
import { UserError } from "../errors.ts";
import { cleanPeople, type FieldType } from "./people.ts";

/** Rows a batch holds: contact_file_apply takes up to 2,000. */
export const FILE_BATCH = 1000;
/** The most rows one file may hold. */
export const MAX_FILE_ROWS = 1_000_000;
/** How long one round runs before the rest is queued. */
const ROUND_MS = 300_000;
/** The next round waits a moment in the bulk lane. */
const AGAIN_DELAY_S = 1;
export const IMPORT_MAX_ATTEMPTS = 8;
/** How long one part may take to download. */
const PART_TIMEOUT_MS = 120_000;
/** What storage answers for a part that isn't there. */
const GONE: ReadonlySet<number> = new Set([400, 404]);
/** The longest reason kept for a failed import. */
const REASON_MAX = 300;

// Slashes at the end of an address. Matches "//" in "https://x.co//"; rejects "https://x.co".
// https://regex101.com/?flavor=javascript&regex=%2F%2B%24&testString=https%3A%2F%2Fx.co%2F%2F
const TRAILING_SLASHES = /\/+$/;

export type FileImport = {
  id: string;
  workspace_id: string;
  status: "queued" | "running" | "done" | "failed";
  parts: number;
  head: string[];
  fields: Field[];
  rows_done: number;
};

export type Storage = {
  /** Part `n` (from 0) of an import's file. */
  part: (ws: string, id: string, n: number) => Promise<Uint8Array>;
  /** Deletes the import's parts. Best effort: a part left behind is only space. */
  remove: (ws: string, id: string, parts: number) => Promise<void>;
};

export type FileImportOpts = { storage: Storage; /** The workspace's custom fields, so values land in their type. */ fieldTypes?: (ws: string) => Promise<FieldType[]>; dns?: DnsLookup; roundMs?: number; batch?: number };

/** Stops reading the file at a batch's end: the round's time is up. */
class RoundOver extends Error {}

/** Parts in the private imports bucket, read and deleted with the service key. */
export function storageFromEnv(env: NodeJS.ProcessEnv = process.env, fetcher: typeof fetch = fetch): Storage {
  const url = env.SUPABASE_URL?.trim().replace(TRAILING_SLASHES, "");
  const key = (env.SUPABASE_SECRET_KEY || env.SUPABASE_SERVICE_ROLE_KEY)?.trim();
  const auth = () => {
    if (!url || !key) throw new JobError("File storage isn't set up on the worker (SUPABASE_URL and SUPABASE_SECRET_KEY).", { retry: false });
    return { url, headers: { authorization: `Bearer ${key}`, apikey: key } };
  };
  return {
    part: async (ws, id, n) => {
      const a = auth();
      const res = await fetcher(`${a.url}/storage/v1/object/imports/${partPath(ws, id, n)}`, { headers: a.headers, signal: AbortSignal.timeout(PART_TIMEOUT_MS) });
      if (GONE.has(res.status)) throw new JobError("The file is incomplete. Upload it again.", { retry: false });
      if (!res.ok) throw new Error(`File storage answered ${res.status}.`);
      return new Uint8Array(await res.arrayBuffer());
    },
    remove: async (ws, id, parts) => {
      const a = auth();
      const prefixes = Array.from({ length: parts }, (_, n) => partPath(ws, id, n));
      await fetcher(`${a.url}/storage/v1/object/imports`, { method: "DELETE", headers: { ...a.headers, "content-type": "application/json" }, body: JSON.stringify({ prefixes }) }).catch(() => undefined);
    },
  };
}

/** One batch's rows cleaned, and how many each check left out. */
async function cleanBatch(rpc: Rpc, f: FileImport, rows: string[][], types: FieldType[], dns?: DnsLookup) {
  const cleaned = cleanPeople(rows.map((r) => personFrom(f.head, f.fields, r)), types);
  const kept = await dropDeadDomains(rpc, cleaned.rows, { dns });
  return { rows: kept.rows, counts: { skipped: cleaned.skipped, disposable: cleaned.disposable, shared: cleaned.role, fixed: cleaned.fixed, dead: kept.dead, unread: cleaned.unread } };
}

/**
 * Reads the file from the top, skips the header and the rows already saved, and saves the rest in batches. Returns
 * "round" when the round's time ran out with rows left, "done" at the end of the file, or "over" when the import was
 * finished elsewhere.
 */
export async function importRound(rpc: Rpc, f: FileImport, o: FileImportOpts, signal?: AbortSignal): Promise<"done" | "round" | "over" | "too_many"> {
  const types = (await o.fieldTypes?.(f.workspace_id)) ?? [];
  const round = budget(o.roundMs ?? ROUND_MS);
  const size = o.batch ?? FILE_BATCH;
  const state = { part: 0, bytes: 0, seen: -1, done: f.rows_done, pending: [] as string[][], ended: "" as "" | "over" | "too_many" };

  const flush = async () => {
    if (!state.pending.length) return;
    const rows = state.pending;
    state.pending = [];
    const batch = await cleanBatch(rpc, f, rows, types, o.dns);
    const to = state.done + rows.length;
    const r = await call<{ applied: boolean; rows_done: number; over?: boolean }>(rpc, "contact_file_apply", { p_id: f.id, p_from: state.done, p_to: to, p_bytes: state.bytes, p_rows: batch.rows, p_counts: batch.counts });
    if (r.over) {
      state.ended = "over";
      throw new RoundOver();
    }
    // Another run moved on (two workers can't hold one job, but a lost lease can): start again from what's saved.
    if (!r.applied) throw new Error(`The import moved on to row ${r.rows_done} under this run.`);
    state.done = to;
    if (round.over() || signal?.aborted) throw new RoundOver();
  };

  const onRows = async (rows: string[][]) => {
    await rows.reduce(async (prev, row) => {
      await prev;
      state.seen += 1;
      // The header row, then the rows saved by an earlier run.
      if (state.seen === 0 || state.seen <= f.rows_done) return;
      if (state.seen > MAX_FILE_ROWS) {
        state.ended = "too_many";
        await flush();
        throw new RoundOver();
      }
      state.pending.push(row);
      if (state.pending.length >= size) await flush();
    }, Promise.resolve());
  };

  const read = async () => {
    if (state.part >= f.parts) return null;
    const piece = await o.storage.part(f.workspace_id, f.id, state.part);
    state.part += 1;
    state.bytes += piece.byteLength;
    return piece;
  };

  try {
    await eachCsvRows(read, onRows);
    await flush();
    return "done";
  } catch (e) {
    if (!(e instanceof RoundOver)) throw e;
    return state.ended || "round";
  }
}

export const contactsImport =
  (rpc: Rpc, o: FileImportOpts): Handler =>
  async (job, signal) => {
    const id = typeof job.payload.import === "string" ? job.payload.import : "";
    const ws = job.workspace_id;
    if (!id || !ws) throw new JobError("contacts_import needs an import", { retry: false });
    const rows = await call<FileImport[] | null>(rpc, "contact_file_get", { p_id: id });
    const f = rows?.[0];
    if (!f || f.status === "done" || f.status === "failed") return;
    const end = async (error: string | null) => {
      await call(rpc, "contact_file_finish", { p_id: id, p_error: error });
      await o.storage.remove(ws, id, f.parts);
    };
    try {
      const r = await importRound(rpc, f, o, signal);
      if (r === "done") return end(null);
      if (r === "too_many") return end("This file has over 1,000,000 rows. The first million were imported. Import the rest as a separate file.");
      // Stopped (a deploy, or a lost lease): the worker puts the job back in line, and it goes on from what's saved.
      if (signal.aborted) throw new Error("The worker is stopping.");
      if (r === "round") {
        await call(rpc, "enqueue_job", { p_workspace: ws, p_kind: "contacts_import", p_key: id, p_payload: { import: id, lane: "bulk" }, p_delay_s: AGAIN_DELAY_S, p_max_attempts: IMPORT_MAX_ATTEMPTS });
      }
    } catch (e) {
      // Stopping isn't the import's failure, even on the last try.
      if (signal.aborted) throw e;
      const msg = String((e as Error).message ?? e).slice(0, REASON_MAX);
      // A row nobody can read (a UserError) won't read better the next time.
      const final = (e instanceof JobError && !e.retry) || e instanceof UserError || job.attempts >= job.max_attempts;
      if (!final) throw e;
      await end(msg);
      throw new JobError(msg, { retry: false });
    }
  };
