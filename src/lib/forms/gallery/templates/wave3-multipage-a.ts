// Wave 3, plain multi-page forms (docs/template-wave3-plan.md Part 3): 3 to 6 titled pages, no welcome screen or
// photo, opening on page 1 with a progress bar. Leads, Booking, Orders, Apply and Events.
import type { FormTemplate } from "../types.ts";
import { fullName, email, phone, company, website, jobTitle, address, text, long, num, money, url, email2, one, many, yesno, agree, matrix, date, time, range, file, files, sign, products, WEEK, times, slider, when, TEAM_SIZE, TIMELINE, BUDGET, HEARD, CONTACT_PREF, DAYPART, go, tpl } from "./build.ts";
import { calc } from "./calcKit.ts";

const ADDED = "2026-11-08";

export const WAVE3_MULTIPAGE_A: FormTemplate[] = [
  // Leads and sales
  tpl("general.contact-with-routing", "general", "Full contact form with routing", ["lead", "request"], "Direct sales, support and billing inquiries to the right team with relevant questions.", {
    cats: "contact lead-generation",
    teams: "sales support",
    added: ADDED,
    resume: true,
    pages: [
      {
        title: "Your question",
        fields: [one("What is your inquiry about?", ["Sales", "Support", "Billing"], { required: true, key: "topic", save: "contact_topic" })],
        jumps: [go("topic", "is", "Support", "Support"), go("topic", "is", "Billing", "Billing")],
      },
      { title: "Sales", fields: [one("Team size", TEAM_SIZE), one("Timeline", TIMELINE), long("What are you looking for?")], skip: go("topic", "is", "Sales", "Message") },
      { title: "Support", fields: [text("Your product or plan"), one("How urgent is it?", ["Not urgent", "Affecting our work", "Preventing our work"], { required: true }), files("Screenshots")], skip: go("topic", "is", "Support", "Message") },
      { title: "Billing", fields: [text("Invoice number"), one("What is the billing issue?", ["Incorrect amount", "Problem with card payment", "Receipt needed", "Other"], { required: true })] },
      { title: "Message", fields: [long("Your message", { required: true }), one("Preferred contact method", CONTACT_PREF)] },
      { title: "About you", fields: [fullName(), email(), phone(), company()] },
    ],
    submit: "Send message",
    end: ["Your message has been received", "The appropriate team member will reply within one business day."],
  }),
  tpl("agency.website-quote-with-scope", "agency", "Website quote with scope pages", ["lead", "request"], "Collect the pages, features, content and budget needed to quote a website project.", {
    cats: "quote estimate",
    teams: "sales",
    added: ADDED,
    also: ["creative"],
    resume: true,
    pages: [
      { title: "Website pages", fields: [one("How many pages do you need?", ["1 to 5", "6 to 15", "16 to 40", "More than 40"], { required: true }), many("Which pages would you like to include?", ["Home", "About", "Services", "Blog", "Online shop", "Contact"]), yesno("Do you need an online shop?", { key: "shop" })], skip: go("shop", "is", false, "Content") },
      { title: "Online shop", fields: [num("Approximate number of products"), many("Payment methods to accept", ["Cards", "PayPal", "Apple Pay", "Invoices"])] },
      { title: "Content", fields: [one("Who will write the website text?", ["Our team", "Your agency", "Both"], { required: true }), yesno("Do you need photography?"), yesno("Do you have a logo?")] },
      { title: "Budget and timing", fields: [one("Approximate budget", BUDGET, { required: true }), one("Preferred timeline", TIMELINE), long("Is there anything else we should know?")] },
      { title: "About you", fields: [fullName(), email(), company(), website("Current website")] },
    ],
    submit: "Request quote",
    end: ["Your quote request has been received", "We will email you a quote within two business days."],
  }),
  tpl("consulting.consultation-background-goals", "consulting", "Consultation with background and goals", ["lead", "booking"], "Collect a prospect's background, goals and previous efforts before a first call.", {
    cats: "consultation qualify",
    teams: "sales founders",
    added: ADDED,
    also: ["coaching"],
    pages: [
      { title: "Background", fields: [one("Team size", TEAM_SIZE, { required: true }), text("Industry"), long("How would you describe your current situation?", { required: true })] },
      { title: "Goals", fields: [long("What would you like to achieve in the next year?", { required: true }), many("Areas of focus", ["Growth", "Operations", "Hiring", "Finance", "Strategy"]), yesno("Have you worked with a consultant before?", { key: "before" })] },
      { title: "Previous efforts", fields: [long("What have you tried, and what were the results?", { show: when("before", "is", true) }), one("Approximate budget", BUDGET), one("When would you like to start?", TIMELINE)] },
      { title: "About you", fields: [fullName(), email(), company(), jobTitle()] },
    ],
    submit: "Request consultation",
    end: { title: "Your consultation request has been received", text: "We will contact you within one business day to schedule your first call." },
  }),
  tpl("saas.partner-application-references", "saas", "Partner application with references", ["application", "lead"], "Collect company details, services and two references from partner program applicants.", {
    cats: "partner application",
    teams: "sales founders",
    added: ADDED,
    also: ["agency"],
    resume: true,
    pages: [
      { title: "Partnership", fields: [one("Partner type", ["Agency", "Reseller", "Technology", "Referral"], { required: true }), many("Services you offer", ["Setup", "Training", "Custom development", "Support"], { show: when("Partner type", "any", ["Agency", "Reseller"]) }), num("Number of clients you currently serve", { show: when("Partner type", "any", ["Agency", "Reseller"]) })] },
      { title: "References", fields: [text("Reference 1: name and company", { required: true }), email2("Reference 1 email", { required: true }), text("Reference 2: name and company"), email2("Reference 2 email", { show: when("Reference 2: name and company", "answered") })] },
      { title: "Your company", fields: [fullName(), email(), company("Company", { required: true }), website(), one("Team size", TEAM_SIZE)] },
      { title: "Final details", fields: [long("Why would you like to partner with us?", { required: true }), agree("I agree to the partner program terms.")] },
    ],
    submit: "Submit application",
    end: ["Your application has been received", "Our partner team will reply within a week."],
  }),
  tpl("general.referral-program-signup", "general", "Referral program sign-up", ["lead", "registration"], "Let customers join your referral program and submit their first referral.", {
    cats: "referral signup",
    teams: "marketing sales",
    added: ADDED,
    also: ["finance", "fitness"],
    pages: [
      { title: "Reward details", fields: [one("Preferred reward", ["Account credit", "Gift card", "Cash by bank transfer"], { required: true, key: "reward" }), email2("Email address for payouts", { show: when("reward", "not", "Account credit") })] },
      { title: "Your first referral", fields: [yesno("Would you like to refer someone now?", { key: "now", required: true }), text("Name of the person you are referring", { show: when("now", "is", true) }), email2("Email of the person you are referring", { show: when("now", "is", true) })] },
      { title: "About you", fields: [fullName(), email("Email"), phone()] },
      { title: "Terms", fields: [one("How did you hear about the program?", HEARD), agree("I agree to the referral program terms.")] },
    ],
    submit: "Join program",
    end: ["Thank you for joining our referral program", "We will email you your referral link."],
  }),

  // Booking
  tpl("fitness.group-class-booking", "fitness", "Group class booking", ["booking", "registration"], "Let organizers book a group class and share the group's size, level and needs.", {
    cats: "class booking",
    teams: "operations sales",
    added: ADDED,
    also: ["wellness"],
    pages: [
      { title: "Group details", fields: [fullName("Organizer's name"), email("Email"), phone(), num("Number of people in the group", { required: true, min: 2, max: 40 })] },
      { title: "Class details", fields: [one("Type of class", ["Yoga", "Spin", "Bootcamp", "Pilates", "Dance"], { required: true }), date("Preferred date", { required: true, half: true }), one("Preferred time", DAYPART, { required: true }), one("Typical experience level of the group", ["Beginner", "Some experience", "Experienced"])] },
      { title: "Additional details", fields: [yesno("Will your group need mats or equipment?"), yesno("Is this class for a party or celebration?", { key: "party" }), text("What is the occasion?", { show: when("party", "is", true) })] },
      { title: "Health and waivers", fields: [long("Injuries or needs the instructor should know about"), agree("Everyone in the group will sign a waiver before class.")] },
    ],
    submit: "Request booking",
    end: ["Your booking request has been sent", "We will email you to confirm your class."],
  }),
  tpl("hospitality.multi-room-reservation", "hospitality", "Multi-room reservation", ["booking"], "Let groups request several rooms at once and assign guests to each room.", {
    cats: "reservation booking",
    teams: "operations sales",
    added: ADDED,
    pages: [
      { title: "Stay details", fields: [range("Check-in and check-out dates", { required: true }), num("Rooms", { required: true, min: 2, max: 30 }), num("Total number of guests", { required: true })] },
      { title: "Rooms", fields: [many("Room types", ["King", "Two queens", "Suite", "Accessible room"], { required: true }), long("Which guests will stay in each room?"), yesno("Would you like adjoining or nearby rooms?")] },
      { title: "Additional services", fields: [many("Optional services", ["Breakfast", "Parking", "Airport shuttle", "Late checkout"]), time("Expected arrival time")] },
      { title: "Contact details", fields: [fullName(), email("Email"), phone("Phone", { required: true }), text("Company or group name")] },
    ],
    submit: "Request rooms",
    end: ["Your reservation request has been sent", "We will email you to confirm your rooms and rate."],
  }),
  tpl("wellness.recurring-appointment-setup", "wellness", "Recurring appointment setup", ["booking"], "Let clients choose a regular appointment time, length and frequency.", {
    cats: "appointment booking",
    teams: "operations care",
    added: ADDED,
    also: ["beauty", "healthcare"],
    pages: [
    { title: "Appointment schedule", fields: [
      times("Which appointment times suit you?", ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"], ["Morning", "Midday", "Afternoon", "Evening"], { required: true, key: "slots" }),
      one("Frequency", ["Every week", "Every two weeks", "Every month"], { required: true }),
      one("Appointment length", ["30 minutes", "45 minutes", "60 minutes", "90 minutes"]),
      date("Preferred date of first appointment"),
    ] },
    { title: "About you", fields: [
      text("Service", { required: true }), text("Preferred provider"), fullName(), email("Email"), phone("Phone", { required: true }),
      one("Preferred reminder method", ["Text message", "Email", "Both"]), agree("I understand missed appointments may be charged."),
    ] },
  ],
    submit: "Request appointments",
    end: ["Your appointment request has been sent", "We will email your schedule to confirm."],
  }),
  tpl("general.callback-with-case-details", "general", "Callback with case details", ["booking", "request"], "Let customers request a call and provide case details in advance.", {
    cats: "callback request",
    teams: "support sales",
    added: ADDED,
    also: ["insurance", "legal"],
    pages: [
      { title: "About you", fields: [fullName(), email("Email"), phone("Phone", { required: true }), text("Account or case number")] },
      { title: "Case details", fields: [one("Reason for the call", ["New issue", "Existing case", "Billing", "Other"], { required: true }), long("Please describe the issue", { required: true }), files("Supporting files or photos")] },
      { title: "Call preferences", fields: [date("Preferred day", { required: true, half: true }), one("Preferred time of day", DAYPART, { required: true }), one("Preferred language", ["English", "Spanish", "Other"]), yesno("May we leave a voicemail?")] },
    ],
    submit: "Request call",
    end: ["Your call request has been received", "We will call you at the time you selected."],
  }),

  // Orders and payments
  tpl("manufacturing.bulk-order-delivery", "manufacturing", "Bulk order with delivery", ["order", "request"], "Collect items, quantities, delivery and billing details for a bulk order.", {
    cats: "order quote",
    teams: "sales operations",
    added: ADDED,
    also: ["food", "retail"],
    resume: true,
    pages: [
      { title: "Order items", fields: [long("Items and quantities", { required: true, placeholder: "SKU or item name, followed by quantity" }), file("Order sheet upload"), yesno("Is this a repeat order?")] },
      { title: "Delivery", fields: [one("Delivery or pickup", ["Delivery", "Pickup"], { required: true, key: "how" }), address("Delivery address", { show: when("how", "is", "Delivery") }), date("Requested delivery or pickup date", { required: true }), yesno("Does the address have a loading dock?", { show: when("how", "is", "Delivery") })] },
      { title: "Billing", fields: [one("Payment method", ["Card", "Invoice, net 30", "Bank transfer"], { required: true }), text("PO number"), long("Additional notes")] },
      { title: "Business details", fields: [fullName(), email(), company("Company", { required: true }), phone("Phone", { required: true })] },
    ],
    submit: "Place order",
    end: ["Your order has been received", "We will email you a confirmation and total within one business day."],
  }),
  tpl("events.sponsorship-order", "events", "Event sponsorship order", ["order"], "Let companies choose a sponsorship level and add-ons and submit their logo.", {
    cats: "sponsorship order",
    teams: "events sales",
    added: ADDED,
    also: ["nonprofit", "sports"],
    pages: [
      { title: "Sponsorship level", fields: [one("Preferred level", ["Gold, $10,000", "Silver, $5,000", "Bronze, $2,500"], { required: true }), many("Add-ons", ["Booth", "Speaking slot", "Logo on lanyards", "Social media post"])] },
      { title: "Logo details", fields: [file("Logo file", { required: true }), text("Company name as it should appear", { required: true }), url("Website link for the logo")] },
      { title: "Your company", fields: [fullName(), email(), company("Company", { required: true }), website()] },
      { title: "Billing details", fields: [text("Billing contact"), email2("Billing email", { required: true }), text("PO number"), agree("I agree to the sponsor terms.")] },
    ],
    submit: "Place order",
    end: ["Thank you for your sponsorship", "We will email you the invoice and next steps."],
  }),
  tpl("ecommerce.subscription-setup-preferences", "ecommerce", "Subscription setup with preferences", ["order"], "Collect plan, taste preferences and delivery details for a subscription box.", {
    cats: "subscription order",
    teams: "sales success",
    added: ADDED,
    also: ["food", "retail"],
    pages: [
      { title: "Your plan", fields: [one("Box size", ["Small", "Medium", "Large"], { required: true }), one("Delivery frequency", ["Every week", "Every two weeks", "Every month"], { required: true }), yesno("Is this subscription a gift?", { key: "gift" })], skip: go("gift", "is", false, "Taste preferences") },
      { title: "Gift details", fields: [text("Recipient's name", { required: true }), email2("Recipient's email"), long("Gift message")] },
      { title: "Taste preferences", fields: [many("Which flavors do you enjoy?", ["Sweet", "Savory", "Spicy", "Healthy", "No preference"]), text("Allergies or items to exclude")] },
      { title: "Delivery details", fields: [fullName(), email("Email"), address("Delivery address", { required: true }), date("Preferred first delivery date")] },
    ],
    submit: "Start subscription",
    end: ["Your subscription has been received", "We will email you your first box date and a payment link."],
  }),

  // Apply and join
  tpl("hr.full-job-application", "hr", "Full job application with experience pages", ["application"], "Collect an applicant's desired role, work history, education and references.", {
    cats: "job-application application",
    teams: "recruiting hr",
    added: ADDED,
    also: ["general"],
    resume: true,
    pages: [
      { title: "About you", fields: [fullName(), email("Email"), phone("Phone", { required: true }), text("City and state")] },
      { title: "Position", fields: [text("Position you are applying for", { required: true }), one("Type of employment", ["Full time", "Part time", "Contract"]), date("Earliest start date"), money("Desired compensation")] },
      { title: "Work experience", fields: [text("Most recent job title"), text("Most recent employer", { show: when("Most recent job title", "answered") }), long("What were your main responsibilities?", { show: when("Most recent job title", "answered") }), num("Years of experience in this field", { show: when("Most recent job title", "answered") })] },
      { title: "Education", fields: [one("Highest level of education", ["High school", "Some college credit", "Associate degree", "Bachelor's degree", "Master's degree or higher"], { key: "highest_level" }), text("School and field of study", { show: when("Highest level of education", "any", ["Some college credit", "Associate degree", "Bachelor's degree", "Master's degree or higher"]) }), many("Certifications or licenses", ["Driver's license", "First aid", "Trade license", "Other"])] },
      { title: "References and files", fields: [file("Resume", { required: true }), text("Reference's name, phone and relationship to you"), agree("All information I have provided is true.")] },
    ],
    submit: "Submit application",
    end: ["Your application has been received", "We will email you about next steps."],
  }),
  tpl("education.program-enrollment-guardian", "education", "Program enrollment with guardian page", ["registration"], "Enroll a student with guardian contacts, health information and authorized pickup.", {
    cats: "enrollment registration",
    teams: "teachers",
    added: ADDED,
    also: ["sports"],
    pages: [
      { title: "Student information", fields: [text("Student's name", { required: true }), date("Date of birth", { required: true }), one("Grade level", ["Kindergarten", "Grades 1 to 2", "Grades 3 to 5", "Grades 6 to 8", "Grades 9 to 12"], { required: true }), text("Program name", { required: true })] },
      { title: "Parent or guardian", fields: [fullName("Parent or guardian name"), email("Email"), phone("Phone", { required: true }), text("Second contact name and phone")] },
      { title: "Health information", fields: [yesno("Does the student have any allergies or medical needs?", { key: "health", required: true }), long("Please describe what staff should know", { show: when("health", "is", true) })] },
      { title: "Pickup and agreement", fields: [long("Who is authorized to pick up the student?", { required: true }), agree("I agree to the program rules."), sign("Parent or guardian signature")] },
    ],
    submit: "Submit enrollment",
    end: ["Your enrollment is complete", "We will email you the start date and a list of what to bring."],
  }),
  tpl("general.membership-application-references", "general", "Membership application with references", ["application"], "Accept applications to a club or association with two member references.", {
    cats: "membership application",
    teams: "operations volunteers",
    added: ADDED,
    also: ["nonprofit", "sports"],
    pages: [
      { title: "Membership", fields: [one("Membership type", ["Individual", "Couple", "Family", "Student"], { required: true }), long("Why would you like to join?"), many("How would you like to participate?", ["Events", "Committees", "Volunteering", "Classes"])] },
      { title: "References", fields: [text("First member reference", { required: true }), text("Second member reference")] },
      { title: "About you", fields: [fullName(), email("Email"), phone(), address()] },
      { title: "Agreement", fields: [agree("I agree to the club's rules and dues."), sign("Signature")] },
    ],
    submit: "Submit application",
    end: ["Your application has been received", "The membership committee will email you."],
  }),
  tpl("nonprofit.volunteer-application-availability", "nonprofit", "Volunteer application with availability", ["application"], "Collect volunteers' interests, skills and availability.", {
    cats: "volunteer application",
    teams: "volunteers",
    added: ADDED,
    also: ["faith", "education"],
    pages: [
    { title: "Volunteer interests", fields: [
      many("Which areas would you like to help with?", ["Events", "Tutoring", "Food bank", "Office work", "Driving"], { required: true }),
      long("Skills you would like to share"),
    ] },
    { title: "Availability", fields: [
      times("When are you usually available?", WEEK, DAYPART, { required: true, key: "free_times" }),
      one("How often would you like to volunteer?", ["Weekly", "Monthly", "Occasionally"], { key: "how_often" }), date("Preferred start date"),
    ] },
    { title: "About you", fields: [
      fullName(), email("Email"), phone("Phone", { required: true }), one("Age range", ["Under 18", "18 to 25", "26 to 64", "65 or older"], { required: true, key: "age" }),
      text("Parent or guardian name", { required: true, show: { key: "age", op: "is", value: "Under 18" } }),
      yesno("May we run a background check?", { required: true }), agree("I agree to the volunteer guidelines."),
    ] },
  ],
    submit: "Submit application",
    end: ["Thank you for your application", "Our volunteer coordinator will email you."],
  }),
  tpl("general.vendor-onboarding-documents", "general", "Vendor onboarding with documents", ["application"], "Collect company, contact, payment and tax information from a new vendor.", {
    cats: "vendor client-onboarding",
    teams: "finance operations",
    added: ADDED,
    also: ["manufacturing", "construction"],
    pages: [
      { title: "Company information", fields: [company("Legal company name", { required: true }), website(), address("Business address", { required: true })] },
      { title: "Contacts", fields: [fullName("Primary contact"), email(), phone(), email2("Billing email")] },
      { title: "Payment details", fields: [one("Preferred payment method", ["Bank transfer", "Check", "Card"], { required: true }), one("Payment terms", ["Net 15", "Net 30", "Net 45"])] },
      { title: "Documents", fields: [file("W-9 or tax form", { required: true }), file("Proof of insurance"), agree("The information I have provided is true.")] },
    ],
    submit: "Submit vendor details",
    end: ["Your vendor details have been received", "Our finance team will email you when your account is set up."],
  }),

  // Events
  tpl("events.wedding-rsvp-meals-travel", "events", "Wedding RSVP with meals and travel", ["registration"], "Collect wedding RSVPs, meal choices for each guest and travel plans.", {
    cats: "wedding rsvp",
    teams: "personal events",
    added: ADDED,
    also: ["personal"],
    pages: [
      {
        title: "Your RSVP",
        fields: [fullName(), email("Email"), one("Will you be able to join us?", ["Yes", "No"], { required: true, key: "coming" }), num("Number of guests, including you", { min: 1, max: 6, show: when("coming", "is", "Yes") })],
        skip: go("coming", "is", "No", "A message for the couple"),
      },
      { title: "Meals", fields: [one("Your meal choice", ["Chicken", "Fish", "Vegetarian"], { required: true }), long("Meal choices for your guests"), text("Food allergies")] },
      { title: "Travel", fields: [yesno("Do you need a hotel room?", { key: "hotel" }), range("Number of hotel nights", { show: when("hotel", "is", true) }), yesno("Will you be taking the shuttle?")] },
      { title: "A message for the couple", fields: [text("Song request"), long("Your message to the couple")] },
    ],
    submit: "Send RSVP",
    end: ["Thank you for your RSVP", "Your response has been saved."],
  }),
  tpl("saas.webinar-series-signup", "saas", "Webinar series sign-up", ["registration", "lead"], "Let attendees register for sessions in a webinar series and share their interests.", {
    cats: "webinar event-registration",
    teams: "marketing",
    added: ADDED,
    also: ["general", "finance"],
    pages: [
      { title: "Sessions", fields: [many("Which sessions would you like to attend?", ["Part 1: The basics", "Part 2: Advanced topics", "Part 3: Live questions and answers"], { required: true }), yesno("I would like to receive the recordings")] },
      { title: "Your questions", fields: [long("What would you like to learn?"), one("How did you hear about this series?", HEARD)] },
      { title: "About you", fields: [fullName(), email(), company(), jobTitle()] },
    ],
    submit: "Register",
    end: ["Your registration is confirmed", "We will email you a link before each session."],
  }),
  tpl("events.speaker-submission-abstract", "events", "Speaker submission with abstract", ["application"], "Collect talk proposals with an abstract, length, technical level and speaker details.", {
    cats: "speaker application", teams: "events", also: ["education", "saas"], added: ADDED, comes: "multi",
    parts: [
      ["Talk details", text("Title of the talk", { required: true }), long("Abstract", { required: true }), slider("Time needed", 10, 60, { required: true, step: 5, unit: "minutes" })],
      ["Session format",
        slider("How technical is your talk?", 1, 10, { help: "1 is for everyone, 10 is for experts." }), slider("How much of your talk will be a live demo?", 0, 100, { step: 10, unit: "%" }),
        text("What will attendees learn from your talk?"),
      ],
      ["About the speaker", long("Speaker biography", { required: true }), file("Speaker photo"), url("LinkedIn or website")],
      ["Contact details", fullName(), email(), company(), jobTitle()],
    ],
    submit: "Submit proposal", end: ["Your talk proposal has been received", "We will email you when the program is finalized."],
  }),
  tpl("events.exhibitor-booth-extras", "events", "Exhibitor booth booking", ["order", "application"], "Let exhibitors book booth space and order furniture, power and extra badges.", {
    cats: "exhibitor order",
    teams: "events sales",
    added: ADDED,
    also: ["manufacturing"],
    pages: [
    { title: "Booth selection", fields: [
      products("Booth space", { "10 by 10 booth": 1200, "10 by 20 booth": 2200, "Corner upgrade": 300 }, { required: true, key: "booth" }),
      products("Furniture and power", { "Table with cloth": 65, "Chair": 18, "TV screen": 240, "Power outlet": 95, "Additional badge": 25 }, { key: "extras" }),
      calc("Order total", "total", "ifempty({booth}, 0) + ifempty({extras}, 0)"),
    ] },
    { title: "Your company", fields: [
      company("Company", { required: true }), text("Products or services you will exhibit", { required: true }), website(),
      fullName(), email(),
    ] },
    { title: "Terms", fields: [agree("I agree to the exhibitor rules."), sign("Signature")] },
  ],
    submit: "Book booth",
    end: ["Your booking has been received", "We will email you your invoice and floor plan."],
  }),
  tpl("personal.party-planning-brief", "personal", "Party planning brief", ["request", "intake"], "Collect the occasion, date, guest count and services needed to plan a party.", {
    cats: "party brief", teams: "personal events", also: ["events"], added: ADDED, comes: "multi",
    parts: [
      ["Party details",
        text("What is the occasion?", { required: true }), date("Date of the party", { required: true, half: true }), text("Party location", { half: true }),
        slider("Expected number of guests", 5, 200, { required: true }),
      ],
      ["Services needed", matrix("Which services would you like help with?", ["Food", "Cake", "Music", "Decorations", "Games", "Photos"], ["Already arranged", "Help needed", "Not needed"], { required: true })],
      ["Theme and budget", text("Preferred colors or theme"), money("Approximate party budget"), fullName(), email("Email"), phone()],
    ],
    submit: "Submit brief", end: ["Your party brief has been received", "We will email you ideas and a quote."],
  }),
];

