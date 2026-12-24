// Wave 1, leads: contact, demo, quote, consultation, qualification, waitlist, referral, partner, download, newsletter
// and estimate forms across industries. Every one is a lead form: a name and a required email.
import { fullName, email, phone, company, website, jobTitle, address, text, long, num, money, email2, one, many, drop, rank, yesno, matrix, stars, scale, date, range, files, statement, DAYS, times, slider, between, when, TIMELINE, HEARD, CONTACT_PREF, go, tpl, THANKS } from "./build.ts";

const INDUSTRY = ["Software", "Professional services", "Healthcare", "Finance", "Retail and ecommerce", "Manufacturing", "Education", "Nonprofit", "Other"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export const WAVE1_LEADS = [
  // General
  tpl("general.email-digest", "general", "Email digest sign-up", ["lead"], "A newsletter sign-up that learns each reader's role, topics and pace.", {
    cats: "newsletter lead-generation",
    teams: "marketing",
    added: "2026-11-03",
    mode: "screens",
    intro: "Short, useful reading for your week.",
    fields: [
      one("What best describes your role?", ["Owner or founder", "Manager", "Team member", "Student", "Other"], { save: "persona" }),
      many("What should we write about?", ["Industry news", "How-to guides", "Tools and templates", "Customer stories", "Events"], { required: true, save: "interests" }),
      one("How often would you like to hear from us?", ["Every week", "Every two weeks", "Once a month"], { required: true, save: "email_frequency" }),
      fullName(),
      email("Email"),
    ],
    submit: "Subscribe",
    end: ["You're subscribed", "Your first issue arrives soon."],
  }),
  tpl("general.report-download", "general", "Report download", ["lead"], "Three taps, then the report comes by email.", {
    cats: "content-download lead-generation", teams: "marketing", added: "2026-11-03", kind: "tap",
    parts: [
      ["About you",
        one("What do you do?", ["Lead a team", "Do the work", "Advise others", "Study"], { required: true }),
        one("Company size", ["1 to 10", "11 to 50", "51 to 500", "Over 500"]),
      ],
      ["Your copy", one("What will you use the report for?", ["A plan", "A talk", "A purchase", "Curiosity"]), fullName(), email("Email")],
    ],
    submit: "Get the report", end: ["The report is on its way", "Check your inbox for your download link."],
  }),

  // SaaS
  tpl("saas.enterprise-demo", "saas", "Enterprise demo request", ["lead", "booking"], "Qualify large accounts on seats, security needs and timing.", {
    cats: "demo-request qualify",
    teams: "sales",
    added: "2026-11-03",
    version: 2,
    intro: "Tell us about your rollout and we'll shape the demo around it.",
    resume: true,
    pages: [
      {
        title: "Your team",
        fields: [
          num("How many people will use it?", { required: true, min: 1, save: "seats" }),
          statement("Teams of 10 or fewer usually get going fastest on our self-serve plans. Send this form and we'll email you how to start.", {
            show: when("How many people will use it?", "lte", 10),
          }),
          many("Which teams will use it?", ["Sales", "Marketing", "Support", "Operations", "Engineering", "Finance", "HR"]),
          one("Where are your users?", ["One country", "A few countries", "Worldwide"]),
        ],
        jumps: [go("How many people will use it?", "lte", 10, "About you")],
      },
      {
        title: "Your needs",
        fields: [
          long("What problem are you trying to solve?", { required: true }),
          drop("What do you use today?", ["Spreadsheets", "An in-house tool", "Another vendor", "Nothing yet"], { save: "current_tool" }),
          text("Which vendor?", { show: when("What do you use today?", "is", "Another vendor") }),
          many("What matters most?", ["Ease of use", "Integrations", "Reporting", "Automation", "Support", "Price"]),
        ],
      },
      {
        title: "Security and buying",
        fields: [
          many("What do you need?", ["Single sign-on", "User roles and permissions", "Audit logs", "Data kept in your region", "Custom contract", "A named support contact"], { save: "requirements" }),
          yesno("Will you send a security questionnaire?"),
          one("When do you plan to decide?", TIMELINE, { required: true, save: "timeline" }),
          many("Who else is part of the decision?", ["IT or security", "Finance", "Legal", "Procurement", "An executive sponsor"]),
          one("Is there budget for this?", ["Yes, it's approved", "It's being planned", "Not yet"]),
        ],
      },
      {
        title: "The demo",
        fields: [
          long("What should the demo cover?"),
          many("Who will join the demo?", ["Just me", "My manager", "Team leads", "IT or security", "An executive"]),
          one("How long can you meet?", ["30 minutes", "45 minutes", "An hour"]),
        ],
      },
      {
        title: "About you",
        fields: [
          fullName(),
          email(),
          jobTitle(undefined, { required: true, half: true }),
          phone(undefined, { half: true }),
          company(undefined, { required: true, half: true }),
          website(undefined, { half: true }),
        ],
      },
    ],
    submit: "Request my demo",
    end: { title: "Thanks, we got it", text: "A solutions specialist will reach out within one business day to meet with you." },
  }),
  tpl("saas.quick-demo", "saas", "Quick demo request", ["lead", "booking"], "Tap a time for a 15 minute demo.", {
    cats: "demo-request lead-generation", teams: "sales marketing", added: "2026-11-03",
    parts: [
      ["The time", times("Pick times for a 15 minute demo", DAYS, ["9:30", "11:30", "2:30", "4:30"], { required: true })],
      ["The demo",
        many("What should we show you?", ["The basics", "Reports", "Integrations", "Admin tools"]), one("Who'll join?", ["Just me", "A few of us", "The whole team"]),
        fullName(), email(), company(),
      ],
    ],
    submit: "See times", end: { title: "Thanks, we got it", text: "We'll reach out within one business day to set up a 20-minute demo, shaped around what you picked." },
  }),
  tpl("saas.partner-program", "saas", "Partner program application", ["lead", "application"], "Say what you could do as a partner, line by line.", {
    cats: "partner referral", teams: "sales founders", added: "2026-11-03", comes: "multi",
    parts: [
      ["What you'd do",
        matrix("Which of these could you do?", ["Refer customers", "Resell licenses", "Set up new customers", "Build integrations"], ["Yes", "Later", "No"], { required: true }),
        slider("New customers you could bring in a year", 0, 100),
      ],
      ["Your company",
        text("Where do you work?", { placeholder: "Countries or states" }), long("Tell us about your clients", { required: true }), company("Company", { required: true }),
        website(), fullName(), email(),
      ],
    ],
    submit: "Apply to partner",
    end: { title: "Application received", text: "Our partner team replies within a week." },
  }),
  tpl("saas.early-access", "saas", "Early access waitlist", ["lead", "registration"], "Rate the problem, and tell us what you use now.", {
    cats: "waitlist signup", teams: "product marketing founders", added: "2026-11-03",
    parts: [
      ["The problem",
        scale("How much does this problem slow you down?", "A little", "All the time", { required: true }), stars("How well does your tool today handle it?", { required: true }),
        text("The tool you use today"),
      ],
      ["You", yesno("May we call you for 20 minutes?"), fullName(), email(), company()],
    ],
    submit: "Join the waitlist", end: ["You're on the waitlist", "We invite people in small groups and will email you when it's your turn."],
  }),

  // Agencies
  tpl("agency.growth-call", "agency", "Growth strategy call", ["lead", "booking"], "Qualify on budget and goals before a free strategy call.", {
    cats: "consultation qualify",
    teams: "sales founders",
    added: "2026-11-03",
    intro: "A free 30-minute call to look at what's working and what to try next.",
    fields: [
      one("Main goal", ["More leads", "More online sales", "Lower cost per lead", "Enter a new market", "Launch a product"], { required: true, save: "goal" }),
      one("Monthly marketing budget", ["Under $2,000", "$2,000–$5,000", "$5,000–$15,000", "$15,000–$50,000", "Over $50,000"], { required: true, save: "budget" }),
      many("Channels you use now", ["Search ads", "Social ads", "SEO", "Email", "Events", "None yet"]),
      one("Who handles marketing today?", ["The owner", "An in-house team", "Another agency", "Freelancers", "Not set up yet"], { save: "marketing_owner" }),
      one("When do you want to start?", TIMELINE, { save: "timeline" }),
      fullName(),
      email(),
      company(undefined, { required: true, half: true }),
      website(undefined, { half: true }),
    ],
    submit: "Request my call",
    end: { title: "Thanks, we got it", text: "We'll reach out within one business day to set up your strategy call." },
  }),
  tpl("agency.referral-partner", "agency", "Referral partner sign-up", ["lead", "application"], "Sign up freelancers and advisors who send you clients.", {
    cats: "referral partner",
    teams: "sales marketing",
    added: "2026-11-03",
    fields: [
      company("Business name", { half: true }),
      website(undefined, { half: true }),
      one("What do you do?", ["Web developer", "Designer", "Consultant", "Accountant or advisor", "Another agency", "Other"], { required: true, save: "partner_type" }),
      one("How often do you meet businesses that need marketing help?", ["Every week", "Every month", "A few times a year"], { save: "referral_volume" }),
      one("How would you like to be thanked?", ["Referral fee", "Credit on our services", "Referrals back to you", "No reward needed"], { save: "referral_reward" }),
      long("Tell us about the clients you work with"),
      fullName(),
      email(),
    ],
    submit: "Join as a partner",
    end: ["Thanks for signing up", "We'll email your referral link and partner terms within two business days."],
  }),

  // Consulting
  tpl("consulting.client-referral", "consulting", "Client referral", ["lead"], "Let clients introduce a colleague who could use your help.", {
    cats: "referral lead-generation",
    teams: "sales founders",
    added: "2026-11-03",
    pages: [
      {
        title: "Who are you introducing?",
        fields: [
          text("Their name", { required: true }),
          email2("Their email", { required: true }),
          text("Their company and role"),
          one("Where could we help them?", ["Strategy", "Operations", "Finance", "Growth", "Leadership", "Not sure"]),
          yesno("Do they know we'll be in touch?", { required: true }),
          long("Anything we should know first?"),
        ],
      },
      { title: "About you", fields: [fullName("Your name"), email("Your email"), company("Your company")] },
    ],
    submit: "Send the introduction",
    end: ["Thank you for the introduction", "We'll reach out within two business days and let you know how it goes."],
  }),
  tpl("consulting.benchmark-report", "consulting", "Benchmark report download", ["lead"], "Slide in your numbers, and get the report with your place in it.", {
    cats: "content-download lead-generation", teams: "marketing sales", added: "2026-11-03",
    parts: [
      ["Your numbers",
        slider("Yearly revenue ($ thousands)", 100, 50000, { required: true, step: 100 }), slider("People on the team", 1, 1000, { required: true }),
        rank("What would you like to improve?", ["Margins", "Sales", "Hiring", "Speed"]),
      ],
      ["Your copy", drop("Your field", ["Services", "Retail", "Software", "Manufacturing", "Other"], { required: true }), fullName(), email(), company()],
    ],
    submit: "Get the report", end: ["Your report is on its way", "If you asked for a walkthrough, we'll email you to set a time."],
  }),

  // IT services
  tpl("it.managed-it-quote", "it", "Managed IT quote", ["lead", "request"], "Price managed IT per user and book a call to confirm.", {
    cats: "quote estimate calculator",
    teams: "sales it",
    added: "2026-11-03",
    intro: "Get a monthly estimate in under two minutes.",
    fields: [
      num("How many staff use a computer?", { required: true, min: 1, key: "users", save: "users" }),
      one("Support plan", ["Help desk only", "Help desk and security", "Full IT department"], { required: true, key: "plan", points: [90, 130, 175], save: "it_plan" }),
      many("Add-ons for each user", ["Backup for every computer", "Phishing training", "After-hours support"], { key: "addons", points: [10, 5, 20] }),
      num("How many servers do you have?", { min: 0, key: "servers" }),
      { kind: "calc", label: "Estimated monthly cost", key: "total", formula: "{users} * ({plan} + ifempty({addons}, 0)) + ifempty({servers}, 0) * 150", format: "money", currency: "USD" },
      fullName(),
      email(),
      company(undefined, { required: true, half: true }),
      phone(undefined, { half: true }),
    ],
    submit: "Get my quote",
    end: { title: "Thanks, your estimate is saved", text: "We'll reach out within one business day to set up a short call so we can confirm the price for your setup." },
  }),

  // Coaching
  tpl("coaching.discovery-call", "coaching", "Coaching discovery call", ["lead", "booking"], "Learn a prospect's goals and budget before a free first call.", {
    cats: "consultation qualify",
    teams: "founders sales",
    added: "2026-11-03",
    intro: "A free 30-minute call to see if we're a good fit.",
    fields: [
      one("What kind of coaching are you looking for?", ["Career", "Leadership", "Business", "Life and wellbeing", "Not sure yet"], { required: true, save: "coaching_type" }),
      long("What would you like to be different six months from now?", { required: true }),
      yesno("Have you worked with a coach before?"),
      one("Monthly budget for coaching", ["Under $300", "$300–$600", "$600–$1,200", "Over $1,200"], { save: "budget" }),
      one("When would you like to start?", TIMELINE, { save: "timeline" }),
      fullName(),
      email("Email"),
      phone(),
    ],
    submit: "Request my call",
    end: { title: "Thanks, we got it", text: "We'll reach out within one business day to set up your discovery call." },
  }),
  tpl("coaching.program-waitlist", "coaching", "Group program waitlist", ["lead", "registration"], "Tap the group sessions you could make.", {
    cats: "waitlist", teams: "founders marketing", added: "2026-11-03",
    parts: [
      ["The sessions",
        times("Group sessions you could make", ["Mon", "Tue", "Wed", "Thu"], ["Noon", "6 pm", "8 pm"], { required: true }),
        one("Where are you now?", ["Just starting", "Stuck", "Growing"]),
      ],
      ["You", text("One thing you'd like to change"), fullName(), email("Email")],
    ],
    submit: "Join the waitlist", end: ["You're on the waitlist", "We'll email you as soon as enrollment opens for the next group."],
  }),

  // Creative
  tpl("creative.photography-inquiry", "creative", "Photography inquiry", ["lead", "request"], "Check the date, shoot type and budget before you quote.", {
    cats: "contact quote",
    teams: "sales founders",
    subs: "photography",
    added: "2026-11-03",
    pages: [
      {
        title: "Your shoot",
        fields: [
          one("Type of shoot", ["Wedding", "Engagement", "Family or portraits", "Headshots", "Event", "Product or brand", "Other"], { required: true, save: "service_type" }),
          date("Date of the shoot"),
          text("Location"),
          one("How much coverage do you need?", ["1 hour", "2 to 3 hours", "Half day", "Full day", "Not sure"], { save: "coverage" }),
          one("Budget", ["Under $500", "$500–$1,500", "$1,500–$3,000", "$3,000–$6,000", "Over $6,000"], { save: "budget" }),
          long("Tell us about your plans"),
          one("How did you find us?", HEARD, { save: "heard_from" }),
        ],
      },
      {
        title: "Your details",
        fields: [
          fullName(),
          email("Email"),
          phone(),
        ],
      },
    ],
    submit: "Send inquiry",
    end: ["Thanks for reaching out", "We'll check the date and reply with availability and pricing within one business day."],
  }),
  tpl("creative.video-quote", "creative", "Video production quote", ["lead", "request"], "Give a starting price for a video, then book a scoping call.", {
    cats: "quote estimate calculator",
    teams: "sales",
    subs: "video",
    added: "2026-11-03",
    pages: [
      {
        title: "Your video",
        fields: [
          one("Type of video", ["Brand film", "Product video", "Customer story", "Event recap", "Social clips", "Training video"], { required: true, save: "service_type" }),
          one("Finished length", ["Under 1 minute", "1 to 3 minutes", "3 to 5 minutes", "Over 5 minutes"], { required: true, key: "length", points: [1500, 3000, 4500, 6500] }),
          num("Days of filming", { required: true, min: 0, max: 10, key: "days" }),
          many("Extras", ["Script writing", "Drone footage", "Motion graphics", "Professional voiceover", "Subtitles in other languages"], { key: "extras", points: [800, 600, 1200, 400, 300] }),
          date("When do you need it?"),
          { kind: "calc", label: "Starting estimate", key: "estimate", formula: "{length} + {days} * 2000 + ifempty({extras}, 0)", format: "money", currency: "USD" },
        ],
      },
      { title: "About you", fields: [fullName(), email(), company(undefined, { half: true }), phone(undefined, { half: true }), long("Anything else we should know?")] },
    ],
    submit: "Get my quote",
    end: { title: "Thanks, we have your details", text: "We'll reach out within one business day for a scoping call to turn this estimate into a firm quote." },
  }),

  // Architecture
  tpl("architecture.project-consultation", "architecture", "New project consultation", ["lead", "booking"], "Slide the size and budget, and rank what matters.", {
    cats: "consultation lead-generation", teams: "sales founders", added: "2026-11-03", comes: "multi",
    parts: [
      ["The project",
        one("What kind of project?", ["New home", "Extension", "Remodel", "Office or shop"], { required: true }),
        slider("Size (square feet)", 200, 10000, { required: true, step: 100 }), between("Budget to build ($ thousands)", 50, 3000, { step: 50 }),
      ],
      ["What matters", rank("What matters most to you?", ["Natural light", "Space to gather", "Low energy bills", "Quiet", "The view"]), files("Photos or plans")],
      ["You", address("Site address"), fullName(), email("Email"), phone()],
    ],
    submit: "Request my consultation", end: { title: "Thanks, we got it", text: "We'll reach out within one business day to set up a first meeting with one of our architects." },
  }),
  tpl("architecture.fee-estimate", "architecture", "Design fee estimate", ["lead", "request"], "Show a rough design fee from budget, services and complexity.", {
    cats: "estimate calculator",
    teams: "sales",
    added: "2026-11-03",
    intro: "A rough guide to our fees. We confirm the price after a short call.",
    fields: [
      one("Project type", ["New home", "Addition", "Renovation", "Small commercial"], { required: true, save: "project_type" }),
      money("Estimated construction budget", { required: true, min: 0, key: "budget", save: "construction_budget" }),
      one("Services you need", ["Concept design only", "Design and permit drawings", "Full service with construction oversight"], { required: true, key: "service", points: [5, 9, 13] }),
      one("How complex is the design?", ["Straightforward", "Custom details", "Complex or historic site"], { required: true, key: "complexity", points: [100, 115, 130] }),
      { kind: "calc", label: "Estimated design fee", key: "fee", formula: "round({budget} * {service} / 100 * {complexity} / 100)", format: "money", currency: "USD" },
      fullName(),
      email("Email"),
      phone(),
      long("Anything we should know?"),
    ],
    submit: "Send my estimate",
    end: { title: "Thanks, your estimate is saved", text: "We'll reach out within one business day to set up a short call so we can confirm scope and fee." },
  }),
  tpl("architecture.planning-guide", "architecture", "Home design guide download", ["lead"], "Offer a planning guide to people thinking about building.", {
    cats: "content-download lead-generation",
    teams: "marketing",
    added: "2026-11-03",
    intro: "Our guide to planning a new home or renovation, from first sketch to move-in.",
    fields: [
      one("What are you planning?", ["A new home", "An addition", "A renovation", "Just collecting ideas"], { required: true, save: "project_type" }),
      one("When do you hope to start?", ["This year", "Next year", "In 2 or more years", "Not sure"], { save: "timeline" }),
      yesno("Do you already own the land or home?"),
      text("City or town"),
      fullName(),
      email("Email"),
    ],
    submit: "Send me the guide",
    end: ["The guide is on its way", "Check your inbox in the next few minutes."],
  }),

  // Security
  tpl("security.system-quote", "security", "Security system quote", ["lead", "request"], "Scope alarms, cameras and monitoring for a home or business.", {
    cats: "quote lead-generation",
    teams: "sales",
    added: "2026-11-03",
    pages: [
      {
        title: "What you need",
        fields: [
          one("Property type", ["House", "Apartment or condo", "Office", "Store", "Warehouse", "Other"], { required: true, save: "property_type" }),
          many("What would you like?", ["Alarm and sensors", "Cameras", "Video doorbell", "Smart locks", "Smoke and fire alarms", "Key card entry"], { required: true, save: "services" }),
          num("How many outside doors?", { min: 0 }),
          one("Do you want 24/7 monitoring?", ["Yes", "No", "Not sure"], { save: "monitoring" }),
        ],
      },
      {
        title: "Your property",
        fields: [
          yesno("Do you have a system now?"),
          text("Current provider", { show: when("Do you have a system now?", "is", true) }),
          address("Property address"),
          one("When do you need it installed?", TIMELINE, { save: "timeline" }),
        ],
      },
      {
        title: "Your details",
        fields: [
          fullName(),
          email("Email"),
          phone(),
        ],
      },
    ],
    submit: "Get my quote",
    end: THANKS("with a quote within one business day"),
  }),
  tpl("security.guard-services", "security", "Guard services inquiry", ["lead", "request"], "Qualify guard requests by site, hours and guard count.", {
    cats: "quote qualify",
    teams: "sales operations",
    added: "2026-11-03",
    pages: [
      {
        title: "Coverage",
        fields: [
          one("Type of site", ["Office building", "Construction site", "Retail store", "Warehouse", "Event", "Residential community", "Other"], { required: true, save: "site_type" }),
          one("Armed or unarmed?", ["Unarmed", "Armed", "Not sure"], { save: "guard_type" }),
          num("Guards needed at one time", { required: true, min: 1, save: "guards" }),
          many("When do you need coverage?", ["Weekday days", "Weekday nights", "Weekends", "Around the clock"], { required: true }),
          one("How long?", ["Ongoing", "One event", "A few weeks or months"], { save: "contract_length" }),
          date("Start date"),
          long("Anything else we should know?"),
        ],
      },
      { title: "About you", fields: [fullName(), email(), company(undefined, { required: true, half: true }), phone(undefined, { half: true })] },
    ],
    submit: "Send inquiry",
    end: { title: "Thanks, we'll be in touch", text: "We'll reach out within one business day to set up a site walk with our account manager." },
  }),
  tpl("security.camera-demo", "security", "Camera system demo", ["lead", "booking"], "Book on-site or online demos of video surveillance.", {
    cats: "demo-request consultation",
    teams: "sales",
    added: "2026-11-03",
    fields: [
      one("Type of site", ["Office", "Retail store", "Warehouse", "School", "Apartment building", "Other"], { required: true, save: "site_type" }),
      num("About how many cameras do you think you need?", { min: 1, save: "camera_count" }),
      many("What matters most?", ["Clear night video", "Phone alerts", "License plate capture", "Long video storage", "Works with door access"]),
      one("Where should we show it?", ["At my site", "Online", "At your showroom"], { required: true }),
      address("Site address", { show: when("Where should we show it?", "is", "At my site") }),
      fullName(),
      email(),
      company(undefined, { half: true }),
      phone(undefined, { half: true }),
    ],
    submit: "Request my demo",
    end: { title: "Thanks, we got it", text: "We'll reach out within one business day to set up your demo." },
  }),

  // Agriculture
  tpl("agriculture.equipment-demo", "agriculture", "Equipment demo request", ["lead", "booking"], "Set up field demos with acreage and trade-in details.", {
    cats: "demo-request lead-generation",
    teams: "sales",
    added: "2026-11-03",
    pages: [
      {
        title: "Your demo",
        fields: [
          one("What would you like to see?", ["Tractor", "Combine", "Sprayer", "Planter", "Hay and forage", "Guidance and GPS", "Utility vehicle"], { required: true, save: "equipment_type" }),
          num("Acres farmed", { min: 0, save: "acres" }),
          many("What do you grow or raise?", ["Corn", "Soybeans", "Wheat", "Hay", "Vegetables", "Beef cattle", "Dairy", "Other"]),
          one("Where would you like the demo?", ["On my farm", "At the dealership", "At a field day"], { required: true }),
          yesno("Do you have equipment to trade in?"),
          text("Trade-in make, model and year", { show: when("Do you have equipment to trade in?", "is", true) }),
          one("When are you looking to buy?", ["Before this season", "Within a year", "Just comparing"], { save: "timeline" }),
        ],
      },
      {
        title: "About you",
        fields: [
          fullName(),
          email("Email"),
          phone(undefined, { required: true }),
          company("Farm or business name"),
        ],
      },
    ],
    submit: "Request my demo",
    end: { title: "Thanks, we got it", text: "We'll call to set a day and place for your demo." },
  }),
  tpl("agriculture.market-report", "agriculture", "Market report sign-up", ["lead"], "Send grain and livestock prices to growers who ask for them.", {
    cats: "newsletter",
    teams: "marketing",
    added: "2026-11-03",
    mode: "screens",
    fields: [
      one("Your operation", ["Grain", "Livestock", "Mixed", "Agribusiness", "Other"], { save: "operation_type" }),
      many("Which markets should we cover?", ["Corn", "Soybeans", "Wheat", "Cattle", "Hogs", "Dairy", "Fertilizer and inputs"], { required: true, save: "interests" }),
      one("How would you like it?", ["Daily email", "Weekly email", "Weekly email and text alerts"], { required: true, save: "email_frequency" }),
      phone("Mobile for text alerts", { show: when("How would you like it?", "is", "Weekly email and text alerts") }),
      fullName(),
      email("Email"),
    ],
    submit: "Subscribe",
    end: ["You're subscribed", "Your first market report arrives with the next issue."],
  }),

  // Media
  tpl("media.advertising-inquiry", "media", "Advertising inquiry", ["lead", "request"], "Send the media kit and learn each advertiser's plans.", {
    cats: "contact content-download",
    teams: "sales",
    added: "2026-11-03",
    intro: "Tell us about your campaign and we'll send our media kit with current rates.",
    fields: [
      one("You are", ["A brand", "An agency", "A local business", "A nonprofit"], { save: "advertiser_type" }),
      many("Where would you like to appear?", ["Website", "Newsletter", "Podcast", "Print", "Events", "Sponsored articles"], { required: true, save: "ad_channels" }),
      one("Campaign budget", ["Under $2,500", "$2,500–$10,000", "$10,000–$50,000", "Over $50,000"], { save: "budget" }),
      range("Campaign dates"),
      long("What are the campaign's goals?"),
      fullName(),
      email(),
      company(undefined, { required: true, half: true }),
      jobTitle(undefined, { half: true }),
    ],
    submit: "Get the media kit",
    end: ["The media kit is on its way", "An ad sales manager will follow up with open dates within one business day."],
  }),

  // Government
  tpl("government.business-contact", "government", "Business contact", ["lead", "request"], "Route business questions on permits, sites and incentives.", {
    cats: "contact",
    teams: "operations",
    added: "2026-11-03",
    intro: "Our business team helps with opening, growing or moving a business here.",
    fields: [
      company("Business name", { required: true }),
      one("Your business is", ["Planning to open", "Already open here", "Thinking of moving here"], { required: true, save: "business_stage" }),
      drop("What can we help with?", ["Permits and licenses", "Zoning", "Finding a location", "Grants and incentives", "Hiring and training", "Selling to the city", "Something else"], { required: true, save: "topic" }),
      long("Your question", { required: true }),
      one("Best way to reach you", CONTACT_PREF, { save: "contact_pref" }),
      fullName(),
      email("Email"),
      phone(),
    ],
    submit: "Send my message",
    end: ["Thanks, we got your message", "A business liaison will reply within two business days."],
  }),

  // Retail
  tpl("retail.vip-list", "retail", "VIP list sign-up", ["lead"], "Grow a store mailing list with birthdays and favorite departments.", {
    cats: "newsletter",
    teams: "marketing",
    added: "2026-11-03",
    mode: "screens",
    intro: "Hear first about new arrivals, sales and in-store events.",
    fields: [
      drop("Birthday month", MONTHS, { save: "birthday_month" }),
      many("What do you shop for?", ["Women's", "Men's", "Kids", "Home", "Gifts", "Accessories"], { save: "interests" }),
      text("Which store do you visit most?"),
      yesno("Would you like texts about sales and events?"),
      phone("Mobile number", { show: when("Would you like texts about sales and events?", "is", true) }),
      fullName(),
      email("Email"),
    ],
    submit: "Join",
    end: ["Welcome to the list", "Look out for our next email with what's new in store."],
  }),

  // Pets
  tpl("pets.puppy-waitlist", "pets", "Puppy waitlist", ["lead", "application"], "Take waitlist requests for upcoming litters in order.", {
    cats: "waitlist",
    teams: "founders",
    added: "2026-11-03",
    pages: [
      {
        title: "Your home",
        fields: [
          one("Do you prefer a male or female puppy?", ["Male", "Female", "No preference"]),
          one("Your home", ["House with a fenced yard", "House without a fence", "Apartment or condo", "Farm or acreage"], { required: true }),
          yesno("Do you have other pets?"),
          text("Which pets?", { show: when("Do you have other pets?", "is", true) }),
          yesno("Are there children at home?"),
          one("When would you like to bring a puppy home?", ["The next litter", "Within 6 months", "Within a year", "Flexible"], { save: "timeline" }),
          long("Tell us about your experience with dogs"),
        ],
      },
      {
        title: "Your details",
        fields: [
          fullName(),
          email("Email"),
          phone(),
        ],
      },
    ],
    submit: "Join the waitlist",
    end: ["You're on the waitlist", "We'll contact you when the next litter arrives, in the order people joined."],
  }),

  // Sports
  tpl("sports.club-sponsorship", "sports", "Club sponsorship inquiry", ["lead", "request"], "Bring in local sponsors for jerseys, signs and events.", {
    cats: "partner sponsorship",
    teams: "founders marketing",
    added: "2026-11-03",
    fields: [
      company("Business name", { required: true, half: true }),
      website(undefined, { half: true }),
      phone(),
      one("What kind of sponsorship?", ["Jersey sponsor", "Field or arena sign", "Event sponsor", "Team sponsor", "Not sure yet"], { required: true, save: "sponsor_level" }),
      one("Budget for the season", ["Under $500", "$500–$2,000", "$2,000–$5,000", "Over $5,000"], { save: "budget" }),
      many("What would you like in return?", ["Logo on jerseys", "Signs at games", "Social media posts", "A table at events", "Tickets or passes"]),
      long("Anything else?"),
      fullName(),
      email(),
    ],
    submit: "Send inquiry",
    end: ["Thanks for supporting the club", "Our sponsorship lead will send the sponsor pack and next steps within a week."],
  }),

  // Faith
  tpl("faith.contact-us", "faith", "Contact us", ["lead"], "One tap for what you need, and a note.", {
    cats: "contact", teams: "volunteers operations", added: "2026-11-03", kind: "tap",
    parts: [
      ["How we can help",
        one("How can we help?", ["Visiting a service", "Prayer", "A wedding or baptism", "Care for someone", "Something else"], { required: true }), long("Tell us a little more"),
      ],
      ["You", one("How should we reach you?", ["Call", "Text", "Email"]), fullName(), email("Email"), phone()],
    ],
    submit: "Send my message", end: THANKS("within two days"),
  }),

  // Food
  tpl("food.wholesale-inquiry", "food", "Wholesale inquiry", ["lead", "request"], "Qualify cafes and shops that want to stock your baked goods.", {
    cats: "quote lead-generation",
    teams: "sales",
    subs: "bakeries",
    added: "2026-11-03",
    pages: [
      {
        title: "Your order",
        fields: [
          one("Type of business", ["Cafe", "Restaurant", "Grocery or market", "Hotel", "Office", "Distributor", "Other"], { required: true, save: "business_type" }),
          many("Products you're interested in", ["Bread", "Pastries", "Cakes", "Cookies", "Gluten-free items", "Seasonal items"], { required: true, save: "products" }),
          one("How often would you order?", ["Daily", "A few times a week", "Weekly", "Every two weeks"], { save: "order_frequency" }),
          money("Expected spend per week", { min: 0 }),
          yesno("Do you need delivery?"),
          address("Delivery address", { show: when("Do you need delivery?", "is", true) }),
          long("Anything else?"),
        ],
      },
      {
        title: "About you",
        fields: [
          fullName(),
          email(),
          company("Business name", { required: true, half: true }),
          phone(undefined, { half: true }),
        ],
      },
    ],
    submit: "Send inquiry",
    end: ["Thanks for your interest", "We'll send our wholesale price list and order minimums within two business days."],
  }),
];
