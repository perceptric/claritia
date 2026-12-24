// Wave 3, simple forms: Leads and sales (docs/template-wave3-plan.md Part 2). One page, a few questions, one job.
import { fullName, email, phone, company, website, jobTitle, address, text, long, num, email2, phone2, one, many, drop, rank, matrix, stars, scale, date, files, DAYS, WEEK, times, smileys, thumbs, slider, between, points, tpl, quick } from "./build.ts";
import { calc } from "./calcKit.ts";

export const WAVE3_LEADS = [
  // Contact
  tpl("general.quick-contact", "general", "Quick contact", ["lead"], "A note that reads like a letter.", {
    cats: "contact", teams: "marketing support", also: ["retail", "creative"], added: "2026-11-08",
    parts: [
      ["Your note",
        drop("What it's about", ["a question", "an order", "a problem", "some good news"], { required: true, key: "about", placeholder: "what it's about" }),
        text("Your message", { required: true, key: "note", placeholder: "a line or two" }),
      ],
      ["You", fullName(), email("Email")],
    ],
    say: ["Hello, I'm writing about {about}.", "{note}", "Please write back to {name} at {email}."],
    submit: "Send my message", end: ["Thanks, we got it", "We'll reply by email within one business day."],
  }),
  tpl("legal.short-contact", "legal", "Short contact form", ["lead"], "The kind of help you need, and times we can reach you.", {
    cats: "contact", teams: "sales founders", also: ["accounting"], added: "2026-11-08",
    parts: [
      ["Your question", one("Kind of help", ["Family", "Work", "Property", "Business", "Something else"], { required: true }), long("A few words about it", { required: true })],
      ["Reaching you", times("Good times to reach you", DAYS, ["Morning", "Midday", "Afternoon"]), fullName(), email("Email"), phone()],
    ],
    submit: "Send my message", end: ["Thanks, we got it", "Someone from the office will reply within one business day."],
  }),
  tpl("food.ask-the-kitchen", "food", "Ask the kitchen", ["lead"], "Ask about a dish, and mark what you can't eat.", {
    cats: "contact", teams: "operations", also: ["hospitality"], added: "2026-11-08",
    parts: [
      ["Your question", text("Dish you're asking about"), long("Your question for the kitchen", { required: true })],
      ["Allergies", matrix("Can everyone at the table eat these?", ["Nuts", "Dairy", "Gluten", "Shellfish"], ["Yes", "No"]), fullName(), email("Email")],
    ],
    submit: "Ask the kitchen", end: ["Thanks for asking", "We'll write back within one business day."],
  }),

  // Lead generation
  tpl("general.talk-to-us", "general", "Talk to us", ["lead"], "Two taps, and the right person writes back.", {
    cats: "lead-generation", teams: "sales marketing", also: ["agency", "consulting"], added: "2026-11-08",
    parts: [
      ["What you need",
        one("What can we help with?", ["Finding the right plan", "A price", "Something that broke", "Working together"], { required: true }),
        one("How soon do you need an answer?", ["Today", "This week", "No rush"]),
      ],
      ["You", fullName(), email("Email")],
    ],
    submit: "Send my message", end: ["Thanks, we got it", "We'll be in touch within one business day."],
  }),
  tpl("saas.get-started", "saas", "Get started", ["lead"], "Slide in the team, rank what to fix, and start.", {
    cats: "lead-generation", teams: "sales", added: "2026-11-08",
    parts: [
      ["Your team", slider("How many people will use it?", 1, 200, { required: true }), rank("What do you want to fix first?", ["Lost time", "Messy data", "Slow replies", "No reports"])],
      ["Your account", one("Moving from another tool?", ["Yes, bring my data", "No, starting fresh"]), fullName(), email(), company()],
    ],
    submit: "Get started", end: ["You're on our list", "We'll send next steps to your inbox."],
  }),
  tpl("solar.free-roof-check", "solar", "Free roof check", ["lead"], "Three quick answers about the roof.", {
    cats: "lead-generation", teams: "sales", also: ["construction"], added: "2026-11-08",
    parts: [
      ["Your roof",
        matrix("About the roof", ["Gets sun most of the day", "Is under 15 years old", "Has open space, clear of vents"], ["Yes", "No", "Not sure"], { required: true }),
        one("Floors in the home", ["One", "Two", "Three or more"]),
      ],
      ["Your home", slider("What you pay for power each month", 20, 600, { format: "money", step: 10 }), address("Home address", { required: true }), fullName(), email("Email")],
    ],
    submit: "Check my roof", end: ["Thanks, we're on it", "We'll email your roof check within two days."],
  }),
  tpl("real_estate.home-value-request", "real_estate", "Home value request", ["lead"], "Slide in the basics and we'll send a value.", {
    cats: "lead-generation", teams: "sales", added: "2026-11-08",
    parts: [
      ["The home",
        slider("How many bedrooms?", 1, 8, { required: true }), slider("How many bathrooms?", 1, 6, { required: true }),
        slider("Years since it was last updated", 0, 50, { unit: "years" }),
      ],
      ["Where to send it", address("Home address", { required: true }), fullName(), email("Email")],
    ],
    submit: "Get my estimate", end: ["Thanks, we got it", "We'll email your home value within one business day."],
  }),

  // Demo request
  quick("saas.short-demo-request", "saas", "Short demo request", ["lead"], "A demo request that reads like a note.", "demo-request", "sales", [
    fullName(), company("Company", { required: true, placeholder: "your company" }), num("Team size", { min: 1, key: "team", placeholder: "12" }),
    text("What do you want to see?", { required: true, key: "see", placeholder: "what you want to see" }), text("What you use now", { key: "now", placeholder: "what you use today" }), email(),
  ], "Request a demo", ["Thanks, we got it", "We'll email you times for a demo within one business day."], { say: ["I'm {name} from {company}, a team of {team}.","I'd like to see {see}.","Today we use {now}.","Send times to {email}."] }),
  tpl("it.product-tour-request", "it", "Product tour request", ["lead"], "Pick what to see, then get the tour.", {
    cats: "demo-request", teams: "sales", also: ["saas"], added: "2026-11-08",
    parts: [
      ["The tour",
        one("Which part would you like to see?", ["Help desk", "Device tracking", "Security alerts", "Reports"], { required: true }),
        one("Devices you look after", ["Under 50", "50 to 250", "Over 250"], { required: true }),
      ],
      ["You", fullName(), email()],
    ],
    submit: "Request a tour", end: ["Thanks, we got it", "We'll email you within one business day to set up the tour."],
  }),
  tpl("manufacturing.see-it-run", "manufacturing", "See it run", ["lead"], "Slide in your numbers and see the machine run.", {
    cats: "demo-request", teams: "sales", also: ["agriculture"], added: "2026-11-08",
    parts: [
      ["Your line", slider("Parts you make in a day", 0, 10000, { required: true, step: 100 }), slider("Shifts a day", 1, 3)],
      ["Seeing it",
        one("How would you like to see it?", ["At our plant", "On a video call", "Send me a film"], { required: true }), fullName(), email(),
        company("Company", { required: true }),
      ],
    ],
    submit: "Request a demo", end: ["Thanks, we got it", "A sales engineer will reach out within two business days."],
  }),

  // Quote
  tpl("general.quick-quote", "general", "Quick quote", ["lead", "request"], "Ask for a price in two sentences.", {
    cats: "quote", teams: "sales", also: ["construction", "creative"], added: "2026-11-08",
    parts: [
      ["The job",
        text("What you need", { required: true, key: "need", placeholder: "a new website" }), date("Needed by", { key: "by" }),
        num("What you'd like to spend", { key: "spend", placeholder: "2,000" }),
      ],
      ["You", fullName(), email("Email")],
    ],
    say: ["I need {need} by {by}.", "I'd like to spend about ${spend}.", "I'm {name}. Send the quote to {email}."],
    submit: "Get a quote", end: ["Thanks, we got it", "We'll send your quote within one business day."],
  }),
  tpl("construction.fast-quote", "construction", "Fast job quote", ["lead", "request"], "Tap the job and its size, and add a photo.", {
    cats: "quote", teams: "sales", added: "2026-11-08", kind: "tap",
    parts: [
      ["The job",
        one("What's the job?", ["Repair", "Paint", "Install", "Build", "Clean up"], { required: true }),
        one("How big is it?", ["An hour or two", "About a day", "Several days"], { required: true }), one("When can we start?", ["This week", "This month", "Whenever suits you"]),
      ],
      ["Photos and details", files("Photos of the job"), fullName(), email("Email"), phone()],
    ],
    submit: "Get a quote", end: ["Thanks, we got it", "We'll call or email with a quote within one business day."],
  }),
  quick("logistics.freight-price-check", "logistics", "Freight price check", ["lead", "request"], "From, to and weight for a quick freight price.", "quote", "sales", [text("Ship from (city or ZIP)", { required: true, half: true }), text("Ship to (city or ZIP)", { required: true, half: true }), text("About how much does it weigh?"), email()], "Get a price", ["Thanks, we got it", "We'll email you a price within a few hours."]),
  tpl("events.catering-quote-request", "events", "Catering quote request", ["lead", "request"], "Slide the guests and the budget, and pick a style of food.", {
    cats: "quote", teams: "sales", also: ["food"], added: "2026-11-08",
    parts: [
      ["The event",
        slider("How many people are eating?", 10, 500, { required: true, step: 5 }), between("Budget for each person ($)", 10, 150, { step: 5 }),
        date("Event date", { required: true }),
      ],
      ["The food", one("Style of food", ["Buffet", "Plated dinner", "Finger food", "Food stations"], { required: true }), fullName(), email("Email")],
    ],
    submit: "Get a quote", end: ["Thanks, we got it", "We'll send a catering quote within two days."],
  }),

  // Estimate
  tpl("construction.ballpark-estimate", "construction", "Ballpark estimate", ["lead", "request"], "A rough price as you slide the size.", {
    cats: "estimate", teams: "sales", added: "2026-11-08", kind: "calculator",
    parts: [
      ["The job",
        one("What are we working on?", ["Kitchen", "Bathroom", "Basement", "Deck"], { required: true, key: "room", points: [220, 260, 60, 45] }),
        slider("About how big? (square feet)", 40, 1500, { required: true, step: 10, key: "size" }),
        one("Kind of finish", ["Simple", "Nice", "High end"], { required: true, key: "finish", points: [0.8, 1, 1.5] }),
        calc("Ballpark", "ballpark", "round({room} * {size} * {finish} / 500) * 500"),
      ],
      ["Where to send it", fullName(), email("Email")],
    ],
    submit: "Get an estimate", end: ["Thanks, we got it", "We'll email a ballpark range within one business day."],
  }),
  tpl("automotive.repair-estimate-request", "automotive", "Repair estimate request", ["lead", "request"], "Say what the car is doing, and we'll write back with a price.", {
    cats: "estimate", teams: "sales operations", added: "2026-11-08",
    parts: [
      ["The car",
        text("Your car", { required: true, placeholder: "2019 Honda Civic" }),
        matrix("What is it doing?", ["Making a noise", "Leaking", "Pulling to one side", "Showing a warning light", "Hard to start"], ["Yes", "No"], { required: true }),
      ],
      ["Photos and details", files("Photos or a short video"), fullName(), email("Email")],
    ],
    submit: "Get an estimate", end: ["Thanks, we got it", "We'll email an estimate within one business day."],
  }),
  quick("logistics.moving-estimate", "logistics", "Moving estimate", ["lead", "request"], "Move date, home size and email for a moving estimate.", "estimate", "sales", [text("Move date"), one("Home size", ["Studio", "1 bedroom", "2 bedrooms", "3 or more bedrooms"], { required: true }), fullName(), email("Email")], "Get an estimate", ["Thanks, we got it", "We'll email your moving estimate within one business day."]),

  // Consultation
  tpl("consulting.free-consultation", "consulting", "Free consultation request", ["lead", "booking"], "Rate how things are going, then name one thing to fix.", {
    cats: "consultation", teams: "sales founders", added: "2026-11-08",
    parts: [
      ["How it's going",
        smileys("How's business right now?", { required: true }), scale("How clear is your plan for the year?", "Foggy", "Very clear", { required: true }),
        scale("How well does the team work together?", "Not well", "Very well"),
      ],
      ["The call", long("The one thing you'd fix first", { required: true }), fullName(), email("Email")],
    ],
    submit: "Request a call", end: ["Thanks, we got it", "We'll email you times for a call within one business day."],
  }),
  tpl("legal.quick-case-review", "legal", "Quick case review", ["lead", "booking"], "Three quick facts, then what happened.", {
    cats: "consultation", teams: "sales", added: "2026-11-08",
    parts: [
      ["Where things stand",
        drop("Area of law", ["Injury", "Employment", "Family", "Contract", "Criminal", "Other"], { required: true }),
        matrix("So far", ["I've signed something", "There's a court date", "I've talked to another lawyer"], ["Yes", "No", "Not sure"], { required: true }),
      ],
      ["Your story", long("What happened?", { required: true }), fullName(), email("Email"), phone()],
    ],
    submit: "Request a review", end: ["Thanks, we got it", "A lawyer will reply within one business day."],
  }),
  tpl("wellness.discovery-call", "wellness", "Discovery call request", ["lead", "booking"], "Three sliders about how you feel, then a call.", {
    cats: "consultation", teams: "care", also: ["coaching"], added: "2026-11-08",
    parts: [
      ["How you're doing", slider("Energy on most days", 0, 10, { required: true }), slider("Stress this month", 0, 10, { required: true }), slider("Time you have for yourself", 0, 10)],
      ["The call", text("What would feel like a win?"), fullName(), email("Email")],
    ],
    submit: "Request a call", end: { title: "Thanks, we got it", text: "We'll reach out within one business day to set up your call." },
  }),
  tpl("architecture.design-chat", "architecture", "Design chat request", ["lead", "booking"], "Rate how your home works today, then pick a day to talk.", {
    cats: "consultation", teams: "sales founders", added: "2026-11-08",
    parts: [
      ["Your home today", stars("Light", { required: true }), stars("Storage", { required: true }), stars("Flow from room to room", { required: true }), text("The room you'd change first")],
      ["The chat", date("Day that suits you"), fullName(), email("Email")],
    ],
    submit: "Request a chat", end: ["Thanks, we got it", "We'll email within one business day to set up a time."],
  }),

  // Qualification
  tpl("saas.fit-check", "saas", "Fit check", ["lead"], "Three questions and an honest answer about fit.", {
    cats: "qualify", teams: "sales", added: "2026-11-08",
    parts: [
      ["Your team",
        one("How big is your team?", ["Just me", "2 to 10", "11 to 100", "Over 100"], { required: true, points: [0, 2, 3, 2] }),
        one("What do you use today?", ["Nothing yet", "Spreadsheets", "Another tool"], { required: true, points: [1, 3, 2] }),
      ],
      ["Your plans", one("When would you switch?", ["This month", "This quarter", "Just looking"], { required: true, points: [3, 2, 0] }), email()],
    ],
    submit: "Check fit", end: { title: "Your fit", text: "We'll write within one business day with what we'd suggest.", score: [{ min: 7, title: "A great fit", text: "Teams like yours get going in a day. We'll write to set you up." }, { min: 4, title: "A good fit", text: "It should work well. We'll send a short guide for teams like yours." }, { min: 0, title: "Maybe later", text: "You may not need us yet. We'll send a free template to use until then." }] },
  }),
  tpl("agency.budget-check", "agency", "Budget check", ["lead"], "Slide the budget and show where it goes today.", {
    cats: "qualify", teams: "sales", added: "2026-11-08",
    parts: [
      ["Your budget",
        slider("Marketing budget each month", 500, 50000, { required: true, format: "money", step: 500 }),
        points("Where does it go today?", ["Ads", "Content", "Events", "Tools", "Nobody knows"], { required: true }),
      ],
      ["You", fullName(), email("Email")],
    ],
    submit: "Check my budget", end: ["Thanks, we got it", "We'll reply within one business day."],
  }),
  tpl("finance.quick-qualifier", "finance", "Quick qualifier", ["lead"], "Slide in the amount and the years, and we'll match you.", {
    cats: "qualify", teams: "sales", added: "2026-11-08",
    parts: [
      ["Your money",
        slider("Savings you'd like to put to work", 0, 1000000, { required: true, format: "money", step: 5000 }),
        slider("Years until you need it", 0, 40, { required: true, unit: "years" }),
      ],
      ["You", one("What is it for?", ["Retirement", "A home", "School", "Not sure yet"], { required: true }), fullName(), email("Email")],
    ],
    submit: "Check if I qualify", end: ["Thanks, we got it", "An advisor will be in touch within one business day."],
  }),

  // Waitlist
  tpl("general.join-the-waitlist", "general", "Join the waitlist", ["lead"], "Two taps and an email.", {
    cats: "waitlist", teams: "marketing", also: ["saas", "ecommerce"], added: "2026-11-08",
    parts: [
      ["Your spot",
        one("Which one are you waiting for?", ["The first one out", "The larger size", "Either is fine"], { required: true }),
        one("How soon would you like it?", ["The day it's out", "This season", "No hurry"]),
      ],
      ["Your email", email("Email")],
    ],
    submit: "Join the waitlist", end: ["You're on the list", "We'll email you when it's your turn."],
  }),
  tpl("fitness.class-waitlist", "fitness", "Class waitlist", ["lead"], "Tap any class you'd take a spot in.", {
    cats: "waitlist", teams: "operations", added: "2026-11-08",
    parts: [
      ["Your classes",
        times("Classes you'd take a spot in", WEEK, ["6 am", "Noon", "5 pm", "7 pm"], { required: true }),
        one("Which class?", ["Spin", "Yoga", "Strength", "Boxing"], { required: true }),
      ],
      ["You", fullName(), email("Email")],
    ],
    submit: "Join the waitlist", end: ["You're on the list", "We'll email you if a spot opens."],
  }),
  tpl("retail.back-in-stock", "retail", "Back in stock alert", ["lead"], "Tap what sold out, and we'll write when it's in.", {
    cats: "waitlist", teams: "marketing", also: ["ecommerce"], added: "2026-11-08",
    parts: [
      ["What sold out", one("What are you waiting for?", ["Shoes", "A jacket", "A bag", "Something else"], { required: true }), one("Your size", ["XS", "S", "M", "L", "XL", "One size"])],
      ["How to tell you", one("Would something close do?", ["Yes, show me", "No, only that one"]), email("Email")],
    ],
    submit: "Notify me", end: ["You're on the list", "We'll email you when it's back."],
  }),

  // Referral
  quick("general.refer-a-friend", "general", "Refer a friend", ["lead"], "Introduce a friend in three lines.", "referral", "marketing sales", [
    text("Friend's name", { required: true, key: "friend", placeholder: "their name" }), email2("Friend's email", { required: true, key: "friend_email", placeholder: "their email" }),
    text("Why they'd like it", { key: "why", placeholder: "why you thought of them" }),
    fullName("Your name"), email("Your email"),
  ], "Send referral", ["Thanks for the referral", "We'll reach out to your friend within one business day."], { say: ["Meet {friend}. You can reach them at {friend_email}.","I thought of them because {why}.","I'm {name}, and I'm at {email}."], also: ["fitness", "finance"] }),
  quick("real_estate.send-a-referral", "real_estate", "Send a referral", ["lead"], "Pass along a buyer or seller in a few questions.", "referral", "sales", [text("Their name", { required: true }), phone2("Their phone"), one("Are they buying or selling?", ["Buying", "Selling", "Both"]), fullName("Your name"), email("Your email")], "Send referral", ["Thanks for the referral", "We'll reach out within one business day and keep you posted."]),
  quick("healthcare.patient-referral-short", "healthcare", "Short patient referral", ["lead"], "A provider's quick referral of a new patient.", "referral", "care", [text("Patient's name", { required: true }), date("Patient's date of birth", { required: true }), text("Reason for referral", { required: true }), fullName("Your name"), email("Your email")], "Send referral", ["Thanks, we got it", "We'll contact the patient within two business days."], { phi: true, version: 2 }),

  // Partner application
  tpl("saas.partner-interest", "saas", "Partner interest", ["lead", "application"], "Tap what you do, and slide in how many clients you serve.", {
    cats: "partner", teams: "sales founders", also: ["agency"], added: "2026-11-08",
    parts: [
      ["What you do",
        one("Which are you?", ["An agency", "A reseller", "A software maker", "Something else"], { required: true }), slider("Clients you look after", 0, 300),
        one("How soon could we start?", ["This month", "This quarter", "Later"]),
      ],
      ["Your company", company("Company", { required: true }), website(), email()],
    ],
    submit: "Ask about partnering", end: ["Thanks for your interest", "Our partner team will reply within a week."],
  }),
  quick("ecommerce.wholesale-interest", "ecommerce", "Wholesale interest", ["lead", "application"], "Stores ask to carry your products.", "partner", "sales", [company("Store name", { required: true }), website("Store website"), fullName(), email()], "Get wholesale terms", ["Thanks for your interest", "We'll email our wholesale terms within one business day."], { also: ["retail", "food"] }),
  quick("media.creator-collab", "media", "Creator collab request", ["lead", "application"], "Creators and brands ask to work together.", "partner", "marketing", [text("Your channel or handle", { required: true }), long("Your idea"), fullName(), email()], "Pitch my collab", ["Thanks, we got it", "We'll reply if it's a fit."]),

  // Content download
  quick("general.get-the-guide", "general", "Get the guide", ["lead"], "Email for a free guide.", "content-download", "marketing", [text("First name"), email(), jobTitle()], "Get the guide", ["It's on its way", "Check your inbox for the guide."], { also: ["saas", "consulting"] }),
  tpl("finance.free-checklist", "finance", "Free checklist download", ["lead"], "Tap the checklist you want and get it by email.", {
    cats: "content-download", teams: "marketing", also: ["accounting"], added: "2026-11-08",
    parts: [
      ["Your checklist",
        one("Which checklist would you like?", ["Buying a first home", "Getting out of debt", "Starting to invest", "Tax season"], { required: true }),
        one("When do you plan to start?", ["Now", "In a few months", "Next year"]),
      ],
      ["Your email", email("Email")],
    ],
    submit: "Send it to me", end: ["It's on its way", "Check your inbox."],
  }),
  tpl("education.course-syllabus", "education", "Course syllabus request", ["lead"], "Ask for a syllabus in one line.", {
    cats: "content-download", teams: "marketing teachers", added: "2026-11-08",
    parts: [
      ["The course",
        text("Course", { required: true, key: "course", placeholder: "course name" }),
        drop("When you'd start", ["this fall", "this spring", "this summer", "next year"], { key: "start", placeholder: "when" }),
      ],
      ["You", fullName(), email("Email")],
    ],
    say: ["Please send me the syllabus for {course}.", "I'd start {start}.", "I'm {name}, and my email is {email}."],
    submit: "Send the syllabus", end: ["It's on its way", "Check your inbox for the syllabus."],
  }),

  // Newsletter
  tpl("media.newsletter-short", "media", "Newsletter sign-up", ["lead"], "Thumbs up what you like to read.", {
    cats: "newsletter", teams: "marketing", added: "2026-11-08",
    parts: [
      ["What you like", thumbs("Morning headlines"), thumbs("Long weekend reads"), thumbs("Interviews")],
      ["Your email", email("Email")],
    ],
    submit: "Subscribe", end: ["You're subscribed", "Watch your inbox for the first issue."],
  }),
  tpl("nonprofit.updates-list", "nonprofit", "Join our updates", ["lead"], "Pick what to hear about, in one sentence.", {
    cats: "newsletter", teams: "marketing volunteers", also: ["faith"], added: "2026-11-08",
    parts: [
      ["What you'd like to hear",
        drop("What to hear about", ["volunteer days", "where the money goes", "events", "everything"], { required: true, key: "news", placeholder: "what" }),
        drop("How often", ["every month", "a few times a year"], { required: true, key: "often", placeholder: "how often" }),
      ],
      ["Your email", email("Email")],
    ],
    say: ["Keep me posted on {news}, {often}.", "Write to me at {email}."],
    submit: "Join the list", end: ["You're on the list", "Thanks for staying in touch."],
  }),
  tpl("food.recipe-club", "food", "Recipe club", ["lead"], "Tap how you cook, and get recipes that fit.", {
    cats: "newsletter", teams: "marketing", added: "2026-11-08",
    parts: [
      ["How you cook",
        many("What do you like to cook?", ["Pasta", "Soups", "Grilling", "Baking", "One-pan dinners"], { required: true }),
        one("Time you have on a weeknight", ["15 minutes", "Half an hour", "An hour or more"], { required: true }), many("We don't eat", ["Meat", "Fish", "Dairy", "Nuts"]),
      ],
      ["Your email", email("Email")],
    ],
    submit: "Join the club", end: ["Welcome to the club", "Your first recipe is on its way."],
  }),
];
