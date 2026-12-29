"use client";

// Import people to a list (docs/email-studio-plan.md, the Brew comparison, step 2): a CSV file dropped or picked, its
// columns matched to fields by their headers (each match can be changed), or people pasted one a line. With whether
// they agreed to get email. The server cleans the addresses, leaves out repeats and throwaway addresses, and keeps
// the import in the history (/api/emails/import). A file over 20 MB or 5,000 rows, up to 250 MB, is uploaded in parts
// and read by a job (docs/conversion-layout-plan.md Part 3): only its first 64 KB is read here, for the columns.
// v4 K10: a list import also takes tags ("Imported" and the day by default) and Blank cells clear fields for the
// picked columns.

import type { Session, SupabaseClient } from "@supabase/supabase-js";
import { useRef, useState } from "react";
import { sniffEncoding } from "@/lib/contacts/csv";
import { FIELD_LABEL, guessFields, keyedHead, MAX_CUSTOM, MAX_ROWS, parseCsv, peopleFrom, type Csv, type Field } from "@/lib/emails/csv";
import { MAX_FILE_BYTES, PART_BYTES, partCount, partPath } from "@/lib/emails/fileParts";
import { blankClear, cleanTags, importTag } from "@/lib/emails/importExtras";
import { Upload } from "../../Icons";
import { fieldsKey } from "./AudienceSetup";
import { tell } from "../Dialogs";
import { toast } from "../Toaster";
import { Select } from "../Select";
import { Wizard } from "../Wizard";
import { PeoplePicture, PersonPicture } from "../WizardPictures";
import { Button, Checkbox, ErrorNote, errorText, Field as Labeled, Input, invalidate, must, postJson } from "../ui";

type Result = { added: number; held: number; skipped: number; disposable: number; shared: number; dead?: number; fixed?: number; unread?: number };
const n = (x: number) => x.toLocaleString("en-US");
const FIELDS = (Object.keys(FIELD_LABEL) as Field[]).map((f) => ({ value: f, label: FIELD_LABEL[f] }));
/** Fields the person's own row shows as their name, or not at all. */
const NAMES = new Set<Field>(["first_name", "last_name", "full_name", "skip"]);
const PERSON_LINES = 7;
/** Files up to this size are read whole here; bigger ones go in parts to the import job. */
const SMALL_BYTES = 20_000_000;
/** How much of a big file is read here for its columns and examples. */
const HEAD_BYTES = 65_536;
/** Workbooks, which aren't text: they have to be saved as CSV first. */
const WORKBOOKS = [".xlsx", ".xls", ".numbers"];
const PART_TRIES = 3;
const MB = 1024 * 1024;
const size = (b: number) => `${(b / MB).toLocaleString("en-US", { maximumFractionDigits: 1 })} MB`;

type Picked = { name: string; csv: Csv; fields: Field[]; size: number; rows: number | null; blob: File };

/** With `sb`, a list import takes big files. */
/** What's typed so far, for the picture: "ana@example.com, Ana, Diaz" a line. */
const pasted = (text: string) =>
  text
    .split("\n")
    .map((l) => l.split(",").map((c) => c.trim()))
    .filter(([email]) => email?.includes("@"))
    .slice(0, 6)
    .map(([email, ...names]) => ({ name: names.slice(0, 2).join(" ").trim(), line: email }));

export function ImportSheet({ session, sb, ws, list, onClose, onDone }: { session: Session; sb?: SupabaseClient; ws: string; list: { id: string; name: string }; onClose: () => void; onDone: () => void }) {
  const [mode, setMode] = useState<"file" | "paste">("file");
  const [file, setFile] = useState<Picked | null>(null);
  const [sent, setSent] = useState<{ done: number; parts: number } | null>(null);
  const [text, setText] = useState("");
  const [consent, setConsent] = useState(false);
  const [over, setOver] = useState(false);
  const [tagText, setTagText] = useState(() => importTag());
  const [clearBlank, setClearBlank] = useState(false);
  const tags = cleanTags(tagText.split(","));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const input = useRef<HTMLInputElement>(null);

  const bigOk = !!sb;
  const read = (f: File | undefined) => {
    if (!f) return;
    setError("");
    if (WORKBOOKS.some((x) => f.name.toLowerCase().endsWith(x))) return setError("This is a spreadsheet file. Save it as CSV, then import it.");
    if (f.size > (bigOk ? MAX_FILE_BYTES : SMALL_BYTES)) return setError(bigOk ? "This file exceeds 250 MB. Split it and import each part." : "This file exceeds 20 MB. Split it and import each part.");
    const pick = (text: string, whole: boolean) => {
      const csv = parseCsv(text, !whole);
      // Only the start of a big file is read here: its last row may be cut short, so it's left out of the examples.
      const shown = whole ? csv : { head: csv.head, rows: csv.rows.slice(0, -1) };
      if (!shown.head.length || !shown.rows.length) return setError("This file has no rows below the header.");
      setFile({ name: f.name.slice(0, 200), csv: shown, fields: guessFields(shown.head), size: f.size, rows: whole ? shown.rows.length : null, blob: f });
    };
    const whole = f.size <= SMALL_BYTES;
    // Excel saves UTF-8, UTF-16 or Windows-1252: the bytes tell which.
    (whole ? f : f.slice(0, HEAD_BYTES)).arrayBuffer().then(
      (b) => {
        try {
          pick(new TextDecoder(sniffEncoding(new Uint8Array(b))).decode(b), whole);
        } catch (e) {
          setError(errorText(e));
        }
      },
      () => setError("This file couldn't be read."),
    );
  };
  const setField = (i: number, f: Field) =>
    setFile((x) => {
      if (!x) return x;
      // One column per field: picking a field another column has moves that one to Custom field.
      const fields = x.fields.map((g, j) => (j === i ? f : f !== "custom" && f !== "skip" && g === f ? "custom" : g));
      return { ...x, fields };
    });
  const noEmail = !!file && !file.fields.includes("email");
  const big = !!file && bigOk && (file.rows === null || file.rows > MAX_ROWS);
  const tooMany = !!file && !big && (file.rows ?? 0) > MAX_ROWS;
  const tooManyCustom = !!file && file.fields.filter((f) => f === "custom").length > MAX_CUSTOM;
  const ready = (mode === "file" ? !!file && !noEmail && !tooMany && !tooManyCustom : !!text.trim());
  const extras = (f: Picked | null) => ({ tags, blankClears: clearBlank && f ? blankClear(f.csv.head, f.fields) : null });
  /** Each custom column's field, made when it's new; the columns are then named by their field's key. */
  const withFields = async (f: Picked): Promise<Picked> => {
    const labels = f.csv.head.filter((_, i) => f.fields[i] === "custom");
    if (!sb || !labels.length) return f;
    const keys = must(await sb.rpc("import_fields", { p_ws: ws, p_labels: labels })) as string[];
    invalidate(fieldsKey(ws));
    return { ...f, csv: { ...f.csv, head: keyedHead(f.csv.head, f.fields, keys) } };
  };

  /** A big file: its parts go to storage, then the import job takes it from there. */
  const goBig = async (f: Picked, db: SupabaseClient) => {
    const id = crypto.randomUUID();
    const parts = partCount(f.size);
    const put = async (i: number, tries: number): Promise<void> => {
      const { error: e } = await db.storage.from("imports").upload(partPath(ws, id, i), f.blob.slice(i * PART_BYTES, (i + 1) * PART_BYTES), { upsert: true, contentType: "text/csv" });
      if (!e) return;
      if (tries > 1) return put(i, tries - 1);
      throw new Error("The file couldn't be uploaded. Check your connection and try again.");
    };
    setSent({ done: 0, parts });
    await Array.from({ length: parts }, (_, i) => i).reduce(async (prev, i) => {
      await prev;
      await put(i, PART_TRIES);
      setSent({ done: i + 1, parts });
    }, Promise.resolve());
    must(await db.rpc("contact_file_start", { p_ws: ws, p_id: id, p_list: list.id, p_file_name: f.name, p_size: f.size, p_parts: parts, p_head: f.csv.head, p_fields: f.fields, p_consent: consent, p_tags: tags, p_topic: null, p_clear: extras(f).blankClears }));
    toast(`Importing ${f.name}`);
    onDone();
  };

  const go = async () => {
    setBusy(true);
    setError("");
    try {
      const f = mode === "file" && file ? await withFields(file) : null;
      if (big && f && sb) return await goBig(f, sb);
      const body = f ? { rows: peopleFrom(f.csv, f.fields), fileName: f.name } : { text };
      const r = await postJson<Result>(session, "/api/emails/import", { workspaceId: ws, listId: list.id, consent, ...body, ...extras(f) });
      const notes = [
        r.held ? `${n(r.held)} ${r.held === 1 ? "contact requires" : "contacts require"} owner approval because consent wasn't recorded.` : "",
        r.skipped ? `${n(r.skipped)} ${r.skipped === 1 ? "row was invalid or a duplicate" : "rows were invalid or duplicates"}.` : "",
        r.disposable ? `${n(r.disposable)} disposable ${r.disposable === 1 ? "address was" : "addresses were"} excluded.` : "",
        r.dead ? `${n(r.dead)} ${r.dead === 1 ? "address was" : "addresses were"} excluded: the domain doesn't accept email.` : "",
        r.fixed ? `${n(r.fixed)} misspelled ${r.fixed === 1 ? "domain was" : "domains were"} corrected, such as gmial.com to gmail.com.` : "",
        r.shared ? `${n(r.shared)} ${r.shared === 1 ? "is a role-based address" : "are role-based addresses"}, such as info@.` : "",
        r.unread ? `${n(r.unread)} ${r.unread === 1 ? "value" : "values"} didn't fit ${r.unread === 1 ? "its field" : "their fields"} and ${r.unread === 1 ? "was" : "were"} left out.` : "",
      ].filter(Boolean);
      if (notes.length) await tell(r.held ? "Awaiting owner approval" : `Added ${n(r.added)}`, notes.join(" "));
      else toast(`Added ${n(r.added)}`);
      onDone();
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
      setSent(null);
    }
  };

  // Matching columns needs the whole page.
  const mapping = mode === "file" && !!file;
  // The file's first person, as they'll be once the columns are matched.
  const cell = (f: Field) => {
    const i = file?.fields.indexOf(f) ?? -1;
    return i < 0 ? "" : (file?.csv.rows.find((r) => r[i])?.[i] ?? "");
  };
  const person = cell("full_name") || [cell("first_name"), cell("last_name")].filter(Boolean).join(" ");
  const kept = (file?.csv.head ?? []).flatMap((h, i) => {
    const f = file?.fields[i] ?? "skip";
    return NAMES.has(f) ? [] : [{ label: f === "custom" ? h : FIELD_LABEL[f], value: file?.csv.rows.find((r) => r[i])?.[i] ?? "", strong: f === "email" }];
  });
  return (
    <Wizard
      title={`Import to ${list.name}`}
      onClose={onClose}
      size={mapping ? "wide" : "md"}
      stage={mapping ? <PersonPicture name={person} lines={kept.slice(0, PERSON_LINES)} /> : <PeoplePicture title={list.name} rows={mode === "paste" ? pasted(text) : []} />}
      footer={
        <>
          <Button onClick={() => void go()} busy={busy} disabled={!ready}>
            {sent ? (sent.done < sent.parts ? `Uploading ${n(sent.done + 1)} of ${n(sent.parts)}…` : "Starting…") : busy ? "Importing…" : file && mode === "file" && file.rows !== null ? `Import ${n(file.rows)}` : "Import"}
          </Button>
          <Button variant="plain" onClick={() => (setMode(mode === "file" ? "paste" : "file"), setError(""))}>
            {mode === "file" ? "Paste contacts instead" : "Use a CSV file"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {mode === "paste" ? (
          <textarea value={text} onChange={(e) => setText(e.target.value)} placeholder={"ana@example.com, Ana, Diaz\nben@example.com, Ben"} aria-label="Contacts, one per line" rows={12} className="w-full rounded-lg bg-card p-3 font-mono text-[13px] text-ink shadow-input outline-none" />
        ) : !file ? (
          <>
            <button
              type="button"
              onClick={() => input.current?.click()}
              onDragOver={(e) => (e.preventDefault(), setOver(true))}
              onDragLeave={() => setOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setOver(false);
                read(e.dataTransfer.files[0]);
              }}
              className={`flex flex-col items-center justify-center gap-2 rounded-xl px-4 py-10 min-h-[260px] text-center transition-[background,box-shadow] duration-[140ms] ${over ? "bg-signal-pale shadow-[inset_0_0_0_1.5px_var(--color-signal)]" : "bg-paper shadow-[inset_0_0_0_1.5px_var(--color-line)] hover:bg-hover"}`}
            >
              <Upload size={20} className="text-muted" />
              <span className="font-medium text-ink">Drop a CSV file here</span>
              <span className="text-[13px] text-muted">or select a file</span>
            </button>
            <input ref={input} type="file" accept=".csv,text/csv,text/plain" hidden onChange={(e) => read(e.target.files?.[0])} />
          </>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-[10px] bg-card px-3.5 py-2.5 shadow-rest">
              <span className="min-w-0 font-medium wrap-anywhere text-ink">{file.name}</span>
              <span className="text-muted tabular-nums">{file.rows !== null ? `${n(file.rows)} rows` : size(file.size)}</span>
              <span className="flex-1" />
              <Button size="sm" variant="plain" onClick={() => setFile(null)}>
                Choose another file
              </Button>
            </div>
            <div className="overflow-x-auto rounded-[10px] bg-card shadow-rest">
              <table className="w-full border-collapse text-[13px] [&_tbody_tr:last-child_td]:border-b-0">
                <thead>
                  <tr className="text-left text-[12px] text-muted">
                    <th className="border-b border-line px-3.5 py-2 font-medium">Column in the file</th>
                    <th className="border-b border-line px-3.5 py-2 font-medium">Example</th>
                    <th className="border-b border-line px-3.5 py-2 font-medium">Maps to</th>
                  </tr>
                </thead>
                <tbody>
                  {file.csv.head.map((h, i) => (
                    <tr key={`${i}${h}`}>
                      <td className="border-b border-line px-3.5 py-2 align-middle font-medium break-words text-ink">{h}</td>
                      <td className="max-w-[220px] border-b border-line px-3.5 py-2 align-middle text-[13px] wrap-anywhere text-muted">{file.csv.rows.find((r) => r[i])?.[i] ?? ""}</td>
                      <td className="border-b border-line px-3.5 py-2 align-middle">
                        <Select<Field> ariaLabel={`Field for ${h}`} value={file.fields[i] ?? "skip"} onChange={(f) => setField(i, f)} options={FIELDS} menuWidth={180} className="h-8 w-full min-w-[150px] rounded-md bg-card px-2.5 text-[13px] text-ink shadow-input" />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
        <Labeled label="Tags">
          <Input value={tagText} onChange={(e) => setTagText(e.target.value)} placeholder="Separate tags with commas" />
        </Labeled>
        {mode === "file" && file ? (
          <Checkbox on={clearBlank} onChange={setClearBlank}>
            Overwrite fields with blank values
          </Checkbox>
        ) : null}
        <Checkbox on={consent} onChange={setConsent}>
          These contacts consented to receive email
        </Checkbox>
        {consent ? null : <p className="-mt-2 text-[13px] text-muted">Without consent, most contacts can&apos;t get marketing email.</p>}
        <ErrorNote message={error || (mode === "file" && noEmail ? "Select the column that contains email addresses." : mode === "file" && tooMany ? `This file has ${n(file!.rows ?? 0)} rows. Import up to 5,000 at a time.` : mode === "file" && tooManyCustom ? `Map up to ${MAX_CUSTOM} columns to custom fields. Set the others to Exclude.` : "")} />
      </div>
    </Wizard>
  );
}
