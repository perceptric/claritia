// Wave 3, simple forms: Apply and join, and Events (docs/template-wave3-plan.md Part 2).
import { date, DAYPART, email, file, fullName, long, many, money, num, one, phone, quick, text, url, yesno, times, DAYS, slider, between, drop, rows } from "./build.ts";

export const WAVE3_APPLY = [
  // Application
  quick("general.short-application", "general", "Short application", ["application"], "Name, email and why you're applying.", "application", "operations", [fullName(), email("Email"), long("Why are you applying?", { required: true })], "Apply", ["Application received", "We'll email you about next steps."], { also: ["nonprofit", "education"] }),
  quick("education.program-interest", "education", "Program interest form", ["application"], "A first step before the full application.", "application", "teachers", [fullName(), email("Email"), text("Program", { required: true }), one("Start term", ["Fall", "Spring", "Summer"])], "Send", ["Thanks for your interest", "We'll email you the full application."]),
  quick("creative.residency-interest", "creative", "Residency interest", ["application"], "Artists ask about a residency spot.", "application", "operations", [fullName(), email("Email"), url("Portfolio link", { required: true }), one("Medium", ["Painting", "Photography", "Writing", "Music", "Other"])], "Send", ["Thanks for your interest", "We'll email when applications open."]),
  quick("finance.account-interest", "finance", "Account interest", ["application", "lead"], "Ask about opening an account.", "application", "sales", [fullName(), email("Email"), one("Account type", ["Checking", "Savings", "Business"], { required: true })], "Send", ["Thanks, we got it", "We'll email the next steps."]),

  // Job application
  quick("hr.express-interest-in-a-role", "hr", "Express interest in a role", ["application"], "Name, email, role and resume.", "job-application", "recruiting", [fullName(), email("Email"), text("Role", { required: true }), file("Resume")], "Send", ["Thanks for applying", "We'll email you if there's a match."], { also: ["general"] }),
  quick("food.kitchen-job-quick-apply", "food", "Kitchen job quick apply", ["application"], "Apply for kitchen or front of house in a minute.", "job-application", "recruiting operations", [fullName(), email("Email"), phone("Phone", { required: true }), one("Role", ["Cook", "Dishwasher", "Server", "Host"], { required: true }), many("Days you can work", ["Weekdays", "Evenings", "Weekends"])], "Apply", ["Thanks for applying", "We'll call if it's a fit."], { also: ["hospitality"] }),
  quick("retail.store-job-quick-apply", "retail", "Store job quick apply", ["application"], "Apply for a store shift.", "job-application", "recruiting", [fullName(), email("Email"), phone(), one("Hours you want", ["Part time", "Full time", "Seasonal"], { required: true })], "Apply", ["Thanks for applying", "We'll be in touch soon."]),

  // Membership
  quick("general.membership-interest", "general", "Membership interest", ["application", "lead"], "Ask about joining.", "membership", "operations", [fullName(), email("Email"), one("Membership", ["Single", "Family", "Business"])], "Send", ["Thanks for your interest", "We'll email you the details."], { also: ["nonprofit", "sports"] }),
  quick("fitness.gym-join-request", "fitness", "Gym join request", ["application"], "Pick a plan and a start date.", "membership", "sales operations", [fullName(), email("Email"), one("Plan", ["Monthly", "Yearly", "Class pack"], { required: true }), date("Start date")], "Join", ["Thanks, we got it", "We'll email you to finish signing up."]),
  quick("real_estate.hoa-member-info", "real_estate", "HOA member info", ["application"], "New owners share contact details with the HOA.", "membership", "operations", [fullName(), email("Email"), phone(), text("Home address", { required: true })], "Send", ["Thanks, we got it", "Welcome to the neighborhood."]),

  // Enrollment
  quick("education.enroll-in-one-class", "education", "Enroll in one class", ["registration"], "Student, class and email.", "enrollment", "teachers", [fullName("Student name"), email("Email"), text("Class", { required: true })], "Enroll", ["You're enrolled", "We'll email the class details."]),
  quick("sports.camp-enrollment-short", "sports", "Short camp enrollment", ["registration"], "Camper, age and week.", "enrollment", "teachers volunteers", [fullName("Camper name"), email("Parent email"), num("Age", { required: true }), one("Week", ["Week 1", "Week 2", "Week 3", "Week 4"], { required: true })], "Enroll", ["You're enrolled", "We'll email what to bring."]),
  quick("healthcare.program-enrollment", "healthcare", "Wellness program enrollment", ["registration"], "Join a health program in four questions.", "enrollment", "care", [fullName(), email("Email"), one("Program", ["Weight", "Quit smoking", "Diabetes", "Stress"], { required: true }), one("Best time for check-ins", DAYPART)], "Enroll", ["You're enrolled", "We'll email your first check-in."], { also: ["wellness"] }),

  // Registration
  quick("general.quick-registration", "general", "Quick registration", ["registration"], "Name, email and one choice.", "registration", "events operations", [fullName(), email("Email"), one("Which session?", ["Morning session", "Afternoon session", "Evening session"], { required: true })], "Register", ["You're registered", "We'll email you a confirmation."], { also: ["events"] }),
  quick("sports.player-registration-short", "sports", "Short player registration", ["registration"], "Player, age group and parent email.", "registration", "volunteers", [fullName("Player name"), email("Parent email"), one("Age group", ["Under 8", "Under 10", "Under 12", "Under 14"], { required: true }), yesno("New to the league?")], "Register", ["You're registered", "We'll email the team and schedule."]),
  quick("nonprofit.program-registration", "nonprofit", "Program registration", ["registration"], "Sign up for a free program.", "registration", "volunteers", [fullName(), email("Email"), phone(), text("Program", { required: true })], "Register", ["You're registered", "We'll email the details."]),

  // Signup
  quick("general.join-the-list", "general", "Join the list", ["lead"], "An email and a first name.", "signup", "marketing", [text("First name"), email("Email"), yesno("Send me texts too")], "Join", ["You're on the list", "Thanks for signing up."], { also: ["retail", "media"] }),
  quick("saas.quick-trial-start", "saas", "Quick trial start", ["lead"], "Start a trial with work email and company.", "signup", "sales marketing", [fullName(), email(), text("Company", { required: true, map: "company" })], "Start my trial", ["Check your inbox", "We sent a link to start your trial."]),
  quick("events.meetup-signup", "events", "Meetup sign-up", ["registration"], "Join a local meetup group.", "signup", "events", [fullName(), email("Email"), text("City", { required: true })], "Join", ["You're in", "We'll email the next meetup."], { also: ["personal"] }),

  // Volunteer
  quick("nonprofit.volunteer-interest", "nonprofit", "Volunteer interest", ["application"], "Name, email and what you'd like to help with.", "volunteer", "volunteers", [fullName(), email("Email"), many("I'd like to help with", ["Events", "Office work", "Driving", "Teaching", "Anything"], { required: true })], "Send", ["Thank you", "Our volunteer lead will email you."], { also: ["faith"] }),
  quick("events.event-day-helper", "events", "Event day helper", ["application"], "Choose the shifts you can cover on the day.", "volunteer", "volunteers events", [
    times("Shifts you can cover", ["Set-up", "Welcome desk", "Food and drinks", "Pack-down"], ["8 to 11", "11 to 2", "2 to 5", "5 to 8"], { required: true, key: "shifts" }),
    one("T-shirt size", ["S", "M", "L", "XL"]),
    fullName(), email("Email"), phone("Phone", { required: true }),
  ], "Sign up", ["Thanks for helping", "We'll email your shift details."]),
  quick("education.classroom-helper", "education", "Classroom helper", ["application"], "The days you could help in class, and how.", "volunteer", "teachers volunteers", [
    times("I could come in", DAYS, ["Morning", "Lunch", "Afternoon"], { required: true, key: "could_come" }),
    many("I can help with", ["Reading", "Field trips", "Parties", "Copies"], { key: "help_with" }),
    text("Student's class", { required: true, half: true }), fullName(), email("Email"),
  ], "Send", ["Thank you", "The teacher will email you."]),

  // Grant and scholarship
  quick("nonprofit.grant-interest", "nonprofit", "Grant interest", ["application"], "A short letter of interest before a full grant.", "grant", "finance founders", [fullName(), email(), text("Organization", { required: true, map: "company" }), money("Amount you'd ask for"), text("Project in one line", { required: true })], "Send", ["Thanks, we got it", "We'll email if you're invited to apply."]),
  quick("education.scholarship-interest", "education", "Scholarship interest", ["application"], "Students ask to hear when scholarships open.", "grant", "teachers", [fullName(), email("Email"), text("School", { required: true }), one("Year", ["Freshman", "Sophomore", "Junior", "Senior"])], "Send", ["Thanks, we got it", "We'll email when applications open."]),
  quick("creative.artist-grant-interest", "creative", "Artist grant interest", ["application"], "Artists sign up for grant news.", "grant", "operations", [fullName(), email("Email"), url("Website or portfolio"), one("Discipline", ["Visual", "Music", "Writing", "Film", "Dance"])], "Send", ["Thanks, we got it", "We'll email you when the next round opens."], { also: ["nonprofit"] }),

  // Tenant
  quick("real_estate.viewing-request", "real_estate", "Viewing request for a rental", ["application", "booking"], "Ask to see a rental in a short note.", "tenant", "sales", [
    text("Which unit?", { required: true, key: "unit", placeholder: "the unit or address" }), date("Day you'd like to see it", { required: true, key: "day" }),
    date("Move-in date", { key: "move_in" }), num("People moving in", { min: 1, key: "people", placeholder: "2" }),
    fullName(), email("Email"), phone(),
  ], "Request", ["Thanks, we got it", "We'll email to confirm a viewing."], { say: ["I'd like to see {unit} on {day}.","There are {people} of us, and we'd move in around {move_in}.","I'm {name}. Write to {email} or call {phone}."] }),
  quick("real_estate.renter-prequalify", "real_estate", "Renter pre-check", ["application"], "Rent, income and beds on sliders.", "tenant", "sales operations", [
    slider("Rent you're aiming for", 500, 6000, { required: true, format: "money", step: 50, key: "rent" }), slider("Monthly income", 1000, 20000, { required: true, format: "money", step: 250, key: "income" }), between("Bedrooms", 1, 5, { key: "beds" }),
    date("Move-in date", { required: true, half: true }), yesno("Any pets?"), fullName(), email("Email"),
  ], "Send", ["Thanks, we got it", "We'll email if it's a match."]),
  quick("real_estate.tenant-contact-update", "real_estate", "Tenant contact update", ["request"], "Tenants update their phone and email.", "tenant", "operations", [fullName(), email("Email"), phone("Phone", { required: true }), text("Unit", { required: true })], "Update", ["Thanks, we got it", "Your details are up to date."]),

  // Vendor
  quick("general.vendor-interest", "general", "Vendor interest", ["application", "lead"], "Suppliers introduce themselves.", "vendor", "operations finance", [fullName(), email(), text("Company", { required: true, map: "company" }), text("What do you sell?", { required: true })], "Send", ["Thanks, we got it", "We'll be in touch if there's a need."], { also: ["manufacturing", "retail"] }),
  quick("events.food-truck-interest", "events", "Food truck interest", ["application"], "Trucks ask to join an event.", "vendor", "events", [fullName(), email("Email"), text("Truck name", { required: true }), text("What do you serve?", { required: true })], "Send", ["Thanks, we got it", "We'll email if there's a spot."], { also: ["food"] }),
  quick("agriculture.market-stall-interest", "agriculture", "Market stall interest", ["application"], "Growers ask for a farmers market stall.", "vendor", "operations", [fullName(), email("Email"), text("Farm name", { required: true }), many("What you sell", ["Produce", "Eggs", "Meat", "Flowers", "Baked goods"])], "Send", ["Thanks, we got it", "We'll email about open stalls."]),
];

export const WAVE3_EVENTS = [
  // Event registration
  quick("events.quick-event-signup", "events", "Quick event sign-up", ["registration"], "Name, email and how many.", "event-registration", "events", [fullName(), email("Email"), num("How many people?", { required: true })], "Sign up", ["You're signed up", "We'll email your ticket."], { also: ["general"] }),
  quick("education.open-house-signup", "education", "Open house sign-up", ["registration"], "Families sign up for an open house.", "event-registration", "teachers marketing", [fullName(), email("Email"), num("How many coming?"), one("Grade of interest", ["Pre-K", "Elementary", "Middle", "High"])], "Sign up", ["See you there", "We'll email a reminder."]),
  quick("saas.user-meetup-signup", "saas", "User meetup sign-up", ["registration"], "Customers sign up for a meetup.", "event-registration", "success events", [fullName(), email(), text("Company", { map: "company" }), yesno("Bringing a guest?")], "Sign up", ["You're in", "We'll email the address and agenda."]),
  quick("sports.fun-run-signup", "sports", "Fun run sign-up", ["registration"], "Runner name, distance and shirt size.", "event-registration", "events volunteers", [fullName(), email("Email"), one("Distance", ["1 mile", "5K", "10K"], { required: true }), one("Shirt size", ["S", "M", "L", "XL"])], "Sign up", ["You're signed up", "We'll email your bib pickup time."], { also: ["nonprofit"] }),

  // RSVP
  quick("events.quick-rsvp", "events", "Quick RSVP", ["registration"], "Say yes or no, and who's with you.", "rsvp", "events personal", [
    fullName(), drop("Coming?", ["will be there", "can't make it", "might make it"], { required: true, key: "coming", placeholder: "will I be there" }),
    num("Guests", { min: 0, max: 10, key: "guests", placeholder: "0" }), email("Email"), long("Dietary needs or a note"),
  ], "Send RSVP", ["Thanks for your RSVP", "We've saved your answer."], { say: ["It's {name}, and I {coming}.","Guests coming with me: {guests}.","Send the details to {email}."], also: ["personal"] }),
  quick("general.team-lunch-rsvp", "general", "Team lunch RSVP", ["registration"], "Coming or not, and a lunch pick.", "rsvp", "operations hr", [fullName(), email(), one("Coming?", ["Yes", "No"], { required: true }), one("Lunch", ["Meat", "Vegetarian", "Vegan"])], "Send", ["Thanks", "See you at lunch."], { internal: true }),
  quick("nonprofit.gala-rsvp", "nonprofit", "Gala RSVP", ["registration"], "Accept or decline, with a guest name.", "rsvp", "events", [fullName(), email("Email"), one("Will you attend?", ["Yes", "No"], { required: true }), text("Guest name")], "Send RSVP", ["Thank you", "We'll email your seat details."]),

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
  quick("food.birthday-party-booking", "food", "Birthday party request", ["booking"], "Book a kids' party at a restaurant or play space.", "party", "sales operations", [fullName(), email("Email"), date("Party date", { required: true }), num("Number of kids", { required: true })], "Request", ["Thanks, we got it", "We'll email to confirm the party."], { also: ["events"] }),

  // Wedding
  quick("events.wedding-song-request", "events", "Wedding song request", ["feedback"], "Guests ask for a song.", "wedding", "personal events", [fullName(), email("Email"), text("Song and artist", { required: true })], "Send", ["Thanks", "We'll pass it to the DJ."], { also: ["personal"] }),
  quick("personal.wedding-address-collector", "personal", "Wedding address collector", ["registration"], "Collect mailing addresses for invites.", "wedding", "personal", [fullName(), email("Email"), { kind: "address", label: "Mailing address", required: true, map: "address", key: "address" }], "Send", ["Thank you", "Watch your mailbox."]),
  quick("creative.wedding-date-check", "creative", "Wedding date check", ["lead"], "Date, place and names, and you'll hear back.", "wedding", "sales", [
    text("Your names", { required: true, key: "couple", placeholder: "both your names" }), date("Wedding date", { required: true, key: "date" }),
    text("Venue or city", { key: "place", placeholder: "venue or city" }), num("Guests", { min: 1, key: "guests", placeholder: "80" }),
    fullName("Your name"), email("Email"),
  ], "Check my date", ["Thanks, we got it", "We'll email you if your date is open."], { say: ["We're {couple}, and we're getting married on {date}.","It's at {place} with about {guests} guests.","Tell {name} at {email} if you're free."], also: ["events"] }),

  // Webinar
  quick("saas.webinar-signup-short", "saas", "Webinar sign-up", ["registration", "lead"], "Name and email to join a webinar.", "webinar", "marketing", [fullName(), email(), text("Company", { map: "company" })], "Save my seat", ["You're registered", "We'll email the link before it starts."], { also: ["general"] }),
  quick("finance.money-class-signup", "finance", "Money class sign-up", ["registration", "lead"], "Sign up for a free online money class.", "webinar", "marketing", [fullName(), email("Email"), one("Topic", ["Budgeting", "Investing", "Retirement"], { required: true })], "Save my seat", ["You're registered", "We'll email the link."], { also: ["accounting"] }),
  quick("healthcare.health-talk-signup", "healthcare", "Health talk sign-up", ["registration", "lead"], "Join a free online health talk.", "webinar", "care marketing", [fullName(), email("Email"), text("Question for the doctor")], "Save my seat", ["You're registered", "We'll email the link."], { also: ["wellness"] }),

  // Speaker and call for talks
  quick("events.speaker-interest", "events", "Speaker interest", ["application"], "Name, email and a talk idea.", "speaker", "events", [fullName(), email("Email"), text("Talk idea", { required: true }), url("Link to a past talk")], "Send", ["Thanks, we got it", "We'll email when the call for talks opens."]),
  quick("media.podcast-pitch", "media", "Podcast pitch", ["application"], "Pitch an episode the way you'd say it.", "speaker", "marketing", [
    text("Topic", { required: true, key: "topic", placeholder: "your topic" }), text("Who it helps", { required: true, key: "listeners", placeholder: "which listeners" }),
    text("Why you", { required: true, key: "why_you", placeholder: "your experience" }), url("A talk or episode you've done", { key: "sample" }),
    fullName(), email("Email"),
  ], "Pitch", ["Thanks, we got it", "We'll reply if it's a fit."], { say: ["Your listeners who {listeners} would enjoy an episode on {topic}.","I can speak to it because {why_you}.","I'm {name}, at {email}."] }),
  quick("education.guest-lecture-offer", "education", "Guest lecture offer", ["application"], "Offer a talk to a class in a few words.", "speaker", "teachers", [
    fullName(), text("What you do", { required: true, key: "job", placeholder: "what you do" }), text("Topic", { required: true, key: "topic", placeholder: "your topic" }),
    drop("Format", ["in person", "online", "either way"], { required: true, key: "format", placeholder: "how" }),
    drop("Length", ["20 minutes", "45 minutes", "a full class"], { key: "length", placeholder: "how long" }), email("Email"),
  ], "Send", ["Thanks, we got it", "A teacher will email you."], { say: ["I'm {name}, and I work as {job}.","I'd love to talk to your students about {topic}, {format}, for {length}.","Reach me at {email}."] }),

  // Exhibitor
  quick("events.booth-interest", "events", "Booth interest", ["lead"], "Ask about a booth at a show.", "exhibitor", "events sales", [fullName(), email(), text("Company", { required: true, map: "company" }), one("Booth size", ["Small", "Medium", "Large"])], "Send", ["Thanks for your interest", "We'll email the exhibitor packet."]),
  quick("faith.bazaar-table-request", "faith", "Bazaar table request", ["application"], "Ask for a table at a church bazaar.", "exhibitor", "volunteers", [fullName(), email("Email"), text("What will you sell?", { required: true })], "Send", ["Thanks, we got it", "We'll email if a table is open."], { also: ["nonprofit"] }),
  quick("manufacturing.trade-show-meeting", "manufacturing", "Trade show meeting request", ["lead", "booking"], "Ask to meet at a trade show booth.", "exhibitor", "sales", [fullName(), email(), text("Company", { map: "company" }), one("Day", ["Day 1", "Day 2", "Day 3"], { required: true })], "Request", ["Thanks, we got it", "We'll email a meeting time."]),
];
