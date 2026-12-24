// Construction and home services, solar and energy.
import { fullName, email, phone, company, address, text, long, money, one, many, drop, yesno, agree, matrix, stars, date, files, sign, slider, TIMELINE, CONTACT_PREF, tpl } from "./build.ts";
import { calc } from "./calcKit.ts";

const TRADES = ["Roofing", "Plumbing", "Electrical", "Heating and cooling", "Remodeling", "Landscaping", "Painting", "Flooring", "Other"];

export const CONSTRUCTION = [
  tpl("construction.free-estimate", "construction", "Free estimate", ["request", "lead"], "Estimate requests with photos and an address.", {
    featured: true,
    fields: [
      drop("Service", TRADES, { required: true, save: "service" }),
      address("Job address", { required: true }),
      long("Describe the project", { required: true }),
      files("Photos"),
      one("When do you want it done?", TIMELINE, { required: true, save: "timeline" }),
      fullName(),
      phone(),
      email("Email"),
      one("Best way to reach you", CONTACT_PREF),
    ],
    submit: "Get my estimate",
    end: { title: "Thanks, we'll be in touch", text: "We'll reach out within one business day to set up a site visit." },
  }),
  tpl("construction.service-request", "construction", "Service request", ["request"], "Fast service calls with urgency up front.", {
    featured: true,
    fields: [
      fullName(),
      phone("Phone", { required: true }),
      email("Email", { required: false }),
      address("Service address", { required: true }),
      drop("What needs fixing?", TRADES, { required: true }),
      one("How urgent?", ["Emergency", "Today or tomorrow", "This week", "Flexible"], { required: true, save: "urgency" }),
      long("Details"),
    ],
    submit: "Request service",
    end: ["Request received", "We'll call you shortly to confirm a time."],
  }),
  tpl("construction.remodel-planner", "construction", "Remodel planner", ["intake", "lead"], "Scope a remodel by room, style and budget.", {
    pages: [
      { title: "The project", fields: [many("Rooms", ["Kitchen", "Bathroom", "Basement", "Living area", "Bedroom", "Whole home", "Outdoor"], { required: true }), one("Style", ["Modern", "Traditional", "Farmhouse", "Minimal", "Not sure yet"]), files("Photos of the space"), files("Ideas you like")] },
      { title: "Budget and timing", fields: [one("Budget", ["Under $25k", "$25k–$50k", "$50k–$100k", "$100k–$250k", "Over $250k"], { required: true, save: "budget" }), date("Ideal start date")] },
      { title: "Contact", fields: [fullName(), email("Email"), phone(), address("Project address")] },
    ],
    submit: "Plan my remodel",
    end: { title: "Thanks for the details", text: "We'll reach out within one business day to set up a design consultation." },
  }),
  tpl("construction.subcontractor", "construction", "Subcontractor application", ["application"], "Vet subs with license and insurance on file.", {
    internal: true,
    fields: [company("Company name", { required: true }), fullName("Contact name"), email("Email"), phone("Phone", { required: true }), drop("Trade", TRADES, { required: true }), text("License number", { required: true }), files("Insurance certificate", { required: true }), text("Areas served")],
    submit: "Send my application",
    end: ["Application received", "We'll review your details and reach out."],
  }),
  tpl("construction.safety-check", "construction", "Job site safety check", ["intake"], "A site walk with a mark for every hazard.", {
    internal: true,
    fields: [
    text("Site", { required: true, half: true }), date("Date", { required: true, half: true }),
    matrix("People and gear", ["Hard hats and vests worn", "Eye and ear protection", "First aid kit stocked"], ["Safe", "Needs work", "N/A"], { required: true }),
    matrix("The site", ["Ladders and scaffolds secure", "Walkways clear", "Power tools and cords", "Fire extinguishers in place", "Holes and edges covered"], ["Safe", "Needs work", "N/A"], { required: true }),
    long("What needs fixing, and who's on it"), files("Photos"), sign("Supervisor signature"),
  ],
    submit: "Save this check",
    end: ["Saved", "Safety check recorded."],
  }),
  tpl("construction.warranty-claim", "construction", "Warranty claim", ["request"], "Take warranty claims with job details.", {
    fields: [text("Job or invoice number", { required: true }), date("Install date"), long("What's wrong?", { required: true }), files("Photos"), fullName(), email("Email"), phone()],
    submit: "File my claim",
    end: ["Claim received", "We'll schedule an inspection."],
  }),
  tpl("construction.satisfaction", "construction", "Customer satisfaction", ["feedback", "survey"], "Ask for a rating after each job.", {
    fields: [stars("Overall rating", { required: true }), yesno("Did we arrive on time?"), yesno("Did we leave the site clean?"), yesno("Would you recommend us?"), long("Anything else?"), email("Email", { required: false })],
    submit: "Send my feedback",
    end: ["Thank you", "We appreciate your business."],
  }),
];

export const SOLAR = [
  tpl("solar.savings-check", "solar", "Solar savings check", ["lead", "request"], "Bill, roof and shade, with a savings figure.", { kind: "calculator",
    featured: true,
    fields: [
    slider("Average monthly power bill", 40, 1000, { required: true, format: "money", step: 10, key: "bill" }),
    one("Roof shade", ["No shade", "Some shade", "A lot of shade"], { required: true, key: "shade", points: [75, 55, 30] }), one("Roof type", ["Asphalt shingle", "Metal", "Tile", "Flat", "Not sure"], { required: true, key: "roof" }),
    one("Do you own the home?", ["Own", "Rent"], { required: true }), address("Home address", { required: true }), fullName(), email("Email"), phone(), agree("You may contact me about solar for my home."),
    calc("Could save a year", "yearly", "round({bill} * 12 * {shade} / 100)"), calc("Could save each month", "monthly", "round({bill} * {shade} / 100)"),
  ],
    submit: "See my savings",
    end: { title: "Your estimate is next", text: "We'll reach out within one business day to set up a short call to get your savings report." },
  }),
  tpl("solar.commercial-audit", "solar", "Commercial energy audit", ["lead", "request"], "Book energy audits for businesses.", {
    fields: [company("Business name", { required: true }), address("Site address", { required: true }), text("Building size (square feet)"), money("Monthly energy spend", { required: true }), fullName(), email(), phone()],
    submit: "Request my audit",
    end: { title: "Thanks", text: "We'll reach out within one business day to set up your site audit." },
  }),
  tpl("solar.ev-charger", "solar", "EV charger install", ["request", "booking"], "Four quick checks on your home, then a photo of the panel.", {
    parts: [
      ["Your home",
        matrix("Is this true of your home?", ["I own it", "I park in a garage or driveway", "The panel has room for a breaker", "The panel is near the car"], ["Yes", "No", "Not sure"], { required: true }),
        files("Photo of your electrical panel"),
      ],
      ["Your car", text("Car you'll charge"), one("When would you like it in?", ["This month", "In a few months", "Just looking"])],
      ["Your details", address("Home address", { required: true }), fullName(), email("Email"), phone()],
    ],
    submit: "Get my quote",
    end: { title: "Thanks", text: "We'll reach out within one business day to set up an install visit." },
  }),
];
