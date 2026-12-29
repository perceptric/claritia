// A time with no offset is in the team's zone, across a clock change; one with an offset is left alone.
import assert from "node:assert/strict";
import { test } from "node:test";
import { timesIn } from "../src/lib/teamTime.ts";

test("times without an offset are read where the team is", () => {
  const tz = "America/Los_Angeles";
  assert.deepEqual(timesIn({ send_at: "2027-01-05T09:00:00", publish_at: "2027-07-05 09:00", goes_out: "2027-01-05" }, tz), {
    send_at: "2027-01-05T17:00:00.000Z",
    publish_at: "2027-07-05T16:00:00.000Z",
    goes_out: "2027-01-05T08:00:00.000Z",
  });
});

test("everything else stays as it was: an offset, words, other arguments", () => {
  const args = { send_at: "2027-01-05T09:00:00+01:00", publish_at: "tomorrow", goes_out: null, due: "2027-01-05", name: "2027-01-05" };
  assert.deepEqual(timesIn(args, "America/Los_Angeles"), args);
  assert.deepEqual(timesIn({ goes_out: "2027-13-45" }, "UTC"), { goes_out: "2027-13-45" });
});
