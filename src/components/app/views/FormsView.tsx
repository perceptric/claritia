"use client";

// Forms (docs/form-fields.md): the questions, a preview drawn by the same code as the live form, the line that puts
// it on a website, and what people sent. Questions are contact fields, so answers land on the contact.

import { useMemo, useState } from "react";
import { askable, FORM_BUILTINS, MAX_SORT, NEED_LABEL, questionsOf, STARTER_TOOLS, TOOLS_LABEL, type Answer, type FormDef, type FormField } from "@/lib/forms/forms";
import { renderForm } from "@/lib/forms/render";
import type { CustomField } from "@/lib/records/fields";
import { ChevronRight, Contact, Copy, Plus, Trash, X } from "../../Icons";
import { askConfirm } from "../Dialogs";
import { Select } from "../Select";
import { SampleRows, SampleTags, ToolIntro } from "../ToolIntro";
import { Badge, Button, CardHead, ErrorNote, errorText, Field, Input, Loading, must, Page, Panel, Segmented, Td, Th, timeAgo, useLoad, type ViewProps } from "../ui";

type Row = Pick<FormDef, "id" | "name" | "status"> & { updated_at: string; form_submissions: { count: number }[] };
type Response = { id: string; contact_id: string | null; answers: Answer[]; page: string | null; at: string };

const SEL = "h-9 rounded-md border border-line bg-panel px-2.5 text-[13px] hover:border-line-strong";
const NEW: Omit<FormDef, "id"> = {
  name: "",
  status: "draft",
  fields: [
    { key: "first_name", label: "First name" },
    { key: "email", label: "Work email", required: true },
  ],
  button: "Send",
  thanks: "Thanks. We'll be in touch soon.",
  consent: null,
};

export function FormsView(p: ViewProps) {
  if (p.id) return <FormPage key={p.id} {...p} />;
  return <FormList {...p} />;
}

function FormList({ sb, ws, navigate }: ViewProps) {
  const list = useLoad(async () => must(await sb.from("forms").select("id, name, status, updated_at, form_submissions(count)").eq("workspace_id", ws.id).order("updated_at", { ascending: false })) as Row[], ws.id);
  const add = (
    <Button onClick={() => navigate("forms", "new")}>
      <Plus size={14} />
      New form
    </Button>
  );
  return (
    <Page icon={<Contact size={14} />} title="Forms" count={list.data?.length} actions={list.data?.length ? add : undefined}>
      <ErrorNote message={list.error} />
      {!list.data ? (
        list.error ? null : (
          <Loading />
        )
      ) : !list.data.length ? (
        <ToolIntro
          action={add}
          title="Forms that learn what people need"
          lead="Build a form from your contact fields and add it to your site with one line. Every answer lands on the contact, ready for segments."
          features={[
            { title: "Describe your need", text: "People write in their own words, and AI sorts it into the fields you choose. When it isn't sure, it leaves them blank.", visual: <SampleTags rows={[["Use case", "Reporting"], ["Urgency", "This month"], ["Team", "Marketing"]]} /> },
            { title: "Current tools", text: "People tap the tools they use today, so you get a clean list to segment on.", visual: <SampleRows rows={[["HubSpot", 42], ["Notion", 31], ["Zapier", 18]]} /> },
            { title: "Consent on record", text: "When someone ticks the consent box, the exact wording they saw is saved with the date." },
          ]}
        />
      ) : (
        <Panel className="overflow-x-auto">
          <table className="w-full border-collapse">
            <thead>
              <tr>
                <Th>Form</Th>
                <Th>State</Th>
                <Th>Responses</Th>
                <Th>Changed</Th>
              </tr>
            </thead>
            <tbody>
              {list.data.map((f) => (
                <tr key={f.id} className="cursor-pointer hover:bg-hover" onClick={() => navigate("forms", f.id)}>
                  <Td>
                    <button type="button" className="font-medium">
                      {f.name}
                    </button>
                  </Td>
                  <Td>
                    <StateTag status={f.status} />
                  </Td>
                  <Td className="tabular-nums">{(f.form_submissions[0]?.count ?? 0).toLocaleString("en-US")}</Td>
                  <Td className="text-muted">{timeAgo(f.updated_at)}</Td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      )}
    </Page>
  );
}

const StateTag = ({ status }: { status: FormDef["status"] }) => <Badge tone={status === "live" ? "green" : "gray"}>{status === "live" ? "Live" : "Draft"}</Badge>;

function FormPage(p: ViewProps) {
  const { sb, ws, id } = p;
  const isNew = id === "new";
  const load = useLoad(async () => {
    const [form, fields] = await Promise.all([
      isNew ? null : sb.from("forms").select("id, name, status, fields, button, thanks, consent").eq("id", id).eq("workspace_id", ws.id).maybeSingle(),
      sb.from("fields").select("key, label, type, options").eq("workspace_id", ws.id).eq("object", "contact").order("position"),
    ]);
    return { form: form ? (must(form) as FormDef | null) : null, custom: must(fields) as CustomField[] };
  }, id);
  const back = { label: "Forms", onClick: () => p.navigate("forms") };
  if (!load.data || (!isNew && !load.data.form))
    return (
      <Page icon={<Contact size={14} />} title="Form" back={back}>
        {load.error || load.data ? <ErrorNote message={load.error || "This form no longer exists."} /> : <Loading />}
      </Page>
    );
  return <Editor {...p} saved={load.data.form} custom={load.data.custom} reload={load.reload} />;
}

function Editor({ sb, ws, navigate, saved, custom, reload }: ViewProps & { saved: FormDef | null; custom: CustomField[]; reload: () => void }) {
  const [form, setForm] = useState<Omit<FormDef, "id">>(saved ?? NEW);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (v: Partial<FormDef>) => setForm((f) => ({ ...f, ...v }));
  const setField = (i: number, v: Partial<FormField>) => set({ fields: form.fields.map((f, j) => (j === i ? { ...f, ...v } : f)) });
  const move = (i: number, by: number) => {
    const fields = [...form.fields];
    [fields[i], fields[i + by]] = [fields[i + by], fields[i]];
    set({ fields });
  };
  const preview = useMemo(() => renderForm({ id: "preview", ...form }, questionsOf(form.fields, custom), { preview: true }), [form, custom]);
  const changed = !saved || (Object.keys(NEW) as (keyof typeof NEW)[]).some((k) => JSON.stringify(form[k]) !== JSON.stringify(saved[k]));

  const save = async (status = form.status) => {
    setError("");
    setBusy(true);
    try {
      const id = must(
        await sb.rpc("form_save", { p_ws: ws.id, p_id: saved?.id ?? null, p_name: form.name, p_status: status, p_fields: form.fields, p_button: form.button, p_thanks: form.thanks, p_consent: form.consent }),
      ) as string;
      set({ status });
      if (saved) reload();
      else navigate("forms", id);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  /** Adds a question for one of the ready-made fields, making the field the first time. */
  const addReady = async (label: string, name: string, type: "long_text" | "multi_select", options: string[], extra: Partial<FormField>) => {
    setError("");
    setBusy(true);
    try {
      const has = custom.find((f) => f.type === type && f.label === name);
      const key = has?.key ?? (must(await sb.rpc("field_add", { p_ws: ws.id, p_object: "contact", p_label: name, p_type: type, p_options: options.map((o) => ({ value: o, label: o })) })) as { key: string }).key;
      set({ fields: [...form.fields, { key: `f.${key}`, label, ...extra }] });
      if (!has) reload();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const used = new Set(form.fields.map((f) => f.key));
  const asked = (name: string, type: string) => custom.some((f) => f.label === name && f.type === type && used.has(`f.${f.key}`));
  const more = [...FORM_BUILTINS.map((f) => ({ value: f.key, label: f.label })), ...custom.filter(askable).map((f) => ({ value: `f.${f.key}`, label: f.label }))].filter((f) => !used.has(f.value));
  const picks = custom.filter((f) => f.type === "select");

  return (
    <Page
      icon={<Contact size={14} />}
      title={saved?.name ?? "New form"}
      back={{ label: "Forms", onClick: () => navigate("forms") }}
      actions={
        <>
          {saved ? <StateTag status={saved.status} /> : null}
          {saved ? (
            <Button
              variant="danger"
              onClick={async () => {
                if (!(await askConfirm(`Delete ${saved.name}?`, { body: "Its responses are deleted too. Contacts stay.", ok: "Delete", danger: true }))) return;
                const { error: e } = await sb.rpc("form_delete", { p_id: saved.id });
                if (e) setError(e.message);
                else navigate("forms");
              }}
            >
              <Trash size={14} />
              Delete
            </Button>
          ) : null}
          <Button variant="ghost" disabled={busy || !form.name.trim()} onClick={() => save(form.status === "live" ? "draft" : "live")}>
            {form.status === "live" ? "Take offline" : "Publish"}
          </Button>
          <Button disabled={busy || !changed || !form.name.trim()} onClick={() => save()}>
            {busy ? "Saving…" : "Save"}
          </Button>
        </>
      }
    >
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-5">
          <ErrorNote message={error} />
          <Field label="Name">
            <Input value={form.name} onChange={(e) => set({ name: e.target.value })} maxLength={120} autoFocus={!saved} />
          </Field>
          <Panel>
            <CardHead label="Questions" count={form.fields.length} />
            <ul className="divide-y divide-line">
              {form.fields.map((f, i) => {
                const c = custom.find((x) => `f.${x.key}` === f.key);
                const known = c || FORM_BUILTINS.some((x) => x.key === f.key);
                const name = c?.label ?? FORM_BUILTINS.find((x) => x.key === f.key)?.label ?? "Deleted field";
                return (
                  <li key={f.key} className="flex flex-col gap-2.5 px-4 py-3">
                    <div className="flex items-center gap-1.5">
                      <span className="label-mono mr-auto truncate">{name}</span>
                      {known ? null : <Badge tone="red">Deleted</Badge>}
                      <IconButton label={`Move ${name} up`} disabled={!i} onClick={() => move(i, -1)}>
                        <ChevronRight size={13} className="-rotate-90" />
                      </IconButton>
                      <IconButton label={`Move ${name} down`} disabled={i === form.fields.length - 1} onClick={() => move(i, 1)}>
                        <ChevronRight size={13} className="rotate-90" />
                      </IconButton>
                      {f.key !== "email" ? (
                        <IconButton label={`Remove ${name}`} onClick={() => set({ fields: form.fields.filter((_, j) => j !== i) })}>
                          <X size={13} />
                        </IconButton>
                      ) : null}
                    </div>
                    <Input value={f.label} onChange={(e) => setField(i, { label: e.target.value })} maxLength={200} aria-label={`${name}: question`} />
                    <div className="flex flex-wrap items-center gap-2">
                      {f.key !== "email" ? (
                        <Segmented value={f.required ? "yes" : "no"} label={`${name}: required`} onChange={(v) => setField(i, { required: v === "yes" })} options={[{ value: "no", label: "Optional" }, { value: "yes", label: "Required" }]} />
                      ) : null}
                      {c?.type === "multi_select" ? (
                        <Segmented value={f.tiles ? "tiles" : "list"} label={`${name}: look`} onChange={(v) => setField(i, { tiles: v === "tiles" })} options={[{ value: "list", label: "List" }, { value: "tiles", label: "Tiles" }]} />
                      ) : null}
                    </div>
                    {c?.type === "long_text" ? (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[12.5px] text-muted">AI fills</span>
                        {(f.sort ?? []).map((k) => (
                          <span key={k} className="inline-flex h-7 items-center gap-1 border border-line bg-canvas pl-2 text-[12.5px]">
                            {picks.find((x) => x.key === k)?.label ?? "Deleted field"}
                            <IconButton label="Remove" onClick={() => setField(i, { sort: f.sort!.filter((x) => x !== k) })}>
                              <X size={11} />
                            </IconButton>
                          </span>
                        ))}
                        {(f.sort?.length ?? 0) < MAX_SORT && picks.some((x) => !f.sort?.includes(x.key)) ? (
                          <Select
                            value=""
                            ariaLabel={`${name}: AI fills`}
                            placeholder="Add field"
                            plainPlaceholder
                            options={picks.filter((x) => !f.sort?.includes(x.key)).map((x) => ({ value: x.key, label: x.label }))}
                            onChange={(k) => setField(i, { sort: [...(f.sort ?? []), k] })}
                            className="h-7 rounded-md border border-line bg-panel px-2 text-[12.5px] hover:border-line-strong"
                          />
                        ) : !picks.length ? (
                          <Button variant="ghost" className="h-7 px-2" onClick={() => navigate("settings", "fields")}>
                            Add a “Pick one” field
                          </Button>
                        ) : null}
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
            <div className="flex flex-wrap gap-2 border-t border-line p-3">
              {more.length ? (
                <Select value="" ariaLabel="Add question" placeholder="Add question" plainPlaceholder options={more} onChange={(key) => set({ fields: [...form.fields, { key, label: more.find((m) => m.value === key)!.label }] })} className={SEL} />
              ) : null}
              {!asked("Need", "long_text") ? (
                <Button variant="ghost" className="h-9" disabled={busy} onClick={() => addReady(NEED_LABEL, "Need", "long_text", [], {})}>
                  <Plus size={14} />
                  Describe your need
                </Button>
              ) : null}
              {!asked("Current tools", "multi_select") ? (
                <Button variant="ghost" className="h-9" disabled={busy} onClick={() => addReady(TOOLS_LABEL, "Current tools", "multi_select", STARTER_TOOLS, { tiles: true })}>
                  <Plus size={14} />
                  Current tools
                </Button>
              ) : null}
            </div>
          </Panel>
          <Field label="Email consent box">
            <Input value={form.consent ?? ""} onChange={(e) => set({ consent: e.target.value || null })} maxLength={1000} placeholder="Yes, send me product news by email." />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Button">
              <Input value={form.button} onChange={(e) => set({ button: e.target.value })} maxLength={60} />
            </Field>
            <Field label="Thank-you message">
              <Input value={form.thanks} onChange={(e) => set({ thanks: e.target.value })} maxLength={500} />
            </Field>
          </div>
        </div>
        <div className="flex min-w-0 flex-col gap-5">
          <Panel>
            <CardHead label="Preview" />
            <iframe title="Preview" srcDoc={preview} sandbox="allow-scripts" className="h-[560px] w-full bg-white p-4" />
          </Panel>
          {saved?.status === "live" ? <Share id={saved.id} /> : null}
        </div>
      </div>
      {saved ? <Responses sb={sb} id={saved.id} navigate={navigate} /> : null}
    </Page>
  );
}

function IconButton({ label, ...p }: { label: string } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" aria-label={label} title={label} {...p} className="flex size-7 shrink-0 items-center justify-center rounded-md text-muted hover:bg-hover hover:text-ink disabled:pointer-events-none disabled:opacity-30" />;
}

function Share({ id }: { id: string }) {
  const [copied, setCopied] = useState("");
  const base = window.location.origin;
  const rows = [
    { label: "Embed", text: `<script async src="${base}/form.js" data-form="${id}"></script>` },
    { label: "Link", text: `${base}/f/${id}` },
  ];
  return (
    <Panel>
      <CardHead label="Share" />
      <ul className="divide-y divide-line">
        {rows.map((r) => (
          <li key={r.label} className="flex items-center gap-3 px-4 py-2.5">
            <span className="w-14 shrink-0 text-[13px] font-medium">{r.label}</span>
            <code className="min-w-0 flex-1 truncate font-mono text-[12px] text-body">{r.text}</code>
            <Button
              variant="ghost"
              className="px-2.5"
              onClick={() =>
                void navigator.clipboard.writeText(r.text).then(() => {
                  setCopied(r.label);
                  setTimeout(() => setCopied(""), 1500);
                })
              }
            >
              <Copy size={13} />
              {copied === r.label ? "Copied" : "Copy"}
            </Button>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function Responses({ sb, id, navigate }: Pick<ViewProps, "sb" | "id" | "navigate">) {
  const list = useLoad(async () => must(await sb.from("form_submissions").select("id, contact_id, answers, page, at").eq("form_id", id).order("at", { ascending: false }).limit(50)) as Response[], id);
  if (!list.data?.length) return list.error ? <ErrorNote message={list.error} /> : null;
  return (
    <Panel className="mt-5">
      <CardHead label="Latest responses" />
      <ul className="divide-y divide-line">
        {list.data.map((r) => (
          <li key={r.id} className="flex flex-col gap-1.5 px-4 py-3">
            <div className="flex items-center gap-3 text-[13px]">
              <button type="button" className="truncate font-medium hover:underline" disabled={!r.contact_id} onClick={() => navigate("contacts", r.contact_id!)}>
                {r.answers.find((a) => a.key === "email")?.value}
              </button>
              <span className="ml-auto shrink-0 text-faint">{timeAgo(r.at)}</span>
            </div>
            <dl className="grid gap-x-4 gap-y-1 text-[13px] sm:grid-cols-[200px_1fr]">
              {r.answers
                .filter((a) => a.key !== "email")
                .map((a) => (
                  <div key={a.key} className="contents">
                    <dt className="truncate text-muted">{a.label}</dt>
                    <dd className="break-words whitespace-pre-wrap">{a.value}</dd>
                  </div>
                ))}
            </dl>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
