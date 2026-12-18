// Fractional ranks (src/lib/rank.ts): every key made sorts strictly between its neighbours as plain ASCII, through
// many inserts in one gap and at both ends, next to the DB's 'a0' and backfilled 'a0001' keys.
import assert from "node:assert/strict";
import { test } from "node:test";
import { rankBetween } from "../src/lib/rank.ts";

const MANY = 500;
const KEY_MAX = 120;
const PAIR = 2;
const BACKFILL = ["a0001", "a0002", "a0003"];

const between = (a: string | null, b: string | null) => {
  const k = rankBetween(a, b);
  if (a !== null) assert.ok(a < k, `${a} < ${k}`);
  if (b !== null) assert.ok(k < b, `${k} < ${b}`);
  assert.ok(!k.endsWith("0"), `${k} ends in 0`);
  return k;
};
const sorted = (keys: string[]) => keys.every((k, i) => i === 0 || keys[i - 1]! < k);
const steps = Array.from({ length: MANY }, (_, i) => i);

test("a key fits between the DB default and the backfill, and around them", () => {
  between("a0", "a0001");
  between("a0001", "a0002");
  between(null, "a0");
  between("a0", null);
  between(null, null);
  between("a0002", "a0003");
});

test("many inserts right after one key stay between it and the last", () => {
  const out = steps.reduce((acc) => [acc[0]!, between(acc[0]!, acc[1]!), ...acc.slice(1)], ["a0001", "a0002"]);
  assert.ok(sorted(out));
  assert.equal(new Set(out).size, out.length);
  assert.ok(out.every((k) => k.length < KEY_MAX));
});

test("many inserts right before one key stay between the first and it", () => {
  const out = steps.reduce((acc) => {
    const [before, last] = acc.slice(-PAIR);
    return [...acc.slice(0, -1), between(before!, last!), last!];
  }, ["a0001", "a0002"]);
  assert.ok(sorted(out));
  assert.equal(new Set(out).size, out.length);
});

test("many inserts at the start and at the end", () => {
  const front = steps.reduce((acc) => [between(null, acc[0]!), ...acc], ["a0"]);
  const back = steps.reduce((acc) => [...acc, between(acc[acc.length - 1]!, null)], ["a0"]);
  assert.ok(sorted(front));
  assert.ok(sorted(back));
  assert.ok(back.every((k) => k.length < KEY_MAX));
});

test("inserts in the middle of a growing list keep it in order", () => {
  const out = steps.reduce((acc, i) => {
    const at = 1 + (i % (acc.length - 1));
    return [...acc.slice(0, at), between(acc[at - 1]!, acc[at]!), ...acc.slice(at)];
  }, BACKFILL);
  assert.ok(sorted(out));
  assert.equal(new Set(out).size, out.length);
});

test("bad neighbours throw", () => {
  assert.throws(() => rankBetween("a0002", "a0001"));
  assert.throws(() => rankBetween("a1", "a1"));
  assert.throws(() => rankBetween("a", "a0"));
  assert.throws(() => rankBetween("A0", null));
});
