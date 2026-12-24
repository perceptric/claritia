// Wave 3, simple forms: Leads and sales (docs/template-wave3-plan.md Part 2). One page, a few questions, one job.
import { fullName, email, phone, company, website, jobTitle, address, text, long, num, email2, phone2, one, many, drop, rank, matrix, stars, scale, date, files, DAYS, WEEK, times, smileys, thumbs, slider, between, points, tpl, quick } from "./build.ts";
import { calc } from "./calcKit.ts";

export const WAVE3_LEADS = [
  // Contact
  tpl("general.quick-contact", "general", "Quick contact", ["lead"], "Let visitors send a short message in the form of a letter.", {
    cats: "contact", teams: "marketing support", also: ["retail", "creative"], added: "2026-11-08",
    parts: [
      ["Your note",
        drop("Reason for your message", ["a question", "an order", "a problem", "positive feedback"], { required: true, key: "about", placeholder: "reason for your message" }),
        text("Your message", { required: true, key: "note", placeholder: "a short message" }),
      ],
      ["Your information", fullName(), email("Email")],
    ],
    say: ["Hello, I am writing about {about}.", "{note}", "Please reply to {name} at {email}."],
    submit: "Send message", end: ["Your message has been received", "We will reply by email within one business day."],
  }),
  tpl("legal.short-contact", "legal", "Short contact form", ["lead"], "Collect the type of legal help needed and the best times to contact the client.", {
    cats: "contact", teams: "sales founders", also: ["accounting"], added: "2026-11-08",
    parts: [
      ["Your question", one("Type of legal matter", ["Family", "Employment", "Property", "Business", "Other"], { required: true }), long("Brief description of your matter", { required: true })],
      ["Contact details", times("Preferred times to contact you", DAYS, ["Morning", "Midday", "Afternoon"]), fullName(), email("Email"), phone()],
    ],
    submit: "Send message", end: ["Your message has been received", "A member of our office will reply within one business day."],
  }),
  tpl("food.ask-the-kitchen", "food", "Ask the kitchen", ["lead"], "Let guests ask about a dish and note any foods their party cannot eat.", {
    cats: "contact", teams: "operations", also: ["hospitality"], added: "2026-11-08",
    parts: [
      ["Your question", text("Name of the dish"), long("Your question for the kitchen", { required: true })],
      ["Allergies", matrix("Can everyone in your party eat the following?", ["Nuts", "Dairy", "Gluten", "Shellfish"], ["Yes", "No"]), fullName(), email("Email")],
    ],
    submit: "Ask the kitchen", end: ["Your question has been received", "We will reply within one business day."],
  }),

  // Lead generation
  tpl("general.talk-to-us", "general", "Talk to us", ["lead"], "Ask what visitors need and how soon, so the right team member can reply.", {
    cats: "lead-generation", teams: "sales marketing", also: ["agency", "consulting"], added: "2026-11-08",
    parts: [
      ["Requirements",
        one("How can we help you?", ["Choosing the right plan", "Requesting pricing", "Reporting a problem", "Discussing a partnership"], { required: true }),
        one("How soon do you need a response?", ["Today", "This week", "No specific deadline"]),
      ],
      ["Your information", fullName(), email("Email")],
    ],
    submit: "Send message", end: ["Your message has been received", "We will contact you within one business day."],
  }),
  tpl("saas.get-started", "saas", "Get started", ["lead"], "Collect team size, priorities and migration needs from new customers.", {
    cats: "lead-generation", teams: "sales", added: "2026-11-08",
    parts: [
      ["Your team", slider("How many people will use the product?", 1, 200, { required: true }), rank("What would you like to improve first?", ["Time lost to manual work", "Disorganized data", "Slow response times", "Lack of reporting"])],
      ["Your account", one("Are you moving from another tool?", ["Yes, transfer my data", "No, I am starting new"]), fullName(), email(), company()],
    ],
    submit: "Get started", end: ["Your request has been received", "We will email you the next steps."],
  }),
  tpl("solar.free-roof-check", "solar", "Free roof check", ["lead"], "Collect roof condition, home size and monthly electricity cost for a free roof check.", {
    cats: "lead-generation", teams: "sales", also: ["construction"], added: "2026-11-08",
    parts: [
      ["Your roof",
        matrix("Which of these statements describe your roof?", ["Receives sun most of the day", "Is under 15 years old", "Has open space, clear of vents"], ["Yes", "No", "Not sure"], { required: true }),
        one("Number of floors in your home", ["One", "Two", "Three or more"]),
      ],
      ["Your home", slider("Average monthly electricity bill", 20, 600, { format: "money", step: 10 }), address("Home address", { required: true }), fullName(), email("Email")],
    ],
    submit: "Request roof check", end: ["Your roof check request has been received", "We will email your roof check within two days."],
  }),
  tpl("real_estate.home-value-request", "real_estate", "Home value request", ["lead"], "Collect basic property details from homeowners who would like a home value estimate.", {
    cats: "lead-generation", teams: "sales", added: "2026-11-08",
    parts: [
      ["The home",
        slider("Number of bedrooms", 1, 8, { required: true }), slider("Bathrooms", 1, 6, { required: true }),
        slider("Years since the home was last updated", 0, 50, { unit: "years" }),
      ],
      ["Contact information", address("Home address", { required: true }), fullName(), email("Email")],
    ],
    submit: "Request estimate", end: ["Your request has been received", "We will email your home value within one business day."],
  }),

  // Demo request
  quick("saas.short-demo-request", "saas", "Short demo request", ["lead"], "Let prospects request a product demo in a few short sentences.", "demo-request", "sales", [
    fullName(), company("Company", { required: true, placeholder: "your company" }), num("Team size", { min: 1, key: "team", placeholder: "12" }),
    text("What would you like to see in the demo?", { required: true, key: "see", placeholder: "features you would like to see" }), text("What tool do you use today?", { key: "now", placeholder: "your current tool" }), email(),
  ], "Request a demo", ["Your demo request has been received", "We will email you available demo times within one business day."], { say: ["My name is {name} and I work at {company}, a team of {team}.","I would like to see {see}.","We currently use {now}.","Please send available times to {email}."] }),
  tpl("it.product-tour-request", "it", "Product tour request", ["lead"], "Let prospects choose a product area and request a guided tour.", {
    cats: "demo-request", teams: "sales", also: ["saas"], added: "2026-11-08",
    parts: [
      ["The tour",
        one("Which part of the product would you like to see?", ["Help desk", "Device tracking", "Security alerts", "Reports"], { required: true }),
        one("Number of devices you manage", ["Fewer than 50", "50 to 250", "More than 250"], { required: true }),
      ],
      ["Your information", fullName(), email()],
    ],
    submit: "Request a tour", end: ["Your tour request has been received", "We will email you within one business day to arrange the tour."],
  }),
  tpl("manufacturing.see-it-run", "manufacturing", "Machine demonstration request", ["lead"], "Collect production volume and shifts from buyers who would like a machine demonstration.", {
    cats: "demo-request", teams: "sales", also: ["agriculture"], added: "2026-11-08",
    parts: [
      ["Your line", slider("Number of parts produced per day", 0, 10000, { required: true, step: 100 }), slider("Number of shifts per day", 1, 3)],
      ["Viewing details",
        one("How would you like to view the demonstration?", ["In person at our plant", "Live video call", "Recorded video"], { required: true }), fullName(), email(),
        company("Company", { required: true }),
      ],
    ],
    submit: "Request a demo", end: ["Your demo request has been received", "A sales engineer will contact you within two business days."],
  }),

  // Quote
  tpl("general.quick-quote", "general", "Quick quote", ["lead", "request"], "Let customers request a quote by stating their need, deadline and budget.", {
    cats: "quote", teams: "sales", also: ["construction", "creative"], added: "2026-11-08",
    parts: [
      ["The job",
        text("Product or service needed", { required: true, key: "need", placeholder: "a new website" }), date("Date needed", { key: "by" }),
        num("Approximate budget", { key: "spend", placeholder: "2,000" }),
      ],
      ["Your information", fullName(), email("Email")],
    ],
    say: ["I need {need} by {by}.", "My approximate budget is ${spend}.", "My name is {name}. Please send the quote to {email}."],
    submit: "Request quote", end: ["Your quote request has been received", "We will send your quote within one business day."],
  }),
  tpl("construction.fast-quote", "construction", "Fast job quote", ["lead", "request"], "Collect the type, size and timing of a job, with photos, to prepare a quote.", {
    cats: "quote", teams: "sales", added: "2026-11-08", kind: "tap",
    parts: [
      ["The job",
        one("What type of work do you need?", ["Repair", "Painting", "Installation", "Construction", "Cleanup"], { required: true }),
        one("How long do you expect the job to take?", ["One to two hours", "About one day", "Several days"], { required: true }), one("When would you like us to start?", ["This week", "This month", "Flexible"]),
      ],
      ["Photos and details", files("Photos of the job"), fullName(), email("Email"), phone()],
    ],
    submit: "Request quote", end: ["Your quote request has been received", "We will call or email you with a quote within one business day."],
  }),
  quick("logistics.freight-price-check", "logistics", "Freight price check", ["lead", "request"], "Collect origin, destination and weight to prepare a freight price.", "quote", "sales", [text("Ship from (city or ZIP)", { required: true, half: true }), text("Ship to (city or ZIP)", { required: true, half: true }), text("Approximate shipment weight"), email()], "Request price", ["Your price request has been received", "We will email you a price within a few hours."]),
  tpl("events.catering-quote-request", "events", "Catering quote request", ["lead", "request"], "Collect guest count, budget, event date and service style for a catering quote.", {
    cats: "quote", teams: "sales", also: ["food"], added: "2026-11-08",
    parts: [
      ["The event",
        slider("Number of guests", 10, 500, { required: true, step: 5 }), between("Budget per person ($)", 10, 150, { step: 5 }),
        date("Event date", { required: true }),
      ],
      ["The food", one("Preferred catering style", ["Buffet", "Plated dinner", "Finger food", "Food stations"], { required: true }), fullName(), email("Email")],
    ],
    submit: "Request quote", end: ["Your catering request has been received", "We will send you a catering quote within two days."],
  }),

  // Estimate
  tpl("construction.ballpark-estimate", "construction", "Ballpark estimate", ["lead", "request"], "Show homeowners an approximate project price based on room, size and finish.", {
    cats: "estimate", teams: "sales", added: "2026-11-08", kind: "calculator",
    parts: [
      ["The job",
        one("Which area would you like to remodel?", ["Kitchen", "Bathroom", "Basement", "Deck"], { required: true, key: "room", points: [220, 260, 60, 45] }),
        slider("Approximate size (square feet)", 40, 1500, { required: true, step: 10, key: "size" }),
        one("Level of finish", ["Basic", "Mid-range", "High-end"], { required: true, key: "finish", points: [0.8, 1, 1.5] }),
        calc("Approximate price", "ballpark", "round({room} * {size} * {finish} / 500) * 500"),
      ],
      ["Contact information", fullName(), email("Email")],
    ],
    submit: "Request estimate", end: ["Your estimate request has been received", "We will email you an approximate price range within one business day."],
  }),
  tpl("automotive.repair-estimate-request", "automotive", "Repair estimate request", ["lead", "request"], "Collect vehicle details, symptoms and photos to prepare a repair estimate.", {
    cats: "estimate", teams: "sales operations", added: "2026-11-08",
    parts: [
      ["The car",
        text("Vehicle year, make and model", { required: true, placeholder: "2019 Honda Civic" }),
        matrix("Is your vehicle experiencing any of the following?", ["Making an unusual noise", "Leaking", "Pulling to one side", "Showing a warning light", "Difficulty starting"], ["Yes", "No"], { required: true }),
      ],
      ["Photos and details", files("Photos or a short video"), fullName(), email("Email")],
    ],
    submit: "Request estimate", end: ["Your estimate request has been received", "We will email you an estimate within one business day."],
  }),
  quick("logistics.moving-estimate", "logistics", "Moving estimate", ["lead", "request"], "Collect the move date and home size to prepare a moving estimate.", "estimate", "sales", [text("Planned move date"), one("Home size", ["Studio", "1 bedroom", "2 bedrooms", "3 or more bedrooms"], { required: true }), fullName(), email("Email")], "Request moving estimate", ["Your request has been received", "We will email your moving estimate within one business day."]),

  // Consultation
  tpl("consulting.free-consultation", "consulting", "Free consultation request", ["lead", "booking"], "Ask prospects to rate their business today and name their top priority before a call.", {
    cats: "consultation", teams: "sales founders", added: "2026-11-08",
    parts: [
      ["Progress",
        smileys("How would you rate your business performance today?", { required: true }), scale("How clear is your plan for the year?", "Not clear", "Very clear", { required: true }),
        scale("How well does the team work together?", "Not well", "Very well"),
      ],
      ["The call", long("Your top priority for improvement", { required: true }), fullName(), email("Email")],
    ],
    submit: "Request consultation", end: ["Your consultation request has been received", "We will email you available call times within one business day."],
  }),
  tpl("legal.quick-case-review", "legal", "Quick case review", ["lead", "booking"], "Collect the area of law, key facts and a description of events for a case review.", {
    cats: "consultation", teams: "sales", added: "2026-11-08",
    parts: [
      ["Current status",
        drop("Area of law", ["Injury", "Employment", "Family", "Contract", "Criminal", "Other"], { required: true }),
        matrix("Current status of your matter", ["I have signed a document", "A court date has been set", "I have consulted another lawyer"], ["Yes", "No", "Not sure"], { required: true }),
      ],
      ["Your story", long("Please describe what happened", { required: true }), fullName(), email("Email"), phone()],
    ],
    submit: "Request case review", end: ["Your case review request has been received", "A lawyer will reply within one business day."],
  }),
  tpl("wellness.discovery-call", "wellness", "Discovery call request", ["lead", "booking"], "Ask about energy, stress and personal time before an introductory call.", {
    cats: "consultation", teams: "care", also: ["coaching"], added: "2026-11-08",
    parts: [
      ["Current wellbeing", slider("Typical energy level", 0, 10, { required: true }), slider("Stress level this month", 0, 10, { required: true }), slider("Amount of time you have for yourself", 0, 10)],
      ["The call", text("What would you most like to achieve?"), fullName(), email("Email")],
    ],
    submit: "Request a call", end: { title: "Your call request has been received", text: "We will contact you within one business day to schedule your call." },
  }),
  tpl("architecture.design-chat", "architecture", "Design consultation request", ["lead", "booking"], "Ask homeowners to rate their current home and choose a day for a design consultation.", {
    cats: "consultation", teams: "sales founders", added: "2026-11-08",
    parts: [
      ["Your home today", stars("Natural light", { required: true }), stars("Storage space", { required: true }), stars("Flow from room to room", { required: true }), text("Which room would you like to change first?")],
      ["Conversation details", date("Preferred day"), fullName(), email("Email")],
    ],
    submit: "Request consultation", end: ["Your consultation request has been received", "We will email you within one business day to arrange a time."],
  }),

  // Qualification
  tpl("saas.fit-check", "saas", "Fit check", ["lead"], "Ask about team size, current tools and timing to show how well the product fits.", {
    cats: "qualify", teams: "sales", added: "2026-11-08",
    parts: [
      ["Your team",
        one("How big is your team?", ["Only me", "2 to 10", "11 to 100", "More than 100"], { required: true, points: [0, 2, 3, 2] }),
        one("What do you currently use?", ["No tool at present", "Spreadsheets", "Another tool"], { required: true, points: [1, 3, 2] }),
      ],
      ["Your plans", one("When would you like to switch?", ["This month", "This quarter", "Still exploring options"], { required: true, points: [3, 2, 0] }), email()],
    ],
    submit: "View results", end: { title: "Your results", text: "We will write to you within one business day with our recommendation.", score: [{ min: 7, title: "A great fit", text: "Teams like yours are ready to use the product in a day. We will write to help you set up." }, { min: 4, title: "A good fit", text: "Our product should work well for you. We will send a short guide for teams like yours." }, { min: 0, title: "A possible fit in the future", text: "You may not need our product yet. We will send a free template to use until then." }] },
  }),
  tpl("agency.budget-check", "agency", "Budget check", ["lead"], "Collect a client's monthly marketing budget and how it is currently spent.", {
    cats: "qualify", teams: "sales", added: "2026-11-08",
    parts: [
      ["Your budget",
        slider("Monthly marketing budget", 500, 50000, { required: true, format: "money", step: 500 }),
        points("Where is your budget currently spent?", ["Ads", "Content", "Events", "Tools", "Not sure"], { required: true }),
      ],
      ["Your information", fullName(), email("Email")],
    ],
    submit: "Request budget review", end: ["Your budget details have been received", "We will reply within one business day."],
  }),
  tpl("finance.quick-qualifier", "finance", "Quick qualifier", ["lead"], "Collect savings amount, time frame and goal to match clients with an advisor.", {
    cats: "qualify", teams: "sales", added: "2026-11-08",
    parts: [
      ["Finances",
        slider("Amount you would like to invest", 0, 1000000, { required: true, format: "money", step: 5000 }),
        slider("Years until you need the funds", 0, 40, { required: true, unit: "years" }),
      ],
      ["Your information", one("What is your primary savings goal?", ["Retirement", "Home purchase", "Education", "Not sure yet"], { required: true }), fullName(), email("Email")],
    ],
    submit: "Check eligibility", end: ["Your information has been received", "An advisor will contact you within one business day."],
  }),

  // Waitlist
  tpl("general.join-the-waitlist", "general", "Join the waitlist", ["lead"], "Collect email addresses and preferences from customers waiting for a product.", {
    cats: "waitlist", teams: "marketing", also: ["saas", "ecommerce"], added: "2026-11-08",
    parts: [
      ["Reservation",
        one("Which product are you waiting for?", ["The first available", "The larger size", "No preference"], { required: true }),
        one("How soon would you like it?", ["On the release date", "This season", "No specific date"]),
      ],
      ["Your email", email("Email")],
    ],
    submit: "Join the waitlist", end: ["You have been added to the waitlist", "We will email you when it is your turn."],
  }),
  tpl("fitness.class-waitlist", "fitness", "Class waitlist", ["lead"], "Let members choose the class types and times they would like to be waitlisted for.", {
    cats: "waitlist", teams: "operations", added: "2026-11-08",
    parts: [
      ["Your classes",
        times("Which class times would suit you?", WEEK, ["6 am", "Noon", "5 pm", "7 pm"], { required: true }),
        one("Which type of class would you like to join?", ["Spin", "Yoga", "Strength", "Boxing"], { required: true }),
      ],
      ["Your information", fullName(), email("Email")],
    ],
    submit: "Join the waitlist", end: ["You have been added to the waitlist", "We will email you if a place becomes available."],
  }),
  tpl("retail.back-in-stock", "retail", "Back in stock alert", ["lead"], "Let shoppers request an email when a sold-out item is available again.", {
    cats: "waitlist", teams: "marketing", also: ["ecommerce"], added: "2026-11-08",
    parts: [
      ["Sold-out items", one("Which item are you waiting for?", ["Shoes", "Jacket", "Bag", "Other"], { required: true }), one("Preferred size", ["XS", "S", "M", "L", "XL", "One size"])],
      ["Notification preferences", one("Would you consider a similar item?", ["Yes, please suggest alternatives", "No, only the original item"]), email("Email")],
    ],
    submit: "Request notification", end: ["Your alert has been set", "We will email you when the item is back in stock."],
  }),

  // Referral
  quick("general.refer-a-friend", "general", "Refer a friend", ["lead"], "Let customers refer a friend with contact details and a short introduction.", "referral", "marketing sales", [
    text("Friend's name", { required: true, key: "friend", placeholder: "your friend's name" }), email2("Friend's email", { required: true, key: "friend_email", placeholder: "your friend's email" }),
    text("Reason for your referral", { key: "why", placeholder: "why you thought of them" }),
    fullName("Your name"), email("Your email"),
  ], "Send referral", ["Thank you for your referral", "We will contact your friend within one business day."], { say: ["I would like to refer {friend}. You can reach them at {friend_email}.","I thought of them because {why}.","My name is {name}, and my email is {email}."], also: ["fitness", "finance"] }),
  quick("real_estate.send-a-referral", "real_estate", "Send a referral", ["lead"], "Let contacts refer a home buyer or seller with the details needed to follow up.", "referral", "sales", [text("Name of the person you are referring", { required: true }), phone2("Phone number of the person you are referring"), one("Is this person buying or selling a home?", ["Buying", "Selling", "Both"]), fullName("Your name"), email("Your email")], "Send referral", ["Thank you for your referral", "We will contact them within one business day and keep you informed."]),
  quick("healthcare.patient-referral-short", "healthcare", "Short patient referral", ["lead"], "Let healthcare providers refer a new patient with the essential details.", "referral", "care", [text("Patient's name", { required: true }), date("Patient's date of birth", { required: true }), text("Reason for referral", { required: true }), fullName("Referring provider's name"), email("Referring provider's email")], "Submit referral", ["Your referral has been received", "We will contact the patient within two business days."], { phi: true, version: 2 }),

  // Partner application
  tpl("saas.partner-interest", "saas", "Partner interest", ["lead", "application"], "Collect company type, client count and timing from prospective partners.", {
    cats: "partner", teams: "sales founders", also: ["agency"], added: "2026-11-08",
    parts: [
      ["Business activities",
        one("Which best describes your company?", ["Agency", "Reseller", "Software company", "Other"], { required: true }), slider("Number of clients you serve", 0, 300),
        one("When would you like to start?", ["This month", "This quarter", "Later"]),
      ],
      ["Your company", company("Company", { required: true }), website(), email()],
    ],
    submit: "Submit partner inquiry", end: ["Thank you for your interest", "Our partner team will reply within a week."],
  }),
  quick("ecommerce.wholesale-interest", "ecommerce", "Wholesale interest", ["lead", "application"], "Let retailers express interest in carrying your products and request wholesale terms.", "partner", "sales", [company("Store name", { required: true }), website("Store website"), fullName(), email()], "Request wholesale terms", ["Thank you for your interest", "We will email you our wholesale terms within one business day."], { also: ["retail", "food"] }),
  quick("media.creator-collab", "media", "Creator collaboration request", ["lead", "application"], "Let creators and brands propose a collaboration.", "partner", "marketing", [text("Your channel or handle", { required: true }), long("Please describe your collaboration idea"), fullName(), email()], "Submit proposal", ["Your proposal has been received", "We will contact you if your proposal is a good fit."]),

  // Content download
  quick("general.get-the-guide", "general", "Get the guide", ["lead"], "Collect a name and email address in exchange for a free guide.", "content-download", "marketing", [text("First name"), email(), jobTitle()], "Get the guide", ["Your guide is on its way", "Please check your inbox for the guide."], { also: ["saas", "consulting"] }),
  tpl("finance.free-checklist", "finance", "Free checklist download", ["lead"], "Let visitors choose a free financial checklist to receive by email.", {
    cats: "content-download", teams: "marketing", also: ["accounting"], added: "2026-11-08",
    parts: [
      ["Your checklist",
        one("Which checklist would you like?", ["Buying a first home", "Paying off debt", "Starting to invest", "Preparing for tax season"], { required: true }),
        one("When do you plan to start?", ["Now", "In a few months", "Next year"]),
      ],
      ["Your email", email("Email")],
    ],
    submit: "Request checklist", end: ["Your checklist is on its way", "Please check your inbox."],
  }),
  tpl("education.course-syllabus", "education", "Course syllabus request", ["lead"], "Let prospective students request a course syllabus and share their start date.", {
    cats: "content-download", teams: "marketing teachers", added: "2026-11-08",
    parts: [
      ["The course",
        text("Course", { required: true, key: "course", placeholder: "course name" }),
        drop("Preferred start term", ["this fall", "this spring", "this summer", "next year"], { key: "start", placeholder: "preferred term" }),
      ],
      ["Your information", fullName(), email("Email")],
    ],
    say: ["Please send me the syllabus for {course}.", "I would like to start {start}.", "My name is {name}, and my email is {email}."],
    submit: "Request syllabus", end: ["Your syllabus is on its way", "Please check your inbox for the syllabus."],
  }),

  // Newsletter
  tpl("media.newsletter-short", "media", "Newsletter sign-up", ["lead"], "Let readers subscribe and choose the topics they enjoy.", {
    cats: "newsletter", teams: "marketing", added: "2026-11-08",
    parts: [
      ["Preferences", thumbs("Morning headlines"), thumbs("Long weekend reads"), thumbs("Interviews")],
      ["Your email", email("Email")],
    ],
    submit: "Subscribe", end: ["Thank you for subscribing", "The first issue will arrive in your inbox."],
  }),
  tpl("nonprofit.updates-list", "nonprofit", "Join our updates", ["lead"], "Let supporters choose which updates to receive and how often.", {
    cats: "newsletter", teams: "marketing volunteers", also: ["faith"], added: "2026-11-08",
    parts: [
      ["Topics of interest",
        drop("Topics of interest", ["volunteer days", "how donations are used", "events", "all news"], { required: true, key: "news", placeholder: "topic" }),
        drop("Preferred frequency", ["every month", "a few times a year"], { required: true, key: "often", placeholder: "how often" }),
      ],
      ["Your email", email("Email")],
    ],
    say: ["Please send me updates about {news}, {often}.", "My email address is {email}."],
    submit: "Subscribe to updates", end: ["You have been added to our mailing list", "Thank you for staying in touch."],
  }),
  tpl("food.recipe-club", "food", "Recipe club", ["lead"], "Collect cooking preferences and dietary needs to send members suitable recipes.", {
    cats: "newsletter", teams: "marketing", added: "2026-11-08",
    parts: [
      ["Cooking habits",
        many("What do you like to cook?", ["Pasta", "Soups", "Grilling", "Baking", "One-pan dinners"], { required: true }),
        one("Time available to cook on a weeknight", ["15 minutes", "30 minutes", "60 minutes or more"], { required: true }), many("Foods your household does not eat", ["Meat", "Fish", "Dairy", "Nuts"]),
      ],
      ["Your email", email("Email")],
    ],
    submit: "Join the recipe club", end: ["Welcome to the recipe club", "Your first recipe is on its way."],
  }),
];
