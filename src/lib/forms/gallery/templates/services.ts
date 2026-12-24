// Agencies, consulting, legal, accounting.
import { fullName, email, phone, company, website, jobTitle, address, text, long, num, money, one, many, drop, yesno, agree, matrix, stars, nps, scale, date, file, files, sign, products, rows, DAYS, times, between, when, TIMELINE, BUDGET, HEARD, CONTACT_PREF, go, tpl, statement } from "./build.ts";
import { calc } from "./calcKit.ts";

const SERVICES = ["Brand and design", "Website", "SEO", "Paid ads", "Content", "Social media", "Email marketing", "Strategy"];

export const AGENCY = [
  tpl("agency.project-inquiry", "agency", "Project inquiry", ["lead", "request"], "Collect the services, budget and goals of a new project before the first call.", {
    featured: true,
    fields: [
      many("Which services do you need?", SERVICES, { required: true, save: "services" }),
      one("Budget", BUDGET, { required: true, save: "budget" }),
      date("Preferred start date"),
      long("Project goals", { key: "goals_for_the_project", required: true }),
      one("How did you hear about us?", HEARD),
      fullName(),
      email(),
      company(undefined, { required: true, half: true }),
      website(undefined, { half: true }),
    ],
    submit: "Submit inquiry",
    end: { title: "Your project inquiry has been received", text: "We will contact you within one business day to arrange a 20-minute introductory call." },
  }),
  tpl("agency.client-intake", "agency", "Client intake", ["intake"], "Collect the business, brand, goal and access details needed to begin work with a new client.", {
    featured: true,
    version: 2,
    cover: { title: "Welcome", text: "This form takes about 10 minutes. Please have your logo and brand files available.", button: "Start" },
    copy: true,
    resume: true,
    pages: [
      {
        title: "Business information",
        fields: [
          fullName("Main contact"),
          email(),
          phone(),
          company("Brand name", { required: true }),
          website(undefined, { required: true }),
          long("Briefly describe your products or services", { required: true }),
        ],
      },
      {
        title: "Target audience",
        fields: [
          long("Who is your ideal customer?", { required: true }),
          many("How do customers currently find you?", ["Search engines", "Social media", "Referrals", "Advertising", "Events", "Partners"]),
          text("Your top three competitors"),
          long("What sets your business apart?"),
        ],
      },
      {
        title: "Brand",
        fields: [
          yesno("Do you have brand guidelines?"),
          files("Brand assets (logo, guidelines)", { show: when("Do you have brand guidelines?", "is", true) }),
          many("How would you describe your brand voice?", ["Friendly", "Expert", "Playful", "Bold", "Calm", "Premium"]),
          text("Which brands do you admire?"),
          long("Words, colors or styles to avoid"),
        ],
      },
      {
        title: "Goals and budget",
        fields: [
          many("Goals for the next 6 months", ["More leads", "More sales", "Brand awareness", "New product or service launch", "Entry into a new market"], { required: true }),
          many("Which services do you need from us?", SERVICES, { required: true, save: "services" }),
          text("How will you measure success?"),
          one("Budget", BUDGET, { save: "budget" }),
          date("Key launch date or deadline"),
        ],
      },
      {
        title: "Access and materials",
        fields: [
          many("Which tools will we need access to?", ["Website", "Analytics", "Search Console", "Ad accounts", "Social accounts", "Email platform", "CRM"]),
          one("How will you share access?", ["User invitations for your team", "Password manager", "Arrange during the kickoff call"], { show: when("Which tools will we need access to?", "answered") }),
          files("Photos, videos and past work"),
          long("What has and has not worked in past campaigns?"),
        ],
      },
      {
        title: "Kickoff",
        fields: [
          text("Who should attend the kickoff call?"),
          one("Preferred method for day-to-day communication", ["Email", "Slack", "Phone", "Video calls"]),
          one("How often would you like progress updates?", ["Weekly", "Every two weeks", "Monthly"]),
          long("Is there anything else we should know before we begin?"),
        ],
      },
    ],
    submit: "Submit intake form",
    end: { title: "Your intake form has been received", text: "We will contact you within one business day to schedule your kickoff call." },
  }),
  tpl("agency.creative-brief", "agency", "Creative brief", ["intake", "request"], "Collect the audience, message, deliverables and deadline for a creative project.", {
    featured: true,
    fields: [
      email("Email"),
      text("Project name", { required: true }),
      long("Who is the target audience?", { key: "who_is_it_for", required: true }),
      long("Key message", { required: true }),
      many("Deliverables", ["Social posts", "Video", "Landing page", "Ads", "Print", "Email", "Other"], { required: true }),
      date("Deadline", { required: true }),
      long("Examples of work you like", { key: "examples_you_like" }),
      files("Reference files"),
    ],
    submit: "Submit brief",
    end: ["Your brief has been received", "We will confirm scope and timing within one business day."],
  }),
  tpl("agency.seo-audit", "agency", "SEO audit request", ["lead", "request"], "Let prospective clients request a free SEO audit of their website.", {
    fields: [website("Your website", { required: true }), text("Priority keywords"), text("Main competitors"), email(), fullName("Name", { required: false })],
    submit: "Request audit",
    end: ["Your audit is being prepared", "We will email it to you within three business days."],
  }),
  tpl("agency.website-brief", "agency", "Website project brief", ["intake", "request"], "Collect the features, budget and launch date for a new website or redesign.", {
    fields: [
      company(),
      website("Current website"),
      num("Estimated number of pages", { key: "how_many_pages", min: 1 }),
      many("Required features", ["Blog", "Online store", "Booking", "Member area", "Multiple languages", "Forms", "Search"]),
      long("Which websites do you like, and why?"),
      one("Budget", BUDGET, { save: "budget" }),
      date("Preferred launch date"),
      fullName(),
      email(),
    ],
    submit: "Submit brief",
    end: { title: "Your project brief has been received", text: "We will contact you within one business day to review it together." },
  }),
  tpl("agency.client-checkin", "agency", "Monthly client check-in", ["feedback", "survey"], "Learn each month how satisfied clients are and what they would like to change.", {
    fields: [email("Email"), scale("How satisfied are you with our work this month?", "Not satisfied", "Very satisfied", { required: true }), long("What is working well?", { key: "whats_working" }), long("What would you like us to change?"), text("Top priority for next month")],
    submit: "Submit check-in",
    end: ["Thank you for your feedback", "We will discuss your comments on our next call."],
  }),
  tpl("agency.content-approval", "agency", "Content approval", ["request"], "Collect a clear approval or change request for a piece of content.", {
    fields: [email("Email"), text("Which piece of content are you reviewing?", { required: true }), one("Decision", ["Approved", "Approved with minor changes", "Changes required"], { required: true }), long("Comments or requested changes", { show: when("Decision", "not", "Approved") })],
    submit: "Submit decision",
    end: ["Your decision has been received", "We will proceed based on your decision."],
  }),
  tpl("agency.freelancer-application", "agency", "Freelancer application", ["application"], "Collect skills, rates and availability from freelancers.", {
    fields: [
      fullName(),
      email("Email"),
      many("Skills", ["Design", "Copywriting", "Development", "Video", "Ads", "SEO", "Strategy"], { required: true }),
      website("Portfolio website", { required: true, map: undefined, key: "portfolio" }),
      num("Hourly rate (USD)", { min: 0 }),
      one("Availability", ["Full time", "Part time", "Per project"], { required: true }),
    ],
    submit: "Submit application",
    end: ["Your application has been received", "We will contact you when a suitable project becomes available."],
  }),
  tpl("agency.marketing-audit", "agency", "Free marketing audit", ["lead"], "Collect advertising spend, channels and goals from businesses requesting an audit.", {
    fields: [
      website(undefined, { required: true }),
      one("Monthly ad spend", ["None", "Under $5,000", "$5,000–$25,000", "$25,000–$100,000", "Over $100,000"], { required: true, save: "ad_spend" }),
      many("Marketing channels you use", ["Google Ads", "Meta", "LinkedIn", "SEO", "Email", "Events"]),
      one("Main goal", ["More leads", "Lower cost per lead", "More sales", "Brand awareness"], { required: true }),
      fullName(),
      email(),
    ],
    submit: "Request free audit",
    end: { title: "Your audit request has been received", text: "We will contact you within one business day to arrange a time to review it together." },
  }),
];

export const CONSULTING = [
  tpl("consulting.consultation", "consulting", "Consultation request", ["lead", "booking"], "Let clients describe their challenge and share when they are available to meet.", {
    featured: true,
    fields: [
    long("What challenge would you like to discuss?", { required: true, key: "challenge" }),
    times("When are you available for a consultation?", DAYS, ["9 am", "11 am", "1 pm", "3 pm", "5 pm"], { required: true, key: "talk_times" }),
    fullName(), email(), company(), jobTitle(),
  ],
    submit: "Request consultation",
    end: { title: "Your consultation request has been received", text: "We will contact you within one business day to schedule your consultation." },
  }),
  tpl("consulting.discovery", "consulting", "Discovery questionnaire", ["intake"], "Learn about a client's situation, goals and decision process before the first meeting.", {
    featured: true,
    pages: [
      { title: "Current situation", fields: [fullName(), email(), company(undefined, { required: true }), long("Please describe your current situation", { required: true })] },
      { title: "Goals", fields: [long("What does success look like in 12 months?", { required: true }), long("What obstacles are you facing?"), one("Budget", BUDGET, { save: "budget" })] },
      { title: "Decision process", fields: [text("Who else is involved in the decision?"), one("When do you expect to make a decision?", TIMELINE, { save: "timeline" })] },
    ],
    submit: "Submit questionnaire",
    end: { title: "Your questionnaire has been received", text: "We will contact you within one business day to schedule your discovery call." },
  }),
  tpl("consulting.proposal-request", "consulting", "Proposal request", ["request"], "Collect the scope of work, budget and decision date needed to prepare a proposal.", {
    parts: [
      ["The work",
        rows("What should the proposal cover?", ["Work item", "Intended outcome", "Due date:date"], "Add a work item", { required: true }), files("RFP or brief"),
      ],
      ["Budget and dates", between("Budget ($ thousands)", 5, 250, { step: 5 }), date("Expected decision date")],
      ["Your information", fullName(), email(), company("Company", { required: true })],
    ],
    submit: "Request proposal",
    end: ["Your proposal request has been received", "We will reply with a proposal or questions within three business days."],
  }),
  tpl("consulting.engagement-feedback", "consulting", "Engagement feedback", ["feedback", "survey"], "Collect ratings, results and a possible testimonial at the end of an engagement.", {
    fields: [
      email("Email"),
      stars("Overall rating", { required: true }),
      matrix("How would you rate our performance?", ["Communication", "Quality of work", "Timeliness", "Value for money"], ["Poor", "Fair", "Good", "Excellent"], { key: "how_did_we_do" }),
      nps("How likely are you to recommend us?"),
      long("What results have you seen?", { key: "what_results_did_you_see" }),
      yesno("May we quote your comments?"),
    ],
    submit: "Submit feedback",
    end: ["Thank you for your feedback", "It was a pleasure to work with you."],
  }),
  tpl("consulting.workshop-registration", "consulting", "Workshop registration", ["registration"], "Let teams reserve workshop seats, note dietary needs and see the total cost.", {
    parts: [
      ["Your seats",
        products("Workshop seats", { "Morning session": 95, "Afternoon session": 95, "Full day with lunch": 170 }, { required: true, key: "seats" }),
        many("Dietary requirements for lunch", ["Vegetarian", "Vegan", "Gluten free", "Halal", "Nut free"]), calc("Total cost of seats", "total", "ifempty({seats}, 0)"),
      ],
      ["Your details", text("Names of attendees"), fullName(), email(), company()],
    ],
    submit: "Register", end: ["Your registration has been received", "We will send the details one week before the workshop."],
  }),
  tpl("consulting.speaker-request", "consulting", "Speaker request", ["request"], "Collect event details and topics from organizers requesting a speaker.", {
    fields: [text("Event name", { required: true }), date("Event date", { required: true }), num("Expected audience size", { min: 1 }), text("Requested topic", { key: "topic" }), one("Format", ["Keynote", "Panel", "Workshop", "Podcast or interview"]), text("Budget"), fullName(), email()],
    submit: "Submit request",
    end: ["Your speaker request has been received", "We will reply about availability within two business days."],
  }),
];

const PRACTICE = ["Family", "Personal injury", "Business", "Employment", "Real estate", "Estate planning", "Immigration", "Criminal defense", "Other"];

export const LEGAL = [
  tpl("legal.case-evaluation", "legal", "Case evaluation", ["intake", "lead"], "Collect the key facts of a potential case before a free case review.", {
    featured: true,
    version: 2,
    resume: true,
    pages: [
      {
        title: "Your case",
        fields: [
          text("City and state"),
          drop("Type of case", PRACTICE, { required: true, save: "practice_area" }),
        ],
        jumps: [
          go("Type of case", "is", "Family", "Family matter"),
          go("Type of case", "any", ["Business", "Employment"], "Employment or business matter"),
          go("Type of case", "any", ["Real estate", "Estate planning", "Immigration", "Criminal defense", "Other"], "Timeline and consent"),
        ],
      },
      {
        title: "Injury details",
        fields: [
          one("How did the injury occur?", ["Car or truck accident", "Slip or fall accident", "Workplace injury", "Medical care", "Dog bite", "Other"], { required: true }),
          yesno("Did you receive medical treatment?"),
          yesno("Was a police or incident report filed?"),
          yesno("Have you spoken with an insurance company?"),
        ],
        skip: go("Type of case", "is", "Personal injury", "Timeline and consent"),
      },
      {
        title: "Family matter",
        fields: [
          one("What does the family matter concern?", ["Divorce or separation", "Child custody", "Child support", "Adoption", "Protective order", "Other"], { required: true }),
          yesno("Are there children under 18?"),
          yesno("Has a court case been filed?", { key: "has_anyone_filed_in_court" }),
          date("Next court date", { show: when("Has a court case been filed?", "is", true) }),
        ],
        skip: go("Type of case", "is", "Family", "Timeline and consent"),
      },
      {
        title: "Employment or business matter",
        fields: [
          one("What does the employment matter concern?", ["Unpaid wages", "Termination of employment", "Discrimination or harassment", "Other"], { show: when("Type of case", "is", "Employment") }),
          yesno("Are you currently employed there?", { show: when("Type of case", "is", "Employment") }),
          one("What does the business matter concern?", ["Contract", "Business formation", "Partner dispute", "Debt collection", "Other"], { show: when("Type of case", "is", "Business") }),
          text("Employer or company name"),
          yesno("Is there a written contract or agreement?"),
        ],
      },
      {
        title: "Timeline and consent",
        fields: [
          long("Please describe what happened", { required: true }),
          date("When did this occur?"),
          text("Other people or companies involved"),
          yesno("Is there an upcoming deadline or court date?"),
          yesno("Have you consulted another attorney about this matter?"),
          files("Supporting documents"),
        ],
      },
      {
        title: "Contact information",
        fields: [fullName(), email("Email"), phone(), one("Preferred contact method", CONTACT_PREF), agree("I understand this form does not create an attorney-client relationship.")],
      },
    ],
    submit: "Request free review",
    end: { title: "Your case details have been received", text: "An attorney will review them and contact you within one business day." },
  }),
  tpl("legal.new-client-intake", "legal", "New client intake", ["intake"], "Collect a new client's contact details and the facts of their matter.", {
    pages: [
      { title: "Your details", fields: [fullName(), email("Email"), phone("Phone", { required: true }), address()] },
      { title: "Matter details", fields: [drop("Matter type", PRACTICE, { required: true, save: "practice_area" }), text("Other parties involved"), long("Summary of the matter", { required: true }), files("Supporting documents")] },
    ],
    submit: "Submit intake form",
    end: ["Your intake form has been received", "We will contact you to schedule your first meeting."],
  }),
  tpl("legal.conflict-check", "legal", "Conflict check", ["intake"], "Collect the names needed to check for conflicts before accepting a matter.", {
    internal: true,
    fields: [text("Prospective client", { required: true }), long("Other parties", { required: true }), text("Related companies"), text("Opposing counsel"), email("Your email", { required: false, map: undefined, key: "submitter" })],
    submit: "Request conflict check",
    end: ["Your request has been received", "The conflicts team will reply by email."],
  }),
  tpl("legal.consultation-booking", "legal", "Consultation booking", ["booking"], "Let prospective clients share their availability and a brief summary of their matter.", {
    parts: [
      ["Your times",
        statement("The first call is 30 minutes and free of charge. It does not create an attorney-client relationship, so please do not send confidential documents yet."),
        times("When are you available to speak with an attorney?", DAYS, ["9 am", "Noon", "3 pm", "5 pm"], { required: true }),
      ],
      ["Your matter",
        drop("Practice area", ["Family", "Business", "Property", "Employment", "Wills and estates", "Other"], { required: true }),
        text("Other parties involved", { help: "We use this to confirm that we do not already represent them." }), long("Brief summary of your matter", { required: true }),
      ],
      ["Your details", fullName(), email("Email"), phone()],
    ],
    submit: "Request consultation", end: { title: "Your consultation request has been received", text: "We will contact you within one business day to schedule your consultation." },
  }),
  tpl("legal.document-request", "legal", "Document request", ["request"], "Let clients upload the documents you need for their matter.", {
    fields: [text("Matter or case number", { required: true }), drop("Document type", ["Identification", "Contract", "Financial records", "Correspondence", "Court papers", "Other"], { required: true }), files("Upload your documents", { key: "upload", required: true }), long("Additional notes"), fullName(), email("Email")],
    submit: "Submit documents",
    end: ["Your documents have been received", "We will confirm once we have reviewed them."],
  }),
];

export const ACCOUNTING = [
  tpl("accounting.tax-intake", "accounting", "Tax preparation intake", ["intake"], "Collect the personal, income and deduction details needed to prepare a tax return.", {
    featured: true,
    version: 2,
    cover: { title: "Tax preparation intake", text: "This form takes about 10 minutes. Please have your tax forms and last year's return available.", button: "Start" },
    resume: true,
    copy: true,
    pages: [
      {
        title: "Personal information",
        fields: [
          fullName(),
          email("Email"),
          phone(),
          address(),
          one("Filing status", ["Single", "Married filing jointly", "Married filing separately", "Head of household", "Not sure"], { required: true }),
          text("Spouse's name", { show: when("Filing status", "any", ["Married filing jointly", "Married filing separately"]) }),
          yesno("Do you have dependents?", { required: true }),
        ],
        skip: go("Do you have dependents?", "is", false, "Income"),
      },
      {
        title: "Dependents",
        fields: [
          num("Number of dependents", { min: 1, required: true }),
          long("Names, birth dates and relationship of each dependent", { required: true }),
          yesno("Did you pay for child care this year?", { key: "did_you_pay_for_child" }),
          money("Total child care expenses this year", { show: when("Did you pay for child care this year?", "is", true) }),
        ],
      },
      {
        title: "Income",
        fields: [
          many("Sources of income this year", ["Wages (W-2)", "Self-employment or business", "Rental income", "Investment income", "Retirement income", "Unemployment benefits", "Other"], { key: "income_this_year", required: true }),
          yesno("Did you sell any stocks, cryptocurrency or property?"),
          yesno("Did you have any major life changes this year?", { key: "any_big_changes_this_year" }),
          long("Please describe the changes", { show: when("Did you have any major life changes this year?", "is", true), placeholder: "Relocation, new employment, marriage, birth of a child" }),
        ],
      },
      {
        title: "Deductions",
        fields: [
          many("Which of these expenses did you pay this year?", ["Mortgage interest", "Property taxes", "Student loan interest", "Medical expenses", "Charitable gifts", "Education costs", "None of these"], { key: "did_you_pay_any_of" }),
          money("Total charitable gifts", { show: when("Which of these expenses did you pay this year?", "is", "Charitable gifts") }),
          yesno("Did you contribute to a retirement account or HSA?"),
          long("Other expenses to consider"),
        ],
        skip: go("Sources of income this year", "not", "Self-employment or business", "Documents"),
      },
      {
        title: "Business income",
        fields: [
          text("Business name or type", { required: true }),
          money("Business income this year"),
          money("Business expenses this year"),
          yesno("Do you use part of your home for business?"),
          yesno("Did you purchase equipment or a vehicle for the business?"),
          yesno("Did you make estimated tax payments?"),
        ],
      },
      {
        title: "Documents",
        fields: [
          files("Tax forms (W-2, 1099 and others)", { required: true }),
          file("Last year's tax return"),
          files("Receipts and statements"),
          long("Do you have any questions for us?"),
        ],
      },
      {
        title: "Review and sign",
        fields: [
          one("How would you like to review your return with us?", ["Email", "Phone call", "In person"]),
          agree("This information is true and complete to the best of my knowledge."),
          sign("Signature"),
        ],
      },
    ],
    submit: "Submit tax information",
    end: ["Your tax information has been received", "We will contact you if anything is missing."],
  }),
  tpl("accounting.bookkeeping-quote", "accounting", "Bookkeeping quote", ["request", "lead"], "Collect the business details needed to quote monthly bookkeeping services.", {
    fields: [
      company("Business name", { required: true }),
      drop("Business type", ["Services", "Retail", "Ecommerce", "Restaurant", "Construction", "Nonprofit", "Other"], { required: true }),
      one("Average transactions per month", ["Under 100", "100–300", "300–1,000", "Over 1,000"], { key: "transactions_per_month", required: true }),
      num("Number of bank and card accounts", { min: 0 }),
      drop("Accounting software", ["QuickBooks", "Xero", "FreshBooks", "Spreadsheets", "None"]),
      fullName(),
      email(),
    ],
    submit: "Request quote",
    end: { title: "Your quote request has been received", text: "We will contact you within one business day for a 15-minute call and send your quote." },
  }),
  tpl("accounting.new-business", "accounting", "New business setup", ["intake", "lead"], "Collect the details needed to help founders choose and form a business entity.", {
    fields: [one("Entity type", ["LLC", "S corp", "C corp", "Sole proprietor", "Not sure"], { required: true }), text("State"), num("Number of owners", { min: 1 }), date("Planned start date"), fullName(), email()],
    submit: "Submit request",
    end: { title: "Your request has been received", text: "We will contact you within one business day to discuss the setup." },
  }),
  tpl("accounting.year-end", "accounting", "Year-end checklist", ["intake"], "Collect the documents and business changes needed for year-end accounting.", {
    fields: [email("Email"), company("Business name"), files("Statements and receipts", { required: true }), many("Changes this year", ["New hires", "New equipment", "New location", "Loans", "None"]), long("Questions for our team", { key: "questions" })],
    submit: "Submit checklist",
    end: ["Your checklist has been received", "We will begin your year-end work this week."],
  }),
];

