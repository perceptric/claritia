// Live editing on the email canvas (docs/optimize-plan.md O4), on the relay's /collab path. People with the same canvas
// group open share a room (`<workspace>:<group>`), held in memory here: who's in it, where their cursors are, which
// email each is changing (an edit claim: read-only for the others, freed a few seconds after they stop or when they
// leave), the document as they change it, and "comments, versions or a save changed". Nothing is stored; the
// database stays the judge of every save (email_draft_save with a revision, 177).
//
// Frames are JSON text. The first must be {t: "auth", token, workspace, group} within 10 seconds.
//   in:  cursor {x, y} | claim {email} | release {email} | doc {email, doc} | changed {what, email}
//   out: hello {me, peers, claims} | join {peer} | leave {id} | cursor {id, x, y} | claims {claims} | denied {email, by}
//        | doc {id, email, doc} | changed {id, what, email}

const AUTH_MS = 10_000;
const PING_MS = 20_000;
const CLAIM_MS = 8_000;
const CURSOR_GAP_MS = 50;
const DOC_GAP_MS = 200;
const ROOM_MAX = 50;
const COLORS = 6;
const NAME_MAX = 60;
const MAX_TIMER_MS = 2_147_483_647;
const CHANGED = new Set(["comments", "versions", "saved"]);
/** A workspace id: "0b6c…-…" matches, "abc" doesn't. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** A canvas group: a group id, "ungrouped" or "wf:<id>"; "a b" doesn't match. */
const GROUP = /^[A-Za-z0-9:_-]{1,80}$/;

const colorOf = (id) => [...String(id)].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7) % COLORS;
const finite = (n) => typeof n === "number" && Number.isFinite(n);

/**
 * @param {{ verify: (token: string) => Promise<{ id: string, name: string, exp?: number } | null>,
 *   isMember: (token: string, workspace: string) => Promise<boolean>, claimMs?: number, log?: (...a: unknown[]) => void }} deps
 */
export function createCollab(deps) {
  const log = deps.log ?? (() => {});
  const claimMs = deps.claimMs ?? CLAIM_MS;
  /** room key → { peers: Map<conn id, conn>, claims: Map<email, { conn, timer }> } */
  const rooms = new Map();
  let nextId = 1;

  const send = (ws, msg) => ws.readyState === 1 && ws.send(JSON.stringify(msg));
  const peerOf = (c) => ({ id: c.id, user: c.user, name: c.name, color: c.color });
  const toRoom = (room, msg, except) => {
    for (const c of room.peers.values()) if (c !== except) send(c.ws, msg);
  };
  const claimsOf = (room) => [...room.claims].map(([email, k]) => ({ email, by: peerOf(k.conn) }));
  const freeClaim = (room, email) => {
    const k = room.claims.get(email);
    if (!k) return;
    clearTimeout(k.timer);
    room.claims.delete(email);
    toRoom(room, { t: "claims", claims: claimsOf(room) });
  };
  /** Takes or keeps a claim; false when someone else holds it. */
  const holdClaim = (room, c, email) => {
    const k = room.claims.get(email);
    if (k && k.conn !== c) return false;
    if (k) clearTimeout(k.timer);
    room.claims.set(email, { conn: c, timer: setTimeout(() => freeClaim(room, email), claimMs) });
    if (!k) toRoom(room, { t: "claims", claims: claimsOf(room) });
    return true;
  };

  const leave = (c) => {
    const room = rooms.get(c.room);
    if (!room || !room.peers.has(c.id)) return;
    room.peers.delete(c.id);
    for (const t of c.docTimers.values()) clearTimeout(t);
    clearTimeout(c.expTimer);
    const held = [...room.claims].filter(([, k]) => k.conn === c).map(([email]) => email);
    for (const email of held) {
      clearTimeout(room.claims.get(email).timer);
      room.claims.delete(email);
    }
    toRoom(room, { t: "leave", id: c.id });
    if (held.length) toRoom(room, { t: "claims", claims: claimsOf(room) });
    if (!room.peers.size) rooms.delete(c.room);
  };

  /** A doc goes out at most every DOC_GAP_MS per email; the last one in a burst always goes. */
  const sendDoc = (room, c, email, doc) => {
    const last = c.docAt.get(email) ?? 0;
    const wait = last + DOC_GAP_MS - Date.now();
    clearTimeout(c.docTimers.get(email));
    const go = () => {
      c.docTimers.delete(email);
      if (room.claims.get(email)?.conn !== c) return;
      c.docAt.set(email, Date.now());
      toRoom(room, { t: "doc", id: c.id, email, doc }, c);
    };
    if (wait <= 0) go();
    else c.docTimers.set(email, setTimeout(go, wait));
  };

  const onMessage = (c, msg) => {
    const room = rooms.get(c.room);
    if (!room || !msg || typeof msg !== "object") return;
    const email = typeof msg.email === "string" && UUID.test(msg.email) ? msg.email : null;
    if (msg.t === "cursor") {
      const now = Date.now();
      if (now - c.cursorAt < CURSOR_GAP_MS) return;
      c.cursorAt = now;
      const on = finite(msg.x) && finite(msg.y);
      toRoom(room, { t: "cursor", id: c.id, x: on ? msg.x : null, y: on ? msg.y : null }, c);
    } else if (msg.t === "claim" && email) {
      if (!holdClaim(room, c, email)) send(c.ws, { t: "denied", email, by: peerOf(room.claims.get(email).conn) });
    } else if (msg.t === "release" && email) {
      if (room.claims.get(email)?.conn === c) freeClaim(room, email);
    } else if (msg.t === "doc" && email && msg.doc && typeof msg.doc === "object") {
      if (!holdClaim(room, c, email)) return send(c.ws, { t: "denied", email, by: peerOf(room.claims.get(email).conn) });
      sendDoc(room, c, email, msg.doc);
    } else if (msg.t === "changed" && CHANGED.has(msg.what)) {
      toRoom(room, { t: "changed", id: c.id, what: msg.what, email }, c);
    }
  };

  const join = async (ws, msg) => {
    const workspace = typeof msg.workspace === "string" && UUID.test(msg.workspace) ? msg.workspace.toLowerCase() : null;
    const group = typeof msg.group === "string" && GROUP.test(msg.group) ? msg.group : null;
    const token = typeof msg.token === "string" ? msg.token : "";
    if (!workspace || !group || !token) return ws.close(4400, "Send a workspace, a group and a token");
    const who = await deps.verify(token).catch(() => null);
    if (!who) return ws.close(4401, "Sign in again");
    if (!(await deps.isMember(token, workspace).catch(() => false))) return ws.close(4403, "Not a member of this workspace");
    if (ws.readyState !== 1) return;
    const key = `${workspace}:${group}`;
    const room = rooms.get(key) ?? { peers: new Map(), claims: new Map() };
    if (room.peers.size >= ROOM_MAX) return ws.close(4429, "This canvas is full");
    rooms.set(key, room);
    const c = { id: `c${nextId++}`, ws, room: key, user: who.id, name: String(who.name || "Someone").slice(0, NAME_MAX), color: colorOf(who.id), cursorAt: 0, docAt: new Map(), docTimers: new Map(), expTimer: null };
    // The token's end closes the socket; the browser comes back with a fresh one.
    if (who.exp) c.expTimer = setTimeout(() => ws.close(4401, "Sign in again"), Math.min(Math.max(who.exp * 1000 - Date.now(), 0), MAX_TIMER_MS));
    send(ws, { t: "hello", me: peerOf(c), peers: [...room.peers.values()].map(peerOf), claims: claimsOf(room) });
    room.peers.set(c.id, c);
    toRoom(room, { t: "join", peer: peerOf(c) }, c);
    ws.on("message", (raw, isBinary) => {
      if (isBinary) return;
      try {
        onMessage(c, JSON.parse(String(raw)));
      } catch {
        // A bad frame is dropped.
      }
    });
    ws.on("close", () => leave(c));
  };

  /** Takes a socket on /collab. */
  const accept = (ws) => {
    let alive = true;
    ws.on("pong", () => (alive = true));
    const ping = setInterval(() => {
      if (!alive) return ws.terminate();
      alive = false;
      ws.ping();
    }, PING_MS);
    ws.on("close", () => clearInterval(ping));
    const timer = setTimeout(() => ws.close(4401, "No auth"), AUTH_MS);
    ws.once("message", (raw, isBinary) => {
      clearTimeout(timer);
      let msg = null;
      try {
        msg = isBinary ? null : JSON.parse(String(raw));
      } catch {
        msg = null;
      }
      if (!msg || msg.t !== "auth") return ws.close(4401, "Send auth first");
      join(ws, msg).catch((e) => {
        log("collab join failed", e?.message ?? e);
        ws.close(4500, "Relay error");
      });
    });
  };

  return { accept, rooms };
}
