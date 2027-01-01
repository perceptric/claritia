import { amount, isPaidPlan, PACKS, PAID, planById, PLANS, TRIAL_DAYS } from "@/lib/plans";
import { APP_URL, CONTACT_EMAIL } from "@/lib/site";

export const dynamic = "force-static";

/** Pricing as plain Markdown, for AI agents and people comparing tools. Built from the plan list (docs/pricing.md). */
export function GET() {
  const money = (n: number) => `$${n}`;
  const plans = PLANS.filter((p) => p.id !== "trial");
  const trial = planById("trial");
  const row = (label: string, f: (p: (typeof PLANS)[number]) => string) => `| ${label} | ${plans.map(f).join(" | ")} |`;
  const text = `# Claritia pricing

Claritia is emails, workflows, forms and social posts: forms that turn visitors into leads, workflows and campaigns that email them, and posts on your social accounts.

There is a Free plan for one person, and three paid plans at one price a month for the whole team, sold by how many emails you send. Forms and Social are on every plan, contacts are unlimited, and every teammate is free on a paid plan.

| | ${plans.map((p) => p.name).join(" | ")} | Enterprise |
|---|${plans.map(() => "---|").join("")}---|
${row("Price a month", (p) => money(p.monthly))} Custom |
${row("Price a month, billed yearly", (p) => money(p.yearly))} Custom |
${row("Emails", (p) => `${amount(p.sends)}/month`)} Custom |
${row("AI credits", (p) => `${amount(p.aiCredits)}/month`)} Custom |
${row("Form submissions", (p) => (p.submissions === null ? "Unlimited" : `${amount(p.submissions)}/month`))} Unlimited |
${row("Social accounts", (p) => String(p.socials))} Custom |
${row("Team members", (p) => (isPaidPlan(p.id) ? "Unlimited" : "1"))} Unlimited |

- Every new workspace starts with ${TRIAL_DAYS} days of Pro, with no card: ${amount(trial.sends)} emails, ${amount(trial.aiCredits)} AI credits, ${amount(trial.submissions)} submissions and ${trial.socials} social accounts. Salesforce is on Scale. When it ends the workspace moves to Free. Pick a paid plan before then and you keep your free days: the first payment is due when they're over.
- Past a plan's emails, sending waits for the next month. Every form submission is saved; on Free, the ones past the limit show once you pick a paid plan.
- Slack, Google Sheets and most other tools connect on every plan. CRM sync, payments and signatures on forms, and forms without the Claritia badge start on Growth.
${PACKS.map((k) => `- ${amount(k.adds)} more ${k.what} a month: ${PAID.map((id) => `${money(k.monthly[id])} on ${planById(id).name}`).join(", ")}.`).join("\n")}
- An AI credit is one thing Tia does for you: a small change is 1 credit, a whole new form is 10. In Tia's chat each step is 1 credit on Haiku (the default), 2 on Sonnet and 4 on Opus.
- Billed monthly, or yearly at 20% off. Change or cancel any time from Settings › Billing.
- Questions: ${CONTACT_EMAIL}.

Every feature: https://tryclaritia.com/pricing
Start your free trial: ${APP_URL}
`;
  return new Response(text, { headers: { "content-type": "text/markdown; charset=utf-8" } });
}
