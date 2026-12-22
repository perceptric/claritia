"use client";

// Send <email> (docs/transactional-build.md): the call that sends it, ready to paste, for one address or a batch, in
// the language picked, with the options turned on. A key made here can only send.

import { useState } from "react";
import { SEND_OPTIONS, sendSnippet, SNIPPET_LANGS, type SendOption, type SnippetLang } from "@/lib/api/snippets";
import { CopyButton } from "../../CopyButton";
import { CodeBox } from "../../SharePieces";
import { Sheet } from "../../Sheet";
import { Button, ErrorNote, errorText, Field, Input, invalidate, postJson, Segmented, Toggle, type ViewProps } from "../../ui";

type Many = "one" | "batch";
const BATCH = ["ana@example.com", "leo@example.com", "sam@example.com"];
const KEY_NAME_MAX = 60;

/** A new key that may only send: its name, live or test, and the key itself, shown once. */
function NewKey({ session, ws, onClose }: Pick<ViewProps, "session" | "ws"> & { onClose: () => void }) {
  const [name, setName] = useState("");
  const [test, setTest] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [key, setKey] = useState("");
  const make = async () => {
    if (!name.trim()) return setError("Name the key.");
    setBusy(true);
    setError("");
    try {
      setKey((await postJson<{ key: string }>(session, "/api/keys", { workspaceId: ws.id, name: name.trim(), expires: "never", scopes: ["emails:send"], test })).key);
      invalidate(`api_keys:${ws.id}`);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  if (key)
    return (
      <div className="flex min-w-0 flex-col gap-2 rounded-xl bg-card p-4 shadow-rest">
        <span className="text-[13px] font-medium break-words">Copy {name.trim()} now. It won&apos;t show again.</span>
        <div className="flex min-w-0 items-center gap-2">
          <code className="min-w-0 flex-1 font-mono text-[12.5px] break-all">{key}</code>
          <CopyButton text={key} label="Copy key" />
        </div>
        <div>
          <Button size="sm" variant="ghost" onClick={onClose}>
            Done
          </Button>
        </div>
      </div>
    );
  return (
    <div className="flex min-w-0 flex-col gap-4 rounded-xl bg-card p-4 shadow-rest">
      <Field label="Name">
        <Input autoFocus value={name} maxLength={KEY_NAME_MAX} placeholder="Store server" onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && void make()} />
      </Field>
      <div className="flex items-center justify-between gap-3">
        <span className="text-[13px] text-ink">Test key</span>
        <Toggle on={test} onChange={setTest} label="Test key" />
      </div>
      <ErrorNote message={error} />
      <div className="flex flex-wrap justify-end gap-2">
        <Button size="sm" variant="plain" onClick={onClose}>
          Cancel
        </Button>
        <Button size="sm" busy={busy} onClick={() => void make()}>
          Create key
        </Button>
      </div>
    </div>
  );
}

export function ApiSheet({ session, ws, role, email, sample, onClose }: Pick<ViewProps, "session" | "ws" | "role"> & { email: { name: string; slug: string }; sample: Record<string, unknown> | null; onClose: () => void }) {
  const [many, setMany] = useState<Many>("one");
  const [to, setTo] = useState("");
  const [options, setOptions] = useState<SendOption[]>([]);
  const [lang, setLang] = useState<SnippetLang>("curl");
  const [making, setMaking] = useState(false);
  const [opened] = useState(() => Date.now());
  const flip = (o: SendOption) => setOptions((l) => (l.includes(o) ? l.filter((x) => x !== o) : [...l, o]));
  const code = sendSnippet(lang, {
    base: typeof window === "undefined" ? "" : window.location.origin,
    email: email.slug,
    data: sample ?? {},
    to: to.trim() || undefined,
    options,
    now: opened,
    ...(many === "batch" ? { batch: BATCH } : {}),
  });
  return (
    <Sheet title={`Send ${email.name}`} wide onClose={onClose}>
      <div className="flex min-w-0 flex-col gap-5 p-5">
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
          <Segmented<Many>
            size="sm"
            label="How many"
            value={many}
            onChange={setMany}
            options={[
              { value: "one", label: "One email" },
              { value: "batch", label: "Batch" },
            ]}
          />
          {role === "owner" && !making ? (
            <Button size="sm" variant="ghost" onClick={() => setMaking(true)}>
              New key
            </Button>
          ) : null}
        </div>
        {making ? <NewKey session={session} ws={ws} onClose={() => setMaking(false)} /> : null}
        {many === "one" ? (
          <>
            <Field label="To">
              <Input value={to} onChange={(e) => setTo(e.target.value)} placeholder="ana@example.com" autoCapitalize="none" spellCheck={false} />
            </Field>
            <div role="group" aria-label="Options" className="flex min-w-0 flex-wrap gap-1.5">
              {SEND_OPTIONS.map((o) => {
                const on = options.includes(o.id);
                return (
                  <button key={o.id} type="button" aria-pressed={on} onClick={() => flip(o.id)} className={`press inline-flex h-7 items-center rounded-sm px-2.5 text-[12.5px] font-medium ${on ? "bg-brand text-on-brand" : "bg-card text-body shadow-outline hover:bg-paper hover:text-ink"}`}>
                    {o.label}
                  </button>
                );
              })}
            </div>
          </>
        ) : null}
        <CodeBox code={code} tall bar={<Segmented<SnippetLang> size="sm" label="Language" value={lang} onChange={setLang} options={SNIPPET_LANGS.map((l) => ({ value: l.id, label: l.label }))} />} />
        <div>
          <Button size="sm" variant="ghost" onClick={() => window.open("/docs/api#sending", "_blank", "noopener")}>
            Open API docs
          </Button>
        </div>
      </div>
    </Sheet>
  );
}
