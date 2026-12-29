import assert from "node:assert/strict";
import { test } from "node:test";
import { SIGNATURE_NODE } from "../src/lib/webhooks/snippets.ts";
import { gzipSync } from "node:zlib";
import { headOf } from "../src/lib/safeFetch.ts";
import { checkEndpoint, retryDelayS, sampleBody, sendWebhook, signature } from "../src/lib/webhooks/endpoints.ts";
import { EVENT_GROUPS, eventName, WEBHOOK_EVENTS } from "../src/lib/webhooks/events.ts";

// The Node code shown in Settings › Webhooks and /docs/api is run here against a real signature (T4), so it works.
type Verify = (body: string, header: string, secret: string) => boolean;
const shown = async (): Promise<Verify> => ((await import(`data:text/javascript,${encodeURIComponent(SIGNATURE_NODE)}`)) as { verify: Verify }).verify;

test("the shown Node check accepts a fresh signed send and refuses a changed body, a wrong secret and an old one", async () => {
  const verify = await shown();
  const body = JSON.stringify({ id: "evt_1", type: "email.delivered", data: { to: "ana@example.com" } });
  const now = Math.floor(Date.now() / 1000);
  const header = signature("whsec_abc", body, now);
  assert.equal(verify(body, header, "whsec_abc"), true);
  assert.equal(verify(`${body} `, header, "whsec_abc"), false);
  assert.equal(verify(body, header, "whsec_other"), false);
  assert.equal(verify(body, signature("whsec_abc", body, now - 3600), "whsec_abc"), false);
  assert.equal(verify(body, "t=1,v1=zz", "whsec_abc"), false);
});

test("retries wait 30 s, doubling, up to about 64 minutes, within 15% either way", () => {
  assert.equal(retryDelayS(1, () => 0.5), 30);
  assert.equal(retryDelayS(2, () => 0.5), 60);
  assert.equal(retryDelayS(8, () => 0.5), 3840);
  assert.equal(retryDelayS(20, () => 0.5), 3840, "capped at 7 doublings");
  assert.equal(retryDelayS(1, () => 0), 26);
  assert.equal(retryDelayS(1, () => 1), 35);
  const total = Array.from({ length: 8 }, (_, i) => retryDelayS(i + 1, () => 0.5)).reduce((a, b) => a + b, 0);
  assert.ok(total > 7000 && total < 8000, "8 retries take about 2 hours in all");
});

test("every event is in exactly one group, with a label", () => {
  const grouped = EVENT_GROUPS.flatMap((g) => [...g.events]);
  assert.deepEqual([...grouped].sort(), [...WEBHOOK_EVENTS].sort());
  assert.equal(new Set(grouped).size, grouped.length);
  assert.equal(eventName("person.created"), "Contacts: Added");
  assert.equal(eventName("email.bounced"), "Transactional emails: Bounced");
});

test("an endpoint can ask for email events, and a test send looks like a real one", () => {
  const r = checkEndpoint({ url: "https://app.example/hook", events: ["email.bounced", "newsletter.subscribed"] });
  assert.deepEqual("events" in r && r.events, ["email.bounced"]);
  const b = sampleBody("email.bounced", "ws");
  assert.deepEqual([b.type, b.test, b.data.bounce, b.data.tags], ["email.bounced", true, "hard", [{ name: "order", value: "1042" }]]);
});

test("a receiver that answers with a huge body is read for its first 2 KB only", async () => {
  let read = 0;
  const endless = () => new Response(new ReadableStream({ pull: (c) => (read++, c.enqueue(new Uint8Array(1024).fill(97))) }), { status: 500 });
  const r = await sendWebhook(
    { url: "https://hook.example/x", secret: "s", delivery: "d", body: sampleBody("person.created", "ws") },
    { fetcher: (async () => endless()) as never, resolve: (async () => [{ address: "93.184.216.34", family: 4 }]) as never },
  );
  assert.deepEqual([r.status, r.head?.length], ["retry", 2048]);
  assert.ok(read < 10, `${read} KB read`);
  const small = new Response(new Response(gzipSync(Buffer.alloc(50_000_000, 97))).body!.pipeThrough(new DecompressionStream("gzip")));
  assert.equal((await headOf(small, 200)).length, 200);
  assert.equal(await headOf(new Response(null, { status: 204 }), 200), "");
});
