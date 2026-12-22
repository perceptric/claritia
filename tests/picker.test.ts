// A picker given only its size gets the input's box (Quiet hours and Social's filters showed as loose text).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const source = readFileSync(new URL("../src/components/app/Select.tsx", import.meta.url), "utf8");
const ONLY_SIZE = new RegExp(/const ONLY_SIZE = \/(.+)\/;/.exec(source)![1]!);

test("a picker with only sizes, or nothing, gets the box; one with its own look keeps it", () => {
  for (const c of ["", "w-28", "h-9 w-full", "h-[34px] min-w-0 flex-1"]) assert.ok(ONLY_SIZE.test(c), c);
  for (const c of ["h-8 rounded-md bg-card", "text-[13px]", "w-full px-2"]) assert.ok(!ONLY_SIZE.test(c), c);
});
