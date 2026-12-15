"use client";

// Import people to a list (docs/email-studio-plan.md, the Brew comparison, step 2): a CSV file dropped or picked, its
// columns matched to fields by their headers (each match can be changed), or people pasted one a line. With whether
// they agreed to get email. The server cleans the addresses, leaves out repeats and throwaway addresses, and keeps
// the import in the history (/api/emails/import). A file over 20 MB or 5,000 rows, up to 250 MB, is uploaded in parts
// and read by a job (docs/conversion-layout-plan.md Part 3): only its first 64 KB is read here, for the columns.
// v4 K10: a list import also takes tags ("Imported" and the day by default), a newsletter to add people to (with
// consent), and Blank cells clear fields for the picked columns.

import type { Session, SupabaseClient } from "@supabase/supabase-js";
import { useRef, useState } from "react";
import { FIELD_LABEL, guessFields, MAX_ROWS, parseCsv, peopleFrom, type Csv, type Field } from "@/lib/emails/csv";
import { MAX_FILE_BYTES, PART_BYTES, partCount, partPath } from "@/lib/emails/fileParts";
import { blankClear, cleanTags, importTag } from "@/lib/emails/importExtras";
import { Upload } from "../../Icons";
import { tell } from "../Dialogs";
import { toast } from "../Toaster";
import { Select } from "../Select";
import { Sheet } from "../Sheet";
import { Button, Checkbox, ErrorNote, errorText, Field as Labeled, Input, must, postJson, useQuery } from "../ui";

type Result = { added: number; joined?: number; held: number; skipped: number; disposable: number; shared: number; dead?: number; fixed?: number };
const n = (x: number) => x.toLocaleString("en-US");
const FIELDS = (Object.keys(FIELD_LABEL) as Field[]).map((f) => ({ value: f, label: FIELD_LABEL[f] }));
/** Files up to this size are read whole here; bigger ones go in parts to the import job. */
const SMALL_BYTES = 20_000_000;
/** How much of a big file is read here for its columns and examples. */
const HEAD_BYTES = 65_536;
const PART_TRIES = 3;
const MB = 1024 * 1024;
const size = (b: number) => `${(b / MB).toLocaleString("en-US", { maximumFractionDigits: 1 })} MB`;

type Picked = { name: string; csv: Csv; fields: Field[]; size: number; rows: number | null; blob: File };

/**
 * With `topic`, the people join that newsletter (Subscribers › Add) and must have agreed to get it. With `sb`, a list
 * import takes big files.
 */
export function ImportSheet({ session, sb, ws, list, topic, onClose, onDone }: { session: Session; sb?: SupabaseClient; ws: string; list: { id: string; name: string }; topic?: string; onClose: () => void; onDone: () => void }) {
  const [mode, setMode] = useState<"file" | "paste">("file");
  const [file, setFile] = useState<Picked | null>(null);
  const [sent, setSent] = useState<{ done: number; parts: number } | null>(null);
  const [text, setText] = useState("");
  const [consent, setConsent] = useState(false);
  const [over, setOver] = useState(false);
  const [tagText, setTagText] = useState(() => importTag());
  const [newsletter, setNewsletter] = useState("");
  const [clearBlank, setClearBlank] = useState(false);
  const pubs = useQuery(`import_newsletters:${ws}`, async () => (sb && !topic ? (must(await sb.from("publications").select("topic_id, topics(name)").eq("workspace_id", ws)) as unknown as { topic_id: string; topics: { name: string } | null }[]) : []));
  const newsletters = [{ value: "", label: "No newsletter" }, ...(pubs.data ?? []).map((x) => ({ value: x.topic_id, label: x.topics?.name ?? "Newsletter" }))];
  const tags = cleanTags(tagText.split(","));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const input = useRef<HTMLInputElement>(null);

  const bigOk = !!sb && !topic;
  const read = (f: File | undefined) => {
    if (!f) return;
    setError("");
    if (f.size > (bigOk ? MAX_FILE_BYTES : SMALL_BYTES)) return setError(bigOk ? "That file is over 250 MB. Split it and import each part." : "That file is over 20 MB. Split it and import each part.");
    const pick = (text: string, whole: boolean) => {
      const csv = parseCsv(text);
      // Only the start of a big file is read here: its last row may be cut short, so it's left out of the examples.
      const shown = whole ? csv : { head: csv.head, rows: csv.rows.slice(0, -1) };
      if (!shown.head.length || !shown.rows.length) return setError("That file has no rows under its header.");
      setFile({ name: f.name.slice(0, 200), csv: shown, fields: guessFields(shown.head), size: f.size, rows: whole ? shown.rows.length : null, blob: f });
    };
    if (f.size > SMALL_BYTES) {
      f.slice(0, HEAD_BYTES).text().then((t) => pick(t, false), () => setError("That file couldn't be read."));
      return;
    }
    const r = new FileReader();
    r.onload = () => pick(String(r.result ?? ""), true);
    r.onerror = () => setError("That file couldn't be read.");
    r.readAsText(f);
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
  const ready = (mode === "file" ? !!file && !noEmail && !tooMany : !!text.trim()) && (!topic || consent) && (!newsletter || consent);
  const clears = clearBlank && mode === "file" && file ? blankClear(file.csv.head, file.fields) : null;
  const extras = topic ? {} : { tags, newsletter: newsletter || null, blankClears: clears };

  /** A big file: its parts go to storage, then the import job takes it from there. */
  const goBig = async (f: Picked, db: SupabaseClient) => {
    const id = crypto.randomUUID();
    const parts = partCount(f.size);
    const put = async (i: number, tries: number): Promise<void> => {
      const { error: e } = await db.storage.from("imports").upload(partPath(ws, id, i), f.blob.slice(i * PART_BYTES, (i + 1) * PART_BYTES), { upsert: true, contentType: "text/csv" });
      if (!e) return;
      if (tries > 1) return put(i, tries - 1);
      throw new Error("The file didn't upload. Check your connection and try again.");
    };
    setSent({ done: 0, parts });
    await Array.from({ length: parts }, (_, i) => i).reduce(async (prev, i) => {
      await prev;
      await put(i, PART_TRIES);
      setSent({ done: i + 1, parts });
    }, Promise.resolve());
    must(await db.rpc("contact_file_start", { p_ws: ws, p_id: id, p_list: list.id, p_file_name: f.name, p_size: f.size, p_parts: parts, p_head: f.csv.head, p_fields: f.fields, p_consent: consent, p_tags: tags, p_topic: newsletter || null, p_clear: clears }));
    toast(`Importing ${f.name}`);
    onDone();
  };

  const go = async () => {
    setBusy(true);
    setError("");
    try {
      if (big && file && sb) return await goBig(file, sb);
      const body = mode === "file" && file ? { rows: peopleFrom(file.csv, file.fields), fileName: file.name } : { text };
      const r = await postJson<Result>(session, "/api/emails/import", topic ? { workspaceId: ws, topicId: topic, consent, ...body } : { workspaceId: ws, listId: list.id, consent, ...body, ...extras });
      const notes = [
        r.held ? `${n(r.held)} ${r.held === 1 ? "person waits" : "people wait"} for an owner to add them, since they didn't agree to get email.` : "",
        r.skipped ? `${n(r.skipped)} ${r.skipped === 1 ? "row wasn't an email or was a repeat" : "rows weren't emails or were repeats"}.` : "",
        r.disposable ? `${n(r.disposable)} throwaway ${r.disposable === 1 ? "address was" : "addresses were"} left out.` : "",
        r.dead ? `${n(r.dead)} ${r.dead === 1 ? "address was" : "addresses were"} left out: the domain takes no email.` : "",
        r.fixed ? `${n(r.fixed)} misspelled ${r.fixed === 1 ? "domain was" : "domains were"} fixed, like gmial.com to gmail.com.` : "",
        r.shared ? `${n(r.shared)} ${r.shared === 1 ? "is a shared inbox" : "are shared inboxes"}, like info@.` : "",
      ].filter(Boolean);
      const added = topic ? (r.joined ?? 0) : r.added;
      if (notes.length) await tell(r.held ? "Waiting for an owner" : `Added ${n(added)}`, notes.join(" "));
      else toast(`Added ${n(added)}`);
      onDone();
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
      setSent(null);
    }
  };

  return (
    <Sheet
      title={topic ? `Add to ${list.name}` : `Import to ${list.name}`}
      onClose={onClose}
      wide={!!file}
      footer={
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button variant="plain" onClick={() => (setMode(mode === "file" ? "paste" : "file"), setError(""))}>
            {mode === "file" ? "Paste instead" : "Use a CSV file"}
          </Button>
          <span className="flex-1" />
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={() => void go()} busy={busy} disabled={!ready}>
            {sent ? (sent.done < sent.parts ? `Uploading ${n(sent.done + 1)} of ${n(sent.parts)}…` : "Starting…") : busy ? "Importing…" : file && mode === "file" && file.rows !== null ? `Import ${n(file.rows)}` : "Import"}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4 p-5">
        {mode === "paste" ? (
          <textarea value={text} onChange={(e) => setText(e.target.value)} placeholder={"ana@example.com, Ana, Diaz\nben@example.com, Ben"} aria-label="People, one a line" rows={12} className="w-full rounded-lg bg-card p-3 font-mono text-[12.5px] text-ink shadow-input outline-none" />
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
              className={`flex flex-col items-center gap-2 rounded-xl px-4 py-10 text-center transition-[background,box-shadow] duration-[140ms] ${over ? "bg-signal-pale shadow-[inset_0_0_0_1.5px_var(--color-signal)]" : "bg-paper shadow-[inset_0_0_0_1.5px_var(--color-line)] hover:bg-hover"}`}
            >
              <Upload size={20} className="text-muted" />
              <span className="font-medium text-ink">Drop a CSV file here</span>
              <span className="text-[12.5px] text-muted">or click to pick one</span>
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
                Pick another file
              </Button>
            </div>
            <div className="overflow-x-auto rounded-[10px] bg-card shadow-rest">
              <table className="w-full border-collapse text-[13px] [&_tbody_tr:last-child_td]:border-b-0">
                <thead>
                  <tr className="text-left text-[12px] text-muted">
                    <th className="border-b border-line px-3.5 py-2 font-medium">Column in the file</th>
                    <th className="border-b border-line px-3.5 py-2 font-medium">Example</th>
                    <th className="border-b border-line px-3.5 py-2 font-medium">Goes to</th>
                  </tr>
                </thead>
                <tbody>
                  {file.csv.head.map((h, i) => (
                    <tr key={`${i}${h}`}>
                      <td className="border-b border-line px-3.5 py-2 align-middle font-medium break-words text-ink">{h}</td>
                      <td className="max-w-[220px] border-b border-line px-3.5 py-2 align-middle text-[12.5px] wrap-anywhere text-muted">{file.csv.rows.find((r) => r[i])?.[i] ?? ""}</td>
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
        {topic ? null : (
          <div className="flex min-w-0 flex-wrap items-end gap-3">
            <div className="min-w-0 flex-1 basis-[220px]">
              <Labeled label="Tags">
                <Input value={tagText} onChange={(e) => setTagText(e.target.value)} placeholder="Comma between tags" />
              </Labeled>
            </div>
            {sb ? (
              <div className="min-w-0 flex-1 basis-[200px]">
                <Labeled label="Add to newsletter">
                  <Select<string> value={newsletter} options={newsletters} onChange={setNewsletter} ariaLabel="Add to newsletter" className="w-full" />
                </Labeled>
              </div>
            ) : null}
          </div>
        )}
        {!topic && mode === "file" && file ? (
          <Checkbox on={clearBlank} onChange={setClearBlank}>
            Blank cells clear fields
          </Checkbox>
        ) : null}
        <Checkbox on={consent} onChange={setConsent}>
          {topic ? `They agreed to get ${list.name}` : "They agreed to get email from us"}
        </Checkbox>
        <ErrorNote message={error || (mode === "file" && noEmail ? "Pick which column holds the email." : mode === "file" && tooMany ? `This file has ${n(file!.rows ?? 0)} rows. Import up to 5,000 at a time.` : "")} />
      </div>
    </Sheet>
  );
}
