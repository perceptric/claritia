// The guided setup after sign-up (src/lib/setup.ts). They prove: only a new workspace's owner sees it, a step in
// progress comes back after the calendar sign-in, and "done" ends it for good; the team guessed from the email; the
// first forms point at real templates; invites are clean.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanDomain, FIRST_FORMS, guessTeam, nextStep, parseInvites, SETUP_STEPS, setupStep, toolsShown } from "../src/lib/setup.ts";
import { PAGE_TOOLS } from "../src/lib/sources/details.ts";
import { catOf } from "../src/lib/sources/appGroups.ts";
import { templateById as formTemplate } from "../src/lib/forms/gallery/catalog.ts";
import { templateById as meetingTemplate } from "../src/lib/meetings/templates.ts";

test("only a new workspace's owner starts it, a step in progress comes back, and done ends it", () => {
  assert.equal(setupStep({ named: false, role: "owner", stored: null }), "team");
  assert.equal(setupStep({ named: false, role: "member", stored: null }), null);
  assert.equal(setupStep({ named: true, role: "owner", stored: null }), null);
  assert.equal(setupStep({ named: undefined, role: "owner", stored: null }), null);
  // Back from Google Calendar: the workspace is named now, the step stays.
  assert.equal(setupStep({ named: true, role: "owner", stored: "calendar" }), "calendar");
  assert.equal(setupStep({ named: false, role: "owner", stored: "done" }), null);
  assert.equal(setupStep({ named: false, role: "owner", stored: "junk" }), "team");
  assert.equal(nextStep("team"), "calendar");
  assert.deepEqual(SETUP_STEPS, ["team", "calendar", "tools", "domain", "form", "invite"], "tools and domain come after the calendar (G1)");
  assert.equal(nextStep("calendar"), "tools");
  assert.equal(nextStep("tools"), "domain");
  assert.equal(nextStep("domain"), "form");
  // A step in progress comes back after a reload.
  assert.equal(setupStep({ named: true, role: "owner", stored: "domain" }), "domain");
  assert.equal(nextStep("invite"), null);
});

test("a work email gives the team's name and site; free mail gives nothing", () => {
  assert.deepEqual(guessTeam("ana@acme.com"), { name: "Acme", site: "acme.com" });
  assert.deepEqual(guessTeam("ana@mail.acme-labs.co.uk"), { name: "Acme Labs", site: "acme-labs.co.uk" });
  assert.deepEqual(guessTeam("Ana@Sub.Acme.IO"), { name: "Acme", site: "acme.io" });
  assert.deepEqual(guessTeam("ana@gmail.com"), { name: "", site: "" });
  assert.deepEqual(guessTeam("ana@localhost"), { name: "", site: "" });
  assert.deepEqual(guessTeam(""), { name: "", site: "" });
});

test("every first form is a real booking template with a real meeting template", () => {
  for (const f of FIRST_FORMS) {
    assert.ok(formTemplate(f.template), `form template ${f.template}`);
    const m = meetingTemplate(f.meeting);
    assert.ok(m, `meeting template ${f.meeting}`);
    // One host: the free plan's single meeting type, booked by the form.
    assert.equal(m.kind, "one", f.meeting);
  }
});

test("invites are clean, once each, never your own", () => {
  assert.deepEqual(parseInvites(" Sam@Acme.com, ana@acme.com\nlee@acme.com; sam@acme.com bad", "ana@acme.com"), ["sam@acme.com", "lee@acme.com"]);
  assert.deepEqual(parseInvites("", "a@b.co"), []);
  assert.equal(parseInvites(Array.from({ length: 20 }, (_, i) => `p${i}@acme.com`).join(","), "").length, 10);
});

test("Connect your tools: a group and a search narrow the list; every tool has a group (G1)", () => {
  const tools = PAGE_TOOLS.map((e) => ({ kind: e.kind, label: e.label, group: catOf(e) as string }));
  assert.equal(toolsShown(tools, "all", "").length, tools.length);
  const crm = toolsShown(tools, "crm", "");
  assert.ok(crm.some((t) => t.kind === "hubspot") && crm.every((t) => t.group === "crm"));
  assert.deepEqual(toolsShown(tools, "all", "  HUBS ").map((t) => t.kind), ["hubspot"]);
  assert.deepEqual(toolsShown(tools, "email", "hubspot"), [], "a search inside another group finds nothing");
});

test("a typed sending domain is cleaned, and anything else is refused (G1)", () => {
  assert.equal(cleanDomain("Acme.com"), "acme.com");
  assert.equal(cleanDomain(" https://www.acme.com/about "), "acme.com");
  assert.equal(cleanDomain("mail.acme.co.uk."), "mail.acme.co.uk");
  for (const bad of ["", "acme", "ana@acme.com", "-acme.com", "acme..com", "acme.c"]) assert.equal(cleanDomain(bad), "", bad);
});
