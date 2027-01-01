// What look_up can read (docs/tia-data-plan.md Part 3): each table, its columns and the date it's listed by. A column
// that isn't here can't be read: keys, tokens, email bodies and the variables of sent emails stay out. Row security
// decides which rows (tests/pg/tiaData.pg.ts checks every table with two teams).

export type Records = { table: string; about: string; columns: string; /** Listed by this, newest first. */ by: string; /** Only these rows. */ only?: Record<string, string | boolean> };

const R = (table: string, about: string, columns: string, by = "created_at", only?: Records["only"]): Records => ({ table, about, columns, by, ...(only ? { only } : {}) });

export const RECORDS: Record<string, Records> = {
  people: R("contacts", "people in Audiences; the team's own fields are fields.<key>", "id email first_name last_name title phone country region timezone lifecycle lead_status source company_id email_check fields created_at updated_at"),
  lists: R("lists", "lists of people", "id name created_at"),
  list_members: R("list_members", "who is on a list", "list_id contact_id added_at", "added_at"),
  tags: R("tags", "tags", "id name created_at"),
  person_tags: R("contact_tags", "who has a tag", "tag_id contact_id source added_at", "added_at"),
  fields: R("fields", "the team's own fields", "id key label type options required created_at", "created_at", { object: "contact" }),
  segments: R("segments", "saved segments and their rules", "id name rule created_at updated_at"),
  imports: R("contact_import_log", "imports of people", "id list_id list_name file_name rows_in added created skipped disposable shared dead held consent created_at"),
  consents: R("consents", "what people agreed to, and when", "contact_id channel basis status source wording at", "at"),
  blocked: R("suppressions", "addresses that can't be emailed, and why", "email_clean reason source at", "at"),
  changes: R("field_history", "changes to a person's details", "record_id key old new source at", "at", { object: "contact" }),
  notes: R("notes", "notes on people", "id record_id body created_at"),
  companies: R("companies", "companies people work at", "id name domain industry size country employees fields created_at"),
  forms: R("forms", "forms", "id name status kind slug published_at created_at updated_at"),
  answers: R("submissions", "form answers; one answer is values.<key>, and utm tags are in hidden.<key>", "id form_id contact_id values hidden country spam test created_at"),
  form_days: R("form_daily", "views and starts of a form, by day", "form_id day views starts", "day"),
  emails: R("emails", "every email: campaigns (kind broadcast), workflow emails (journey) and app emails", "id name kind status subject preheader from_name from_email reply_to workflow_id form_id send_at created_at updated_at"),
  sent_emails: R("email_messages", "one email to one person: sent, opened, clicked, bounced", "id email_id contact_id status skip_reason error sent_at delivered_at first_open_at first_click_at bounced complained_at unsubscribed_at variant test created_at"),
  texts: R("text_messages", "text messages to people", "id contact_id channel status error sent_at created_at"),
  workflows: R("workflows", "workflows", "id name status trigger_kind form_id live_version live_at created_at updated_at"),
  workflow_runs: R("workflow_runs", "one person going through a workflow", "id workflow_id contact_id status at_step next_at exit_reason error started_at ended_at", "started_at"),
  visits: R("site_visits", "visits to the team's website", "id day contact_id company_name company_domain country city source referrer pages views first_seen last_seen", "first_seen"),
  campaigns: R("campaign_plans", "campaigns", "id name status starts_on ends_on goal goal_count brief tag channels is_template created_at updated_at"),
  campaign_pieces: R("campaign_items", "a campaign's emails, forms, pages and posts", "id plan_id kind title channel status goes_out note created_at updated_at"),
  campaign_tasks: R("campaign_tasks", "a campaign's tasks", "id plan_id text status priority labels starts_on due done_at created_at"),
  campaign_docs: R("campaign_docs", "a campaign's docs", "id plan_id title body created_at updated_at"),
  landing_pages: R("landing_pages", "landing pages", "id name slug status visits signups target_url published_at created_at"),
  blog_posts: R("blog_posts", "blog posts", "id title description slug tags words live url publish_date published_at created_at updated_at"),
  topics: R("topics", "what people can subscribe to", "id name default_on created_at"),
  domains: R("sending_domains", "domains the team sends from", "id domain status error verified_at checked_at created_at"),
  ad_accounts: R("ad_accounts", "connected ad accounts", "platform account_id name currency updated_at", "updated_at"),
  ad_days: R("ad_stats", "ad spend and clicks, by campaign and day; spend_micros is millionths", "platform account_id campaign_id campaign_name day spend_micros impressions clicks conversions", "day"),
  activity_log: R("audit_log", "who changed what in the workspace; owners only", "id action target data at", "at"),
};

/** A column that holds another record's id, and what to call it: contact_id shows the person's email too. */
export const NAMES: Record<string, { table: string; name: string; as: string }> = {
  contact_id: { table: "contacts", name: "email", as: "person" },
  record_id: { table: "contacts", name: "email", as: "person" },
  company_id: { table: "companies", name: "name", as: "company" },
  form_id: { table: "forms", name: "name", as: "form" },
  email_id: { table: "emails", name: "name", as: "email" },
  workflow_id: { table: "workflows", name: "name", as: "workflow" },
  list_id: { table: "lists", name: "name", as: "list" },
  tag_id: { table: "tags", name: "name", as: "tag" },
  plan_id: { table: "campaign_plans", name: "name", as: "campaign" },
};

const JSON_COLUMNS = new Set(["fields", "values", "hidden"]);
const JSON_KEY = /^[\w-]{1,80}$/;
/** A column as the database takes it: "created_at", or "values.budget" as values->>budget. Null when it can't be read. */
export function columnOf(r: Records, name: unknown): string | null {
  if (typeof name !== "string") return null;
  const columns = r.columns.split(" ");
  if (columns.includes(name)) return name;
  const dot = name.indexOf(".");
  const [col, key] = [name.slice(0, dot), name.slice(dot + 1)];
  return dot > 0 && JSON_COLUMNS.has(col) && columns.includes(col) && JSON_KEY.test(key) ? `${col}->>${key}` : null;
}
