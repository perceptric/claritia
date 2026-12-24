"use client";

// One transactional email's settings (docs/transactional-build.md): who it's from and where replies go (blank keeps
// the workspace's), its sample data, and its two switches. Everything saves as you leave a field.

import { useState } from "react";
import { neededData } from "@/lib/workflows/merge";
import { readSample, type TxUsage } from "@/lib/emails/txWords";
import type { DomainsView } from "@/lib/email/domainWords";
import { FieldName } from "../../fieldIcons";
import { Select, type Option } from "../../Select";
import { Sheet } from "../../Sheet";
import { Badge, ErrorNote, errorText, Field, Input, invalidate, must, Toggle, type ViewProps } from "../../ui";
import { sourceHtml, type CanvasKit } from "../canvas/preview";
import { Group, senderOf, type TxEmail, type TxRow } from "./shared";

const JSON_INDENT = 2;
const ROWS = 8;
const ADD = "+add";
const split = (email: string): [string, string] => {
  const at = email.lastIndexOf("@");
  return at < 0 ? [email, ""] : [email.slice(0, at), email.slice(at + 1)];
};

type Values = Partial<{ from_name: string; from_email: string; reply_to: string; hide_data: boolean; marketing: boolean }>;

export function SettingsSheet({ sb, ws, role, navigate, email, usage, domains, row, kits, onClose }: Pick<ViewProps, "sb" | "ws" | "role" | "navigate"> & { email: TxEmail; usage: TxUsage; domains: DomainsView; row: TxRow | null; kits: CanvasKit[]; onClose: () => void }) {
  const from = senderOf(email, usage);
  const tester = domains.test_sender;
  const [name, setName] = useState(email.from_name ?? "");
  const [reply, setReply] = useState(email.reply_to ?? "");
  const [local, setLocal] = useState(split(from.email)[0]);
  const [domain, setDomain] = useState(split(from.email)[1]);
  const [text, setText] = useState(() => JSON.stringify(row?.sample_data ?? {}, null, JSON_INDENT));
  const [sampleError, setSampleError] = useState("");
  const [error, setError] = useState("");
  const [flags, setFlags] = useState({ hide: email.hide_data, marketing: email.marketing });

  const refresh = () => {
    invalidate(`tx_emails:${ws.id}`);
    invalidate(`sending_domains:${ws.id}`);
  };
  /** True when it saved. */
  const save = async (v: Values): Promise<boolean> => {
    setError("");
    try {
      must(await sb.rpc("transactional_settings", { p_ws: ws.id, p_id: email.id, p_values: v }));
      refresh();
      return true;
    } catch (e) {
      setError(errorText(e));
      return false;
    }
  };
  const testing = !!tester && `${local}@${domain}` === tester;
  const saveFrom = (l: string, d: string) => {
    const next = l.trim() && d ? `${l.trim().toLowerCase()}@${d}` : "";
    if (next === from.email) return;
    void save({ from_email: next === usage.from_email ? "" : next });
  };
  const pickDomain = (d: string) => {
    if (d === ADD) return navigate("emails", "domains");
    if (tester && d === tester) {
      const [l, host] = split(tester);
      setLocal(l);
      setDomain(host);
      return saveFrom(l, host);
    }
    // Leaving the test sender: its name before the @ isn't theirs to keep.
    const l = testing || !local.trim() ? "hello" : local;
    setLocal(l);
    setDomain(d);
    saveFrom(l, d);
  };
  const flip = async (k: "hide" | "marketing", on: boolean) => {
    const was = flags;
    setFlags({ ...was, [k]: on });
    if (!(await save(k === "hide" ? { hide_data: on } : { marketing: on }))) setFlags(was);
  };
  const saveSample = async () => {
    const r = readSample(text);
    if ("error" in r) return setSampleError(r.error);
    setSampleError("");
    if (JSON.stringify(r.data) === JSON.stringify(row?.sample_data ?? {})) return;
    try {
      must(await sb.rpc("transactional_sample_save", { p_ws: ws.id, p_id: email.id, p_sample: r.data }));
      invalidate(`tx_row:${ws.id}:${email.id}`);
      invalidate(`email_canvas:tx:${email.id}`);
    } catch (e) {
      setSampleError(errorText(e));
    }
  };

  const listed = domains.domains.some((d) => d.domain === domain);
  const options: Option<string>[] = [
    ...domains.domains.map((d) => ({ value: d.domain, label: d.domain, ...(d.tx_ready ? {} : { hint: "Not ready" }) })),
    ...(domain && !listed && !testing ? [{ value: domain, label: domain }] : []),
    ...(tester ? [{ value: tester, label: split(tester)[1], hint: "Test sender. Sends to team members only." }] : []),
    ...(role === "owner" ? [{ value: ADD, label: "Add domain" }] : []),
  ];
  const typed = readSample(text);
  const have = "data" in typed ? typed.data : (row?.sample_data ?? {});
  const gone = row ? neededData(row.subject, row.preheader ?? "", sourceHtml(row, kits)).filter((k) => !(k in have)) : [];

  return (
    <Sheet title="Settings" onClose={onClose}>
      <div className="flex min-w-0 flex-col gap-7 p-5">
        <ErrorNote message={error} />
        <Group title="From">
          <div className="flex min-w-0 flex-col gap-4">
            <Field label="Name">
              <Input value={name} placeholder={usage.from_name ?? "Your company"} maxLength={100} onChange={(e) => setName(e.target.value)} onBlur={() => name.trim() !== (email.from_name ?? "") && void save({ from_name: name.trim() })} />
            </Field>
            <div className="flex min-w-0 flex-col gap-1.5">
              <FieldName>From address</FieldName>
              <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                <div className="min-w-28 flex-1">
                  <Input value={local} disabled={testing} aria-label="Address before the @" placeholder="hello" autoCapitalize="none" spellCheck={false} onChange={(e) => setLocal(e.target.value.replace(/[@\s]/g, ""))} onBlur={() => saveFrom(local, domain)} />
                </div>
                <span className="text-[13px] text-muted">@</span>
                <Select<string> value={testing ? tester! : domain} options={options} onChange={pickDomain} ariaLabel="Sending domain" placeholder="Select a domain" align="right" className="h-9 min-w-0 rounded-sm px-3 shadow-outline" />
              </div>
            </div>
            <Field label="Reply-to address">
              <Input value={reply} placeholder={usage.reply_to ?? from.email} autoCapitalize="none" spellCheck={false} onChange={(e) => setReply(e.target.value)} onBlur={() => reply.trim() !== (email.reply_to ?? "") && void save({ reply_to: reply.trim() })} />
            </Field>
          </div>
        </Group>
        <Group title="Sample data">
          <textarea aria-label="Sample data" value={text} onChange={(e) => setText(e.target.value)} onBlur={() => void saveSample()} rows={ROWS} spellCheck={false} className="w-full resize-y rounded-md bg-card px-3 py-2 font-mono text-[13px] leading-[1.6] text-ink shadow-input outline-none" />
          <ErrorNote message={sampleError} />
          {gone.length ? (
            <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-[13px] text-muted">
              Missing from sample data:
              {gone.map((k) => (
                <Badge key={k} tone="amber">
                  {k}
                </Badge>
              ))}
            </div>
          ) : null}
        </Group>
        <Group title="Sending">
          <div className="flex flex-col gap-3 text-[13px]">
            <div className="flex items-center justify-between gap-3">
              <span>Hide data in Logs</span>
              <Toggle on={flags.hide} onChange={(on) => void flip("hide", on)} label="Hide data in Logs" />
            </div>
            <div className="flex items-center justify-between gap-3">
              <span>Apply marketing preferences</span>
              <Toggle on={flags.marketing} onChange={(on) => void flip("marketing", on)} label="Apply marketing preferences" />
            </div>
          </div>
        </Group>
      </div>
    </Sheet>
  );
}
