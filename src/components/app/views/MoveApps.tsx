"use client";

// Move from another tool (docs/audienceful-gaps-plan.md G7): Mailchimp, Kit and beehiiv, on the Apps page. Connect,
// see each list or publication with its size, pick, move: a setup page of two steps. The move_page jobs do the copying
// (188); the card shows their progress, and Try again carries on from where a failed move stopped.

import { useEffect, useState } from "react";
import { entryOf } from "@/lib/sources/catalog";
import type { ToolDetail } from "@/lib/sources/details";
import type { Found } from "@/lib/sources/moves";
import { BrandLogo } from "../BrandLogo";
import { ConnectApp } from "../ConnectApp";
import { Badge, Button, Checkbox, ErrorNote, errorText, getJson, Loading, must, postJson, useLoad, type ViewProps } from "../ui";
import { Wizard } from "../Wizard";
import { ConnectPicture } from "../WizardPictures";
import { ConnectForm } from "./SourcesSettings";

export const MOVE_TOOLS = [
  { id: "mailchimp", name: "Mailchimp", domain: "mailchimp.com" },
  { id: "kit", name: "Kit", domain: "kit.com" },
  { id: "beehiiv", name: "beehiiv", domain: "beehiiv.com" },
] as const;
type Tool = (typeof MOVE_TOOLS)[number];

/** What a move reads from each tool (src/lib/sources/moves.ts). */
const READS: Record<Tool["id"], ToolDetail["permissions"]> = {
  mailchimp: ["See your audiences.", "Read their people, with consent, tags and sign-up dates."],
  kit: ["Read your subscribers, with consent and sign-up dates.", "Read your tags."],
  beehiiv: ["See your publications.", "Read their subscribers, with consent, tags and custom fields.", "Read your past issues."],
};

type Pick = { id: string; name: string; kind: "list" | "newsletter"; size: number; done: number; finished: boolean };
type Move = {
  id: string;
  tool: string;
  source_id: string;
  status: "running" | "done" | "failed";
  error: string | null;
  counts: { people?: number; joined?: number; suppressed?: number; issues?: number };
  picks: Pick[];
};
type Source = { id: string; kind: string; status: string };

const POLL_MS = 3000;
const PERCENT = 100;
/** Picked lists named in the picture. */
const SHOWN = 5;
const num = (n: number) => n.toLocaleString("en-US");
const people = (n: number) => `${num(n)} ${n === 1 ? "person" : "people"}`;

export function MoveApps({ sb, session, ws, role }: ViewProps) {
  const owner = role === "owner";
  const sources = useLoad(async () => must(await sb.from("sources").select("id, kind, status").eq("workspace_id", ws.id).in("kind", MOVE_TOOLS.map((t) => t.id)).neq("status", "disconnected")) as Source[], ws.id);
  const moves = useLoad(async () => must(await sb.rpc("moves_overview", { p_ws: ws.id })) as Move[], ws.id);
  const running = (moves.data ?? []).some((m) => m.status === "running");
  const reloadMoves = moves.reload;
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => reloadMoves(), POLL_MS);
    return () => clearInterval(t);
  }, [running, reloadMoves]);

  return (
    <section aria-label="Move from another tool" className="flex min-w-0 flex-col gap-3">
      <p className="text-[13.5px] text-muted">Consent, tags and sign-up dates come across. People who left stay unsubscribed.</p>
      <ul className="flex min-w-0 flex-col gap-3">
        {MOVE_TOOLS.map((t) => (
          <MoveCard
            key={t.id}
            tool={t}
            owner={owner}
            session={session}
            wsId={ws.id}
            source={(sources.data ?? []).find((s) => s.kind === t.id) ?? null}
            move={(moves.data ?? []).find((m) => m.tool === t.id) ?? null}
            onChange={() => {
              sources.reload();
              moves.reload();
            }}
          />
        ))}
      </ul>
    </section>
  );
}

function MoveCard({ tool, owner, session, wsId, source, move, onChange }: { tool: Tool; owner: boolean; session: ViewProps["session"]; wsId: string; source: Source | null; move: Move | null; onChange: () => void }) {
  const [step, setStep] = useState<"connect" | "pick" | null>(null);
  const [byKey, setByKey] = useState(tool.id !== "mailchimp");
  // Just connected: its id, before the list of connections is read again.
  const [fresh, setFresh] = useState("");
  const [keyNote, setKeyNote] = useState("");
  const [found, setFound] = useState<Found[] | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const entry = entryOf(tool.id);
  const live = move && move.source_id === source?.id ? move : null;

  const sourceId = source?.id ?? fresh;

  // Kit and beehiiv take a key; Mailchimp signs in, or takes a key when sign-in isn't set up here.
  const signIn = async () => {
    setError("");
    setBusy(true);
    try {
      const r = await postJson<{ url?: string; id?: string }>(session, "/api/sources/connect", { workspaceId: wsId, kind: tool.id });
      if (r.url) return window.location.assign(r.url);
      if (r.id) connected(r.id);
    } catch (e) {
      const msg = errorText(e);
      if (/key/i.test(msg)) {
        setKeyNote(msg);
        setByKey(true);
      } else setError(msg);
    } finally {
      setBusy(false);
    }
  };
  const find = async (id: string) => {
    setError("");
    setFound(null);
    setStep("pick");
    try {
      const r = await getJson<{ found: Found[] }>(session, `/api/apps/move?workspaceId=${wsId}&sourceId=${id}`);
      setFound(r.found);
      setPicked(new Set(r.found.map((f) => f.id)));
    } catch (e) {
      setError(errorText(e));
    }
  };
  const connected = (id: string) => {
    setFresh(id);
    onChange();
    void find(id);
  };
  const close = () => {
    setStep(null);
    setError("");
    setKeyNote("");
  };
  const start = async () => {
    if (!sourceId) return;
    setError("");
    setBusy(true);
    try {
      await postJson(session, "/api/apps/move", { workspaceId: wsId, sourceId, ids: [...picked] });
      setStep(null);
      onChange();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const retry = async () => {
    if (!live) return;
    setError("");
    try {
      await postJson(session, "/api/apps/move", { workspaceId: wsId, moveId: live.id });
      onChange();
    } catch (e) {
      setError(errorText(e));
    }
  };

  const badge = live?.status === "running" ? <Badge tone="gray" dot>Moving</Badge> : live?.status === "done" ? <Badge tone="green" dot>Moved</Badge> : live?.status === "failed" ? <Badge tone="red" dot>Stopped</Badge> : source ? <Badge tone="green" dot>Connected</Badge> : null;
  const action = !source ? (
    <Button size="sm" variant="ghost" onClick={() => setStep("connect")} disabled={!owner}>
      Connect
    </Button>
  ) : live?.status === "running" ? null : (
    <Button size="sm" variant="ghost" onClick={() => void find(source.id)} disabled={!owner}>
      {live?.status === "done" ? "Move again" : "Find lists"}
    </Button>
  );
  const chosen = (found ?? []).filter((f) => picked.has(f.id));
  const total = chosen.reduce((n, f) => n + f.size, 0);

  return (
    <li className="flex min-w-0 flex-col gap-4 rounded-xl bg-card p-4 shadow-rest">
      <div className="flex min-w-0 flex-wrap items-center gap-3">
        <BrandLogo domain={tool.domain} name={tool.name} size={36} />
        <span className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          <span className="text-[14px] font-medium text-ink">{tool.name}</span>
          {badge}
        </span>
        {action}
      </div>
      {step ? null : <ErrorNote message={error} onClose={() => setError("")} />}
      {step === "connect" && entry ? (
        <ConnectApp
          name={tool.name}
          domain={tool.domain}
          detail={{ about: "", permissions: READS[tool.id] }}
          step={1}
          of={2}
          error={error}
          onClose={close}
          form={byKey ? <ConnectForm session={session} wsId={wsId} entry={entry} note={keyNote} signIn={null} onDone={connected} /> : null}
          footer={
            byKey ? null : (
              <Button onClick={() => void signIn()} busy={busy}>
                {busy ? "Opening…" : "Connect"}
              </Button>
            )
          }
        />
      ) : null}
      {step === "pick" ? (
        <Wizard
          name={`Move from ${tool.name}`}
          title="Choose what to bring over"
          step={2}
          of={2}
          stage={<ConnectPicture apps={[{ key: tool.id, logo: <BrandLogo domain={tool.domain} name={tool.name} size={48} />, name: tool.name, line: found ? people(total) : undefined }]} lines={chosen.slice(0, SHOWN).map((f) => f.name)} />}
          onClose={close}
          footer={
            found?.length ? (
              <Button onClick={() => void start()} disabled={!picked.size || busy} busy={busy}>
                {picked.size ? `Move ${people(total)}` : "Move"}
              </Button>
            ) : null
          }
        >
          <div className="flex min-w-0 flex-col gap-4">
            <ErrorNote message={error} onRetry={found ? undefined : () => void find(sourceId)} />
            {found?.length ? (
              <ul className="flex min-w-0 flex-col divide-y divide-line">
                {found.map((f) => (
                  <li key={f.id} className="flex min-w-0 items-center gap-3 py-3">
                    <span className="min-w-0 flex-1">
                      <Checkbox
                        on={picked.has(f.id)}
                        onChange={(on) => {
                          const next = new Set(picked);
                          if (on) next.add(f.id);
                          else next.delete(f.id);
                          setPicked(next);
                        }}
                        label={f.name}
                      >
                        {f.name}
                      </Checkbox>
                    </span>
                    <span className="shrink-0 text-[13px] text-muted tabular-nums">{people(f.size)}</span>
                  </li>
                ))}
              </ul>
            ) : found ? (
              <p className="text-[14px] text-muted">Nothing to move.</p>
            ) : error ? null : (
              <Loading />
            )}
          </div>
        </Wizard>
      ) : null}
      {live ? <Progress move={live} onRetry={owner ? () => void retry() : undefined} /> : null}
    </li>
  );
}

function Progress({ move, onRetry }: { move: Move; onRetry?: () => void }) {
  const c = move.counts;
  const summary = [people(c.people ?? 0) + " moved", c.suppressed ? `${num(c.suppressed)} kept unsubscribed` : "", c.issues ? `${num(c.issues)} past issues` : ""].filter(Boolean).join(" · ");
  return (
    <div className="flex min-w-0 flex-col gap-3">
      {move.status === "failed" ? <ErrorNote message={move.error ?? "The move stopped."} onRetry={onRetry} /> : null}
      <ul className="flex min-w-0 flex-col gap-2.5">
        {move.picks.map((p) => {
          const pct = p.finished ? PERCENT : p.size ? Math.min(PERCENT, Math.round((p.done / p.size) * PERCENT)) : 0;
          return (
            <li key={p.id} className="flex min-w-0 flex-col gap-1.5">
              <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3">
                <span className="min-w-0 text-[13px] text-ink">{p.name}</span>
                <span className="text-[12px] text-muted tabular-nums">{p.finished ? people(p.done) : `${num(p.done)} of ${num(p.size)}`}</span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-paper-deep" role="progressbar" aria-label={p.name} aria-valuemin={0} aria-valuemax={PERCENT} aria-valuenow={pct}>
                <div className={`h-full rounded-full ${p.finished ? "bg-signal" : "bg-ink/40"}`} style={{ width: `${pct}%` }} />
              </div>
            </li>
          );
        })}
      </ul>
      {move.status !== "running" ? <p className="text-[12.5px] text-muted">{summary}</p> : null}
    </div>
  );
}
