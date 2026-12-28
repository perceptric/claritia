"use client";

// Send <email> (docs/transactional-build.md): the call that sends it, ready to paste, for one address or a batch, in
// the language picked, with the options turned on. A key made here can only send.

import { useState } from "react";
import { SEND_OPTIONS, sendSnippet, SNIPPET_LANGS, type SendOption, type SnippetLang } from "@/lib/api/snippets";
import { CopyButton } from "../../CopyButton";
import { CodeBox } from "../../SharePieces";
import { Sheet } from "../../Sheet";
import { Wizard } from "../../Wizard";
import { KeyPicture } from "../../WizardPictures";
import { Key } from "../../../Icons";
import { Button, ErrorNote, errorText, Field, Input, invalidate, postJson, Segmented, Toggle, type ViewProps } from "../../ui";

type Many = "one" | "batch";
const BATCH = ["ana@example.com", "leo@example.com", "sam@example.com"];
const KEY_NAME_MAX = 60;

type KeyScope = "emails:send" | "events:write";
const SCOPE_LINE: Record<KeyScope, string> = { "emails:send": "Sends emails", "events:write": "Sends events" };

/** A new key that may do one thing, as a setup page: its name, live or test, then the key itself, shown once. */
export function NewKey({ session, ws, scope = "emails:send", onClose }: Pick<ViewProps, "session" | "ws"> & { scope?: KeyScope; onClose: () => void }) {
  const [name, setName] = useState("");
  const [test, setTest] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [key, setKey] = useState("");
  const make = async () => {
    if (busy) return;
    if (!name.trim()) return setError("Enter a key name.");
    setBusy(true);
    setError("");
    try {
      setKey((await postJson<{ key: string }>(session, "/api/keys", { workspaceId: ws.id, name: name.trim(), expires: "never", scopes: [scope], test })).key);
      invalidate(`api_keys:${ws.id}`);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const done = !!key;
  return (
    <Wizard
      name="New API key"
      label="New API key"
      step={done ? 2 : 1}
      of={2}
      title={done ? `Copy ${name.trim()} now` : "Key name"}
      sub={done ? "It won't be shown again." : undefined}
      stage={<KeyPicture name={name.trim()} lines={[SCOPE_LINE[scope], "Never expires", ...(test ? ["Test"] : [])]} />}
      onClose={onClose}
      footer={
        done ? (
          <Button onClick={onClose}>Done</Button>
        ) : (
          <Button busy={busy} disabled={!name.trim()} onClick={() => void make()} icon={<Key size={14} />}>
            Create key
          </Button>
        )
      }
    >
      {done ? (
        <div className="flex min-w-0 items-center gap-2 rounded-lg bg-paper py-2.5 pr-2.5 pl-4">
          <code className="min-w-0 flex-1 font-mono text-[13px] break-all">{key}</code>
          <CopyButton text={key} label="Copy key" />
        </div>
      ) : (
        <div className="flex min-w-0 flex-col gap-5">
          <Field label="Name">
            <Input autoFocus value={name} maxLength={KEY_NAME_MAX} placeholder="Store server" onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && void make()} />
          </Field>
          <div className="flex items-center justify-between gap-3">
            <span className="text-[14px] text-ink">Test key</span>
            <Toggle on={test} onChange={setTest} label="Test key" />
          </div>
        </div>
      )}
      <ErrorNote message={error} className="mt-4" />
    </Wizard>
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
  // Its own page, in place of the sheet: what was typed here stays for after.
  if (making) return <NewKey session={session} ws={ws} onClose={() => setMaking(false)} />;
  return (
    <Sheet title={`Send ${email.name}`} wide onClose={onClose}>
      <div className="flex min-w-0 flex-col gap-5 p-5">
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
          <Segmented<Many>
            size="sm"
            label="Quantity"
            value={many}
            onChange={setMany}
            options={[
              { value: "one", label: "One email" },
              { value: "batch", label: "Batch" },
            ]}
          />
          {role === "owner" ? (
            <Button size="sm" variant="ghost" onClick={() => setMaking(true)}>
              New key
            </Button>
          ) : null}
        </div>
        {many === "one" ? (
          <>
            <Field label="To">
              <Input value={to} onChange={(e) => setTo(e.target.value)} placeholder="ana@example.com" autoCapitalize="none" spellCheck={false} />
            </Field>
            <div role="group" aria-label="Options" className="flex min-w-0 flex-wrap gap-1.5">
              {SEND_OPTIONS.map((o) => {
                const on = options.includes(o.id);
                return (
                  <button key={o.id} type="button" aria-pressed={on} onClick={() => flip(o.id)} className={`press inline-flex h-7 items-center rounded-sm px-2.5 text-[13px] font-medium ${on ? "bg-tile text-ink shadow-picked" : "bg-card text-body shadow-outline hover:bg-paper hover:text-ink"}`}>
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
