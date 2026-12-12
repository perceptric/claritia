// Live editing (relay/collab.mjs, docs/optimize-plan.md O4) against a real relay on a random port: a bad token and a
// non-member are refused; two members of a canvas see each other and nobody else does; cursors and documents reach only
// the room; an edit claim blocks the other person and frees after its time, on release, or when its socket drops; and
// a burst of documents ends with the last one.
import assert from "node:assert/strict";
import type { Server } from "node:http";
import { after, before, test } from "node:test";
import { WebSocket } from "ws";
import {
  connectCollab,
  type Claim,
  type CollabStatus,
  type Peer,
  type SocketMaker,
} from "../src/lib/collab/client.ts";
// @ts-expect-error Plain JavaScript modules.
import { createCollab } from "../relay/collab.mjs";
// @ts-expect-error Plain JavaScript modules.
import { createRelay } from "../relay/relay.mjs";

const WS_A = "11111111-1111-4111-8111-111111111111";
const WS_B = "22222222-2222-4222-8222-222222222222";
const EMAIL = "33333333-3333-4333-8333-333333333333";
const CLAIM_MS = 300;
const WAIT_MS = 2_000;
const QUIET_MS = 150;
const BURST = 5;
const OPEN = 1;
const CLOSE_NOT_SIGNED_IN = 4401;
const CLOSE_NOT_MEMBER = 4403;
const SECRET_LENGTH = 40;
const AT = { x: 120, y: 48 };
const PEOPLE: Record<
  string,
  { id: string; name: string; workspaces: string[] }
> = {
  lena: { id: "u-lena", name: "Lena", workspaces: [WS_A] },
  sam: { id: "u-sam", name: "Sam", workspaces: [WS_A] },
  ola: { id: "u-ola", name: "Ola", workspaces: [WS_B] },
};
const collab = createCollab({
  claimMs: CLAIM_MS,
  verify: async (token: string) =>
    PEOPLE[token] ? { id: PEOPLE[token]!.id, name: PEOPLE[token]!.name } : null,
  isMember: async (token: string, ws: string) =>
    !!PEOPLE[token]?.workspaces.includes(ws),
});
const relay = createRelay({
  secret: "x".repeat(SECRET_LENGTH),
  verifyKey: async () => null,
  saveTunnel: async () => "",
  touchTunnel: async () => undefined,
  closeTunnel: async () => undefined,
  collab,
});
let base = "";
before(async () => {
  const server = relay.server as Server;
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  base = `ws://127.0.0.1:${(server.address() as { port: number }).port}/collab`;
});
after(async () => {
  await relay.close();
});

type Msg = { t: string; [k: string]: unknown };
/** A browser on the canvas: every frame it got, and a way to wait for the next one that fits. */
async function join(token: string, workspace = WS_A, group = "g1") {
  const ws = new WebSocket(base);
  const got: Msg[] = [];
  const waiting: { fits: (m: Msg) => boolean; done: (m: Msg) => void }[] = [];
  const closed = new Promise<number>((r) => ws.on("close", (code) => r(code)));
  ws.on("message", (raw) => {
    const m = JSON.parse(String(raw)) as Msg;
    got.push(m);
    waiting
      .filter((w) => w.fits(m))
      .forEach((w) => (waiting.splice(waiting.indexOf(w), 1), w.done(m)));
  });
  await new Promise((r) => ws.on("open", r));
  ws.send(JSON.stringify({ t: "auth", token, workspace, group }));
  /** The first frame that fits, from frame `from` on (earlier frames are skipped). */
  const next = (fits: (m: Msg) => boolean, from = 0) =>
    new Promise<Msg>((resolve, reject) => {
      const seen = got.slice(from).find(fits);
      if (seen) return resolve(seen);
      const timer = setTimeout(
        () => reject(new Error("Nothing came")),
        WAIT_MS,
      );
      waiting.push({ fits, done: (m) => (clearTimeout(timer), resolve(m)) });
    });
  const say = (m: Msg) => ws.send(JSON.stringify(m));
  return {
    ws,
    got,
    next,
    say,
    closed,
    hello: () => next((m) => m.t === "hello"),
  };
}
const quiet = () => new Promise((r) => setTimeout(r, QUIET_MS));
const claimsNow = (got: Msg[]) =>
  (got.filter((m) => m.t === "claims").at(-1)?.claims ?? []) as {
    email: string;
    by: { name: string };
  }[];

test("a bad token and someone from another workspace are refused", async () => {
  const stranger = await join("nobody");
  assert.equal(await stranger.closed, CLOSE_NOT_SIGNED_IN);
  const ola = await join("ola", WS_A);
  assert.equal(await ola.closed, CLOSE_NOT_MEMBER);
});

test("two people on one canvas see each other; cursors reach only their room", async () => {
  const lena = await join("lena");
  await lena.hello();
  const sam = await join("sam");
  const hi = await sam.hello();
  assert.deepEqual(
    (hi.peers as { name: string }[]).map((p) => p.name),
    ["Lena"],
  );
  const joined = await lena.next((m) => m.t === "join");
  assert.equal((joined.peer as { name: string }).name, "Sam");
  const other = await join("lena", WS_A, "g2");
  await other.hello();
  sam.say({ t: "cursor", ...AT });
  const c = await lena.next((m) => m.t === "cursor");
  assert.deepEqual([c.x, c.y], [AT.x, AT.y]);
  await quiet();
  assert.equal(
    other.got.filter((m) => m.t === "cursor").length,
    0,
    "another group's canvas sees nothing",
  );
  sam.ws.close();
  const left = await lena.next((m) => m.t === "leave");
  assert.equal(left.id, (hi.me as { id: string }).id);
  [lena, other].forEach((p) => p.ws.close());
});

test("an edit claim blocks the other person, and frees after its time or on release", async () => {
  const lena = await join("lena", WS_A, "g3");
  await lena.hello();
  const sam = await join("sam", WS_A, "g3");
  await sam.hello();
  lena.say({ t: "claim", email: EMAIL });
  await sam.next((m) => m.t === "claims" && claimsNow([m]).length === 1);
  assert.equal(claimsNow(sam.got)[0]!.by.name, "Lena");
  sam.say({ t: "doc", email: EMAIL, doc: { v: 1, by: "sam" } });
  const no = await sam.next((m) => m.t === "denied");
  assert.equal((no.by as { name: string }).name, "Lena");
  await quiet();
  assert.equal(
    lena.got.filter((m) => m.t === "doc").length,
    0,
    "Sam's change never reaches Lena",
  );
  // She stops: the claim frees on its own.
  await sam.next((m) => m.t === "claims" && claimsNow([m]).length === 0);
  sam.say({ t: "claim", email: EMAIL });
  await lena.next(
    (m) => m.t === "claims" && claimsNow([m])[0]?.by.name === "Sam",
  );
  const before = lena.got.length;
  sam.say({ t: "release", email: EMAIL });
  await lena.next(
    (m) => m.t === "claims" && claimsNow([m]).length === 0,
    before,
  );
  [lena, sam].forEach((p) => p.ws.close());
});

test("a dropped socket frees its claims; a burst of documents ends with the last one", async () => {
  const lena = await join("lena", WS_A, "g4");
  await lena.hello();
  const sam = await join("sam", WS_A, "g4");
  await sam.hello();
  Array.from({ length: BURST }, (_, i) => i).forEach((i) =>
    lena.say({ t: "doc", email: EMAIL, doc: { v: 1, step: i } }),
  );
  await sam.next(
    (m) => m.t === "doc" && (m.doc as { step: number }).step === BURST - 1,
  );
  const docs = sam.got.filter((m) => m.t === "doc");
  assert.ok(docs.length < BURST, `throttled: ${docs.length}`);
  lena.ws.terminate();
  await sam.next((m) => m.t === "leave");
  assert.equal(claimsNow(sam.got).length, 0);
  assert.equal(sam.ws.readyState, OPEN);
  sam.ws.close();
});

/** The browser's client, on the `ws` package, with short waits between tries. */
const QUICK_BACKOFF = [20, 40];
function client(token: string, workspace = WS_A, group = "g5") {
  const seen = {
    status: [] as CollabStatus[],
    room: {
      me: null as Peer | null,
      peers: [] as Peer[],
      claims: [] as Claim[],
    },
    tokens: 0,
  };
  const c = connectCollab({
    url: base,
    workspace,
    group,
    token: async () => (seen.tokens++, token),
    socket: ((u: string) => new WebSocket(u)) as unknown as SocketMaker,
    backoffMs: QUICK_BACKOFF,
    events: {
      onStatus: (st) => seen.status.push(st),
      onRoom: (r) => (seen.room = r),
    },
  });
  return { c, seen };
}
const until = async (ok: () => boolean) => {
  const end = Date.now() + WAIT_MS;
  const tick = async (): Promise<void> => {
    if (ok()) return;
    if (Date.now() > end) throw new Error("Timed out");
    await new Promise((r) => setTimeout(r, QUIET_MS / BURST));
    return tick();
  };
  await tick();
};

test("the browser's client: two people meet, and a drop comes back with a fresh token", async () => {
  const lena = client("lena");
  const sam = client("sam");
  await until(
    () =>
      lena.seen.room.peers.some((p) => p.name === "Sam") &&
      sam.seen.room.peers.some((p) => p.name === "Lena"),
  );
  // The relay drops Lena's socket: her client comes back on its own.
  const rooms = (
    collab as {
      rooms: Map<
        string,
        { peers: Map<string, { ws: { terminate: () => void }; name: string }> }
      >;
    }
  ).rooms;
  const peers = [...rooms.get(`${WS_A}:g5`)!.peers.values()];
  peers.find((p) => p.name === "Lena")!.ws.terminate();
  await until(
    () => lena.seen.status.filter((st) => st === "live").length === 2,
  );
  assert.equal(lena.seen.tokens, 2, "a fresh token for the second try");
  await until(
    () => sam.seen.room.peers.filter((p) => p.name === "Lena").length === 1,
  );
  [lena, sam].forEach((x) => x.c.close());
});

test("the browser's client stops for good when the person isn't a member", async () => {
  const ola = client("ola", WS_A);
  await until(() => ola.seen.status.at(-1) === "off" && ola.seen.tokens === 1);
  await quiet();
  assert.equal(ola.seen.tokens, 1, "no second try");
});
