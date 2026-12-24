// Wave 3, plain multi-page forms (docs/template-wave3-plan.md Part 3): 3 to 6 titled pages, no welcome screen or
// photo, opening on page 1 with a progress bar. Leads, Booking, Orders, Apply and Events.
import type { FormTemplate } from "../types.ts";
import { fullName, email, phone, company, website, jobTitle, address, text, long, num, money, url, email2, one, many, yesno, agree, matrix, date, time, range, file, files, sign, products, WEEK, times, slider, when, TEAM_SIZE, TIMELINE, BUDGET, HEARD, CONTACT_PREF, DAYPART, go, tpl } from "./build.ts";
import { calc } from "./calcKit.ts";

const ADDED = "2026-11-08";

export const WAVE3_MULTIPAGE_A: FormTemplate[] = [
  // Leads and sales
  tpl("general.contact-with-routing", "general", "Full contact form with routing", ["lead", "request"], "Sales, support and billing questions each get their own page.", {
    cats: "contact lead-generation",
    teams: "sales support",
    added: ADDED,
    resume: true,
    pages: [
      {
        title: "Your question",
        fields: [one("What is it about?", ["Sales", "Support", "Billing"], { required: true, key: "topic", save: "contact_topic" })],
        jumps: [go("topic", "is", "Support", "Support"), go("topic", "is", "Billing", "Billing")],
      },
      { title: "Sales", fields: [one("Team size", TEAM_SIZE), one("Timeline", TIMELINE), long("What are you looking for?")], skip: go("topic", "is", "Sales", "Message") },
      { title: "Support", fields: [text("Product or plan"), one("How urgent is it?", ["It can wait", "It's slowing us down", "We're stuck"], { required: true }), files("Screenshots")], skip: go("topic", "is", "Support", "Message") },
      { title: "Billing", fields: [text("Invoice number"), one("What's the issue?", ["Wrong amount", "Card problem", "Need a receipt", "Other"], { required: true })] },
      { title: "Message", fields: [long("Your message", { required: true }), one("Best way to reach you", CONTACT_PREF)] },
      { title: "About you", fields: [fullName(), email(), phone(), company()] },
    ],
    submit: "Send my message",
    end: ["Thanks, we got it", "The right person will reply within one business day."],
  }),
  tpl("agency.website-quote-with-scope", "agency", "Website quote with scope pages", ["lead", "request"], "Pages, features and content for a website quote.", {
    cats: "quote estimate",
    teams: "sales",
    added: ADDED,
    also: ["creative"],
    resume: true,
    pages: [
      { title: "Pages", fields: [one("How many pages?", ["1 to 5", "6 to 15", "16 to 40", "More than 40"], { required: true }), many("Pages you need", ["Home", "About", "Services", "Blog", "Shop", "Contact"]), yesno("Do you need a shop?", { key: "shop" })], skip: go("shop", "is", false, "Content") },
      { title: "Shop", fields: [num("About how many products?"), many("Payments", ["Cards", "PayPal", "Apple Pay", "Invoices"])] },
      { title: "Content", fields: [one("Who writes the words?", ["We will", "You will", "Both"], { required: true }), yesno("Do you need photos?"), yesno("Do you have a logo?")] },
      { title: "Budget and timing", fields: [one("Budget", BUDGET, { required: true }), one("Timeline", TIMELINE), long("Anything else we should know?")] },
      { title: "About you", fields: [fullName(), email(), company(), website("Current website")] },
    ],
    submit: "Get a quote",
    end: ["Thanks, we got it", "We'll email a quote within two business days."],
  }),
  tpl("consulting.consultation-background-goals", "consulting", "Consultation with background and goals", ["lead", "booking"], "Background, goals and what's been tried, before a first call.", {
    cats: "consultation qualify",
    teams: "sales founders",
    added: ADDED,
    also: ["coaching"],
    pages: [
      { title: "Background", fields: [one("Team size", TEAM_SIZE, { required: true }), text("Industry"), long("Where do things stand today?", { required: true })] },
      { title: "Goals", fields: [long("What would success look like in a year?", { required: true }), many("Areas", ["Growth", "Operations", "Hiring", "Money", "Strategy"]), yesno("Have you worked with a consultant before?", { key: "before" })] },
      { title: "What you've tried", fields: [long("What did you try, and how did it go?", { show: when("before", "is", true) }), one("Budget", BUDGET), one("When would you like to start?", TIMELINE)] },
      { title: "About you", fields: [fullName(), email(), company(), jobTitle()] },
    ],
    submit: "Request a call",
    end: { title: "Thanks, we got it", text: "We'll reach out within one business day to set up your first call." },
  }),
  tpl("saas.partner-application-references", "saas", "Partner application with references", ["application", "lead"], "Company, clients and two references for a partner program.", {
    cats: "partner application",
    teams: "sales founders",
    added: ADDED,
    also: ["agency"],
    resume: true,
    pages: [
      { title: "Partnership", fields: [one("Partner type", ["Agency", "Reseller", "Technology", "Referral"], { required: true }), many("Services you offer", ["Setup", "Training", "Custom builds", "Support"], { show: when("Partner type", "any", ["Agency", "Reseller"]) }), num("Clients you serve today", { show: when("Partner type", "any", ["Agency", "Reseller"]) })] },
      { title: "References", fields: [text("Reference 1: name and company", { required: true }), email2("Reference 1 email", { required: true }), text("Reference 2: name and company"), email2("Reference 2 email", { show: when("Reference 2: name and company", "answered") })] },
      { title: "Your company", fields: [fullName(), email(), company("Company", { required: true }), website(), one("Team size", TEAM_SIZE)] },
      { title: "Last step", fields: [long("Why do you want to partner with us?", { required: true }), agree("I agree to the partner program terms.")] },
    ],
    submit: "Apply",
    end: ["Application received", "Our partner team will reply within a week."],
  }),
  tpl("general.referral-program-signup", "general", "Referral program sign-up", ["lead", "registration"], "Join a referral program and send your first referral.", {
    cats: "referral signup",
    teams: "marketing sales",
    added: ADDED,
    also: ["finance", "fitness"],
    pages: [
      { title: "How you'll get paid", fields: [one("Reward", ["Account credit", "Gift card", "Cash by bank transfer"], { required: true, key: "reward" }), email2("Email for payouts", { show: when("reward", "not", "Account credit") })] },
      { title: "Your first referral", fields: [yesno("Do you have someone to refer now?", { key: "now", required: true }), text("Their name", { show: when("now", "is", true) }), email2("Their email", { show: when("now", "is", true) })] },
      { title: "About you", fields: [fullName(), email("Email"), phone()] },
      { title: "Terms", fields: [one("How did you hear about the program?", HEARD), agree("I agree to the referral program terms.")] },
    ],
    submit: "Join",
    end: ["You're in", "We'll email your referral link."],
  }),

  // Booking
  tpl("fitness.group-class-booking", "fitness", "Group class booking", ["booking", "registration"], "Book a class for a group, with each person's level.", {
    cats: "class booking",
    teams: "operations sales",
    added: ADDED,
    also: ["wellness"],
    pages: [
      { title: "Your group", fields: [fullName("Organizer name"), email("Email"), phone(), num("People in the group", { required: true, min: 2, max: 40 })] },
      { title: "The class", fields: [one("Class", ["Yoga", "Spin", "Bootcamp", "Pilates", "Dance"], { required: true }), date("Date", { required: true, half: true }), one("Time", DAYPART, { required: true }), one("Level of most of the group", ["New", "Some experience", "Regulars"])] },
      { title: "Extras", fields: [yesno("Need mats or gear?"), yesno("Is it a party or celebration?", { key: "party" }), text("What are you celebrating?", { show: when("party", "is", true) })] },
      { title: "Last step", fields: [long("Injuries or needs the instructor should know"), agree("Everyone in the group will sign a waiver before class.")] },
    ],
    submit: "Request booking",
    end: ["Request sent", "We'll email to confirm your class."],
  }),
  tpl("hospitality.multi-room-reservation", "hospitality", "Multi-room reservation", ["booking"], "Book several rooms at once, with guests per room.", {
    cats: "reservation booking",
    teams: "operations sales",
    added: ADDED,
    pages: [
      { title: "Your stay", fields: [range("Check-in and check-out", { required: true }), num("Rooms", { required: true, min: 2, max: 30 }), num("Guests in all", { required: true })] },
      { title: "Rooms", fields: [many("Room types", ["King", "Two queens", "Suite", "Accessible room"], { required: true }), long("Who stays in which room?"), yesno("Rooms next to each other?")] },
      { title: "Extras", fields: [many("Add-ons", ["Breakfast", "Parking", "Airport shuttle", "Late checkout"]), time("Expected arrival time")] },
      { title: "Your details", fields: [fullName(), email("Email"), phone("Phone", { required: true }), text("Company or group name")] },
    ],
    submit: "Request rooms",
    end: ["Request sent", "We'll email to confirm your rooms and rate."],
  }),
  tpl("wellness.recurring-appointment-setup", "wellness", "Recurring appointment setup", ["booking"], "Pick a regular slot and how often it repeats.", {
    cats: "appointment booking",
    teams: "operations care",
    added: ADDED,
    also: ["beauty", "healthcare"],
    pages: [
    { title: "Your regular slot", fields: [
      times("Slots that suit you", ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"], ["Morning", "Midday", "Afternoon", "Evening"], { required: true, key: "slots" }),
      one("Repeat", ["Every week", "Every two weeks", "Every month"], { required: true }),
      one("Length", ["30 minutes", "45 minutes", "60 minutes", "90 minutes"]),
      date("First appointment on"),
    ] },
    { title: "About you", fields: [
      text("Service", { required: true }), text("Provider you'd like"), fullName(), email("Email"), phone("Phone", { required: true }),
      one("Remind me by", ["Text", "Email", "Both"]), agree("I understand missed appointments may be charged."),
    ] },
  ],
    submit: "Set it up",
    end: ["Request sent", "We'll email your schedule to confirm."],
  }),
  tpl("general.callback-with-case-details", "general", "Callback with case details", ["booking", "request"], "Ask for a call back, with the details the caller needs.", {
    cats: "callback request",
    teams: "support sales",
    added: ADDED,
    also: ["insurance", "legal"],
    pages: [
      { title: "About you", fields: [fullName(), email("Email"), phone("Phone", { required: true }), text("Account or case number")] },
      { title: "Your case", fields: [one("Topic", ["A new issue", "An open case", "A bill", "Something else"], { required: true }), long("What's going on?", { required: true }), files("Files or photos")] },
      { title: "When to call", fields: [date("Day", { required: true, half: true }), one("Time of day", DAYPART, { required: true }), one("Language", ["English", "Spanish", "Other"]), yesno("OK to leave a voicemail?")] },
    ],
    submit: "Request a call",
    end: ["Thanks, we'll call you", "Expect a call at the time you picked."],
  }),

  // Orders and payments
  tpl("manufacturing.bulk-order-delivery", "manufacturing", "Bulk order with delivery", ["order", "request"], "Items, amounts and delivery for a large order.", {
    cats: "order quote",
    teams: "sales operations",
    added: ADDED,
    also: ["food", "retail"],
    resume: true,
    pages: [
      { title: "Items", fields: [long("Items and amounts", { required: true, placeholder: "SKU or item name, then how many" }), file("Order sheet"), yesno("Is this a repeat order?")] },
      { title: "Delivery", fields: [one("Delivery or pickup", ["Delivery", "Pickup"], { required: true, key: "how" }), address("Delivery address", { show: when("how", "is", "Delivery") }), date("Needed by", { required: true }), yesno("Loading dock at the address?", { show: when("how", "is", "Delivery") })] },
      { title: "Billing", fields: [one("Pay by", ["Card", "Invoice, net 30", "Bank transfer"], { required: true }), text("PO number"), long("Notes")] },
      { title: "Your business", fields: [fullName(), email(), company("Company", { required: true }), phone("Phone", { required: true })] },
    ],
    submit: "Send order",
    end: ["Order received", "We'll email a confirmation and total within one business day."],
  }),
  tpl("events.sponsorship-order", "events", "Event sponsorship order", ["order"], "Pick a sponsor level, add-ons and logo details.", {
    cats: "sponsorship order",
    teams: "events sales",
    added: ADDED,
    also: ["nonprofit", "sports"],
    pages: [
      { title: "Sponsor level", fields: [one("Level", ["Gold, $10,000", "Silver, $5,000", "Bronze, $2,500"], { required: true }), many("Add-ons", ["Booth", "Speaking slot", "Logo on lanyards", "Social post"])] },
      { title: "Your logo", fields: [file("Logo file", { required: true }), text("Name as it should appear", { required: true }), url("Link for the logo")] },
      { title: "Your company", fields: [fullName(), email(), company("Company", { required: true }), website()] },
      { title: "Billing", fields: [text("Billing contact"), email2("Billing email", { required: true }), text("PO number"), agree("I agree to the sponsor terms.")] },
    ],
    submit: "Place order",
    end: ["Thank you", "We'll email the invoice and next steps."],
  }),
  tpl("ecommerce.subscription-setup-preferences", "ecommerce", "Subscription setup with preferences", ["order"], "Plan, tastes and delivery for a subscription box.", {
    cats: "subscription order",
    teams: "sales success",
    added: ADDED,
    also: ["food", "retail"],
    pages: [
      { title: "Your plan", fields: [one("Box size", ["Small", "Medium", "Large"], { required: true }), one("How often?", ["Every week", "Every two weeks", "Every month"], { required: true }), yesno("Is it a gift?", { key: "gift" })], skip: go("gift", "is", false, "Your tastes") },
      { title: "Gift", fields: [text("Recipient name", { required: true }), email2("Recipient email"), long("Gift message")] },
      { title: "Your tastes", fields: [many("What you like", ["Sweet", "Savory", "Spicy", "Healthy", "Surprise me"]), text("Allergies or things to leave out")] },
      { title: "Delivery", fields: [fullName(), email("Email"), address("Delivery address", { required: true }), date("First delivery on")] },
    ],
    submit: "Start my subscription",
    end: ["You're signed up", "We'll email your first box date and a link to pay."],
  }),

  // Apply and join
  tpl("hr.full-job-application", "hr", "Full job application with experience pages", ["application"], "Role, work history, education and references, page by page.", {
    cats: "job-application application",
    teams: "recruiting hr",
    added: ADDED,
    also: ["general"],
    resume: true,
    pages: [
      { title: "About you", fields: [fullName(), email("Email"), phone("Phone", { required: true }), text("City and state")] },
      { title: "The role", fields: [text("Role you're applying for", { required: true }), one("Type", ["Full time", "Part time", "Contract"]), date("Earliest start date"), money("Pay you're looking for")] },
      { title: "Experience", fields: [text("Most recent job title"), text("Employer", { show: when("Most recent job title", "answered") }), long("What did you do there?", { show: when("Most recent job title", "answered") }), num("Years of experience in this field", { show: when("Most recent job title", "answered") })] },
      { title: "Education", fields: [one("Highest level", ["High school", "Some college", "Associate", "Bachelor's", "Master's or more"]), text("School and field of study", { show: when("Highest level", "any", ["Some college", "Associate", "Bachelor's", "Master's or more"]) }), many("Certificates or licenses", ["Driver's license", "First aid", "Trade license", "Other"])] },
      { title: "References and files", fields: [file("Resume", { required: true }), text("Reference: name, phone and how you know them"), agree("Everything I've shared is true.")] },
    ],
    submit: "Apply",
    end: ["Application received", "We'll email you about next steps."],
  }),
  tpl("education.program-enrollment-guardian", "education", "Program enrollment with guardian page", ["registration"], "Student, guardian, health notes and pickup for a program.", {
    cats: "enrollment registration",
    teams: "teachers",
    added: ADDED,
    also: ["sports"],
    pages: [
      { title: "Student", fields: [text("Student name", { required: true }), date("Date of birth", { required: true }), one("Grade", ["K", "1 to 2", "3 to 5", "6 to 8", "9 to 12"], { required: true }), text("Program", { required: true })] },
      { title: "Parent or guardian", fields: [fullName("Parent or guardian name"), email("Email"), phone("Phone", { required: true }), text("Second contact name and phone")] },
      { title: "Health", fields: [yesno("Any allergies or medical needs?", { key: "health", required: true }), long("Tell us what staff should know", { show: when("health", "is", true) })] },
      { title: "Pickup", fields: [long("Who may pick up the student?", { required: true }), agree("I agree to the program rules."), sign("Parent or guardian signature")] },
    ],
    submit: "Enroll",
    end: ["You're enrolled", "We'll email the start date and what to bring."],
  }),
  tpl("general.membership-application-references", "general", "Membership application with references", ["application"], "Join a club or association with two members as references.", {
    cats: "membership application",
    teams: "operations volunteers",
    added: ADDED,
    also: ["nonprofit", "sports"],
    pages: [
      { title: "Membership", fields: [one("Membership type", ["Single", "Couple", "Family", "Student"], { required: true }), long("Why do you want to join?"), many("Ways you'd like to take part", ["Events", "Committees", "Volunteering", "Classes"])] },
      { title: "References", fields: [text("Member reference 1", { required: true }), text("Member reference 2")] },
      { title: "About you", fields: [fullName(), email("Email"), phone(), address()] },
      { title: "Agreement", fields: [agree("I agree to the club's rules and dues."), sign("Signature")] },
    ],
    submit: "Apply",
    end: ["Application received", "The membership committee will email you."],
  }),
  tpl("nonprofit.volunteer-application-availability", "nonprofit", "Volunteer application with availability", ["application"], "What you'd like to do and when you're free.", {
    cats: "volunteer application",
    teams: "volunteers",
    added: ADDED,
    also: ["faith", "education"],
    pages: [
    { title: "How you'd help", fields: [
      many("I'd like to help with", ["Events", "Tutoring", "Food bank", "Office", "Driving"], { required: true }),
      long("Skills you'd like to share"),
    ] },
    { title: "Your free times", fields: [
      times("I'm usually free", WEEK, DAYPART, { required: true, key: "free_times" }),
      one("How often?", ["Weekly", "Monthly", "Now and then"], { key: "how_often" }), date("Start date"),
    ] },
    { title: "About you", fields: [
      fullName(), email("Email"), phone("Phone", { required: true }), one("Age", ["Under 18", "18 to 25", "26 to 64", "65 or older"], { required: true, key: "age" }),
      text("Parent or guardian name", { required: true, show: { key: "age", op: "is", value: "Under 18" } }),
      yesno("May we run a background check?", { required: true }), agree("I agree to the volunteer guidelines."),
    ] },
  ],
    submit: "Apply",
    end: ["Thank you", "Our volunteer lead will email you."],
  }),
  tpl("general.vendor-onboarding-documents", "general", "Vendor onboarding with documents", ["application"], "Company, contacts, banking and tax forms for a new vendor.", {
    cats: "vendor client-onboarding",
    teams: "finance operations",
    added: ADDED,
    also: ["manufacturing", "construction"],
    pages: [
      { title: "Company", fields: [company("Legal company name", { required: true }), website(), address("Business address", { required: true })] },
      { title: "Contacts", fields: [fullName("Main contact"), email(), phone(), email2("Billing email")] },
      { title: "Payment", fields: [one("Pay by", ["Bank transfer", "Check", "Card"], { required: true }), one("Terms", ["Net 15", "Net 30", "Net 45"])] },
      { title: "Documents", fields: [file("W-9 or tax form", { required: true }), file("Proof of insurance"), agree("The information I gave is true.")] },
    ],
    submit: "Send our details",
    end: ["Thanks, we got it", "Finance will email when you're set up."],
  }),

  // Events
  tpl("events.wedding-rsvp-meals-travel", "events", "Wedding RSVP with meals and travel", ["registration"], "RSVP, meals for each guest and travel plans.", {
    cats: "wedding rsvp",
    teams: "personal events",
    added: ADDED,
    also: ["personal"],
    pages: [
      {
        title: "Your RSVP",
        fields: [fullName(), email("Email"), one("Will you join us?", ["Yes", "No"], { required: true, key: "coming" }), num("Guests including you", { min: 1, max: 6, show: when("coming", "is", "Yes") })],
        skip: go("coming", "is", "No", "A note"),
      },
      { title: "Meals", fields: [one("Your meal", ["Chicken", "Fish", "Vegetarian"], { required: true }), long("Meals for your guests"), text("Allergies")] },
      { title: "Travel", fields: [yesno("Do you need a hotel room?", { key: "hotel" }), range("Hotel nights", { show: when("hotel", "is", true) }), yesno("Riding the shuttle?")] },
      { title: "A note", fields: [text("A song for the dance floor"), long("A note for the couple")] },
    ],
    submit: "Send RSVP",
    end: ["Thank you", "We've saved your RSVP."],
  }),
  tpl("saas.webinar-series-signup", "saas", "Webinar series sign-up", ["registration", "lead"], "Pick sessions in a series, with a question for the host.", {
    cats: "webinar event-registration",
    teams: "marketing",
    added: ADDED,
    also: ["general", "finance"],
    pages: [
      { title: "Sessions", fields: [many("Sessions you'll join", ["Part 1: The basics", "Part 2: Going deeper", "Part 3: Live Q&A"], { required: true }), yesno("Send me the recordings")] },
      { title: "Your questions", fields: [long("What do you want to learn?"), one("How did you hear about it?", HEARD)] },
      { title: "About you", fields: [fullName(), email(), company(), jobTitle()] },
    ],
    submit: "Save my seats",
    end: ["You're registered", "We'll email a link before each session."],
  }),
  tpl("events.speaker-submission-abstract", "events", "Speaker submission with abstract", ["application"], "Your abstract, with sliders for length, level and demo time.", {
    cats: "speaker application", teams: "events", also: ["education", "saas"], added: ADDED, comes: "multi",
    parts: [
      ["The talk", text("Title of the talk", { required: true }), long("Abstract", { required: true }), slider("Minutes you need", 10, 60, { required: true, step: 5, unit: "minutes" })],
      ["The room",
        slider("How technical is it?", 1, 10, { help: "1 is for everyone, 10 is for experts." }), slider("How much of it is a live demo?", 0, 100, { step: 10, unit: "%" }),
        text("What will people take home?"),
      ],
      ["About you", long("Your bio", { required: true }), file("A photo of you"), url("LinkedIn or website")],
      ["Your details", fullName(), email(), company(), jobTitle()],
    ],
    submit: "Submit talk", end: ["Talk submitted", "We'll email you when the program is set."],
  }),
  tpl("events.exhibitor-booth-extras", "events", "Exhibitor booking with booth and extras", ["order", "application"], "Booth, furniture and power on one order.", {
    cats: "exhibitor order",
    teams: "events sales",
    added: ADDED,
    also: ["manufacturing"],
    pages: [
    { title: "Your booth", fields: [
      products("Booth space", { "10 by 10 booth": 1200, "10 by 20 booth": 2200, "Corner upgrade": 300 }, { required: true, key: "booth" }),
      products("Furniture and power", { "Table with cloth": 65, "Chair": 18, "TV screen": 240, "Power outlet": 95, "Extra badge": 25 }, { key: "extras" }),
      calc("Total", "total", "ifempty({booth}, 0) + ifempty({extras}, 0)"),
    ] },
    { title: "Your company", fields: [
      company("Company", { required: true }), text("What you'll show", { required: true }), website(),
      fullName(), email(),
    ] },
    { title: "Terms", fields: [agree("I agree to the exhibitor rules."), sign("Signature")] },
  ],
    submit: "Book booth",
    end: ["Booking received", "We'll email your invoice and floor plan."],
  }),
  tpl("personal.party-planning-brief", "personal", "Party planning brief", ["request", "intake"], "Mark what you want help with, then the basics.", {
    cats: "party brief", teams: "personal events", also: ["events"], added: ADDED, comes: "multi",
    parts: [
      ["The party",
        text("What are we celebrating?", { required: true }), date("Party date", { required: true, half: true }), text("Where?", { half: true }),
        slider("How many are coming?", 5, 200, { required: true }),
      ],
      ["What you need", matrix("What do you want help with?", ["Food", "Cake", "Music", "Decorations", "Games", "Photos"], ["Yes please", "We've got it", "Skip it"], { required: true })],
      ["The details", text("Colors or a theme"), money("Party budget"), fullName(), email("Email"), phone()],
    ],
    submit: "Send brief", end: ["Thanks, we got it", "We'll email ideas and a quote."],
  }),
];

