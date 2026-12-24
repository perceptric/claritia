// Education and training, ecommerce and retail, manufacturing, logistics, automotive.
import { fullName, email, phone, company, website, jobTitle, address, text, long, num, money, url, email2, phone2, one, many, drop, rank, yesno, agree, matrix, stars, scale, date, range, file, files, sign, table, rows, WEEK, times, slider, when, TIMELINE, HEARD, go, tpl } from "./build.ts";

export const EDUCATION = [
  tpl("education.course-inquiry", "education", "Course inquiry", ["lead"], "Slide the hours you have and rank what matters in a course.", {
    featured: true,
    parts: [
      ["The course",
        drop("Program you're looking at", ["Business", "Design", "Data", "Health", "Languages"], { required: true }),
        slider("Hours a week you could study", 1, 40, { required: true, unit: "hours" }),
        rank("What matters most in a course?", ["Price", "Evening classes", "A certificate", "Help finding work"]),
      ],
      ["You", one("When would you start?", ["Next term", "Next year", "Not sure"]), fullName(), email("Email"), phone()],
    ],
    submit: "Ask about this course",
    end: { title: "Thanks for your interest", text: "We'll reach out within one business day to set up a call with an advisor." },
  }),
  tpl("education.application", "education", "Application", ["application"], "A full application with essay and documents.", {
    featured: true,
    version: 2,
    cover: { title: "Application", text: "About 20 minutes. Have your transcripts and two references ready.", button: "Start" },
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
          text("Program or grade you're applying for", { required: true }),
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
          many("Activities", ["Sports", "Music or arts", "Clubs", "Volunteering", "A job", "Other"]),
          long("Tell us about the one that matters most to you"),
          text("Awards or honors"),
          num("Hours a week on activities", { min: 0 }),
        ],
      },
      {
        title: "Essay",
        fields: [
          long("Why do you want to join this program?", { required: true }),
          long("Tell us about a challenge you faced and what you learned"),
          file("Writing sample"),
        ],
      },
      {
        title: "References",
        fields: [
          text("Reference name", { required: true }),
          email2("Reference email", { required: true }),
          text("How do they know you?"),
          text("Second reference name"),
          email2("Second reference email"),
        ],
      },
      {
        title: "Confirm",
        fields: [one("How did you hear about us?", HEARD), agree("Everything in this application is true."), sign("Signature")],
      },
    ],
    submit: "Send my application",
    end: ["Application submitted", "We'll email you about next steps."],
  }),
  tpl("education.course-feedback", "education", "Course feedback", ["feedback", "survey"], "End-of-course feedback on content and teaching.", {
    fields: [text("Course", { required: true }), stars("Overall rating", { required: true }), scale("The instructor explained things clearly", "Disagree", "Agree"), one("Pace", ["Too slow", "About right", "Too fast"]), long("What was most useful?"), long("What should change?")],
    submit: "Send my feedback",
    end: ["Thank you", "Your feedback improves the next course."],
  }),
  tpl("education.tutoring", "education", "Tutoring request", ["request", "booking"], "Subject, grade and the weekly times that work.", {
    fields: [
    drop("Subject", ["Math", "Reading and writing", "Science", "Languages", "Test prep", "Other"], { required: true, half: true }),
    drop("Grade", ["Elementary", "Middle school", "High school", "College", "Adult"], { required: true, half: true }),
    times("Weekly times that work", WEEK, ["Morning", "After school", "Evening"], { required: true, key: "weekly_times" }),
    long("Goals"), fullName("Parent or student name"), email("Email"), phone(),
  ],
    submit: "Find my tutor",
    end: { title: "Thanks", text: "We'll reach out within one business day to set up a free first session." },
  }),
  tpl("education.corporate-training", "education", "Corporate training request", ["request", "lead"], "People and hours for each team, in one table.", {
    parts: [
      ["Your teams",
        table("Who needs training?", ["Managers", "Sales", "Support", "New hires"], ["People", "Hours each"], { required: true }),
        many("Topics to cover", ["Leadership", "Communication", "Software", "Safety", "Sales skills"], { required: true }),
      ],
      ["Dates", range("Dates that could work"), one("Where?", ["At our office", "At yours", "Online"])],
      ["You", fullName(), email(), company("Company", { required: true })],
    ],
    submit: "Get my quote",
    end: { title: "Thanks", text: "We'll reach out within one business day to set up a call to plan the training." },
  }),
  tpl("education.scholarship", "education", "Scholarship application", ["application"], "Collect need, essays and references.", {
    version: 2,
    cover: { title: "Scholarship application", text: "About 15 minutes. Have your transcript and a reference ready.", button: "Start" },
    resume: true,
    copy: true,
    pages: [
      { title: "About you", fields: [fullName(), email("Email"), phone(), date("Date of birth"), address()] },
      {
        title: "School",
        fields: [
          text("School and program", { required: true }),
          one("Year in school", ["Last year of high school", "First year", "Second year", "Third year", "Fourth year", "Graduate school"], { required: true }),
          text("Grade average or GPA"),
          text("Expected graduation year"),
          file("Transcript", { required: true }),
        ],
      },
      {
        title: "Financial need",
        fields: [
          money("Yearly household income"),
          num("People in your household", { min: 1 }),
          money("Cost of school this year"),
          yesno("Do you get other aid or scholarships?"),
          money("Other aid this year", { show: when("Do you get other aid or scholarships?", "is", true) }),
          long("Anything else about your situation we should know?"),
        ],
      },
      {
        title: "Essay",
        fields: [long("Tell us about your goals", { required: true }), long("How would this scholarship help?", { required: true }), files("Supporting documents")],
      },
      {
        title: "References",
        fields: [text("Reference name", { required: true }), email2("Reference email", { required: true }), text("How do they know you?"), file("Letter of recommendation")],
      },
      {
        title: "Certify",
        fields: [
          agree("Everything in this application is true."),
          agree("The committee may confirm my enrollment with my school."),
          sign("Signature"),
        ],
      },
    ],
    submit: "Send my application",
    end: ["Application received", "We'll announce awards by email."],
  }),
  tpl("education.knowledge-check", "education", "Quiz / knowledge check", ["quiz"], "A scored quiz with instant results.", {
    fields: [
      one("Question 1: Which of these is a primary color?", ["Green", "Blue", "Orange", "Purple"], { required: true, points: [0, 1, 0, 0] }),
      one("Question 2: How many days are in a leap year?", ["364", "365", "366", "367"], { required: true, points: [0, 0, 1, 0] }),
      one("Question 3: Water boils at sea level at…", ["90 °C", "100 °C", "110 °C", "120 °C"], { required: true, points: [0, 1, 0, 0] }),
      email("Email for your results", { required: false }),
    ],
    submit: "See my score",
    end: {
      title: "Your score",
      text: "",
      score: [
        { min: 3, title: "Perfect score", text: "You got every question right." },
        { min: 2, title: "Nearly there", text: "Just one to review." },
        { min: 0, title: "Keep practicing", text: "Review the lesson and try again." },
      ],
    },
  }),
];

export const ECOMMERCE = [
  tpl("ecommerce.wholesale", "ecommerce", "Wholesale inquiry", ["lead", "application"], "Vet wholesale buyers before sharing prices.", {
    featured: true,
    fields: [company("Business name", { required: true }), website(), drop("Business type", ["Boutique", "Online store", "Chain", "Distributor", "Other"], { required: true }), text("Location", { required: true }), one("Typical order size", ["Under $500", "$500–$2,000", "$2,000–$10,000", "Over $10,000"], { required: true, save: "order_size" }), file("Resale certificate"), fullName(), email()],
    submit: "Apply for wholesale",
    end: ["Thanks for applying", "We'll send our wholesale catalog once approved."],
  }),
  tpl("ecommerce.product-quiz", "ecommerce", "Product quiz", ["quiz", "lead"], "Recommend products and grow your list.", {
    fields: [
      one("Who are you shopping for?", ["Myself", "A gift", "My home"], { required: true }),
      one("Your style", ["Classic", "Bold", "Minimal", "Playful"], { required: true, save: "style" }),
      one("Budget", ["Under $50", "$50–$100", "$100–$250", "$250+"], { required: true }),
      many("What matters most?", ["Quality", "Price", "Sustainability", "Fast shipping"]),
      email("Email for your picks"),
    ],
    submit: "See my picks",
    end: ["Your picks are on the way", "Check your inbox for products chosen for you."],
  }),
  tpl("ecommerce.return", "ecommerce", "Return request", ["request"], "Start returns with order details and photos.", {
    version: 2,
    resume: true,
    pages: [
      { title: "Your order", fields: [fullName(), email("Email"), text("Order number", { required: true }), date("Delivery date")] },
      {
        title: "The item",
        fields: [
          text("Item", { required: true }),
          text("Size or color"),
          num("How many are you returning?", { min: 1 }),
          one("Reason", ["Wrong size", "Damaged", "Wrong item sent", "Not as described", "Changed my mind", "Other"], { required: true }),
          long("Tell us more"),
        ],
        jumps: [go("Reason", "any", ["Damaged", "Wrong item sent", "Not as described"], "Photos"), go("Reason", "any", ["Changed my mind", "Other"], "Refund or exchange")],
      },
      {
        title: "Size and fit",
        fields: [text("Size you ordered", { required: true, half: true }), text("Size you need", { half: true }), one("How did it fit?", ["Too small", "Too big", "Too long", "Too short", "Other"])],
        skip: go("Reason", "is", "Wrong size", "Refund or exchange"),
      },
      {
        title: "Photos",
        fields: [
          files("Photos of the item", { required: true }),
          file("Photo of the box and label"),
          text("What did you get instead?", { show: when("Reason", "is", "Wrong item sent") }),
          yesno("Was the box damaged when it arrived?", { show: when("Reason", "is", "Damaged") }),
        ],
      },
      {
        title: "Refund or exchange",
        fields: [
          one("What would you like?", ["A refund", "An exchange", "Store credit"], { required: true }),
          text("What should we send instead?", { show: when("What would you like?", "is", "An exchange"), placeholder: "Size, color or item" }),
          one("How will you send it back?", ["Drop it off", "Schedule a pickup", "Bring it to a store"]),
          long("Anything else?"),
        ],
      },
    ],
    submit: "Start my return",
    end: ["Return started", "We'll email your return details shortly."],
  }),
  tpl("ecommerce.back-in-stock", "ecommerce", "Back-in-stock alert", ["registration", "lead"], "One sentence, and we'll write when it's back.", {
    parts: [
      ["What you want", text("Product", { required: true, key: "product", placeholder: "the green jacket" }), text("Size or color", { key: "size", placeholder: "medium" })],
      ["Your email", drop("How long you'd wait", ["a week", "a month", "as long as it takes"], { key: "wait", placeholder: "how long" }), email("Email")],
    ],
    say: ["Tell me when {product} is back in {size}.", "I'll wait {wait}.", "My email is {email}."],
    submit: "Notify me", end: ["You're on the list", "We'll email you the moment it's back."],
  }),
  tpl("ecommerce.review", "ecommerce", "Product review", ["feedback"], "Collect reviews with photos.", {
    fields: [text("Product", { required: true }), stars("Rating", { required: true }), text("Headline"), long("Your review", { required: true }), file("Photo"), fullName("Name", { required: false }), email("Email")],
    submit: "Send my review",
    end: ["Thanks for the review", "It will appear once approved."],
  }),
  tpl("ecommerce.influencer", "ecommerce", "Influencer application", ["application"], "Find creators for collabs.", {
    fields: [text("Handle", { required: true }), many("Platforms", ["Instagram", "TikTok", "YouTube", "Pinterest", "Blog", "Other"], { required: true }), one("Followers", ["Under 10k", "10k–50k", "50k–250k", "250k+"], { required: true }), text("Niche"), url("Best post link"), fullName(), email("Email")],
    submit: "Send my application",
    end: ["Thanks for applying", "We'll reach out if it's a fit."],
  }),
  tpl("ecommerce.custom-order", "ecommerce", "Custom order request", ["order", "request"], "Take custom orders with specs and a date.", {
    fields: [text("Item", { required: true }), long("Specs", { required: true }), num("Quantity", { required: true, min: 1 }), date("Date needed"), files("Reference images"), fullName(), email("Email"), phone()],
    submit: "Request my order",
    end: ["Request received", "We'll send a quote within two business days."],
  }),
];

export const MANUFACTURING = [
  tpl("manufacturing.rfq", "manufacturing", "RFQ (request for quote)", ["request", "lead"], "Quote several parts at once, with drawings.", {
    featured: true,
    pages: [
    { title: "The parts", fields: [
      rows("Parts", ["Part name or number", "Material", "Quantity:number", "Finish"], "Add a part", { required: true, max: 20 }),
      files("Drawings (PDF, STEP, DWG)", { required: true }), date("Quote needed by"), long("Notes"),
    ] },
    { title: "About you", fields: [company("Company", { required: true }), fullName(), email(), phone()] },
  ],
    submit: "Request quote",
    end: ["RFQ received", "Our estimators will reply within two business days."],
  }),
  tpl("manufacturing.distributor", "manufacturing", "Distributor application", ["application", "lead"], "Screen new distributors by region and volume.", {
    fields: [company(undefined, { required: true }), website(), fullName("Contact name"), email(), text("Regions covered", { required: true }), long("Lines you carry"), money("Yearly volume")],
    submit: "Apply to distribute",
    end: { title: "Thanks for applying", text: "We'll reach out within one business day to set up a call with our channel team." },
  }),
  tpl("manufacturing.sample", "manufacturing", "Sample request", ["request"], "Ship samples to qualified buyers.", {
    fields: [text("Product", { required: true }), long("Intended use", { required: true }), num("Quantity", { min: 1 }), address("Ship to", { required: true, map: undefined, key: "ship_to" }), fullName(), email(), company(undefined, { required: true })],
    submit: "Request my samples",
    end: ["Request received", "We'll confirm shipping by email."],
  }),
  tpl("manufacturing.supplier-onboarding", "manufacturing", "Supplier onboarding", ["intake", "application"], "Collect tax, certifications and insurance.", {
    internal: true,
    version: 2,
    cover: { title: "Supplier onboarding", text: "About 10 minutes. Have your tax form, insurance certificate and bank details nearby.", button: "Start" },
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
          many("What do you supply?", ["Raw materials", "Parts and components", "Packaging", "Tooling and equipment", "Services", "Other"], { required: true }),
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
          text("Who should we call to confirm payment details?", { show: when("How would you like to be paid?", "not", "Check") }),
          address("Remit-to address", { show: when("How would you like to be paid?", "is", "Check"), map: undefined, key: "remit_to" }),
        ],
      },
      {
        title: "Tax and insurance",
        fields: [files("W-9 or equivalent", { required: true }), files("Insurance certificate", { required: true }), date("Insurance expiry date")],
        skip: go("Do you hold any quality or industry certifications?", "is", false, "Sign"),
      },
      {
        title: "Compliance",
        fields: [
          many("Certifications", ["ISO 9001", "ISO 14001", "AS9100", "IATF 16949", "Other"], { required: true }),
          files("Certificates", { required: true }),
          date("Earliest expiry date"),
          yesno("Have you had a customer or outside audit in the last 2 years?"),
          file("Latest audit report", { show: when("Have you had a customer or outside audit in the last 2 years?", "is", true) }),
        ],
      },
      {
        title: "Sign",
        fields: [text("Signer's name and title", { required: true }), agree("The information in this form is true and complete."), sign("Signature")],
      },
    ],
    submit: "Send our details",
    end: ["Received", "Our purchasing team will review your details."],
  }),
  tpl("manufacturing.quality-issue", "manufacturing", "Quality issue report", ["request"], "Log defects with photos and lot numbers.", {
    fields: [email("Email"), company(), text("Order or lot number", { required: true }), text("Part", { required: true }), long("Issue", { required: true }), num("Quantity affected", { min: 1 }), files("Photos")],
    submit: "Report this issue",
    end: ["Report received", "Quality will respond within one business day."],
  }),
];

export const LOGISTICS = [
  tpl("logistics.freight-quote", "logistics", "Freight quote", ["request", "lead"], "Lane, weight and date for a fast quote.", {
    featured: true,
    fields: [
      text("Pickup city or ZIP", { required: true, half: true }),
      text("Delivery city or ZIP", { required: true, half: true }),
      one("Mode", ["Full truckload", "Less than truckload", "Intermodal", "Air", "Ocean"], { required: true }),
      num("Weight (lb)", { required: true, min: 1, half: true }),
      num("Pallets", { min: 0, half: true }),
      date("Ship date", { required: true }),
      fullName(),
      email(),
      company(),
    ],
    submit: "Get a quote",
    end: ["Quote request received", "We'll send rates within a few hours."],
  }),
  tpl("logistics.carrier-onboarding", "logistics", "Carrier onboarding", ["application", "intake"], "Onboard carriers with authority and insurance.", {
    internal: true,
    fields: [company("Carrier name", { required: true }), text("MC number", { required: true, half: true }), text("DOT number", { required: true, half: true }), fullName("Dispatch contact"), email(), phone(), files("Insurance certificate", { required: true }), text("Preferred lanes")],
    submit: "Send our details",
    end: ["Received", "We'll confirm setup within one business day."],
  }),
  tpl("logistics.warehouse", "logistics", "Warehouse space inquiry", ["lead"], "Size storage needs and services.", {
    fields: [num("Pallet positions", { required: true, min: 1 }), one("How long?", ["Under 3 months", "3–12 months", "12+ months"], { required: true }), many("Services", ["Pick and pack", "Cross-dock", "Kitting", "Cold storage", "Returns"]), text("Location"), fullName(), email(), company()],
    submit: "Get pricing",
    end: { title: "Thanks", text: "We'll reach out within one business day to set up a call to go over pricing." },
  }),
  tpl("logistics.driver-application", "logistics", "Driver application", ["application"], "Hire drivers with license and experience.", {
    fields: [fullName(), email("Email"), phone("Phone", { required: true }), one("License class", ["Class A", "Class B", "Class C", "None"], { required: true }), num("Years of experience", { required: true, min: 0 }), many("Endorsements", ["Hazmat", "Tanker", "Doubles/triples", "Passenger"]), file("License (front)")],
    submit: "Send my application",
    end: ["Application received", "Our recruiter will call you."],
  }),
];

export const AUTOMOTIVE = [
  tpl("automotive.test-drive", "automotive", "Test drive booking", ["booking", "lead"], "Book a drive by finishing three sentences.", {
    featured: true,
    parts: [
      ["The drive",
        text("Model", { required: true, key: "model", placeholder: "which model" }), date("Day", { required: true, key: "day" }),
        drop("Time of day", ["in the morning", "at lunchtime", "in the afternoon"], { required: true, key: "time", placeholder: "time of day" }),
      ],
      ["You", text("Your car now", { key: "trade", placeholder: "make and model" }), fullName(), email("Email"), phone()],
    ],
    say: ["I'd like to drive the {model} on {day}, {time}.", "I drive a {trade} now.", "I'm {name}. Confirm at {email} or on {phone}."],
    submit: "Request test drive", end: ["You're booked", "We'll have the car ready."],
  }),
  tpl("automotive.trade-in", "automotive", "Trade-in value", ["request", "lead"], "Estimate trade-ins with photos.", {
    fields: [num("Year", { required: true, min: 1950, max: 2030, half: true }), text("Make", { required: true, half: true }), text("Model", { required: true }), num("Mileage", { required: true, min: 0 }), one("Condition", ["Rough", "Fair", "Good", "Excellent"], { required: true }), files("Photos"), fullName(), email("Email"), phone()],
    submit: "Get my trade-in value",
    end: ["Thanks", "We'll send your trade-in value shortly."],
  }),
  tpl("automotive.service", "automotive", "Service appointment", ["booking", "request"], "Mark what needs a look, and drop the car off.", {
    parts: [
      ["Your car",
        text("Year, make and model", { required: true, half: true }), num("Miles on it", { half: true }),
        matrix("What needs a look?", ["Oil and filters", "Brakes", "Tires", "Battery", "Air conditioning", "A warning light"], ["Yes", "No", "Check it"], { required: true }),
      ],
      ["Drop-off", date("Drop-off day", { required: true }), one("Do you need a ride?", ["Yes", "No, I'll wait", "No, I'm set"])],
      ["You", fullName(), phone("Phone", { required: true }), email("Email")],
    ],
    submit: "Request my appointment",
    end: ["Request received", "We'll confirm your appointment."],
  }),
  tpl("automotive.fleet", "automotive", "Fleet inquiry", ["lead"], "List the vehicles you need, line by line.", {
    parts: [
      ["Your fleet",
        rows("Vehicles you need", ["Kind of vehicle", "How many:number", "What it's for"], "Add a vehicle", { required: true }),
        slider("Miles each one drives in a year", 5000, 100000, { step: 5000 }), one("Buy or lease?", ["Buy", "Lease", "Show me both"], { required: true }),
      ],
      ["You", one("Timeline", TIMELINE, { save: "timeline" }), fullName(), email(), company(undefined, { required: true })],
    ],
    submit: "Get fleet pricing",
    end: { title: "Thanks", text: "We'll reach out within one business day to set up a call with our fleet team." },
  }),
];
