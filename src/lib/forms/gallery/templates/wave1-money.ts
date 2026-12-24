// Wave 1, orders and payments: orders, price calculators, payments, deposits, donations, subscriptions and
// sponsorships across food, retail, ecommerce, nonprofits, home services, solar, SaaS, farms, sports, faith and media.
import type { Cond } from "../types.ts";
import { fullName, email, phone, company, website, jobTitle, address, text, long, num, money, email2, phone2, one, many, drop, yesno, agree, date, range, file, sign, products, amount, when, TIMELINE, go, tpl } from "./build.ts";

/** A calculation that reads earlier answers by key. Money in USD unless the format says otherwise. */
const calc = (label: string, key: string, formula: string, format: "money" | "number" | "percent" = "money", o: { visible?: boolean } = {}) => ({
  kind: "calc" as const,
  label,
  key,
  formula,
  format,
  ...(format === "money" ? { currency: "USD" } : {}),
  ...o,
});
/** A payment that charges a calculation. */
const pay = (label: string, from: string, o: { show?: Cond } = {}) => ({ kind: "payment" as const, label, from, currency: "USD", ...o });

const ADDED = "2026-11-03";

// Choices more than one field reads.
const FULL_SUN = "Full sun most of the day";
const CAMP_GRADES = ["Kindergarten", "1st", "2nd", "3rd", "4th", "5th", "6th", "7th", "8th"];
const CAMP_WEEKS = ["Week 1", "Week 2", "Week 3", "Week 4", "Week 5", "Week 6"];
const CAMP_DAYS = ["Half day, $180 a week", "Full day, $295 a week"];

export const WAVE1_MONEY = [
  // Food
  tpl("food.custom-cake-order", "food", "Custom cake order", ["order", "request"], "Take custom cake orders with an instant price estimate and a deposit.", {
    cats: "order deposit calculator",
    teams: "sales operations",
    subs: "bakeries",
    added: ADDED,
    intro: "Tell us about your cake. We confirm every order within one business day.",
    pages: [
      {
        title: "Your cake",
        fields: [
          one("Size", ["6 inch, serves 8 to 10, $45", "8 inch, serves 14 to 18, $65", "10 inch, serves 24 to 30, $90", "Two tiers, serves 40 to 50, $180"], {
            required: true,
            key: "size",
            points: [45, 65, 90, 180],
            save: "cake_size",
          }),
          drop("Flavor", ["Vanilla", "Chocolate", "Red velvet", "Lemon", "Carrot", "Marble"], { required: true }),
          drop("Filling", ["Buttercream", "Chocolate ganache", "Raspberry", "Lemon curd", "Cream cheese"]),
          many("Extras", ["Fresh flowers, $25", "Custom topper, $20", "Printed photo, $15", "Gold leaf, $15"], { key: "extras", points: [25, 20, 15, 15] }),
          text("Message on the cake", { placeholder: "Happy birthday, Maya" }),
          file("Inspiration photo"),
        ],
      },
      {
        title: "Pickup or delivery",
        fields: [
          date("Date needed", { required: true }),
          one("Pickup or delivery", ["Pickup", "Delivery, $20"], { required: true, key: "handoff", points: [0, 20] }),
          address("Delivery address", { required: true, show: when("handoff", "is", "Delivery, $20") }),
          fullName(),
          email("Email"),
          phone("Phone", { required: true }),
          calc("Estimated total", "total", "{size} + ifempty({extras}, 0) + {handoff}"),
          calc("Deposit due today", "deposit", "round({total} / 2)"),
          pay("Pay the deposit", "deposit"),
        ],
      },
    ],
    submit: "Place order",
    end: ["Your cake order has been received", "We'll confirm the details within one business day."],
  }),
  tpl("food.catering-calculator", "food", "Catering price calculator", ["order", "request"], "Price a catered event per guest and hold the date with a deposit.", {
    cats: "calculator order deposit",
    teams: "sales operations",
    subs: "catering",
    added: ADDED,
    intro: "Choose your menu and see an estimate immediately.",
    pages: [
      {
        title: "Your event",
        fields: [
          date("Event date", { required: true }),
          num("Number of guests", { required: true, min: 10, max: 1000, key: "guests", save: "guest_count" }),
          one("Menu", ["Boxed lunches, $16 per guest", "Hot buffet, $26 per guest", "Plated dinner, $42 per guest"], { required: true, key: "menu", points: [16, 26, 42], save: "menu" }),
          many("Additional items for every guest", ["Appetizers, $6", "Dessert, $5", "Drinks, $3"], { key: "addons", points: [6, 5, 3] }),
          one("Service", ["Drop-off", "Setup and cleanup, $150", "Full staff, $450"], { required: true, key: "service", points: [0, 150, 450], save: "service_type" }),
          many("Dietary needs", ["Vegetarian", "Vegan", "Gluten free", "Nut allergy", "Halal", "Kosher"]),
          address("Event address"),
        ],
      },
      {
        title: "Your estimate",
        fields: [
          fullName(),
          email("Email"),
          phone("Phone", { required: true }),
          calc("Estimated total", "total", "{guests} * ({menu} + ifempty({addons}, 0)) + {service}"),
          calc("Deposit to hold your date", "deposit", "round({total} * 0.25)"),
          pay("Pay the deposit", "deposit"),
        ],
      },
    ],
    submit: "Submit and pay deposit",
    end: ["Your date is on hold", "We'll send your menu and final quote within one business day."],
  }),
  tpl("food.gift-card-order", "food", "Gift card order", ["order"], "Let customers choose gift cards, add a message and pay online.", {
    cats: "order payment",
    teams: "sales marketing",
    subs: "restaurants",
    added: ADDED,
    pages: [
    { title: "Gift card selection", fields: [
      products("Gift cards", { "$25 card": 25, "$50 card": 50, "$100 card": 100, "$150 card": 150 }, { required: true, key: "cards" }),
      one("How would you like the gift card to be sent?", ["Email to the recipient", "Printed card by mail, $3"], { required: true, key: "delivery", points: [0, 3] }),
    ] },
    { title: "Recipient details", fields: [
      text("Recipient name", { required: true }),
      email2("Recipient email", { required: true, show: { key: "delivery", op: "is", value: "Email to the recipient" } }),
      address("Mailing address", { required: true, show: { key: "delivery", op: "is", value: "Printed card by mail, $3" } }),
      long("Gift message"),
    ] },
    { title: "Your details", fields: [fullName("Your name"), email("Your email"), { ...calc("Total", "total", "ifempty({cards}, 0) + ifempty({delivery}, 0)"), visible: false }, pay("Payment", "total")] },
  ],
    submit: "Purchase gift card",
    end: ["Thank you for your order", "The gift card will be sent within one business day. Your receipt has been sent by email."],
  }),

  // Retail
  tpl("retail.layaway-plan", "retail", "Layaway plan", ["order"], "Hold an item with a down payment and set weekly payments.", {
    cats: "deposit payment calculator",
    teams: "sales finance operations",
    added: ADDED,
    intro: "Hold an item with a down payment and pay the rest over time.",
    pages: [
      {
        title: "Item details",
        fields: [
          text("Item", { required: true, placeholder: "Item name or tag number" }),
          money("Listed price", { required: true, min: 1, key: "price" }),
          one("Payment period", ["4 weeks", "8 weeks", "12 weeks"], { required: true, key: "weeks", points: [4, 8, 12], save: "layaway_term" }),
          calc("Down payment due today", "down", "max(round({price} * 0.2), 10)"),
          calc("Weekly payment amount", "weekly", "ceil(({price} - {down}) / {weeks})"),
        ],
      },
      {
        title: "Your details",
        fields: [
          fullName(),
          email("Email"),
          phone("Phone", { required: true }),
          agree("I agree to the layaway terms."),
          pay("Pay the down payment", "down"),
        ],
      },
    ],
    submit: "Start layaway plan",
    end: ["Your item is on hold", "We'll email your payment schedule and remind you before each payment."],
  }),
  tpl("retail.flower-subscription", "retail", "Flower subscription", ["order", "registration"], "Let customers choose bouquets and delivery frequency and see the price of each delivery.", {
    cats: "subscription order payment",
    teams: "sales operations",
    added: ADDED,
    intro: "Fresh flowers on your schedule. Change or pause anytime.",
    pages: [
    { title: "Your flowers", fields: [
      products("Bouquets in each delivery", { "Petite": 35, "Classic": 55, "Grand": 85 }, { required: true, key: "bouquets" }),
      products("Items to include", { "Glass vase": 18, "Box of chocolates": 14, "Handwritten card": 4 }, { key: "extras" }),
      one("How often would you like a delivery?", ["Every week", "Every two weeks", "Every month"], { required: true, key: "how_often" }),
      many("Preferred flowers", ["Roses", "Tulips", "Peonies", "Lilies", "Seasonal mix"]),
    ] },
    { title: "Delivery", fields: [
      one("Pickup or delivery", ["Pick up in store", "Delivery, $8 each time"], { required: true, key: "delivery", points: [0, 8] }),
      address("Delivery address", { required: true, show: { key: "delivery", op: "is", value: "Delivery, $8 each time" } }),
      date("First delivery date", { required: true }),
      fullName(), email("Email"), phone(),
      { ...calc("Price per delivery", "total", "ifempty({bouquets}, 0) + ifempty({extras}, 0) + ifempty({delivery}, 0)"), visible: false },
      pay("Payment for the first delivery", "total"),
    ] },
  ],
    submit: "Start my subscription",
    end: ["Your subscription has started", "We'll confirm your first delivery by email."],
  }),

  // Ecommerce
  tpl("ecommerce.subscribe-and-save", "ecommerce", "Subscribe and save", ["order", "registration"], "Let customers start a box subscription and save by prepaying.", {
    cats: "subscription order payment",
    teams: "marketing operations",
    added: ADDED,
    intro: "Choose your box and delivery frequency. Prepay for more boxes and save.",
    fields: [
      one("Box", ["Starter box, $29", "Family box, $49", "Deluxe box, $79"], { required: true, key: "box", points: [29, 49, 79], save: "box_size" }),
      one("Delivery frequency", ["Every month", "Every two months"], { required: true, save: "frequency" }),
      one("Number of boxes to prepay", ["1 box", "3 boxes, save 10%", "6 boxes, save 15%"], { required: true, key: "boxes", points: [1, 3, 6] }),
      many("Additions to each box", ["Gift wrap, $5", "Sample pack, $7"], { key: "extras", points: [5, 7] }),
      address("Shipping address", { required: true }),
      fullName(),
      email("Email"),
      calc("Due today", "due", "round(({box} + ifempty({extras}, 0)) * {boxes} * if({boxes} >= 6, 0.85, if({boxes} >= 3, 0.9, 1)))"),
      pay("Pay and subscribe", "due"),
    ],
    submit: "Start my subscription",
    end: ["Your subscription has started", "Your first box ships within three business days."],
  }),
  tpl("ecommerce.custom-merch-order", "ecommerce", "Custom merch order", ["order", "request", "lead"], "Take orders for shirts, hoodies and mugs with a logo, priced as items are added.", {
    cats: "order calculator",
    teams: "sales operations",
    added: ADDED,
    intro: "Your price updates as you make your selections. Larger orders cost less per item.",
    pages: [
    { title: "Your order", fields: [
      products("Which products would you like?", { "T-shirt": 12, "Hoodie": 28, "Cap": 14, "Tote bag": 9, "Mug": 8 }, { required: true, key: "items" }),
      one("Print location", ["Front only", "Front and back, $4 more per item"], { required: true }),
      many("Sizes needed", ["XS", "S", "M", "L", "XL", "XXL"]),
      file("Your artwork"),
      date("Date needed", { required: true }),
      calc("Total before printing", "total", "ifempty({items}, 0)"),
    ] },
    { title: "Your details", fields: [fullName(), email("Email"), text("Team or company"), phone()] },
  ],
    submit: "Submit order request",
    end: ["Order request received", "We'll send a proof and final price within one business day."],
  }),

  // Nonprofits
  tpl("nonprofit.online-donation", "nonprofit", "Online donation", ["order"], "Let donors choose an amount and frequency and pay online.", {
    cats: "donation payment", teams: "marketing finance founders", added: ADDED, kind: "tap", comes: "multi",
    parts: [
      ["Gift amount",
        one("How often would you like to give?", ["One time", "Every month"], { required: true }), amount("Gift amount", [25, 50, 100, 250], { required: true, key: "gift" }),
        one("Would you like to cover the card fee so we receive your full gift?", ["Yes, add 3%", "No"], { required: true, key: "fee", points: [1.03, 1] }),
      ],
      ["Your details",
        yesno("Is this gift in honor of someone?", { key: "is_it_in_honor_of" }), text("Name of the person being honored", { show: when("Is this gift in honor of someone?", "is", true) }), fullName(), email("Email"),
        calc("Your gift today", "total", "round(ifempty({gift}, 0) * ifempty({fee}, 1) * 100) / 100"), pay("Donate", "total"),
      ],
    ],
    submit: "Donate", end: ["Thank you for your gift", "Your receipt is on its way by email."],
  }),
  tpl("nonprofit.student-sponsorship", "nonprofit", "Student sponsorship", ["order", "registration"], "Sign up monthly sponsors who cover a student's school costs.", {
    cats: "sponsorship donation subscription",
    teams: "marketing finance",
    added: ADDED,
    intro: "Cover a student's school costs each month. You'll get updates through the year.",
    pages: [
      {
        title: "Your sponsorship",
        fields: [
          one("Monthly amount per student", ["$30, school supplies", "$50, supplies and meals", "$80, a full school year"], { required: true, key: "level", points: [30, 50, 80], save: "sponsor_level" }),
          num("How many students would you like to sponsor?", { required: true, min: 1, max: 10, key: "students" }),
          one("Age group", ["No preference", "Primary school", "Secondary school"]),
          one("How would you like updates?", ["Email", "Mail", "Both"]),
          yesno("Would you like to write to your student?"),
        ],
      },
      {
        title: "Your details",
        fields: [
          fullName(),
          email("Email"),
          phone(),
          calc("Monthly total", "monthly", "{level} * {students}"),
          pay("Pay the first month", "monthly"),
        ],
      },
    ],
    submit: "Start sponsorship",
    end: ["Thank you for sponsoring", "We'll introduce your student by email within two weeks."],
  }),
  tpl("nonprofit.gala-sponsorship", "nonprofit", "Gala sponsorship", ["order", "lead"], "Sell gala sponsor levels and extra tickets, by card or invoice.", {
    cats: "sponsorship donation",
    teams: "events marketing finance",
    added: ADDED,
    intro: "Support our annual gala and introduce your name to our guests.",
    pages: [
      {
        title: "Your sponsorship",
        fields: [
          one("Sponsor level", ["Presenting, $10,000", "Gold, $5,000", "Silver, $2,500", "Table host, $1,500"], { required: true, key: "level", points: [10000, 5000, 2500, 1500], save: "sponsor_level" }),
          num("Extra tickets at $150 each", { min: 0, max: 20, key: "tickets" }),
          text("Name as it should appear", { required: true, placeholder: "Company or family name" }),
          file("Logo"),
          calc("Total", "total", "{level} + ifempty({tickets}, 0) * 150"),
        ],
      },
      {
        title: "Contact and payment",
        fields: [
          fullName(),
          email(),
          company("Company or organization"),
          phone(),
          one("How would you like to pay?", ["Pay by card now", "Receive an invoice", "Pay by check"], { required: true, key: "pay_by", points: [1, 0, 0] }),
          calc("Amount due by card", "card_due", "{total} * {pay_by}", "money", { visible: false }),
          pay("Pay by card", "card_due", { show: when("pay_by", "is", "Pay by card now") }),
        ],
      },
    ],
    submit: "Confirm sponsorship",
    end: ["Thank you for your support", "We'll confirm your sponsorship and send your benefits within two business days."],
  }),

  // Photography and creative
  tpl("creative.wedding-photo-package", "creative", "Wedding photography package", ["order", "booking"], "Let couples build a wedding package and pay a retainer.", {
    cats: "deposit calculator payment",
    teams: "sales founders",
    subs: "photography",
    added: ADDED,
    intro: "Build your wedding package and hold your date with a retainer.",
    pages: [
      {
        title: "Your wedding",
        fields: [
          date("Wedding date", { required: true }),
          text("Venue and city", { required: true }),
          one("Coverage", ["4 hours, $1,800", "6 hours, $2,600", "8 hours, $3,200", "Full day, 10 hours, $3,900"], { required: true, key: "coverage", points: [1800, 2600, 3200, 3900], save: "coverage" }),
          yesno("Would you like to add a second photographer for $500?", { required: true, key: "second", points: [500, 0] }),
          many("Add-ons", ["Engagement session, $400", "Rehearsal dinner, $600", "Printed album, $750", "Parent albums, $350", "Next-day preview, $150"], { key: "addons", points: [400, 600, 750, 350, 150] }),
          num("Guest count", { min: 0, max: 1000 }),
          long("Is there anything we should know?"),
        ],
      },
      {
        title: "Details and retainer",
        fields: [
          fullName(),
          text("Partner's name"),
          email("Email"),
          phone(),
          calc("Package total", "total", "{coverage} + {second} + ifempty({addons}, 0)"),
          calc("Retainer to hold your date", "retainer", "round({total} * 0.3)"),
          pay("Pay the retainer", "retainer"),
        ],
      },
    ],
    submit: "Submit and pay retainer",
    end: ["Your date is held", "We'll send your contract and a planning guide within two business days."],
  }),

  // Construction and home services
  tpl("construction.carpet-cleaning-order", "construction", "Carpet cleaning order", ["order", "booking"], "Price carpet cleaning by room and take payment when it's booked.", {
    cats: "order payment calculator",
    teams: "sales operations",
    subs: "cleaning",
    added: ADDED,
    intro: "Price and book your carpet cleaning in one step.",
    pages: [
      {
        title: "Cleaning details",
        fields: [
          num("Number of rooms", { required: true, min: 1, max: 20, key: "rooms", help: "$45 a room, up to 250 square feet. Larger rooms count as two. $120 minimum." }),
          many("Treatments for every room", ["Pet odor treatment, $15", "Stain protector, $10"], { key: "treat", points: [15, 10] }),
          num("Staircases, $30 each", { min: 0, max: 5, key: "stairs" }),
          num("Area rugs, $40 each", { min: 0, max: 10, key: "rugs" }),
          calc("Total", "total", "max({rooms} * (45 + ifempty({treat}, 0)) + ifempty({stairs}, 0) * 30 + ifempty({rugs}, 0) * 40, 120)"),
        ],
      },
      {
        title: "Booking",
        fields: [
          date("Preferred date", { required: true }),
          one("Arrival window", ["Morning", "Afternoon"], { required: true }),
          address("Address", { required: true }),
          fullName(),
          email("Email"),
          phone("Phone", { required: true }),
          pay("Payment", "total"),
        ],
      },
    ],
    submit: "Book cleaning",
    end: ["Your cleaning is booked", "We'll text you the day before with your arrival time."],
  }),
  tpl("construction.roofing-approval", "construction", "Roofing estimate approval", ["order"], "Let clients sign an estimate, choose colors and pay the deposit.", {
    cats: "deposit payment",
    teams: "sales operations finance",
    subs: "roofing",
    added: ADDED,
    intro: "Approve your estimate, choose your colors and pay the deposit to schedule your project.",
    pages: [
      {
        title: "Your project",
        fields: [
          text("Estimate number", { required: true }),
          address("Property address", { required: true }),
          money("Estimate total", { required: true, min: 100, key: "estimate" }),
          drop("Roof color", ["Charcoal", "Weathered wood", "Slate gray", "Desert tan", "Black", "Other"], { required: true, save: "roof_color" }),
          drop("Trim and drip edge color", ["White", "Black", "Brown", "Bronze", "Match the roof"]),
          one("When would you like us to start?", ["As soon as possible", "On a specific date"], { required: true, key: "start" }),
          date("Start date", { required: true, show: when("start", "is", "On a specific date") }),
        ],
      },
      {
        title: "Approve and pay",
        fields: [
          fullName(),
          email("Email"),
          phone("Phone", { required: true }),
          agree("I approve the estimate and the contract terms."),
          sign("Signature"),
          calc("Deposit", "deposit", "round({estimate} * 0.1, 2)", "number", { visible: false }),
          pay("Deposit, 10% of the estimate", "deposit"),
        ],
      },
    ],
    submit: "Approve and pay",
    end: ["Your project is on the schedule", "We'll confirm your start date and order materials within two business days."],
  }),
  tpl("construction.mulch-stone-order", "construction", "Mulch and stone order", ["order"], "Take orders for mulch, soil and stone by the yard, for delivery or pickup.", {
    cats: "order calculator payment",
    teams: "sales operations",
    subs: "landscaping",
    added: ADDED,
    intro: "Tell us the area and we will calculate how much you need.",
    pages: [
    { title: "Your order", fields: [
      products("Cubic yards of each material", { "Brown mulch": 38, "Black mulch": 40, "Topsoil": 32, "Pea gravel": 52, "River rock": 68 }, { required: true, key: "yards", help: "One yard covers about 100 square feet, 3 inches deep." }),
      one("Pickup or delivery", ["Pick up at our yard", "Delivery, $65"], { required: true, key: "delivery", points: [0, 65] }),
      address("Delivery address", { required: true, show: { key: "delivery", op: "is", value: "Delivery, $65" } }),
      text("Where should we place the delivery?", { show: { key: "delivery", op: "is", value: "Delivery, $65" } }),
      date("Preferred date", { required: true }),
      { ...calc("Total", "total", "ifempty({yards}, 0) + ifempty({delivery}, 0)"), visible: false },
    ] },
    { title: "Your details", fields: [fullName(), email("Email"), phone("Phone", { required: true }), pay("Payment", "total")] },
  ],
    submit: "Place order",
    end: ["Your order has been received", "We'll confirm the delivery window by text the day before."],
  }),

  // Solar
  tpl("solar.savings-calculator", "solar", "Solar savings calculator", ["lead", "request"], "Estimate a homeowner's yearly solar savings and system size from one electric bill.", {
    version: 2,
    cats: "calculator lead-generation",
    teams: "marketing sales",
    added: ADDED,
    intro: "See how much solar could save you. This takes about 3 minutes.",
    resume: true,
    pages: [
      {
        title: "Your home",
        fields: [
          address("Home address", { required: true }),
          one("Type of home", ["Single-family house", "Townhouse", "Condo", "Mobile home"], { required: true }),
        ],
      },
      {
        title: "Your roof",
        fields: [
          yesno("Do you own the home?", { required: true }),
          one("Roof age", ["Under 10 years", "10 to 20 years", "Over 20 years", "Not sure"], { show: when("Do you own the home?", "is", true) }),
          one("Roof material", ["Asphalt shingles", "Metal", "Tile", "Wood shakes", "Not sure"], { show: when("Do you own the home?", "is", true) }),
          one("Which direction does most of your roof face?", ["South", "East or west", "North", "Flat roof", "Not sure"], { required: true, key: "facing", points: [1, 0.85, 0.7, 0.9, 0.85], show: when("Do you own the home?", "is", true) }),
        ],
        jumps: [go("Do you own the home?", "is", false, "Contact details")],
      },
      {
        title: "Your bills",
        fields: [
          money("Average monthly electric bill", { required: true, min: 20, key: "bill", save: "electric_bill" }),
          text("Electric company"),
          one("How much of your bill would you like solar to cover?", ["All of it", "About three quarters", "About half"], { required: true, key: "cover", points: [1, 0.75, 0.5] }),
          many("Planned additions that will increase your power use", ["Electric car", "Heat pump", "Pool or hot tub", "Home addition", "None"]),
          file("A recent electric bill"),
        ],
      },
      {
        title: "Shade and timing",
        fields: [
          one("How much sun does your roof get?", [FULL_SUN, "Some shade", "Heavy shade", "Not sure"], { required: true, key: "sun", points: [1, 0.85, 0.65, 0.85] }),
          many("What shades your roof?", ["Trees", "Nearby buildings", "Chimneys or vents"], { show: when("sun", "not", FULL_SUN) }),
          one("When would you like to install solar?", TIMELINE),
          yesno("Are you interested in a home battery?"),
        ],
      },
      {
        title: "Your savings",
        fields: [
          calc("Estimated system size needed, in kW", "system", "round({bill} * {cover} / 0.16 / 120, 1)", "number"),
          calc("Estimated yearly savings", "yearly", "round({bill} * 12 * {cover} * 0.8 * {sun} * {facing})"),
          calc("Estimated savings over 25 years", "lifetime", "{yearly} * 25"),
          calc("Estimated monthly bill after solar", "new_bill", "round(max({bill} - {yearly} / 12, 0))"),
        ],
      },
      { title: "Contact details", fields: [fullName(), email("Email"), phone(), one("Best time for a call", ["Morning", "Afternoon", "Evening"])] },
    ],
    submit: "Request report",
    end: { title: "Your details have been received", text: "We will contact you within one business day to arrange a free design call and review exact numbers and your options." },
  }),

  // SaaS
  tpl("saas.roi-calculator", "saas", "ROI calculator", ["lead"], "Show prospects the return on your product and collect their contact details.", {
    cats: "calculator qualify",
    teams: "marketing sales",
    added: ADDED,
    intro: "See how much time and money your team could get back.",
    pages: [
      {
        title: "Your team",
        fields: [
          num("Number of people on the team", { required: true, min: 1, max: 10000, key: "people", save: "seats" }),
          num("Hours each person spends on manual work each week", { required: true, min: 1, max: 40, key: "hours" }),
          money("Average hourly cost per person", { required: true, min: 1, key: "rate", help: "Pay plus benefits, divided by hours worked." }),
          one("How much of that work could be automated?", ["About a quarter", "About half", "Most of it"], { required: true, key: "share", points: [0.25, 0.5, 0.75] }),
          calc("Hours saved per year", "hours_saved", "round({people} * {hours} * {share} * 48)", "number"),
          calc("Value of time saved per year", "value", "{hours_saved} * {rate}"),
          calc("Yearly cost at $25 per seat", "cost", "{people} * 25 * 12"),
          calc("Return on investment", "roi", "round(({value} - {cost}) / {cost} * 100)", "percent"),
        ],
      },
      { title: "Full report", fields: [fullName(), email(), company(undefined, { required: true }), jobTitle()] },
    ],
    submit: "Request report",
    end: { title: "Your report is on its way", text: "Our team will reach out within one business day to walk through it with you." },
  }),

  // Agriculture
  tpl("agriculture.csa-share", "agriculture", "CSA farm share", ["order", "registration"], "Let customers choose a farm share and weekly add-ons and see the season's price.", {
    cats: "subscription order payment",
    teams: "sales operations founders",
    added: ADDED,
    intro: "Fresh produce from our farm every week of the season.",
    pages: [
    { title: "Your share", fields: [
      products("Items for each week", { "Half share of vegetables": 22, "Full share of vegetables": 38, "Dozen eggs": 6, "Loaf of bread": 7, "Bunch of flowers": 8 }, { required: true, key: "weekly" }),
      one("Season", ["Summer, 20 weeks", "Fall, 10 weeks", "Summer and fall, 30 weeks"], { required: true, key: "season", points: [20, 10, 30] }),
      drop("Pickup location", ["At the farm, Saturday", "Farmers market, Sunday", "Downtown, Wednesday"], { required: true }),
      calc("Weekly price", "week", "ifempty({weekly}, 0)"),
      calc("Season total", "total", "ifempty({weekly}, 0) * {season}"),
    ] },
    { title: "Your details", fields: [fullName(), email("Email"), phone(), pay("Payment for the season", "total")] },
  ],
    submit: "Purchase share",
    end: ["Thank you for joining our farm share", "We'll email your pickup details before the first week."],
  }),

  // Sports
  tpl("sports.season-registration", "sports", "Season registration and fees", ["registration", "order"], "Register players and collect season fees with sibling discounts.", {
    cats: "registration payment calculator",
    teams: "operations finance volunteers",
    added: ADDED,
    intro: "Register your players and pay the season fees in one step.",
    pages: [
      {
        title: "Players",
        fields: [
          one("Program", ["Recreational league, $120", "Travel team, $350", "Skills clinic, $95"], { required: true, key: "program", points: [120, 350, 95], save: "program" }),
          num("How many players are you registering?", { required: true, min: 1, max: 6, key: "players", help: "Each extra player gets $20 off." }),
          long("Player names and birth dates", { required: true, placeholder: "One player per line" }),
          yesno("Would you like a uniform kit for each player, $45?", { required: true, key: "uniform", points: [45, 0] }),
          calc("Season fees", "fees", "({program} + {uniform}) * {players} - ({players} - 1) * 20"),
        ],
      },
      {
        title: "Parent or guardian",
        fields: [
          fullName("Parent or guardian name"),
          email("Email"),
          phone("Phone", { required: true }),
          text("Emergency contact name and phone", { required: true }),
          agree("I agree to the club's code of conduct and refund policy."),
          pay("Pay season fees", "fees"),
        ],
      },
    ],
    submit: "Register",
    end: ["Your players are registered", "We'll email team placements and the schedule before the season starts."],
  }),
  tpl("sports.sponsor-signup", "sports", "Club sponsor sign-up", ["order", "lead"], "Sell jersey, banner and program sponsorships to local businesses.", {
    cats: "sponsorship payment",
    teams: "sales marketing volunteers",
    added: ADDED,
    intro: "Support our club and introduce your business to local families.",
    pages: [
      {
        title: "Your package",
        fields: [
          one("Package", ["Jersey sponsor, $2,500", "Field banner, $800", "Program ad, $250", "Team supporter, $100"], { required: true, key: "package", points: [2500, 800, 250, 100], save: "sponsor_level" }),
          many("Add-ons", ["Social media thank-you post, $50", "Booth at tournament day, $150"], { key: "addons", points: [50, 150] }),
        ],
      },
      {
        title: "Your business",
        fields: [
          company("Business name", { required: true }),
          website(),
          file("Logo", { show: when("package", "not", "Team supporter, $100") }),
        ],
      },
      {
        title: "Your details",
        fields: [
          fullName(),
          email(),
          phone(),
          calc("Total", "total", "{package} + ifempty({addons}, 0)"),
          pay("Payment", "total"),
        ],
      },
    ],
    submit: "Become a sponsor",
    end: ["Thank you for supporting the club", "We will confirm the placement of your logo and send a receipt."],
  }),

  // Faith communities
  tpl("faith.online-giving", "faith", "Online giving", ["order"], "Take tithes and offerings by fund, once or on a schedule.", {
    cats: "donation payment",
    teams: "finance operations volunteers",
    added: ADDED,
    mode: "screens",
    intro: "Thank you for your generosity.",
    fields: [
      drop("Fund", ["General offering", "Tithe", "Building fund", "Missions", "Benevolence"], { required: true, save: "giving_fund" }),
      money("Amount", { required: true, min: 1, key: "gift" }),
      one("How often would you like to give?", ["One time", "Every week", "Every month"], { required: true, save: "giving_frequency" }),
      yesno("Would you like to add 3% to cover processing fees?", { key: "cover", points: [1, 0] }),
      fullName(),
      email("Email"),
      text("Giving number", { placeholder: "If you have one" }),
      calc("Total gift", "total", "round({gift} * (1 + 0.03 * ifempty({cover}, 0)), 2)", "number", { visible: false }),
      pay("Your gift", "total"),
    ],
    submit: "Submit gift",
    end: ["Thank you for your gift", "A receipt is on its way to your email."],
  }),

  // Media and publishing
  tpl("media.subscription-signup", "media", "Publication subscription", ["order", "registration"], "Sell digital and print subscriptions, gifts included.", {
    cats: "subscription payment",
    teams: "marketing operations",
    added: ADDED,
    intro: "Local news you can count on. Cancel anytime.",
    pages: [
      {
        title: "Your plan",
        fields: [
          one("Plan", ["Digital, $8 a month", "Weekend print and digital, $12 a month", "Print and digital, $18 a month"], { required: true, key: "plan", points: [8, 12, 18], save: "plan" }),
          one("Billing", ["Every month", "Every year, 2 months free"], { required: true, key: "term", points: [1, 10], save: "billing" }),
          address("Delivery address", { required: true, show: when("plan", "not", "Digital, $8 a month") }),
        ],
      },
      {
        title: "Gifts and newsletters",
        fields: [
          yesno("Is this a gift?", { key: "gift" }),
          text("Recipient name", { required: true, show: when("gift", "is", "Yes") }),
          email2("Recipient email", { required: true, show: when("gift", "is", "Yes") }),
          many("Newsletters", ["Morning briefing", "Local sports", "Food and dining", "Weekend events"]),
        ],
      },
      {
        title: "Your details",
        fields: [
          fullName(),
          email("Email"),
          calc("Due today", "due", "{plan} * {term}"),
          pay("Subscribe", "due"),
        ],
      },
    ],
    submit: "Subscribe",
    end: ["Your subscription has started", "Check your email to set up your account and start reading."],
  }),

  // Events
  tpl("events.sponsorship-builder", "events", "Sponsorship package builder", ["order", "lead", "request"], "Let sponsors build a package and see the price.", {
    cats: "sponsorship calculator order",
    teams: "events sales",
    subs: "conferences",
    added: ADDED,
    intro: "Choose your package and see the price. We will send a contract for you to sign.",
    pages: [
      {
        title: "Your package",
        fields: [
          one("Sponsorship level", ["Title, $20,000", "Gold, $10,000", "Silver, $5,000", "Bronze, $2,500", "No level, add-ons only"], { required: true, key: "level", points: [20000, 10000, 5000, 2500, 0], save: "sponsor_level" }),
          many("Add-ons", ["Exhibit booth, $3,000", "Lunch sponsor, $4,000", "Coffee bar, $2,500", "Lanyards, $2,000", "Ad in the program, $750"], { key: "addons", points: [3000, 4000, 2500, 2000, 750] }),
          num("Extra full passes, $400 each", { min: 0, max: 50, key: "passes" }),
          many("Goals", ["Brand awareness", "Lead generation", "Recruitment", "Product launch", "Thought leadership"]),
          calc("Package total", "total", "{level} + ifempty({addons}, 0) + ifempty({passes}, 0) * 400"),
        ],
      },
      { title: "Your details", fields: [fullName(), email(), company(undefined, { required: true }), jobTitle(), phone(), long("Is there anything else you would like us to know?")] },
    ],
    submit: "Submit package",
    end: { title: "Your sponsorship package has been saved", text: "Our partnerships team will reach out to finalize it." },
  }),

  // Hospitality
  tpl("hospitality.rental-deposit", "hospitality", "Vacation rental booking", ["booking", "order"], "Quote the price of a stay and let guests reserve their dates with a deposit.", {
    cats: "deposit reservation calculator",
    teams: "operations sales",
    subs: "vacation-rentals",
    added: ADDED,
    intro: "Check the price and hold your dates with a deposit.",
    pages: [
      {
        title: "Stay details",
        fields: [
          range("Preferred dates", { required: true }),
          num("Number of nights", { required: true, min: 2, max: 30, key: "nights" }),
          one("Accommodation", ["Garden studio, $140 a night", "Two bedroom cottage, $220 a night", "Lake house, $380 a night"], { required: true, key: "unit", points: [140, 220, 380], save: "rental_unit" }),
          num("Number of guests", { required: true, min: 1, max: 12 }),
          one("Pets", ["No pets", "One pet, $50", "Two pets, $90"], { required: true, key: "pets", points: [0, 50, 90] }),
          calc("Stay total with $95 cleaning", "total", "{nights} * {unit} + 95 + {pets}"),
          calc("Deposit today", "deposit", "round({total} * 0.3)"),
        ],
      },
      {
        title: "Reservation",
        fields: [
          fullName(),
          email("Email"),
          phone("Phone", { required: true }),
          text("Special requests"),
          agree("I agree to the house rules and cancellation policy."),
          pay("Pay the deposit", "deposit"),
        ],
      },
    ],
    submit: "Reserve dates",
    end: ["Your dates have been reserved", "We will confirm your stay and send check-in details one week before your arrival."],
  }),

  // Fitness
  tpl("fitness.gym-membership", "fitness", "Gym membership sign-up", ["registration", "order"], "Register new members online and collect their first payment.", {
    cats: "subscription payment",
    teams: "sales operations",
    subs: "gyms",
    added: ADDED,
    intro: "Join online. Your first payment covers your first month.",
    pages: [
      {
        title: "Membership options",
        fields: [
          one("Membership", ["Off-peak, $29 a month", "Standard, $45 a month", "All access with classes, $69 a month"], { required: true, key: "plan", points: [29, 45, 69], save: "membership" }),
          one("Membership term", ["Month to month, $49 joining fee", "12 months, no joining fee"], { required: true, key: "commit", points: [49, 0], save: "commitment" }),
          many("Add-ons", ["Towel service, $8 a month", "Locker, $12 a month", "Four personal training sessions, $160 a month"], { key: "addons", points: [8, 12, 160] }),
          date("Start date", { required: true }),
          calc("Due today", "due", "{plan} + {commit} + ifempty({addons}, 0)"),
        ],
      },
      {
        title: "Member information",
        fields: [
          fullName(),
          email("Email"),
          phone("Phone", { required: true }),
          date("Date of birth", { required: true }),
          text("Emergency contact name and phone", { required: true }),
          agree("I agree to the membership terms."),
          sign("Signature"),
          pay("Pay the amount due", "due"),
        ],
      },
    ],
    submit: "Submit registration",
    end: ["Welcome to the gym", "Your membership card and details for your first visit have been sent by email."],
  }),

  // Any business
  tpl("general.invoice-payment", "general", "Invoice payment", ["order"], "Let clients enter an invoice number and amount and pay by card.", {
    cats: "payment",
    teams: "finance operations founders",
    added: ADDED,
    intro: "Pay an invoice by card.",
    fields: [
      text("Invoice number", { required: true }),
      money("Amount", { required: true, min: 1, key: "amount" }),
      fullName(),
      email("Email"),
      company(),
      long("Notes"),
      calc("Amount due", "due", "round({amount}, 2)", "number", { visible: false }),
      pay("Pay invoice", "due"),
    ],
    submit: "Submit payment",
    end: ["Thank you for your payment", "A receipt will be sent to your email address."],
  }),

  // Education
  tpl("education.summer-camp", "education", "Summer camp sign-up", ["registration", "order"], "Register campers by the week, collect medical and pickup details, and take a deposit.", {
    version: 2,
    cats: "deposit payment calculator",
    teams: "operations teachers finance",
    subs: "childcare",
    added: ADDED,
    cover: { title: "Summer camp sign-up", text: "About 8 minutes. Pick your weeks, then hold your spot with a deposit.", button: "Start" },
    resume: true,
    copy: true,
    pages: [
      {
        title: "Camper information",
        fields: [
          text("Camper's full name", { required: true }),
          date("Camper's date of birth", { required: true }),
          drop("Grade entering this fall", CAMP_GRADES, { required: true }),
          many("Preferred camp weeks", CAMP_WEEKS, { required: true, key: "weeks", points: [1, 1, 1, 1, 1, 1] }),
          one("Daily schedule", CAMP_DAYS, { required: true, key: "day", points: [180, 295], save: "camp_day" }),
          yesno("Would you like to add after care until 6 pm, $60 a week?", { required: true, key: "after", points: [60, 0] }),
          one("How many campers are you registering?", ["One", "Two"], { required: true, key: "campers", points: [1, 2] }),
        ],
        skip: go("campers", "is", "One", "Parent or guardian"),
      },
      {
        title: "Second camper",
        fields: [
          text("Second camper's name", { required: true }),
          date("Second camper's date of birth", { required: true }),
          drop("Second camper's grade entering this fall", CAMP_GRADES, { required: true }),
          many("Preferred camp weeks for the second camper", CAMP_WEEKS, { required: true, key: "weeks_two", points: [1, 1, 1, 1, 1, 1] }),
          one("Daily schedule for the second camper", CAMP_DAYS, { required: true, key: "day_two", points: [180, 295] }),
          yesno("Would you like after care for the second camper, $60 a week?", { required: true, key: "after_two", points: [60, 0] }),
        ],
      },
      {
        title: "Parent or guardian",
        fields: [
          fullName("Parent or guardian name"),
          email("Email"),
          phone("Phone", { required: true }),
          address("Home address"),
          text("Second parent or guardian name"),
          phone2("Second parent or guardian phone"),
        ],
      },
      {
        title: "Medical information",
        fields: [
          long("Allergies and what to do in the event of a reaction"),
          long("Medicines to be taken at camp"),
          long("Other information that will help staff care for your camper"),
          text("Physician's name and phone"),
          file("Camp health form"),
        ],
      },
      {
        title: "Pickup arrangements",
        fields: [
          one("How will your camper travel home?", ["Picked up by a parent", "Picked up by an authorized person", "Walking or cycling home"], { required: true }),
          long("Other people authorized to pick up your camper", { placeholder: "Name, relationship and phone for each" }),
          text("Emergency contact name", { required: true, half: true }),
          phone2("Emergency contact phone", { required: true, half: true }),
        ],
      },
      {
        title: "Consent",
        fields: [
          agree("My camper may take part in all camp activities, including swimming and field trips."),
          agree("If I cannot be reached, staff may obtain emergency care for my camper."),
          yesno("May we use photos of your camper in camp emails and social media?"),
          sign("Parent or guardian signature"),
        ],
      },
      {
        title: "Payment",
        fields: [
          // The second camper counts only while two are signed up, so answers left on a skipped page never add to the bill.
          calc("Camp total", "total", "{weeks} * ({day} + {after}) + ({campers} == 2) * ifempty({weeks_two} * ({day_two} + {after_two}), 0)"),
          calc("Deposit today, $50 a week", "deposit", "({weeks} + ({campers} == 2) * ifempty({weeks_two}, 0)) * 50"),
          agree("I understand the rest of the camp fee is due before camp starts."),
          pay("Pay the deposit", "deposit"),
        ],
      },
    ],
    submit: "Submit registration",
    end: ["Your camper's place has been reserved", "We will email your camp packet and the date the balance is due."],
  }),
];
