// The tools Claritia connects to, for Settings › Sources. Data only, so the browser can load it.

import type { Group, ObjectKind } from "./types.ts";

export type KeyField = { key: string; label: string; secret?: boolean; placeholder?: string; optional?: boolean; multiline?: boolean };
export type Entry = {
  kind: string;
  label: string;
  group: Group;
  /** For the logo. */
  domain: string;
  /** One-click sign-in when the app is registered; keys otherwise. */
  oauth?: boolean;
  keys?: KeyField[];
  /** Records arrive by webhook to a URL we hand out. */
  hook?: boolean;
  /** Signs its webhooks with a secret the person pastes. */
  hookSecret?: boolean;
  /** A database read by a saved query. */
  warehouse?: boolean;
  /** The read-only user to create, shown on the connect screen. */
  grant?: string;
  objects: ObjectKind[];
  twoWay?: boolean;
  /** Takes new contacts from Claritia (form destinations) without being two-way. */
  pushes?: boolean;
  /** An email tool: a form fill joins one of its lists (docs/integrations-plan.md step 1); `tags` when it keeps tags. */
  lists?: boolean;
  tags?: boolean;
  /** Sheets and databases: a row per form fill (docs/integrations-plan.md step 2). */
  rows?: boolean;
  /** Ad tools: a form's Settings › Tracking sends its fills and bookings to them (docs/integrations-plan.md, Next step 2). */
  ads?: boolean;
  /** Sends workflow texts (docs/integrations-plan.md, Next step 3). */
  texts?: boolean;
  /** A work tool (Next step 10): each fill is one item (issue, card, task, ticket) in the place picked; `rows` too. */
  work?: boolean;
  /** Meeting places and payments on the team's own account (Next step 12). */
  meetPay?: boolean;
  /** A chat tool: form fills and workflow steps post alerts to its channel (Next step 5); `channels` when one is picked. */
  chat?: boolean;
  /** A file tool: each fill's uploads are copied into a folder in it (docs/integrations-plan.md, Next step 9). */
  files?: boolean;
  channels?: boolean;
  /** Documents (Next step 11): a document per fill from a template; `link` when the template's link is pasted. */
  docs?: boolean;
  link?: boolean;
  /** Product analytics: each fill and a workflow's event step go to it as an event (Next step 8). */
  analytics?: boolean;
  /**
   * Ecommerce, sign-in and website tools (docs/audienceful-gaps-plan.md G3 to G5): their customers, signups and form
   * fills come in by webhook and join the list picked on the connection (app_intake, 186).
   */
  shop?: boolean;
  auth?: boolean;
  site?: boolean;
  /** Nothing to connect: the card opens the steps for adding a Claritia form to that site builder. */
  guide?: boolean;
  /**
   * A content app Tia writes into for a campaign (docs/tia-campaigns-plan.md): Capybaroar for social posts, Arrowsterr
   * for blog posts. Connected by key; nothing is pulled on a schedule.
   */
  content?: boolean;
  /** Never listed in Apps. Capybaroar is built into Campaigns › Social accounts through its partner API
   *  (src/lib/social/partner.ts), with the workspace's brand key saved like any app's key. Arrowsterr isn't used:
   *  Campaigns have no blog posts or SEO. */
  builtIn?: boolean;
  /** Only connects for Move from another tool (G7): nothing is sent to it or pulled on a schedule. */
  move?: boolean;
  /** The name the tool gives its signing secret, for the connect form. */
  secretLabel?: string;
};

const key = (label = "API key"): KeyField[] => [{ key: "api_key", label, secret: true }];

export const CATALOG: Entry[] = [
  { kind: "hubspot", label: "HubSpot", group: "crm", domain: "hubspot.com", oauth: true, keys: key("Private app token"), objects: ["companies", "contacts", "opportunities", "lists"], twoWay: true },
  {
    kind: "salesforce",
    label: "Salesforce",
    group: "crm",
    domain: "salesforce.com",
    oauth: true,
    objects: ["companies", "contacts", "opportunities"],
    twoWay: true,
  },
  { kind: "omniscient", label: "Omniscient", group: "crm", domain: "tryomniscient.com", objects: ["companies", "contacts", "opportunities"], twoWay: true },
  { kind: "capybaroar", label: "Capybaroar", group: "content", domain: "capybaroar.com", keys: key("API key"), objects: [], content: true, builtIn: true },
  { kind: "arrowsterr", label: "Arrowsterr", group: "content", domain: "arrowsterr.com", keys: key("API key"), objects: [], content: true, builtIn: true },
  { kind: "pipedrive", label: "Pipedrive", group: "crm", domain: "pipedrive.com", oauth: true, keys: key("API token"), pushes: true, objects: ["companies", "contacts", "opportunities"] },
  { kind: "attio", label: "Attio", group: "crm", domain: "attio.com", oauth: true, keys: key("Access token"), pushes: true, objects: ["companies", "contacts", "opportunities"] },
  { kind: "close", label: "Close", group: "crm", domain: "close.com", keys: key(), pushes: true, objects: ["contacts"] },
  // docs/integrations-plan.md, Next step 4.
  { kind: "zoho", label: "Zoho CRM", group: "crm", domain: "zoho.com", oauth: true, pushes: true, objects: ["contacts"] },
  { kind: "dynamics", label: "Dynamics 365", group: "crm", domain: "dynamics.microsoft.com", oauth: true, pushes: true, objects: ["contacts"] },
  { kind: "gohighlevel", label: "GoHighLevel", group: "crm", domain: "gohighlevel.com", oauth: true, pushes: true, objects: ["contacts"] },
  {
    kind: "freshsales",
    label: "Freshsales",
    group: "crm",
    domain: "freshworks.com",
    keys: [{ key: "domain", label: "Freshsales address", placeholder: "acme.myfreshworks.com" }, ...key()],
    pushes: true,
    objects: ["contacts"],
  },
  { kind: "copper", label: "Copper", group: "crm", domain: "copper.com", keys: [...key(), { key: "email", label: "Your Copper email" }], pushes: true, objects: ["contacts"] },
  { kind: "keap", label: "Keap", group: "crm", domain: "keap.com", oauth: true, pushes: true, objects: ["contacts"] },
  { kind: "monday", label: "monday CRM", group: "crm", domain: "monday.com", keys: [...key("API token"), { key: "board", label: "Leads board link", optional: true, placeholder: "https://acme.monday.com/boards/1234567890" }], pushes: true, objects: ["contacts"] },
  { kind: "mailchimp", label: "Mailchimp", group: "email", domain: "mailchimp.com", oauth: true, keys: key(), objects: ["contacts"], pushes: true, lists: true, tags: true },
  { kind: "klaviyo", label: "Klaviyo", group: "email", domain: "klaviyo.com", keys: key("Private API key"), objects: ["contacts"], pushes: true, lists: true },
  {
    kind: "activecampaign",
    label: "ActiveCampaign",
    group: "email",
    domain: "activecampaign.com",
    keys: [{ key: "url", label: "API URL", placeholder: "https://you.api-us1.com" }, ...key()],
    objects: ["contacts"],
    pushes: true,
    lists: true,
    tags: true,
  },
  { kind: "brevo", label: "Brevo", group: "email", domain: "brevo.com", keys: key(), objects: ["contacts"], pushes: true, lists: true },
  { kind: "kit", label: "Kit", group: "email", domain: "kit.com", keys: key("API secret"), objects: ["contacts", "suppressions"], pushes: true, lists: true, tags: true },
  { kind: "beehiiv", label: "beehiiv", group: "email", domain: "beehiiv.com", keys: key("API key"), objects: ["contacts"], move: true },
  { kind: "mailerlite", label: "MailerLite", group: "email", domain: "mailerlite.com", keys: key("API token"), objects: ["contacts"], pushes: true, lists: true },
  { kind: "stripe", label: "Stripe customers", group: "product", domain: "stripe.com", keys: key("Restricted key"), objects: ["contacts"], shop: true },
  { kind: "intercom", label: "Intercom", group: "product", domain: "intercom.com", keys: key("Access token"), objects: ["contacts"], pushes: true, rows: true, work: true },
  { kind: "typeform", label: "Typeform", group: "form", domain: "typeform.com", hook: true, hookSecret: true, objects: ["contacts"] },
  { kind: "tally", label: "Tally", group: "form", domain: "tally.so", hook: true, hookSecret: true, objects: ["contacts"] },
  { kind: "webflow", label: "Webflow forms", group: "form", domain: "webflow.com", hook: true, objects: ["contacts"] },
  { kind: "calendly", label: "Calendly", group: "event", domain: "calendly.com", hook: true, hookSecret: true, objects: ["contacts"] },
  { kind: "calcom", label: "Cal.com", group: "event", domain: "cal.com", hook: true, hookSecret: true, objects: ["contacts"] },
  {
    kind: "postgres",
    label: "PostgreSQL",
    group: "warehouse",
    domain: "postgresql.org",
    warehouse: true,
    keys: [
  { key: "host", label: "Host" },
  { key: "port", label: "Port", placeholder: "5432", optional: true },
  { key: "database", label: "Database" },
  { key: "user", label: "User" },
  { key: "password", label: "Password", secret: true },
],
    objects: [],
    pushes: true,
    rows: true,
    grant: "create user claritia with password '…';\ngrant usage, create on schema public to claritia;\ngrant select on all tables in schema public to claritia;",
  },
  {
    kind: "redshift",
    label: "Amazon Redshift",
    group: "warehouse",
    domain: "aws.amazon.com",
    warehouse: true,
    keys: [
  { key: "host", label: "Host" },
  { key: "port", label: "Port", placeholder: "5439", optional: true },
  { key: "database", label: "Database" },
  { key: "user", label: "User" },
  { key: "password", label: "Password", secret: true },
],
    objects: [],
    grant: "create user claritia_read password '…';\ngrant usage on schema public to claritia_read;\ngrant select on all tables in schema public to claritia_read;",
  },
  {
    kind: "mysql",
    label: "MySQL",
    group: "warehouse",
    domain: "mysql.com",
    warehouse: true,
    keys: [
  { key: "host", label: "Host" },
  { key: "port", label: "Port", placeholder: "3306", optional: true },
  { key: "database", label: "Database" },
  { key: "user", label: "User" },
  { key: "password", label: "Password", secret: true },
],
    objects: [],
    pushes: true,
    rows: true,
    grant: "create user 'claritia'@'%' identified by '…' require ssl;\ngrant select, insert, create, alter on yourdb.* to 'claritia'@'%';",
  },
  {
    kind: "clickhouse",
    label: "ClickHouse",
    group: "warehouse",
    domain: "clickhouse.com",
    warehouse: true,
    keys: [{ key: "url", label: "HTTPS address", placeholder: "https://abc.clickhouse.cloud:8443" }, { key: "user", label: "User" }, { key: "password", label: "Password", secret: true }],
    objects: [],
    grant: "create user claritia_read identified by '…' settings readonly = 1;\ngrant select on yourdb.* to claritia_read;",
  },
  {
    kind: "bigquery",
    label: "BigQuery",
    group: "warehouse",
    domain: "cloud.google.com",
    warehouse: true,
    keys: [{ key: "service_account", label: "Service account key (JSON)", secret: true, multiline: true }, { key: "project", label: "Project", optional: true }, { key: "location", label: "Location", placeholder: "US", optional: true }],
    objects: [],
    grant: "Give the service account BigQuery Data Viewer on the dataset and BigQuery Job User on the project.",
  },
  {
    kind: "snowflake",
    label: "Snowflake",
    group: "warehouse",
    domain: "snowflake.com",
    warehouse: true,
    keys: [
      { key: "account", label: "Account", placeholder: "myorg-myaccount" },
      { key: "user", label: "User" },
      { key: "private_key", label: "Private key (PEM)", secret: true, multiline: true },
      { key: "warehouse", label: "Warehouse" },
      { key: "database", label: "Database" },
      { key: "role", label: "Role", optional: true },
    ],
    objects: [],
    grant: "create role claritia_read;\ngrant usage on warehouse … to role claritia_read;\ngrant usage on database … to role claritia_read;\ngrant usage on all schemas in database … to role claritia_read;\ngrant select on all tables in database … to role claritia_read;\ncreate user claritia_read default_role = claritia_read rsa_public_key = '…';\ngrant role claritia_read to user claritia_read;",
  },
  {
    kind: "databricks",
    label: "Databricks",
    group: "warehouse",
    domain: "databricks.com",
    warehouse: true,
    keys: [{ key: "host", label: "Workspace address", placeholder: "dbc-123.cloud.databricks.com" }, { key: "warehouse_id", label: "SQL warehouse id" }, { key: "token", label: "Access token", secret: true }],
    objects: [],
    grant: "Make a service principal with CAN USE on the SQL warehouse and SELECT on the tables, and an access token for it.",
  },
  // Sheets and databases (docs/integrations-plan.md step 2): a row per form fill, nothing read back.
  { kind: "meta_ads", label: "Meta Conversions API", group: "ads", domain: "meta.com", keys: [{ key: "access_token", label: "Access token", secret: true }], objects: [], ads: true },
  { kind: "google_ads", label: "Google Ads", group: "ads", domain: "ads.google.com", oauth: true, objects: [], ads: true },
  { kind: "linkedin_ads", label: "LinkedIn Ads", group: "ads", domain: "linkedin.com", oauth: true, objects: [], ads: true },
  {
    kind: "twilio",
    label: "Twilio",
    group: "product",
    domain: "twilio.com",
    keys: [
      { key: "account_sid", label: "Account SID", placeholder: "ACxxxxxxxx" },
      { key: "auth_token", label: "Auth token", secret: true },
      { key: "from", label: "Phone number or Messaging Service SID", placeholder: "+15551234567" },
      { key: "whatsapp_from", label: "WhatsApp sender", placeholder: "+15551234567", optional: true },
    ],
    objects: [],
    texts: true,
  },
  { kind: "google_docs", label: "Google Docs", group: "docs", domain: "docs.google.com", oauth: true, objects: [], pushes: true, docs: true, link: true },
  { kind: "docusign", label: "DocuSign", group: "docs", domain: "docusign.com", oauth: true, objects: [], pushes: true, docs: true },
  { kind: "pandadoc", label: "PandaDoc", group: "docs", domain: "pandadoc.com", keys: key("API key"), objects: [], pushes: true, docs: true },
  { kind: "google_drive", label: "Google Drive", group: "files", domain: "drive.google.com", oauth: true, objects: [], pushes: true, files: true },
  { kind: "onedrive", label: "OneDrive", group: "files", domain: "onedrive.live.com", oauth: true, objects: [], pushes: true, files: true },
  { kind: "dropbox", label: "Dropbox", group: "files", domain: "dropbox.com", oauth: true, objects: [], pushes: true, files: true },
  { kind: "box", label: "Box", group: "files", domain: "box.com", oauth: true, objects: [], pushes: true, files: true },
  {
    kind: "s3",
    label: "Amazon S3",
    group: "files",
    domain: "aws.amazon.com",
    keys: [
      { key: "bucket", label: "Bucket" },
      { key: "region", label: "Region", placeholder: "us-east-1" },
      { key: "prefix", label: "Folder in the bucket", placeholder: "claritia/", optional: true },
      { key: "access_key_id", label: "Access key ID" },
      { key: "secret_access_key", label: "Secret access key", secret: true },
    ],
    objects: [],
    pushes: true,
    files: true,
  },
  { kind: "teams", label: "Microsoft Teams", group: "chat", domain: "teams.microsoft.com", oauth: true, objects: [], pushes: true, chat: true, channels: true },
  { kind: "discord", label: "Discord", group: "chat", domain: "discord.com", oauth: true, keys: [{ key: "url", label: "Channel webhook address", placeholder: "https://discord.com/api/webhooks/123/abc" }], objects: [], pushes: true, chat: true },
  // docs/integrations-plan.md, Next step 10.
  { kind: "linear", label: "Linear", group: "product", domain: "linear.app", oauth: true, keys: key("Personal API key"), objects: [], pushes: true, rows: true, work: true },
  { kind: "trello", label: "Trello", group: "product", domain: "trello.com", keys: [...key(), { key: "token", label: "Token", secret: true }], objects: [], pushes: true, rows: true, work: true },
  { kind: "clickup", label: "ClickUp", group: "product", domain: "clickup.com", oauth: true, keys: key("Personal API token"), objects: [], pushes: true, rows: true, work: true },
  { kind: "monday_work", label: "monday.com", group: "product", domain: "monday.com", keys: key("API token"), objects: [], pushes: true, rows: true, work: true },
  { kind: "smartsuite", label: "SmartSuite", group: "product", domain: "smartsuite.com", keys: [...key(), { key: "workspace", label: "Workspace ID" }], objects: [], pushes: true, rows: true, work: true },
  {
    kind: "zendesk",
    label: "Zendesk",
    group: "product",
    domain: "zendesk.com",
    keys: [{ key: "subdomain", label: "Zendesk address", placeholder: "acme.zendesk.com" }, { key: "email", label: "Agent email" }, { key: "api_token", label: "API token", secret: true }],
    objects: [],
    pushes: true,
    rows: true,
    work: true,
  },
  { kind: "freshdesk", label: "Freshdesk", group: "product", domain: "freshdesk.com", keys: [{ key: "domain", label: "Freshdesk address", placeholder: "acme.freshdesk.com" }, ...key()], objects: [], pushes: true, rows: true, work: true },
  // Import from Google Forms (Next step 13): not a card in Settings › Integrations; the Forms page signs in to it.
  { kind: "google_forms", label: "Google Forms", group: "form", domain: "forms.google.com", oauth: true, objects: [] },
  { kind: "segment", label: "Segment", group: "product", domain: "segment.com", keys: [{ key: "write_key", label: "Write key", secret: true }, { key: "region", label: "Region (us or eu)", optional: true, placeholder: "us" }], objects: [], pushes: true, analytics: true },
  { kind: "posthog", label: "PostHog", group: "product", domain: "posthog.com", keys: [{ key: "api_key", label: "Project API key", secret: true }, { key: "host", label: "PostHog address", optional: true, placeholder: "https://us.i.posthog.com" }], objects: [], pushes: true, analytics: true },
  { kind: "mixpanel", label: "Mixpanel", group: "product", domain: "mixpanel.com", keys: [{ key: "token", label: "Project token", secret: true }, { key: "region", label: "Region (us or eu)", optional: true, placeholder: "us" }], objects: [], pushes: true, analytics: true },
  { kind: "amplitude", label: "Amplitude", group: "product", domain: "amplitude.com", keys: [{ key: "api_key", label: "API key", secret: true }, { key: "region", label: "Region (us or eu)", optional: true, placeholder: "us" }], objects: [], pushes: true, analytics: true },
  { kind: "webex", label: "Webex", group: "event", domain: "webex.com", oauth: true, objects: [], meetPay: true },
  { kind: "whereby", label: "Whereby", group: "event", domain: "whereby.com", keys: key("Embedded API key"), objects: [], meetPay: true },
  {
    kind: "paypal",
    label: "PayPal",
    group: "product",
    domain: "paypal.com",
    keys: [
      { key: "client_id", label: "Client ID" },
      { key: "client_secret", label: "Secret", secret: true },
      { key: "webhook_id", label: "Webhook ID", optional: true },
      { key: "mode", label: "Mode", placeholder: "live or sandbox", optional: true },
    ],
    objects: [],
    meetPay: true,
  },
  {
    kind: "square",
    label: "Square",
    group: "product",
    domain: "squareup.com",
    keys: [
      { key: "access_token", label: "Access token", secret: true },
      { key: "location_id", label: "Location ID" },
      { key: "signature_key", label: "Webhook signature key", secret: true, optional: true },
      { key: "env", label: "Environment", placeholder: "production or sandbox", optional: true },
    ],
    objects: [],
    meetPay: true,
  },
  { kind: "google_sheets", label: "Google Sheets", group: "sheets", domain: "sheets.google.com", oauth: true, objects: [], pushes: true, rows: true },
  { kind: "airtable", label: "Airtable", group: "sheets", domain: "airtable.com", oauth: true, keys: key("Personal access token"), objects: [], pushes: true, rows: true },
  { kind: "excel", label: "Excel Online", group: "sheets", domain: "excel.cloud.microsoft", oauth: true, objects: [], pushes: true, rows: true },
  { kind: "notion", label: "Notion", group: "sheets", domain: "notion.so", oauth: true, keys: key("Integration secret"), objects: [], pushes: true, rows: true },
  { kind: "api", label: "Webhook", group: "api", domain: "", hook: true, objects: ["contacts"] },
  // Ecommerce, sign-in and website tools (docs/audienceful-gaps-plan.md G3 to G5): people join the list picked.
  {
    kind: "shopify",
    label: "Shopify",
    group: "product",
    domain: "shopify.com",
    keys: [
      { key: "shop", label: "Store address", placeholder: "acme.myshopify.com" },
      { key: "token", label: "Admin API access token", secret: true },
    ],
    hookSecret: true,
    secretLabel: "API secret key",
    objects: [],
    shop: true,
  },
  { kind: "clerk", label: "Clerk", group: "product", domain: "clerk.com", hook: true, hookSecret: true, objects: [], auth: true },
  { kind: "auth0", label: "Auth0", group: "product", domain: "auth0.com", hook: true, objects: [], auth: true },
  { kind: "supabase_auth", label: "Supabase Auth", group: "product", domain: "supabase.com", hook: true, objects: [], auth: true },
  { kind: "framer", label: "Framer", group: "form", domain: "framer.com", hook: true, objects: [], site: true },
  { kind: "wix", label: "Wix", group: "form", domain: "wix.com", hook: true, objects: [], site: true },
  { kind: "ghost", label: "Ghost", group: "product", domain: "ghost.org", hook: true, hookSecret: true, secretLabel: "Secret", objects: [], site: true },
  { kind: "wordpress", label: "WordPress", group: "form", domain: "wordpress.org", objects: [], site: true, guide: true },
  { kind: "squarespace", label: "Squarespace", group: "form", domain: "squarespace.com", objects: [], site: true, guide: true },
];

export const GROUPS: { id: Group; label: string }[] = [
  { id: "crm", label: "CRMs" },
  { id: "email", label: "Email tools" },
  { id: "sheets", label: "Sheets and databases" },
  { id: "form", label: "Forms" },
  { id: "event", label: "Meetings and events" },
  { id: "product", label: "Product and billing" },
  { id: "warehouse", label: "Warehouses and databases" },
  { id: "api", label: "Anything else" },
];

export const entryOf = (kind: string) => CATALOG.find((e) => e.kind === kind);
