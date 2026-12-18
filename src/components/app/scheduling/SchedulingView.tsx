"use client";

// Scheduling in three pages (docs/scheduling-simplify-plan.md Part B): Meetings (every meeting on the calendar),
// Meeting types (what people can book, with links and polls under its Kind dropdown, and your booking page as a sheet)
// and Availability (calendars, hours and days off on one page). Stripe and webhooks live in Settings. A calendar that needs signing in again gets a Reconnect
// line across the top; there is no setup line.

import { NAV, schedulingPage } from "@/lib/nav";
import { Section, type ViewProps } from "../ui";
import { AvailabilityPage } from "./AvailabilityPage";
import { ConnectCalendar } from "./ConnectCalendar";
import { MailLine } from "../meetings/MailHealth";
import { TypesPage } from "./TypesPage";
import { UpcomingPage } from "./UpcomingPage";

export function SchedulingView(props: ViewProps) {
  const p = schedulingPage(props.id);
  // Each page is its own sidebar item (docs/email-canvas-plan.md Part A): its title is the item's name, no tab row.
  const title = NAV.find((n) => n.route === "scheduling" && n.page === p.page)?.label ?? "Meetings";
  const nav = { title, tabs: [], current: p.page, onPick: (t: string) => props.navigate("scheduling", t), banner: (
      <>
        <ConnectCalendar sb={props.sb} session={props.session} ws={props.ws} />
        <MailLine session={props.session} ws={props.ws} />
      </>
    ),
  };
  return <Section nav={nav}>{body(props, p)}</Section>;
}

function body(props: ViewProps, p: ReturnType<typeof schedulingPage>) {
  switch (p.page) {
    case "types":
      return <TypesPage {...props} open={p.sub} />;
    case "upcoming":
      return <UpcomingPage {...props} />;
    case "availability":
      return <AvailabilityPage {...props} tab={p.sub} />;
  }
}
