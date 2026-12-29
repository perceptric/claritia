"use client";

// Settings › API keys (docs/transactional-newsletter-v4-plan.md T2, T6): keys with a name, an expiry, scopes and the
// Test switch. A new key shows once, with Copy; after that only its start shows.

import { useState } from "react";
import { ArrowRight, Clock, Globe, Key, Lock, Plus } from "../../Icons";
import { APP_URL } from "@/lib/site";
import { SCOPE_GROUPS, type Scope } from "@/lib/apiScopes";
import { askConfirm } from "../Dialogs";
import { SELECT, Wizard } from "../Wizard";
import { KeyPicture } from "../WizardPictures";
import { Select } from "../Select";
import { Badge, Button, CardHead, Checkbox, ErrorNote, errorText, Field, Input, Loading, must, Panel, postJson, Segmented, timeAgo, Toggle, useQuery, type Query, type ViewProps } from "../ui";
import { CopyButton } from "../CopyButton";
import { ToolIntro } from "../ToolIntro";

type ApiKey = { id: string; name: string; prefix: string; created_at: string; last_used_at: string | null; scopes: string[] | null; expires_at: string | null; test: boolean; from_domain: string | null; created_by: string | null; expired?: boolean };
type Maker = { user_id: string | null; email: string };
type Expiry = "never" | "30" | "90" | "365";
const EXPIRY: { value: Expiry; label: string }[] = [
  { value: "never", label: "Never" },
  { value: "30", label: "30 days" },
  { value: "90", label: "90 days" },
  { value: "365", label: "1 year" },
];

/** A label, a line to copy, and the shared copy button. */
function CopyRow({ label, text }: { label: string; text: string }) {
  return (
    <div className="flex items-center gap-2">
      <span className="label-mono w-24 shrink-0">{label}</span>
      <code className="min-w-0 flex-1 truncate rounded-sm border border-line bg-paper px-2.5 py-1.5 font-mono text-[13px]" title={text}>
        {text}
      </code>
      <CopyButton text={text} label="Copy" />
    </div>
  );
}

/** The form for a new key, in the side sheet. */
function NewKey({ onClose, onMade, sb, session, ws }: { onClose: () => void; onMade: (k: { name: string; key: string }) => void } & Pick<ViewProps, "sb" | "session" | "ws">) {
  const domains = useQuery(`key_domains:${ws.id}`, async () => (must(await sb.from("sending_domains").select("domain").eq("workspace_id", ws.id).order("domain")) as { domain: string }[]).map((d) => d.domain));
  const [name, setName] = useState("");
  const [expires, setExpires] = useState<Expiry>("never");
  const [access, setAccess] = useState<"full" | "choose">("full");
  const [scopes, setScopes] = useState<Scope[]>(["emails:send"]);
  const [domain, setDomain] = useState("");
  const [test, setTest] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [step, setStep] = useState<1 | 2>(1);
  const next = () => {
    if (name.trim()) setStep(2);
  };
  // Only a key that does nothing but send can be kept to a domain: any other scope could send another way.
  const canPick = access === "choose" && scopes.join() === "emails:send" && !!domains.data?.length;
  const flip = (s: Scope, on: boolean) => setScopes((l) => (on ? [...l, s] : l.filter((x) => x !== s)));
  const make = async () => {
    setError("");
    if (!name.trim()) return setError("Enter a key name.");
    if (access === "choose" && !scopes.length) return setError("Select at least one scope.");
    setBusy(true);
    try {
      const { key } = await postJson<{ key: string }>(session, "/api/keys", { workspaceId: ws.id, name: name.trim(), expires, scopes: access === "full" ? [] : scopes, test, domain: canPick ? domain : "" });
      onMade({ name: name.trim(), key });
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  };
  return (
    <Wizard
      name="New API key"
      label="New API key"
      step={step}
      of={2}
      title={step === 1 ? "Key name" : "Select access"}
      about={step === 2 ? name.trim() : undefined}
      stage={
        <KeyPicture
          name={name.trim()}
          lines={[expires === "never" ? "Never expires" : `Expires in ${EXPIRY.find((e) => e.value === expires)!.label}`, ...(step === 1 ? [] : [access === "full" ? "Full access" : `${scopes.length} ${scopes.length === 1 ? "scope" : "scopes"}`]), ...(canPick && domain ? [domain] : []), ...(test ? ["Test"] : [])]}
        />
      }
      onBack={step === 2 ? () => (setError(""), setStep(1)) : undefined}
      onClose={onClose}
      footer={
        step === 1 ? (
          <Button disabled={!name.trim()} onClick={next} icon={<ArrowRight size={14} />}>
            Continue
          </Button>
        ) : (
          <Button busy={busy} onClick={make} icon={<Key size={14} />}>
            Create key
          </Button>
        )
      }
    >
      {step === 1 ? (
        <div className="flex flex-col gap-5">
        <Field label="Name">
          <Input autoFocus value={name} maxLength={60} placeholder="Checkout server" onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && next()} />
        </Field>
        <Field label="Expires">
          <Select value={expires} options={EXPIRY} onChange={setExpires} ariaLabel="Expires" className={SELECT} />
        </Field>
        </div>
      ) : (
        <div className="flex flex-col gap-5">
        <div className="flex flex-col gap-2">
          <span className="self-start">
          <Segmented
            value={access}
            onChange={setAccess}
            label="Access"
            options={[
              { value: "full", label: "Full access" },
              { value: "choose", label: "Choose" },
            ]}
          />
          </span>
          {access === "choose" ? (
            <div className="anim-rise-sm mt-1 grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
              {SCOPE_GROUPS.map((g) => (
                <div key={g.label} className="flex min-w-0 flex-col gap-1.5">
                  <span className="text-[12px] text-muted">{g.label}</span>
                  {g.scopes.map((s) => (
                    <Checkbox key={s} on={scopes.includes(s)} onChange={(on) => flip(s, on)}>
                      <span className="font-mono text-[12px]">{s}</span>
                    </Checkbox>
                  ))}
                </div>
              ))}
            </div>
          ) : null}
        </div>
        {canPick ? (
          <Field label="Sending domain">
            <Select value={domain} options={[{ value: "", label: "All domains" }, ...(domains.data ?? []).map((d) => ({ value: d, label: d }))]} onChange={setDomain} ariaLabel="Sending domain" className={SELECT} />
          </Field>
        ) : null}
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

/** The list of keys, with what each may do, when it expires and when it was last used. */
function KeyList({ keys, team, onRevoke }: { keys: Query<ApiKey[]>; team: Maker[] | null | undefined; onRevoke: (k: ApiKey) => void }) {
  if (keys.error)
    return (
      <div className="p-4">
        <ErrorNote message={keys.error} onRetry={keys.reload} />
      </div>
    );
  if (!keys.data) return <Loading />;
  return (
    <ul className="divide-y divide-line">
      {keys.data.map((k) => {
        const expired = !!k.expired;
        // Who made it, so a key of someone who left the team stands out.
        const maker = team && k.created_by ? (team.find((m) => m.user_id === k.created_by)?.email ?? "a removed teammate") : null;
        const access = k.scopes?.length ? (
          <span title={k.scopes.join(", ")}>
            <Badge>
              <Lock size={11} />
              {k.scopes.length === 1 ? k.scopes[0] : `${k.scopes.length} scopes`}
            </Badge>
          </span>
        ) : (
          <Badge>Full access</Badge>
        );
        return (
          <li key={k.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-5 py-3.5">
            <Key size={13} />
            <span className="min-w-0 text-[14px] font-medium break-words">{k.name}</span>
            <span className="font-mono text-[12px] text-faint">{k.prefix}…</span>
            {k.test ? <Badge tone="amber">Test</Badge> : null}
            {access}
            {k.from_domain ? (
              <Badge>
                <Globe size={11} />
                {k.from_domain}
              </Badge>
            ) : null}
            {k.expires_at ? (
              <Badge tone={expired ? "red" : "gray"}>
                <Clock size={11} />
                {expired ? "Expired" : `Expires ${new Date(k.expires_at).toLocaleDateString()}`}
              </Badge>
            ) : null}
            <span className="ml-auto text-[12px] text-muted">{`${maker ? `Made by ${maker}. ` : ""}${k.last_used_at ? `Used ${timeAgo(k.last_used_at)}` : "Never used"}`}</span>
            <Button variant="plain" className="h-7 px-2" onClick={() => onRevoke(k)}>
              Revoke
            </Button>
          </li>
        );
      })}
    </ul>
  );
}

/** The workspace's API keys, for the REST API, the CLI and Claude Code. */
export function KeysPanel({ sb, session, ws }: Pick<ViewProps, "sb" | "session" | "ws">) {
  const keys = useQuery(
    `api_keys:${ws.id}`,
    async () =>
      (must(await sb.from("api_keys").select("id, name, prefix, created_at, last_used_at, scopes, expires_at, test, from_domain, created_by").eq("workspace_id", ws.id).is("revoked_at", null).order("created_at")) as ApiKey[]).map((k): ApiKey => ({ ...k, expired: !!k.expires_at && Date.parse(k.expires_at) <= Date.now() })),
  );
  const team = useQuery(`team:${ws.id}`, async () => must(await sb.rpc("team", { p_ws: ws.id })) as Maker[]);
  const [fresh, setFresh] = useState<{ name: string; key: string } | null>(null);
  const [making, setMaking] = useState(false);
  const [error, setError] = useState("");
  const sheet = making ? (
    <NewKey
      sb={sb}
      session={session}
      ws={ws}
      onClose={() => setMaking(false)}
      onMade={(k) => {
        setMaking(false);
        setFresh(k);
        keys.reload();
      }}
    />
  ) : null;
  const revoke = async (k: ApiKey) => {
    setError("");
    try {
      if (!(await askConfirm(`Revoke ${k.name}`, { body: "Applications using this key will lose access.", ok: "Revoke key", danger: true }))) return;
      await keys.mutate(
        (l) => l.filter((x) => x.id !== k.id),
        async () => must(await sb.rpc("revoke_api_key", { p_key: k.id })),
      );
    } catch (e) {
      setError(errorText(e));
    }
  };

  if (keys.data && !keys.data.length && !fresh)
    return (
      <>
        <ToolIntro
          drawing="keys"
          title="Connect your application"
          lead="Use a key with the REST API, the CLI or Claude Code."
          action={
            <Button onClick={() => setMaking(true)}>
              <Plus size={13} />
              New key
            </Button>
          }
        />
        <ErrorNote message={error} />
        {sheet}
      </>
    );

  return (
    <Panel>
      <CardHead label="API keys" count={keys.data?.length}>
        <Button variant="plain" className="h-7 px-2" onClick={() => setMaking(true)}>
          <Plus size={13} />
          New key
        </Button>
      </CardHead>
      {fresh ? (
        <div className="anim-rise-sm flex flex-col gap-2 border-b border-line px-5 py-4">
          <span className="text-[13px] font-medium">Copy {fresh.name} now. It won&apos;t be shown again.</span>
          <CopyRow label="Key" text={fresh.key} />
          <CopyRow label="Claude Code" text={`claude mcp add --transport http claritia ${APP_URL}/api/mcp --header "Authorization: Bearer ${fresh.key}"`} />
          <div>
            <Button variant="plain" onClick={() => setFresh(null)}>
              Done
            </Button>
          </div>
        </div>
      ) : null}
      <KeyList keys={keys} team={team.data} onRevoke={revoke} />
      {error ? (
        <div className="px-5 pb-4">
          <ErrorNote message={error} />
        </div>
      ) : null}
      {sheet}
    </Panel>
  );
}
