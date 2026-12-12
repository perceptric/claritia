// The browser's side of live editing on the email canvas (docs/optimize-plan.md O4, relay/collab.mjs): one socket to
// the relay's /collab path for a canvas group. It signs in with the person's access token, comes back on its own after
// a drop (sooner at first, then every 30 seconds at most, with a fresh token), and stops for good when the relay says
// the person isn't a member. With no relay address (COLLAB_URL on the web app, read at run time) the canvas works
// alone, as before.

let collabUrl: string | null = null;
/** The relay's address, from the server's config (ClientApp). */
export const setCollabUrl = (u: string | null) =>
  void (collabUrl = u && /^wss?:\/\//.test(u) ? u : null);
export const getCollabUrl = () => collabUrl;

export type Peer = { id: string; user: string; name: string; color: number };
export type Claim = { email: string; by: Peer };
export type CollabStatus = "connecting" | "live" | "off";
export type ChangedWhat = "comments" | "versions" | "saved";

export type CollabEvents = {
  onStatus?: (s: CollabStatus) => void;
  /** Who's here (not counting me) and who is changing which email. */
  onRoom?: (r: { me: Peer | null; peers: Peer[]; claims: Claim[] }) => void;
  onCursor?: (id: string, at: { x: number; y: number } | null) => void;
  onDoc?: (id: string, email: string, doc: unknown) => void;
  onChanged?: (id: string, what: ChangedWhat, email: string | null) => void;
  onDenied?: (email: string, by: Peer) => void;
};

/** The parts of a WebSocket this needs, so tests can use the `ws` package. */
type Socket = {
  readyState: number;
  send: (data: string) => void;
  close: (code?: number) => void;
  onopen: (() => void) | null;
  onclose: ((e: { code: number }) => void) | null;
  onmessage: ((e: { data: unknown }) => void) | null;
};
export type SocketMaker = (url: string) => Socket;

const OPEN = 1;
/** Waits before trying again, then the last one each time. */
const SECOND_MS = 1000;
const BACKOFF_MS = [1, 2, 5, 10, 30].map((s) => s * SECOND_MS);
/** Closes that mean trying again won't help: a bad request or not a member. */
const CLOSE_BAD_REQUEST = 4400;
const CLOSE_NOT_MEMBER = 4403;
const CLOSE_UNKNOWN_PATH = 4404;
const CLOSE_NORMAL = 1000;
/** The relay takes frames up to 1 MiB; leave room. */
const MAX_FRAME = 900_000;
const FINAL = new Set([
  CLOSE_BAD_REQUEST,
  CLOSE_NOT_MEMBER,
  CLOSE_UNKNOWN_PATH,
]);

type Frame = { t: string; [k: string]: unknown };

export function connectCollab(o: {
  url: string;
  workspace: string;
  group: string;
  token: () => Promise<string | null>;
  events: CollabEvents;
  socket?: SocketMaker;
  backoffMs?: number[];
}) {
  const make: SocketMaker =
    o.socket ?? ((u) => new WebSocket(u) as unknown as Socket);
  const backoff = o.backoffMs ?? BACKOFF_MS;
  let ws: Socket | null = null;
  let tries = 0;
  let stopped = false;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let me: Peer | null = null;
  let peers: Peer[] = [];
  let claims: Claim[] = [];
  const room = () =>
    o.events.onRoom?.({ me, peers: [...peers], claims: [...claims] });

  const onFrame = (m: Frame) => {
    const handlers: Record<string, () => void> = {
      hello: () => {
        tries = 0;
        me = m.me as Peer;
        peers = (m.peers as Peer[]) ?? [];
        claims = (m.claims as Claim[]) ?? [];
        o.events.onStatus?.("live");
        room();
      },
      join: () => {
        peers = [
          ...peers.filter((p) => p.id !== (m.peer as Peer).id),
          m.peer as Peer,
        ];
        room();
      },
      leave: () => {
        peers = peers.filter((p) => p.id !== m.id);
        o.events.onCursor?.(String(m.id), null);
        room();
      },
      claims: () => {
        claims = (m.claims as Claim[]) ?? [];
        room();
      },
      cursor: () =>
        o.events.onCursor?.(
          String(m.id),
          typeof m.x === "number" && typeof m.y === "number"
            ? { x: m.x, y: m.y }
            : null,
        ),
      doc: () => o.events.onDoc?.(String(m.id), String(m.email), m.doc),
      changed: () =>
        o.events.onChanged?.(
          String(m.id),
          m.what as ChangedWhat,
          typeof m.email === "string" ? m.email : null,
        ),
      denied: () => o.events.onDenied?.(String(m.email), m.by as Peer),
    };
    handlers[m.t]?.();
  };

  const open = async () => {
    if (stopped) return;
    o.events.onStatus?.("connecting");
    const token = await o.token().catch(() => null);
    if (stopped) return;
    if (!token) return again();
    const s = make(o.url);
    ws = s;
    s.onopen = () =>
      s.send(
        JSON.stringify({
          t: "auth",
          token,
          workspace: o.workspace,
          group: o.group,
        }),
      );
    s.onmessage = (e) => {
      try {
        onFrame(JSON.parse(String(e.data)) as Frame);
      } catch {
        // A bad frame is dropped.
      }
    };
    s.onclose = (e) => {
      if (ws !== s) return;
      ws = null;
      me = null;
      peers = [];
      claims = [];
      room();
      if (FINAL.has(e.code)) return stop();
      again();
    };
  };
  const again = () => {
    if (stopped) return;
    o.events.onStatus?.("off");
    const wait = backoff[Math.min(tries, backoff.length - 1)]!;
    tries++;
    retry = setTimeout(() => void open(), wait);
  };
  const stop = () => {
    stopped = true;
    clearTimeout(retry);
    o.events.onStatus?.("off");
    const s = ws;
    ws = null;
    if (s && s.readyState <= OPEN) s.close(CLOSE_NORMAL);
  };
  const say = (m: Frame) => {
    if (!ws || ws.readyState !== OPEN || !me) return;
    const raw = JSON.stringify(m);
    // Past the relay's frame size, a live copy isn't sent: the others see the email when it saves.
    if (raw.length <= MAX_FRAME) ws.send(raw);
  };

  void open();
  return {
    /** Where my pointer is on the canvas, in canvas units; null when it left. */
    cursor: (at: { x: number; y: number } | null) =>
      say({ t: "cursor", x: at?.x ?? null, y: at?.y ?? null }),
    claim: (email: string) => say({ t: "claim", email }),
    release: (email: string) => say({ t: "release", email }),
    /** The email as I change it (claims it too). */
    doc: (email: string, doc: unknown) => say({ t: "doc", email, doc }),
    changed: (what: ChangedWhat, email: string | null) =>
      say({ t: "changed", what, email }),
    close: stop,
  };
}

export type Collab = ReturnType<typeof connectCollab>;
