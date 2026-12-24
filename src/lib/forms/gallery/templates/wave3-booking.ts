// Wave 3, simple forms: Booking and Orders and payments (docs/template-wave3-plan.md Part 2).
import { fullName, email, phone, company, address, text, long, num, money, one, many, drop, rank, yesno, matrix, date, range, file, products, rows, DAYS, times, slider, between, DAYPART, tpl, quick } from "./build.ts";
import { calc } from "./calcKit.ts";

export const WAVE3_BOOKING = [
  // Appointment
  quick("general.quick-appointment-request", "general", "Quick appointment request", ["booking"], "Let customers request an appointment with a preferred day and time.", "appointment", "operations", [
    text("Purpose of the appointment", { key: "what_for", required: true, placeholder: "a fitting, a check-up" }), date("Preferred day", { required: true, key: "day" }),
    drop("Time of day", ["in the morning", "at midday", "in the afternoon", "in the evening"], { required: true, key: "time_of_day", placeholder: "time of day" }),
    fullName(), email("Email"),
  ], "Request appointment", ["Your appointment request has been received", "We will email you to confirm a time."], { say: ["I would like an appointment for {what_for}.","My preferred day is {day}, {time_of_day}.","My name is {name} and my email is {email}."], also: ["wellness", "beauty"] }),
  tpl("beauty.salon-quick-book", "beauty", "Salon quick book", ["booking"], "Let clients request a salon service with a preferred stylist and day.", {
    cats: "appointment", teams: "operations", added: "2026-11-08",
    parts: [
      ["Your visit",
        drop("Service", ["a haircut", "hair color", "a blowout", "nail care", "eyebrow shaping"], { required: true, key: "service", placeholder: "service" }),
        drop("Preferred stylist", ["any available stylist", "my previous stylist"], { key: "stylist", placeholder: "stylist" }), date("Preferred date", { required: true, key: "day" }),
      ],
      ["Your information", text("Your first name", { required: true, key: "first", placeholder: "first name" }), phone("Phone", { required: true }), email("Email")],
    ],
    say: ["I would like {service} with {stylist} on {day}.", "My name is {first}. You can text me at {phone} or email {email}."],
    submit: "Request appointment", end: ["Your appointment request has been received", "We will text or email you to confirm."],
  }),
  quick("healthcare.new-visit-request", "healthcare", "New visit request", ["booking"], "Let patients request a visit with the reason and preferred timing.", "appointment", "care", [
    fullName(), date("Date of birth", { required: true, key: "born" }),
    drop("What would you like to be seen for?", ["a check-up", "a new concern", "a follow-up", "a vaccine", "another reason"], { required: true, key: "reason", placeholder: "the reason" }),
    drop("Preferred timing", ["this week", "next week", "this month"], { required: true, key: "when", placeholder: "preferred timing" }),
    phone("Phone", { required: true }), email("Email"),
  ], "Request visit", ["Your visit request has been received", "Our front desk will call you to schedule your visit."], { say: ["My name is {name}. I was born on {born}.","I would like to schedule a visit for {reason}, {when} if possible.","You can reach me at {phone} or {email}."], phi: true }),
  quick("pets.quick-vet-visit", "pets", "Quick vet visit request", ["booking"], "Collect a pet's details, the reason for the visit and preferred timing.", "appointment", "care", [
    text("Pet's name", { required: true, key: "pet", placeholder: "pet's name" }), drop("Type of pet", ["dog", "cat", "rabbit", "bird", "other pet"], { required: true, key: "kind", placeholder: "type of pet" }),
    text("Reason for the visit", { required: true, key: "reason", placeholder: "symptoms or concern" }),
    drop("Preferred timing", ["today", "in the next few days", "in the next two weeks"], { required: true, key: "when", placeholder: "preferred timing" }),
    fullName("Your name"), email("Email"), phone(),
  ], "Request visit", ["Your visit request has been received", "We will call you within one business day to arrange a time."], { say: ["{pet} is my {kind}, and needs to see the vet {when}.","The reason for the visit is {reason}.","My name is {name}. My email is {email}, and my phone number is {phone}."] }),

  // Booking
  tpl("general.pick-a-time-window", "general", "Pick a time window", ["booking"], "Let customers choose convenient times for a home visit this week.", {
    cats: "booking", teams: "operations", also: ["construction", "logistics"], added: "2026-11-08",
    parts: [
      ["Your window", times("Which visit times are convenient for you?", DAYS, ["8 to 10", "10 to 12", "12 to 2", "2 to 4", "4 to 6"], { required: true, key: "windows" })],
      ["The visit",
        text("Purpose of the visit", { required: true }), text("Gate code or parking instructions"), one("Will someone be home?", ["Yes", "No, you may proceed without me"]), fullName(), email("Email"),
        phone(),
      ],
    ],
    submit: "Request visit", end: ["Your visit request has been received", "We will email you to confirm your time window."],
  }),
  tpl("coaching.book-a-session", "coaching", "Book a session", ["booking"], "Ask coaching clients what they want to work on and their preferred session length.", {
    cats: "booking", teams: "care founders", added: "2026-11-08",
    parts: [
      ["Your session",
        text("What would you like to work on?", { required: true }), slider("How significant does this feel to you?", 1, 10, { required: true, help: "1 is minor, 10 is constantly on your mind." }),
        slider("Preferred session length", 30, 90, { required: true, step: 15, unit: "minutes" }),
      ],
      ["Your information", fullName(), email("Email")],
    ],
    submit: "Request session", end: { title: "Your session request has been received", text: "We will contact you within one business day to arrange your session." },
  }),
  tpl("creative.mini-session", "creative", "Mini session booking", ["booking"], "Let clients book a mini photo session with prints and see the total price.", {
    cats: "booking", teams: "operations", added: "2026-11-08",
    parts: [
      ["Your session",
        products("Mini sessions", { "15 minutes, 5 photos": 95, "30 minutes, 12 photos": 165 }, { required: true, key: "session" }),
        products("Prints and extras", { "Small photo book": 60, "Extra photo": 12 }, { key: "prints" }),
        calc("Session total", "session_total", "ifempty({session}, 0) + ifempty({prints}, 0)"),
      ],
      ["Date and time", date("Preferred date", { required: true }), num("Number of people in the photos", { half: true }), fullName(), email("Email")],
    ],
    submit: "Book session", end: ["Your session is booked", "We will email you the time and place."],
  }),
  tpl("automotive.service-slot", "automotive", "Service slot request", ["booking"], "Let customers request a vehicle service and choose drop-off times.", {
    cats: "booking", teams: "operations", added: "2026-11-08",
    parts: [
      ["Your slot",
        times("Preferred drop-off times", DAYS, ["7 am", "9 am", "Noon", "3 pm"], { required: true }),
        one("Which service does your vehicle need?", ["Oil change", "Tires", "Brakes", "Other"], { required: true }),
      ],
      ["Your information", text("Vehicle and year", { required: true }), fullName(), email("Email")],
    ],
    submit: "Request service", end: ["Your service request has been received", "We will confirm your drop-off time by email."],
  }),

  // Reservation
  quick("food.table-for-tonight", "food", "Table for tonight", ["booking"], "Let guests request a table for tonight with party size, time and seating.", "reservation", "operations", [
    num("Party size", { required: true, min: 1, max: 20, key: "party", placeholder: "4" }),
    drop("Preferred time", ["6:00", "6:30", "7:00", "7:30", "8:00", "8:30", "9:00"], { required: true, key: "at", placeholder: "time" }),
    drop("Seating preference", ["inside", "on the terrace", "at the bar"], { key: "seat", placeholder: "seating area" }),
    fullName(), email("Email"), long("Allergies or special occasions"),
  ], "Request reservation", ["Your reservation request has been sent", "We will text or email you to confirm your table."], { say: ["I would like a table for {party} tonight at {at}, {seat} if possible.","The reservation is under {name}, and you can reach me at {email}."], also: ["hospitality"] }),
  quick("hospitality.quick-room-hold", "hospitality", "Quick room hold", ["booking"], "Let guests ask to hold a room for their dates and party size.", "reservation", "operations", [
    date("Check-in date", { required: true, key: "from" }), date("Check-out date", { required: true, key: "to" }), num("Number of guests", { min: 1, key: "guests", placeholder: "2" }),
    drop("Room type", ["any room", "a king room", "a room with two queen beds", "a suite"], { key: "room", placeholder: "room type" }), fullName(), email("Email"),
  ], "Request room hold", ["Your room request has been received", "We will email you to confirm your room."], { say: ["Please hold {room} from {from} to {to}.","The number of guests will be {guests}.","The reservation is for {name}, {email}."] }),
  quick("sports.court-reservation", "sports", "Court reservation", ["booking"], "Let players request a court and choose their preferred hours.", "reservation", "operations", [
    one("Type of court", ["Tennis", "Pickleball", "Basketball"], { required: true }),
    times("Preferred hours", ["Fri", "Sat", "Sun"], ["8 am", "10 am", "Noon", "2 pm", "4 pm", "6 pm"], { required: true, key: "hours" }),
    num("Number of players", { key: "players", min: 1, max: 20 }), fullName(), email("Email"),
  ], "Request reservation", ["Your reservation request has been sent", "We will email you to confirm your court."], { also: ["fitness"] }),

  // Rental
  tpl("general.rental-availability-check", "general", "Rental availability check", ["booking", "request"], "Let customers ask whether rental items are available for their dates.", {
    cats: "rental", teams: "operations sales", also: ["events", "sports"], added: "2026-11-08",
    parts: [
      ["Your list", rows("What would you like to rent?", ["Item", "Quantity:number"], "Add an item", { required: true }), range("Rental dates", { required: true })],
      ["Your information", yesno("Would you like delivery?"), fullName(), email("Email")],
    ],
    submit: "Check availability", end: ["Your request has been received", "We will email you if your items are available."],
  }),
  tpl("events.party-rental-request", "events", "Party rental request", ["booking", "request"], "Let customers request tables, tents and other rentals for a party.", {
    cats: "rental", teams: "sales", added: "2026-11-08",
    parts: [
      ["The list", matrix("Which items do you need?", ["Tables", "Chairs", "Tent", "Heaters", "Lights", "Dance floor"], ["Yes", "Maybe", "No"], { required: true })],
      ["The party", date("Date of the party", { required: true }), slider("Expected number of guests", 10, 300, { step: 10 }), fullName(), email("Email")],
    ],
    submit: "Request rental", end: ["Your rental request has been received", "We will email you the price and availability."],
  }),
  tpl("real_estate.short-stay-inquiry", "real_estate", "Short stay inquiry", ["booking", "request"], "Collect a guest's dates, party size and nightly budget for a short stay.", {
    cats: "rental", teams: "sales", also: ["hospitality"], added: "2026-11-08",
    parts: [
      ["Your stay", slider("Number of guests", 1, 16, { required: true }), between("Budget per night ($)", 50, 800, { step: 10 }), range("Preferred dates", { required: true })],
      ["Your information", text("What is the purpose of your visit?"), fullName(), email("Email")],
    ],
    submit: "Send inquiry", end: ["Your inquiry has been received", "We will reply within one day."],
  }),

  // Class and lesson
  quick("fitness.class-spot-request", "fitness", "Class spot request", ["booking", "registration"], "Let members reserve a spot in a fitness class and share their experience.", "class", "operations", [
    drop("Class", ["Yoga", "Spin", "HIIT", "Pilates", "Boxing"], { required: true, key: "class", placeholder: "which class" }), date("Class date", { required: true, key: "date" }),
    drop("Your experience with this class", ["my first class", "my first class in some time", "a class I take every week"], { key: "experience", placeholder: "your experience" }),
    fullName(), email("Email"),
  ], "Reserve spot", ["Your spot is reserved", "We will email you a reminder."], { say: ["Please reserve a spot for me in {class} on {date}.","This is {experience}.","My name is {name}, and my email is {email}."] }),
  quick("education.trial-lesson", "education", "Trial lesson request", ["booking", "registration"], "Let families request a trial lesson by subject and time of day.", "class", "teachers", [fullName("Student name"), email("Email"), one("Subject", ["Music", "Math", "Reading", "Language", "Other"], { required: true }), one("Preferred time", DAYPART)], "Request trial lesson", ["Your request has been received", "We will email you to arrange the lesson."]),
  quick("sports.swim-lesson-signup", "sports", "Swim lesson sign-up", ["booking", "registration"], "Collect a swimmer's age, level and preferred lesson times.", "class", "teachers", [
    num("Swimmer's age", { required: true, min: 0, max: 99, half: true, key: "age" }),
    one("Swimming level", ["New to the water", "Beginner", "Able to swim a full length"], { required: true }),
    times("Preferred lesson times", ["Tue", "Thu", "Sat"], ["9 am", "11 am", "4 pm", "6 pm"], { required: true, key: "lesson_times" }),
    fullName("Name of parent or swimmer"), email("Email"),
  ], "Sign up", ["You are signed up", "We will email you the lesson times."]),

  // Callback
  tpl("general.call-me-back", "general", "Request a call", ["lead", "booking"], "Let customers request a call by time, subject and language.", {
    cats: "callback", teams: "sales support", also: ["insurance", "finance"], added: "2026-11-08",
    parts: [
      ["The call",
        drop("Preferred time for a call", ["this morning", "this afternoon", "this evening", "tomorrow"], { required: true, key: "when", placeholder: "preferred time" }),
        text("Subject of the call", { required: true, key: "subject", placeholder: "subject" }),
        drop("Language for the call", ["English", "Spanish", "French"], { key: "language", placeholder: "language" }),
      ],
      ["Your information", fullName(), phone("Phone", { required: true }), email("Email")],
    ],
    say: ["Please call {name} at {phone} {when}.", "The call is about {subject}, and my preferred language is {language}.", "If you are unable to reach me, please email {email}."],
    submit: "Request a call", end: ["Your call request has been received", "We will call you at the time you selected."],
  }),
  tpl("insurance.quick-callback", "insurance", "Quick callback", ["lead", "booking"], "Let customers request a call from an insurance agent about a policy.", {
    cats: "callback", teams: "sales", added: "2026-11-08",
    parts: [
      ["Your cover",
        one("What would you like to insure?", ["Car", "Home", "Life", "Business"], { required: true }),
        one("When does your current policy end?", ["This month", "In a few months", "No current policy"], { required: true }),
        one("When should an agent call you?", ["Morning", "Afternoon", "Evening"]),
      ],
      ["Your information", fullName(), email("Email"), phone("Phone", { required: true })],
    ],
    submit: "Request call", end: ["Your call request has been received", "An agent will call you within one business day."],
  }),
  tpl("solar.call-me-about-solar", "solar", "Call me about solar", ["lead", "booking"], "Collect a homeowner's power bill, plans and location before a call about solar.", {
    cats: "callback", teams: "sales", added: "2026-11-08",
    parts: [
      ["Your home",
        slider("Average monthly power bill", 20, 800, { required: true, format: "money", step: 10 }), slider("How long do you plan to stay in your home?", 0, 30, { unit: "years" }),
        text("ZIP code", { required: true, half: true }),
      ],
      ["Your information", fullName(), email("Email"), phone("Phone", { required: true })],
    ],
    submit: "Request call", end: ["Your call request has been received", "We will call you within one business day."],
  }),
];

export const WAVE3_MONEY = [
  // Order
  quick("general.simple-order", "general", "Simple order", ["order"], "Take orders for priced items with pickup or delivery and an automatic total.", "order", "operations sales", [
    products("Your order", { "Small box": 12, "Medium box": 18, "Large box": 26 }, { required: true, key: "order" }),
    one("How would you like to receive your order?", ["Pickup", "Delivery, $6"], { required: true, key: "delivery", points: [0, 6] }),
    address("Delivery address", { show: { key: "delivery", op: "is", value: "Delivery, $6" } }),
    fullName(), email("Email"),
    calc("Total", "total", "ifempty({order}, 0) + ifempty({delivery}, 0)"),
  ], "Place order", ["Your order has been received", "We will email you the total and pickup time."], { also: ["retail", "food"] }),
  quick("food.bakery-preorder", "food", "Bakery preorder", ["order"], "Take preorders for breads and cakes with a pickup day, time and total.", "order", "operations", [
    products("What would you like to order?", { "Sourdough loaf": 8, "Seeded rye": 9, "Baguette": 4, "Cinnamon bun": 3.5, "Apple tart": 24 }, { required: true, key: "order" }),
    date("Pickup day", { required: true, half: true }),
    one("Pickup time", ["8 to 10 am", "10 am to noon", "Noon to 2 pm"], { required: true }),
    fullName("Name for the order"), email("Email"),
    long("Allergies or a message for a cake"),
    calc("Total", "total", "ifempty({order}, 0)"),
  ], "Place preorder", ["Your order has been received", "We will email you when it is ready."]),
  quick("ecommerce.reorder", "ecommerce", "Reorder", ["order"], "Let returning customers reorder their usual items in new quantities.", "order", "operations success", [
    products("Which items would you like to reorder?", { "House blend, 1 lb": 16, "Dark roast, 1 lb": 17, "Decaf, 1 lb": 18, "Filters, box of 100": 6 }, { required: true, key: "items" }),
    text("Previous order number", { key: "last_order_number", half: true }),
    yesno("Should we ship to the same address?", { required: true, key: "same_address" }),
    address("New shipping address", { show: { key: "same_address", op: "is", value: false } }),
    email("Email"),
    calc("Total", "total", "ifempty({items}, 0)"),
  ], "Reorder", ["Your order has been received", "We will email you a confirmation."], { also: ["retail"] }),

  // Payment
  tpl("general.pay-an-invoice", "general", "Pay an invoice", ["order"], "Let customers specify an invoice, amount and payment method.", {
    cats: "payment", teams: "finance", also: ["accounting", "agency"], added: "2026-11-08",
    parts: [
      ["Your payment",
        text("Invoice number", { required: true, key: "invoice", placeholder: "invoice number" }), num("Payment amount", { required: true, key: "sum", placeholder: "250" }),
        drop("Payment method", ["card", "bank transfer", "check"], { required: true, key: "method", placeholder: "payment method" }), date("Expected payment date", { key: "day" }),
      ],
      ["Your information", fullName(), email("Email")],
    ],
    say: ["I am paying invoice {invoice}, ${sum}, by {method}.", "You should receive the payment by {day}.", "My name is {name}. Please send the receipt to {email}."],
    submit: "Request payment link", end: ["Your payment details have been received", "We will email you a payment link."],
  }),
  quick("education.tuition-payment-notice", "education", "Tuition payment notice", ["order"], "Let families notify the school that a tuition payment has been sent.", "payment", "finance", [fullName("Student name"), email("Email"), money("Amount sent", { required: true }), date("Date sent", { required: true })], "Submit payment details", ["Your payment notice has been received", "We will email you a receipt once the payment clears."]),
  tpl("real_estate.rent-payment-note", "real_estate", "Rent payment note", ["order"], "Let tenants list each rent payment and attach a receipt.", {
    cats: "payment", teams: "finance operations", added: "2026-11-08",
    parts: [
      ["Your payments", text("Home or unit number", { required: true }), rows("Payments made", ["Month", "Amount:number", "Paid by", "Date:date"], "Add a payment", { required: true })],
      ["Your information", file("Payment receipt"), fullName(), email("Email")],
    ],
    submit: "Submit payment details", end: ["Your payment details have been received", "We will confirm when your payment arrives."],
  }),

  // Donation
  tpl("nonprofit.quick-donation", "nonprofit", "Quick donation", ["order"], "Let donors choose an amount, a fund and how often to give.", {
    cats: "donation", teams: "finance volunteers", also: ["faith"], added: "2026-11-08",
    parts: [
      ["Your gift",
        num("Donation amount", { required: true, key: "gift", placeholder: "50" }),
        drop("Which cause would you like to support?", ["the greatest need", "food", "school books", "clean water"], { required: true, key: "fund", placeholder: "cause" }),
        drop("How often would you like to give?", ["once", "every month"], { required: true, key: "often", placeholder: "frequency" }),
      ],
      ["Your information", fullName(), email("Email")],
    ],
    say: ["I would like to give ${gift} {often} to support {fund}.", "My name is {name}. Please send my receipt to {email}."],
    submit: "Submit donation", end: ["Thank you", "We will email you a link to complete your gift."],
  }),
  tpl("faith.offering-pledge", "faith", "Offering pledge", ["order"], "Let members pledge a weekly gift and see the yearly total.", {
    cats: "donation", teams: "finance", added: "2026-11-08", kind: "sliders",
    parts: [
      ["Your pledge",
        slider("Weekly gift amount", 5, 500, { required: true, format: "money", step: 5, key: "weekly" }),
        slider("Number of weeks you plan to give", 1, 52, { required: true, key: "weeks", unit: "weeks" }), calc("Your total pledge for the year", "year", "{weekly} * {weeks}"),
      ],
      ["Your information", one("How do you plan to give?", ["In the collection plate", "Online", "By check"]), fullName(), email("Email")],
    ],
    submit: "Submit pledge", end: ["Thank you", "Your pledge has been recorded."],
  }),
  tpl("education.class-fund-gift", "education", "Class fund gift", ["order"], "Let families contribute items a class needs and see the total cost.", {
    cats: "donation", teams: "teachers finance", also: ["nonprofit"], added: "2026-11-08",
    parts: [
      ["Your gift",
        products("Gifts for the class", { "Box of markers": 8, "Picture book": 12, "Science kit": 25, "Seat on the field trip": 18 }, { required: true, key: "gifts" }),
        calc("Gift total", "gift_total", "ifempty({gifts}, 0)"),
      ],
      ["Your information", text("Teacher or room number", { required: true }), text("Message for the students"), fullName(), email("Email")],
    ],
    submit: "Submit gift", end: ["Thank you", "We will email you a link to complete your gift."],
  }),

  // Deposit
  tpl("general.deposit-request", "general", "Deposit request", ["order"], "Let customers place a deposit to hold a date, room, class or item.", {
    cats: "deposit", teams: "finance sales", also: ["events", "creative"], added: "2026-11-08", kind: "tap",
    parts: [
      ["Your deposit",
        one("What would you like to reserve?", ["A date", "A room", "A place in a class", "An item"], { required: true }),
        one("How would you like to pay the deposit?", ["Card", "Bank transfer", "In person"], { required: true }), date("Reservation date", { required: true }),
      ],
      ["Your information", fullName(), email("Email")],
    ],
    submit: "Request payment link", end: ["Your deposit request has been received", "We will email you a link to pay the deposit."],
  }),
  quick("automotive.vehicle-hold", "automotive", "Vehicle hold", ["order"], "Let buyers ask the dealership to hold a vehicle for a short time.", "deposit", "sales", [
    text("Stock number or vehicle", { required: true, key: "car", placeholder: "the vehicle or stock number" }), drop("Hold until", ["tonight", "tomorrow", "the weekend"], { required: true, key: "until", placeholder: "when" }),
    yesno("Do you have a vehicle to trade in?"), fullName(), phone("Phone", { required: true }), email("Email"),
  ], "Request vehicle hold", ["Your hold request has been received", "We will call you to arrange the deposit."], { say: ["Please hold {car} until {until}.","My name is {name}. You can reach me at {phone} or {email}."] }),
  quick("pets.litter-deposit", "pets", "Litter deposit request", ["order"], "Let buyers request a puppy or kitten from an upcoming litter.", "deposit", "sales", [one("Do you prefer a male or a female?", ["Male", "Female", "No preference"], { required: true }), text("Litter or parents of interest"), fullName(), email("Email")], "Request reservation", ["Your request has been received", "We will email you instructions for sending the deposit."]),

  // Subscription
  tpl("general.pause-my-subscription", "general", "Pause my subscription", ["request"], "Let subscribers pause for one to three months and give a reason.", {
    cats: "subscription", teams: "success support", also: ["ecommerce", "saas"], added: "2026-11-08",
    parts: [
      ["Your pause",
        one("How long would you like to pause?", ["One month", "Two months", "Three months"], { required: true }),
        one("What is your reason for pausing?", ["Cost", "Travel", "Sufficient supply for now", "Other"], { required: true }),
      ],
      ["Future visits", one("Would you like a reminder before it resumes?", ["Yes, one week before", "No, thank you"]), email("Email")],
    ],
    submit: "Pause subscription", end: ["Your subscription has been paused", "We will email you before it resumes."],
  }),
  quick("food.meal-box-signup", "food", "Meal box sign-up", ["order"], "Let customers choose meal boxes, add-ons and delivery frequency, with the price.", "subscription", "sales", [
    products("Meal boxes per week", { "Dinners for two, 3 nights": 42, "Family dinners, 3 nights": 68, "Lunches, 5 days": 45 }, { required: true, key: "boxes" }),
    products("Optional add-ons", { "Breakfast pack": 14, "Fresh juice": 6, "Children's snacks": 9 }, { key: "extras" }),
    many("Foods to exclude", ["Meat", "Fish", "Dairy", "Gluten", "Nuts"], { key: "we_dont_eat" }),
    one("How often would you like delivery?", ["Every week", "Every two weeks"], { required: true, key: "how_often" }),
    fullName(), email("Email"), address("Delivery address", { required: true }),
    calc("Price per delivery", "total", "ifempty({boxes}, 0) + ifempty({extras}, 0)"),
  ], "Sign up", ["You are signed up", "We will email you your first delivery date."], { also: ["agriculture"] }),
  quick("media.change-my-plan", "media", "Change my plan", ["request"], "Let subscribers choose a new plan and the date it should start.", "subscription", "success", [email("Email"), one("New plan", ["Digital", "Print and digital", "Weekend only"], { required: true }), date("Preferred start date", { key: "start_on" })], "Change plan", ["Your plan change has been received", "We will email you to confirm the change."]),

  // Sponsorship
  tpl("events.sponsor-interest", "events", "Sponsor interest", ["lead"], "Ask potential sponsors about their budget and the benefits they value most.", {
    cats: "sponsorship", teams: "events sales", added: "2026-11-08",
    parts: [
      ["Your sponsorship",
        slider("Sponsorship budget", 500, 50000, { required: true, format: "money", step: 500 }),
        rank("What matters most to you?", ["Logo visibility", "Sales leads", "Speaking opportunity", "Reserved table at dinner"], { required: true }),
      ],
      ["Your information", one("Have you sponsored an event before?", ["Yes", "No, this would be our first"]), fullName(), email(), company("Company", { required: true })],
    ],
    submit: "Request sponsor details", end: ["Thank you for your interest", "We will email you the sponsor packet."],
  }),
  quick("sports.team-sponsor-interest", "sports", "Team sponsor interest", ["lead"], "Let local businesses express interest in sponsoring a team.", "sponsorship", "volunteers", [text("Business name", { required: true }), one("Sponsorship level", ["Jersey logo", "Banner", "Season sponsor"]), fullName(), email()], "Submit interest", ["Thank you for your interest", "A coach or board member will contact you."], { also: ["education"] }),
  quick("nonprofit.sponsor-a-table", "nonprofit", "Sponsor a table", ["lead"], "Let supporters sponsor a table at a gala or dinner.", "sponsorship", "events finance", [text("Name to display on the table", { required: true }), one("Table level", ["Silver, 8 seats", "Gold, 10 seats"], { required: true }), fullName(), email()], "Sponsor a table", ["Thank you", "We will email you the invoice and details."]),

  // Calculator
  quick("general.simple-price-check", "general", "Simple price check", ["lead", "request"], "Let customers choose an option and quantity and see an estimated price.", "calculator", "sales", [
    one("Which option do you need?", ["Basic", "Standard", "Premium"], { required: true, key: "level", points: [15, 24, 40] }), slider("Quantity", 1, 100, { required: true, key: "how_many" }),
    yesno("Do you need it this week?", { key: "rush" }), email("Email"),
    calc("Estimated price", "total", "{level} * {how_many} * if({how_many} >= 50, 0.9, 1)"),
  ], "Request price", ["Your request has been received", "We will email you the price."], { kind: "calculator", also: ["retail", "manufacturing"] }),
  quick("solar.bill-check", "solar", "Electric bill check", ["lead", "request"], "Estimate a homeowner's solar savings from their electric bill and roof.", "calculator", "sales", [
    slider("Monthly electric bill", 40, 800, { required: true, format: "money", step: 10, key: "bill" }), slider("How much sun does your roof receive?", 1, 10, { required: true, key: "sun", help: "1 is mostly shade, 10 is full sun." }),
    text("ZIP code", { required: true, half: true }), email("Email"),
    calc("Estimated savings per year", "yearly", "round({bill} * 12 * (0.35 + {sun} * 0.04))"), calc("Estimated savings over 20 years", "twenty", "{yearly} * 20"),
  ], "View savings", ["Your information has been received", "We will email you your savings estimate."], { kind: "calculator" }),
  quick("finance.loan-payment-check", "finance", "Loan payment check", ["lead", "request"], "Let borrowers adjust the loan amount and term to see the monthly payment and total interest.", "calculator", "sales", [
    slider("Loan amount", 5000, 500000, { required: true, format: "money", step: 5000, key: "amount" }), slider("Repayment term", 1, 30, { required: true, unit: "years", key: "years" }), slider("Interest rate", 1, 15, { required: true, unit: "%", step: 0.25, key: "rate" }),
    email("Email"),
    calc("Monthly payment", "month", "{amount} * ({rate} / 1200) / (1 - pow(1 + {rate} / 1200, 0 - {years} * 12))"),
    calc("Total interest", "interest", "{month} * {years} * 12 - {amount}"),
  ], "Request payment estimate", ["Your request has been received", "We will email you a payment estimate."], { kind: "calculator" }),
];
