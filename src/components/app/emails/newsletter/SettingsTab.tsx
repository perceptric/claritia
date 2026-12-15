"use client";

// A newsletter's Settings (docs/newsletter-v3-plan.md, Screens): name, address, logo, double opt-in with the confirm
// email's words, what happens after signup, the preference page, cold readers (v4 K7: after how many days without
// an open a reader is cold, and Skip cold readers on every send), the welcome email, and Remove.

import { useState } from "react";
import { confirmEmail, confirmSubjectDefault, confirmTextDefault } from "@/lib/newsletters/confirm";
import { homePath } from "@/lib/newsletters/paths";
import { askConfirm } from "../../Dialogs";
import { toast } from "../../Toaster";
import { Button, ErrorNote, errorText, Field, Input, invalidate, must, NumberField, Segmented, useQuery } from "../../ui";
import { LogoUpload, SwitchRow, TEXTAREA } from "../Newsletters";
import { Card, origin, overviewKey } from "../newsletterParts";
import { coldKey, homeKey, type ColdInfo } from "./data";
import { tabPath, type ShellProps } from "./Shell";

const NAME_MAX = 80;
const SLUG_MAX = 50;
const AFTER_MAX = 300;
const URL_MAX = 1000;
const SUBJECT_MAX = 200;
const TEXT_MAX = 1000;
const COLD_MIN = 30;
const COLD_MAX = 365;

function startValues(pub: ShellProps["pub"]) {
  const after = pub.after_signup ?? { kind: "message" };
  return {
    name: pub.name,
    slug: pub.slug,
    logo_url: pub.logo_url ?? "",
    double_opt_in: pub.double_opt_in,
    confirm_subject: pub.confirm_subject ?? "",
    confirm_text: pub.confirm_text ?? "",
    on_preferences: pub.on_preferences,
    after_kind: after.kind,
    after_text: after.kind === "message" ? (after.text ?? "") : "",
    after_url: after.kind === "redirect" ? after.url : "",
  };
}

export function SettingsTab(props: ShellProps) {
  const { sb, ws, pub, session, navigate } = props;
  const [v, setV] = useState(() => startValues(pub));
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = <K extends keyof typeof v>(k: K, x: (typeof v)[K]) => setV((o) => ({ ...o, [k]: x }));
  const dirty = JSON.stringify(v) !== JSON.stringify(startValues(pub));
  const save = async () => {
    setBusy(true);
    setError("");
    try {
      const { after_kind, after_text, after_url, ...rest } = v;
      const after_signup = after_kind === "redirect" ? { kind: "redirect", url: after_url.trim() } : { kind: "message", text: after_text.trim() };
      must(await sb.rpc("publication_save", { p_ws: ws.id, p_topic: pub.topic_id, p_values: { ...rest, logo_url: v.logo_url.trim() || null, after_signup } }));
      invalidate(overviewKey(ws.id));
      invalidate(homeKey(pub.topic_id));
      props.reload();
      toast("Saved");
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    if (!(await askConfirm(`Remove ${pub.name} as a newsletter?`, { body: "Its website goes offline. Subscribers and sent posts stay.", ok: "Remove newsletter", cancel: "Keep it", danger: true }))) return;
    try {
      must(await sb.rpc("publication_delete", { p_topic: pub.topic_id }));
      invalidate(overviewKey(ws.id));
      navigate("emails", "newsletters");
    } catch (e) {
      setError(errorText(e));
    }
  };
  const name = v.name || pub.name;
  const mail = confirmEmail(name, "#", { subject: v.confirm_subject, text: v.confirm_text, logo_url: v.logo_url || null });
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-[22px] font-semibold tracking-[-0.02em] text-ink">Settings</h2>
        <Button onClick={() => void save()} busy={busy} disabled={!dirty}>
          Save
        </Button>
      </div>
      <ErrorNote message={error} onClose={() => setError("")} />
      <Card title="Basics">
        <Field label="Name">
          <Input value={v.name} maxLength={NAME_MAX} onChange={(e) => set("name", e.target.value)} />
        </Field>
        <div className="flex flex-col gap-1.5">
          <Field label="Web address">
            <div className="flex min-w-0 items-center gap-1.5">
              <span className="shrink-0 text-[13px] text-muted">/n/</span>
              <Input value={v.slug} maxLength={SLUG_MAX} onChange={(e) => set("slug", e.target.value.toLowerCase())} />
            </div>
          </Field>
          <span className="text-[12.5px] break-all text-muted">{`${origin()}${homePath(v.slug || pub.slug)}`}</span>
        </div>
        <div className="flex flex-col gap-1.5">
          <span className="text-[12.5px] font-medium text-body">Logo</span>
          <LogoUpload session={session} ws={ws.id} value={v.logo_url} name={name} onChange={(u) => set("logo_url", u)} onError={setError} />
        </div>
      </Card>
      <Card title="Signup">
        <div className="flex flex-col gap-2">
          <span className="text-[12.5px] font-medium text-body">After signup</span>
          <Segmented label="After signup" size="sm" value={v.after_kind} onChange={(x) => set("after_kind", x)} options={[{ value: "message", label: "Show a message" }, { value: "redirect", label: "Go to a page" }]} />
          {v.after_kind === "message" ? (
            <Input value={v.after_text} maxLength={AFTER_MAX} placeholder={`You'll get ${name} by email.`} aria-label="Message after signup" onChange={(e) => set("after_text", e.target.value)} />
          ) : (
            <Input value={v.after_url} maxLength={URL_MAX} placeholder="https://" aria-label="Page after signup" onChange={(e) => set("after_url", e.target.value)} />
          )}
        </div>
        <SwitchRow label="Double opt-in" on={v.double_opt_in} onChange={(x) => set("double_opt_in", x)} />
        {v.double_opt_in ? (
          <div className="flex flex-col gap-3 rounded-lg bg-paper p-3.5">
            <Field label="Confirm email subject">
              <Input value={v.confirm_subject} maxLength={SUBJECT_MAX} placeholder={confirmSubjectDefault(name)} onChange={(e) => set("confirm_subject", e.target.value)} />
            </Field>
            <Field label="Confirm email text">
              <textarea value={v.confirm_text} maxLength={TEXT_MAX} rows={4} placeholder={confirmTextDefault(name)} onChange={(e) => set("confirm_text", e.target.value)} className={TEXTAREA} />
            </Field>
            <Button variant="ghost" size="sm" className="self-start" aria-expanded={preview} onClick={() => setPreview((x) => !x)}>
              {preview ? "Hide preview" : "Preview"}
            </Button>
            {preview ? (
              <div className="flex flex-col gap-1.5">
                <span className="text-[12.5px] text-muted">{mail.subject}</span>
                <iframe title="Confirm email preview" sandbox="" srcDoc={mail.html} className="h-80 w-full rounded-md bg-card shadow-rest" />
              </div>
            ) : null}
          </div>
        ) : null}
        <SwitchRow label="List on the preference page" on={v.on_preferences} onChange={(x) => set("on_preferences", x)} />
      </Card>
      <ColdSettings {...props} />
      <Card title="Welcome email">
        <div className="flex flex-wrap items-center gap-3">
          <p className="min-w-0 flex-1 text-[13px] text-muted">{pub.welcome_status === "live" ? "On" : "Off"}</p>
          <Button variant="ghost" size="sm" onClick={() => navigate("emails", tabPath(pub, "welcome"))}>
            Open
          </Button>
        </div>
      </Card>
      <Card title="Remove">
        <div className="flex flex-wrap items-center gap-3">
          <p className="min-w-0 flex-1 text-[13px] text-muted">Its website goes offline. Subscribers and sent posts stay.</p>
          <Button variant="danger" size="sm" onClick={() => void remove()}>
            Remove newsletter
          </Button>
        </div>
      </Card>
    </>
  );
}

/** Cold readers: the window and Skip cold readers, saved on their own (owners). */
function ColdSettings({ sb, pub }: ShellProps) {
  const cold = useQuery(coldKey(pub.topic_id), async () => must(await sb.rpc("publication_cold", { p_topic: pub.topic_id })) as ColdInfo);
  const c = cold.data;
  const [days, setDays] = useState<number | null>(null);
  const [skip, setSkip] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  if (!c) return null;
  const d = days ?? c.cold_days;
  const k = skip ?? c.skip_cold;
  const dirty = d !== c.cold_days || k !== c.skip_cold;
  const save = async () => {
    setBusy(true);
    try {
      must(await sb.rpc("publication_cold_save", { p_topic: pub.topic_id, p_cold_days: d, p_skip_cold: k }));
      invalidate(coldKey(pub.topic_id));
      setDays(null);
      setSkip(null);
      toast("Saved");
    } catch (e) {
      toast({ text: errorText(e), tone: "error" });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card title="Cold readers">
      <div className="flex min-w-0 flex-wrap items-center gap-2 text-[13px] text-body">
        <span>Cold after</span>
        <NumberField value={d} onChange={setDays} min={COLD_MIN} max={COLD_MAX} label="Days without an open" className="w-[110px]" />
        <span>days without an open</span>
      </div>
      <SwitchRow label="Skip cold readers on every send" on={k} onChange={setSkip} />
      {dirty ? (
        <Button size="sm" className="self-start" onClick={() => void save()} busy={busy}>
          Save
        </Button>
      ) : null}
    </Card>
  );
}
