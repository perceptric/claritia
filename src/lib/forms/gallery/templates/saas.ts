import { fullName, email, phone, company, jobTitle, text, long, num, one, many, drop, rank, yesno, agree, matrix, stars, scale, date, file, files, slider, when, TEAM_SIZE, TIMELINE, BUDGET, HEARD, DAYPART, go, tpl } from "./build.ts";
import { calc } from "./calcKit.ts";

const TOOLS = ["Spreadsheets", "HubSpot", "Salesforce", "An in-house tool", "No current solution", "Other"];

export const SAAS = [
  tpl("saas.demo-request", "saas", "Demo request", ["lead", "booking"], "Collect the details needed to qualify demo requests and assign them to a representative.", {
    featured: true,
    intro: "See the product with your own data in a 30-minute demo.",
    pages: [
      {
        title: "About your team",
        fields: [
          one("Team size", TEAM_SIZE, { required: true, save: "team_size" }),
          drop("What solution do you currently use?", TOOLS, { save: "current_tool" }),
          long("What would you like to accomplish?", { placeholder: "The challenge you would like to solve" }),
          one("When would you like to start?", TIMELINE, { save: "timeline" }),
        ],
      },
      { title: "Your details", fields: [fullName(), email(), company(undefined, { required: true, half: true }), jobTitle(undefined, { half: true })] },
    ],
    submit: "Request demo",
    end: { title: "Your demo request has been received", text: "We will contact you within one business day to arrange a demo tailored to your team." },
  }),
  tpl("saas.free-trial", "saas", "Free trial sign-up", ["registration", "lead"], "Let visitors start a trial by choosing a plan and team size, with the later price shown.", {
    featured: true, kind: "calculator",
    parts: [
      ["Your plan",
        one("Trial plan", ["Starter", "Team", "Business"], { required: true, key: "plan", points: [12, 20, 35] }),
        slider("Number of team members", 1, 100, { required: true, key: "seats" }), calc("Monthly price after the free trial", "after", "{plan} * {seats}"),
      ],
      ["Your account", fullName(), email(), company(), agree("I agree to the terms of service.")],
    ],
    submit: "Start free trial", end: { title: "Your trial is ready", text: "Please check your inbox for your sign-in link." },
  }),
  tpl("saas.contact-sales", "saas", "Contact sales", ["lead", "booking"], "Collect seat, timeline and budget details from prospective customers.", {
    featured: true,
    fields: [
      num("Number of seats required", { min: 1, save: "seats" }),
      one("Timeline", TIMELINE, { save: "timeline" }),
      one("Annual budget", BUDGET, { save: "budget" }),
      long("Additional information", { key: "anything_else" }),
      fullName(),
      email(),
      company(undefined, { required: true, half: true }),
      phone(undefined, { half: true }),
    ],
    submit: "Contact sales",
    end: { title: "Your inquiry has been received", text: "A specialist will contact you within one business day." },
  }),
  tpl("saas.onboarding-survey", "saas", "Onboarding survey", ["survey", "intake"], "Learn each new user's goal to personalize setup.", {
    featured: true,
    version: 2,
    resume: true,
    pages: [
      {
        title: "Your team",
        fields: [
          fullName(),
          email("Email"),
          company(),
          one("Your role", ["Founder or executive", "Marketing", "Sales", "Product", "Engineering", "Operations", "Other"], { required: true, save: "persona" }),
          one("Team size", TEAM_SIZE, { required: true, save: "team_size" }),
        ],
      },
      {
        title: "Tools you use today",
        fields: [
          many("Tools you use", ["Slack", "Google Workspace", "Microsoft 365", "HubSpot", "Salesforce", "Notion", "Jira"]),
          one("What solution are you moving from?", ["Spreadsheets", "Another tool", "An in-house tool", "No existing solution"], { key: "what_are_you_moving_from", required: true }),
          text("Name of your current tool", { show: when("What solution are you moving from?", "is", "Another tool") }),
          yesno("Do you have existing data to import?", { key: "do_you_have_data_to" }),
          one("Approximate number of records", ["Under 1,000", "1,000–10,000", "10,000–100,000", "Over 100,000"], { show: when("Do you have existing data to import?", "is", true) }),
        ],
      },
      {
        title: "Goals",
        fields: [
          one("Main goal", ["Save time", "Grow revenue", "Replace an existing tool", "Improve reporting", "Explore the product"], { required: true, save: "goal" }),
          many("What would you like to set up first?", ["Invite my team", "Connect my tools", "Import my data", "Build reports", "Set up automations"]),
          long("What would make your first month a success?"),
          one("When would you like to be fully set up?", ["This week", "Within 2 weeks", "Within a month", "No fixed date"]),
        ],
      },
      {
        title: "Setup help",
        fields: [
          one("How comfortable is your team with new tools?", ["Very comfortable", "Fairly comfortable", "Some assistance needed"]),
          one("How would you like to complete your setup?", ["Set up independently", "Introductory setup call", "Guided setup for my team"], { key: "how_would_you_like_to", required: true, save: "setup_help" }),
          one("How did you hear about us?", HEARD, { save: "heard_from" }),
        ],
        jumps: [go("How would you like to complete your setup?", "is", "Set up independently", "end")],
      },
      {
        title: "Setup call",
        fields: [
          many("Preferred days for a call", ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"]),
          one("Preferred time of day", DAYPART),
          phone(),
          text("Who else should attend the call?"),
          long("Is there anything we should know before the call?"),
        ],
      },
    ],
    submit: "Finish setup",
    end: ["Your setup information has been received", "We will tailor your workspace to your goal. If you requested a call, we will email you a time."],
  }),
  tpl("saas.pricing-lead", "saas", "Pricing calculator lead", ["lead", "request"], "Collect seat, plan and billing details from visitors who request a price.", {
    fields: [
      num("Number of seats required", { required: true, min: 1, save: "seats" }),
      one("Plan", ["Starter", "Growth", "Enterprise", "Not sure"], { required: true }),
      many("Add-ons", ["Single sign-on", "Advanced reports", "Premium support", "Extra storage"]),
      one("Billing frequency", ["Monthly", "Yearly"]),
      email(),
      company(),
    ],
    submit: "Request pricing",
    end: ["Your quote is on its way", "We have emailed you the full price for your selections."],
  }),
  tpl("saas.feature-request", "saas", "Feature request", ["feedback"], "Collect feature requests and learn how important each one is to customers.", {
    fields: [
      email("Email"),
      text("Brief description of the feature", { required: true }),
      long("What problem would it solve?", { required: true }),
      one("How important is it to you?", ["Helpful", "Important", "Critical"], { required: true }),
      file("Example or mockup (optional)"),
    ],
    submit: "Submit request",
    end: ["Your feature request has been received", "We will notify you if the feature is released."],
  }),
  tpl("saas.bug-report", "saas", "Bug report", ["request"], "Collect the steps, screenshots and browser details needed to investigate a bug.", {
    fields: [
      email("Email"),
      text("Summary of the issue", { required: true }),
      long("Steps to reproduce", { required: true, placeholder: "1. Go to…\n2. Click…" }),
      long("What did you expect to happen?"),
      long("What happened instead?", { required: true }),
      drop("Browser", ["Chrome", "Safari", "Firefox", "Edge", "Mobile app", "Other"]),
      one("How severe is the issue?", ["Minor", "Moderate", "Prevents me from working"], { required: true }),
      file("Screenshot or recording"),
    ],
    submit: "Submit report",
    end: ["Your bug report has been received", "We will email you when the issue is resolved."],
  }),
  tpl("saas.beta-program", "saas", "Beta program application", ["application"], "Collect beta applications along with satisfaction and product usage ratings.", {
    parts: [
      ["Today",
        stars("How satisfied are you with the product today?", { required: true }), scale("How often do you use the product?", "Occasionally", "Every day", { required: true }),
        scale("How comfortable are you with testing unfinished features?", "Not comfortable", "Very comfortable", { required: true }),
      ],
      ["The beta", long("Which feature would you like to try first?"), yesno("Would you be available for a 30-minute conversation?")],
      ["Your information", fullName(), email(), company()],
    ],
    submit: "Submit application",
    end: ["Your application has been received", "We will select testers within two weeks."],
  }),
  tpl("saas.churn-survey", "saas", "Churn survey", ["survey", "feedback"], "Learn why customers leave and whether a discount might change their decision.", {
    fields: [
      email("Email"),
      one("Primary reason for leaving", ["Price", "Missing feature", "Difficult to use", "Switched to another product", "Company changes", "Other"], { key: "main_reason_for_leaving", required: true, save: "churn_reason" }),
      text("Which product are you switching to?", { key: "which_tool_are_you_switching", show: when("Primary reason for leaving", "is", "Switched to another product") }),
      text("Which feature did you need?", { show: when("Primary reason for leaving", "is", "Missing feature") }),
      yesno("Would a discount change your decision?", { key: "would_a_discount_change_your", show: when("Primary reason for leaving", "is", "Price") }),
      long("Is there anything else you would like to share?"),
    ],
    submit: "Submit feedback",
    end: ["Thank you for your feedback", "Your account will remain open until the end of your billing period."],
  }),
  tpl("saas.integration-request", "saas", "Integration request", ["request", "feedback"], "Learn which integrations customers need and how often they would use them.", {
    fields: [
      email("Email"),
      text("Which tool would you like us to integrate?", { required: true }),
      long("What should the integration do?", { required: true }),
      one("How often would you use it?", ["Daily", "Weekly", "Monthly", "Once, during setup"]),
    ],
    submit: "Submit request",
    end: ["Your integration request has been received", "We will share updates as we build new integrations."],
  }),
  tpl("saas.advisory-board", "saas", "Customer advisory board", ["application"], "Collect advisory board applications with ranked topics and monthly availability.", {
    parts: [
      ["Your opinion",
        rank("Topics of interest, in order of preference", ["Roadmap", "Pricing", "Integrations", "Security", "Support"], { required: true }),
        slider("Hours available per month", 1, 10, { required: true, unit: "hours" }), one("How would you prefer to participate?", ["Video call", "In person", "Email"]),
      ],
      ["Your information", long("What would you improve first about our product?"), fullName(), email(), company(), jobTitle()],
    ],
    submit: "Submit application",
    end: { title: "Your application has been received", text: "We will contact you before the next session." },
  }),
  tpl("saas.security-review", "saas", "Security review request", ["request"], "Let customers request security documents and attach their questionnaire.", {
    parts: [
      ["Documents",
        matrix("Which documents do you need?", ["SOC 2 report", "Penetration test summary", "Data processing agreement", "Insurance certificate", "List of subprocessors"], ["Required", "Helpful", "Not needed"], { required: true }),
      ],
      ["The review", files("Security questionnaire"), date("Response due date", { required: true }), fullName(), email(), company("Company", { required: true })],
    ],
    submit: "Request review",
    end: ["Your request has been received", "Our security team will reply before your due date."],
  }),
  tpl("saas.pmf-survey", "saas", "Product-market fit survey", ["survey"], "Measure how much users value your product and what would improve it.", {
    fields: [
      one("How would you feel if you could no longer use the product?", ["Very disappointed", "Somewhat disappointed", "Not disappointed"], { required: true, save: "pmf" }),
      long("What is the main benefit you receive from the product?", { key: "what_is_the_main_benefit" }),
      long("Who do you think would benefit most from the product?"),
      long("How could we improve the product for you?", { key: "how_could_we_improve_it" }),
      email("Email", { required: false }),
    ],
    submit: "Submit feedback",
    end: ["Thank you for your feedback", "Your answers help shape what we build next."],
  }),
];
