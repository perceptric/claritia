// Wave 3, simple forms: Apply and join, and Events (docs/template-wave3-plan.md Part 2).
import { fullName, email, phone, company, address, text, long, num, money, url, phone2, one, many, drop, rank, yesno, matrix, scale, date, file, products, rows, DAYS, WEEK, times, slider, between, when, tpl, quick } from "./build.ts";
import { calc } from "./calcKit.ts";

export const WAVE3_APPLY = [
  // Application
  tpl("general.short-application", "general", "Short application", ["application"], "Collect a brief application covering the role, qualifications and start date.", {
    cats: "application", teams: "operations", also: ["nonprofit", "education"], added: "2026-11-08",
    parts: [
      ["Your application",
        text("Role or program", { required: true, key: "role", placeholder: "the role or program" }),
        text("Your qualifications", { required: true, key: "why", placeholder: "I have five years of experience" }), date("Available start date", { key: "start" }),
      ],
      ["Your information", fullName(), email("Email")],
    ],
    say: ["My name is {name}, and I am applying for {role}.", "I am a strong candidate because {why}.", "I am available to start on {start}. My email is {email}."],
    submit: "Submit application", end: ["Your application has been received", "We will email you about the next steps."],
  }),
  tpl("education.program-interest", "education", "Program interest form", ["application"], "Ask prospective students which program, start date and study format they prefer.", {
    cats: "application", teams: "teachers", added: "2026-11-08",
    parts: [
      ["The program",
        one("Which program are you interested in?", ["Nursing", "Business", "Computer science", "Teaching", "Not sure yet"], { required: true }),
        one("When would you like to begin?", ["This fall", "Next spring", "Next fall"], { required: true }),
      ],
      ["Your information", one("How would you prefer to study?", ["On campus", "Online", "Evening classes"]), fullName(), email("Email")],
    ],
    submit: "Request program details", end: ["Thank you for your interest", "We will email you the full application."],
  }),
  quick("creative.residency-interest", "creative", "Residency interest", ["application"], "Let artists express interest in a residency and share their portfolio.", "application", "operations", [url("Portfolio link", { required: true }), one("Primary medium", ["Painting", "Photography", "Writing", "Music", "Other"]), fullName(), email("Email")], "Submit interest", ["Thank you for your interest", "We will email you when applications open."]),
  tpl("finance.account-interest", "finance", "Account interest", ["application", "lead"], "Ask how a customer plans to use an account so you can suggest a suitable one.", {
    cats: "application", teams: "sales", added: "2026-11-08",
    parts: [
      ["Intended use", slider("Planned opening deposit", 0, 50000, { required: true, format: "money", step: 250 }), slider("Expected card payments per month", 0, 200, { step: 5 })],
      ["Your information", one("Who will the account be for?", ["Myself", "Myself and a partner", "My child", "My business"], { required: true }), fullName(), email("Email")],
    ],
    submit: "Request account information", end: ["Your inquiry has been received", "We will email you the next steps."],
  }),

  // Job application
  tpl("hr.express-interest-in-a-role", "hr", "Express interest in a role", ["application"], "Collect a candidate's experience, desired pay and resume for a role.", {
    cats: "job-application", teams: "recruiting", also: ["general"], added: "2026-11-08",
    parts: [
      ["The role",
        text("Role you're interested in", { required: true }), slider("Years of relevant experience", 0, 40, { required: true, unit: "years" }),
        between("Desired pay ($ thousands)", 30, 250, { step: 5 }),
      ],
      ["Your information", file("Resume", { required: true }), fullName(), email("Email")],
    ],
    submit: "Submit interest", end: ["Thank you for your interest", "We will email you if there is a suitable match."],
  }),
  tpl("food.kitchen-job-quick-apply", "food", "Kitchen job quick apply", ["application"], "Collect a kitchen applicant's preferred job, experience and available shifts.", {
    cats: "job-application", teams: "recruiting operations", also: ["hospitality"], added: "2026-11-08",
    parts: [
      ["Your shifts",
        times("Shifts you are available to work", WEEK, ["Breakfast", "Lunch", "Dinner"], { required: true }),
        one("Which position are you applying for?", ["Line cook", "Prep cook", "Dishwasher", "Server"], { required: true }),
      ],
      ["Your information", one("Have you worked in a kitchen before?", ["Yes", "No"]), fullName(), email("Email"), phone("Phone", { required: true })],
    ],
    submit: "Submit application", end: ["Thank you for applying", "We will call you if there is a suitable match."],
  }),
  tpl("retail.store-job-quick-apply", "retail", "Store job quick apply", ["application"], "Collect a store applicant's availability, preferred hours and location.", {
    cats: "job-application", teams: "recruiting", added: "2026-11-08",
    parts: [
      ["The work",
        matrix("Are you able to do the following?", ["Work weekends", "Stand for a whole shift", "Lift 30 pounds", "Open or close the store"], ["Yes", "No"], { required: true }),
        slider("Preferred hours per week", 5, 40, { required: true, unit: "hours" }),
      ],
      ["Your information", drop("Preferred store location", ["Downtown", "Shopping mall", "Airport road"]), fullName(), email("Email"), phone("Phone", { required: true })],
    ],
    submit: "Submit application", end: ["Thank you for applying", "We will contact you soon."],
  }),

  // Membership
  tpl("general.membership-interest", "general", "Membership interest", ["application", "lead"], "Ask prospective members which membership and benefits interest them.", {
    cats: "membership", teams: "operations", also: ["nonprofit", "sports"], added: "2026-11-08",
    parts: [
      ["Your membership",
        one("Which membership are you interested in?", ["Basic", "Plus", "Family"], { required: true }),
        many("Which benefit would you use most?", ["Our facilities", "Events", "Classes", "Discounts"], { required: true }),
      ],
      ["Your information", fullName(), email("Email")],
    ],
    submit: "Request membership details", end: ["Thank you for your interest", "We will email you the details."],
  }),
  quick("fitness.gym-join-request", "fitness", "Gym join request", ["application"], "Let new members choose a gym plan and a start date.", "membership", "sales operations", [one("Membership plan", ["Monthly", "Annual", "Class pack"], { required: true }), date("Start date"), fullName(), email("Email")], "Request membership", ["Your membership request has been received", "We will email you to complete your registration."]),
  tpl("real_estate.hoa-member-info", "real_estate", "HOA member info", ["application"], "Collect household and vehicle details from members of a homeowners association.", {
    cats: "membership", teams: "operations", added: "2026-11-08",
    parts: [
      ["Your home",
        text("Lot or house number", { required: true }), rows("Household members", ["Name", "Phone:phone", "Email:email"], "Add a person", { required: true }),
        rows("Vehicles", ["Make and model", "License plate"], "Add a car"),
      ],
      ["Your information", one("Do you own or rent?", ["Own", "Rent"]), fullName(), email("Email"), phone()],
    ],
    submit: "Submit information", end: ["Your information has been received", "Welcome to the neighborhood."],
  }),

  // Enrollment
  quick("education.enroll-in-one-class", "education", "Enroll in one class", ["registration"], "Collect a student's details to enroll in a single class.", "enrollment", "teachers", [fullName("Student name"), email("Email"), text("Class name", { key: "class", required: true })], "Enroll", ["You are enrolled", "We will email you the class details."]),
  quick("sports.camp-enrollment-short", "sports", "Short camp enrollment", ["registration"], "Collect a camper's name, age and preferred week, with a parent's email.", "enrollment", "teachers volunteers", [fullName("Camper's name"), email("Parent email"), num("Camper's age", { key: "age", required: true }), one("Camp week", ["Week 1", "Week 2", "Week 3", "Week 4"], { required: true })], "Enroll", ["Your camper is enrolled", "We will email you a list of what to bring."]),
  tpl("healthcare.program-enrollment", "healthcare", "Wellness program enrollment", ["registration"], "Let patients join a wellness program and choose times for check-in calls.", {
    cats: "enrollment", teams: "care", also: ["wellness"], added: "2026-11-08",
    parts: [
      ["The program",
        one("Which program would you like to join?", ["Better sleep", "Physical activity", "Healthy eating", "Quitting smoking"], { required: true }),
        times("Preferred times for a check-in call", DAYS, ["Morning", "Midday", "Evening"], { required: true }),
      ],
      ["Your information", fullName(), email("Email")],
    ],
    submit: "Enroll", end: ["You are enrolled", "We will email you the details of your first check-in."],
  }),

  // Registration
  tpl("general.quick-registration", "general", "Quick registration", ["registration"], "Register attendees for a session and note whether it is their first time.", {
    cats: "registration", teams: "events operations", also: ["events"], added: "2026-11-08",
    parts: [
      ["Your place", one("Which session would you like to attend?", ["Morning", "Afternoon", "Both"], { required: true }), one("Is this your first time attending?", ["Yes", "No, I have attended before"])],
      ["Your information", fullName(), email("Email")],
    ],
    submit: "Register", end: ["You are registered", "We will email you a confirmation."],
  }),
  quick("sports.player-registration-short", "sports", "Short player registration", ["registration"], "Collect a player's name, age group and parent email for league registration.", "registration", "volunteers", [fullName("Player's name"), email("Parent email"), one("Age group", ["Under 8", "Under 10", "Under 12", "Under 14"], { required: true }), yesno("Is the player new to the league?")], "Register", ["Your player is registered", "We will email you the team and schedule."]),
  tpl("nonprofit.program-registration", "nonprofit", "Program registration", ["registration"], "Register one or more people for a community program.", {
    cats: "registration", teams: "volunteers", added: "2026-11-08",
    parts: [
      ["Participants",
        rows("Participants", ["Name", "Age:number", "Additional information"], "Add a person", { required: true }),
        one("Program", ["After school", "Summer camp", "Adult classes", "Food pantry"], { required: true }),
      ],
      ["Your information", yesno("Do you need transportation?"), fullName(), email("Email"), phone()],
    ],
    submit: "Register", end: ["Your registration has been received", "We will email you the details."],
  }),

  // Signup
  tpl("general.join-the-list", "general", "Join the list", ["lead"], "Let subscribers choose which updates they receive, by email or text message.", {
    cats: "signup", teams: "marketing", also: ["retail", "media"], added: "2026-11-08",
    parts: [
      ["Email preferences",
        drop("Updates you would like to receive", ["news", "offers", "event dates", "all updates"], { required: true, key: "what", placeholder: "type of updates" }),
        drop("Preferred contact method", ["email", "text message"], { required: true, key: "how", placeholder: "email or text message" }),
      ],
      ["Your information", text("First name", { key: "first", placeholder: "first name" }), email("Email"), phone()],
    ],
    say: ["My name is {first}. Please send me {what} by {how}.", "My email is {email}, and my phone number is {phone}."],
    submit: "Subscribe", end: ["You are subscribed", "Thank you for signing up."],
  }),
  tpl("saas.quick-trial-start", "saas", "Quick trial start", ["lead"], "Ask new users about their goals, sign-in method and setup needs for a trial.", {
    cats: "signup", teams: "sales marketing", added: "2026-11-08",
    parts: [
      ["Your trial",
        one("What would you like to do first?", ["Import my data", "Invite my team", "Explore the product"], { required: true }),
        one("How would you like to sign in?", ["Google", "Microsoft", "Email and password"], { required: true }),
      ],
      ["Your information", one("Would you like help with setup?", ["Yes, please call me", "No, thank you"]), email()],
    ],
    submit: "Start trial", end: ["Please check your inbox", "We have sent you a link to start your trial."],
  }),
  tpl("events.meetup-signup", "events", "Meetup sign-up", ["registration"], "Let attendees introduce themselves, name guests and suggest a topic.", {
    cats: "signup", teams: "events", also: ["personal"], added: "2026-11-08",
    parts: [
      ["The meetup",
        text("City", { required: true, key: "city", placeholder: "your city" }), text("Topic you would like to discuss", { key: "topic", placeholder: "side projects" }),
        drop("Number of additional guests", ["no guests", "one friend", "several friends"], { key: "bring", placeholder: "number of guests" }),
      ],
      ["Your information", fullName(), email("Email")],
    ],
    say: ["My name is {name}, and I live in {city}.", "I will be bringing {bring}.", "I would like to discuss {topic}. My email is {email}."],
    submit: "Sign up", end: ["You are signed up", "We will email you the details of the next meetup."],
  }),

  // Volunteer
  tpl("nonprofit.volunteer-interest", "nonprofit", "Volunteer interest", ["application"], "Ask volunteers which activities they prefer and how many hours they can give.", {
    cats: "volunteer", teams: "volunteers", also: ["faith"], added: "2026-11-08",
    parts: [
      ["Your time",
        rank("Which activities would you enjoy most?", ["Working with children", "Packing food boxes", "Driving", "Office work", "Events"], { required: true }),
        slider("Hours available each month", 1, 40, { required: true, unit: "hours" }),
      ],
      ["Your information", fullName(), email("Email")],
    ],
    submit: "Submit interest", end: ["Thank you", "Our volunteer coordinator will email you."],
  }),
  tpl("events.event-day-helper", "events", "Event day helper", ["application"], "Collect event volunteers' available shifts, shirt size and ability to lift.", {
    cats: "volunteer", teams: "volunteers events", added: "2026-11-08",
    parts: [
      ["Your shifts", times("Shifts you are available to cover", ["Friday", "Saturday", "Sunday"], ["Setup", "Morning", "Afternoon", "Cleanup"], { required: true })],
      ["Your information", one("Shirt size", ["S", "M", "L", "XL"], { required: true }), one("Are you able to lift boxes?", ["Yes", "No, I prefer not to"]), fullName(), email("Email"), phone()],
    ],
    submit: "Sign up", end: ["Thank you for volunteering", "We will email you your shift details."],
  }),
  quick("education.classroom-helper", "education", "Classroom helper", ["application"], "Ask parents which days they can help in the classroom and with what.", "volunteer", "teachers volunteers", [
    times("Times you are available", DAYS, ["Morning", "Midday", "Afternoon"], { required: true, key: "could_come" }),
    many("How would you like to help?", ["Reading", "Field trips", "Class parties", "Making copies"], { key: "help_with" }),
    text("Student's class", { required: true, half: true }), fullName(), email("Email"),
  ], "Submit offer to help", ["Thank you", "The teacher will email you."]),

  // Grant and scholarship
  quick("nonprofit.grant-interest", "nonprofit", "Grant interest", ["application"], "Collect a brief letter of interest before a full grant application.", "grant", "finance founders", [text("Organization name", { required: true, map: "company" }), money("Amount to be requested"), text("Brief project summary", { required: true }), fullName(), email()], "Submit letter of interest", ["Your letter of interest has been received", "We will email you if you are invited to apply."]),
  quick("education.scholarship-interest", "education", "Scholarship interest", ["application"], "Let students ask to be notified when scholarship applications open.", "grant", "teachers", [text("School name", { required: true }), one("Year in school", ["Freshman", "Sophomore", "Junior", "Senior"]), fullName(), email("Email")], "Request application details", ["Your request has been received", "We will email you when applications open."]),
  quick("creative.artist-grant-interest", "creative", "Artist grant interest", ["application"], "Let artists ask to be notified when grant applications open.", "grant", "operations", [url("Website or portfolio"), one("Discipline", ["Visual arts", "Music", "Writing", "Film", "Dance"]), fullName(), email("Email")], "Request application details", ["Your request has been received", "We will email you when the next round opens."], { also: ["nonprofit"] }),

  // Tenant
  quick("real_estate.viewing-request", "real_estate", "Viewing request for a rental", ["application", "booking"], "Let prospective tenants request a rental viewing and share move-in plans.", "tenant", "sales", [
    text("Unit of interest", { required: true, key: "unit", placeholder: "the unit or address" }), date("Preferred viewing date", { required: true, key: "day" }),
    date("Move-in date", { key: "move_in" }), num("Number of people moving in", { min: 1, key: "people", placeholder: "2" }),
    fullName(), email("Email"), phone(),
  ], "Request viewing", ["Your viewing request has been received", "We will email you to confirm a viewing."], { say: ["I would like to view {unit} on {day}.","The number of people moving in is {people}, on or around {move_in}.","My name is {name}. You can reach me at {email} or {phone}."] }),
  quick("real_estate.renter-prequalify", "real_estate", "Renter pre-check", ["application"], "Collect a renter's budget, income, bedroom needs and move-in date.", "tenant", "sales operations", [
    slider("Preferred monthly rent", 500, 6000, { required: true, format: "money", step: 50, key: "rent" }), slider("Monthly income", 1000, 20000, { required: true, format: "money", step: 250, key: "income" }), between("Number of bedrooms", 1, 5, { key: "beds" }),
    date("Move-in date", { required: true, half: true }), yesno("Do you have any pets?"), fullName(), email("Email"),
  ], "Check eligibility", ["Your information has been received", "We will email you if there is a suitable match."]),
  tpl("real_estate.tenant-contact-update", "real_estate", "Tenant contact update", ["request"], "Let tenants update their phone, email and emergency contact.", {
    cats: "tenant", teams: "operations", added: "2026-11-08",
    parts: [
      ["Your unit",
        text("Unit number", { required: true, key: "unit", placeholder: "unit" }), text("Emergency contact", { key: "contact", placeholder: "contact's name" }),
        phone2("Emergency contact's phone number", { key: "their_number", placeholder: "contact's phone number" }),
      ],
      ["Your information", fullName(), email("Email"), phone("Phone", { required: true })],
    ],
    say: ["I live in unit {unit}.", "My phone is now {phone}, and my email is {email}.", "In an emergency, please call {contact} at {their_number}.", "Thank you, {name}."],
    submit: "Update details", end: ["Your details have been received", "Your contact details have been updated."],
  }),

  // Vendor
  tpl("general.vendor-interest", "general", "Vendor interest", ["application", "lead"], "Let vendors introduce their products or services, prices and delivery area.", {
    cats: "vendor", teams: "operations finance", also: ["manufacturing", "retail"], added: "2026-11-08",
    parts: [
      ["Products", rows("Products or services", ["Product or service", "Starting price:number"], "Add another", { required: true }), text("Which areas do you serve?")],
      ["Your information", one("How long have you been in business?", ["Less than 1 year", "1 to 5 years", "More than 5 years"]), fullName(), email(), company("Company", { required: true })],
    ],
    submit: "Submit vendor details", end: ["Your information has been received", "We will contact you if we have a need for your services."],
  }),
  quick("events.food-truck-interest", "events", "Food truck interest", ["application"], "Let food truck owners ask to take part in an event.", "vendor", "events", [text("Food truck name", { required: true }), text("What type of food do you serve?", { required: true }), fullName(), email("Email")], "Request a spot", ["Your request has been received", "We will email you if a spot is available."], { also: ["food"] }),
  quick("agriculture.market-stall-interest", "agriculture", "Market stall interest", ["application"], "Let growers request a stall at a farmers market.", "vendor", "operations", [text("Farm name", { required: true }), many("Which products do you sell?", ["Produce", "Eggs", "Meat", "Flowers", "Baked goods"]), fullName(), email("Email")], "Request a stall", ["Your request has been received", "We will email you about available stalls."]),
];

export const WAVE3_EVENTS = [
  // Event registration
  tpl("events.quick-event-signup", "events", "Quick event sign-up", ["registration"], "Collect the number of attendees and the part of the event they will join.", {
    cats: "event-registration", teams: "events", also: ["general"], added: "2026-11-08",
    parts: [
      ["Your seats", one("How many people will attend?", ["1", "2", "3", "4 or more"], { required: true }), one("Which part of the event will you attend?", ["Talks", "Dinner", "Entire event"], { required: true })],
      ["Your information", fullName(), email("Email")],
    ],
    submit: "Sign up", end: ["You are signed up", "We will email you your ticket."],
  }),
  quick("education.open-house-signup", "education", "Open house sign-up", ["registration"], "Let families sign up for a school open house.", "event-registration", "teachers marketing", [num("Number of attendees, including you"), one("Grade of interest", ["Pre-K", "Elementary school", "Middle school", "High school"]), fullName(), email("Email")], "Sign up", ["You are signed up", "We will email you a reminder. We look forward to seeing you."]),
  tpl("saas.user-meetup-signup", "saas", "User meetup sign-up", ["registration"], "Register users for a meetup and ask which talks interest them most.", {
    cats: "event-registration", teams: "success events", added: "2026-11-08",
    parts: [
      ["The evening",
        rank("Please rank the talks in order of interest", ["Product updates", "Customer stories", "Tips from the team", "Open question session"], { required: true }),
        slider("How many months have you used the product?", 0, 60),
      ],
      ["Your information", yesno("Will you be bringing a guest?"), fullName(), email(), company()],
    ],
    submit: "Sign up", end: ["You are signed up", "We will email you the address and agenda."],
  }),
  tpl("sports.fun-run-signup", "sports", "Fun run sign-up", ["registration"], "Register runners and let them add race day extras, with a running total.", {
    cats: "event-registration", teams: "events volunteers", also: ["nonprofit"], added: "2026-11-08",
    parts: [
      ["Your race",
        products("Race entries", { "1 mile, children": 10, "5K": 25, "10K": 40 }, { required: true, key: "race" }),
        products("Race day extras", { "Shirt": 18, "Water bottle": 12 }, { key: "gear" }), calc("Entry total", "entry", "ifempty({race}, 0) + ifempty({gear}, 0)"),
      ],
      ["Your information", text("Team name"), text("Emergency contact for race day", { required: true }), fullName(), email("Email")],
    ],
    submit: "Sign up", end: ["You are signed up", "We will email you your bib pickup time."],
  }),

  // RSVP
  quick("events.quick-rsvp", "events", "Quick RSVP", ["registration"], "Collect guests' replies, the number attending and any dietary needs.", "rsvp", "events personal", [
    fullName(), drop("Will you be attending?", ["will attend", "am unable to attend", "may attend"], { required: true, key: "coming", placeholder: "will or will not attend" }),
    num("Number of guests", { min: 0, max: 10, key: "guests", placeholder: "0" }), email("Email"), long("Dietary needs or comments"),
  ], "Send RSVP", ["Thank you for your RSVP", "Your response has been recorded."], { say: ["My name is {name}, and I {coming}.","Number of guests attending with me: {guests}.","Please send the details to {email}."], also: ["personal"] }),
  quick("general.team-lunch-rsvp", "general", "Team lunch RSVP", ["registration"], "Collect attendance and meal choices for a team lunch.", "rsvp", "operations hr", [one("Will you be attending?", ["Yes", "No"], { required: true }), one("Meal preference", ["Meat", "Vegetarian", "Vegan"]), fullName(), email()], "Send RSVP", ["Thank you for your RSVP", "Your response has been recorded."], { internal: true }),
  tpl("nonprofit.gala-rsvp", "nonprofit", "Gala RSVP", ["registration"], "Collect gala attendance, meal choices and guest names.", {
    cats: "rsvp", teams: "events", added: "2026-11-08", kind: "tap",
    parts: [
      ["Your evening",
        one("Will you join us?", ["Yes, with pleasure", "No, I am unable to attend"], { required: true }), one("Dinner selection", ["Chicken", "Fish", "Vegetarian"]),
        one("Will you be bringing a guest?", ["Yes", "No"], { key: "bringing_someone" }),
      ],
      ["Your information", text("Your guest's name", { show: when("Will you be bringing a guest?", "is", "Yes") }), fullName(), email("Email")],
    ],
    submit: "Send RSVP", end: ["Thank you", "We will email you your seating details."],
  }),

  // Party
  quick("personal.party-headcount", "personal", "Party headcount", ["registration"], "Collect the name, age and allergies of each person attending a party.", "party", "personal", [
    rows("Who will be attending?", ["Name", "Age, if under 12:number", "Allergies"], "Add a person", { required: true }),
    one("How will you be getting there?", ["Driving", "Ride needed", "Walking"]),
    fullName("Your name"), email("Email"),
  ], "Send RSVP", ["Thank you for your RSVP", "We look forward to seeing you at the party."], { also: ["events"] }),
  quick("personal.potluck-signup", "personal", "Potluck sign-up", ["registration"], "Collect each guest's dish, the number it serves and any allergens.", "party", "personal", [
    text("Name of your dish", { required: true, key: "dish", placeholder: "your dish" }), num("Number of servings", { min: 1, key: "serves", placeholder: "8" }),
    drop("Type of dish", ["main dish", "side dish", "salad", "dessert", "drink"], { required: true, key: "course", placeholder: "type of dish" }),
    many("Does the dish contain any of these?", ["Nuts", "Dairy", "Gluten", "Meat", "None of these"]), fullName(), email("Email"),
  ], "Sign up", ["Thank you for signing up", "Your dish has been added to the list."], { say: ["I will bring {dish}. It is a {course} and serves {serves}.","My name is {name}, and my email is {email}."] }),
  quick("food.birthday-party-booking", "food", "Birthday party request", ["booking"], "Let parents request a child's birthday party at a restaurant or play space.", "party", "sales operations", [date("Party date", { required: true }), num("Number of children", { required: true }), fullName(), email("Email")], "Request party", ["Your party request has been received", "We will email you to confirm the party."], { also: ["events"] }),

  // Wedding
  tpl("events.wedding-song-request", "events", "Wedding song request", ["feedback"], "Collect song requests from wedding guests for the DJ.", {
    cats: "wedding", teams: "personal events", also: ["personal"], added: "2026-11-08",
    parts: [
      ["Your songs", rows("Songs you would like to hear", ["Song", "Artist"], "Add a song", { required: true, max: 5 }), text("A song you would prefer not to hear")],
      ["Your information", fullName("Your name")],
    ],
    submit: "Submit song requests", end: ["Thank you for your requests", "We will share your requests with the DJ."],
  }),
  tpl("personal.wedding-address-collector", "personal", "Wedding address collector", ["registration"], "Collect guests' names and mailing address for wedding invitations.", {
    cats: "wedding", teams: "personal", added: "2026-11-08",
    parts: [
      ["Your home", rows("Who in your household should be invited?", ["Name", "Adult or child"], "Add a person", { required: true }), address("Mailing address", { required: true })],
      ["Your information", yesno("Will your address change before the wedding?"), fullName("Your name"), email("Email")],
    ],
    submit: "Submit address", end: ["Thank you", "Please watch your mailbox for your invitation."],
  }),
  quick("creative.wedding-date-check", "creative", "Wedding date check", ["lead"], "Let couples ask whether you are available on their wedding date.", "wedding", "sales", [
    text("Names of the couple", { required: true, key: "couple", placeholder: "both names" }), date("Wedding date", { required: true, key: "date" }),
    text("Venue or city", { key: "place", placeholder: "venue or city" }), num("Approximate number of guests", { min: 1, key: "guests", placeholder: "80" }),
    fullName("Your name"), email("Email"),
  ], "Check availability", ["Your inquiry has been received", "We will email you if your date is available."], { say: ["We are {couple}, and we are getting married on {date}.","The wedding location is {place}, with about {guests} guests.","Please let {name} know at {email} if you are available."], also: ["events"] }),

  // Webinar
  tpl("saas.webinar-signup-short", "saas", "Webinar sign-up", ["registration", "lead"], "Register attendees and learn how familiar they are with the webinar topic.", {
    cats: "webinar", teams: "marketing", also: ["general"], added: "2026-11-08",
    parts: [
      ["The session", scale("How familiar are you with this topic?", "New to the topic", "Very familiar", { required: true }), scale("How soon do you plan to use what you learn?", "Eventually", "This week")],
      ["Your information", text("What is one thing you would like to learn?"), email()],
    ],
    submit: "Register", end: ["You are registered", "We will email you the link before the webinar starts."],
  }),
  tpl("finance.money-class-signup", "finance", "Money class sign-up", ["registration", "lead"], "Register attendees and ask which financial topics would help them most.", {
    cats: "webinar", teams: "marketing", also: ["accounting"], added: "2026-11-08",
    parts: [
      ["The class",
        rank("Please rank these topics by usefulness to you", ["Budgeting", "Paying off debt", "Saving", "Investing"], { required: true }),
        slider("How confident do you feel about managing money?", 1, 10, { required: true }),
      ],
      ["Your information", fullName(), email("Email")],
    ],
    submit: "Register", end: ["You are registered", "We will email you the link."],
  }),
  tpl("healthcare.health-talk-signup", "healthcare", "Health talk sign-up", ["registration", "lead"], "Register attendees and ask which topics the health talk should cover.", {
    cats: "webinar", teams: "care marketing", also: ["wellness"], added: "2026-11-08", kind: "tap",
    parts: [
      ["The talk", one("How would you like to attend?", ["In person", "Online"], { required: true }), many("Which topics would you like us to cover?", ["Causes", "Early signs", "Treatment", "Living with the condition"])],
      ["Your information", text("Your question for the doctor"), fullName(), email("Email")],
    ],
    submit: "Register", end: ["You are registered", "We will email you the link."],
  }),

  // Speaker and call for talks
  quick("events.speaker-interest", "events", "Speaker interest", ["application"], "Collect talk ideas and contact details from potential speakers.", "speaker", "events", [text("Proposed talk topic", { required: true }), url("Link to a past talk"), fullName(), email("Email")], "Submit talk idea", ["Your talk idea has been received", "We will email you when the call for talks opens."]),
  quick("media.podcast-pitch", "media", "Podcast pitch", ["application"], "Let potential guests propose a podcast episode and explain their experience.", "speaker", "marketing", [
    text("Proposed topic", { required: true, key: "topic", placeholder: "your topic" }), text("Listeners who would benefit", { required: true, key: "listeners", placeholder: "which listeners" }),
    text("Your relevant experience", { required: true, key: "why_you", placeholder: "your experience" }), url("Link to a previous talk or episode", { key: "sample" }),
    fullName(), email("Email"),
  ], "Submit pitch", ["Your pitch has been received", "We will reply if it is suitable for our podcast."], { say: ["Your listeners who {listeners} would enjoy an episode on {topic}.","I am qualified to speak on it because {why_you}.","My name is {name}, and my email is {email}."] }),
  quick("education.guest-lecture-offer", "education", "Guest lecture offer", ["application"], "Let professionals offer a guest lecture, with the topic, format and length.", "speaker", "teachers", [
    fullName(), text("Your occupation", { required: true, key: "job", placeholder: "your occupation" }), text("Lecture topic", { required: true, key: "topic", placeholder: "your topic" }),
    drop("Format", ["in person", "online", "in person or online"], { required: true, key: "format", placeholder: "format" }),
    drop("Length", ["20 minutes", "45 minutes", "a full class"], { key: "length", placeholder: "length" }), email("Email"),
  ], "Submit offer", ["Your offer has been received", "Thank you. A teacher will email you."], { say: ["My name is {name}, and I work as {job}.","I would like to speak to your students about {topic}, {format}, for {length}.","You can reach me at {email}."] }),

  // Exhibitor
  tpl("events.booth-interest", "events", "Booth interest", ["lead"], "Ask potential exhibitors about booth size, equipment and what they will show.", {
    cats: "exhibitor", teams: "events sales", added: "2026-11-08",
    parts: [
      ["Your booth",
        one("Booth size", ["10 by 10 ft", "10 by 20 ft", "20 by 20 ft"], { required: true }),
        matrix("Which of these does your booth need?", ["Power", "Wi-Fi", "Extra chairs", "Storage"], ["Yes", "No"], { required: true }),
      ],
      ["Your information", text("What will you be exhibiting?"), fullName(), email(), company("Company", { required: true })],
    ],
    submit: "Request booth information", end: ["Thank you for your interest", "We will email you the exhibitor packet."],
  }),
  tpl("faith.bazaar-table-request", "faith", "Bazaar table request", ["application"], "Let vendors request bazaar tables and chairs and see the total cost.", {
    cats: "exhibitor", teams: "volunteers", also: ["nonprofit"], added: "2026-11-08",
    parts: [
      ["Your table",
        products("Tables and chairs", { "Full table": 40, "Half table": 25, "Extra chair": 3 }, { required: true, key: "tables" }),
        calc("Amount due on the day", "due", "ifempty({tables}, 0)"),
      ],
      ["Your information", text("What will you be selling?", { required: true }), yesno("Do you need a power outlet?"), fullName(), email("Email")],
    ],
    submit: "Request a table", end: ["Your request has been received", "We will email you if a table is available."],
  }),
  tpl("manufacturing.trade-show-meeting", "manufacturing", "Trade show meeting request", ["lead", "booking"], "Let visitors request a trade show meeting and say what they would like to see.", {
    cats: "exhibitor", teams: "sales", added: "2026-11-08",
    parts: [
      ["Time slot",
        times("Preferred meeting times at the show", ["Tuesday", "Wednesday", "Thursday"], ["9 am", "11 am", "2 pm", "4 pm"], { required: true }),
        one("Products of interest", ["New machines", "Samples", "Price list"], { required: true }),
      ],
      ["Your information", text("Parts you manufacture"), fullName(), email(), company("Company", { required: true })],
    ],
    submit: "Request meeting", end: ["Your meeting request has been received", "We will email you a meeting time."],
  }),
];
