// Wave 3, simple forms: Booking and Orders and payments (docs/template-wave3-plan.md Part 2).
import { DAYPART, date, drop, email, fullName, money, num, one, phone, quick, text, time, yesno, times, DAYS, long, address, products, many, slider } from "./build.ts";
import { calc } from "./calcKit.ts";

export const WAVE3_BOOKING = [
  // Appointment
  quick("general.quick-appointment-request", "general", "Quick appointment request", ["booking"], "Ask for a day and a time in a sentence.", "appointment", "operations", [
    text("What for", { key: "what_for", required: true, placeholder: "a fitting, a check-up" }), date("Preferred day", { required: true, key: "day" }),
    drop("Time of day", ["in the morning", "at midday", "in the afternoon", "in the evening"], { required: true, key: "time_of_day", placeholder: "time of day" }),
    fullName(), email("Email"),
  ], "Request", ["Thanks, we got it", "We'll email you to confirm a time."], { say: ["I'd like an appointment for {what_for}.","{day} would suit me, {time_of_day}.","My name is {name} and my email is {email}."], also: ["wellness", "beauty"] }),
  quick("beauty.salon-quick-book", "beauty", "Salon quick book", ["booking"], "Service, stylist and day in two sentences.", "appointment", "operations", [
    drop("Service", ["a cut", "color", "a blowout", "nails", "brows"], { required: true, key: "service", placeholder: "service" }),
    drop("Stylist", ["anyone free", "the person I saw last time"], { key: "stylist", placeholder: "who" }), date("Day", { required: true, key: "day" }),
    fullName(), email("Email"), phone(),
  ], "Request", ["Thanks, we got it", "We'll text or email to confirm."], { say: ["I'd like {service} with {stylist} on {day}.","I'm {name}. Confirm at {email} or text {phone}."] }),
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
  ], "Request", ["Thanks, we got it", "We'll call to set a time."], { say: ["{pet} is my {kind}, and needs to see the vet {when}.","The reason: {reason}.","I'm {name}. My email is {email}, and my phone is {phone}."] }),

  // Booking
  quick("general.pick-a-time-window", "general", "Pick a time window", ["booking"], "Tap the windows that suit you this week.", "booking", "operations", [
    times("When could we come?", DAYS, ["8 to 10", "10 to 12", "12 to 2", "2 to 4", "4 to 6"], { required: true, key: "windows" }),
    text("What's the visit for?"), fullName(), email("Email"), phone(),
  ], "Book", ["You're booked in", "We'll email to confirm your window."], { also: ["construction", "logistics"] }),
  quick("coaching.book-a-session", "coaching", "Book a session", ["booking"], "Name, email and what you want to work on.", "booking", "care founders", [fullName(), email("Email"), text("What do you want to work on?")], "Pick a time", { title: "Thanks, we got it", text: "We'll reach out to set up your session." }),
  quick("creative.mini-session", "creative", "Mini session booking", ["booking"], "Grab a short photo session slot.", "booking", "operations", [fullName(), email("Email"), num("People in the photo", { required: true }), date("Day", { required: true })], "Book", ["You're booked in", "We'll email the time and place."]),
  quick("automotive.service-slot", "automotive", "Service slot request", ["booking"], "Car, service and a day.", "booking", "operations", [fullName(), email("Email"), text("Year, make and model", { required: true }), one("Service", ["Oil change", "Tires", "Brakes", "Check engine light", "Other"], { required: true }), date("Day")], "Request", ["Thanks, we got it", "We'll confirm your slot by email."]),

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
  quick("general.rental-availability-check", "general", "Rental availability check", ["booking", "request"], "Ask if an item is free on your dates.", "rental", "operations sales", [fullName(), email("Email"), text("What would you like to rent?", { required: true }), { kind: "date_range", label: "Dates", required: true }], "Check", ["Thanks, we got it", "We'll email you if it's free."], { also: ["events", "sports"] }),
  quick("events.party-rental-request", "events", "Party rental request", ["booking", "request"], "Tables, chairs or a tent for one date.", "rental", "sales", [fullName(), email("Email"), date("Event date", { required: true }), one("What do you need?", ["Tables and chairs", "Tent", "Bounce house", "Lights and sound"], { required: true })], "Request", ["Thanks, we got it", "We'll email a price and availability."]),
  quick("real_estate.short-stay-inquiry", "real_estate", "Short stay inquiry", ["booking", "request"], "Ask about a furnished unit for a short stay.", "rental", "sales", [fullName(), email("Email"), { kind: "date_range", label: "Dates", required: true }, num("Guests")], "Ask", ["Thanks, we got it", "We'll reply within one day."], { also: ["hospitality"] }),

  // Class and lesson
  quick("fitness.class-spot-request", "fitness", "Class spot request", ["booking", "registration"], "Save a spot in class by filling the gaps.", "class", "operations", [
    drop("Class", ["Yoga", "Spin", "HIIT", "Pilates", "Boxing"], { required: true, key: "class", placeholder: "which class" }), date("Date", { required: true, key: "date" }),
    drop("Experience", ["my first time", "a while since my last one", "something I do every week"], { key: "experience", placeholder: "how new you are" }),
    fullName(), email("Email"),
  ], "Save my spot", ["You're in", "We'll email you a reminder."], { say: ["Save me a spot in {class} on {date}.","It's {experience}.","I'm {name}, at {email}."] }),
  quick("education.trial-lesson", "education", "Trial lesson request", ["booking", "registration"], "Ask for a first lesson.", "class", "teachers", [fullName("Student name"), email("Email"), one("Subject", ["Music", "Math", "Reading", "Language", "Other"], { required: true }), one("Best time", DAYPART)], "Request", ["Thanks, we got it", "We'll email to set up the lesson."]),
  quick("sports.swim-lesson-signup", "sports", "Swim lesson sign-up", ["booking", "registration"], "Level, age and the lesson times you'd like.", "class", "teachers", [
    num("Swimmer's age", { required: true, min: 0, max: 99, half: true, key: "age" }),
    one("Level", ["New to water", "Beginner", "Can swim a length"], { required: true }),
    times("Lesson times that work", ["Tue", "Thu", "Sat"], ["9 am", "11 am", "4 pm", "6 pm"], { required: true, key: "lesson_times" }),
    fullName("Parent or swimmer name"), email("Email"),
  ], "Sign up", ["You're signed up", "We'll email the lesson times."]),

  // Callback
  quick("general.call-me-back", "general", "Call me back", ["lead", "booking"], "One sentence, and the phone rings.", "callback", "sales support", [
    fullName(), phone("Phone", { required: true }), drop("Best time to call", ["in the morning", "in the afternoon", "in the evening"], { required: true, placeholder: "when" }),
    text("What it's about", { key: "about", placeholder: "what you need help with" }), email("Email"),
  ], "Call me back", ["Thanks, we'll call you", "Expect a call at the time you picked."], { say: ["Hi, I'm {name}.","Please call me on {phone}, {Best time to call} is best.","It's about {about}.","If you miss me, write to {email}."], also: ["insurance", "finance"] }),
  quick("insurance.quick-callback", "insurance", "Quick callback", ["lead", "booking"], "Ask an agent to call about coverage.", "callback", "sales", [fullName(), email("Email"), phone("Phone", { required: true }), one("Coverage", ["Auto", "Home", "Life", "Business"], { required: true })], "Call me", ["Thanks, we'll call you", "An agent will call within one business day."]),
  quick("solar.call-me-about-solar", "solar", "Call me about solar", ["lead", "booking"], "Phone, ZIP and a time to call.", "callback", "sales", [fullName(), email("Email"), phone("Phone", { required: true }), text("ZIP code", { required: true })], "Call me", ["Thanks, we'll call you", "Expect a call within one business day."]),
];

export const WAVE3_MONEY = [
  // Order
  quick("general.simple-order", "general", "Simple order", ["order"], "Items, prices and a total that adds itself up.", "order", "operations sales", [
    products("Your order", { "Small box": 12, "Medium box": 18, "Large box": 26 }, { required: true, key: "order" }),
    one("How do you want it?", ["Pick it up", "Send it to me, $6"], { required: true, key: "delivery", points: [0, 6] }),
    address("Where should it go?", { show: { key: "delivery", op: "is", value: "Send it to me, $6" } }),
    fullName(), email("Email"),
    calc("Total", "total", "ifempty({order}, 0) + {delivery}"),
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
  quick("general.pay-an-invoice", "general", "Pay an invoice", ["order"], "Amount and invoice number.", "payment", "finance", [fullName(), email("Email"), text("Invoice number", { required: true }), money("Amount", { required: true })], "Continue", ["Thanks, we got it", "We'll email a link to pay."], { also: ["accounting", "agency"] }),
  quick("education.tuition-payment-notice", "education", "Tuition payment notice", ["order"], "Tell the school a payment was sent.", "payment", "finance", [fullName("Student name"), email("Email"), money("Amount sent", { required: true }), date("Date sent", { required: true })], "Send", ["Thanks, we got it", "We'll email a receipt once it clears."]),
  quick("real_estate.rent-payment-note", "real_estate", "Rent payment note", ["order"], "Let a landlord know rent is on its way.", "payment", "finance operations", [fullName(), email("Email"), text("Unit", { required: true }), money("Amount", { required: true }), one("Paid by", ["Bank transfer", "Check", "Money order"])], "Send", ["Thanks, we got it", "We'll confirm when it arrives."]),

  // Donation
  quick("nonprofit.quick-donation", "nonprofit", "Quick donation", ["order"], "Pick an amount and give.", "donation", "finance volunteers", [fullName(), email("Email"), one("Amount", ["$10", "$25", "$50", "$100", "Other"], { required: true })], "Give", ["Thank you", "We'll email a link to finish your gift."], { also: ["faith"] }),
  quick("faith.offering-pledge", "faith", "Offering pledge", ["order"], "Pledge a gift for the year.", "donation", "finance", [fullName(), email("Email"), money("Pledge amount", { required: true }), one("How often?", ["Once", "Monthly", "Yearly"])], "Pledge", ["Thank you", "We've recorded your pledge."]),
  quick("education.class-fund-gift", "education", "Class fund gift", ["order"], "Give to a class trip or project.", "donation", "teachers finance", [fullName(), email("Email"), text("Class or project", { required: true }), money("Amount", { required: true })], "Give", ["Thank you", "We'll email a link to finish your gift."], { also: ["nonprofit"] }),

  // Deposit
  quick("general.deposit-request", "general", "Deposit request", ["order"], "Hold a date or item with a deposit.", "deposit", "finance sales", [fullName(), email("Email"), text("What are you holding?", { required: true }), date("Date")], "Continue", ["Thanks, we got it", "We'll email you a link to pay the deposit."], { also: ["events", "creative"] }),
  quick("automotive.vehicle-hold", "automotive", "Vehicle hold", ["order"], "Hold a car until you can get there.", "deposit", "sales", [
    text("Stock number or car", { required: true, key: "car", placeholder: "the car or stock number" }), drop("Until", ["tonight", "tomorrow", "the weekend"], { required: true, key: "until", placeholder: "when" }),
    yesno("Trading one in?"), fullName(), phone("Phone", { required: true }), email("Email"),
  ], "Hold it", ["Thanks, we got it", "We'll call to take the deposit."], { say: ["Please hold {car} until {until}.","I'm {name}. Call {phone} or write to {email}."] }),
  quick("pets.litter-deposit", "pets", "Litter deposit request", ["order"], "Reserve a puppy or kitten from a coming litter.", "deposit", "sales", [fullName(), email("Email"), one("Male or female?", ["Male", "Female", "Either"], { required: true }), text("Litter or parents")], "Reserve", ["Thanks, we got it", "We'll email how to send the deposit."]),

  // Subscription
  quick("general.pause-my-subscription", "general", "Pause my subscription", ["request"], "Pause for a while without canceling.", "subscription", "success support", [email("Email"), one("Pause for", ["2 weeks", "1 month", "2 months", "3 months"], { required: true }), text("Reason")], "Pause", ["Your pause is set", "We'll email before it starts again."], { also: ["ecommerce", "saas"] }),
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
  quick("events.sponsor-interest", "events", "Sponsor interest", ["lead"], "A short first step for sponsors.", "sponsorship", "events sales", [fullName(), email(), text("Company", { required: true, map: "company" }), one("Budget", ["Under $1,000", "$1,000 to $5,000", "$5,000 to $20,000", "Over $20,000"])], "Send", ["Thanks for your interest", "We'll email the sponsor packet."]),
  quick("sports.team-sponsor-interest", "sports", "Team sponsor interest", ["lead"], "Local businesses ask about sponsoring a team.", "sponsorship", "volunteers", [fullName(), email(), text("Business name", { required: true }), one("Level", ["Jersey logo", "Banner", "Season sponsor"])], "Send", ["Thanks for your interest", "A coach or board member will follow up."], { also: ["education"] }),
  quick("nonprofit.sponsor-a-table", "nonprofit", "Sponsor a table", ["lead"], "Sponsor a table at a gala or dinner.", "sponsorship", "events finance", [fullName(), email(), text("Name on the table", { required: true }), one("Table", ["Silver, 8 seats", "Gold, 10 seats"], { required: true })], "Sponsor", ["Thank you", "We'll email the invoice and details."]),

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
