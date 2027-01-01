// STOP replies from a team's own Twilio (src/lib/texts/hooks.ts): it answers only for the numbers it sends from here. The
// team holds the key its messages are signed with, so it could otherwise write a STOP for anyone's number.
import assert from "node:assert/strict";
import { test } from "node:test";
import { twilioFromKeys } from "../src/lib/texts/twilio.ts";
import { sendersOf, speaksFor } from "../src/lib/texts/senders.ts";

const MG = `MG${"a".repeat(32)}`;
const keys = (v: Record<string, string>) => twilioFromKeys((k) => ({ account_sid: `AC${"b".repeat(32)}`, auth_token: "t", ...v })[k] ?? "");

test("a team's Twilio speaks for its own numbers alone", () => {
  const own = sendersOf(keys({ from: "+15550001111", whatsapp_from: "whatsapp:+15550002222" }));
  assert.deepEqual(speaksFor(["+15550001111"], own), ["+15550001111"]);
  assert.deepEqual(speaksFor(["+15550002222"], own), ["+15550002222"]);
  assert.deepEqual(speaksFor(["+18005550100", "*", ""], own), []);
  assert.deepEqual(speaksFor([MG, "+18005550100"], sendersOf(keys({ from: MG }))), [MG]);
});

test("Claritia's own account: the number and its service, once each, never every number", () => {
  assert.deepEqual(speaksFor([MG, "+18005550100", "+18005550100"], null), [MG, "+18005550100"]);
  assert.deepEqual(speaksFor(["*", ""], null), []);
});
