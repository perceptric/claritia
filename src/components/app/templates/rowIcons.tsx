// One icon for each form category and each email use case, so the list beside the templates reads at a glance. The
// same kind of thing keeps the same icon in both sections: events are always the calendar, payments the card.

import type { UseCaseId } from "@/lib/design/email/gallery/types";
import type { Family } from "@/lib/forms/gallery/taxonomy";
import { Card, CheckSquare, Clock, FileText, Gauge, History, CalendarIcon, Mail, Megaphone, Percent, CornerDownLeft, Star, Target, UserPlus, Users } from "../../Icons";

export const FAMILY_ICONS: Record<Family, React.ReactNode> = {
  leads: <Target />,
  booking: <Clock />,
  money: <Card />,
  apply: <UserPlus />,
  events: <CalendarIcon />,
  feedback: <Star />,
  quizzes: <Gauge />,
  intake: <Users />,
  operations: <CheckSquare />,
  legal: <FileText />,
};

export const USE_CASE_ICONS: Record<UseCaseId, React.ReactNode> = {
  newsletters: <Mail />,
  welcome: <UserPlus />,
  "follow-up": <CornerDownLeft />,
  launches: <Megaphone />,
  offers: <Percent />,
  orders: <Card />,
  bookings: <Clock />,
  events: <CalendarIcon />,
  thanks: <Star />,
  "win-back": <History />,
};
