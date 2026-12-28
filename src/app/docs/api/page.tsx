import type { Metadata } from "next";
import { SiteFooter, SiteHeader } from "@/components/Site";
import { API_ROUTES, SHARED_ERRORS, type ApiGroup, type ApiRoute } from "@/lib/api/spec";
import { sendSnippet, SNIPPET_LANGS } from "@/lib/api/snippets";
import { EVENT_GROUPS, EVENT_LABEL } from "@/lib/webhooks/events";
import { SIGNATURE_NODE, SIGNATURE_PYTHON } from "@/lib/webhooks/snippets";
import { APP_URL } from "@/lib/site";

// Developers › API (docs/transactional-newsletter-v4-plan.md T11): keys, sending, statuses, events, webhooks with the signature
// check, errors, limits and every route, all from src/lib/api/spec.ts. The machine-readable copy is
// GET /api/v1/openapi.json.

export const metadata: Metadata = {
  title: "Claritia API",
  description: "Send transactional emails, track events and receive webhooks from Claritia.",
};

const GROUPS: ApiGroup[] = ["Emails", "Events", "Webhooks", "Logs", "Forms and workflows", "Account", "Testing"];
const SAMPLE = { order: "1042", total: "$18" };
const JSON_INDENT = 2;
const STATUSES: [string, string][] = [
  ["queued", "Accepted and queued for delivery"],
  ["sending", "Being sent to the mail server"],
  ["sent", "Accepted by the mail server"],
  ["delivered", "Delivered to the recipient's mail server"],
  ["opened", "Opened at least once"],
  ["clicked", "A link was clicked"],
  ["suppressed", "Not sent. The address bounced, complained or was blocked"],
  ["canceled", "Canceled before sending"],
  ["bounced", "Rejected by the recipient's mail server"],
  ["complained", "Marked as spam"],
  ["failed", "Couldn't be sent"],
];
const SMTP: string[][] = [
  ["Host", "smtp.tryclaritia.com"],
  ["Port", "465, with TLS from the start (also called SSL or implicit TLS)"],
  ["Username", "The email's ID, such as sign-in"],
  ["Password", "An API key with the emails:send scope"],
];
const REFUSALS: [string, string, string][] = [
  ["domain_not_verified", "403", "The From domain isn't ready. Check its DNS records in Emails › Domains."],
  ["key_domain", "403", "The key is limited to another sending domain."],
  ["test_domain_only", "403", "The test sender only delivers to workspace members."],
  ["no_sender", "403", "The email has no From address."],
  ["transactional_paused", "403", "Too many emails bounced or were marked as spam. A workspace owner can resume sending."],
  ["transactional_plan_ended", "403", "The trial has ended. Choose a plan to resume sending."],
  ["daily_limit_exceeded", "429", "The workspace has reached its daily limit. The limit resets at midnight UTC and doubles each week."],
  ["transactional_quota_exceeded", "429", "The workspace has reached its monthly transactional email limit."],
  ["idempotency_in_progress", "409", "A request with the same key is still in progress. Try again in one second."],
];
const EVENT_CALL = `curl ${APP_URL}/api/v1/events \\
  -H "Authorization: Bearer $CLARITIA_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"event": "login_code", "email": "ana@example.com", "properties": {"code": "482913"}}'`;
const EVENT_REFUSALS: string[][] = [
  ["missing_data", "400", "A value required by an email is missing from properties."],
  ["workflow_paused", "409", "The event's transactional workflow is paused."],
  ["transactional_only", "400", "Files, copies, headers, tags and scheduled_at need a transactional workflow."],
  ["person_not_found", "404", "No contact has this email. Send add_contact: true to create one. Not required for transactional workflows."],
];

function Code({ children }: { children: string }) {
  return <pre className="overflow-x-auto rounded-[10px] bg-paper px-4 py-3.5 font-mono text-[12.5px] leading-[1.6] text-body shadow-rest">{children}</pre>;
}

function Table({ rows, head, mono = true }: { head: string[]; rows: string[][]; mono?: boolean }) {
  return (
    <div className="overflow-x-auto rounded-[10px] shadow-rest">
      <table className="w-full text-left text-[13.5px]">
        <thead>
          <tr className="border-b border-line bg-paper">
            {head.map((h) => (
              <th key={h} className="px-4 py-2.5 font-medium text-muted">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.join("|")} className="border-b border-line last:border-b-0">
              {r.map((c, i) => (
                <td key={`${i}:${c}`} className={`px-4 py-2.5 align-top ${i === 0 && mono ? "font-mono text-[12.5px] text-ink" : "text-body"}`}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} className="flex scroll-mt-20 flex-col gap-4">
      <h2 className="text-[22px] font-semibold tracking-[-0.02em] text-ink">{title}</h2>
      {children}
    </section>
  );
}

function Route({ r }: { r: ApiRoute }) {
  const params = (r.params ?? []).map((p) => [p.name, `${p.in}${p.required ? ", required" : ""}`, p.description]);
  const body = (r.body ?? []).map((f) => [f.name, `${f.type}${f.required ? ", required" : ""}`, f.description]);
  return (
    <div className="flex min-w-0 flex-col gap-3 rounded-[12px] bg-card p-4 shadow-rest">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <span className="rounded-sm bg-paper px-1.5 py-0.5 font-mono text-[11.5px] font-medium text-ink shadow-chip">{r.method}</span>
        <code className="min-w-0 font-mono text-[13px] text-ink [overflow-wrap:anywhere]">{r.path}</code>
        {r.scope ? <span className="font-mono text-[11.5px] text-faint">{r.scope}</span> : null}
      </div>
      <p className="m-0 text-[14px] text-body">{r.summary}</p>
      {params.length ? <Table head={["Parameter", "Location", "Description"]} rows={params} /> : null}
      {body.length ? <Table head={["Field", "Type", "Description"]} rows={body} /> : null}
      {r.example ? <Code>{JSON.stringify(r.example, null, JSON_INDENT)}</Code> : null}
      <p className="m-0 text-[12.5px] text-muted">Returns {r.answer.status}{r.errors?.length ? `, or an error: ${r.errors.join(", ")}` : ""}</p>
    </div>
  );
}

export default function ApiDocs() {
  return (
    <>
      <SiteHeader />
      <main className="bg-card">
        <div className="mx-auto flex max-w-3xl flex-col gap-12 px-4 py-14 md:px-6 md:py-20">
          <header className="flex flex-col gap-3">
            <p className="label-mono">Developers</p>
            <h1 className="text-[36px] leading-[1.1] font-semibold tracking-[-0.03em] text-balance text-ink">
              The Claritia API. <span className="text-faint">Send emails from your app.</span>
            </h1>
            <p className="m-0 text-[14px] text-muted">
              OpenAPI specification: <code className="font-mono text-[12.5px] text-ink">{APP_URL}/api/v1/openapi.json</code>
            </p>
          </header>

          <Section id="keys" title="Authentication">
            <p className="m-0 text-[15px] leading-[1.6] text-body">Create a key in Settings › API keys and include it in every request. Each key is limited to the scopes selected at creation.</p>
            <Code>{`Authorization: Bearer clr_live_…`}</Code>
          </Section>

          <Section id="sending" title="Send an email">
            <p className="m-0 text-[15px] leading-[1.6] text-body">
              Send a transactional email by its ID, displayed in Emails › Workflows. <code className="font-mono text-[13px]">data</code> populates its <code className="font-mono text-[13px]">{"{{values}}"}</code>; values support fallbacks: <code className="font-mono text-[13px]">{'{{first_name | "there"}}'}</code>.
              An idempotency key prevents duplicate sends, so requests can be retried safely after a timeout.
            </p>
            {SNIPPET_LANGS.map((l) => (
              <div key={l.id} className="flex flex-col gap-2">
                <span className="text-[13px] font-medium text-ink">{l.label}</span>
                <Code>{sendSnippet(l.id, { base: APP_URL, email: "order-receipt", data: SAMPLE })}</Code>
              </div>
            ))}
            <Table head={["Code", "Status", "Reason"]} rows={REFUSALS} />
          </Section>

          <Section id="smtp" title="Send over SMTP">
            <p className="m-0 text-[15px] leading-[1.6] text-body">
              For tools that send email over SMTP, such as a sign-in service. The From address must be on one of your verified domains. The username groups the emails in Logs, and is created on the first send.
            </p>
            <Table head={["Setting", "Value"]} rows={SMTP} />
            <p className="m-0 text-[15px] leading-[1.6] text-body">Each recipient receives their own copy, up to 50 a message. Messages can be up to 14 MB. Pictures placed inside a message aren&apos;t supported, so link to them instead.</p>
          </Section>

          <Section id="replies" title="Receive replies">
            <p className="m-0 text-[15px] leading-[1.6] text-body">
              Send with <code className="font-mono text-[13px]">replies: true</code> and add the <code className="font-mono text-[13px]">email.replied</code> webhook. It contains the original send and its tags, with the reply in <code className="font-mono text-[13px]">data.reply</code>: from, subject, text and html. <code className="font-mono text-[13px]">verified</code> is true when the sender&apos;s address passed DMARC, and <code className="font-mono text-[13px]">auto</code> marks out-of-office replies. Attachments are listed by name only.
            </p>
          </Section>

          <Section id="statuses" title="Statuses">
            <Table head={["Status", "Description"]} rows={STATUSES} />
          </Section>

          <Section id="events" title="Events">
            <p className="m-0 text-[15px] leading-[1.6] text-body">
              Record a contact&apos;s activity. Published workflows with a matching API event start immediately. Transactional workflows send on every call, and the response lists the emails in <code className="font-mono text-[13px]">emails</code>.
              Each value in <code className="font-mono text-[13px]">properties</code> is available as a merge value, such as <code className="font-mono text-[13px]">{"{{event.code}}"}</code>.
            </p>
            <Code>{EVENT_CALL}</Code>
            <Table head={["Code", "Status", "Reason"]} rows={EVENT_REFUSALS} />
            <p className="m-0 text-[15px] leading-[1.6] text-body">Transactional emails can also return the errors listed in Send an email.</p>
          </Section>

          <Section id="webhooks" title="Webhooks">
            <p className="m-0 text-[15px] leading-[1.6] text-body">Add an endpoint in Settings › Webhooks or with the API. Each POST request is signed in the Claritia-Signature header. Failed deliveries are retried for about one day. An endpoint that returns 410 or fails 20 consecutive times is disabled.</p>
            {EVENT_GROUPS.map((g) => (
              <div key={g.id} className="flex flex-col gap-2">
                <span className="text-[13px] font-medium text-ink">{g.label}</span>
                <Table head={["Event", "Description"]} rows={g.events.map((e) => [e, EVENT_LABEL[e]])} />
              </div>
            ))}
            <span className="text-[13px] font-medium text-ink">Verify the signature in Node.js</span>
            <Code>{SIGNATURE_NODE}</Code>
            <span className="text-[13px] font-medium text-ink">Verify the signature in Python</span>
            <Code>{SIGNATURE_PYTHON}</Code>
          </Section>

          <Section id="errors" title="Errors">
            <Code>{JSON.stringify({ error: { type: "validation_error", code: "invalid_fields", message: "Check the addresses.", errors: [{ field: "emails[0]", message: "Check this address." }] } }, null, JSON_INDENT)}</Code>
            <Table head={["Code", "Status", "Description"]} rows={SHARED_ERRORS.map((e) => [e.code, String(e.status), e.when])} />
          </Section>

          <Section id="limits" title="Limits">
            <p className="m-0 text-[15px] leading-[1.6] text-body">Each response includes RateLimit-Limit, RateLimit-Remaining and RateLimit-Reset. Requests over the limit return 429 with Retry-After. Every response includes an X-Request-Id, and GET /api/v1/request-logs lists requests from the last 30 days.</p>
          </Section>

          <Section id="routes" title="Endpoints">
            {GROUPS.map((g) => {
              const routes = API_ROUTES.filter((r) => r.group === g);
              if (!routes.length) return null;
              return (
                <div key={g} className="flex flex-col gap-3">
                  <h3 className="text-[16px] font-semibold text-ink">{g}</h3>
                  {routes.map((r) => (
                    <Route key={`${r.method} ${r.path}`} r={r} />
                  ))}
                </div>
              );
            })}
          </Section>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
