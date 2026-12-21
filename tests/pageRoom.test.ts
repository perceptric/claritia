// Keeping the page in view: a side sheet docks beside the page where the window has room (Sheet.tsx), the / skill
// menu opens on the side of the box with room (parts.tsx), and a visitor's country comes from DB-IP's database on
// the server when no CDN header names it (src/lib/visitors/geo.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import { docks, PAGE_MIN } from "../src/components/app/sheetDock.ts";
import { MENU_MAX, menuPlace } from "../src/components/app/skills/menuPlace.ts";
import { countryCode, countryOfIp } from "../src/lib/visitors/geo.ts";

test("a sheet docks beside the page only while the page keeps its room", () => {
  assert.equal(
    docks(760, 1680),
    true,
    "a wide visit panel on a laptop at full width",
  );
  assert.equal(docks(480, 1440), true);
  assert.equal(docks(760, 1280), false, "too narrow: it slides over the page");
  assert.equal(docks(480, 1024), false);
  assert.equal(docks(480, 480 + 16 + PAGE_MIN), true, "exactly enough room");
  assert.equal(docks(480, 480 + 16 + PAGE_MIN - 1), false);
});

test("the skill menu opens above while it fits, else on the side with more room", () => {
  assert.deepEqual(
    menuPlace(600, 200),
    { below: false, max: MENU_MAX },
    "room above for all of it",
  );
  assert.deepEqual(
    menuPlace(120, 600),
    { below: true, max: MENU_MAX },
    "a box near the top opens downward",
  );
  assert.deepEqual(
    menuPlace(250, 220),
    { below: false, max: 234 },
    "more room above: shorter, still above",
  );
  assert.deepEqual(
    menuPlace(200, 260),
    { below: true, max: 244 },
    "more room below: shorter, below",
  );
  assert.equal(menuPlace(40, 60).max, 160, "never shorter than a few rows");
});

test("a visitor's country comes from their address", () => {
  assert.equal(countryOfIp("8.8.8.8"), "US");
  assert.equal(countryOfIp("14.161.0.1"), "VN");
  assert.equal(
    countryOfIp(" 81.2.69.142 "),
    "GB",
    "spaces around the address are fine",
  );
  assert.equal(countryOfIp("2001:ee0::1"), "VN", "IPv6 too");
});

test("private, broken and missing addresses have no country", () => {
  for (const ip of [
    "10.0.0.1",
    "2001:db8::1",
    "::1",
    "192.168.1.1",
    "127.0.0.1",
    "not an ip",
    "",
    null,
    undefined,
  ])
    assert.equal(countryOfIp(ip), null, String(ip));
  assert.equal(countryCode({ country_code: "ZZ" }), null, "DB-IP's unknown");
  assert.equal(countryCode({ country_code: "vn" }), "VN");
  assert.equal(countryCode({}), null);
  assert.equal(countryCode(null), null);
});
