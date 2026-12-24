// Wave 1, leads: contact, demo, quote, consultation, qualification, waitlist, referral, partner, download, newsletter
// and estimate forms across industries. Every one is a lead form: a name and a required email.
import { fullName, email, phone, company, website, jobTitle, address, text, long, num, money, email2, one, many, drop, rank, yesno, matrix, stars, scale, date, range, files, statement, DAYS, times, slider, between, when, TIMELINE, HEARD, CONTACT_PREF, go, tpl } from "./build.ts";

const INDUSTRY = ["Software", "Professional services", "Healthcare", "Finance", "Retail and ecommerce", "Manufacturing", "Education", "Nonprofit", "Other"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export const WAVE1_LEADS = [
  // General
  tpl("general.email-digest", "general", "Email digest sign-up", ["lead"], "A newsletter sign-up that asks for each reader's role, topics and preferred frequency.", {
    cats: "newsletter lead-generation",
    teams: "marketing",
    added: "2026-11-03",
    mode: "screens",
    intro: "Short, useful articles delivered to your inbox.",
    fields: [
      one("What best describes your role?", ["Owner or founder", "Manager", "Team member", "Student", "Other"], { save: "persona" }),
      many("Which topics interest you?", ["Industry news", "How-to guides", "Tools and templates", "Customer stories", "Events"], { required: true, save: "interests" }),
      one("How often would you like to hear from us?", ["Every week", "Every two weeks", "Once a month"], { required: true, save: "email_frequency" }),
      fullName(),
      email("Email"),
    ],
    submit: "Subscribe",
    end: ["Your subscription is confirmed", "Your first issue will arrive soon."],
  }),
  tpl("general.report-download", "general", "Report download", ["lead"], "Collect three details about each reader, then send the report by email.", {
    cats: "content-download lead-generation", teams: "marketing", added: "2026-11-03", kind: "tap",
    parts: [
      ["About you",
        one("Which best describes your role?", ["Team leader", "Individual contributor", "Advisor or consultant", "Student"], { required: true }),
        one("Company size", ["1 to 10", "11 to 50", "51 to 500", "Over 500"]),
      ],
      ["Your copy", one("How do you plan to use the report?", ["Planning", "Presentation", "Purchase decision", "General interest"]), fullName(), email("Email")],
    ],
    submit: "Request report", end: ["Your report is on its way", "Please check your inbox for the download link."],
  }),

  // SaaS
  tpl("saas.enterprise-demo", "saas", "Enterprise demo request", ["lead", "booking"], "Learn the team size, security needs and timing of large accounts before a demo.", {
    cats: "demo-request qualify",
    teams: "sales",
    added: "2026-11-03",
    version: 2,
    intro: "Tell us about your planned rollout and we will tailor the demo to it.",
    resume: true,
    pages: [
      {
        title: "Your team",
        fields: [
          num("How many people will use the product?", { key: "how_many_people_will_use", required: true, min: 1, save: "seats" }),
          statement("Teams of 10 or fewer usually get started fastest on our self-serve plans. Submit this form and we will email you instructions.", {
            show: when("How many people will use the product?", "lte", 10),
          }),
          many("Which teams will use the product?", ["Sales", "Marketing", "Support", "Operations", "Engineering", "Finance", "HR"]),
          one("Where are your users?", ["In one country", "In a few countries", "Worldwide"]),
        ],
        jumps: [go("How many people will use the product?", "lte", 10, "About you")],
      },
      {
        title: "Your needs",
        fields: [
          long("What problem are you trying to solve?", { required: true }),
          drop("What do you currently use?", ["Spreadsheets", "An in-house tool", "Another vendor", "No current solution"], { key: "what_do_you_use_today", save: "current_tool" }),
          text("Which vendor do you currently use?", { show: when("What do you currently use?", "is", "Another vendor") }),
          many("What matters most to you in a solution?", ["Ease of use", "Integrations", "Reporting", "Automation", "Support", "Price"]),
        ],
      },
      {
        title: "Security and purchasing",
        fields: [
          many("Which requirements do you have?", ["Single sign-on", "User roles and permissions", "Audit logs", "Regional data storage", "Custom contract", "Dedicated support contact"], { save: "requirements" }),
          yesno("Will you send a security questionnaire?"),
          one("When do you plan to decide?", TIMELINE, { required: true, save: "timeline" }),
          many("Who else is involved in the decision?", ["IT or security", "Finance", "Legal", "Procurement", "Executive sponsor"]),
          one("Has a budget been approved for this project?", ["Yes, it is approved", "It is being planned", "Not yet"]),
        ],
      },
      {
        title: "Demo details",
        fields: [
          long("What would you like the demo to cover?"),
          many("Who will join the demo?", ["Only me", "My manager", "Team leads", "IT or security", "Executive"]),
          one("How much time would you like for the meeting?", ["30 minutes", "45 minutes", "60 minutes"]),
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
    submit: "Request demo",
    end: { title: "Your demo request has been received", text: "A solutions specialist will contact you within one business day to arrange a meeting." },
  }),
  tpl("saas.quick-demo", "saas", "Quick demo request", ["lead", "booking"], "Let prospects choose convenient times for a 15-minute product demo.", {
    cats: "demo-request lead-generation", teams: "sales marketing", added: "2026-11-03",
    parts: [
      ["The time", times("Which times suit you for a 15-minute demo?", DAYS, ["9:30", "11:30", "2:30", "4:30"], { required: true })],
      ["The demo",
        many("What would you like to see?", ["Core features", "Reports", "Integrations", "Admin tools"]), one("Who will join the demo?", ["Only me", "A few team members", "The entire team"]),
        fullName(), email(), company(),
      ],
    ],
    submit: "Request demo", end: { title: "Your demo request has been received", text: "We will contact you within one business day to arrange a 15-minute demo tailored to your selections." },
  }),
  tpl("saas.partner-program", "saas", "Partner program application", ["lead", "application"], "Collect partner applications with each company's services, regions and clients.", {
    cats: "partner referral", teams: "sales founders", added: "2026-11-03", comes: "multi",
    parts: [
      ["Partnership activities",
        matrix("Which of these activities could you offer?", ["Refer customers", "Resell licenses", "Onboard new customers", "Build integrations"], ["Yes", "Later", "No"], { required: true }),
        slider("Estimated new customers per year", 0, 100),
      ],
      ["Your company",
        text("In which regions do you operate?", { placeholder: "Countries or states" }), long("Please describe your clients", { required: true }), company("Company", { required: true }),
        website(), fullName(), email(),
      ],
    ],
    submit: "Submit application",
    end: { title: "Your application has been received", text: "Our partner team will reply within one week." },
  }),
  tpl("saas.early-access", "saas", "Early access waitlist", ["lead", "registration"], "Learn how much a problem affects people and which tool they use while they wait.", {
    cats: "waitlist signup", teams: "product marketing founders", added: "2026-11-03",
    parts: [
      ["The problem",
        scale("How much does this problem affect your work?", "Slightly", "Constantly", { required: true }), stars("How well does your current tool address it?", { required: true }),
        text("Current tool"),
      ],
      ["Your information", yesno("May we contact you for a 20-minute call?"), fullName(), email(), company()],
    ],
    submit: "Join the waitlist", end: ["You have joined the waitlist", "We invite people in small groups and will email you when your access is ready."],
  }),

  // Agencies
  tpl("agency.growth-call", "agency", "Growth strategy call", ["lead", "booking"], "Learn each prospect's budget and goals before a free strategy call.", {
    cats: "consultation qualify",
    teams: "sales founders",
    added: "2026-11-03",
    intro: "Request a free 30-minute call to review what is working and what to try next.",
    fields: [
      one("Main goal", ["More leads", "More online sales", "Lower cost per lead", "Enter a new market", "Launch a product"], { required: true, save: "goal" }),
      one("Monthly marketing budget", ["Under $2,000", "$2,000–$5,000", "$5,000–$15,000", "$15,000–$50,000", "Over $50,000"], { required: true, save: "budget" }),
      many("Channels you currently use", ["Search ads", "Social ads", "SEO", "Email", "Events", "None yet"], { key: "channels_you_use_now" }),
      one("Who currently manages your marketing?", ["The owner", "An in-house team", "Another agency", "Freelancers", "Not yet assigned"], { save: "marketing_owner" }),
      one("When would you like to start?", TIMELINE, { key: "when_do_you_want_to", save: "timeline" }),
      fullName(),
      email(),
      company(undefined, { required: true, half: true }),
      website(undefined, { half: true }),
    ],
    submit: "Request strategy call",
    end: { title: "Your call request has been received", text: "We will contact you within one business day to schedule your strategy call." },
  }),
  tpl("agency.referral-partner", "agency", "Referral partner sign-up", ["lead", "application"], "Register freelancers and advisors who would like to refer clients to you.", {
    cats: "referral partner",
    teams: "sales marketing",
    added: "2026-11-03",
    fields: [
      company("Business name", { half: true }),
      website(undefined, { half: true }),
      one("What is your profession?", ["Web developer", "Designer", "Consultant", "Accountant or advisor", "Another agency", "Other"], { required: true, save: "partner_type" }),
      one("How often do you meet businesses that need marketing help?", ["Every week", "Every month", "A few times a year"], { save: "referral_volume" }),
      one("How would you like to be rewarded for referrals?", ["Referral fee", "Credit on our services", "Referrals back to you", "No reward needed"], { save: "referral_reward" }),
      long("Please describe the clients you work with", { key: "tell_us_about_the_clients" }),
      fullName(),
      email(),
    ],
    submit: "Register as a partner",
    end: ["Thank you for registering", "We will email your referral link and partner terms within two business days."],
  }),

  // Consulting
  tpl("consulting.client-referral", "consulting", "Client referral", ["lead"], "Let clients introduce a colleague who may benefit from your services.", {
    cats: "referral lead-generation",
    teams: "sales founders",
    added: "2026-11-03",
    pages: [
      {
        title: "Referral details",
        fields: [
          text("Name of the person you are referring", { required: true }),
          email2("Email of the person you are referring", { required: true }),
          text("Company and role of the person"),
          one("In which areas could we help them?", ["Strategy", "Operations", "Finance", "Growth", "Leadership", "Not sure"]),
          yesno("Are they aware that we will contact them?", { required: true }),
          long("Is there anything we should know before we contact them?"),
        ],
      },
      { title: "About you", fields: [fullName("Your name"), email("Your email"), company("Your company")] },
    ],
    submit: "Submit referral",
    end: ["Thank you for the introduction", "We will contact them within two business days and keep you informed."],
  }),
  tpl("consulting.benchmark-report", "consulting", "Benchmark report download", ["lead"], "Collect company figures and send a report showing how each business compares.", {
    cats: "content-download lead-generation", teams: "marketing sales", added: "2026-11-03",
    parts: [
      ["Your numbers",
        slider("Annual revenue ($ thousands)", 100, 50000, { required: true, step: 100 }), slider("Number of employees", 1, 1000, { required: true }),
        rank("What would you like to improve?", ["Margins", "Sales", "Hiring", "Operational speed"]),
      ],
      ["Your copy", drop("Your industry", ["Services", "Retail", "Software", "Manufacturing", "Other"], { required: true }), fullName(), email(), company()],
    ],
    submit: "Request report", end: ["Your report is on its way", "If you requested a walkthrough, we will email you to schedule it."],
  }),

  // IT services
  tpl("it.managed-it-quote", "it", "Managed IT quote", ["lead", "request"], "Give prospects a monthly managed IT estimate, then arrange a call to confirm it.", {
    cats: "quote estimate calculator",
    teams: "sales it",
    added: "2026-11-03",
    intro: "Receive a monthly estimate in under two minutes.",
    fields: [
      num("How many employees use a computer?", { required: true, min: 1, key: "users", save: "users" }),
      one("Support plan", ["Help desk only", "Help desk and security", "Full IT department"], { required: true, key: "plan", points: [90, 130, 175], save: "it_plan" }),
      many("Add-ons for each user", ["Backup for every computer", "Phishing training", "After-hours support"], { key: "addons", points: [10, 5, 20] }),
      num("How many servers do you have?", { min: 0, key: "servers" }),
      { kind: "calc", label: "Estimated monthly cost", key: "total", formula: "{users} * ({plan} + ifempty({addons}, 0)) + ifempty({servers}, 0) * 150", format: "money", currency: "USD" },
      fullName(),
      email(),
      company(undefined, { required: true, half: true }),
      phone(undefined, { half: true }),
    ],
    submit: "Request quote",
    end: { title: "Your estimate has been saved", text: "We will contact you within one business day to arrange a short call and confirm the price for your setup." },
  }),

  // Coaching
  tpl("coaching.discovery-call", "coaching", "Coaching discovery call", ["lead", "booking"], "Learn each prospect's goals and budget before a free introductory call.", {
    cats: "consultation qualify",
    teams: "founders sales",
    added: "2026-11-03",
    intro: "Request a free 30-minute call to find out whether we are a good fit.",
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
    submit: "Request discovery call",
    end: { title: "Your call request has been received", text: "We will contact you within one business day to schedule your discovery call." },
  }),
  tpl("coaching.program-waitlist", "coaching", "Group program waitlist", ["lead", "registration"], "Collect waitlist sign-ups and the group session times each person can attend.", {
    cats: "waitlist", teams: "founders marketing", added: "2026-11-03",
    parts: [
      ["The sessions",
        times("Which group sessions could you attend?", ["Mon", "Tue", "Wed", "Thu"], ["Noon", "6 pm", "8 pm"], { required: true }),
        one("How would you describe your current situation?", ["Getting started", "Facing a challenge", "Making progress"]),
      ],
      ["Your information", text("What is one thing you would like to change?"), fullName(), email("Email")],
    ],
    submit: "Join the waitlist", end: ["You have joined the waitlist", "We will email you as soon as enrollment opens for the next group."],
  }),

  // Creative
  tpl("creative.photography-inquiry", "creative", "Photography inquiry", ["lead", "request"], "Collect the date, type of shoot and budget before you prepare a quote.", {
    cats: "contact quote",
    teams: "sales founders",
    subs: "photography",
    added: "2026-11-03",
    pages: [
      {
        title: "Shoot details",
        fields: [
          one("Type of shoot", ["Wedding", "Engagement", "Family or portraits", "Headshots", "Event", "Product or brand", "Other"], { required: true, save: "service_type" }),
          date("Date of the shoot"),
          text("Location"),
          one("How much coverage do you need?", ["1 hour", "2 to 3 hours", "Half day", "Full day", "Not sure"], { save: "coverage" }),
          one("Budget", ["Under $500", "$500–$1,500", "$1,500–$3,000", "$3,000–$6,000", "Over $6,000"], { save: "budget" }),
          long("Please tell us about your plans"),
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
    end: ["Your inquiry has been received", "We will check the date and reply with availability and pricing within one business day."],
  }),
  tpl("creative.video-quote", "creative", "Video production quote", ["lead", "request"], "Give prospects a starting price for a video, then arrange a scoping call.", {
    cats: "quote estimate calculator",
    teams: "sales",
    subs: "video",
    added: "2026-11-03",
    pages: [
      {
        title: "Your video",
        fields: [
          one("Type of video", ["Brand film", "Product video", "Customer story", "Event recap", "Social clips", "Training video"], { required: true, save: "service_type" }),
          one("Length of the finished video", ["Under 1 minute", "1 to 3 minutes", "3 to 5 minutes", "Over 5 minutes"], { required: true, key: "length", points: [1500, 3000, 4500, 6500] }),
          num("Number of filming days", { required: true, min: 0, max: 10, key: "days" }),
          many("Additional services", ["Script writing", "Drone footage", "Motion graphics", "Professional voiceover", "Subtitles in other languages"], { key: "extras", points: [800, 600, 1200, 400, 300] }),
          date("When do you need the video?"),
          { kind: "calc", label: "Starting estimate", key: "estimate", formula: "{length} + {days} * 2000 + ifempty({extras}, 0)", format: "money", currency: "USD" },
        ],
      },
      { title: "About you", fields: [fullName(), email(), company(undefined, { half: true }), phone(undefined, { half: true }), long("Is there anything else we should know?")] },
    ],
    submit: "Request quote",
    end: { title: "Your quote request has been received", text: "We will contact you within one business day to arrange a scoping call and prepare a firm quote." },
  }),

  // Architecture
  tpl("architecture.project-consultation", "architecture", "New project consultation", ["lead", "booking"], "Collect the size, budget and priorities of a new project before a consultation.", {
    cats: "consultation lead-generation", teams: "sales founders", added: "2026-11-03", comes: "multi",
    parts: [
      ["Project details",
        one("What type of project are you planning?", ["New home", "Extension", "Remodel", "Office or shop"], { required: true }),
        slider("Size (square feet)", 200, 10000, { required: true, step: 100 }), between("Construction budget ($ thousands)", 50, 3000, { step: 50 }),
      ],
      ["Your priorities", rank("What matters most to you?", ["Natural light", "Space for gatherings", "Energy efficiency", "Quiet spaces", "Views"]), files("Photos or plans")],
      ["Your details", address("Site address"), fullName(), email("Email"), phone()],
    ],
    submit: "Request consultation", end: { title: "Your consultation request has been received", text: "We will contact you within one business day to schedule a first meeting with one of our architects." },
  }),
  tpl("architecture.fee-estimate", "architecture", "Design fee estimate", ["lead", "request"], "Give prospects an approximate design fee based on budget, services and complexity.", {
    cats: "estimate calculator",
    teams: "sales",
    added: "2026-11-03",
    intro: "This is an approximate guide to our fees. We will confirm the price after a short call.",
    fields: [
      one("Project type", ["New home", "Addition", "Renovation", "Small commercial"], { required: true, save: "project_type" }),
      money("Estimated construction budget", { required: true, min: 0, key: "budget", save: "construction_budget" }),
      one("Services you need", ["Concept design only", "Design and permit drawings", "Full service with construction oversight"], { required: true, key: "service", points: [5, 9, 13] }),
      one("How complex is the design?", ["Straightforward", "Custom details", "Complex or historic site"], { required: true, key: "complexity", points: [100, 115, 130] }),
      { kind: "calc", label: "Estimated design fee", key: "fee", formula: "round({budget} * {service} / 100 * {complexity} / 100)", format: "money", currency: "USD" },
      fullName(),
      email("Email"),
      phone(),
      long("Is there anything else we should know?", { key: "anything_we_should_know" }),
    ],
    submit: "Request estimate",
    end: { title: "Your estimate has been saved", text: "We will contact you within one business day to arrange a short call and confirm the scope and fee." },
  }),
  tpl("architecture.planning-guide", "architecture", "Home design guide download", ["lead"], "Offer a planning guide to people thinking about building.", {
    cats: "content-download lead-generation",
    teams: "marketing",
    added: "2026-11-03",
    intro: "Our guide to planning a new home or renovation, from first sketch to move-in.",
    fields: [
      one("What are you planning?", ["A new home", "An addition", "A renovation", "Exploring ideas"], { required: true, save: "project_type" }),
      one("When do you hope to start?", ["This year", "Next year", "In 2 or more years", "Not sure"], { save: "timeline" }),
      yesno("Do you already own the land or home?"),
      text("City or town"),
      fullName(),
      email("Email"),
    ],
    submit: "Request guide",
    end: ["Your guide is on its way", "Please check your inbox in the next few minutes."],
  }),

  // Security
  tpl("security.system-quote", "security", "Security system quote", ["lead", "request"], "Learn which alarms, cameras and monitoring a home or business needs before you quote.", {
    cats: "quote lead-generation",
    teams: "sales",
    added: "2026-11-03",
    pages: [
      {
        title: "Your requirements",
        fields: [
          one("Property type", ["House", "Apartment or condo", "Office", "Store", "Warehouse", "Other"], { required: true, save: "property_type" }),
          many("Which products are you interested in?", ["Alarm and sensors", "Cameras", "Video doorbell", "Smart locks", "Smoke and fire alarms", "Key card entry"], { required: true, save: "services" }),
          num("How many exterior doors does the property have?", { min: 0 }),
          one("Would you like 24/7 monitoring?", ["Yes", "No", "Not sure"], { save: "monitoring" }),
        ],
      },
      {
        title: "Your property",
        fields: [
          yesno("Do you currently have a security system?", { key: "do_you_have_a_system" }),
          text("Current provider", { show: when("Do you currently have a security system?", "is", true) }),
          address("Property address"),
          one("When would you like the system installed?", TIMELINE, { save: "timeline" }),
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
    submit: "Request quote",
    end: ["Your quote request has been received", "We will send you a quote within one business day."],
  }),
  tpl("security.guard-services", "security", "Guard services inquiry", ["lead", "request"], "Collect the site, hours and number of guards needed for each security request.", {
    cats: "quote qualify",
    teams: "sales operations",
    added: "2026-11-03",
    pages: [
      {
        title: "Coverage details",
        fields: [
          one("Type of site", ["Office building", "Construction site", "Retail store", "Warehouse", "Event", "Residential community", "Other"], { required: true, save: "site_type" }),
          one("Do you need armed or unarmed guards?", ["Unarmed", "Armed", "Not sure"], { save: "guard_type" }),
          num("Number of guards needed at one time", { required: true, min: 1, save: "guards" }),
          many("When do you need coverage?", ["Weekdays, daytime", "Weekdays, nighttime", "Weekends", "Around the clock"], { required: true }),
          one("How long will you need coverage?", ["Ongoing", "One event", "A few weeks or months"], { save: "contract_length" }),
          date("Start date"),
          long("Is there anything else we should know?"),
        ],
      },
      { title: "About you", fields: [fullName(), email(), company(undefined, { required: true, half: true }), phone(undefined, { half: true })] },
    ],
    submit: "Send inquiry",
    end: { title: "Your inquiry has been received", text: "We will contact you within one business day to arrange a site walk with our account manager." },
  }),
  tpl("security.camera-demo", "security", "Camera system demo", ["lead", "booking"], "Let prospects request an on-site or online demo of video surveillance.", {
    cats: "demo-request consultation",
    teams: "sales",
    added: "2026-11-03",
    fields: [
      one("Type of site", ["Office", "Retail store", "Warehouse", "School", "Apartment building", "Other"], { required: true, save: "site_type" }),
      num("Approximately how many cameras do you need?", { min: 1, save: "camera_count" }),
      many("Which features matter most to you?", ["Clear night-time video", "Phone alerts", "License plate capture", "Long video storage", "Door access integration"], { key: "what_matters_most" }),
      one("Where would you like the demo?", ["At my site", "Online", "At your showroom"], { key: "where_should_we_show_it", required: true }),
      address("Site address", { show: when("Where would you like the demo?", "is", "At my site") }),
      fullName(),
      email(),
      company(undefined, { half: true }),
      phone(undefined, { half: true }),
    ],
    submit: "Request demo",
    end: { title: "Your demo request has been received", text: "We will contact you within one business day to schedule your demo." },
  }),

  // Agriculture
  tpl("agriculture.equipment-demo", "agriculture", "Equipment demo request", ["lead", "booking"], "Let growers request an equipment demo and share acreage and trade-in details.", {
    cats: "demo-request lead-generation",
    teams: "sales",
    added: "2026-11-03",
    pages: [
      {
        title: "Demo details",
        fields: [
          one("Which equipment would you like to see?", ["Tractor", "Combine", "Sprayer", "Planter", "Hay and forage", "Guidance and GPS", "Utility vehicle"], { required: true, save: "equipment_type" }),
          num("Number of acres farmed", { min: 0, save: "acres" }),
          many("What do you grow or raise?", ["Corn", "Soybeans", "Wheat", "Hay", "Vegetables", "Beef cattle", "Dairy", "Other"]),
          one("Where would you like the demo?", ["On my farm", "At the dealership", "At a field day"], { required: true }),
          yesno("Do you have equipment to trade in?"),
          text("Trade-in make, model and year", { show: when("Do you have equipment to trade in?", "is", true) }),
          one("When do you plan to purchase?", ["Before this season", "Within a year", "Comparing options"], { save: "timeline" }),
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
    submit: "Request demo",
    end: { title: "Your demo request has been received", text: "We will call you to arrange a day and place for your demo." },
  }),
  tpl("agriculture.market-report", "agriculture", "Market report sign-up", ["lead"], "Let growers subscribe to grain and livestock market reports.", {
    cats: "newsletter",
    teams: "marketing",
    added: "2026-11-03",
    mode: "screens",
    fields: [
      one("Type of operation", ["Grain", "Livestock", "Mixed", "Agribusiness", "Other"], { save: "operation_type" }),
      many("Which markets are you interested in?", ["Corn", "Soybeans", "Wheat", "Cattle", "Hogs", "Dairy", "Fertilizer and inputs"], { required: true, save: "interests" }),
      one("How would you like to receive the report?", ["Daily email", "Weekly email", "Weekly email and text alerts"], { key: "how_would_you_like_it", required: true, save: "email_frequency" }),
      phone("Mobile number for text alerts", { show: when("How would you like to receive the report?", "is", "Weekly email and text alerts") }),
      fullName(),
      email("Email"),
    ],
    submit: "Subscribe",
    end: ["Your subscription is confirmed", "Your first market report will arrive with the next issue."],
  }),

  // Media
  tpl("media.advertising-inquiry", "media", "Advertising inquiry", ["lead", "request"], "Send the media kit and learn each advertiser's plans.", {
    cats: "contact content-download",
    teams: "sales",
    added: "2026-11-03",
    intro: "Tell us about your campaign and we will send our media kit with current rates.",
    fields: [
      one("What type of organization do you represent?", ["Brand", "Agency", "Local business", "Nonprofit"], { save: "advertiser_type" }),
      many("Where would you like to advertise?", ["Website", "Newsletter", "Podcast", "Print", "Events", "Sponsored articles"], { required: true, save: "ad_channels" }),
      one("Campaign budget", ["Under $2,500", "$2,500–$10,000", "$10,000–$50,000", "Over $50,000"], { save: "budget" }),
      range("Campaign dates"),
      long("What are the goals of your campaign?", { key: "what_are_the_campaigns_goals" }),
      fullName(),
      email(),
      company(undefined, { required: true, half: true }),
      jobTitle(undefined, { half: true }),
    ],
    submit: "Request media kit",
    end: ["The media kit is on its way", "An advertising sales manager will contact you with available dates within one business day."],
  }),

  // Government
  tpl("government.business-contact", "government", "Business contact", ["lead", "request"], "Direct business questions about permits, sites and incentives to the right team.", {
    cats: "contact",
    teams: "operations",
    added: "2026-11-03",
    intro: "Our business team helps with opening, growing or moving a business here.",
    fields: [
      company("Business name", { required: true }),
      one("What is the current status of your business?", ["Planning to open", "Already operating here", "Considering relocating here"], { required: true, save: "business_stage" }),
      drop("How can we help you?", ["Permits and licenses", "Zoning", "Finding a location", "Grants and incentives", "Hiring and training", "Selling to the city", "Other"], { key: "what_can_we_help_with", required: true, save: "topic" }),
      long("Your question", { required: true }),
      one("Preferred contact method", CONTACT_PREF, { save: "contact_pref" }),
      fullName(),
      email("Email"),
      phone(),
    ],
    submit: "Send message",
    end: ["Your message has been received", "A business liaison will reply within two business days."],
  }),

  // Retail
  tpl("retail.vip-list", "retail", "VIP list sign-up", ["lead"], "Grow a store mailing list with birthdays and favorite departments.", {
    cats: "newsletter",
    teams: "marketing",
    added: "2026-11-03",
    mode: "screens",
    intro: "Be the first to hear about new arrivals, sales and in-store events.",
    fields: [
      drop("Birthday month", MONTHS, { save: "birthday_month" }),
      many("Which departments interest you?", ["Women's", "Men's", "Kids", "Home", "Gifts", "Accessories"], { save: "interests" }),
      text("Which store do you visit most?"),
      yesno("Would you like to receive texts about sales and events?", { key: "would_you_like_texts_about" }),
      phone("Mobile number", { show: when("Would you like to receive texts about sales and events?", "is", true) }),
      fullName(),
      email("Email"),
    ],
    submit: "Join the list",
    end: ["Welcome to the list", "Our next email will share what is new in store."],
  }),

  // Pets
  tpl("pets.puppy-waitlist", "pets", "Puppy waitlist", ["lead", "application"], "Collect waitlist requests for upcoming litters in the order they arrive.", {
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
          text("What other pets do you have?", { show: when("Do you have other pets?", "is", true) }),
          yesno("Are there children at home?"),
          one("When would you like to bring a puppy home?", ["The next litter", "Within 6 months", "Within a year", "Flexible"], { save: "timeline" }),
          long("Please describe your experience with dogs"),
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
    end: ["You have joined the waitlist", "We will contact you when the next litter arrives, in the order people joined."],
  }),

  // Sports
  tpl("sports.club-sponsorship", "sports", "Club sponsorship inquiry", ["lead", "request"], "Collect inquiries from local businesses interested in sponsoring your club.", {
    cats: "partner sponsorship",
    teams: "founders marketing",
    added: "2026-11-03",
    fields: [
      company("Business name", { required: true, half: true }),
      website(undefined, { half: true }),
      phone(),
      one("Which type of sponsorship interests you?", ["Jersey sponsor", "Field or arena sign", "Event sponsor", "Team sponsor", "Not sure yet"], { key: "what_kind_of_sponsorship", required: true, save: "sponsor_level" }),
      one("Budget for the season", ["Under $500", "$500–$2,000", "$2,000–$5,000", "Over $5,000"], { save: "budget" }),
      many("What would you like in return?", ["Logo on jerseys", "Signs at games", "Social media posts", "Table at events", "Tickets or passes"]),
      long("Additional comments"),
      fullName(),
      email(),
    ],
    submit: "Send inquiry",
    end: ["Thank you for supporting the club", "Our sponsorship lead will send the sponsor pack and next steps within one week."],
  }),

  // Faith
  tpl("faith.contact-us", "faith", "Contact us", ["lead"], "Let people choose the kind of help they need and leave a short message.", {
    cats: "contact", teams: "volunteers operations", added: "2026-11-03", kind: "tap",
    parts: [
      ["Assistance needed",
        one("How can we help?", ["Attending a service", "Prayer request", "Wedding or baptism", "Pastoral care", "Other"], { required: true }), long("Please tell us a little more"),
      ],
      ["Your information", one("How would you like us to contact you?", ["Phone call", "Text message", "Email"]), fullName(), email("Email"), phone()],
    ],
    submit: "Send message", end: ["Your message has been received", "We will reply within two days."],
  }),

  // Food
  tpl("food.wholesale-inquiry", "food", "Wholesale inquiry", ["lead", "request"], "Collect order details from cafes and shops that would like to stock your baked goods.", {
    cats: "quote lead-generation",
    teams: "sales",
    subs: "bakeries",
    added: "2026-11-03",
    pages: [
      {
        title: "Your order",
        fields: [
          one("Type of business", ["Cafe", "Restaurant", "Grocery or market", "Hotel", "Office", "Distributor", "Other"], { required: true, save: "business_type" }),
          many("Which products are you interested in?", ["Bread", "Pastries", "Cakes", "Cookies", "Gluten-free items", "Seasonal items"], { required: true, save: "products" }),
          one("How often would you like to order?", ["Daily", "A few times a week", "Weekly", "Every two weeks"], { save: "order_frequency" }),
          money("Estimated weekly order value", { min: 0 }),
          yesno("Do you need delivery?"),
          address("Delivery address", { show: when("Do you need delivery?", "is", true) }),
          long("Additional comments"),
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
    end: ["Thank you for your interest", "We will send our wholesale price list and order minimums within two business days."],
  }),
];
