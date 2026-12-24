// Wave 3, simple forms: Booking and Orders and payments (docs/template-wave3-plan.md Part 2).
import { fullName, email, phone, company, address, text, long, num, money, one, many, drop, rank, yesno, matrix, date, range, file, products, rows, DAYS, times, slider, between, DAYPART, tpl, quick } from "./build.ts";
import { calc } from "./calcKit.ts";

export const WAVE3_BOOKING = [
  // Appointment
  quick("general.quick-appointment-request", "general", "Quick appointment request", ["booking"], "Ask for a day and a time in a sentence.", "appointment", "operations", [
    text("What for", { key: "what_for", required: true, placeholder: "a fitting, a check-up" }), date("Preferred day", { required: true, key: "day" }),
    drop("Time of day", ["in the morning", "at midday", "in the afternoon", "in the evening"], { required: true, key: "time_of_day", placeholder: "time of day" }),
    fullName(), email("Email"),
  ], "Request my appointment", ["Thanks, we got it", "We'll email you to confirm a time."], { say: ["I'd like an appointment for {what_for}.","{day} would suit me, {time_of_day}.","My name is {name} and my email is {email}."], also: ["wellness", "beauty"] }),
  tpl("beauty.salon-quick-book", "beauty", "Salon quick book", ["booking"], "Service, stylist and day in two sentences.", {
    cats: "appointment", teams: "operations", added: "2026-11-08",
    parts: [
      ["Your visit",
        drop("Service", ["a cut", "color", "a blowout", "nails", "brows"], { required: true, key: "service", placeholder: "service" }),
        drop("Stylist", ["anyone free", "the person I saw last time"], { key: "stylist", placeholder: "who" }), date("Day you'd like", { required: true, key: "day" }),
      ],
      ["You", text("Your first name", { required: true, key: "first", placeholder: "first name" }), phone("Phone", { required: true }), email("Email")],
    ],
    say: ["I'd like {service} with {stylist} on {day}.", "I'm {first}. Text me on {phone} or write to {email}."],
    submit: "Request my appointment", end: ["Thanks, we got it", "We'll text or email to confirm."],
  }),
  quick("healthcare.new-visit-request", "healthcare", "New visit request", ["booking"], "Ask for a visit without a stack of boxes.", "appointment", "care", [
    fullName(), date("Date of birth", { required: true, key: "born" }),
    drop("Reason", ["a check-up", "a new problem", "a follow-up", "a vaccine", "something else"], { required: true, key: "reason", placeholder: "the reason" }),
    drop("When", ["this week", "next week", "this month"], { required: true, key: "when", placeholder: "when" }),
    phone("Phone", { required: true }), email("Email"),
  ], "Request a visit", ["Thanks, we got it", "Our front desk will call you to book."], { say: ["My name is {name}. I was born on {born}.","I'd like to come in for {reason}, {when} if possible.","Call me on {phone} or write to {email}."], phi: true }),
  quick("pets.quick-vet-visit", "pets", "Quick vet visit request", ["booking"], "Your pet, the problem and a time, in a few lines.", "appointment", "care", [
    text("Pet's name", { required: true, key: "pet", placeholder: "pet's name" }), drop("Kind of pet", ["dog", "cat", "rabbit", "bird", "other pet"], { required: true, key: "kind", placeholder: "kind" }),
    text("Reason for the visit", { required: true, key: "reason", placeholder: "what's going on" }),
    drop("When", ["today", "in the next few days", "in the next two weeks"], { required: true, key: "when", placeholder: "when" }),
    fullName("Your name"), email("Email"), phone(),
  ], "Request my visit", ["Thanks, we got it", "We'll call within one business day to set a time."], { say: ["{pet} is my {kind}, and needs to see the vet {when}.","The reason: {reason}.","I'm {name}. My email is {email}, and my phone is {phone}."] }),

  // Booking
  tpl("general.pick-a-time-window", "general", "Pick a time window", ["booking"], "Tap the windows that suit you this week.", {
    cats: "booking", teams: "operations", also: ["construction", "logistics"], added: "2026-11-08",
    parts: [
      ["Your window", times("When could we come?", DAYS, ["8 to 10", "10 to 12", "12 to 2", "2 to 4", "4 to 6"], { required: true, key: "windows" })],
      ["The visit",
        text("What's the visit for?", { required: true }), text("Gate code or parking"), one("Will someone be home?", ["Yes", "No, go ahead"]), fullName(), email("Email"),
        phone(),
      ],
    ],
    submit: "Book", end: ["You're booked in", "We'll email to confirm your window."],
  }),
  tpl("coaching.book-a-session", "coaching", "Book a session", ["booking"], "Slide how big it feels and how long you'd like.", {
    cats: "booking", teams: "care founders", added: "2026-11-08",
    parts: [
      ["Your session",
        text("What do you want to work on?", { required: true }), slider("How big does it feel?", 1, 10, { required: true, help: "1 is small, 10 is all you think about." }),
        slider("Minutes you'd like", 30, 90, { required: true, step: 15, unit: "minutes" }),
      ],
      ["You", fullName(), email("Email")],
    ],
    submit: "Pick a time", end: { title: "Thanks, we got it", text: "We'll reach out within one business day to set up your session." },
  }),
  tpl("creative.mini-session", "creative", "Mini session booking", ["booking"], "Pick a session and prints, and see the price.", {
    cats: "booking", teams: "operations", added: "2026-11-08",
    parts: [
      ["Your session",
        products("Mini sessions", { "15 minutes, 5 photos": 95, "30 minutes, 12 photos": 165 }, { required: true, key: "session" }),
        products("Prints and extras", { "Small photo book": 60, "Extra photo": 12 }, { key: "prints" }),
        calc("Session total", "session_total", "ifempty({session}, 0) + ifempty({prints}, 0)"),
      ],
      ["The day", date("Day you'd like", { required: true }), num("People in the photos", { half: true }), fullName(), email("Email")],
    ],
    submit: "Book", end: ["You're booked in", "We'll email the time and place."],
  }),
  tpl("automotive.service-slot", "automotive", "Service slot request", ["booking"], "Tap the drop-off times that work.", {
    cats: "booking", teams: "operations", added: "2026-11-08",
    parts: [
      ["Your slot",
        times("Drop-off times that work", DAYS, ["7 am", "9 am", "Noon", "3 pm"], { required: true }),
        one("What does it need?", ["Oil change", "Tires", "Brakes", "Something else"], { required: true }),
      ],
      ["You", text("Car and year", { required: true }), fullName(), email("Email")],
    ],
    submit: "Request my slot", end: ["Thanks, we got it", "We'll confirm your slot by email."],
  }),

  // Reservation
  quick("food.table-for-tonight", "food", "Table for tonight", ["booking"], "Book tonight's table by finishing a sentence.", "reservation", "operations", [
    num("Party size", { required: true, min: 1, max: 20, key: "party", placeholder: "4" }),
    drop("Time", ["6:00", "6:30", "7:00", "7:30", "8:00", "8:30", "9:00"], { required: true, key: "at", placeholder: "time" }),
    drop("Seat", ["inside", "on the terrace", "at the bar"], { key: "seat", placeholder: "where" }),
    fullName(), email("Email"), long("Allergies or a birthday to mark"),
  ], "Reserve", ["Request sent", "We'll text or email to confirm your table."], { say: ["A table for {party} tonight at {at}, {seat} if you can.","It's under {name}, and you can reach me at {email}."], also: ["hospitality"] }),
  quick("hospitality.quick-room-hold", "hospitality", "Quick room hold", ["booking"], "Your dates, guests and a room, in three lines.", "reservation", "operations", [
    date("Check-in", { required: true, key: "from" }), date("Check-out", { required: true, key: "to" }), num("Guests", { min: 1, key: "guests", placeholder: "2" }),
    drop("Room", ["any room", "a king room", "two queens", "a suite"], { key: "room", placeholder: "which room" }), fullName(), email("Email"),
  ], "Hold a room", ["Thanks, we got it", "We'll email to confirm your room."], { say: ["Please hold {room} from {from} to {to}.","There will be {guests} of us.","It's for {name}, at {email}."] }),
  quick("sports.court-reservation", "sports", "Court reservation", ["booking"], "Pick a court and tap the hours you want.", "reservation", "operations", [
    one("Court", ["Tennis", "Pickleball", "Basketball"], { required: true }),
    times("Hours you'd like", ["Fri", "Sat", "Sun"], ["8 am", "10 am", "Noon", "2 pm", "4 pm", "6 pm"], { required: true, key: "hours" }),
    num("Players", { min: 1, max: 20 }), fullName(), email("Email"),
  ], "Reserve", ["Request sent", "We'll email to confirm your court."], { also: ["fitness"] }),

  // Rental
  tpl("general.rental-availability-check", "general", "Rental availability check", ["booking", "request"], "List what you'd like to rent and your dates.", {
    cats: "rental", teams: "operations sales", also: ["events", "sports"], added: "2026-11-08",
    parts: [
      ["Your list", rows("What would you like to rent?", ["Item", "How many:number"], "Add an item", { required: true }), range("Rental dates", { required: true })],
      ["You", yesno("Should we deliver it?"), fullName(), email("Email")],
    ],
    submit: "Check", end: ["Thanks, we got it", "We'll email you if it's free."],
  }),
  tpl("events.party-rental-request", "events", "Party rental request", ["booking", "request"], "Mark what you need for the party.", {
    cats: "rental", teams: "sales", added: "2026-11-08",
    parts: [
      ["The list", matrix("What do you need?", ["Tables", "Chairs", "A tent", "Heaters", "Lights", "Dance floor"], ["Yes", "Maybe", "No"], { required: true })],
      ["The party", date("Day of the party", { required: true }), slider("Guests on the day", 10, 300, { step: 10 }), fullName(), email("Email")],
    ],
    submit: "Request my rental", end: ["Thanks, we got it", "We'll email a price and availability."],
  }),
  tpl("real_estate.short-stay-inquiry", "real_estate", "Short stay inquiry", ["booking", "request"], "Slide the guests and nightly budget, and pick dates.", {
    cats: "rental", teams: "sales", also: ["hospitality"], added: "2026-11-08",
    parts: [
      ["Your stay", slider("Guests staying", 1, 16, { required: true }), between("Budget for a night ($)", 50, 800, { step: 10 }), range("Dates you'd stay", { required: true })],
      ["You", text("What brings you to town?"), fullName(), email("Email")],
    ],
    submit: "Ask", end: ["Thanks, we got it", "We'll reply within one day."],
  }),

  // Class and lesson
  quick("fitness.class-spot-request", "fitness", "Class spot request", ["booking", "registration"], "Save a spot in class by filling the gaps.", "class", "operations", [
    drop("Class", ["Yoga", "Spin", "HIIT", "Pilates", "Boxing"], { required: true, key: "class", placeholder: "which class" }), date("Date", { required: true, key: "date" }),
    drop("Experience", ["my first time", "a while since my last one", "something I do every week"], { key: "experience", placeholder: "how new you are" }),
    fullName(), email("Email"),
  ], "Save my spot", ["You're in", "We'll email you a reminder."], { say: ["Save me a spot in {class} on {date}.","It's {experience}.","I'm {name}, at {email}."] }),
  quick("education.trial-lesson", "education", "Trial lesson request", ["booking", "registration"], "Ask for a first lesson.", "class", "teachers", [fullName("Student name"), email("Email"), one("Subject", ["Music", "Math", "Reading", "Language", "Other"], { required: true }), one("Best time", DAYPART)], "Request my trial lesson", ["Thanks, we got it", "We'll email to set up the lesson."]),
  quick("sports.swim-lesson-signup", "sports", "Swim lesson sign-up", ["booking", "registration"], "Level, age and the lesson times you'd like.", "class", "teachers", [
    num("Swimmer's age", { required: true, min: 0, max: 99, half: true, key: "age" }),
    one("Level", ["New to water", "Beginner", "Can swim a length"], { required: true }),
    times("Lesson times that work", ["Tue", "Thu", "Sat"], ["9 am", "11 am", "4 pm", "6 pm"], { required: true, key: "lesson_times" }),
    fullName("Parent or swimmer name"), email("Email"),
  ], "Sign up", ["You're signed up", "We'll email the lesson times."]),

  // Callback
  tpl("general.call-me-back", "general", "Call me back", ["lead", "booking"], "Ask for a call in three sentences.", {
    cats: "callback", teams: "sales support", also: ["insurance", "finance"], added: "2026-11-08",
    parts: [
      ["The call",
        drop("When to call", ["this morning", "this afternoon", "this evening", "tomorrow"], { required: true, key: "when", placeholder: "when" }),
        text("Subject", { required: true, key: "subject", placeholder: "what it's about" }),
        drop("Language to speak", ["English", "Spanish", "French"], { key: "language", placeholder: "language" }),
      ],
      ["You", fullName(), phone("Phone", { required: true }), email("Email")],
    ],
    say: ["Please call {name} on {phone} {when}.", "It's about {subject}, and {language} is best.", "If you miss me, write to {email}."],
    submit: "Call me back", end: ["Thanks, we'll call you", "Expect a call at the time you picked."],
  }),
  tpl("insurance.quick-callback", "insurance", "Quick callback", ["lead", "booking"], "Three taps, and an agent calls you.", {
    cats: "callback", teams: "sales", added: "2026-11-08",
    parts: [
      ["Your cover",
        one("What would you like to insure?", ["Car", "Home", "Life", "Business"], { required: true }),
        one("When does your policy end?", ["This month", "In a few months", "I don't have one"], { required: true }),
        one("A good time to call", ["Morning", "Afternoon", "Evening"]),
      ],
      ["You", fullName(), email("Email"), phone("Phone", { required: true })],
    ],
    submit: "Call me", end: ["Thanks, we'll call you", "An agent will call within one business day."],
  }),
  tpl("solar.call-me-about-solar", "solar", "Call me about solar", ["lead", "booking"], "Two sliders, a ZIP code and a number.", {
    cats: "callback", teams: "sales", added: "2026-11-08",
    parts: [
      ["Your home",
        slider("Your power bill each month", 20, 800, { required: true, format: "money", step: 10 }), slider("Years you plan to stay", 0, 30, { unit: "years" }),
        text("ZIP code", { required: true, half: true }),
      ],
      ["You", fullName(), email("Email"), phone("Phone", { required: true })],
    ],
    submit: "Call me", end: ["Thanks, we'll call you", "Expect a call within one business day."],
  }),
];

export const WAVE3_MONEY = [
  // Order
  quick("general.simple-order", "general", "Simple order", ["order"], "Items, prices and a total that adds itself up.", "order", "operations sales", [
    products("Your order", { "Small box": 12, "Medium box": 18, "Large box": 26 }, { required: true, key: "order" }),
    one("How do you want it?", ["Pick it up", "Send it to me, $6"], { required: true, key: "delivery", points: [0, 6] }),
    address("Where should it go?", { show: { key: "delivery", op: "is", value: "Send it to me, $6" } }),
    fullName(), email("Email"),
    calc("Total", "total", "ifempty({order}, 0) + ifempty({delivery}, 0)"),
  ], "Place order", ["Order received", "We'll email you the total and pickup time."], { also: ["retail", "food"] }),
  quick("food.bakery-preorder", "food", "Bakery preorder", ["order"], "Breads and cakes with prices, a pickup day and a total.", "order", "operations", [
    products("What would you like?", { "Sourdough loaf": 8, "Seeded rye": 9, "Baguette": 4, "Cinnamon bun": 3.5, "Apple tart": 24 }, { required: true, key: "order" }),
    date("Pickup day", { required: true, half: true }),
    one("Pickup time", ["8 to 10 am", "10 am to noon", "Noon to 2 pm"], { required: true }),
    fullName("Name for the order"), email("Email"),
    long("Allergies or a message for a cake"),
    calc("Total", "total", "ifempty({order}, 0)"),
  ], "Preorder", ["Order received", "We'll email when it's ready."]),
  quick("ecommerce.reorder", "ecommerce", "Reorder", ["order"], "Your usual items again, with new amounts.", "order", "operations success", [
    products("Same again, how many?", { "House blend, 1 lb": 16, "Dark roast, 1 lb": 17, "Decaf, 1 lb": 18, "Filters, box of 100": 6 }, { required: true, key: "items" }),
    text("Last order number", { half: true }),
    yesno("Ship to the same address?", { required: true, key: "same_address" }),
    address("New address", { show: { key: "same_address", op: "is", value: false } }),
    email("Email"),
    calc("Total", "total", "ifempty({items}, 0)"),
  ], "Reorder", ["Order received", "We'll email your confirmation."], { also: ["retail"] }),

  // Payment
  tpl("general.pay-an-invoice", "general", "Pay an invoice", ["order"], "Say which invoice you're paying, and how.", {
    cats: "payment", teams: "finance", also: ["accounting", "agency"], added: "2026-11-08",
    parts: [
      ["Your payment",
        text("Which invoice", { required: true, key: "invoice", placeholder: "invoice number" }), num("How much", { required: true, key: "sum", placeholder: "250" }),
        drop("How you're paying", ["card", "bank transfer", "check"], { required: true, key: "method", placeholder: "how" }), date("When you'll send it", { key: "day" }),
      ],
      ["You", fullName(), email("Email")],
    ],
    say: ["I'm paying invoice {invoice}, ${sum}, by {method}.", "It should reach you by {day}.", "I'm {name}. Send the receipt to {email}."],
    submit: "Get my payment link", end: ["Thanks, we got it", "We'll email a link to pay."],
  }),
  quick("education.tuition-payment-notice", "education", "Tuition payment notice", ["order"], "Tell the school a payment was sent.", "payment", "finance", [fullName("Student name"), email("Email"), money("Amount sent", { required: true }), date("Date sent", { required: true })], "Send my payment details", ["Thanks, we got it", "We'll email a receipt once it clears."]),
  tpl("real_estate.rent-payment-note", "real_estate", "Rent payment note", ["order"], "A line for each payment, so nothing gets lost.", {
    cats: "payment", teams: "finance operations", added: "2026-11-08",
    parts: [
      ["Your payments", text("Your home or unit", { required: true }), rows("Payments you've made", ["Month", "Amount:number", "Paid by", "Date:date"], "Add a payment", { required: true })],
      ["You", file("A receipt"), fullName(), email("Email")],
    ],
    submit: "Send my payment note", end: ["Thanks, we got it", "We'll confirm when it arrives."],
  }),

  // Donation
  tpl("nonprofit.quick-donation", "nonprofit", "Quick donation", ["order"], "Give in one sentence.", {
    cats: "donation", teams: "finance volunteers", also: ["faith"], added: "2026-11-08",
    parts: [
      ["Your gift",
        num("How much", { required: true, key: "gift", placeholder: "50" }),
        drop("Where it goes", ["where it's needed most", "food", "school books", "clean water"], { required: true, key: "fund", placeholder: "where" }),
        drop("How often", ["once", "every month"], { required: true, key: "often", placeholder: "how often" }),
      ],
      ["You", fullName(), email("Email")],
    ],
    say: ["I'd like to give ${gift} {often}, for {fund}.", "I'm {name}. Send my receipt to {email}."],
    submit: "Give", end: ["Thank you", "We'll email a link to finish your gift."],
  }),
  tpl("faith.offering-pledge", "faith", "Offering pledge", ["order"], "Slide your weekly gift and see the year add up.", {
    cats: "donation", teams: "finance", added: "2026-11-08", kind: "sliders",
    parts: [
      ["Your pledge",
        slider("Weekly gift", 5, 500, { required: true, format: "money", step: 5, key: "weekly" }),
        slider("Weeks in the year you'll give", 1, 52, { required: true, key: "weeks", unit: "weeks" }), calc("Your pledge for the year", "year", "{weekly} * {weeks}"),
      ],
      ["You", one("How will you give?", ["In the plate", "Online", "By check"]), fullName(), email("Email")],
    ],
    submit: "Pledge", end: ["Thank you", "We've recorded your pledge."],
  }),
  tpl("education.class-fund-gift", "education", "Class fund gift", ["order"], "Buy something the class needs.", {
    cats: "donation", teams: "teachers finance", also: ["nonprofit"], added: "2026-11-08",
    parts: [
      ["Your gift",
        products("Something for the class", { "Box of markers": 8, "Picture book": 12, "Science kit": 25, "Seat on the field trip": 18 }, { required: true, key: "gifts" }),
        calc("Your gift comes to", "gift_total", "ifempty({gifts}, 0)"),
      ],
      ["You", text("Teacher or room", { required: true }), text("A note for the students"), fullName(), email("Email")],
    ],
    submit: "Give", end: ["Thank you", "We'll email a link to finish your gift."],
  }),

  // Deposit
  tpl("general.deposit-request", "general", "Deposit request", ["order"], "Tap what you're holding and how you'll pay.", {
    cats: "deposit", teams: "finance sales", also: ["events", "creative"], added: "2026-11-08", kind: "tap",
    parts: [
      ["Your deposit",
        one("What are you holding?", ["A date", "A room", "A place in class", "An item"], { required: true }),
        one("How will you pay the deposit?", ["Card", "Bank transfer", "In person"], { required: true }), date("Hold it for which day?", { required: true }),
      ],
      ["You", fullName(), email("Email")],
    ],
    submit: "Get my payment link", end: ["Thanks, we got it", "We'll email you a link to pay the deposit."],
  }),
  quick("automotive.vehicle-hold", "automotive", "Vehicle hold", ["order"], "Hold a car until you can get there.", "deposit", "sales", [
    text("Stock number or car", { required: true, key: "car", placeholder: "the car or stock number" }), drop("Until", ["tonight", "tomorrow", "the weekend"], { required: true, key: "until", placeholder: "when" }),
    yesno("Trading one in?"), fullName(), phone("Phone", { required: true }), email("Email"),
  ], "Hold it", ["Thanks, we got it", "We'll call to take the deposit."], { say: ["Please hold {car} until {until}.","I'm {name}. Call {phone} or write to {email}."] }),
  quick("pets.litter-deposit", "pets", "Litter deposit request", ["order"], "Reserve a puppy or kitten from a coming litter.", "deposit", "sales", [one("Male or female?", ["Male", "Female", "Either"], { required: true }), text("Litter or parents"), fullName(), email("Email")], "Reserve", ["Thanks, we got it", "We'll email how to send the deposit."]),

  // Subscription
  tpl("general.pause-my-subscription", "general", "Pause my subscription", ["request"], "Pause in three taps.", {
    cats: "subscription", teams: "success support", also: ["ecommerce", "saas"], added: "2026-11-08",
    parts: [
      ["Your pause",
        one("Pause for how long?", ["One month", "Two months", "Three months"], { required: true }),
        one("What's the reason?", ["Money", "I'm traveling", "I have enough for now", "Something else"], { required: true }),
      ],
      ["Coming back", one("Remind you before it starts again?", ["Yes, a week before", "No need"]), email("Email")],
    ],
    submit: "Pause", end: ["Your pause is set", "We'll email before it starts again."],
  }),
  quick("food.meal-box-signup", "food", "Meal box sign-up", ["order"], "Boxes, add-ons and the weekly price.", "subscription", "sales", [
    products("Boxes a week", { "Dinners for two, 3 nights": 42, "Family dinners, 3 nights": 68, "Lunches, 5 days": 45 }, { required: true, key: "boxes" }),
    products("Add to your box", { "Breakfast pack": 14, "Fresh juice": 6, "Kids snacks": 9 }, { key: "extras" }),
    many("We don't eat", ["Meat", "Fish", "Dairy", "Gluten", "Nuts"]),
    one("How often?", ["Every week", "Every two weeks"], { required: true, key: "how_often" }),
    fullName(), email("Email"), address("Delivery address", { required: true }),
    calc("Each delivery", "total", "ifempty({boxes}, 0) + ifempty({extras}, 0)"),
  ], "Sign up", ["You're signed up", "We'll email your first delivery date."], { also: ["agriculture"] }),
  quick("media.change-my-plan", "media", "Change my plan", ["request"], "Switch plans in three questions.", "subscription", "success", [email("Email"), one("New plan", ["Digital", "Print and digital", "Weekend only"], { required: true }), date("Start on")], "Change plan", ["Done", "We'll email to confirm the change."]),

  // Sponsorship
  tpl("events.sponsor-interest", "events", "Sponsor interest", ["lead"], "Slide a budget and rank what you want.", {
    cats: "sponsorship", teams: "events sales", added: "2026-11-08",
    parts: [
      ["Your sponsorship",
        slider("Budget for the event", 500, 50000, { required: true, format: "money", step: 500 }),
        rank("What matters most to you?", ["Our logo in front of people", "Leads to follow up", "Time on stage", "A table at dinner"], { required: true }),
      ],
      ["You", one("Have you sponsored before?", ["Yes", "This is our first"]), fullName(), email(), company("Company", { required: true })],
    ],
    submit: "Ask about sponsoring", end: ["Thanks for your interest", "We'll email the sponsor packet."],
  }),
  quick("sports.team-sponsor-interest", "sports", "Team sponsor interest", ["lead"], "Local businesses ask about sponsoring a team.", "sponsorship", "volunteers", [text("Business name", { required: true }), one("Level", ["Jersey logo", "Banner", "Season sponsor"]), fullName(), email()], "Sponsor the team", ["Thanks for your interest", "A coach or board member will follow up."], { also: ["education"] }),
  quick("nonprofit.sponsor-a-table", "nonprofit", "Sponsor a table", ["lead"], "Sponsor a table at a gala or dinner.", "sponsorship", "events finance", [text("Name on the table", { required: true }), one("Table", ["Silver, 8 seats", "Gold, 10 seats"], { required: true }), fullName(), email()], "Sponsor", ["Thank you", "We'll email the invoice and details."]),

  // Calculator
  quick("general.simple-price-check", "general", "Simple price check", ["lead", "request"], "Slide the amount and see a price straight away.", "calculator", "sales", [
    one("What do you need?", ["Basic", "Standard", "Premium"], { required: true, key: "level", points: [15, 24, 40] }), slider("How many?", 1, 100, { required: true, key: "how_many" }),
    yesno("Need it this week?", { key: "rush" }), email("Email"),
    calc("Estimate", "total", "{level} * {how_many} * if({how_many} >= 50, 0.9, 1)"),
  ], "Check price", ["Thanks, we got it", "We'll email you the price."], { kind: "calculator", also: ["retail", "manufacturing"] }),
  quick("solar.bill-check", "solar", "Electric bill check", ["lead", "request"], "One slider for the bill, and a savings estimate.", "calculator", "sales", [
    slider("Monthly electric bill", 40, 800, { required: true, format: "money", step: 10, key: "bill" }), slider("How much sun does the roof get?", 1, 10, { required: true, key: "sun", help: "1 is mostly shade, 10 is full sun." }),
    text("ZIP code", { required: true, half: true }), email("Email"),
    calc("Could save a year", "yearly", "round({bill} * 12 * (0.35 + {sun} * 0.04))"), calc("Over 20 years", "twenty", "{yearly} * 20"),
  ], "See savings", ["Thanks, we got it", "We'll email your savings estimate."], { kind: "calculator" }),
  quick("finance.loan-payment-check", "finance", "Loan payment check", ["lead", "request"], "Slide the amount and years to see the payment.", "calculator", "sales", [
    slider("Loan amount", 5000, 500000, { required: true, format: "money", step: 5000, key: "amount" }), slider("Years to pay it back", 1, 30, { required: true, unit: "years", key: "years" }), slider("Interest rate", 1, 15, { required: true, unit: "%", step: 0.25, key: "rate" }),
    email("Email"),
    calc("Each month", "month", "{amount} * ({rate} / 1200) / (1 - pow(1 + {rate} / 1200, 0 - {years} * 12))"),
    calc("Interest in all", "interest", "{month} * {years} * 12 - {amount}"),
  ], "Check", ["Thanks, we got it", "We'll email a payment estimate."], { kind: "calculator" }),
];
