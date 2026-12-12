// A newsletter's Welcome workflow (docs/newsletter-plan.md N3): it starts when someone joins the newsletter's list,
// which every new subscriber does (178), and sends one welcome email. It's made as a draft for the owner to read.

import { emptyEmail, newStepId, type Body } from "../workflows/types.ts";

export function welcomeBody(listId: string, name: string, home: string | null): Body {
  const paragraphs = [
    "Hi {{first_name|there}},",
    `Thanks for subscribing to ${name}. You'll get each new issue in your inbox.`,
    home ? `Past issues are all here: ${home}` : "Reply any time: we read every email.",
  ];
  return {
    trigger: { kind: "list", lists: [listId] },
    goals: [],
    entry: { mode: "once", gapDays: 30 },
    steps: [{ id: newStepId(), kind: "email", from: "team", approved: false, email: { ...emptyEmail(), subject: `Welcome to ${name}`, paragraphs } }],
  };
}
