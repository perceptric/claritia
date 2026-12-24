"use client";

// Social › Accounts, built in (docs/tia-campaigns-plan.md Part 6, docs/social-plan.md): the accounts Tia posts to, connected right here.
// Connect sends the person straight to the network's own sign-in and the network sends them back to this page,
// which finishes a pick when the network shared several Pages or accounts. Capybaroar runs it underneath and never
// shows (/api/social).

import { useEffect, useRef, useState } from "react";
import { REASON_TEXT, returnOf, type Channel, type Network, type PickOption, type PostsView, type SocialView } from "@/lib/social/shape";
import { Clock, Plus } from "../../Icons";
import { NetworkLogo } from "../NetworkLogo";
import { askConfirm } from "../Dialogs";
import { Wizard } from "../Wizard";
import { ConnectPicture } from "../WizardPictures";
import { toast } from "../Toaster";
import { Badge, Button, Checkbox, ErrorNote, errorText, getJson, Loading, Page, postJson, useQuery, type ViewProps } from "../ui";
import { mediaOfPost, PostPicture, usePosts, when } from "./parts";

export const socialKey = (ws: string) => `social:${ws}`;
const DAY_MS = 86_400_000;
const SPAN_DAYS = 60;
/** Recent pictures on an account's card. */
const PICTURES = 3;
type Pick = { token: string; network: string; options: PickOption[] };

export function AccountsPage(props: ViewProps) {
  const { session, ws, navigate } = props;
  const q = useQuery(socialKey(ws.id), () => getJson<SocialView>(session, `/api/social?workspaceId=${ws.id}`));
  // The same posts the Posts page reads, for each account's last pictures and next post. The page works without them.
  const [range] = useState(() => ({ from: new Date(Date.now() - SPAN_DAYS * DAY_MS), to: new Date(Date.now() + SPAN_DAYS * DAY_MS) }));
  const posts = usePosts(props, range.from, range.to).data;
  // Back from a network's sign-in: read once from the address.
  const [back] = useState(() =>
    typeof window === "undefined" ? null : returnOf(new URLSearchParams(window.location.search)),
  );
  const [error, setError] = useState(() =>
    back?.status === "error" ? (REASON_TEXT[back.reason] ?? "The account didn't connect. Try again.") : "",
  );
  const handled = useRef(false);
  const [busy, setBusy] = useState("");
  const [pick, setPick] = useState<Pick | null>(null);

  // Back from a network's sign-in: say how it went, or show its accounts to pick from. The address is cleaned so a
  // reload doesn't repeat it.
  useEffect(() => {
    const r = back;
    if (!r || r.status === "none" || handled.current) return;
    handled.current = true;
    window.history.replaceState(null, "", window.location.pathname);
    if (r.status === "connected") toast("Connected");
    if (r.status !== "pick" || !r.pick) return;
    const load = async () => {
      try {
        const p = await getJson<{ network: string; options: PickOption[] }>(session, `/api/social?workspaceId=${ws.id}&pick=${encodeURIComponent(r.pick)}`);
        setPick({ token: r.pick, network: p.network, options: p.options });
      } catch (e) {
        setError(errorText(e));
      }
    };
    void load();
  }, [back, session, ws.id]);

  const connect = async (network: string) => {
    setBusy(network);
    setError("");
    try {
      const r = await postJson<{ url: string }>(session, "/api/social", { workspaceId: ws.id, action: "connect", network });
      window.location.assign(r.url);
    } catch (e) {
      setError(errorText(e));
      setBusy("");
    }
  };
  const disconnect = async (c: Channel, name: string) => {
    if (!(await askConfirm(`Disconnect ${c.name}`, { body: `Scheduled posts for this ${name} account won't be published.`, ok: "Disconnect", danger: true }))) return;
    try {
      await postJson(session, "/api/social", { workspaceId: ws.id, action: "disconnect", channelId: c.id });
      q.reload();
    } catch (e) {
      setError(errorText(e));
    }
  };

  const names = new Map((q.data?.networks ?? []).map((n) => [n.id, n.name]));
  const nameOf = (id: string) => names.get(id) ?? id;
  const body = () => {
    if (q.error) return <ErrorNote message={q.error} onRetry={q.reload} />;
    if (!q.data) return <Loading />;
    if (!q.data.on) return <p className="text-[13px] text-muted">Social accounts aren&apos;t available on this server yet.</p>;
    const { channels, networks } = q.data;
    return (
      <>
        {pick ? <PickAccounts pick={pick} name={nameOf(pick.network)} session={session} ws={ws.id} done={() => { setPick(null); q.reload(); }} /> : null}
        <section aria-label="Connected" className="flex min-w-0 flex-col gap-3">
          <h2 className="text-[16px] font-bold tracking-[-0.018em] text-ink">Connected</h2>
          {channels.length ? (
            <ul className="grid min-w-0 grid-cols-[repeat(auto-fill,minmax(min(280px,100%),1fr))] gap-3.5">
              {channels.map((c) => (
                <AccountCard key={c.id} c={c} name={nameOf(c.network)} view={posts} busy={busy} connect={() => void connect(c.network)} disconnect={() => void disconnect(c, nameOf(c.network))} open={(id) => navigate("social", `post/${id}`)} />
              ))}
            </ul>
          ) : (
            <p className="text-[13px] text-muted">No accounts yet.</p>
          )}
        </section>
        <section aria-label="Add an account" className="flex min-w-0 flex-col gap-3">
          <h2 className="text-[16px] font-bold tracking-[-0.018em] text-ink">Add an account</h2>
          <ul className="grid min-w-0 grid-cols-[repeat(auto-fill,minmax(min(200px,100%),1fr))] gap-2">
            {networks.map((n: Network) => (
              <li key={n.id} className="min-w-0">
                <button
                  type="button"
                  disabled={!!busy}
                  onClick={() => void connect(n.id)}
                  className="lift group flex w-full min-w-0 items-center gap-3 rounded-xl bg-card px-3.5 py-3 text-left text-[14px] text-ink shadow-rest focus-visible:shadow-focus disabled:opacity-60"
                >
                  <NetworkLogo id={n.id} name={n.name} size={32} />
                  <span className="min-w-0 flex-1 font-medium break-words">{n.name}</span>
                  {busy === n.id ? (
                    <span className="text-[12px] text-muted">Opening</span>
                  ) : (
                    <span aria-hidden="true" className="flex size-6 shrink-0 items-center justify-center rounded-full bg-chip text-muted transition-colors duration-[150ms] group-hover:bg-brand group-hover:text-on-brand">
                      <Plus size={13} />
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        </section>
      </>
    );
  };

  return (
    <Page title="Accounts" trail={[{ label: "Social", onClick: () => navigate("social") }]}>
      <div className="mx-auto flex max-w-[920px] min-w-0 flex-col gap-8 pb-6">
        <ErrorNote message={error} onClose={() => setError("")} />
        {body()}
      </div>
    </Page>
  );
}

/** One connected account: its last posts' pictures, its name and network, and when it posts next. */
function AccountCard({ c, name, view, busy, connect, disconnect, open }: { c: Channel; name: string; view: PostsView | null; busy: string; connect: () => void; disconnect: () => void; open: (id: string) => void }) {
  const mine = (view?.posts ?? []).filter((p) => p.publish_at && p.channels.some((x) => x.channel_id === c.id)).sort((a, b) => a.publish_at!.localeCompare(b.publish_at!));
  const next = mine.find((p) => p.status === "scheduled");
  const last = mine
    .filter((p) => p.status === "published" || p.status === "partial")
    .reverse()
    .slice(0, PICTURES);
  const lost = c.status === "reconnect";
  return (
    <li className="flex min-w-0 flex-col overflow-hidden rounded-xl bg-card shadow-rest">
      {last.length ? (
        <span className={`grid h-[92px] auto-cols-fr grid-flow-col gap-px bg-card ${lost ? "opacity-45 grayscale" : ""}`}>
          {last.map((p) => (
            <button key={p.id} type="button" title={p.text} aria-label={p.text} onClick={() => open(p.id)} className="min-w-0 overflow-hidden outline-none focus-visible:shadow-focus">
              <PostPicture media={mediaOfPost(p, view!.media)} small className="h-[92px] w-full" />
            </button>
          ))}
        </span>
      ) : null}
      <span className="flex min-w-0 flex-1 flex-col gap-3 p-4">
        <span className="flex min-w-0 items-center gap-3">
          <NetworkLogo id={c.network} name={name} size={32} />
          <span className="min-w-0 flex-1 text-[14px] break-words text-ink">
            <span className="block font-semibold">{c.name}</span>
            <span className="block text-[13px] text-muted">{name}</span>
          </span>
        </span>
        <span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5">
          {lost ? <Badge tone="amber">Reconnection required</Badge> : <Badge tone="green">Connected</Badge>}
          {next ? (
            <span className="inline-flex items-center gap-1.5 text-[13px] text-muted tabular-nums">
              <Clock size={13} />
              {`Next ${when(next.publish_at)}`}
            </span>
          ) : null}
        </span>
        <span className="mt-auto flex min-w-0 flex-wrap items-center gap-1.5">
          {lost ? (
            <Button size="sm" variant="ghost" busy={busy === c.network} disabled={!!busy} onClick={connect}>
              Reconnect
            </Button>
          ) : null}
          <Button size="sm" variant={lost ? "plain" : "ghost"} onClick={disconnect}>
            Disconnect
          </Button>
        </span>
      </span>
    </li>
  );
}

/** The Pages or accounts a network shared: pick which ones Tia may post to. */
function PickAccounts({ pick, name, session, ws, done }: { pick: Pick; name: string; session: ViewProps["session"]; ws: string; done: () => void }) {
  const [on, setOn] = useState<Set<string>>(new Set(pick.options.length === 1 ? [pick.options[0]!.id] : []));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const flip = (id: string, v: boolean) => {
    const next = new Set(on);
    if (v) next.add(id);
    else next.delete(id);
    setOn(next);
  };
  const save = async () => {
    setBusy(true);
    setError("");
    try {
      await postJson(session, "/api/social", { workspaceId: ws, action: "pick", token: pick.token, ids: [...on] });
      toast("Connected");
      done();
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  };
  const picked = pick.options.filter((o) => on.has(o.id));
  return (
    <Wizard
      name="Connect accounts"
      title={`Choose ${name} accounts`}
      label={`Select ${name} accounts`}
      onClose={done}
      stage={<ConnectPicture apps={(picked.length ? picked : [{ id: "none", name }]).map((o) => ({ key: o.id, logo: <NetworkLogo id={pick.network} name={name} size={48} />, name: o.name, line: picked.length ? name : undefined }))} />}
      footer={
        <Button busy={busy} disabled={!on.size} onClick={() => void save()}>
          Connect {on.size || ""}
        </Button>
      }
    >
      <ul className="flex min-w-0 flex-col divide-y divide-line">
        {pick.options.map((o) => (
          <li key={o.id} className="flex min-w-0 py-3 first:pt-0">
            <Checkbox on={on.has(o.id)} onChange={(v) => flip(o.id, v)}>
              <span className="text-[16px] break-words text-ink">{o.name}</span>
            </Checkbox>
          </li>
        ))}
      </ul>
      <ErrorNote message={error} className="mt-4" />
    </Wizard>
  );
}
