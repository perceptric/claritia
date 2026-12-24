// Education and training, ecommerce and retail, manufacturing, logistics, automotive.
import { fullName, email, phone, company, website, jobTitle, address, text, long, num, money, url, email2, phone2, one, many, drop, rank, yesno, agree, matrix, stars, scale, date, range, file, files, sign, table, rows, WEEK, times, slider, when, TIMELINE, HEARD, go, tpl } from "./build.ts";

export const EDUCATION = [
  tpl("education.course-inquiry", "education", "Course inquiry", ["lead"], "Collect prospective students' program interests, study hours and priorities.", {
    featured: true,
    parts: [
      ["The course",
        drop("Program of interest", ["Business", "Design", "Data", "Health", "Languages"], { required: true }),
        slider("Hours available to study per week", 1, 40, { required: true, unit: "hours" }),
        rank("What matters most to you in a course?", ["Price", "Evening classes", "Certificate", "Career support"]),
      ],
      ["Your information", one("Preferred start date", ["Next term", "Next year", "Not sure"]), fullName(), email("Email"), phone()],
    ],
    submit: "Submit inquiry",
    end: { title: "Your inquiry has been received", text: "We will contact you within one business day to arrange a call with an advisor." },
  }),
  tpl("education.application", "education", "Application", ["application"], "Collect a complete student application with grades, essays, documents and references.", {
    featured: true,
    version: 2,
    cover: { title: "Application", text: "This form takes about 20 minutes. Please have your transcripts and two references available.", button: "Start" },
    resume: true,
    copy: true,
    pages: [
      {
        title: "Student",
        fields: [
          fullName("Student's name"),
          email("Email"),
          phone("Phone", { required: true }),
          date("Date of birth", { required: true }),
          address(),
          text("Program or grade applied for", { required: true }),
          yesno("Is the student under 18?", { required: true }),
        ],
        skip: go("Is the student under 18?", "is", false, "Grades"),
      },
      {
        title: "Family",
        fields: [
          text("Parent or guardian name", { required: true }),
          one("Relationship to the student", ["Parent", "Guardian", "Other"]),
          email2("Parent or guardian email", { required: true }),
          phone2("Parent or guardian phone"),
          yesno("Is there a second parent or guardian?"),
          text("Second parent or guardian name", { show: when("Is there a second parent or guardian?", "is", true) }),
          email2("Second parent or guardian email", { show: when("Is there a second parent or guardian?", "is", true) }),
        ],
      },
      {
        title: "Grades",
        fields: [
          text("Most recent school", { required: true }),
          text("Graduation year"),
          text("Grade average or GPA"),
          files("Transcripts", { required: true }),
          files("Test scores"),
        ],
      },
      {
        title: "Activities",
        fields: [
          many("Activities", ["Sports", "Music or arts", "Clubs", "Volunteering", "Employment", "Other"]),
          long("Please describe the activity that matters most to you"),
          text("Awards or honors"),
          num("Hours spent on activities per week", { min: 0 }),
        ],
      },
      {
        title: "Essay",
        fields: [
          long("Why would you like to join this program?", { required: true }),
          long("Please describe a challenge you faced and what you learned"),
          file("Writing sample"),
        ],
      },
      {
        title: "References",
        fields: [
          text("Reference name", { required: true }),
          email2("Reference email", { required: true }),
          text("Reference's relationship to you"),
          text("Second reference name"),
          email2("Second reference email"),
        ],
      },
      {
        title: "Confirmation",
        fields: [one("How did you hear about us?", HEARD), agree("All information in this application is true."), sign("Signature")],
      },
    ],
    submit: "Submit application",
    end: ["Your application has been received", "We will email you about the next steps."],
  }),
  tpl("education.course-feedback", "education", "Course feedback", ["feedback", "survey"], "Collect students' feedback on course content, pace and teaching.", {
    fields: [text("Course name", { required: true }), stars("Overall rating", { required: true }), scale("The instructor explained things clearly", "Disagree", "Agree"), one("How was the pace of the course?", ["Too slow", "About right", "Too fast"]), long("What was the most useful part of the course?", { key: "what_was_most_useful" }), long("What could we improve?")],
    submit: "Submit feedback",
    end: ["Thank you for your feedback", "Your comments help us improve future courses."],
  }),
  tpl("education.tutoring", "education", "Tutoring request", ["request", "booking"], "Collect the subject, grade level, goals and weekly availability for tutoring.", {
    fields: [
    drop("Subject", ["Math", "Reading and writing", "Science", "Languages", "Test preparation", "Other"], { required: true, half: true }),
    drop("Grade level", ["Elementary", "Middle school", "High school", "College", "Adult"], { required: true, half: true }),
    times("Weekly availability", WEEK, ["Morning", "After school", "Evening"], { required: true, key: "weekly_times" }),
    long("Learning goals", { key: "goals" }), fullName("Parent or student name"), email("Email"), phone(),
  ],
    submit: "Request tutor",
    end: { title: "Your tutoring request has been received", text: "We will contact you within one business day to schedule a free first session." },
  }),
  tpl("education.corporate-training", "education", "Corporate training request", ["request", "lead"], "Collect participant numbers, hours, topics and dates for a company training request.", {
    parts: [
      ["Your teams",
        table("How many participants and training hours does each team need?", ["Managers", "Sales", "Support", "New hires"], ["Participants", "Hours per person"], { required: true }),
        many("Topics to cover", ["Leadership", "Communication", "Software", "Safety", "Sales skills"], { required: true }),
      ],
      ["Dates", range("Preferred dates"), one("Preferred training location", ["At our company's office", "At the training provider's office", "Online"])],
      ["Your information", fullName(), email(), company("Company", { required: true })],
    ],
    submit: "Request quote",
    end: { title: "Your training request has been received", text: "We will contact you within one business day to arrange a call to plan the training." },
  }),
  tpl("education.scholarship", "education", "Scholarship application", ["application"], "Collect applicants' academic records, financial need, essays and references.", {
    version: 2,
    cover: { title: "Scholarship application", text: "This form takes about 15 minutes. Please have your transcript and a reference available.", button: "Start" },
    resume: true,
    copy: true,
    pages: [
      { title: "Personal information", fields: [fullName(), email("Email"), phone(), date("Date of birth"), address()] },
      {
        title: "Education",
        fields: [
          text("School and program", { required: true }),
          one("Current year of study", ["Final year of high school", "First year", "Second year", "Third year", "Fourth year", "Graduate school"], { required: true }),
          text("Grade average or GPA"),
          text("Expected graduation year"),
          file("Transcript", { required: true }),
        ],
      },
      {
        title: "Financial need",
        fields: [
          money("Annual household income"),
          num("Number of people in your household", { min: 1 }),
          money("Education costs this year"),
          yesno("Do you receive other financial aid or scholarships?", { key: "do_you_get_other_aid" }),
          money("Amount of other financial aid this year", { show: when("Do you receive other financial aid or scholarships?", "is", true) }),
          long("Is there anything else we should know about your circumstances?"),
        ],
      },
      {
        title: "Essay",
        fields: [long("Please describe your academic and career goals", { required: true }), long("How would this scholarship help you?", { required: true }), files("Supporting documents")],
      },
      {
        title: "References",
        fields: [text("Reference name", { required: true }), email2("Reference email", { required: true }), text("Reference's relationship to you"), file("Letter of recommendation")],
      },
      {
        title: "Certification",
        fields: [
          agree("All information in this application is true."),
          agree("The committee may confirm my enrollment with my school."),
          sign("Signature"),
        ],
      },
    ],
    submit: "Submit application",
    end: ["Your application has been received", "We will announce awards by email."],
  }),
  tpl("education.knowledge-check", "education", "Quiz / knowledge check", ["quiz"], "Test learners' knowledge with a scored quiz and immediate results.", {
    fields: [
      one("Question 1: Which of these is a primary color?", ["Green", "Blue", "Orange", "Purple"], { required: true, points: [0, 1, 0, 0] }),
      one("Question 2: How many days are in a leap year?", ["364", "365", "366", "367"], { required: true, points: [0, 0, 1, 0] }),
      one("Question 3: At what temperature does water boil at sea level?", ["90 °C", "100 °C", "110 °C", "120 °C"], { key: "question_3_water_boils_at", required: true, points: [0, 1, 0, 0] }),
      email("Email for your results", { required: false }),
    ],
    submit: "View results",
    end: {
      title: "Your score",
      text: "",
      score: [
        { min: 3, title: "Perfect score", text: "You answered every question correctly." },
        { min: 2, title: "Good result", text: "You have one question to review." },
        { min: 0, title: "Keep practicing", text: "Please review the lesson and try again." },
      ],
    },
  }),
];

export const ECOMMERCE = [
  tpl("ecommerce.wholesale", "ecommerce", "Wholesale inquiry", ["lead", "application"], "Collect business details from wholesale buyers before sharing your prices.", {
    featured: true,
    fields: [company("Business name", { required: true }), website(), drop("Business type", ["Boutique", "Online store", "Retail chain", "Distributor", "Other"], { required: true }), text("Location", { required: true }), one("Typical order size", ["Under $500", "$500–$2,000", "$2,000–$10,000", "Over $10,000"], { required: true, save: "order_size" }), file("Resale certificate"), fullName(), email()],
    submit: "Submit application",
    end: ["Your application has been received", "We will send our wholesale catalog once your application is approved."],
  }),
  tpl("ecommerce.product-quiz", "ecommerce", "Product quiz", ["quiz", "lead"], "Recommend products to shoppers based on their style, budget and priorities.", {
    fields: [
      one("What is the purpose of your purchase?", ["Personal use", "Gift", "Home use"], { required: true }),
      one("Preferred style", ["Classic", "Bold", "Minimalist", "Playful"], { key: "your_style", required: true, save: "style" }),
      one("Budget", ["Under $50", "$50–$100", "$100–$250", "$250+"], { required: true }),
      many("What matters most to you when shopping?", ["Quality", "Price", "Sustainability", "Fast shipping"], { key: "what_matters_most" }),
      email("Email for your recommendations"),
    ],
    submit: "View recommendations",
    end: ["Your recommendations are on the way", "Please check your inbox for products selected for you."],
  }),
  tpl("ecommerce.return", "ecommerce", "Return request", ["request"], "Collect order details, photos and the preferred resolution for each return.", {
    version: 2,
    resume: true,
    pages: [
      { title: "Your order", fields: [fullName(), email("Email"), text("Order number", { required: true }), date("Delivery date")] },
      {
        title: "Item details",
        fields: [
          text("Item name", { required: true }),
          text("Size or color"),
          num("Quantity to return", { min: 1 }),
          one("Reason for return", ["Incorrect size", "Damaged", "Incorrect item sent", "Not as described", "No longer wanted", "Other"], { key: "reason", required: true }),
          long("Additional details"),
        ],
        jumps: [go("Reason for return", "any", ["Damaged", "Incorrect item sent", "Not as described"], "Photos"), go("Reason for return", "any", ["No longer wanted", "Other"], "Refund or exchange")],
      },
      {
        title: "Size and fit",
        fields: [text("Size ordered", { required: true, half: true }), text("Size needed", { half: true }), one("How did it fit?", ["Too small", "Too large", "Too long", "Too short", "Other"])],
        skip: go("Reason for return", "is", "Incorrect size", "Refund or exchange"),
      },
      {
        title: "Photos",
        fields: [
          files("Photos of the item", { required: true }),
          file("Photo of the package and label"),
          text("Which item did you receive instead?", { show: when("Reason for return", "is", "Incorrect item sent") }),
          yesno("Was the package damaged when it arrived?", { show: when("Reason for return", "is", "Damaged") }),
        ],
      },
      {
        title: "Refund or exchange",
        fields: [
          one("How would you like us to resolve this return?", ["Refund", "Exchange", "Store credit"], { key: "what_would_you_like", required: true }),
          text("Which replacement item would you like?", { show: when("How would you like us to resolve this return?", "is", "Exchange"), placeholder: "Size, color or item" }),
          one("How would you like to return the item?", ["Drop-off at a shipping location", "Scheduled pickup", "Return to a store"]),
          long("Additional comments"),
        ],
      },
    ],
    submit: "Submit return request",
    end: ["Your return request has been received", "We will email your return details shortly."],
  }),
  tpl("ecommerce.back-in-stock", "ecommerce", "Back-in-stock alert", ["registration", "lead"], "Let shoppers ask to be notified when an item is available again.", {
    parts: [
      ["Requirements", text("Product", { required: true, key: "product", placeholder: "the green jacket" }), text("Size or color", { key: "size", placeholder: "medium" })],
      ["Your email", drop("How long are you willing to wait?", ["a week", "a month", "as long as necessary"], { key: "wait", placeholder: "length of time" }), email("Email")],
    ],
    say: ["Please notify me when {product} is available again in {size}.", "I am willing to wait {wait}.", "My email address is {email}."],
    submit: "Notify me", end: ["Your stock alert has been set", "We will email you as soon as the item is back in stock."],
  }),
  tpl("ecommerce.review", "ecommerce", "Product review", ["feedback"], "Collect product reviews with ratings, comments and photos from customers.", {
    fields: [text("Product name", { required: true }), stars("Overall rating", { required: true }), text("Review title", { key: "headline" }), long("Your review", { required: true }), file("Product photo"), fullName("Name", { required: false }), email("Email")],
    submit: "Submit review",
    end: ["Thank you for your review", "Your review will appear once it is approved."],
  }),
  tpl("ecommerce.influencer", "ecommerce", "Influencer application", ["application"], "Collect applications from content creators interested in working with your brand.", {
    fields: [text("Social media handle", { required: true }), many("Platforms", ["Instagram", "TikTok", "YouTube", "Pinterest", "Blog", "Other"], { required: true }), one("Number of followers", ["Under 10k", "10k–50k", "50k–250k", "250k+"], { required: true }), text("Content focus", { key: "niche" }), url("Link to your best post"), fullName(), email("Email")],
    submit: "Submit application",
    end: ["Your application has been received", "We will contact you if your profile is a suitable match."],
  }),
  tpl("ecommerce.custom-order", "ecommerce", "Custom order request", ["order", "request"], "Collect specifications, quantity and timing for custom order requests.", {
    fields: [text("Item requested", { required: true }), long("Specifications", { required: true }), num("Quantity", { required: true, min: 1 }), date("Date required", { key: "date_needed" }), files("Reference images"), fullName(), email("Email"), phone()],
    submit: "Submit request",
    end: ["Your custom order request has been received", "We will send you a quote within two business days."],
  }),
];

export const MANUFACTURING = [
  tpl("manufacturing.rfq", "manufacturing", "RFQ (request for quote)", ["request", "lead"], "Collect part details and drawings so you can quote several parts at once.", {
    featured: true,
    pages: [
    { title: "Part details", fields: [
      rows("Parts", ["Part name or number", "Material", "Quantity:number", "Finish"], "Add another part", { required: true, max: 20 }),
      files("Drawings (PDF, STEP, DWG)", { required: true }), date("Quote needed by"), long("Additional notes"),
    ] },
    { title: "Contact information", fields: [company("Company", { required: true }), fullName(), email(), phone()] },
  ],
    submit: "Request quote",
    end: ["Your RFQ has been received", "Our estimators will reply within two business days."],
  }),
  tpl("manufacturing.distributor", "manufacturing", "Distributor application", ["application", "lead"], "Collect region, product line and volume details from prospective distributors.", {
    fields: [company(undefined, { required: true }), website(), fullName("Contact name"), email(), text("Regions covered", { required: true }), long("Product lines carried"), money("Annual sales volume")],
    submit: "Submit application",
    end: { title: "Your application has been received", text: "We will contact you within one business day to arrange a call with our channel team." },
  }),
  tpl("manufacturing.sample", "manufacturing", "Sample request", ["request"], "Collect the product, quantity and shipping details for sample requests.", {
    fields: [text("Product requested", { required: true }), long("Intended use", { required: true }), num("Quantity", { min: 1 }), address("Shipping address", { required: true, map: undefined, key: "ship_to" }), fullName(), email(), company(undefined, { required: true })],
    submit: "Request samples",
    end: ["Your sample request has been received", "We will confirm shipping by email."],
  }),
  tpl("manufacturing.supplier-onboarding", "manufacturing", "Supplier onboarding", ["intake", "application"], "Collect company, banking, tax, insurance and compliance details from new suppliers.", {
    internal: true,
    version: 2,
    cover: { title: "Supplier onboarding", text: "This form takes about 10 minutes. Please have your tax form, insurance certificate and bank details available.", button: "Start" },
    copy: true,
    resume: true,
    pages: [
      {
        title: "Company",
        fields: [
          company("Supplier name", { required: true }),
          website(),
          address("Business address", { required: true }),
          one("Business type", ["Corporation", "LLC", "Partnership", "Sole proprietor", "Other"]),
          many("What products or services do you supply?", ["Raw materials", "Parts and components", "Packaging", "Tooling and equipment", "Services", "Other"], { required: true }),
          yesno("Do you hold any quality or industry certifications?", { required: true }),
        ],
      },
      {
        title: "Contacts",
        fields: [
          fullName("Contact name"),
          email(),
          phone(undefined, { half: true }),
          jobTitle(undefined, { half: true }),
          email2("Billing email", { required: true }),
          email2("Email for purchase orders"),
        ],
      },
      {
        title: "Banking",
        fields: [
          one("How would you like to be paid?", ["ACH transfer", "Wire transfer", "Check"], { required: true }),
          text("Whom should we call to confirm payment details?", { show: when("How would you like to be paid?", "not", "Check") }),
          address("Remit-to address", { show: when("How would you like to be paid?", "is", "Check"), map: undefined, key: "remit_to" }),
        ],
      },
      {
        title: "Tax and insurance",
        fields: [files("W-9 or equivalent", { required: true }), files("Insurance certificate", { required: true }), date("Insurance expiry date")],
        skip: go("Do you hold any quality or industry certifications?", "is", false, "Signature and certification"),
      },
      {
        title: "Compliance",
        fields: [
          many("Certifications", ["ISO 9001", "ISO 14001", "AS9100", "IATF 16949", "Other"], { required: true }),
          files("Copies of certificates", { required: true }),
          date("Earliest certificate expiry date"),
          yesno("Have you had a customer or outside audit in the last 2 years?"),
          file("Latest audit report", { show: when("Have you had a customer or outside audit in the last 2 years?", "is", true) }),
        ],
      },
      {
        title: "Signature and certification",
        fields: [text("Signer's name and title", { required: true }), agree("The information in this form is true and complete."), sign("Signature")],
      },
    ],
    submit: "Submit supplier details",
    end: ["Your supplier details have been received", "Our purchasing team will review the information you provided."],
  }),
  tpl("manufacturing.quality-issue", "manufacturing", "Quality issue report", ["request"], "Collect defect reports with lot numbers, affected quantities and photos.", {
    fields: [email("Email"), company(), text("Order or lot number", { required: true }), text("Part name or number", { key: "part", required: true }), long("Description of the issue", { required: true }), num("Quantity affected", { min: 1 }), files("Photos of the defect", { key: "photos" })],
    submit: "Submit report",
    end: ["Your report has been received", "Our quality team will respond within one business day."],
  }),
];

export const LOGISTICS = [
  tpl("logistics.freight-quote", "logistics", "Freight quote", ["request", "lead"], "Collect the route, weight, mode and ship date needed for a freight quote.", {
    featured: true,
    fields: [
      text("Pickup city or ZIP", { required: true, half: true }),
      text("Delivery city or ZIP", { required: true, half: true }),
      one("Shipping mode", ["Full truckload", "Less than truckload", "Intermodal", "Air", "Ocean"], { key: "mode", required: true }),
      num("Weight (lb)", { required: true, min: 1, half: true }),
      num("Number of pallets", { min: 0, half: true }),
      date("Ship date", { required: true }),
      fullName(),
      email(),
      company(),
    ],
    submit: "Request quote",
    end: ["Your quote request has been received", "We will send you rates within a few hours."],
  }),
  tpl("logistics.carrier-onboarding", "logistics", "Carrier onboarding", ["application", "intake"], "Collect authority numbers, insurance and preferred lanes from new carriers.", {
    internal: true,
    fields: [company("Carrier name", { required: true }), text("MC number", { required: true, half: true }), text("DOT number", { required: true, half: true }), fullName("Dispatch contact"), email(), phone(), files("Insurance certificate", { required: true }), text("Preferred lanes")],
    submit: "Submit carrier details",
    end: ["Your carrier details have been received", "We will confirm your setup within one business day."],
  }),
  tpl("logistics.warehouse", "logistics", "Warehouse space inquiry", ["lead"], "Collect storage volume, duration and service needs for a warehouse quote.", {
    fields: [num("Number of pallet positions needed", { required: true, min: 1 }), one("How long do you need the space?", ["Under 3 months", "3–12 months", "12+ months"], { required: true }), many("Services needed", ["Pick and pack", "Cross-dock", "Kitting", "Cold storage", "Returns"], { key: "services" }), text("Preferred location"), fullName(), email(), company()],
    submit: "Request pricing",
    end: { title: "Your inquiry has been received", text: "We will contact you within one business day to arrange a call to review pricing." },
  }),
  tpl("logistics.driver-application", "logistics", "Driver application", ["application"], "Collect license, endorsement and experience details from driver applicants.", {
    fields: [fullName(), email("Email"), phone("Phone", { required: true }), one("License class", ["Class A", "Class B", "Class C", "None"], { required: true }), num("Years of experience", { required: true, min: 0 }), many("Endorsements", ["Hazmat", "Tanker", "Doubles/triples", "Passenger"]), file("Photo of your license (front)", { key: "license_front" })],
    submit: "Submit application",
    end: ["Your application has been received", "Our recruiter will call you."],
  }),
];

export const AUTOMOTIVE = [
  tpl("automotive.test-drive", "automotive", "Test drive booking", ["booking", "lead"], "Let customers request a test drive by completing three short sentences.", {
    featured: true,
    parts: [
      ["The drive",
        text("Model", { required: true, key: "model", placeholder: "vehicle model" }), date("Preferred date", { required: true, key: "day" }),
        drop("Time of day", ["in the morning", "at midday", "in the afternoon"], { required: true, key: "time", placeholder: "time of day" }),
      ],
      ["Your information", text("Current vehicle", { key: "trade", placeholder: "make and model" }), fullName(), email("Email"), phone()],
    ],
    say: ["I would like to test drive the {model} on {day}, {time}.", "My current vehicle is a {trade}.", "My name is {name}. Please confirm by email at {email} or by phone at {phone}."],
    submit: "Request test drive", end: ["Your test drive request has been received", "We will have the vehicle ready for you."],
  }),
  tpl("automotive.trade-in", "automotive", "Trade-in value", ["request", "lead"], "Collect vehicle details, condition and photos to estimate a trade-in value.", {
    fields: [num("Year", { required: true, min: 1950, max: 2030, half: true }), text("Make", { required: true, half: true }), text("Model", { required: true }), num("Mileage", { required: true, min: 0 }), one("Condition of the vehicle", ["Poor", "Fair", "Good", "Excellent"], { required: true }), files("Photos of the vehicle"), fullName(), email("Email"), phone()],
    submit: "Request trade-in value",
    end: ["Your trade-in request has been received", "We will send your trade-in value shortly."],
  }),
  tpl("automotive.service", "automotive", "Service appointment", ["booking", "request"], "Collect vehicle details, items needing attention and a preferred drop-off day.", {
    parts: [
      ["Your car",
        text("Year, make and model", { required: true, half: true }), num("Current mileage", { half: true }),
        matrix("Which items need attention?", ["Oil and filters", "Brakes", "Tires", "Battery", "Air conditioning", "Warning light"], ["Yes", "No", "Please inspect"], { required: true }),
      ],
      ["Drop-off", date("Preferred drop-off date", { required: true }), one("Do you need transportation after drop-off?", ["Yes", "No, I will wait on site", "No, I have transportation"])],
      ["Your information", fullName(), phone("Phone", { required: true }), email("Email")],
    ],
    submit: "Request appointment",
    end: ["Your appointment request has been received", "We will contact you to confirm your appointment."],
  }),
  tpl("automotive.fleet", "automotive", "Fleet inquiry", ["lead"], "Collect the types, quantities and uses of vehicles needed for a fleet.", {
    parts: [
      ["Your fleet",
        rows("Vehicles required", ["Vehicle type", "Quantity:number", "Intended use"], "Add another vehicle", { required: true }),
        slider("Annual mileage per vehicle", 5000, 100000, { step: 5000 }), one("Would you prefer to buy or lease?", ["Buy", "Lease", "Both options"], { required: true }),
      ],
      ["Your information", one("Timeline", TIMELINE, { save: "timeline" }), fullName(), email(), company(undefined, { required: true })],
    ],
    submit: "Request fleet pricing",
    end: { title: "Your fleet inquiry has been received", text: "We will contact you within one business day to arrange a call with our fleet team." },
  }),
];
