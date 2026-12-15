"use client";

// The readers behind a number (docs/transactional-newsletter-v4-plan.md K19): a post's opens, clicks or bounces, or a
// Stats chart's group, in a side panel with a search, Tag them, Add to list and Export.

import { useState } from "react";
import { Download, Plus, Users } from "../../Icons";
import { askText } from "../Dialogs";
import { Select } from "../Select";
import { Sheet } from "../Sheet";
import { toast } from "../Toaster";
import { Button, ErrorNote, errorText, Input, must, useDebounced, useQuery, type ViewProps } from "../ui";
import { n } from "./newsletterParts";

export type Person = { contact_id: string; email: string | null; name: string | null; at: string | null };
export type People = { total: number; rows: Person[] };

const PAGE = 50;
const EXPORT_MAX = 5000;
const NEW_LIST = "__new";
const FILE_NAME_CHARS = 60;
// A CSV cell that needs quotes: 'a,b' and 'say "hi"' match; "plain" doesn't.
// https://regex101.com/?regex=%5B%22%2C%5Cn%5D&testString=a%2Cb%0Asay%20%22hi%22%0Aplain
const NEEDS_QUOTES = /[",\n]/;
// Each double quote, doubled inside a quoted cell: 'say "hi"' matches twice; "plain" doesn't.
// https://regex101.com/?regex=%22&flags=g&testString=say%20%22hi%22%0Aplain
const QUOTE = /"/g;
// Characters a file name can't keep: "Week 1: news" matches " " and ": "; "week-1" doesn't.
// https://regex101.com/?regex=%5B%5E%5Cw-%5D%2B&flags=g&testString=Week%201%3A%20news%0Aweek-1
const NOT_FILE = /[^\w-]+/g;
const csvCell = (s: string) => (NEEDS_QUOTES.test(s) ? `"${s.replace(QUOTE, '""')}"` : s);
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "");

/** A CSV file of people, downloaded. */
export function downloadCsv(name: string, lines: string[][]) {
  const url = URL.createObjectURL(new Blob([`${lines.map((l) => l.map(csvCell).join(",")).join("\n")}\n`], { type: "text/csv" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `${name.replace(NOT_FILE, "-").slice(0, FILE_NAME_CHARS) || "people"}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function PeoplePanel({
  sb,
  ws,
  title,
  queryKey,
  load,
  act,
  onClose,
}: Pick<ViewProps, "sb" | "ws"> & {
  title: string;
  queryKey: string;
  load: (q: string, limit: number) => Promise<People>;
  act: (action: "tag" | "list", value: string) => Promise<number>;
  onClose: () => void;
}) {
  const [search, setSearch] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const q = useDebounced(search.trim());
  const people = useQuery(`${queryKey}:${q}:${limit}`, () => load(q, limit), { staleMs: 0 });
  const lists = useQuery(`lists:${ws.id}`, async () => must(await sb.from("lists").select("id, name").eq("workspace_id", ws.id).order("name")) as { id: string; name: string }[]);
  const p = people.data;
  const run = async (what: string, fn: () => Promise<string>) => {
    setBusy(what);
    setError("");
    try {
      toast({ text: await fn() });
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy("");
    }
  };
  const tag = async () => {
    const t = (await askText("Tag them", { placeholder: "Tag", ok: "Tag" }))?.trim();
    if (t) await run("tag", async () => `Tagged ${n(await act("tag", t))}`);
  };
  const addTo = async (id: string) => {
    const value = id === NEW_LIST ? (await askText("New list", { placeholder: "Name", ok: "Add" }))?.trim() : id;
    if (value) await run("list", async () => `Added ${n(await act("list", value))}`);
  };
  const exportCsv = () =>
    run("export", async () => {
      const all = await load(q, EXPORT_MAX);
      downloadCsv(title, [["Email", "Name", "Time"], ...all.rows.map((r) => [r.email ?? "", r.name ?? "", r.at ?? ""])]);
      return `Exported ${n(all.rows.length)}`;
    });
  const none = !p?.total;
  return (
    <Sheet title={title} onClose={onClose} wide>
      <div className="flex min-w-0 flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Input value={search} placeholder="Search by email" aria-label="Search by email" className="!w-56 min-w-0" onChange={(e) => (setLimit(PAGE), setSearch(e.target.value))} />
          <span className="text-[12.5px] text-muted tabular-nums">{p ? `${n(p.total)} ${p.total === 1 ? "person" : "people"}` : ""}</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="ghost" size="sm" onClick={() => void tag()} busy={busy === "tag"} disabled={none || !!busy}>
            <Plus size={13} /> Tag them
          </Button>
          <Select<string>
            value=""
            ariaLabel="Add to list"
            placeholder="Add to list"
            plainPlaceholder
            down
            disabled={none || !!busy}
            className="w-40"
            options={[...(lists.data ?? []).map((l) => ({ value: l.id, label: l.name })), { value: NEW_LIST, label: "New list…" }]}
            onChange={(id) => void addTo(id)}
          />
          <Button variant="ghost" size="sm" onClick={() => void exportCsv()} busy={busy === "export"} disabled={none || !!busy}>
            <Download size={13} /> Export
          </Button>
        </div>
        <ErrorNote message={error || people.error || ""} onClose={() => setError("")} />
        <ul className="flex min-w-0 flex-col rounded-xl bg-card shadow-rest">
          {p?.rows.map((r) => (
            <li key={r.contact_id} className="flex min-w-0 items-center gap-3 border-t border-line px-4 py-2.5 first:border-t-0">
              <span className="flex min-w-0 flex-1 flex-col">
                <span title={r.email ?? ""} className="truncate text-[13.5px] text-ink">{r.name || r.email}</span>
                {r.name ? <span title={r.email ?? ""} className="truncate text-[12px] text-muted">{r.email}</span> : null}
              </span>
              <span className="shrink-0 text-[12px] text-muted tabular-nums">{when(r.at)}</span>
            </li>
          ))}
          {p && !p.rows.length ? (
            <li className="flex items-center gap-2 px-4 py-6 text-[13px] text-muted">
              <Users size={14} /> Nobody here
            </li>
          ) : null}
        </ul>
        {p && p.rows.length < p.total ? (
          <Button variant="ghost" size="sm" className="self-center" onClick={() => setLimit((x) => x + PAGE)} busy={!people.loaded}>
            Show more
          </Button>
        ) : null}
      </div>
    </Sheet>
  );
}
