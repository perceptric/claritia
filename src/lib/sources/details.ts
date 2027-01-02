// What each tool on Settings › Integrations is, what it lets Claritia do there, and what teams use it for: the tool's
// detail sheet (opened by clicking its card). Product language (docs/brand.md). Data only, no AI at runtime.

import { CATALOG, type Entry } from "./catalog.ts";

export type ToolDetail = {
  /** What the tool is, in one sentence. */
  about: string;
  /** What connecting it lets Claritia do there. */
  permissions: string[];
  /** What teams use it for with Claritia. */
  useCases: string[];
};

/** Receives events only: the product's own account stays out of reach. */
const receives = (name: string, what: string): string[] => [`Claritia receives only the ${what} that ${name} sends.`, `Claritia has no other access to your ${name} account.`];

/** A CRM that stores contacts. Most take the name, email, phone and job title alone; HubSpot, Salesforce and Omniscient
 * take any answer too (CRM_VENDORS in properties.ts). Only HubSpot and Salesforce list their users. */
const crm = (name: string, about: string, useCases: string[], more: string[] = []): ToolDetail => ({
  about,
  permissions: [`Create contacts in ${name}.`, `Update existing contacts in ${name}, matched by email.`, ...more],
  useCases,
});

/** An email tool with lists. */
const emailTool = (name: string, about: string, useCases: string[]): ToolDetail => ({
  about,
  permissions: [`View your ${name} lists.`, "Add subscribers to the list you select.", "Update existing subscribers on that list."],
  useCases,
});

/** A sign-up and sign-in service. */
const auth = (name: string, about: string, what = "new users"): ToolDetail => ({
  about,
  permissions: receives(name, what),
  useCases: ["Add every new user of your app to a list.", "Start a welcome series when a user signs up.", "Compare weekly sign-ups with email performance."],
});

/** A form tool whose submissions come in through a webhook: each one saves a contact, and nothing else starts from it. */
const formTool = (name: string, about: string, more: string): ToolDetail => ({
  about,
  permissions: receives(name, "submissions"),
  useCases: [`Save everyone who submits a ${name} form as a contact.`, "Find respondents in Audiences.", more],
});

/** A work tool that gets one item for each submission. */
const workTool = (name: string, about: string, views: string, item: string, useCases: string[]): ToolDetail => ({
  about,
  permissions: [`View your ${name} ${views}.`, `Create one ${item} for each form submission.`, "Check for existing items to prevent duplicates."],
  useCases,
});

/** File storage. */
const storage = (name: string, about: string): ToolDetail => ({
  about,
  permissions: ["Create subfolders in the folder you select.", "Upload files submitted through your forms.", "Access is limited to the selected folder."],
  useCases: [`Save form uploads to ${name} automatically.`, "Create a separate folder for each submission.", "Store resumes, photos and documents in your existing workspace."],
});

/** A database that gets a row for each submission. */
const database = (name: string, about: string): ToolDetail => ({
  about,
  permissions: [`Connect to your ${name} database with the credentials you enter.`, "Read the columns of the table you select.", "Add one row to that table for each form submission."],
  useCases: ["Store every form submission in your own database.", "Use submission data in your applications and reports.", "Maintain a complete copy of your leads."],
});

/** A payment provider. */
const payments = (name: string, about: string, useCases: string[], more: string[] = []): ToolDetail => ({
  about,
  permissions: [`Accept payments on your forms through your ${name} account.`, ...more],
  useCases,
});

/** An analytics tool. */
const analytics = (name: string, about: string): ToolDetail => ({
  about,
  permissions: [`Send events to ${name}, such as form submissions and email clicks.`],
  useCases: [`View form submissions in ${name} with your other product data.`, "Measure which pages and campaigns generate leads.", "Send custom events from workflows, such as a qualified lead."],
});

const DETAILS: Record<string, ToolDetail> = {
  shopify: {
    about: "Shopify is an ecommerce platform for managing products, orders and customers.",
    permissions: ["Read customers and their marketing consent.", "Receive events for new customers, orders and checkouts.", "Claritia never changes your store, products or orders."],
    useCases: ["Add new customers to a list with their Shopify consent status.", "Start a workflow when an order is placed.", "Send a reminder when a checkout is abandoned for one hour."],
  },
  stripe: {
    about: "Stripe is an online payments platform for one-time payments, subscriptions and invoices.",
    permissions: ["Read your Stripe customers.", "Receive events for new customers and completed checkouts.", "Claritia never charges, refunds or changes data in Stripe."],
    useCases: ["Add new Stripe customers to a list.", "Start an onboarding workflow when a payment is received.", "Segment paying customers from other contacts."],
  },
  clerk: auth("Clerk", "Clerk provides authentication and user management for web applications."),
  auth0: auth("Auth0", "Auth0 is an authentication and authorization platform for applications.", "sign-ups"),
  supabase_auth: auth("Supabase", "Supabase is a database and backend platform with built-in authentication."),
  framer: {
    about: "Framer is a website builder for designers, with built-in forms.",
    permissions: receives("Framer", "form submissions"),
    useCases: ["Add every Framer form submission to a list.", "Start a workflow when a form is submitted.", "Email respondents while continuing to use Framer forms."],
  },
  wix: {
    about: "Wix is a website builder with built-in forms, stores and bookings.",
    permissions: receives("Wix", "data"),
    useCases: ["Add every Wix form submission to a list.", "Start a workflow when a form is submitted.", "Email respondents while continuing to use Wix forms."],
  },
  ghost: {
    about: "Ghost is a publishing platform for blogs and paid newsletters.",
    permissions: receives("Ghost", "new members"),
    useCases: ["Add new Ghost members to a list, subscribed if they opted in to a newsletter.", "Start a welcome series when a member joins.", "Send other emails from Claritia while publishing on Ghost."],
  },
  wordpress: {
    about: "WordPress is a content management system for websites and blogs.",
    permissions: ["No connection required. Add your form to a page with the plugin or a Custom HTML block."],
    useCases: ["Add a sign-up or lead form to any WordPress page.", "Collect submissions in Claritia.", "Follow up by email with a workflow."],
  },
  squarespace: {
    about: "Squarespace is a website builder with professionally designed templates.",
    permissions: ["No connection required. Add your form to a page with an Embed block."],
    useCases: ["Add a sign-up or lead form to any Squarespace page.", "Collect submissions in Claritia.", "Follow up by email with a workflow."],
  },
  hubspot: crm(
    "HubSpot",
    "HubSpot is a CRM platform for marketing, sales and customer service teams.",
    ["Create a HubSpot contact from every demo request, with name, email, phone and job title.", "Map custom questions to HubSpot fields.", "Update one contact record when the same person submits multiple forms.", "Add new leads to a HubSpot list to start your follow-up emails.", "Set the contact owner in HubSpot from Claritia routing."],
    ["View HubSpot users for lead assignment.", "View HubSpot lists and add contacts to them.", "Create the contact fields that Claritia populates."],
  ),
  salesforce: crm("Salesforce", "Salesforce is a CRM platform for managing leads, contacts, accounts and opportunities.", [
    "Create a lead or contact in Salesforce from every form submission.",
    "Update existing records to prevent duplicates.",
    "Set the record owner in Salesforce from Claritia routing.",
    "Map custom questions to Salesforce fields.",
  ], ["View Salesforce users for lead assignment.", "Read leads, contacts and accounts when sync is on."]),
  omniscient: crm("Omniscient", "Omniscient is a CRM with deal rooms, shared workspaces for sellers and buyers. It is built by the team behind Claritia.", [
    "Create an Omniscient contact from every new lead.",
    "Map custom questions to Omniscient fields.",
    "Update existing contacts when a visitor returns.",
  ]),
  pipedrive: crm("Pipedrive", "Pipedrive is a sales CRM built around a visual deal pipeline.", [
    "Create a person in Pipedrive from every form submission.",
    "Update existing records to prevent duplicates.",
    "Include the name, email, phone and job title of each lead.",
  ]),
  attio: crm("Attio", "Attio is a customizable CRM built around your own data model.", [
    "Create a person record in Attio from every form submission.",
    "Update existing records when a contact returns.",
    "Include the name, email, phone and job title of each person.",
  ]),
  close: crm("Close", "Close is a sales CRM with built-in calling, email and SMS.", [
    "Create a lead in Close from every form submission.",
    "Update existing contacts to prevent duplicates.",
    "Call new leads from Close with the phone number they entered.",
  ]),
  zoho: crm("Zoho CRM", "Zoho CRM is a platform for managing leads, contacts and deals.", [
    "Create a lead in Zoho CRM from every form submission.",
    "Update existing records to prevent duplicates.",
    "Include the name, email, phone and job title of each lead.",
  ]),
  dynamics: crm("Dynamics 365", "Microsoft Dynamics 365 is Microsoft's CRM for sales and customer service.", [
    "Create a contact in Dynamics 365 from every form submission.",
    "Update existing contacts when they return.",
    "Review new leads without leaving Dynamics.",
  ]),
  gohighlevel: crm("GoHighLevel", "GoHighLevel is a marketing and CRM platform for agencies.", [
    "Create a contact in GoHighLevel from every form submission.",
    "Update existing contacts when they return.",
    "Start GoHighLevel automations when a lead arrives.",
  ]),
  freshsales: crm("Freshsales", "Freshsales is the Freshworks CRM with built-in phone, email and lead scoring.", [
    "Create a contact in Freshsales from every form submission.",
    "Update existing records to prevent duplicates.",
    "Deliver new leads to your sales team in real time.",
  ]),
  copper: crm("Copper", "Copper is a CRM for teams that use Google Workspace.", [
    "Create a person in Copper from every form submission.",
    "Update existing records when a contact returns.",
    "View leads alongside your Gmail conversations.",
  ]),
  keap: crm("Keap", "Keap is a CRM and marketing automation platform for small businesses.", [
    "Create a contact in Keap from every form submission.",
    "Update existing contacts when they return.",
    "Start Keap campaigns when a lead arrives.",
  ]),
  monday: crm("monday CRM", "monday CRM is monday.com's sales CRM for managing leads and deals.", [
    "Create a contact on your monday CRM board from every form submission.",
    "Update existing items when a contact returns.",
    "Keep your sales board current automatically.",
  ]),
  mailchimp: emailTool("Mailchimp", "Mailchimp is an email marketing platform for newsletters and campaigns.", [
    "Add form sign-ups to your Mailchimp audience.",
    "Add webinar registrants to a dedicated list for reminders.",
    "Update existing subscribers to prevent duplicates.",
  ]),
  klaviyo: emailTool("Klaviyo", "Klaviyo is an email and SMS marketing platform for online stores.", [
    "Add form sign-ups to a Klaviyo list to start your welcome series.",
    "Include the name, phone and job title of each subscriber.",
    "Update existing subscribers to prevent duplicates.",
  ]),
  activecampaign: emailTool("ActiveCampaign", "ActiveCampaign is an email marketing and automation platform.", [
    "Add form sign-ups to a list to start your automations.",
    "Update existing contacts to prevent duplicates.",
    "Assign each form to a separate list.",
  ]),
  brevo: emailTool("Brevo", "Brevo is an email, SMS and chat marketing platform, formerly Sendinblue.", [
    "Add form sign-ups to a Brevo list.",
    "Update existing contacts to prevent duplicates.",
    "Include new leads in your Brevo campaigns.",
  ]),
  kit: emailTool("Kit", "Kit is an email marketing platform for creators and newsletters, formerly ConvertKit.", [
    "Add form sign-ups as Kit subscribers.",
    "Identify which form each subscriber used.",
    "Update existing subscribers to prevent duplicates.",
  ]),
  mailerlite: emailTool("MailerLite", "MailerLite is an email marketing platform for newsletters and automations.", [
    "Add form sign-ups to a MailerLite group.",
    "Update existing subscribers to prevent duplicates.",
    "Start your MailerLite welcome emails for new subscribers.",
  ]),
  google_sheets: {
    about: "Google Sheets is Google's online spreadsheet application.",
    permissions: ["View the spreadsheet you select.", "Add one row for each form submission.", "Add a column when a question is added to the form."],
    useCases: ["Review every form submission in a shared spreadsheet.", "Share data with colleagues who don't use Claritia.", "Analyze responses with formulas and charts."],
  },
  excel: {
    about: "Excel Online is Microsoft's browser-based spreadsheet application, with files in OneDrive or SharePoint.",
    permissions: ["View the workbook you select.", "Add one row for each form submission.", "Add a column when a question is added to the form."],
    useCases: ["Add every form submission to an Excel worksheet.", "Share responses with teams on Microsoft 365.", "Build reports and charts from form data."],
  },
  airtable: {
    about: "Airtable is a platform that combines spreadsheets and databases.",
    permissions: ["View the bases and tables you select.", "Create one record for each form submission.", "Add a field when a question is added to the form."],
    useCases: ["Create an Airtable record from every form submission.", "Track job applications or event registrations.", "Run Airtable automations on new records."],
  },
  notion: {
    about: "Notion is a workspace for notes, documents, wikis and databases.",
    permissions: ["Access only the pages and databases you share with Claritia.", "Create one item for each form submission.", "Add a property when a question is added to the form."],
    useCases: ["Create a Notion database item from every form submission.", "Collect feedback, applications and requests in your workspace.", "Link responses to other Notion pages."],
  },
  postgres: database("PostgreSQL", "PostgreSQL is an open-source relational database."),
  mysql: database("MySQL", "MySQL is an open-source relational database."),
  linear: workTool("Linear", "Linear is an issue tracker for software teams.", "teams", "issue", [
    "Create Linear issues from bug reports, with every response included.",
    "Send feature requests to the appropriate team's backlog.",
    "Eliminate manual data entry for engineering teams.",
  ]),
  trello: workTool("Trello", "Trello organizes work on boards, lists and cards.", "boards and lists", "card", [
    "Create a Trello card from every form submission.",
    "Add job applications to a review list.",
    "Track each request through your board.",
  ]),
  clickup: workTool("ClickUp", "ClickUp is a work management platform for tasks, documents and projects.", "spaces and lists", "task", [
    "Create a ClickUp task from every form submission.",
    "Assign and track client requests.",
    "Include every response in the task.",
  ]),
  monday_work: workTool("monday.com", "monday.com is a work management platform for projects, tasks and boards.", "boards", "item", [
    "Create a monday.com item from every form submission.",
    "Send project requests to the appropriate board with full details.",
    "Track each request to completion.",
  ]),
  smartsuite: workTool("SmartSuite", "SmartSuite is a work management platform for projects, processes and data.", "solutions and tables", "record", [
    "Create a SmartSuite record from every form submission.",
    "Track requests and applications from start to finish.",
    "Run SmartSuite automations on new records.",
  ]),
  zendesk: workTool("Zendesk", "Zendesk is a customer support platform based on tickets.", "account", "ticket", [
    "Create Zendesk tickets from support forms, with every response included.",
    "Offer customers a structured way to request support.",
    "Give agents the full request in one place.",
  ]),
  freshdesk: workTool("Freshdesk", "Freshdesk is the Freshworks customer support platform.", "help desk", "ticket", [
    "Create Freshdesk tickets from support forms.",
    "Include every response in the ticket.",
    "Manage all requests from one inbox.",
  ]),
  intercom: workTool("Intercom", "Intercom is a customer messaging platform for sales and support.", "workspace", "conversation", [
    "Start an Intercom conversation from every form submission.",
    "Send support requests to your support team.",
    "Include every response in the conversation.",
  ]),
  google_docs: {
    about: "Google Docs is Google's online word processor.",
    permissions: ["Read the template document you link.", "Create one document from that template for each form submission."],
    useCases: ["Generate proposals or intake summaries from form submissions.", "Insert responses into your template and preserve its formatting.", "Create a separate document for each respondent."],
  },
  docusign: {
    about: "DocuSign is an electronic signature platform for contracts and agreements.",
    permissions: ["View your DocuSign templates.", "Send a document from a template to the respondent.", "Prefill the document with form responses."],
    useCases: ["Send a contract for signature when a form is submitted.", "Prefill names and responses in the agreement.", "Automate recurring agreements."],
  },
  pandadoc: {
    about: "PandaDoc is a platform for creating proposals, quotes and contracts with electronic signatures.",
    permissions: ["View your PandaDoc templates.", "Create and send documents from a template.", "Prefill documents with form responses."],
    useCases: ["Generate a proposal or quote from a form submission and send it for signature.", "Prefill prices and details from form responses.", "Automate document creation for your sales team."],
  },
  google_drive: storage("Google Drive", "Google Drive is Google's cloud storage for files and folders."),
  onedrive: storage("OneDrive", "OneDrive is Microsoft's cloud storage, included with Microsoft 365."),
  dropbox: storage("Dropbox", "Dropbox is a cloud storage and file sharing service."),
  box: storage("Box", "Box is a cloud storage and file sharing platform for businesses."),
  s3: {
    about: "Amazon S3 is Amazon's object storage service.",
    permissions: ["Write files to the bucket you select, using the key you enter."],
    useCases: ["Copy form uploads to your own S3 bucket.", "Store all uploads in infrastructure you control.", "Make files available to your other systems."],
  },
  teams: {
    about: "Microsoft Teams is Microsoft's messaging and meeting platform.",
    permissions: ["View your teams and channels.", "Post messages in the channel you select."],
    useCases: ["Post a notification in Teams for every form submission.", "Alert your sales channel to new leads.", "Post updates from workflows."],
  },
  discord: {
    about: "Discord is a messaging platform for communities and teams.",
    permissions: ["Post messages in the channel you link."],
    useCases: ["Post a Discord notification for every form submission.", "Alert your community team to new sign-ups.", "Post updates from workflows."],
  },
  twilio: {
    about: "Twilio is a communications platform for text messages and phone calls.",
    permissions: ["Send text messages from your Twilio number.", "Receive replies, including STOP requests.", "View the delivery status of each message."],
    useCases: ["Send a text message from a workflow.", "Text new leads after they submit a form.", "Honor opt-outs automatically when a contact replies STOP."],
  },
  typeform: formTool("Typeform", "Typeform is a form builder for conversational forms, surveys and quizzes.", "Import a Typeform from its link to send follow-up emails and sync to other tools."),
  tally: formTool("Tally", "Tally is a form builder with a document-style editor.", "Import a Tally form from its link to send follow-up emails and sync to other tools."),
  webflow: formTool("Webflow", "Webflow is a visual website builder with built-in forms.", "Embed a Claritia form in Webflow to send follow-up emails and sync to other tools."),
  stripe_pay: payments("Stripe", "Stripe is an online payments platform. Payments are deposited to your Stripe account.", [
    "Collect a deposit or fee when a form is submitted.",
    "Receive funds directly in your Stripe account.",
    "Accept card payments at submission.",
  ], ["View whether your account is ready to accept payments."]),
  paypal: payments("PayPal", "PayPal is an online payments service available worldwide.", [
    "Accept PayPal payments when a form is submitted.",
    "Offer an alternative to card payments.",
    "Receive funds directly in your PayPal account.",
  ]),
  square: payments("Square", "Square is a payments platform for online and in-person sales.", [
    "Use one Square account for online and in-person payments.",
    "Receive funds directly in your Square account.",
    "Accept card payments at submission.",
  ]),
  segment: analytics("Segment", "Segment is a customer data platform that collects data and routes it to other tools."),
  posthog: analytics("PostHog", "PostHog is a product analytics platform with session replay and feature flags."),
  mixpanel: analytics("Mixpanel", "Mixpanel is a product analytics platform."),
  amplitude: analytics("Amplitude", "Amplitude is a product analytics platform."),
  meta_ads: {
    about: "Meta Ads is the advertising platform for Facebook and Instagram.",
    permissions: ["Send conversions to Meta, such as form submissions and email clicks.", "Read campaign performance, and sync a linked list as an audience."],
    useCases: ["Report qualified leads to Meta to improve ad delivery.", "Track form submissions as conversions.", "Reduce cost per lead."],
  },
  google_ads: {
    about: "Google Ads is the advertising platform for Google Search, YouTube and partner websites.",
    permissions: ["Send conversions to Google Ads, such as form submissions and email clicks.", "Read campaign performance, and sync a linked list as a Customer Match audience."],
    useCases: ["Report qualified leads to Google to improve bidding.", "Track form submissions as conversions.", "Measure the cost of each lead."],
  },
  linkedin_ads: {
    about: "LinkedIn Ads is LinkedIn's advertising platform, with targeting by job title, company and industry.",
    permissions: ["Read your ad accounts, campaigns and performance.", "Sync a linked list as a matched audience."],
    useCases: ["Track spend and leads for every LinkedIn campaign.", "Advertise to contacts on your email lists.", "Compare LinkedIn with Google and Meta."],
  },
  zapier: {
    about: "Zapier connects applications with automated workflows called Zaps.",
    permissions: ["Start your Zaps when a form is submitted."],
    useCases: ["Send form submissions to thousands of applications.", "Build custom automations without code.", "Connect tools that Claritia doesn't support directly."],
  },
  make: {
    about: "Make is a visual automation platform for connecting applications.",
    permissions: ["Start your scenarios when a form is submitted."],
    useCases: ["Send form submissions to any application Make supports.", "Build multi-step automations on a visual canvas.", "Connect tools that Claritia doesn't support directly."],
  },
};

export function detailsOf(kind: string): ToolDetail | null {
  return DETAILS[kind] ?? null;
}

/** The tools Settings › Integrations shows: those a form can send to, then the form tools whose webhooks come in,
 * then ads, texts, analytics and payments. Zapier, Make and Stripe have cards of their own. */
export const PAGE_TOOLS: Entry[] = [
  ...new Map(
    [
      ...CATALOG.filter((e) => e.twoWay || e.pushes),
      ...CATALOG.filter((e) => e.hook && e.group === "form" && !(e.twoWay || e.pushes)),
      ...CATALOG.filter((e) => e.ads || e.texts || e.analytics || e.pays),
      // Ecommerce, sign-in and website tools (docs/audienceful-gaps-plan.md G3 to G5).
      ...CATALOG.filter((e) => e.shop || e.auth || e.site),
      // Capybaroar and Arrowsterr, for Tia's campaigns (docs/tia-campaigns-plan.md).
      ...CATALOG.filter((e) => e.content && !e.builtIn),
    ].map((e) => [e.kind, e]),
  ).values(),
];

/** Every kind with details. */
export const DETAIL_KINDS = Object.keys(DETAILS);
