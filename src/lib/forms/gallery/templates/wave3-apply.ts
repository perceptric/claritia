// Wave 3, simple forms: Apply and join, and Events (docs/template-wave3-plan.md Part 2).
import { fullName, email, phone, company, address, text, long, num, money, url, phone2, one, many, drop, rank, yesno, matrix, scale, date, file, products, rows, DAYS, WEEK, times, slider, between, when, tpl, quick } from "./build.ts";
import { calc } from "./calcKit.ts";

export const WAVE3_APPLY = [
  // Application
  tpl("general.short-application", "general", "Short application", ["application"], "Apply in three sentences.", {
    cats: "application", teams: "operations", also: ["nonprofit", "education"], added: "2026-11-08",
    parts: [
      ["Your application",
        text("What you're applying for", { required: true, key: "role", placeholder: "the role or program" }),
        text("Why you'd be good at it", { required: true, key: "why", placeholder: "I've done it for five years" }), date("When you can start", { key: "start" }),
      ],
      ["You", fullName(), email("Email")],
    ],
    say: ["I'm {name}, and I'm applying for {role}.", "I'd be good at it because {why}.", "I can start on {start}. My email is {email}."],
    submit: "Apply", end: ["Application received", "We'll email you about next steps."],
  }),
  tpl("education.program-interest", "education", "Program interest form", ["application"], "Three taps to say which program and when.", {
    cats: "application", teams: "teachers", added: "2026-11-08",
    parts: [
      ["The program",
        one("Which program?", ["Nursing", "Business", "Computer science", "Teaching", "Not sure yet"], { required: true }),
        one("When would you like to begin?", ["This fall", "Next spring", "Next fall"], { required: true }),
      ],
      ["You", one("How would you study?", ["On campus", "Online", "Evenings"]), fullName(), email("Email")],
    ],
    submit: "Get program details", end: ["Thanks for your interest", "We'll email you the full application."],
  }),
  quick("creative.residency-interest", "creative", "Residency interest", ["application"], "Artists ask about a residency spot.", "application", "operations", [url("Portfolio link", { required: true }), one("Medium", ["Painting", "Photography", "Writing", "Music", "Other"]), fullName(), email("Email")], "Share my interest", ["Thanks for your interest", "We'll email when applications open."]),
  tpl("finance.account-interest", "finance", "Account interest", ["application", "lead"], "Slide in how you'd use it, and we'll suggest an account.", {
    cats: "application", teams: "sales", added: "2026-11-08",
    parts: [
      ["How you'd use it", slider("What you'd put in to start", 0, 50000, { required: true, format: "money", step: 250 }), slider("Card payments in a month", 0, 200, { step: 5 })],
      ["You", one("Who is it for?", ["Me", "Me and a partner", "My child", "My business"], { required: true }), fullName(), email("Email")],
    ],
    submit: "Ask about an account", end: ["Thanks, we got it", "We'll email the next steps."],
  }),

  // Job application
  tpl("hr.express-interest-in-a-role", "hr", "Express interest in a role", ["application"], "Slide your experience and pay, and attach a resume.", {
    cats: "job-application", teams: "recruiting", also: ["general"], added: "2026-11-08",
    parts: [
      ["The role",
        text("Role you're interested in", { required: true }), slider("Years you've done this work", 0, 40, { required: true, unit: "years" }),
        between("Pay you're hoping for ($ thousands)", 30, 250, { step: 5 }),
      ],
      ["You", file("Resume", { required: true }), fullName(), email("Email")],
    ],
    submit: "Share my interest", end: ["Thanks for applying", "We'll email you if there's a match."],
  }),
  tpl("food.kitchen-job-quick-apply", "food", "Kitchen job quick apply", ["application"], "Tap the shifts you can work and send it in.", {
    cats: "job-application", teams: "recruiting operations", also: ["hospitality"], added: "2026-11-08",
    parts: [
      ["Your shifts",
        times("Shifts you can work", WEEK, ["Breakfast", "Lunch", "Dinner"], { required: true }),
        one("Which job?", ["Line cook", "Prep cook", "Dishwasher", "Server"], { required: true }),
      ],
      ["You", one("Have you worked in a kitchen?", ["Yes", "Not yet"]), fullName(), email("Email"), phone("Phone", { required: true })],
    ],
    submit: "Apply", end: ["Thanks for applying", "We'll call if it's a fit."],
  }),
  tpl("retail.store-job-quick-apply", "retail", "Store job quick apply", ["application"], "Four yes or no questions and your hours.", {
    cats: "job-application", teams: "recruiting", added: "2026-11-08",
    parts: [
      ["The work",
        matrix("Can you…", ["Work weekends", "Stand for a whole shift", "Lift 30 pounds", "Open or close the store"], ["Yes", "No"], { required: true }),
        slider("Hours a week you'd like", 5, 40, { required: true, unit: "hours" }),
      ],
      ["You", drop("Which store?", ["Downtown", "The mall", "Airport road"]), fullName(), email("Email"), phone("Phone", { required: true })],
    ],
    submit: "Apply", end: ["Thanks for applying", "We'll be in touch soon."],
  }),

  // Membership
  tpl("general.membership-interest", "general", "Membership interest", ["application", "lead"], "Tap the membership you want and what you'd use.", {
    cats: "membership", teams: "operations", also: ["nonprofit", "sports"], added: "2026-11-08",
    parts: [
      ["Your membership",
        one("Which membership?", ["Basic", "Plus", "Family"], { required: true }),
        many("What would you use most?", ["The space", "Events", "Classes", "Discounts"], { required: true }),
      ],
      ["You", fullName(), email("Email")],
    ],
    submit: "Get membership details", end: ["Thanks for your interest", "We'll email you the details."],
  }),
  quick("fitness.gym-join-request", "fitness", "Gym join request", ["application"], "Pick a plan and a start date.", "membership", "sales operations", [one("Plan", ["Monthly", "Yearly", "Class pack"], { required: true }), date("Start date"), fullName(), email("Email")], "Join", ["Thanks, we got it", "We'll email you to finish signing up."]),
  tpl("real_estate.hoa-member-info", "real_estate", "HOA member info", ["application"], "People, cars and pets in one place.", {
    cats: "membership", teams: "operations", added: "2026-11-08",
    parts: [
      ["Your home",
        text("Lot or house number", { required: true }), rows("People at home", ["Name", "Phone:phone", "Email:email"], "Add a person", { required: true }),
        rows("Cars", ["Make and model", "Plate"], "Add a car"),
      ],
      ["You", one("Do you own or rent?", ["Own", "Rent"]), fullName(), email("Email"), phone()],
    ],
    submit: "Save my details", end: ["Thanks, we got it", "Welcome to the neighborhood."],
  }),

  // Enrollment
  quick("education.enroll-in-one-class", "education", "Enroll in one class", ["registration"], "Student, class and email.", "enrollment", "teachers", [fullName("Student name"), email("Email"), text("Class", { required: true })], "Enroll", ["You're enrolled", "We'll email the class details."]),
  quick("sports.camp-enrollment-short", "sports", "Short camp enrollment", ["registration"], "Camper, age and week.", "enrollment", "teachers volunteers", [fullName("Camper name"), email("Parent email"), num("Age", { required: true }), one("Week", ["Week 1", "Week 2", "Week 3", "Week 4"], { required: true })], "Enroll", ["You're enrolled", "We'll email what to bring."]),
  tpl("healthcare.program-enrollment", "healthcare", "Wellness program enrollment", ["registration"], "Pick a program and the times for check-ins.", {
    cats: "enrollment", teams: "care", also: ["wellness"], added: "2026-11-08",
    parts: [
      ["The program",
        one("Program to join", ["Better sleep", "Moving more", "Eating well", "Quitting smoking"], { required: true }),
        times("Good times for a check-in call", DAYS, ["Early", "Lunch", "Evening"], { required: true }),
      ],
      ["You", fullName(), email("Email")],
    ],
    submit: "Enroll", end: ["You're enrolled", "We'll email your first check-in."],
  }),

  // Registration
  tpl("general.quick-registration", "general", "Quick registration", ["registration"], "Two taps and you have a place.", {
    cats: "registration", teams: "events operations", also: ["events"], added: "2026-11-08",
    parts: [
      ["Your place", one("Which session?", ["Morning", "Afternoon", "Both"], { required: true }), one("Is it your first time?", ["Yes", "I've been before"])],
      ["You", fullName(), email("Email")],
    ],
    submit: "Register", end: ["You're registered", "We'll email you a confirmation."],
  }),
  quick("sports.player-registration-short", "sports", "Short player registration", ["registration"], "Player, age group and parent email.", "registration", "volunteers", [fullName("Player name"), email("Parent email"), one("Age group", ["Under 8", "Under 10", "Under 12", "Under 14"], { required: true }), yesno("New to the league?")], "Register", ["You're registered", "We'll email the team and schedule."]),
  tpl("nonprofit.program-registration", "nonprofit", "Program registration", ["registration"], "Sign up several people at once.", {
    cats: "registration", teams: "volunteers", added: "2026-11-08",
    parts: [
      ["Who's joining",
        rows("People to sign up", ["Name", "Age:number", "Anything to know"], "Add a person", { required: true }),
        one("Program", ["After school", "Summer camp", "Adult classes", "Food pantry"], { required: true }),
      ],
      ["You", yesno("Do you need a ride?"), fullName(), email("Email"), phone()],
    ],
    submit: "Register", end: ["You're registered", "We'll email the details."],
  }),

  // Signup
  tpl("general.join-the-list", "general", "Join the list", ["lead"], "Email or text, in your own words.", {
    cats: "signup", teams: "marketing", also: ["retail", "media"], added: "2026-11-08",
    parts: [
      ["What to send you",
        drop("What to send", ["news", "offers", "event dates", "all of it"], { required: true, key: "what", placeholder: "what" }),
        drop("How to send it", ["email", "text message"], { required: true, key: "how", placeholder: "how" }),
      ],
      ["You", text("First name", { key: "first", placeholder: "first name" }), email("Email"), phone()],
    ],
    say: ["I'm {first}. Send me {what} by {how}.", "My email is {email}, and my number is {phone}."],
    submit: "Join", end: ["You're on the list", "Thanks for signing up."],
  }),
  tpl("saas.quick-trial-start", "saas", "Quick trial start", ["lead"], "Three taps to set up your trial.", {
    cats: "signup", teams: "sales marketing", added: "2026-11-08",
    parts: [
      ["Your trial",
        one("What will you do first?", ["Bring in my data", "Invite my team", "Look around"], { required: true }),
        one("How will you sign in?", ["Google", "Microsoft", "Email and password"], { required: true }),
      ],
      ["You", one("Want help getting set up?", ["Yes, call me", "No, I'm fine"]), email()],
    ],
    submit: "Start my trial", end: ["Check your inbox", "We sent a link to start your trial."],
  }),
  tpl("events.meetup-signup", "events", "Meetup sign-up", ["registration"], "Say hello in three sentences.", {
    cats: "signup", teams: "events", also: ["personal"], added: "2026-11-08",
    parts: [
      ["The meetup",
        text("City", { required: true, key: "city", placeholder: "your city" }), text("What you'd like to talk about", { key: "topic", placeholder: "side projects" }),
        drop("Who's coming with you", ["nobody", "one friend", "a few friends"], { key: "bring", placeholder: "who" }),
      ],
      ["You", fullName(), email("Email")],
    ],
    say: ["I'm {name}, and I live in {city}.", "I'll bring {bring}.", "I'd love to talk about {topic}. My email is {email}."],
    submit: "Join", end: ["You're in", "We'll email the next meetup."],
  }),

  // Volunteer
  tpl("nonprofit.volunteer-interest", "nonprofit", "Volunteer interest", ["application"], "Rank what you'd enjoy and slide in your hours.", {
    cats: "volunteer", teams: "volunteers", also: ["faith"], added: "2026-11-08",
    parts: [
      ["Your time",
        rank("What would you enjoy most?", ["Working with kids", "Packing food", "Driving", "Office work", "Events"], { required: true }),
        slider("Hours you could give each month", 1, 40, { required: true, unit: "hours" }),
      ],
      ["You", fullName(), email("Email")],
    ],
    submit: "Offer to help", end: ["Thank you", "Our volunteer lead will email you."],
  }),
  tpl("events.event-day-helper", "events", "Event day helper", ["application"], "Tap the shifts you can cover on the day.", {
    cats: "volunteer", teams: "volunteers events", added: "2026-11-08",
    parts: [
      ["Your shifts", times("Shifts you can cover", ["Friday", "Saturday", "Sunday"], ["Set up", "Morning", "Afternoon", "Pack down"], { required: true })],
      ["You", one("Shirt size", ["S", "M", "L", "XL"], { required: true }), one("Can you lift boxes?", ["Yes", "I'd rather not"]), fullName(), email("Email"), phone()],
    ],
    submit: "Sign up", end: ["Thanks for helping", "We'll email your shift details."],
  }),
  quick("education.classroom-helper", "education", "Classroom helper", ["application"], "The days you could help in class, and how.", "volunteer", "teachers volunteers", [
    times("I could come in", DAYS, ["Morning", "Lunch", "Afternoon"], { required: true, key: "could_come" }),
    many("I can help with", ["Reading", "Field trips", "Parties", "Copies"], { key: "help_with" }),
    text("Student's class", { required: true, half: true }), fullName(), email("Email"),
  ], "Offer to help", ["Thank you", "The teacher will email you."]),

  // Grant and scholarship
  quick("nonprofit.grant-interest", "nonprofit", "Grant interest", ["application"], "A short letter of interest before a full grant.", "grant", "finance founders", [text("Organization", { required: true, map: "company" }), money("Amount you'd ask for"), text("Project in one line", { required: true }), fullName(), email()], "Check if we fit", ["Thanks, we got it", "We'll email if you're invited to apply."]),
  quick("education.scholarship-interest", "education", "Scholarship interest", ["application"], "Students ask to hear when scholarships open.", "grant", "teachers", [text("School", { required: true }), one("Year", ["Freshman", "Sophomore", "Junior", "Senior"]), fullName(), email("Email")], "Get application details", ["Thanks, we got it", "We'll email when applications open."]),
  quick("creative.artist-grant-interest", "creative", "Artist grant interest", ["application"], "Artists sign up for grant news.", "grant", "operations", [url("Website or portfolio"), one("Discipline", ["Visual", "Music", "Writing", "Film", "Dance"]), fullName(), email("Email")], "Get application details", ["Thanks, we got it", "We'll email you when the next round opens."], { also: ["nonprofit"] }),

  // Tenant
  quick("real_estate.viewing-request", "real_estate", "Viewing request for a rental", ["application", "booking"], "Ask to see a rental in a short note.", "tenant", "sales", [
    text("Which unit?", { required: true, key: "unit", placeholder: "the unit or address" }), date("Day you'd like to see it", { required: true, key: "day" }),
    date("Move-in date", { key: "move_in" }), num("People moving in", { min: 1, key: "people", placeholder: "2" }),
    fullName(), email("Email"), phone(),
  ], "Request a viewing", ["Thanks, we got it", "We'll email to confirm a viewing."], { say: ["I'd like to see {unit} on {day}.","There are {people} of us, and we'd move in around {move_in}.","I'm {name}. Write to {email} or call {phone}."] }),
  quick("real_estate.renter-prequalify", "real_estate", "Renter pre-check", ["application"], "Rent, income and beds on sliders.", "tenant", "sales operations", [
    slider("Rent you're aiming for", 500, 6000, { required: true, format: "money", step: 50, key: "rent" }), slider("Monthly income", 1000, 20000, { required: true, format: "money", step: 250, key: "income" }), between("Bedrooms", 1, 5, { key: "beds" }),
    date("Move-in date", { required: true, half: true }), yesno("Any pets?"), fullName(), email("Email"),
  ], "Check if I qualify", ["Thanks, we got it", "We'll email if it's a match."]),
  tpl("real_estate.tenant-contact-update", "real_estate", "Tenant contact update", ["request"], "Your new details, written as a note.", {
    cats: "tenant", teams: "operations", added: "2026-11-08",
    parts: [
      ["Your unit",
        text("Unit number", { required: true, key: "unit", placeholder: "unit" }), text("Emergency contact", { key: "contact", placeholder: "their name" }),
        phone2("Their number", { key: "their_number", placeholder: "their number" }),
      ],
      ["You", fullName(), email("Email"), phone("Phone", { required: true })],
    ],
    say: ["I live in unit {unit}.", "My phone is now {phone}, and my email is {email}.", "In an emergency, call {contact} on {their_number}.", "Thanks, {name}."],
    submit: "Update", end: ["Thanks, we got it", "Your details are up to date."],
  }),

  // Vendor
  tpl("general.vendor-interest", "general", "Vendor interest", ["application", "lead"], "List what you sell with starting prices.", {
    cats: "vendor", teams: "operations finance", also: ["manufacturing", "retail"], added: "2026-11-08",
    parts: [
      ["What you sell", rows("Products or services", ["What it is", "Starting price:number"], "Add another", { required: true }), text("Where do you deliver?")],
      ["You", one("How long have you been going?", ["Under a year", "1 to 5 years", "Longer"]), fullName(), email(), company("Company", { required: true })],
    ],
    submit: "Introduce my company", end: ["Thanks, we got it", "We'll be in touch if there's a need."],
  }),
  quick("events.food-truck-interest", "events", "Food truck interest", ["application"], "Trucks ask to join an event.", "vendor", "events", [text("Truck name", { required: true }), text("What do you serve?", { required: true }), fullName(), email("Email")], "Ask for a spot", ["Thanks, we got it", "We'll email if there's a spot."], { also: ["food"] }),
  quick("agriculture.market-stall-interest", "agriculture", "Market stall interest", ["application"], "Growers ask for a farmers market stall.", "vendor", "operations", [text("Farm name", { required: true }), many("What you sell", ["Produce", "Eggs", "Meat", "Flowers", "Baked goods"]), fullName(), email("Email")], "Ask for a stall", ["Thanks, we got it", "We'll email about open stalls."]),
];

export const WAVE3_EVENTS = [
  // Event registration
  tpl("events.quick-event-signup", "events", "Quick event sign-up", ["registration"], "Two taps, and you're on the list.", {
    cats: "event-registration", teams: "events", also: ["general"], added: "2026-11-08",
    parts: [
      ["Your seats", one("How many people?", ["1", "2", "3", "4 or more"], { required: true }), one("Which part?", ["The talks", "The dinner", "All of it"], { required: true })],
      ["You", fullName(), email("Email")],
    ],
    submit: "Sign up", end: ["You're signed up", "We'll email your ticket."],
  }),
  quick("education.open-house-signup", "education", "Open house sign-up", ["registration"], "Families sign up for an open house.", "event-registration", "teachers marketing", [num("How many coming?"), one("Grade of interest", ["Pre-K", "Elementary", "Middle", "High"]), fullName(), email("Email")], "Sign up", ["See you there", "We'll email a reminder."]),
  tpl("saas.user-meetup-signup", "saas", "User meetup sign-up", ["registration"], "Rank the talks you'd like to hear.", {
    cats: "event-registration", teams: "success events", added: "2026-11-08",
    parts: [
      ["The evening",
        rank("Talks, your favorite first", ["What's new", "Customer stories", "Tips from the team", "Open questions"], { required: true }),
        slider("Months you've used the product", 0, 60),
      ],
      ["You", yesno("Are you bringing a friend?"), fullName(), email(), company()],
    ],
    submit: "Sign up", end: ["You're in", "We'll email the address and agenda."],
  }),
  tpl("sports.fun-run-signup", "sports", "Fun run sign-up", ["registration"], "Race entries and extras with prices.", {
    cats: "event-registration", teams: "events volunteers", also: ["nonprofit"], added: "2026-11-08",
    parts: [
      ["Your race",
        products("Race entries", { "1 mile, kids": 10, "5K": 25, "10K": 40 }, { required: true, key: "race" }),
        products("Race day extras", { "Shirt": 18, "Water bottle": 12 }, { key: "gear" }), calc("Entry total", "entry", "ifempty({race}, 0) + ifempty({gear}, 0)"),
      ],
      ["You", text("Team name"), text("Someone to call on race day", { required: true }), fullName(), email("Email")],
    ],
    submit: "Sign up", end: ["You're signed up", "We'll email your bib pickup time."],
  }),

  // RSVP
  quick("events.quick-rsvp", "events", "Quick RSVP", ["registration"], "Say yes or no, and who's with you.", "rsvp", "events personal", [
    fullName(), drop("Coming?", ["will be there", "can't make it", "might make it"], { required: true, key: "coming", placeholder: "will I be there" }),
    num("Guests", { min: 0, max: 10, key: "guests", placeholder: "0" }), email("Email"), long("Dietary needs or a note"),
  ], "Send RSVP", ["Thanks for your RSVP", "We've saved your answer."], { say: ["It's {name}, and I {coming}.","Guests coming with me: {guests}.","Send the details to {email}."], also: ["personal"] }),
  quick("general.team-lunch-rsvp", "general", "Team lunch RSVP", ["registration"], "Coming or not, and a lunch pick.", "rsvp", "operations hr", [one("Coming?", ["Yes", "No"], { required: true }), one("Lunch", ["Meat", "Vegetarian", "Vegan"]), fullName(), email()], "Send my RSVP", ["Thanks", "See you at lunch."], { internal: true }),
  tpl("nonprofit.gala-rsvp", "nonprofit", "Gala RSVP", ["registration"], "Tap yes, pick a meal and name your guest.", {
    cats: "rsvp", teams: "events", added: "2026-11-08", kind: "tap",
    parts: [
      ["Your evening",
        one("Will you join us?", ["Yes, with pleasure", "I can't, sadly"], { required: true }), one("Your dinner", ["Chicken", "Fish", "Vegetarian"]),
        one("Bringing someone?", ["Yes", "Just me"]),
      ],
      ["You", text("Your guest's name", { show: when("Bringing someone?", "is", "Yes") }), fullName(), email("Email")],
    ],
    submit: "Send RSVP", end: ["Thank you", "We'll email your seat details."],
  }),

  // Party
  quick("personal.party-headcount", "personal", "Party headcount", ["registration"], "A line for each person coming.", "party", "personal", [
    rows("Who's coming", ["Name", "Age, if under 12:number", "Allergies"], "Add a person", { required: true }),
    one("Getting there", ["Driving", "Need a ride", "Walking"]),
    fullName("Your name"), email("Email"),
  ], "Count me in", ["Thanks", "See you at the party."], { also: ["events"] }),
  quick("personal.potluck-signup", "personal", "Potluck sign-up", ["registration"], "Who's bringing what, in one line.", "party", "personal", [
    text("Dish", { required: true, key: "dish", placeholder: "your dish" }), num("Serves", { min: 1, key: "serves", placeholder: "8" }),
    drop("Kind of dish", ["main", "side", "salad", "dessert", "drink"], { required: true, key: "course", placeholder: "kind" }),
    many("It has", ["Nuts", "Dairy", "Gluten", "Meat", "None of these"]), fullName(), email("Email"),
  ], "Sign up", ["Thanks", "We've added your dish."], { say: ["I'm bringing {dish}. It's a {course} and serves {serves}.","I'm {name}, at {email}."] }),
  quick("food.birthday-party-booking", "food", "Birthday party request", ["booking"], "Book a kids' party at a restaurant or play space.", "party", "sales operations", [date("Party date", { required: true }), num("Number of kids", { required: true }), fullName(), email("Email")], "Request my party", ["Thanks, we got it", "We'll email to confirm the party."], { also: ["events"] }),

  // Wedding
  tpl("events.wedding-song-request", "events", "Wedding song request", ["feedback"], "Songs that get you dancing, one per line.", {
    cats: "wedding", teams: "personal events", also: ["personal"], added: "2026-11-08",
    parts: [
      ["Your songs", rows("Songs to play", ["Song", "Artist"], "Add a song", { required: true, max: 5 }), text("A song to skip")],
      ["You", fullName("Your name")],
    ],
    submit: "Request this song", end: ["Thanks", "We'll pass it to the DJ."],
  }),
  tpl("personal.wedding-address-collector", "personal", "Wedding address collector", ["registration"], "Everyone at your address, for the invitation.", {
    cats: "wedding", teams: "personal", added: "2026-11-08",
    parts: [
      ["Your home", rows("Who should we invite?", ["Name", "Grown-up or child"], "Add a person", { required: true }), address("Mailing address", { required: true })],
      ["You", yesno("Are you moving before the wedding?"), fullName("Your name"), email("Email")],
    ],
    submit: "Send my address", end: ["Thank you", "Watch your mailbox."],
  }),
  quick("creative.wedding-date-check", "creative", "Wedding date check", ["lead"], "Date, place and names, and you'll hear back.", "wedding", "sales", [
    text("Your names", { required: true, key: "couple", placeholder: "both your names" }), date("Wedding date", { required: true, key: "date" }),
    text("Venue or city", { key: "place", placeholder: "venue or city" }), num("Guests", { min: 1, key: "guests", placeholder: "80" }),
    fullName("Your name"), email("Email"),
  ], "Check my date", ["Thanks, we got it", "We'll email you if your date is open."], { say: ["We're {couple}, and we're getting married on {date}.","It's at {place} with about {guests} guests.","Tell {name} at {email} if you're free."], also: ["events"] }),

  // Webinar
  tpl("saas.webinar-signup-short", "saas", "Webinar sign-up", ["registration", "lead"], "Rate what you know already, and save your seat.", {
    cats: "webinar", teams: "marketing", also: ["general"], added: "2026-11-08",
    parts: [
      ["The session", scale("How much do you know about this?", "I'm new to it", "I could teach it", { required: true }), scale("How soon will you put it to use?", "Someday", "This week")],
      ["You", text("One thing you want to learn"), email()],
    ],
    submit: "Save my seat", end: ["You're registered", "We'll email the link before it starts."],
  }),
  tpl("finance.money-class-signup", "finance", "Money class sign-up", ["registration", "lead"], "Rank the topics and say how sure you feel.", {
    cats: "webinar", teams: "marketing", also: ["accounting"], added: "2026-11-08",
    parts: [
      ["The class",
        rank("Topics, most useful first", ["Budgeting", "Paying off debt", "Saving", "Investing"], { required: true }),
        slider("How sure do you feel about money?", 1, 10, { required: true }),
      ],
      ["You", fullName(), email("Email")],
    ],
    submit: "Save my seat", end: ["You're registered", "We'll email the link."],
  }),
  tpl("healthcare.health-talk-signup", "healthcare", "Health talk sign-up", ["registration", "lead"], "Pick how you'll join and what to cover.", {
    cats: "webinar", teams: "care marketing", also: ["wellness"], added: "2026-11-08", kind: "tap",
    parts: [
      ["The talk", one("How will you join?", ["In person", "Online"], { required: true }), many("What should we cover?", ["Causes", "Early signs", "Treatment", "Living with it"])],
      ["You", text("A question for the doctor"), fullName(), email("Email")],
    ],
    submit: "Save my seat", end: ["You're registered", "We'll email the link."],
  }),

  // Speaker and call for talks
  quick("events.speaker-interest", "events", "Speaker interest", ["application"], "Name, email and a talk idea.", "speaker", "events", [text("Talk idea", { required: true }), url("Link to a past talk"), fullName(), email("Email")], "Pitch my talk", ["Thanks, we got it", "We'll email when the call for talks opens."]),
  quick("media.podcast-pitch", "media", "Podcast pitch", ["application"], "Pitch an episode the way you'd say it.", "speaker", "marketing", [
    text("Topic", { required: true, key: "topic", placeholder: "your topic" }), text("Who it helps", { required: true, key: "listeners", placeholder: "which listeners" }),
    text("Why you", { required: true, key: "why_you", placeholder: "your experience" }), url("A talk or episode you've done", { key: "sample" }),
    fullName(), email("Email"),
  ], "Pitch", ["Thanks, we got it", "We'll reply if it's a fit."], { say: ["Your listeners who {listeners} would enjoy an episode on {topic}.","I can speak to it because {why_you}.","I'm {name}, at {email}."] }),
  quick("education.guest-lecture-offer", "education", "Guest lecture offer", ["application"], "Offer a talk to a class in a few words.", "speaker", "teachers", [
    fullName(), text("What you do", { required: true, key: "job", placeholder: "what you do" }), text("Topic", { required: true, key: "topic", placeholder: "your topic" }),
    drop("Format", ["in person", "online", "either way"], { required: true, key: "format", placeholder: "how" }),
    drop("Length", ["20 minutes", "45 minutes", "a full class"], { key: "length", placeholder: "how long" }), email("Email"),
  ], "Offer my lecture", ["Thanks, we got it", "A teacher will email you."], { say: ["I'm {name}, and I work as {job}.","I'd love to talk to your students about {topic}, {format}, for {length}.","Reach me at {email}."] }),

  // Exhibitor
  tpl("events.booth-interest", "events", "Booth interest", ["lead"], "Tick what the booth needs, and pick a size.", {
    cats: "exhibitor", teams: "events sales", added: "2026-11-08",
    parts: [
      ["Your booth",
        one("Size of booth", ["10 by 10 ft", "10 by 20 ft", "20 by 20 ft"], { required: true }),
        matrix("What does your booth need?", ["Power", "Wi-Fi", "Extra chairs", "Storage"], ["Yes", "No"], { required: true }),
      ],
      ["You", text("What will you show?"), fullName(), email(), company("Company", { required: true })],
    ],
    submit: "Ask about a booth", end: ["Thanks for your interest", "We'll email the exhibitor packet."],
  }),
  tpl("faith.bazaar-table-request", "faith", "Bazaar table request", ["application"], "Rent tables and chairs, with the total as you go.", {
    cats: "exhibitor", teams: "volunteers", also: ["nonprofit"], added: "2026-11-08",
    parts: [
      ["Your table",
        products("Tables and chairs", { "Full table": 40, "Half table": 25, "Extra chair": 3 }, { required: true, key: "tables" }),
        calc("To pay on the day", "due", "ifempty({tables}, 0)"),
      ],
      ["You", text("What will you sell?", { required: true }), yesno("Do you need a power outlet?"), fullName(), email("Email")],
    ],
    submit: "Request a table", end: ["Thanks, we got it", "We'll email if a table is open."],
  }),
  tpl("manufacturing.trade-show-meeting", "manufacturing", "Trade show meeting request", ["lead", "booking"], "Tap a slot at the show and what to see.", {
    cats: "exhibitor", teams: "sales", added: "2026-11-08",
    parts: [
      ["The slot",
        times("Free slots at the show", ["Tuesday", "Wednesday", "Thursday"], ["9 am", "11 am", "2 pm", "4 pm"], { required: true }),
        one("What would you like to see?", ["New machines", "Samples", "A price list"], { required: true }),
      ],
      ["You", text("Parts you make"), fullName(), email(), company("Company", { required: true })],
    ],
    submit: "Request a meeting", end: ["Thanks, we got it", "We'll email a meeting time."],
  }),
];
