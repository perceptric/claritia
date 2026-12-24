// Wave 2, multi-page (docs/multipage-forms-plan.md, Step 2): long forms for jobs that need pages, with pages skipped
// when they don't apply, paths by answer, a cover on the longest, save and finish later, and a PDF copy.
import type { FormTemplate } from "../types.ts";
import { address, agree, company, CONTACT_PREF, DAYPART, date, drop, email, email2, files, fullName, go, HEARD, long, many, matrix, money, nps, num, one, phone, phone2, range, scale, sign, stars, statement, text, tpl, when, yesno, medications, insurance } from "./build.ts";

const ADDED = "2026-11-03";
/** A price or amount worked out from earlier answers by their keys. */
const calc = (label: string, key: string, formula: string, o: { visible?: boolean } = {}) => ({ kind: "calc" as const, label, key, formula, format: "money" as const, currency: "USD", ...o });

export const WAVE2_MULTIPAGE: FormTemplate[] = [
  // Finance
  tpl("finance.mortgage-prequal", "finance", "Mortgage pre-qualification", ["application", "lead"], "Pre-qualify home buyers based on income and debts, with an estimated monthly budget.", {
    cats: "eligibility application calculator",
    teams: "sales finance",
    added: ADDED,
    cover: { title: "Mortgage pre-qualification", text: "About 8 minutes. Have your income and monthly debt payments handy.", button: "Start" },
    resume: true,
    copy: true,
    pages: [
      {
        title: "About you",
        fields: [
          fullName(),
          email("Email"),
          phone("Phone", { required: true }),
          one("Do you currently rent or own your home?", ["Rent", "Own", "Live with family", "Other"]),
          yesno("Are you a first-time buyer?", { save: "first_time_buyer" }),
          yesno("Will you be applying with a co-borrower?", { key: "will_anyone_apply_with_you", required: true }),
        ],
        skip: go("Will you be applying with a co-borrower?", "is", false, "Income"),
      },
      {
        title: "Co-borrower",
        fields: [
          text("Co-borrower's name", { required: true }),
          email2("Co-borrower's email"),
          one("Co-borrower's relationship to you", ["Spouse or partner", "Family member", "Friend", "Other"]),
          one("Co-borrower's employment status", ["Employed", "Self-employed", "Retired", "Not currently employed"]),
          money("Co-borrower's annual income before taxes", { key: "co_income" }),
        ],
      },
      {
        title: "Income",
        fields: [
          one("What is your employment status?", ["Employed", "Self-employed", "Retired", "Other"], { key: "how_do_you_earn_your", required: true }),
          text("Employer", { show: when("What is your employment status?", "is", "Employed") }),
          num("Years with this employer", { min: 0, max: 60, show: when("What is your employment status?", "is", "Employed") }),
          money("Your annual income before taxes", { required: true, key: "income" }),
          money("Other annual income", { key: "other_income", placeholder: "Bonuses, rental income, support" }),
          calc("Monthly income", "monthly", "(ifempty({income}, 0) + ifempty({other_income}, 0) + ifempty({co_income}, 0)) / 12", { visible: false }),
        ],
      },
      {
        title: "Debts",
        fields: [
          money("Monthly car loan payments", { key: "car" }),
          money("Monthly student loan payments", { key: "student" }),
          money("Total monthly minimum payments on credit cards", { key: "cards" }),
          money("Other monthly loan payments", { key: "other_debt" }),
          calc("Total monthly debt payments", "debts", "ifempty({car}, 0) + ifempty({student}, 0) + ifempty({cards}, 0) + ifempty({other_debt}, 0)"),
          one("How would you describe your credit?", ["Excellent", "Good", "Fair", "Poor", "Not sure"], { save: "credit" }),
          yesno("Have you had a bankruptcy or foreclosure in the last 7 years?"),
        ],
      },
      {
        title: "Home preferences",
        fields: [
          one("Home type", ["Single-family house", "Townhouse", "Condo", "Multi-family", "Not sure yet"]),
          one("How do you plan to use the home?", ["Primary residence", "Second home", "Rental property"]),
          text("Preferred location", { placeholder: "City or ZIP code" }),
          money("Approximate purchase price", { key: "price" }),
          money("Amount available for a down payment", { key: "down" }),
          one("When do you plan to buy?", ["Within 3 months", "In 3–6 months", "In 6–12 months", "Still exploring options"], { save: "timeline" }),
          calc("Estimated affordable monthly home payment", "budget", "max(0, round(min({monthly} * 0.28, {monthly} * 0.36 - {debts})))"),
          calc("Estimated loan amount", "loan", "max(0, ifempty({price}, 0) - ifempty({down}, 0))"),
        ],
      },
      {
        title: "Review and sign",
        fields: [
          one("Preferred contact method", CONTACT_PREF),
          yesno("Do you agree to a credit check when you are ready to apply?"),
          agree("The information I have provided is true to the best of my knowledge."),
          agree("I understand pre-qualification is only an estimate."),
          sign("Signature"),
        ],
      },
    ],
    submit: "Submit pre-qualification",
    end: ["Your information has been received", "A loan officer will review your information and contact you within one business day."],
  }),

  // Insurance
  tpl("insurance.auto-quote", "insurance", "Auto insurance quote", ["request", "lead"], "Collect driver, vehicle, claims and coverage details to prepare an auto insurance quote.", {
    cats: "quote lead-generation",
    teams: "sales",
    added: ADDED,
    resume: true,
    pages: [
      {
        title: "Drivers",
        fields: [
          num("Number of drivers in your household", { required: true, min: 1, max: 8, key: "drivers" }),
          one("Marital status", ["Single", "Married", "Domestic partner", "Divorced", "Widowed"]),
          num("Number of years licensed to drive", { min: 0, max: 80 }),
          yesno("Have you had any tickets or violations in the last 3 years?"),
          long("Other drivers' names, birth dates and years licensed", { show: when("drivers", "gte", 2) }),
        ],
      },
      {
        title: "Vehicles",
        fields: [
          num("Number of vehicles to insure", { required: true, min: 1, max: 8, key: "cars" }),
          text("Year, make and model", { required: true, placeholder: "2021 Toyota RAV4" }),
          text("VIN"),
          one("Is the vehicle owned, leased or financed?", ["Owned", "Leased", "Financed"]),
          one("Primary use", ["Commuting", "Personal use", "Business", "Ride share or delivery"]),
          drop("Approximate annual mileage", ["Under 5,000", "5,000–10,000", "10,000–15,000", "Over 15,000"]),
          long("Other vehicles' year, make and model", { show: when("cars", "gte", 2) }),
          yesno("Have you had any claims or accidents in the last 5 years?", { key: "any_claims_or_accidents_in", required: true }),
        ],
        skip: go("Have you had any claims or accidents in the last 5 years?", "is", false, "Coverage"),
      },
      {
        title: "Claims history",
        fields: [
          num("Number of claims or accidents", { min: 1, max: 10 }),
          one("What type of claim or accident was the most recent?", ["Accident, at fault", "Accident, not at fault", "Theft or break-in", "Weather or flood", "Glass", "Other"]),
          date("Date of the most recent claim or accident"),
          long("Please describe what happened"),
        ],
      },
      {
        title: "Coverage",
        fields: [
          one("Coverage level", ["State minimum", "Standard", "Full coverage", "I would like a recommendation"], { required: true, save: "coverage_level" }),
          one("Deductible", ["$250", "$500", "$1,000", "I would like a recommendation"]),
          many("Optional coverage", ["Roadside assistance", "Rental car", "Glass", "Gap coverage"]),
          date("Preferred coverage start date", { required: true }),
          one("Preferred contact method", CONTACT_PREF),
        ],
      },
      {
        title: "About you",
        fields: [
          fullName(),
          email("Email"),
          phone(),
          date("Date of birth", { required: true }),
          address("Address where the vehicles are kept", { required: true }),
          yesno("Do you currently have auto insurance?", { key: "do_you_have_car_insurance" }),
          text("Current insurer", { show: when("Do you currently have auto insurance?", "is", true) }),
        ],
      },
    ],
    submit: "Request quote",
    end: ["Your quote request has been received", "An agent will send you a quote within one business day."],
  }),
  tpl("insurance.home-quote", "insurance", "Home insurance quote", ["request", "lead"], "Collect home, claims and coverage details for a homeowners or renters insurance quote.", {
    cats: "quote lead-generation",
    teams: "sales",
    added: ADDED,
    resume: true,
    pages: [
      {
        title: "Your home",
        fields: [
          one("Do you own or rent your home?", ["Own", "Rent"], { key: "do_you_own_or_rent", required: true, save: "own_or_rent" }),
          one("Home type", ["House", "Condo", "Townhouse", "Apartment", "Mobile home"], { required: true }),
          yesno("Is this your primary residence?"),
          yesno("Do you have a mortgage?", { show: when("Do you own or rent your home?", "is", "Own") }),
        ],
        skip: go("Do you own or rent your home?", "is", "Rent", "Claims history"),
      },
      {
        title: "Property",
        fields: [
          num("Year built", { min: 1700, max: 2030, half: true }),
          num("Home size (square feet)", { min: 100, max: 20000, half: true }),
          money("Approximate home value"),
          one("Number of stories", ["One", "Two", "Three or more"]),
          one("Roof material", ["Asphalt shingle", "Metal", "Tile", "Slate", "Flat", "Not sure"]),
          num("Roof age (years)", { min: 0, max: 100 }),
          one("Heating", ["Gas", "Electric", "Oil", "Heat pump", "Wood", "Other"]),
          many("Safety features", ["Smoke detectors", "Monitored alarm", "Fire sprinklers", "Deadbolts"]),
          many("Features on the property", ["Pool", "Trampoline", "Dog", "Wood stove", "Home business"]),
        ],
      },
      {
        title: "Claims history",
        fields: [
          yesno("Have you filed any home or renters claims in the last 5 years?", { key: "any_home_or_renters_claims", required: true }),
          num("Number of claims", { min: 1, max: 10, show: when("Have you filed any home or renters claims in the last 5 years?", "is", true) }),
          long("Please describe each claim", { show: when("Have you filed any home or renters claims in the last 5 years?", "is", true) }),
        ],
      },
      {
        title: "Coverage",
        fields: [
          money("Approximate value of your belongings"),
          one("Deductible", ["$500", "$1,000", "$2,500", "I would like a recommendation"]),
          many("Optional coverage", ["Flood", "Earthquake", "Jewelry and valuables", "Water backup", "Identity theft"]),
          date("Preferred coverage start date", { required: true }),
          yesno("Would you also like an auto insurance quote?"),
          one("Preferred contact method", CONTACT_PREF),
        ],
      },
      { title: "About you", fields: [fullName(), email("Email"), phone(), address("Address of the home to be insured", { required: true })] },
    ],
    submit: "Request quote",
    end: ["Your quote request has been received", "An agent will send you a quote within one business day."],
  }),

  // Wellness
  tpl("wellness.therapy-intake", "wellness", "Therapy intake", ["intake"], "Collect history, current care, goals and consent from new therapy clients before their first session.", {
    cats: "patient-intake intake",
    teams: "care",
    subs: "therapy",
    added: ADDED,
    phi: true,
    version: 2,
    resume: true,
    cover: { title: "Therapy intake", text: "About 10 minutes. You can save and come back to it.", button: "Start" },
    pages: [
      {
        title: "About you",
        fields: [
          fullName(),
          email("Email"),
          phone("Phone", { required: true }),
          date("Date of birth", { required: true }),
          text("Pronouns", { half: true }),
          address("Home address"),
          one("Session format", ["In person", "Online", "No preference"], { required: true, save: "session_format" }),
          yesno("May we leave a voicemail?"),
        ],
      },
      {
        title: "Reason for your visit",
        fields: [
          many("What would you like help with?", ["Anxiety", "Low mood", "Stress", "Relationships", "Grief or loss", "Trauma", "Sleep", "Work or school", "Family"], { required: true, other: true }),
          long("In your own words, what brings you to therapy at this time?", { required: true }),
          one("How long have you been experiencing this?", ["Less than 1 month", "1–6 months", "6–12 months", "More than 1 year"]),
          scale("How much does this affect your daily life?", "A little", "A lot"),
        ],
      },
      {
        title: "History",
        fields: [
          yesno("Have you seen a therapist or counselor before?"),
          long("What did you find helpful or unhelpful?", { show: when("Have you seen a therapist or counselor before?", "is", true) }),
          yesno("Have you ever been hospitalized for your mental health?"),
          yesno("Are you having thoughts of harming yourself or others?", { required: true }),
          statement("If you are in danger right now, call your local emergency number or go to the nearest emergency room. In the US, you can call or text 988 at any hour. This form isn't watched around the clock.", { show: when("Are you having thoughts of harming yourself or others?", "is", true) }),
          long("Is there anything else about your history you would like us to know?"),
        ],
      },
      {
        title: "Current care",
        fields: [
          ...medications("Are you currently taking any medications?", "Current medications"),
          text("Primary care doctor"),
          yesno("Are you currently seeing a psychiatrist or another counselor?", { key: "are_you_seeing_a_psychiatrist" }),
          text("Name and practice of your current provider", { show: when("Are you currently seeing a psychiatrist or another counselor?", "is", true) }),
          one("How do you plan to pay for sessions?", ["Insurance", "Self-pay", "Employee assistance program", "Not sure"], { key: "how_will_you_pay", required: true }),
          ...insurance(when("How do you plan to pay for sessions?", "is", "Insurance")),
        ],
      },
      {
        title: "Your goals",
        fields: [
          long("What changes would you like to see as a result of therapy?", { required: true }),
          many("What is important to you in choosing a therapist?", ["Gender", "Shared background or culture", "Faith-based approach", "LGBTQ+ affirming", "A language other than English", "No preference"]),
          one("How often would you like to have sessions?", ["Every week", "Every two weeks", "Not sure yet"]),
          many("Preferred session times", DAYPART),
        ],
      },
      {
        title: "Consent",
        fields: [
          text("Emergency contact name", { required: true, half: true }),
          phone2("Emergency contact phone", { required: true, half: true }),
          text("Emergency contact's relationship to you", { half: true }),
          agree("I have read the practice's privacy notice."),
          agree("I consent to treatment."),
          sign("Signature"),
          date("Date signed", { required: true }),
        ],
      },
    ],
    submit: "Submit intake form",
    end: ["Your intake form has been received", "Your therapist will review it before your first session."],
  }),

  // Fitness
  tpl("fitness.fitness-assessment", "fitness", "Fitness assessment", ["quiz", "lead"], "Assess activity, strength and mobility, score the results and gather training preferences.", {
    cats: "scorecard quiz",
    teams: "teachers sales",
    subs: "personal-training gyms",
    added: ADDED,
    intro: "Answer honestly. Your score shows where to start.",
    resume: true,
    pages: [
      {
        title: "About you",
        fields: [fullName(), email("Email for your results"), phone(), one("Age range", ["Under 25", "25–34", "35–44", "45–54", "55–64", "65 or older"])],
      },
      {
        title: "Activity",
        fields: [
          one("How many days a week are you active for 30 minutes or more?", ["None", "1–2", "3–4", "5 or more"], { required: true, points: [0, 1, 2, 3] }),
          one("How do you feel after climbing two flights of stairs?", ["Out of breath", "Slightly out of breath", "Comfortable"], { required: true, points: [0, 1, 2] }),
          one("How many hours do you sit on a typical day?", ["More than 8", "5–8", "Under 5"], { required: true, points: [0, 1, 2] }),
          one("How would you rate your sleep?", ["Poor", "Fair", "Good"], { required: true, points: [0, 1, 2] }),
        ],
      },
      {
        title: "Strength and mobility",
        fields: [
          one("How many push-ups can you do in a row?", ["None yet", "1–10", "11–25", "More than 25"], { required: true, points: [0, 1, 2, 3] }),
          one("How long can you hold a plank?", ["Under 20 seconds", "20–60 seconds", "Over a minute"], { required: true, points: [0, 1, 2] }),
          one("Can you get up from the floor without using your hands?", ["Not yet", "With some effort", "Easily"], { required: true, points: [0, 1, 2] }),
          one("Can you touch your toes with your legs straight?", ["Not yet", "Almost", "Yes"], { required: true, points: [0, 1, 2] }),
        ],
      },
      {
        title: "Your goals",
        fields: [
          many("What are your goals?", ["Lose weight", "Build muscle", "Increase energy", "Move more easily", "Train for an event", "Build confidence"], { required: true, save: "fitness_goals" }),
          one("What has made it difficult to reach your goals?", ["Limited time", "Motivation", "Not sure where to start", "Injury or pain", "Cost"]),
          one("How would you like to train?", ["One-on-one", "Small group", "Classes", "On my own with a plan"], { save: "training_style" }),
        ],
      },
      {
        title: "Results and scheduling",
        fields: [
          one("How would you like to review your results?", ["By email", "By phone", "In person"]),
          many("Preferred training times", DAYPART, { show: when("How would you like to train?", "any", ["One-on-one", "Small group", "Classes"]) }),
        ],
      },
    ],
    submit: "View results",
    end: {
      title: "Your fitness score",
      text: "",
      score: [
        { min: 13, title: "Strong base", text: "Your results show good overall fitness. A coach can help you set a new goal and reach it." },
        { min: 7, title: "Building up", text: "You have a good start. A plan with a coach can help you make steady gains." },
        { min: 0, title: "Getting started", text: "A coach can build a plan that suits your current fitness level." },
      ],
    },
  }),

  // Accounting
  tpl("accounting.bookkeeping-onboarding", "accounting", "Bookkeeping onboarding", ["intake"], "Collect accounts, software, transaction volume and access details from new bookkeeping clients.", {
    cats: "client-onboarding intake",
    teams: "finance operations",
    added: ADDED,
    copy: true,
    resume: true,
    pages: [
      {
        title: "Your business",
        fields: [
          fullName(),
          email("Email"),
          phone(),
          company("Business name", { required: true }),
          one("Business type", ["Sole proprietor", "LLC", "S corporation", "C corporation", "Partnership", "Nonprofit"], { required: true, save: "entity_type" }),
          text("What products or services does the business provide?"),
          text("Fiscal year end", { placeholder: "December 31" }),
        ],
      },
      {
        title: "Accounts",
        fields: [
          num("Number of business bank accounts", { min: 0, max: 30, half: true }),
          num("Number of business credit cards", { min: 0, max: 30, half: true }),
          many("Other accounts", ["Loans", "Lines of credit", "PayPal", "Stripe", "Square", "Shopify"]),
          yesno("Are personal expenses ever paid from business accounts?"),
          one("How up to date are your books?", ["Up to date", "1–3 months behind", "3–12 months behind", "More than a year behind", "Not yet started"], { required: true, save: "books_status" }),
        ],
      },
      {
        title: "Software and tools",
        fields: [
          one("Accounting software", ["QuickBooks Online", "QuickBooks Desktop", "Xero", "FreshBooks", "Wave", "Spreadsheets", "None"], { other: true }),
          one("Payroll provider", ["Gusto", "ADP", "QuickBooks Payroll", "Paychex", "No payroll"], { other: true }),
          many("How do customers pay you?", ["Bank transfer", "Card payments", "Checks", "Cash", "Online store"]),
          text("Bill payment or expense tools", { placeholder: "Bill.com, Expensify" }),
        ],
      },
      {
        title: "Transaction volume",
        fields: [
          drop("Transactions per month", ["Under 100", "100–300", "300–700", "700–1,500", "Over 1,500"], { required: true, save: "monthly_transactions" }),
          num("Number of employees on payroll", { min: 0, half: true }),
          num("Number of contractors paid", { min: 0, half: true }),
          yesno("Do you collect sales tax?"),
          text("Where do you collect sales tax?", { show: when("Do you collect sales tax?", "is", true) }),
        ],
      },
      {
        title: "Account access",
        fields: [
          one("How would you like to give us access?", ["Invite your team as users", "Schedule a call to connect accounts", "Not sure yet"], { required: true }),
          many("Which documents can you provide?", ["Bank statements", "Credit card statements", "Last year's tax return", "Loan documents", "Payroll reports"]),
          files("Upload documents"),
          one("How often would you like to receive reports?", ["Every month", "Every quarter", "Once a year"]),
          one("Preferred contact method", CONTACT_PREF),
          agree("I give permission to view my business accounts for bookkeeping."),
        ],
      },
    ],
    submit: "Submit onboarding form",
    end: ["Your onboarding form has been received", "Your bookkeeper will contact you to begin work on your books."],
  }),

  // Construction
  tpl("construction.kitchen-remodel-estimate", "construction", "Kitchen remodel estimate", ["request", "lead"], "Give homeowners an estimated price range based on kitchen size, finishes and appliances.", {
    cats: "estimate calculator",
    teams: "sales founders",
    added: ADDED,
    cover: { title: "Kitchen remodel estimate", text: "About 5 minutes. See a price range before we visit.", button: "Start" },
    resume: true,
    pages: [
      {
        title: "Kitchen details",
        fields: [
          num("Kitchen size (square feet)", { required: true, min: 40, max: 1000, key: "sqft", save: "kitchen_sqft" }),
          one("What is the scope of the project?", ["Refresh, such as paint and new hardware", "New cabinets and counters", "Full remodel down to the studs"], { required: true, key: "scope", points: [40, 80, 150], save: "remodel_scope" }),
          one("Home type", ["House", "Condo", "Townhouse"]),
          files("Photos of your kitchen"),
        ],
      },
      {
        title: "Kitchen layout",
        fields: [
          one("Kitchen shape", ["Galley", "L-shaped", "U-shaped", "Open with an island", "Not sure"]),
          one("Would you like to keep the current layout?", ["Keep the current layout", "Small changes", "New layout"], { required: true, key: "layout", points: [0, 2500, 10000] }),
          yesno("Would plumbing or gas lines need to be moved?", { key: "plumbing", points: [3000, 0] }),
          yesno("Would a wall need to be removed or moved?", { key: "wall", points: [6000, 0] }),
          yesno("Would you like to add an island?", { key: "island", points: [4000, 0] }),
        ],
      },
      {
        title: "Cabinets and counters",
        fields: [
          one("Cabinets", ["Keep and refinish", "Stock", "Semi-custom", "Custom"], { required: true, key: "cabinets", points: [3000, 7000, 14000, 25000] }),
          one("Countertops", ["Keep current", "Laminate", "Butcher block", "Granite", "Quartz", "Marble"], { required: true, key: "counters", points: [0, 1500, 2500, 4000, 4500, 6000] }),
          yesno("Would you like a new backsplash?", { key: "backsplash", points: [1500, 0] }),
          one("Flooring", ["Keep current", "Vinyl", "Tile", "Hardwood"], { required: true, key: "floor", points: [0, 5, 12, 14] }),
          yesno("Would you like new appliances?", { key: "will_you_get_new_appliances", required: true }),
        ],
        skip: go("Would you like new appliances?", "is", false, "Timing and budget"),
      },
      {
        title: "Appliances",
        fields: [
          one("Appliance level", ["Standard", "Mid-range", "High-end"], { required: true, key: "appliances", points: [4000, 9000, 20000] }),
          many("Which appliances would you like?", ["Refrigerator", "Range or cooktop", "Wall oven", "Dishwasher", "Microwave", "Range hood", "Wine refrigerator"]),
          one("Who will purchase the appliances?", ["The contractor", "The homeowner"]),
        ],
      },
      {
        title: "Timing and budget",
        fields: [
          one("When would you like to start?", ["Within a month", "In 1–3 months", "In 3–6 months", "Still in the planning stage"], { required: true, save: "timeline" }),
          one("What is your approximate budget?", ["Under $25,000", "$25,000–$50,000", "$50,000–$100,000", "Over $100,000", "Not sure yet"], { save: "budget" }),
          yesno("Will you live at home during the work?"),
          calc(
            "Estimated total",
            "total",
            "{sqft} * {scope} + {layout} + ifempty({plumbing}, 0) + ifempty({wall}, 0) + ifempty({island}, 0) + {cabinets} + {counters} + ifempty({backsplash}, 0) + {sqft} * {floor} + ifempty({appliances}, 0)",
            { visible: false },
          ),
          calc("Estimate, low end", "low", "round({total} * 0.85 / 500) * 500"),
          calc("Estimate, high end", "high", "round({total} * 1.15 / 500) * 500"),
        ],
      },
      {
        title: "Contact",
        fields: [fullName(), email("Email"), phone(), address("Project address", { required: true }), one("Preferred time for a visit", DAYPART)],
      },
    ],
    submit: "Submit estimate request",
    end: { title: "Your estimate request has been received", text: "We will contact you within one business day to arrange an in-home visit and confirm the price." },
  }),

  // Pets
  tpl("pets.adoption-application", "pets", "Pet adoption application", ["application"], "Review adoption applicants based on their home, current pets, experience and references.", {
    cats: "application",
    teams: "operations volunteers",
    also: ["nonprofit"],
    added: ADDED,
    resume: true,
    cover: { title: "Pet adoption application", text: "About 10 minutes. Have two references' phone numbers ready.", button: "Start" },
    pages: [
      {
        title: "About you",
        fields: [
          fullName(),
          email("Email"),
          phone("Phone", { required: true }),
          address("Home address", { required: true }),
          yesno("Are you 18 or older?", { required: true }),
          text("Which pet are you applying for?", { placeholder: "Name or ID from the listing" }),
        ],
      },
      {
        title: "Your home",
        fields: [
          one("Home type", ["House", "Apartment or condo", "Townhouse", "Mobile home", "Other"], { required: true }),
          one("Do you own or rent?", ["Own", "Rent", "Live with family"], { required: true }),
          yesno("Does your landlord allow pets?", { show: when("Do you own or rent?", "is", "Rent") }),
          yesno("Do you have a fenced yard?"),
          num("Number of adults in the home", { min: 1, max: 20, half: true }),
          num("Number of children in the home", { min: 0, max: 20, half: true }),
          yesno("Does anyone in the home have pet allergies?"),
          yesno("Do you currently have other pets?", { key: "do_you_have_other_pets", required: true }),
        ],
        skip: go("Do you currently have other pets?", "is", false, "Experience"),
      },
      {
        title: "Current pets and veterinarian",
        fields: [
          long("Please describe your current pets", { required: true, placeholder: "Type, age, and whether they are spayed or neutered" }),
          yesno("Are your pets up to date on vaccinations?"),
          text("Veterinary clinic"),
          phone2("Veterinary clinic's phone"),
          yesno("May we contact your veterinarian?"),
        ],
      },
      {
        title: "Experience",
        fields: [
          yesno("Have you had a pet before?"),
          long("Where are your previous pets now?", { show: when("Have you had a pet before?", "is", true) }),
          one("How many hours a day would the pet be alone?", ["Under 4", "4–6", "6–8", "Over 8"], { required: true }),
          text("Who will care for the pet when you travel?"),
          long("Why would you like to adopt a pet?", { required: true }),
          yesno("Have you ever had to rehome a pet?", { key: "have_you_ever_given_up" }),
          long("Please describe the circumstances", { show: when("Have you ever had to rehome a pet?", "is", true) }),
        ],
      },
      {
        title: "References",
        fields: [
          text("First reference's name", { required: true, half: true }),
          phone2("First reference's phone", { required: true, half: true }),
          text("Second reference's name", { half: true }),
          phone2("Second reference's phone", { half: true }),
        ],
      },
      {
        title: "Review and sign",
        fields: [
          yesno("Would you agree to a home visit?"),
          agree("The information I have provided is true."),
          agree("I understand the shelter makes the final decision."),
          sign("Signature"),
        ],
      },
    ],
    submit: "Submit application",
    end: ["Your application has been received", "We will call your references and contact you about next steps."],
  }),

  // Any business
  tpl("general.franchise-inquiry", "general", "Franchise inquiry", ["lead", "application"], "Collect the preferred market, available capital and experience of prospective franchisees.", {
    cats: "qualify partner lead-generation",
    teams: "sales founders",
    added: ADDED,
    resume: true,
    pages: [
      {
        title: "Preferred market",
        fields: [
          text("Where would you like to open a franchise?", { required: true, placeholder: "City, state or region", save: "target_market" }),
          num("How many locations are you considering?", { min: 1, max: 50 }),
          yesno("Do you have a site in mind?"),
          text("Site address or area", { show: when("Do you have a site in mind?", "is", true) }),
        ],
      },
      {
        title: "Financial information",
        fields: [
          one("Funds available to invest", ["Under $50,000", "$50,000–$100,000", "$100,000–$250,000", "$250,000–$500,000", "Over $500,000"], { key: "cash_you_can_invest", required: true, save: "liquid_capital" }),
          one("Approximate net worth", ["Under $250,000", "$250,000–$500,000", "$500,000–$1 million", "Over $1 million"]),
          many("How do you plan to finance the franchise?", ["Savings", "Bank loan", "Retirement funds", "Partners or investors", "Home equity", "Not sure yet"]),
          yesno("Will you have a business partner?"),
        ],
        jumps: [go("Funds available to invest", "is", "Under $50,000", "About you")],
      },
      {
        title: "Experience",
        fields: [
          yesno("Have you owned a business before?"),
          long("Please describe your business ownership experience", { show: when("Have you owned a business before?", "is", true) }),
          yesno("Have you owned a franchise before?"),
          one("Years of management experience", ["None", "Under 2", "2–5", "More than 5"]),
          text("Current occupation"),
          one("What level of involvement do you plan to have?", ["Full time", "Part time", "Investor with a manager"], { required: true }),
        ],
      },
      {
        title: "Timing",
        fields: [
          one("When would you like to open?", ["Within 6 months", "In 6–12 months", "In 1–2 years", "Still exploring options"], { required: true, save: "timeline" }),
          one("What stage of your search are you in?", ["Just starting", "Comparing a few brands", "Ready to discuss next steps"]),
          long("Questions for our team"),
          one("Preferred contact method", CONTACT_PREF),
        ],
      },
      {
        title: "About you",
        fields: [fullName(), email("Email"), phone(), one("How did you hear about us?", HEARD)],
      },
    ],
    submit: "Submit inquiry",
    end: { title: "Thank you for your interest", text: "We read every inquiry. Our franchise team will contact you within one business day." },
  }),
  tpl("general.in-depth-feedback", "general", "In-depth customer feedback", ["feedback", "survey"], "Measure customer loyalty with an NPS survey and follow-up questions suited to each score.", {
    cats: "feedback nps survey",
    teams: "success product",
    added: ADDED,
    cover: { title: "Tell us how we're doing", text: "About 4 minutes. We read every answer.", button: "Start" },
    resume: true,
    pages: [
      {
        title: "Overall rating",
        fields: [
          nps("How likely are you to recommend us to a friend or colleague?", { required: true, key: "score", minLabel: "Not likely", maxLabel: "Very likely", save: "nps" }),
          long("What is the main reason for your score?"),
          one("How long have you been a customer?", ["Under 3 months", "3–12 months", "1–3 years", "Over 3 years"]),
        ],
        jumps: [go("score", "lte", 8, "Areas for improvement")],
      },
      {
        title: "Strengths",
        fields: [
          many("What do you like most?", ["Ease of use", "Quality", "Price", "Customer service", "Speed", "Reliability"], { other: true }),
          long("How would you describe us to a friend?"),
          yesno("May we publish your comments as a review?"),
        ],
        skip: go("score", "gte", 9, "Product"),
      },
      {
        title: "Areas for improvement",
        fields: [
          many("Which areas did not meet your expectations?", ["Ease of use", "Quality", "Price", "Customer service", "Speed", "Reliability"], { other: true }),
          long("What should we improve first?"),
          long("What would it take to earn a score of 10?"),
          one("How likely are you to continue using our products or services?", ["Very likely", "Somewhat likely", "Not sure", "Unlikely"]),
        ],
      },
      {
        title: "Product",
        fields: [
          matrix("How would you rate us in each area?", ["Quality", "Ease of use", "Value for money", "Speed"], ["Poor", "Fair", "Good", "Great"]),
          one("How often do you use our products or services?", ["Every day", "Every week", "Every month", "Less often"]),
          long("What else would you like us to offer?"),
        ],
      },
      {
        title: "Support",
        fields: [
          yesno("Have you contacted our support team in the last 6 months?"),
          stars("How would you rate the support you received?", { show: when("Have you contacted our support team in the last 6 months?", "is", true) }),
          one("Was your issue resolved?", ["Yes, on the first contact", "Yes, after several contacts", "No"], { show: when("Have you contacted our support team in the last 6 months?", "is", true) }),
          long("How could we improve our support?", { show: when("Have you contacted our support team in the last 6 months?", "is", true) }),
        ],
      },
      {
        title: "Additional comments",
        fields: [
          long("Is there anything else you would like to share with us?"),
          yesno("May we follow up with you?"),
          email("Email", { required: false, show: when("May we follow up with you?", "is", true) }),
        ],
      },
    ],
    submit: "Submit feedback",
    end: ["Thank you for your feedback", "Your responses will be sent directly to the team that can act on them."],
  }),

  // Hospitality
  tpl("hospitality.trip-planner", "hospitality", "Trip planner", ["lead", "request"], "Collect travelers, dates, budget and preferences so a planner can design a trip.", {
    cats: "quote consultation lead-generation",
    teams: "sales",
    subs: "tours",
    added: ADDED,
    resume: true,
    pages: [
      {
        title: "Travelers",
        fields: [
          num("Number of adults", { required: true, min: 1, max: 30, half: true }),
          num("Number of children", { key: "children", min: 0, max: 20, half: true }),
          text("Ages of children", { show: when("Number of children", "gte", 1) }),
          one("What is the occasion?", ["Vacation", "Honeymoon", "Anniversary", "Family trip", "Birthday", "Business", "Other"]),
        ],
      },
      {
        title: "Destination and dates",
        fields: [
          text("Where would you like to go?", { required: true, placeholder: "Country, city or region", save: "destination" }),
          yesno("Have you confirmed your travel dates?", { key: "are_your_dates_set" }),
          range("Travel dates", { show: when("Have you confirmed your travel dates?", "is", true) }),
          one("When would you like to go?", ["In the next 3 months", "In 3–6 months", "In 6–12 months", "Not sure"], { show: when("Have you confirmed your travel dates?", "is", false) }),
          num("Number of nights", { min: 1, max: 90 }),
          text("Departure city or airport", { placeholder: "City or airport" }),
        ],
      },
      {
        title: "Budget",
        fields: [
          one("Approximate budget per person", ["Under $1,000", "$1,000–$2,500", "$2,500–$5,000", "$5,000–$10,000", "Over $10,000"], { required: true, save: "trip_budget" }),
          one("Does your budget include flights?", ["Yes", "No", "Not sure"]),
          one("Travel style", ["Budget-friendly", "Mid-range", "Luxury"]),
        ],
      },
      {
        title: "Stays and activities",
        fields: [
          many("What type of accommodation do you prefer?", ["Hotel", "Resort", "Vacation rental", "Small inn", "Cruise", "No preference"]),
          many("What do you enjoy?", ["Beaches", "Food and wine", "History and culture", "Hiking and outdoors", "Cities and shopping", "Wildlife", "Spa and rest", "Nightlife"]),
          one("Preferred pace", ["Slow and relaxed", "Balanced", "Full schedule of activities"]),
          long("Places or experiences on your wish list"),
        ],
      },
      {
        title: "Additional services",
        fields: [
          many("Would you like help with any of these services?", ["Flights", "Airport transfers", "Car rental", "Travel insurance", "Tours and tickets", "Restaurant bookings"]),
          long("Are there any needs we should take into account?", { placeholder: "Dietary, mobility, room or passport needs" }),
          fullName(),
          email("Email"),
          phone(),
          one("Preferred contact method", CONTACT_PREF),
          one("How did you hear about us?", HEARD),
        ],
      },
    ],
    submit: "Submit trip request",
    end: { title: "Your trip request has been received", text: "A planner will contact you within one business day to discuss your trip." },
  }),
];
