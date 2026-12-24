// Financial services, insurance, real estate.
import { fullName, email, phone, company, address, text, long, num, money, phone2, one, many, drop, rank, yesno, agree, stars, date, file, files, sign, rows, times, smileys, slider, between, when, TIMELINE, CONTACT_PREF, DAYPART, tpl, THANKS } from "./build.ts";
import { calc } from "./calcKit.ts";

const ASSETS = ["Under $100,000", "$100,000–$500,000", "$500,000–$1M", "$1M–$5M", "Over $5M"];

export const FINANCE = [
  tpl("finance.review-request", "finance", "Financial review request", ["lead", "booking"], "Book a first review with a qualified prospect.", {
    featured: true,
    fields: [
      many("What are you planning for?", ["Retirement", "Buying a home", "Kids' education", "Growing wealth", "Selling a business", "Taxes"], { required: true, save: "goals" }),
      one("Investable assets", ASSETS, { save: "assets_range" }),
      one("When would you like to start?", TIMELINE, { save: "timeline" }),
      fullName(),
      email("Email"),
      phone(),
    ],
    submit: "Request my free review",
    end: { title: "Thanks, let's meet", text: "We'll reach out within one business day to set up your free review." },
  }),
  tpl("finance.risk-quiz", "finance", "Risk tolerance quiz", ["quiz", "lead"], "A short quiz that scores how much risk fits.", {
    fields: [
      one("If your investments fell 20% in a month, you would…", ["Sell everything", "Sell some", "Hold", "Buy more"], { required: true, points: [0, 1, 2, 3] }),
      one("When will you need this money?", ["Within 3 years", "3–7 years", "7–15 years", "15+ years"], { required: true, points: [0, 1, 2, 3] }),
      one("Your investing experience", ["None", "Some", "A lot", "I do it for a living"], { required: true, points: [0, 1, 2, 3] }),
      one("Which matters more?", ["Protecting what I have", "A balance", "Growing as much as possible"], { required: true, points: [0, 2, 3] }),
      one("How steady is your income?", ["Not steady", "Mostly steady", "Very steady"], { required: true, points: [0, 1, 2] }),
      one("Your emergency savings cover…", ["Less than a month", "1–3 months", "3–6 months", "6+ months"], { required: true, points: [0, 1, 2, 3] }),
      email("Email for your results", { required: true }),
    ],
    submit: "See my result",
    end: {
      title: "Your result",
      text: "",
      score: [
        { min: 13, title: "Growth investor", text: "You can ride out swings for higher long-term returns." },
        { min: 8, title: "Balanced investor", text: "A mix of growth and stability fits you." },
        { min: 0, title: "Careful investor", text: "Protecting what you have matters most. Let's plan around that." },
      ],
    },
  }),
  tpl("finance.loan-prequal", "finance", "Loan pre-qualification", ["application", "lead"], "Slide to your numbers, then leave your details.", {
    fields: [
    one("Loan type", ["Home purchase", "Refinance", "Business", "Auto", "Personal"], { required: true }),
    slider("Amount", 5000, 1000000, { required: true, format: "money", step: 5000 }), slider("Yearly income", 20000, 400000, { required: true, format: "money", step: 5000 }), slider("Credit score, roughly", 500, 850, { required: true, step: 10, key: "credit" }),
    fullName(), email("Email"), phone("Phone", { required: true }), agree("You may contact me about this request."),
  ],
    submit: "Check if I qualify",
    end: ["Thanks, we're reviewing", "A loan officer will call within one business day."],
  }),
  tpl("finance.business-funding", "finance", "Business funding application", ["application"], "Collect revenue, history and need for funding.", {
    version: 2,
    cover: { title: "Business funding application", text: "About 10 minutes. Have your bank statements and tax returns ready.", button: "Start" },
    resume: true,
    copy: true,
    pages: [
      {
        title: "Business",
        fields: [
          company("Business name", { required: true }),
          drop("Industry", ["Retail", "Services", "Construction", "Healthcare", "Restaurant", "Tech", "Other"], { required: true }),
          one("Legal structure", ["Sole proprietor", "Partnership", "LLC", "Corporation", "Other"], { required: true }),
          one("Years in business", ["Under 1", "1–2", "3–5", "5+"], { required: true }),
          address("Business address", { required: true }),
          num("Employees", { min: 0 }),
        ],
      },
      {
        title: "Owners",
        fields: [
          fullName(),
          email("Email"),
          phone("Phone", { required: true }),
          num("Your share of the business (%)", { required: true, min: 0, max: 100 }),
          one("Your credit score", ["Excellent (740+)", "Good (670–739)", "Fair (580–669)", "Below 580", "Not sure"], { required: true }),
          yesno("Are there other owners?"),
          long("Other owners and their shares", { show: when("Are there other owners?", "is", true) }),
        ],
      },
      {
        title: "Revenue and debts",
        fields: [
          money("Yearly revenue", { required: true }),
          one("Was the business profitable last year?", ["Yes", "About even", "No", "Too new to say"]),
          yesno("Does the business have loans or debts now?", { required: true }),
          money("Total owed", { show: when("Does the business have loans or debts now?", "is", true) }),
          money("Monthly debt payments", { show: when("Does the business have loans or debts now?", "is", true) }),
          yesno("Has the business or an owner ever filed for bankruptcy?"),
        ],
      },
      {
        title: "Funding need",
        fields: [
          money("Amount needed", { required: true }),
          one("Use of funds", ["Working capital", "Equipment", "Expansion", "Inventory", "Refinance debt"], { required: true }),
          one("How soon do you need it?", ["Within a week", "Within a month", "In 1–3 months", "Just exploring"], { required: true }),
          many("Funding you'd consider", ["Term loan", "Line of credit", "Equipment financing", "Invoice financing", "Not sure"]),
          long("Tell us more about your plans"),
        ],
      },
      {
        title: "Documents",
        fields: [files("Bank statements (last 3 months)"), files("Business tax returns"), file("Profit and loss statement"), files("Other documents")],
      },
      {
        title: "Consent",
        fields: [agree("The information above is true and complete."), agree("I agree to a credit check for me and the business."), sign("Signature")],
      },
    ],
    submit: "Apply for funding",
    end: { title: "Application received", text: "We'll reach out within one business day to set up a call to go over your options." },
  }),
  tpl("finance.retirement", "finance", "Retirement planning", ["lead", "intake"], "Start a retirement plan from a few numbers.", {
    fields: [num("Your age", { required: true, min: 18, max: 100 }), num("Age you'd like to retire", { required: true, min: 30, max: 100 }), one("Savings so far", ASSETS, { required: true }), long("What does retirement look like for you?"), fullName(), email("Email")],
    submit: "Plan my retirement",
    end: { title: "Thanks", text: "We'll reach out within one business day to map out your plan together." },
  }),
];

const COVERAGE = ["Home", "Auto", "Life", "Health", "Business", "Renters", "Umbrella"];

export const INSURANCE = [
  tpl("insurance.quote", "insurance", "Insurance quote request", ["request", "lead"], "Quote requests with renewal dates and current carrier.", {
    featured: true,
    fields: [
      many("Coverage you need", COVERAGE, { required: true, save: "coverage" }),
      text("Current carrier"),
      date("Renewal date", { save: "renewal_date" }),
      fullName(),
      email("Email"),
      phone(),
      text("ZIP or postal code", { required: true }),
      one("Best way to reach you", CONTACT_PREF),
    ],
    submit: "Get my quote",
    end: THANKS("with your quote within one business day"),
  }),
  tpl("insurance.claim", "insurance", "Claim report", ["request"], "List what was damaged, item by item, with photos.", {
    parts: [
      ["What happened", text("Policy number", { required: true, half: true }), date("When did it happen?", { required: true, half: true }), long("Tell us what happened", { required: true })],
      ["What was damaged", rows("Damaged or lost items", ["Item", "How old", "Worth:number"], "Add an item", { required: true, max: 20 }), files("Photos or receipts")],
      ["Your details", fullName(), email("Email"), phone("Phone", { required: true })],
    ],
    submit: "Report claim", end: ["Claim received", "An adjuster will contact you within 24 hours."],
  }),
  tpl("insurance.business-intake", "insurance", "Business insurance intake", ["intake", "lead"], "Slide in the size of the business and pick the cover.", {
    parts: [
      ["The business",
        text("What does the business do?", { required: true }), slider("People on the payroll", 0, 500), slider("Sales in a year", 0, 10000000, { format: "money", step: 50000 }),
        slider("Vehicles you own", 0, 50),
      ],
      ["Cover",
        many("Cover you need", ["General liability", "Property", "Workers' comp", "Cyber", "Professional liability"], { required: true }), fullName(), email("Email"),
        company("Company", { required: true }), phone(),
      ],
    ],
    submit: "Get my coverage options",
    end: { title: "Thanks", text: "We'll reach out within one business day to set up a call to go over coverage." },
  }),
  tpl("insurance.policy-review", "insurance", "Policy review", ["request", "lead"], "Offer a free review of existing policies.", {
    fields: [files("Current policies"), long("Any concerns?"), one("Best time to talk", DAYPART), fullName(), email("Email"), phone()],
    submit: "Request my review",
    end: { title: "Thanks", text: "We'll reach out within one business day to set up your review." },
  }),
];

export const REAL_ESTATE = [
  tpl("real_estate.home-valuation", "real_estate", "Home valuation", ["lead", "request"], "A rough value for the home as you slide its size.", {
    featured: true, kind: "calculator",
    parts: [
      ["Your home",
        slider("Living space (square feet)", 400, 8000, { required: true, step: 50, key: "sqft" }),
        one("Kind of area", ["Country", "Suburb", "City", "City center"], { required: true, key: "area", points: [140, 210, 320, 480] }),
        one("Shape it's in", ["Needs work", "Fine", "Updated", "Like new"], { required: true, key: "shape", points: [0.85, 1, 1.1, 1.2] }),
        calc("A rough value", "value", "round({sqft} * {area} * {shape} / 1000) * 1000"),
      ],
      ["Where to send it", address("Home address", { required: true }), one("When might you sell?", ["Soon", "This year", "Just curious"]), fullName(), email("Email")],
    ],
    submit: "Get my valuation", end: ["Your valuation is on its way", "A local agent will send it within one business day."],
  }),
  tpl("real_estate.buyer-inquiry", "real_estate", "Buyer inquiry", ["lead", "booking"], "Price range, beds and what matters in a home.", {
    featured: true,
    fields: [
    between("Price range ($ thousands)", 100, 2000, { required: true, step: 25, key: "price" }), between("Bedrooms", 1, 6, { key: "beds" }), rank("What matters most?", ["Location", "Space", "Schools", "Garden", "Low upkeep"], { key: "matters" }),
    text("Areas you like", { required: true }), one("Pre-approved for a mortgage?", ["Yes", "Not yet", "Paying cash"], { required: true, key: "approved" }), fullName(), email("Email"), phone(),
  ],
    submit: "Find my home",
    end: { title: "Thanks, let's find your home", text: "We'll reach out within one business day to set up a time with an agent." },
  }),
  tpl("real_estate.showing-request", "real_estate", "Showing request", ["booking", "request"], "Tap the times you could visit a home.", {
    parts: [
      ["The visit",
        text("Home you'd like to see", { required: true, placeholder: "Address or listing number" }),
        times("Times you could visit", ["Thu", "Fri", "Sat", "Sun"], ["10 am", "Noon", "2 pm", "4 pm"], { required: true }),
      ],
      ["You", one("Is your loan approved?", ["Yes", "Not yet", "Paying cash"]), fullName(), email("Email"), phone()],
    ],
    submit: "Request showing", end: ["Request sent", "We'll confirm the time by text or email."],
  }),
  tpl("real_estate.open-house", "real_estate", "Open house sign-in", ["registration", "lead"], "Visitors rate the home on the way out.", {
    parts: [
      ["The home", smileys("Your first impression", { required: true }), stars("Kitchen and bathrooms"), stars("Space and light"), stars("The street")],
      ["You", yesno("Do you have an agent?"), fullName(), email("Email"), phone()],
    ],
    submit: "Sign in", end: ["Welcome", "Enjoy the tour. We'll follow up with similar homes."],
  }),
  tpl("real_estate.rental-application", "real_estate", "Rental application", ["application"], "Screen renters with income, references and ID.", {
    version: 2,
    cover: { title: "Rental application", text: "About 10 minutes. Have your pay stubs and photo ID ready.", button: "Start" },
    resume: true,
    copy: true,
    pages: [
      {
        title: "Applicant",
        fields: [
          fullName(),
          email("Email"),
          phone("Phone", { required: true }),
          date("Date of birth", { required: true }),
          text("Property you're applying for", { required: true }),
          date("Move-in date you'd like", { required: true }),
        ],
      },
      {
        title: "Residence history",
        fields: [
          address("Current address", { required: true }),
          one("Do you rent or own?", ["Rent", "Own", "Live with family", "Other"], { required: true }),
          money("Monthly rent or mortgage"),
          one("How long have you lived there?", ["Under 1 year", "1–2 years", "Over 2 years"], { required: true }),
          { kind: "address", label: "Previous address", show: when("How long have you lived there?", "not", "Over 2 years") },
          long("Why are you moving?"),
        ],
      },
      {
        title: "Employment and income",
        fields: [
          one("Employment status", ["Employed", "Self-employed", "Student", "Retired", "Not working now", "Other"], { required: true }),
          text("Employer or business name", { show: when("Employment status", "any", ["Employed", "Self-employed"]) }),
          text("Your job title", { show: when("Employment status", "any", ["Employed", "Self-employed"]) }),
          one("How long have you worked there?", ["Under 1 year", "1–3 years", "Over 3 years"], { show: when("Employment status", "any", ["Employed", "Self-employed"]) }),
          money("Monthly income before tax", { required: true }),
          money("Other monthly income"),
          files("Proof of income"),
        ],
      },
      {
        title: "Household and pets",
        fields: [
          num("People living in the unit", { min: 1, required: true }),
          long("Other adults who will live there", { placeholder: "Name of each adult" }),
          one("How many vehicles?", ["None", "1", "2", "3 or more"]),
          yesno("Any pets?"),
          text("Tell us about your pets", { placeholder: "Type, breed and weight of each", show: when("Any pets?", "is", true) }),
        ],
      },
      {
        title: "References",
        fields: [
          text("Current landlord's name", { show: when("Do you rent or own?", "is", "Rent") }),
          phone2("Current landlord's phone", { show: when("Do you rent or own?", "is", "Rent") }),
          text("Personal reference's name", { required: true }),
          phone2("Personal reference's phone", { required: true }),
          one("How do you know them?", ["Friend", "Coworker", "Past landlord", "Other"]),
        ],
      },
      {
        title: "Review and sign",
        fields: [file("Photo ID", { required: true }), agree("I agree to a credit and background check."), agree("The information above is true."), sign("Signature")],
      },
    ],
    submit: "Submit application",
    end: ["Application received", "We'll be in touch within two business days."],
  }),
  tpl("real_estate.maintenance", "real_estate", "Maintenance request", ["request"], "Tenants report issues with photos and access.", {
    fields: [fullName(), email("Email"), text("Unit", { required: true }), drop("Issue", ["Plumbing", "Electrical", "Heating or cooling", "Appliance", "Pests", "Other"], { required: true }), one("How urgent?", ["Emergency", "Within a few days", "When convenient"], { required: true }), long("Describe the issue", { required: true }), files("Photos"), yesno("May we enter if you're not home?")],
    submit: "Request this repair",
    end: ["Request received", "We'll schedule a visit and let you know."],
  }),
  tpl("real_estate.commercial-space", "real_estate", "Commercial space inquiry", ["lead"], "Qualify tenants for office, retail and industrial space.", {
    fields: [one("Space type", ["Office", "Retail", "Industrial", "Flex", "Restaurant"], { required: true }), num("Square feet needed", { min: 100 }), text("Preferred location"), money("Monthly budget"), date("Move-in date"), fullName(), email(), company()],
    submit: "Find my space",
    end: { title: "Thanks", text: "We'll reach out within one business day to set up a time to talk through options." },
  }),
  tpl("real_estate.seller-intake", "real_estate", "Seller listing intake", ["intake"], "Your upgrades in a table, photos and a price.", {
    parts: [
      ["Your home", address("Home address", { required: true }), num("Square feet", { required: true, half: true }), money("Price you have in mind", { half: true })],
      ["Upgrades", rows("Work you've had done", ["What was done", "Year:number", "Cost:number"], "Add an upgrade"), files("Photos of the home")],
      ["Your details", fullName(), email("Email"), phone("Phone", { required: true })],
    ],
    submit: "Send my listing details",
    end: { title: "Thanks", text: "We'll reach out within one business day to set up your listing walkthrough." },
  }),
];

