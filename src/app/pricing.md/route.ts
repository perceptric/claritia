import { amount, PACKS, PLANS, TRIAL_DAYS } from "@/lib/plans";
import { APP_URL, CONTACT_EMAIL } from "@/lib/site";

export const dynamic = "force-static";

/** Pricing as plain Markdown, for AI agents and people comparing tools. Built from the plan list (docs/pricing.md). */
export function GET() {
  const money = (n: number) => `$${n}`;
  const row = (label: string, f: (p: (typeof PLANS)[number]) => string) => `| ${label} | ${PLANS.map(f).join(" | ")} |`;
  const text = `# Claritia pricing

Claritia is emails, workflows, forms and social posts: forms that turn visitors into leads, workflows and campaigns that email them, and posts on your social accounts.

Each plan is one price a month for the whole team, sold by how many emails you send. Forms and Social are on every plan, and every teammate is free.

| | ${PLANS.map((p) => p.name).join(" | ")} | Enterprise |
|---|${PLANS.map(() => "---|").join("")}---|
${row("Price a month", (p) => (p.id === "trial" ? `$0 for ${TRIAL_DAYS} days` : money(p.monthly)))} Custom |
${row("Price a month, billed yearly", (p) => (p.id === "trial" ? "—" : money(p.yearly)))} Custom |
${row("Emails", (p) => `${amount(p.sends)}${p.id === "trial" ? ` in ${TRIAL_DAYS} days` : "/month"}`)} Custom |
${row("AI credits", (p) => `${amount(p.aiCredits)}${p.id === "trial" ? ` in ${TRIAL_DAYS} days` : "/month"}`)} Custom |
${row("Form submissions", (p) => (p.submissions === null ? "Unlimited" : `${amount(p.submissions)}${p.id === "trial" ? ` in ${TRIAL_DAYS} days` : "/month"}`))} Unlimited |
${row("Social accounts", (p) => String(p.socials))} Custom |
${row("Team members", () => "Unlimited")} Unlimited |

- The free trial lasts ${TRIAL_DAYS} days and needs no card. It connects to your other tools, such as HubSpot, Slack and Google Sheets; Salesforce is on Scale. When it ends, sending waits, Tia stops, new social posts stop and new leads stop going to your tools until you pick a plan. Forms keep saving every answer, and you'll see the new ones once you pick a plan. Pick one before the trial ends and you keep your free days: the first payment is due when they're over.
- Extra email packs on any paid plan: ${PACKS.map((p) => `+${amount(p.sends)} emails for ${money(p.monthly)}/month`).join(", ")}.
- An AI credit is one thing Tia does for you: a small change is 1 credit, a whole new form is 10.
- Billed monthly, or yearly at 20% off. Change or cancel any time from Settings › Billing.
- Questions: ${CONTACT_EMAIL}.

Every feature: https://tryclaritia.com/pricing
Start your free trial: ${APP_URL}
`;
  return new Response(text, { headers: { "content-type": "text/markdown; charset=utf-8" } });
}
