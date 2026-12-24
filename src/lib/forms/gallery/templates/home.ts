// Construction and home services, solar and energy.
import { fullName, email, phone, company, address, text, long, money, one, many, drop, yesno, agree, matrix, stars, date, files, sign, slider, TIMELINE, CONTACT_PREF, tpl } from "./build.ts";
import { calc } from "./calcKit.ts";

const TRADES = ["Roofing", "Plumbing", "Electrical", "Heating and cooling", "Remodeling", "Landscaping", "Painting", "Flooring", "Other"];

export const CONSTRUCTION = [
  tpl("construction.free-estimate", "construction", "Free estimate", ["request", "lead"], "Collect the project details, photos and address needed to prepare a free estimate.", {
    featured: true,
    fields: [
      drop("Service required", TRADES, { required: true, save: "service" }),
      address("Project address", { required: true }),
      long("Please describe the project", { key: "describe_the_project", required: true }),
      files("Photos of the project area"),
      one("Preferred project timeline", TIMELINE, { key: "when_do_you_want_it", required: true, save: "timeline" }),
      fullName(),
      phone(),
      email("Email"),
      one("Preferred contact method", CONTACT_PREF),
    ],
    submit: "Request estimate",
    end: { title: "Your estimate request has been received", text: "We will contact you within one business day to schedule a site visit." },
  }),
  tpl("construction.service-request", "construction", "Service request", ["request"], "Collect the location, type and urgency of each service request.", {
    featured: true,
    fields: [
      fullName(),
      phone("Phone", { required: true }),
      email("Email", { required: false }),
      address("Service address", { required: true }),
      drop("What type of service do you need?", TRADES, { key: "what_needs_fixing", required: true }),
      one("How urgent is this request?", ["Emergency", "Today or tomorrow", "This week", "Flexible"], { required: true, save: "urgency" }),
      long("Please describe the issue"),
    ],
    submit: "Request service",
    end: ["Your service request has been received", "We will call you shortly to confirm a time."],
  }),
  tpl("construction.remodel-planner", "construction", "Remodel planner", ["intake", "lead"], "Collect the rooms, style, budget and timing for a remodeling project.", {
    pages: [
      { title: "Project details", fields: [many("Rooms to remodel", ["Kitchen", "Bathroom", "Basement", "Living area", "Bedroom", "Whole home", "Outdoor"], { required: true }), one("Preferred style", ["Modern", "Traditional", "Farmhouse", "Minimalist", "Not sure yet"]), files("Photos of the current space"), files("Design ideas and inspiration")] },
      { title: "Budget and timing", fields: [one("Budget", ["Under $25k", "$25k–$50k", "$50k–$100k", "$100k–$250k", "Over $250k"], { required: true, save: "budget" }), date("Preferred start date")] },
      { title: "Contact information", fields: [fullName(), email("Email"), phone(), address("Project address")] },
    ],
    submit: "Submit request",
    end: { title: "Your project details have been received", text: "We will contact you within one business day to schedule a design consultation." },
  }),
  tpl("construction.subcontractor", "construction", "Subcontractor application", ["application"], "Collect trade, license and insurance details from subcontractors.", {
    internal: true,
    fields: [company("Company name", { required: true }), fullName("Contact name"), email("Email"), phone("Phone", { required: true }), drop("Trade", TRADES, { required: true }), text("License number", { required: true }), files("Insurance certificate", { required: true }), text("Areas served")],
    submit: "Submit application",
    end: ["Your application has been received", "We will review your details and contact you."],
  }),
  tpl("construction.safety-check", "construction", "Job site safety check", ["intake"], "Record a job site inspection with a rating for each safety item.", {
    internal: true,
    fields: [
    text("Site name or address", { required: true, half: true }), date("Inspection date", { required: true, half: true }),
    matrix("Personnel and protective equipment", ["Hard hats and vests worn", "Eye and ear protection", "First aid kit stocked"], ["Safe", "Needs attention", "N/A"], { key: "people_and_gear", required: true }),
    matrix("Site conditions", ["Ladders and scaffolds secure", "Walkways clear", "Power tools and cords", "Fire extinguishers in place", "Holes and edges covered"], ["Safe", "Needs attention", "N/A"], { key: "the_site", required: true }),
    long("Corrective actions and person responsible", { key: "what_needs_fixing_and_whos" }), files("Photos"), sign("Supervisor signature"),
  ],
    submit: "Submit safety check",
    end: ["Safety check submitted", "The safety check has been recorded."],
  }),
  tpl("construction.warranty-claim", "construction", "Warranty claim", ["request"], "Collect warranty claims with job details, a description of the issue and photos.", {
    fields: [text("Job or invoice number", { required: true }), date("Installation date"), long("Please describe the issue", { key: "whats_wrong", required: true }), files("Photos of the issue"), fullName(), email("Email"), phone()],
    submit: "Submit claim",
    end: ["Your warranty claim has been received", "We will schedule an inspection."],
  }),
  tpl("construction.satisfaction", "construction", "Customer satisfaction", ["feedback", "survey"], "Collect customer ratings on punctuality, cleanliness and quality after each job.", {
    fields: [stars("Overall rating", { required: true }), yesno("Did our team arrive on time?", { key: "did_we_arrive_on_time" }), yesno("Did our team leave the site clean?"), yesno("Would you recommend us to others?", { key: "would_you_recommend_us" }), long("Additional comments"), email("Email", { required: false })],
    submit: "Submit feedback",
    end: ["Thank you for your feedback", "We appreciate your business."],
  }),
];

export const SOLAR = [
  tpl("solar.savings-check", "solar", "Solar savings check", ["lead", "request"], "Estimate a homeowner's solar savings from their power bill, roof and shade details.", { kind: "calculator",
    featured: true,
    fields: [
    slider("Average monthly electricity bill", 40, 1000, { required: true, format: "money", step: 10, key: "bill" }),
    one("Amount of roof shade", ["No shade", "Partial shade", "Heavy shade"], { required: true, key: "shade", points: [75, 55, 30] }), one("Roof type", ["Asphalt shingle", "Metal", "Tile", "Flat", "Not sure"], { required: true, key: "roof" }),
    one("Do you own or rent the home?", ["Own", "Rent"], { required: true }), address("Home address", { required: true }), fullName(), email("Email"), phone(), agree("You may contact me about solar for my home."),
    calc("Estimated annual savings", "yearly", "round({bill} * 12 * {shade} / 100)"), calc("Estimated monthly savings", "monthly", "round({bill} * {shade} / 100)"),
  ],
    submit: "Request savings report",
    end: { title: "Your request has been received", text: "We will contact you within one business day to arrange a short call about your savings report." },
  }),
  tpl("solar.commercial-audit", "solar", "Commercial energy audit", ["lead", "request"], "Let businesses request an energy audit of their site.", {
    fields: [company("Business name", { required: true }), address("Site address", { required: true }), text("Building size (square feet)"), money("Monthly energy spend", { required: true }), fullName(), email(), phone()],
    submit: "Request audit",
    end: { title: "Your audit request has been received", text: "We will contact you within one business day to schedule your site audit." },
  }),
  tpl("solar.ev-charger", "solar", "EV charger installation", ["request", "booking"], "Collect home, parking and electrical panel details for an EV charger installation quote.", {
    parts: [
      ["Your home",
        matrix("Which of these statements apply to your home?", ["I own the home", "I park in a garage or driveway", "The electrical panel has space for a breaker", "The electrical panel is near where I park"], ["Yes", "No", "Not sure"], { required: true }),
        files("Photo of your electrical panel"),
      ],
      ["Your car", text("Vehicle make and model"), one("Preferred installation timeline", ["This month", "In a few months", "Researching options"])],
      ["Your details", address("Home address", { required: true }), fullName(), email("Email"), phone()],
    ],
    submit: "Request quote",
    end: { title: "Your quote request has been received", text: "We will contact you within one business day to schedule an installation visit." },
  }),
];
