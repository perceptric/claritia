"use client";

// Settings › Webhooks (docs/scheduling-plan.md Part 5, docs/transactional-newsletter-v4-plan.md T4): addresses that get
// a signed POST for people, each with its events, its last sends and Send again.
// Owners add, pause, test, roll the secret and delete. An endpoint that answers 410 or fails 20 times in a row turns
// off and says why, with Turn on.

import { useState } from "react";
import {
  EVENT_GROUPS,
  EVENT_LABEL,
  type WebhookEvent,
} from "@/lib/webhooks/events";
import { SIGNATURE_NODE, SIGNATURE_PYTHON } from "@/lib/webhooks/snippets";
import { FieldName } from "../fieldIcons";
import { CodeBox } from "../SharePieces";
import { ArrowRight, ChevronRight, Plug, Plus } from "../../Icons";
import { askConfirm } from "../Dialogs";
import { MoreMenu } from "../StatCards";
import {
  Badge,
  Button,
  Empty,
  ErrorNote,
  errorText,
  Input,
  Loading,
  Segmented,
  postJson,
  Toggle,
  type Tone,
  useQuery,
  type ViewProps,
} from "../ui";
import { CopyButton } from "../CopyButton";
import { Wizard } from "../Wizard";
import { typedHost } from "@/lib/pages/siteWords";
import { EventsPicture } from "../WizardPictures";

type Endpoint = {
  id: string;
  host: string;
  secret_hint: string;
  events: WebhookEvent[];
  description: string | null;
  active: boolean;
  last_ok_at: string | null;
  last_fail_at: string | null;
  last_error: string | null;
  sent: number;
  failed: number;
  failures_in_row?: number;
  off_reason?: "gone" | "failing" | null;
  off_at?: string | null;
};
type Send = {
  id: string;
  event: WebhookEvent;
  status: "pending" | "retrying" | "done" | "failed";
  attempts: number;
  code: number | null;
  error: string | null;
  test: boolean;
  created_at: string;
  body: unknown;
  answer_head?: string | null;
  next_at?: string | null;
};
type List = { owner: boolean; endpoints: Endpoint[]; events: WebhookEvent[] };

const SEND_STATE: Record<Send["status"], { label: string; tone: Tone }> = {
  pending: { label: "Waiting", tone: "gray" },
  retrying: { label: "Retrying", tone: "amber" },
  done: { label: "Sent", tone: "green" },
  failed: { label: "Failed", tone: "red" },
};

const when = (iso: string) =>
  new Date(iso).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });

const OFF_TEXT: Record<"gone" | "failing", string> = {
  gone: "Disabled: the endpoint returned 410 Gone.",
  failing: "Disabled: the last 20 deliveries failed.",
};

function state(e: Endpoint): { label: string; tone: Tone } {
  if (!e.active && e.off_reason) return { label: "Off", tone: "red" };
  if (!e.active) return { label: "Paused", tone: "gray" };
  if (e.last_fail_at && (!e.last_ok_at || e.last_fail_at > e.last_ok_at))
    return { label: "Failing", tone: "red" };
  return { label: "Active", tone: "green" };
}

/** Settings › Webhooks: the page sits inside Settings, so it draws no header of its own and no drawing. */
function Shell({
  actions,
  children,
}: {
  title?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="flex w-full min-w-0 flex-col gap-4">
      {actions ? (
        <div className="flex flex-wrap justify-end gap-2">{actions}</div>
      ) : null}
      {children}
    </div>
  );
}

export function WebhooksPage({
  session,
  ws,
}: Pick<ViewProps, "session" | "ws">) {
  const api = <T,>(action: string, body: object = {}) =>
    postJson<T>(session, "/api/webhooks", { workspaceId: ws.id, action, ...body });
  const data = useQuery(`webhooks:${ws.id}`, () => api<List>("list"));
  const [editing, setEditing] = useState<Endpoint | "new" | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [testing, setTesting] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [note, setNote] = useState<{
    id: string;
    text: string;
    ok: boolean;
  } | null>(null);

  const act = async (fn: () => Promise<unknown>) => {
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(errorText(e));
    }
  };

  const d = data.data;
  const add = (
    <Button onClick={() => setEditing("new")}>
      <Plus size={14} />
      Add endpoint
    </Button>
  );
  const dialogs = (
    <>
      {editing ? (
        <EndpointDialog
          endpoint={editing === "new" ? null : editing}
          events={d?.events ?? []}
          onClose={() => setEditing(null)}
          onSave={async (endpoint) => {
            if (editing === "new") {
              const r = await api<{ id: string; secret: string }>("add", {
                endpoint,
              });
              setSecret(r.secret);
            } else {
              await api("change", { id: editing.id, endpoint });
            }
            setEditing(null);
            data.reload();
          }}
        />
      ) : null}
      {secret ? (
        <SecretDialog secret={secret} onClose={() => setSecret(null)} />
      ) : null}
    </>
  );

  if (!d)
    return (
      <Shell title="Webhooks">
        <ErrorNote message={data.error} onRetry={data.reload} />
        {data.error ? null : <Loading />}
      </Shell>
    );
  if (!d.owner)
    return (
      <Shell title="Webhooks">
        <Empty icon={<Plug size={18} />} title="No access">
          A workspace owner can set up webhooks.
        </Empty>
      </Shell>
    );
  if (!d.endpoints.length)
    return (
      <Shell title="Webhooks" actions={add}>
        {dialogs}
        <Empty icon={<Plug size={18} />} title="No webhooks yet">
          Claritia sends an event to your endpoint when a contact is added, updated or unsubscribed.
        </Empty>
      </Shell>
    );

  return (
    <Shell title="Webhooks" actions={d.endpoints.length < 10 ? add : undefined}>
      {dialogs}
      <div className="flex w-full max-w-[720px] flex-col gap-3">
        <ErrorNote message={error} />
        {d.endpoints.map((e, i) => {
          const st = state(e);
          return (
            <section
              key={e.id}
              className="anim-rise-sm rounded-[10px] bg-card shadow-rest"
              style={i < 8 ? { animationDelay: `${i * 30}ms` } : undefined}
            >
              <div className="flex flex-wrap items-center gap-3 px-4 py-3">
                <button
                  type="button"
                  onClick={() => setOpen(open === e.id ? null : e.id)}
                  className="flex min-w-0 flex-1 items-center gap-3 text-left"
                  aria-expanded={open === e.id}
                >
                  <ChevronRight
                    size={14}
                    className={`shrink-0 text-faint transition-transform duration-[180ms] ${open === e.id ? "rotate-90" : ""}`}
                  />
                  <span className="flex min-w-0 flex-col">
                    <span className="flex items-center gap-2">
                      <span className="truncate font-mono text-[13px] text-ink">
                        {e.host}
                      </span>
                      <Badge tone={st.tone} dot>
                        {st.label}
                      </Badge>
                    </span>
                    <span className="truncate text-[13px] text-muted">
                      {[
                        e.description,
                        e.events.map((x) => EVENT_LABEL[x]).join(", "),
                        `${e.sent} sent`,
                        e.failed ? `${e.failed} failed` : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </span>
                </button>
                {note?.id === e.id ? (
                  <span
                    className={`min-w-0 text-[12px] [overflow-wrap:anywhere] ${note.ok ? "text-signal-text" : "text-warning"}`}
                  >
                    {note.text}
                  </span>
                ) : null}
                <Button
                  variant="ghost"
                  size="sm"
                  busy={testing === e.id}
                  disabled={!!testing}
                  onClick={() =>
                    void act(async () => {
                      setNote(null);
                      setTesting(e.id);
                      const r = await api<{
                        status: string;
                        code: number | null;
                        error: string | null;
                      }>("test", { id: e.id, event: e.events[0] });
                      setNote({
                        id: e.id,
                        ok: r.status === "done",
                        text:
                          r.status === "done"
                            ? `Sent, ${r.code}`
                            : (r.error ?? "Failed"),
                      });
                      data.reload();
                    }).finally(() => setTesting(null))
                  }
                >
                  Send test
                </Button>
                <MoreMenu
                  items={[
                    { label: "Edit", run: () => setEditing(e) },
                    {
                      label: e.active ? "Pause" : "Resume",
                      run: () =>
                        void act(() =>
                          data.mutate(
                            (l) => ({
                              ...l,
                              endpoints: l.endpoints.map((x) =>
                                x.id === e.id ? { ...x, active: !e.active } : x,
                              ),
                            }),
                            () =>
                              api("change", {
                                id: e.id,
                                endpoint: { active: !e.active },
                              }),
                          ),
                        ),
                    },
                    {
                      label: "Rotate secret",
                      run: () =>
                        void act(async () => {
                          if (
                            !(await askConfirm("Rotate signing secret", {
                              body: "The current secret stops working immediately.",
                              ok: "Rotate secret",
                            }))
                          )
                            return;
                          setSecret(
                            (
                              await api<{ secret: string }>("roll", {
                                id: e.id,
                              })
                            ).secret,
                          );
                          data.reload();
                        }),
                    },
                    {
                      label: "Delete",
                      danger: true,
                      run: () =>
                        void act(async () => {
                          if (
                            !(await askConfirm(`Delete ${e.host}`, {
                              body: "The endpoint will stop receiving events, and its delivery history is deleted.",
                              ok: "Delete",
                              danger: true,
                            }))
                          )
                            return;
                          await data.mutate(
                            (l) => ({
                              ...l,
                              endpoints: l.endpoints.filter(
                                (x) => x.id !== e.id,
                              ),
                            }),
                            () => api("delete", { id: e.id }),
                          );
                        }),
                    },
                  ]}
                />
              </div>
              {e.last_error && st.label === "Failing" ? (
                <p className="border-t border-line px-4 py-2 text-[13px] text-danger">
                  {e.last_error}
                </p>
              ) : null}
              {!e.active && e.off_reason ? (
                <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-2">
                  <span className="min-w-0 text-[13px] text-danger">
                    {OFF_TEXT[e.off_reason]}
                  </span>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() =>
                      void act(async () => {
                        await api("change", {
                          id: e.id,
                          endpoint: { active: true },
                        });
                        data.reload();
                      })
                    }
                  >
                    Turn on
                  </Button>
                </div>
              ) : null}
              {open === e.id ? (
                <Sends
                  cacheKey={`webhooks:${ws.id}:sends:${e.id}:${e.sent}:${e.failed}`}
                  load={() => api<{ sends: Send[] }>("sends", { id: e.id })}
                  resend={(send) => api("resend", { send })}
                  hint={e.secret_hint}
                />
              ) : null}
            </section>
          );
        })}
        <div className="flex min-w-0 flex-col gap-2 pt-1">
          <div>
            <Button size="sm" variant="ghost" aria-expanded={checking} onClick={() => setChecking(!checking)}>
              <ChevronRight size={13} className={`transition-transform duration-[180ms] ${checking ? "rotate-90" : ""}`} />
              Verify signatures
            </Button>
          </div>
          {checking ? <SignatureCode /> : null}
        </div>
      </div>
    </Shell>
  );
}

/** One endpoint's last sends, newest first; a send opens to its body. */
function Sends({
  cacheKey,
  load,
  resend,
  hint,
}: {
  cacheKey: string;
  load: () => Promise<{ sends: Send[] }>;
  resend: (id: string) => Promise<unknown>;
  hint: string;
}) {
  // Opening an endpoint again shows its sends at once, from the cache.
  const data = useQuery(cacheKey, load);
  const [open, setOpen] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [resending, setResending] = useState<string | null>(null);
  return (
    <div className="anim-rise-sm border-t border-line">
      <div className="flex items-center justify-between px-4 py-2 text-[12px] text-muted">
        <span>Last 50 deliveries</span>
        <span className="font-mono">whsec_…{hint}</span>
      </div>
      <ErrorNote
        message={error || data.error}
        onRetry={!error && data.error ? data.reload : undefined}
        className="mx-4 mb-3"
      />
      {!data.data ? (
        <div className="px-4 pb-3">
          <Loading />
        </div>
      ) : !data.data.sends.length ? (
        <p className="px-4 pb-4 text-[13px] text-muted">No deliveries yet</p>
      ) : (
        <ul className="divide-y divide-line border-t border-line">
          {data.data.sends.map((s) => (
            <li key={s.id}>
              <div className="flex items-center gap-3 px-4 py-2">
                <button
                  type="button"
                  onClick={() => setOpen(open === s.id ? null : s.id)}
                  className="flex min-w-0 flex-1 items-center gap-3 text-left text-[13px]"
                >
                  <span className="w-36 shrink-0 truncate font-mono text-[12px] text-ink">
                    {s.event}
                  </span>
                  <Badge tone={SEND_STATE[s.status].tone}>
                    {SEND_STATE[s.status].label}
                  </Badge>
                  {s.test ? <Badge>Test</Badge> : null}
                  <span className="truncate text-muted">
                    {s.code ? `${s.code}` : (s.error ?? "")}
                  </span>
                </button>
                <span className="shrink-0 text-[12px] text-faint tabular-nums">
                  {when(s.created_at)}
                </span>
                <span className="flex w-24 shrink-0 justify-end">
                  {!s.test && (s.status === "failed" || s.status === "done") ? (
                    <Button
                      variant="plain"
                      size="sm"
                      busy={resending === s.id}
                      disabled={!!resending}
                      onClick={async () => {
                        setError("");
                        setResending(s.id);
                        try {
                          await resend(s.id);
                          data.reload();
                        } catch (e) {
                          setError(errorText(e));
                        } finally {
                          setResending(null);
                        }
                      }}
                    >
                      Resend
                    </Button>
                  ) : null}
                </span>
              </div>
              {open === s.id ? (
                <div className="flex flex-col gap-2 px-4 pb-3">
                  {s.error ? (
                    <p className="text-[13px] text-danger">{s.error}</p>
                  ) : null}
                  {s.status === "retrying" && s.next_at ? (
                    <p className="text-[13px] text-muted">
                      Next attempt {when(s.next_at)}
                    </p>
                  ) : null}
                  {s.answer_head ? (
                    <>
                      <span className="text-[12px] font-medium text-muted">
                        Answer
                      </span>
                      <pre className="max-h-40 overflow-auto rounded-sm bg-paper-deep p-3 font-mono text-[12px] leading-relaxed whitespace-pre-wrap text-body [overflow-wrap:anywhere]">
                        {s.answer_head}
                      </pre>
                    </>
                  ) : null}
                  <pre className="max-h-72 overflow-auto rounded-sm bg-paper-deep p-3 font-mono text-[12px] leading-relaxed text-body">
                    {JSON.stringify(s.body, null, 2)}
                  </pre>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function EndpointDialog({
  endpoint,
  events,
  onClose,
  onSave,
}: {
  endpoint: Endpoint | null;
  events: WebhookEvent[];
  onClose: () => void;
  onSave: (e: {
    url?: string;
    events: WebhookEvent[];
    description: string;
  }) => Promise<void>;
}) {
  const [url, setUrl] = useState("");
  const [picked, setPicked] = useState<WebhookEvent[]>(
    endpoint?.events ?? events,
  );
  const [description, setDescription] = useState(endpoint?.description ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [step, setStep] = useState<1 | 2>(1);
  // Editing keeps the saved address when the box is left empty.
  const addressed = (endpoint && !url.trim()) || /^https:\/\/\S+$/.test(url.trim());
  const ready = addressed && picked.length > 0;
  return (
    <Wizard
      name={endpoint ? "Edit endpoint" : "Add endpoint"}
      label={endpoint ? "Edit endpoint" : "Add endpoint"}
      step={step}
      of={2}
      title={step === 1 ? "Enter the endpoint URL" : "Choose events"}
      stage={<EventsPicture events={picked.map((e) => ({ label: EVENT_LABEL[e], group: EVENT_GROUPS.find((g) => g.events.includes(e))?.label ?? "" }))} host={typedHost(url) || (endpoint?.host ?? "")} name={description.trim()} />}
      onBack={step === 2 ? () => (setError(""), setStep(1)) : undefined}
      onClose={onClose}
      footer={
        step === 1 ? (
          <Button disabled={!addressed} onClick={() => setStep(2)} icon={<ArrowRight size={14} />}>
            Continue
          </Button>
        ) : (
          <Button
            disabled={!ready}
            busy={busy}
            onClick={async () => {
              setBusy(true);
              setError("");
              try {
                await onSave({
                  ...(url.trim() ? { url: url.trim() } : {}),
                  events: picked,
                  description,
                });
              } catch (e) {
                setError(errorText(e));
                setBusy(false);
              }
            }}
          >
            {endpoint ? "Save" : "Add endpoint"}
          </Button>
        )
      }
    >
      {step === 1 ? (
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (addressed) setStep(2);
          }}
        >
        <label className="flex flex-col gap-1.5">
          <FieldName>Address</FieldName>
          <Input
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder={endpoint ? `https://${endpoint.host}/…` : "https://"}
            autoFocus
          />
        </label>
        <label className="flex flex-col gap-1.5">
          <FieldName>Name</FieldName>
          <Input
            value={description}
            maxLength={120}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Zapier"
          />
        </label>
          <button type="submit" hidden />
        </form>
      ) : (
        <div className="flex flex-col gap-6">
          {EVENT_GROUPS.map((g) => {
            const shown = g.events.filter((ev) => events.includes(ev));
            if (!shown.length) return null;
            const all = shown.every((ev) => picked.includes(ev));
            return (
              <div key={g.id} className="flex flex-col gap-2.5">
                <div className="flex min-w-0 items-center justify-between gap-3 px-4">
                  <span className="text-[14px] font-medium text-ink">
                    {g.label}
                  </span>
                  <Toggle
                    label={`All ${g.label.toLowerCase()} events`}
                    on={all}
                    onChange={(on) =>
                      setPicked(
                        on
                          ? events.filter(
                              (x) => shown.includes(x) || picked.includes(x),
                            )
                          : picked.filter((x) => !shown.includes(x)),
                      )
                    }
                  />
                </div>
                <ul className="divide-y divide-line rounded-xl bg-card shadow-rest">
                  {shown.map((ev) => (
                    <li
                      key={ev}
                      className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3"
                    >
                      <span className="min-w-0 flex-1 text-[14px] text-ink">
                        {EVENT_LABEL[ev]}
                      </span>
                      <span className="font-mono text-[12px] text-faint">
                        {ev}
                      </span>
                      <Toggle
                        label={EVENT_LABEL[ev]}
                        on={picked.includes(ev)}
                        onChange={(on) =>
                          setPicked(
                            on
                              ? events.filter(
                                  (x) => x === ev || picked.includes(x),
                                )
                              : picked.filter((x) => x !== ev),
                          )
                        }
                      />
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      )}
      <ErrorNote message={error} className="mt-4" />
    </Wizard>
  );
}

/** The signing secret, shown once. */
function SecretDialog({
  secret,
  onClose,
}: {
  secret: string;
  onClose: () => void;
}) {
  return (
    <Wizard
      label="Signing secret"
      title="Copy your signing secret"
      sub="It won't be shown again."
      size="wide"
      onClose={onClose}
      footer={<Button onClick={onClose}>Done</Button>}
    >
      <div className="flex flex-col gap-3">
        <div className="flex items-center gap-2 rounded-sm border border-line-strong bg-paper-deep px-3 py-2">
          <code className="min-w-0 flex-1 break-all font-mono text-[12px] text-ink">
            {secret}
          </code>
          <CopyButton text={secret} label="Copy secret" size={13} />
        </div>
        <SignatureCode />
      </div>
    </Wizard>
  );
}

/** How to check the Claritia-Signature header, in Node and Python. */
function SignatureCode() {
  const [lang, setLang] = useState<"node" | "python">("node");
  return (
    <CodeBox
      code={lang === "node" ? SIGNATURE_NODE : SIGNATURE_PYTHON}
      bar={
        <Segmented
          size="sm"
          label="Language"
          value={lang}
          options={[
            { value: "node", label: "Node" },
            { value: "python", label: "Python" },
          ]}
          onChange={setLang}
        />
      }
    />
  );
}
