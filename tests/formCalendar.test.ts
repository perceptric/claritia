// A team's own calendar on the thank-you (docs/forms-calendar.md): what people paste, what's kept, and what's never let
// through. The flaky cases are the point: a whole embed code, a link with somebody's name still in it, a calendar no
// frame can hold, and a page that only looks like one.
import assert from "node:assert/strict";
import { test } from "node:test";
import { calendarName, calendarSrc, cleanCalendar, readCalendar, reportsBooking, saysBooked, wantsCalendar, withCalendar } from "../src/lib/studio/calendar.ts";
import { checkStudioPage } from "../src/lib/studio/check.ts";
import { templateById } from "../src/lib/forms/gallery/catalog.ts";
import { templateDraft } from "../src/lib/studio/templatePage.ts";
import { cleanPage } from "../src/lib/studio/page.ts";

const kept = (raw: string) => {
  const r = readCalendar(raw);
  return r && "calendar" in r ? r.calendar : r;
};

test("a link, with or without https, is the calendar", () => {
  assert.equal(kept("https://calendly.com/acme/demo"), "https://calendly.com/acme/demo");
  assert.equal(kept("  calendly.com/acme/demo\n"), "https://calendly.com/acme/demo");
  assert.equal(kept("cal.com/maya/30min"), "https://cal.com/maya/30min");
  assert.equal(kept("https://meetings-eu1.hubspot.com/maya/demo?uuid=1"), "https://meetings-eu1.hubspot.com/maya/demo?uuid=1");
  assert.equal(kept("https://savvycal.com/maya/chat"), "https://savvycal.com/maya/chat");
  assert.equal(kept("https://calendar.google.com/calendar/u/0/appointments/schedules/AcZssZ1abcdefghij"), "https://calendar.google.com/calendar/appointments/schedules/AcZssZ1abcdefghij");
});

test("an embed code gives its address, and none of its script", () => {
  const codes: [string, string][] = [
    // Calendly, inline and by script.
    ['<!-- Calendly inline widget begin --><div class="calendly-inline-widget" data-url="https://calendly.com/acme/demo?hide_gdpr_banner=1&amp;primary_color=0a7d55" style="min-width:320px;height:700px;"></div><script type="text/javascript" src="https://assets.calendly.com/assets/external/widget.js" async></script>', "https://calendly.com/acme/demo?hide_gdpr_banner=1&primary_color=0a7d55"],
    ["<script>Calendly.initInlineWidget({ url: 'https://calendly.com/acme/demo', parentElement: document.getElementById('x') });</script>", "https://calendly.com/acme/demo"],
    // Cal.com's snippet names the page and where its server is.
    ['<div style="width:100%" id="my-cal-inline-demo"></div><script>(function (C, A, L) { let d = C.document; })(window, "https://app.cal.com/embed/embed.js", "init");Cal("init", "demo", {origin:"https://app.cal.com"});Cal.ns.demo("inline", {elementOrSelector:"#my-cal-inline-demo",config:{"layout":"month_view"},calLink: "acme/demo"});</script>', "https://cal.com/acme/demo"],
    ['<Cal namespace="demo" calLink="acme/demo" style={{width:"100%"}} />', "https://cal.com/acme/demo"],
    ['<iframe src="https://cal.com/acme/demo/embed?embed=true"></iframe>', "https://cal.com/acme/demo"],
    // HubSpot
    ['<div class="meetings-iframe-container" data-src="https://meetings.hubspot.com/maya/demo?embed=true"></div><script type="text/javascript" src="https://static.hsappstatic.net/MeetingsEmbed/ex/MeetingsEmbedCode.js"></script>', "https://meetings.hubspot.com/maya/demo"],
    // Google and Microsoft
    ['<!-- Google Calendar Appointment Scheduling begin --><iframe src="https://calendar.google.com/calendar/appointments/schedules/AcZssZ1abcdefghij?gv=true" style="border: 0" width="100%" height="600" frameborder="0"></iframe>', "https://calendar.google.com/calendar/appointments/schedules/AcZssZ1abcdefghij?gv=true"],
    ["<iframe src='https://outlook.office365.com/owa/calendar/Acme@acme.com/bookings/' width='100%' height='100%' scrolling='yes' style='border:0'></iframe>", "https://outlook.office365.com/owa/calendar/Acme@acme.com/bookings/"],
    ["<script>SavvyCal('init');SavvyCal('inline', { link: 'maya/chat', selector: '#booking-page' });</script>", "https://savvycal.com/maya/chat"],
    ["<iframe width='100%' height='750px' src='https://acme.zohobookings.com/portal-embed#/123' frameborder='0'></iframe>", "https://acme.zohobookings.com/portal-embed#/123"],
  ];
  for (const [code, url] of codes) assert.equal(kept(code), url, code.slice(0, 60));
});

test("a calendar no form can hold becomes the button's link, and nonsense is refused", () => {
  assert.deepEqual(readCalendar("https://tidycal.com/maya/demo"), { link: "https://tidycal.com/maya/demo" });
  assert.deepEqual(readCalendar('<div class="tidycal-embed" data-path="maya/demo"></div><script src="https://asset-tidycal.b-cdn.net/js/embed.js"></script>'), { link: "https://tidycal.com/maya/demo" });
  assert.deepEqual(readCalendar("acme.com/book"), { link: "https://acme.com/book" });
  for (const bad of ["", "hello", "my calendar", "javascript:alert(1)", "http://calendly.com/a/b", "data:text/html,x", '<script src="https://assets.calendly.com/assets/external/widget.js"></script>', "https://user:pw@calendly.com/a"]) assert.equal(readCalendar(bad), null, bad);
});

test("an address that only looks like a calendar never gets a frame", () => {
  for (const bad of ["https://calendly.com.evil.dev/a/b", "https://evil.dev/calendly.com/a", "https://notcalendly.com/a", "https://calendar.google.com/calendar/embed?src=x", "https://outlook.office.com/mail/", "https://calendly.com/", "https://calendly.com:8443/a/b"]) {
    assert.equal(cleanCalendar(bad), "", bad);
    assert.equal(calendarSrc(bad), "", bad);
  }
});

test("the person's name and email go in the way each tool reads them, and never stay in what's kept", () => {
  const who = { first: "Ana", last: "Ruiz Vega", email: "ana+demo@acme.com" };
  const q = (url: string) => new URL(calendarSrc(url, who)).searchParams;
  assert.equal(q("https://calendly.com/acme/demo").get("name"), "Ana Ruiz Vega");
  assert.equal(q("https://calendly.com/acme/demo").get("email"), "ana+demo@acme.com");
  assert.equal(q("https://calendly.com/acme/demo").get("embed_type"), "Inline");
  assert.equal(q("https://cal.com/acme/demo").get("embed"), null);
  assert.equal(q("https://meetings.hubspot.com/maya/demo").get("lastName"), "Ruiz Vega");
  assert.equal(q("https://savvycal.com/maya/chat").get("display_name"), "Ana Ruiz Vega");
  assert.match(calendarSrc("https://calendly.com/acme/demo", who), /name=Ana%20Ruiz%20Vega&email=ana%2Bdemo%40acme\.com/);
  // Google and Microsoft take no name in the address, so none is sent.
  assert.ok(!calendarSrc("https://calendar.google.com/calendar/appointments/schedules/AcZssZ1abcdefghij", who).includes("acme"));
  assert.equal(cleanCalendar("https://calendly.com/acme/demo?name=Bo&email=bo@x.com&month=2027-01"), "https://calendly.com/acme/demo?month=2027-01");
  // Nobody known yet: no empty boxes in the address.
  assert.ok(!/name=|email=/.test(calendarSrc("https://calendly.com/acme/demo")));
  assert.equal(calendarName("https://acme.cal.com/demo"), "Cal.com");
});

const html = (cal: string, cta = "") => `<div class="page"><form><label for="e">Work email</label><input id="e" name="email" type="email" data-cl-save="email" required><button type="submit">Book a demo</button></form><section data-cl-thanks hidden class="thanks"><h2 class="heading">Thank you</h2><p class="text">We have it.</p>${cta}${cal}</section></div>`;

test("a page keeps a real calendar and drops a made-up one, frames and scripts", () => {
  const ok = cleanPage(html('<div data-cl-calendar="https://calendly.com/acme/demo?a=1&amp;email=x@y.com"></div>'));
  assert.match(ok.html, /<div data-cl-calendar="https:\/\/calendly\.com\/acme\/demo\?a=1"><\/div>/);
  // Cleaned again, it's the same page: a save never changes it.
  assert.equal(cleanPage(ok.html).html, ok.html);
  const bad = cleanPage(html('<div data-cl-calendar="https://evil.dev/x"></div><iframe src="https://calendly.com/a/b"></iframe><script>1</script>'));
  assert.ok(!/evil|iframe|script|data-cl-calendar/.test(bad.html));
});

test("a calendar stands in for the button's link in the form check", () => {
  const cta = '<a class="btn" data-cl-cta>Book a time</a>';
  const codes = (h: string) => checkStudioPage({ html: h, after: { kind: "thanks" }, industry: null, langs: {} } as never).map((i) => (i as { code?: string; id?: string }).code ?? (i as { id?: string }).id);
  assert.ok(codes(html("", cta)).includes("thanks-button"));
  assert.ok(!codes(html('<div data-cl-calendar="https://calendly.com/acme/demo"></div>', cta)).includes("thanks-button"));
});

test("a booked time is heard from the three calendars that say so, and nothing else counts as one", () => {
  assert.ok(saysBooked("Calendly", { event: "calendly.event_scheduled", payload: {} }));
  assert.ok(saysBooked("Cal.com", { originator: "CAL", type: "bookingSuccessfulV2", data: {} }));
  assert.ok(saysBooked("Cal.com", { originator: "CAL", type: "bookingSuccessful" }));
  assert.ok(saysBooked("HubSpot Meetings", { meetingBookSucceeded: true }));
  assert.ok(saysBooked("HubSpot Meetings", '{"meetingBookSucceeded":true}'));
  // What they say while someone is only looking.
  for (const d of [{ event: "calendly.date_and_time_selected" }, { event: "calendly.page_height" }, { originator: "CAL", type: "availabilityLoaded" }, { type: "bookingSuccessful" }, { meetingBookSucceeded: "no" }, null, "", "hello", "{bad", 7, []])
    for (const tool of ["Calendly", "Cal.com", "HubSpot Meetings", "SavvyCal", ""]) assert.ok(!saysBooked(tool, d), `${tool} ${JSON.stringify(d)}`);
  // One tool's words from another tool's page.
  assert.ok(!saysBooked("Cal.com", { event: "calendly.event_scheduled" }));
  assert.ok(reportsBooking("https://calendly.com/acme/demo") && reportsBooking("https://acme.cal.com/demo") && reportsBooking("https://meetings-eu1.hubspot.com/maya"));
  for (const u of ["https://savvycal.com/maya/chat", "https://calendar.google.com/calendar/appointments/schedules/AcZssZ1abcdefghij", "https://acme.com/book", ""]) assert.ok(!reportsBooking(u), u);
});

test("a new form gets the calendar on its thank-you, and it's still there after the page is cleaned", () => {
  const page = templateDraft(templateById("saas.demo-for-a-buying-committee")!, "").page!.html;
  const with1 = withCalendar(page, readCalendar('<div data-url="https://calendly.com/acme/demo?a=1&b=2"></div>'));
  const thanks = /<section data-cl-thanks[\s\S]*?<\/section>/.exec(cleanPage(with1).html)![0];
  assert.match(thanks, /data-cl-calendar="https:\/\/calendly\.com\/acme\/demo\?a=1&amp;b=2"/);
  assert.equal(with1.split("data-cl-calendar").length, 2);
  // A booking page we can't show opens from the button.
  assert.match(withCalendar(page, readCalendar("https://acme.com/book$&")), /data-cl-cta href="https:\/\/acme\.com\/book\$&amp;"/);
  assert.equal(withCalendar(page, null), page);
  // Added later from the checklist: only to a thank-you that has none.
  assert.ok(wantsCalendar(page));
  for (const has of [with1, withCalendar(page, readCalendar("https://acme.com/book"))]) assert.ok(!wantsCalendar(has) && !wantsCalendar(cleanPage(has).html));
  assert.ok(!wantsCalendar("<p>No thank-you</p>"));
  // A thank-you that offers no booking, as a trial's, isn't missing one.
  assert.ok(!wantsCalendar(templateDraft(templateById("saas.free-trial")!, "").page!.html));
});
