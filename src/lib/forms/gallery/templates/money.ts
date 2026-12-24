// Financial services, insurance, real estate.
import { fullName, email, phone, company, address, text, long, num, money, phone2, one, many, drop, rank, yesno, agree, stars, date, file, files, sign, rows, times, smileys, slider, between, when, TIMELINE, CONTACT_PREF, DAYPART, tpl } from "./build.ts";
import { calc } from "./calcKit.ts";

const ASSETS = ["Under $100,000", "$100,000–$500,000", "$500,000–$1M", "$1M–$5M", "Over $5M"];

export const FINANCE = [
  tpl("finance.review-request", "finance", "Financial review request", ["lead", "booking"], "Collect planning goals and asset ranges from prospects requesting a first review.", {
    featured: true,
    fields: [
      many("What are your financial planning goals?", ["Retirement", "Home purchase", "Children's education", "Wealth growth", "Sale of a business", "Tax planning"], { required: true, save: "goals" }),
      one("Investable assets", ASSETS, { save: "assets_range" }),
      one("When would you like to start?", TIMELINE, { save: "timeline" }),
      fullName(),
      email("Email"),
      phone(),
    ],
    submit: "Request free review",
    end: { title: "Your review request has been received", text: "We will contact you within one business day to schedule your free review." },
  }),
  tpl("finance.risk-quiz", "finance", "Risk tolerance quiz", ["quiz", "lead"], "Assess a client's investment risk tolerance with a short scored questionnaire.", {
    fields: [
      one("If your investments fell 20% in one month, what would you do?", ["Sell all investments", "Sell some investments", "Hold all investments", "Buy more investments"], { required: true, points: [0, 1, 2, 3] }),
      one("When do you expect to need these funds?", ["Within 3 years", "3–7 years", "7–15 years", "15+ years"], { required: true, points: [0, 1, 2, 3] }),
      one("Level of investment experience", ["None", "Moderate", "Extensive", "Professional"], { required: true, points: [0, 1, 2, 3] }),
      one("Which investment goal is more important to you?", ["Capital preservation", "Balance of preservation and growth", "Maximum growth"], { key: "which_matters_more", required: true, points: [0, 2, 3] }),
      one("How stable is your income?", ["Not stable", "Mostly stable", "Very stable"], { required: true, points: [0, 1, 2] }),
      one("How many months of expenses do your emergency savings cover?", ["Less than 1 month", "1–3 months", "3–6 months", "6+ months"], { required: true, points: [0, 1, 2, 3] }),
      email("Email for your results", { required: true }),
    ],
    submit: "View result",
    end: {
      title: "Your result",
      text: "",
      score: [
        { min: 13, title: "Growth investor", text: "You can accept market fluctuations in pursuit of higher long-term returns." },
        { min: 8, title: "Balanced investor", text: "A mix of growth and stability suits you." },
        { min: 0, title: "Conservative investor", text: "Protecting your existing assets is your priority, and we can plan accordingly." },
      ],
    },
  }),
  tpl("finance.loan-prequal", "finance", "Loan pre-qualification", ["application", "lead"], "Collect loan amount, income and credit details for a pre-qualification review.", {
    fields: [
    one("Loan type", ["Home purchase", "Refinance", "Business", "Auto", "Personal"], { required: true }),
    slider("Loan amount", 5000, 1000000, { required: true, format: "money", step: 5000 }), slider("Annual income", 20000, 400000, { key: "yearly_income", required: true, format: "money", step: 5000 }), slider("Approximate credit score", 500, 850, { required: true, step: 10, key: "credit" }),
    fullName(), email("Email"), phone("Phone", { required: true }), agree("You may contact me about this request."),
  ],
    submit: "Request pre-qualification",
    end: ["Your request is under review", "A loan officer will call you within one business day."],
  }),
  tpl("finance.business-funding", "finance", "Business funding application", ["application"], "Collect business history, revenue, debts and funding needs from applicants.", {
    version: 2,
    cover: { title: "Business funding application", text: "This form takes about 10 minutes. Please have your bank statements and tax returns available.", button: "Start" },
    resume: true,
    copy: true,
    pages: [
      {
        title: "Business",
        fields: [
          company("Business name", { required: true }),
          drop("Industry", ["Retail", "Services", "Construction", "Healthcare", "Restaurant", "Technology", "Other"], { required: true }),
          one("Legal structure", ["Sole proprietor", "Partnership", "LLC", "Corporation", "Other"], { required: true }),
          one("Years in business", ["Under 1", "1–2", "3–5", "5+"], { required: true }),
          address("Business address", { required: true }),
          num("Number of employees", { min: 0 }),
        ],
      },
      {
        title: "Owners",
        fields: [
          fullName(),
          email("Email"),
          phone("Phone", { required: true }),
          num("Your ownership share (%)", { required: true, min: 0, max: 100 }),
          one("Your credit score range", ["Excellent (740+)", "Good (670–739)", "Fair (580–669)", "Below 580", "Not sure"], { required: true }),
          yesno("Are there other owners?"),
          long("Names and ownership shares of other owners", { show: when("Are there other owners?", "is", true) }),
        ],
      },
      {
        title: "Revenue and debts",
        fields: [
          money("Annual revenue", { required: true }),
          one("Was the business profitable last year?", ["Yes", "Broke even", "No", "Too early to determine"]),
          yesno("Does the business currently have loans or debts?", { key: "does_the_business_have_loans", required: true }),
          money("Total outstanding debt", { show: when("Does the business currently have loans or debts?", "is", true) }),
          money("Monthly debt payments", { show: when("Does the business currently have loans or debts?", "is", true) }),
          yesno("Has the business or an owner ever filed for bankruptcy?"),
        ],
      },
      {
        title: "Funding needs",
        fields: [
          money("Funding amount requested", { required: true }),
          one("Use of funds", ["Working capital", "Equipment", "Expansion", "Inventory", "Refinance debt"], { required: true }),
          one("When do you need the funds?", ["Within a week", "Within a month", "In 1–3 months", "Exploring options"], { required: true }),
          many("Funding types you would consider", ["Term loan", "Line of credit", "Equipment financing", "Invoice financing", "Not sure"]),
          long("Please describe how you plan to use the funds"),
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
    submit: "Submit application",
    end: { title: "Your application has been received", text: "We will contact you within one business day to arrange a call to review your options." },
  }),
  tpl("finance.retirement", "finance", "Retirement planning", ["lead", "intake"], "Collect the age, savings and goals needed to begin a retirement plan.", {
    fields: [num("Current age", { required: true, min: 18, max: 100 }), num("Preferred retirement age", { required: true, min: 30, max: 100 }), one("Current retirement savings", ASSETS, { key: "savings_so_far", required: true }), long("How do you envision your retirement?", { key: "what_does_retirement_look_like" }), fullName(), email("Email")],
    submit: "Submit request",
    end: { title: "Your request has been received", text: "We will contact you within one business day to begin developing your plan together." },
  }),
];

const COVERAGE = ["Home", "Auto", "Life", "Health", "Business", "Renters", "Umbrella"];

export const INSURANCE = [
  tpl("insurance.quote", "insurance", "Insurance quote request", ["request", "lead"], "Collect coverage needs, current carrier and renewal date for an insurance quote.", {
    featured: true,
    fields: [
      many("Type of coverage needed", COVERAGE, { required: true, save: "coverage" }),
      text("Current insurance carrier"),
      date("Renewal date", { save: "renewal_date" }),
      fullName(),
      email("Email"),
      phone(),
      text("ZIP or postal code", { required: true }),
      one("Preferred contact method", CONTACT_PREF),
    ],
    submit: "Request quote",
    end: ["Your quote request has been received", "We will send you your quote within one business day."],
  }),
  tpl("insurance.claim", "insurance", "Claim report", ["request"], "Collect claim details with an itemized list of damage, photos and receipts.", {
    parts: [
      ["Description", text("Policy number", { required: true, half: true }), date("Date of incident", { required: true, half: true }), long("Please describe what happened", { required: true })],
      ["Damage details", rows("Damaged or lost items", ["Item", "Age of item", "Estimated value:number"], "Add another item", { required: true, max: 20 }), files("Photos or receipts")],
      ["Your details", fullName(), email("Email"), phone("Phone", { required: true })],
    ],
    submit: "Submit claim", end: ["Your claim has been received", "An adjuster will contact you within 24 hours."],
  }),
  tpl("insurance.business-intake", "insurance", "Business insurance intake", ["intake", "lead"], "Collect business size, sales and coverage needs for a commercial insurance quote.", {
    parts: [
      ["The business",
        text("What is the nature of your business?", { required: true }), slider("Number of employees on payroll", 0, 500), slider("Annual sales", 0, 10000000, { format: "money", step: 50000 }),
        slider("Number of business-owned vehicles", 0, 50),
      ],
      ["Cover",
        many("Type of coverage needed", ["General liability", "Property", "Workers' compensation", "Cyber liability", "Professional liability"], { required: true }), fullName(), email("Email"),
        company("Company", { required: true }), phone(),
      ],
    ],
    submit: "Request coverage options",
    end: { title: "Your request has been received", text: "We will contact you within one business day to arrange a call to review coverage." },
  }),
  tpl("insurance.policy-review", "insurance", "Policy review", ["request", "lead"], "Let clients request a free review of their existing insurance policies.", {
    fields: [files("Current policies"), long("Do you have any concerns about your current coverage?"), one("Preferred time to talk", DAYPART, { key: "best_time_to_talk" }), fullName(), email("Email"), phone()],
    submit: "Request review",
    end: { title: "Your review request has been received", text: "We will contact you within one business day to schedule your review." },
  }),
];

export const REAL_ESTATE = [
  tpl("real_estate.home-valuation", "real_estate", "Home valuation", ["lead", "request"], "Show homeowners an estimated value based on the size, area and condition of the home.", {
    featured: true, kind: "calculator",
    parts: [
      ["Your home",
        slider("Living space (square feet)", 400, 8000, { required: true, step: 50, key: "sqft" }),
        one("Type of area", ["Rural", "Suburban", "Urban", "City center"], { required: true, key: "area", points: [140, 210, 320, 480] }),
        one("Condition of the home", ["Needs renovation", "Good condition", "Updated", "Like new"], { required: true, key: "shape", points: [0.85, 1, 1.1, 1.2] }),
        calc("Estimated value", "value", "round({sqft} * {area} * {shape} / 1000) * 1000"),
      ],
      ["Contact information", address("Home address", { required: true }), one("When are you considering selling?", ["In the near future", "This year", "No plans to sell at present"]), fullName(), email("Email")],
    ],
    submit: "Request valuation", end: ["Your valuation is on its way", "A local agent will send it to you within one business day."],
  }),
  tpl("real_estate.buyer-inquiry", "real_estate", "Buyer inquiry", ["lead", "booking"], "Collect price range, bedrooms, priorities and preferred areas from home buyers.", {
    featured: true,
    fields: [
    between("Price range ($ thousands)", 100, 2000, { required: true, step: 25, key: "price" }), between("Number of bedrooms", 1, 6, { key: "beds" }), rank("What matters most to you in a home?", ["Location", "Space", "Schools", "Garden", "Low maintenance"], { key: "matters" }),
    text("Preferred areas", { key: "areas_you_like", required: true }), one("Are you pre-approved for a mortgage?", ["Yes", "Not yet", "Paying cash"], { required: true, key: "approved" }), fullName(), email("Email"), phone(),
  ],
    submit: "Submit inquiry",
    end: { title: "Your inquiry has been received", text: "We will contact you within one business day to arrange a time with an agent." },
  }),
  tpl("real_estate.showing-request", "real_estate", "Showing request", ["booking", "request"], "Let buyers request a home showing and share the times they are available.", {
    parts: [
      ["The visit",
        text("Which home would you like to view?", { required: true, placeholder: "Address or listing number" }),
        times("When are you available to visit?", ["Thu", "Fri", "Sat", "Sun"], ["10 am", "Noon", "2 pm", "4 pm"], { required: true }),
      ],
      ["Your information", one("Has your mortgage been approved?", ["Yes", "Not yet", "Paying cash"]), fullName(), email("Email"), phone()],
    ],
    submit: "Request showing", end: ["Your showing request has been received", "We will confirm the time by text or email."],
  }),
  tpl("real_estate.open-house", "real_estate", "Open house sign-in", ["registration", "lead"], "Collect open house visitors' contact details and their ratings of the home.", {
    parts: [
      ["The home", smileys("First impression", { required: true }), stars("Kitchen and bathrooms"), stars("Space and natural light"), stars("Street and surroundings")],
      ["Your information", yesno("Are you working with a real estate agent?"), fullName(), email("Email"), phone()],
    ],
    submit: "Sign in", end: ["Welcome", "Enjoy your tour. We will follow up with similar homes."],
  }),
  tpl("real_estate.rental-application", "real_estate", "Rental application", ["application"], "Collect income, rental history, references and identification from rental applicants.", {
    version: 2,
    cover: { title: "Rental application", text: "This form takes about 10 minutes. Please have your pay stubs and photo ID available.", button: "Start" },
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
          text("Property you are applying for", { required: true }),
          date("Preferred move-in date", { required: true }),
        ],
      },
      {
        title: "Residence history",
        fields: [
          address("Current address", { required: true }),
          one("What is your current living arrangement?", ["Renting", "Owning", "Living with family", "Other"], { key: "do_you_rent_or_own", required: true }),
          money("Monthly rent or mortgage payment"),
          one("Length of time at current address", ["Under 1 year", "1–2 years", "Over 2 years"], { key: "how_long_have_you_lived", required: true }),
          { kind: "address", label: "Previous address", show: when("Length of time at current address", "not", "Over 2 years") },
          long("Reason for moving"),
        ],
      },
      {
        title: "Employment and income",
        fields: [
          one("Employment status", ["Employed", "Self-employed", "Student", "Retired", "Not currently employed", "Other"], { required: true }),
          text("Employer or business name", { show: when("Employment status", "any", ["Employed", "Self-employed"]) }),
          text("Job title", { show: when("Employment status", "any", ["Employed", "Self-employed"]) }),
          one("Length of employment", ["Under 1 year", "1–3 years", "Over 3 years"], { show: when("Employment status", "any", ["Employed", "Self-employed"]) }),
          money("Monthly income before tax", { required: true }),
          money("Other monthly income"),
          files("Proof of income"),
        ],
      },
      {
        title: "Household and pets",
        fields: [
          num("Total number of occupants", { min: 1, required: true }),
          long("Names of other adult occupants", { placeholder: "Full name of each adult" }),
          one("Number of vehicles", ["None", "1", "2", "3 or more"]),
          yesno("Do you have any pets?", { key: "any_pets" }),
          text("Please describe your pets", { placeholder: "Type, breed and weight of each", show: when("Do you have any pets?", "is", true) }),
        ],
      },
      {
        title: "References",
        fields: [
          text("Current landlord's name", { show: when("What is your current living arrangement?", "is", "Renting") }),
          phone2("Current landlord's phone", { show: when("What is your current living arrangement?", "is", "Renting") }),
          text("Personal reference's name", { required: true }),
          phone2("Personal reference's phone", { required: true }),
          one("Relationship to your personal reference", ["Friend", "Coworker", "Former landlord", "Other"]),
        ],
      },
      {
        title: "Review and sign",
        fields: [file("Photo ID", { required: true }), agree("I agree to a credit and background check."), agree("The information above is true."), sign("Signature")],
      },
    ],
    submit: "Submit application",
    end: ["Your application has been received", "We will contact you within two business days."],
  }),
  tpl("real_estate.maintenance", "real_estate", "Maintenance request", ["request"], "Let tenants report maintenance issues with photos, urgency and access permission.", {
    fields: [fullName(), email("Email"), text("Unit number", { required: true }), drop("Type of issue", ["Plumbing", "Electrical", "Heating or cooling", "Appliance", "Pests", "Other"], { key: "issue", required: true }), one("How urgent is this request?", ["Emergency", "Within a few days", "When convenient"], { required: true }), long("Please describe the issue", { key: "describe_the_issue", required: true }), files("Photos"), yesno("May we enter the unit if you are not home?", { key: "may_we_enter_if_youre" })],
    submit: "Request repair",
    end: ["Your maintenance request has been received", "We will schedule a visit and notify you."],
  }),
  tpl("real_estate.commercial-space", "real_estate", "Commercial space inquiry", ["lead"], "Collect space, location and budget requirements from prospective commercial tenants.", {
    fields: [one("Space type", ["Office", "Retail", "Industrial", "Flex space", "Restaurant"], { required: true }), num("Required square footage", { min: 100 }), text("Preferred location"), money("Monthly budget"), date("Preferred move-in date"), fullName(), email(), company()],
    submit: "Submit inquiry",
    end: { title: "Your inquiry has been received", text: "We will contact you within one business day to arrange a time to discuss your options." },
  }),
  tpl("real_estate.seller-intake", "real_estate", "Seller listing intake", ["intake"], "Collect property details, upgrades, photos and an asking price from sellers.", {
    parts: [
      ["Your home", address("Home address", { required: true }), num("Square footage", { required: true, half: true }), money("Desired asking price", { half: true })],
      ["Upgrades", rows("Completed upgrades and improvements", ["Description of work", "Year:number", "Cost:number"], "Add another upgrade"), files("Photos of the home")],
      ["Your details", fullName(), email("Email"), phone("Phone", { required: true })],
    ],
    submit: "Submit listing details",
    end: { title: "Your listing details have been received", text: "We will contact you within one business day to schedule your listing walkthrough." },
  }),
];

