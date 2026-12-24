// Hospitality and travel, events, nonprofits, HR and recruiting, IT services.
import { fullName, email, phone, company, website, jobTitle, address, text, long, num, money, url, email2, phone2, one, many, drop, yesno, agree, matrix, stars, nps, scale, date, time, range, file, files, sign, products, rows, times, slider, when, AGREE5, go, tpl } from "./build.ts";
import { calc } from "./calcKit.ts";

const DIET = ["None", "Vegetarian", "Vegan", "Gluten free", "Halal", "Kosher", "Other"];

export const HOSPITALITY = [
  tpl("hospitality.group-booking", "hospitality", "Group booking / event inquiry", ["request", "lead"], "Private events and group bookings.", {
    featured: true,
    fields: [
      drop("Type of event", ["Wedding", "Corporate", "Birthday", "Group stay", "Other"], { required: true }),
      date("Date", { required: true }),
      num("Guests", { required: true, min: 1 }),
      one("Budget", ["Under $2,000", "$2,000–$10,000", "$10,000–$50,000", "Over $50,000"], { save: "budget" }),
      fullName(),
      email("Email"),
      phone(),
      long("Tell us more"),
    ],
    submit: "Check our dates",
    end: { title: "Thanks", text: "We'll reach out within one business day to set up a call with our events team." },
  }),
  tpl("hospitality.catering", "food", "Catering request", ["request", "order"], "Menus, guest counts and dietary needs.", {
    fields: [date("Event date", { required: true }), time("Serving time"), num("Guests", { required: true, min: 1 }), one("Style", ["Buffet", "Plated", "Family style", "Drop-off"], { required: true }), many("Dietary needs", DIET), fullName(), email("Email"), phone()],
    submit: "Request catering",
    end: ["Request received", "We'll send menu options and a quote."],
  }),
  tpl("hospitality.guest-feedback", "hospitality", "Guest feedback", ["feedback", "survey"], "Ratings and comments after each stay.", {
    fields: [range("Stay dates"), stars("Overall", { required: true }), matrix("Rate your stay", ["Room", "Cleanliness", "Staff", "Food", "Value"], ["Poor", "Fair", "Good", "Great"]), long("Comments"), email("Email", { required: false })],
    submit: "Send my feedback",
    end: ["Thank you", "We hope to welcome you back soon."],
  }),
  tpl("hospitality.travel-inquiry", "hospitality", "Travel inquiry", ["request", "lead"], "Plan trips from dates, budget and travelers.", {
    fields: [text("Destination", { required: true }), range("Travel dates", { required: true }), num("Travelers", { required: true, min: 1 }), money("Budget per person"), many("Interests", ["Beaches", "Culture", "Food", "Adventure", "Relaxation", "Family"]), fullName(), email("Email")],
    submit: "Plan my trip",
    end: { title: "Thanks", text: "We'll reach out within one business day to set up a call to plan your trip." },
  }),
  tpl("hospitality.reservation", "food", "Reservation request", ["booking"], "Tap the party size, the time and where to sit.", {
    kind: "tap",
    parts: [
      ["Your table",
        date("Date", { required: true }), one("How many of you?", ["1", "2", "3", "4", "5", "6 or more"], { required: true }),
        one("What time?", ["5:30", "6:30", "7:30", "8:30"], { required: true }), one("Where would you like to sit?", ["Inside", "On the patio", "At the bar", "Anywhere"]),
      ],
      ["Your details", text("A birthday, an allergy, a high chair?"), fullName(), phone("Phone", { required: true }), email("Email")],
    ],
    submit: "Request table", end: ["Request received", "We'll confirm your table by text."],
  }),
];

export const EVENTS = [
  tpl("events.registration", "events", "Event registration", ["registration", "lead"], "Tickets with prices and dinner needs, with the total at the end.", {
    featured: true,
    parts: [
      ["Your tickets",
        products("Tickets", { "General admission": 120, "VIP": 280, "Student": 45 }, { required: true, key: "tickets" }), drop("Dietary needs", DIET),
        calc("Ticket total", "ticket_total", "ifempty({tickets}, 0)"),
      ],
      ["Your details", fullName(), email(), company(undefined, { half: true }), jobTitle(undefined, { half: true }), agree("I agree to the code of conduct.")],
    ],
    submit: "Register", end: ["You're registered", "Your ticket is on its way by email."],
  }),
  tpl("events.speaker-application", "events", "Speaker application", ["application"], "Offer several talks, one line each.", {
    featured: true, comes: "multi",
    parts: [
      ["Your talks", rows("Talks you could give", ["Title", "Minutes:number", "Who it's for"], "Add a talk", { required: true, max: 5 }), url("Video of a past talk")],
      ["About you", long("A short bio", { required: true }), file("Headshot"), yesno("Do you need travel covered?"), fullName(), email(), company(), jobTitle()],
    ],
    submit: "Propose my talk",
    end: ["Thanks for submitting", "We'll announce speakers by email."],
  }),
  tpl("events.sponsor-inquiry", "events", "Sponsor inquiry", ["lead"], "Pick packages with prices, and what you want from them.", {
    parts: [
      ["Packages",
        products("Sponsor packages", { "Coffee bar": 1500, "Name badges": 2500, "Evening party": 6000, "Main stage": 10000 }, { required: true, key: "packs" }),
        calc("Your sponsorship", "sum", "ifempty({packs}, 0)"),
      ],
      ["Your goals", many("What do you want from it?", ["New leads", "Being seen", "Hiring", "Meeting customers"]), long("Anything else?")],
      ["You", fullName(), email(), company("Company", { required: true }), website()],
    ],
    submit: "Ask about sponsoring",
    end: { title: "Thanks", text: "We'll reach out within one business day to set up a call with our partnerships team." },
  }),
  tpl("events.exhibitor", "events", "Exhibitor sign-up", ["registration", "order"], "Booth size, power and contacts.", {
    fields: [company(undefined, { required: true }), fullName("Booth contact"), email(), phone(), one("Booth size", ["10×10", "10×20", "20×20", "Custom"], { required: true }), yesno("Need power?"), num("Staff attending", { min: 1 })],
    submit: "Save my booth",
    end: ["You're signed up", "We'll send your exhibitor kit."],
  }),
  tpl("events.post-event", "events", "Post-event survey", ["survey", "feedback"], "What worked and what to change next time.", {
    fields: [nps("How likely are you to come again?", { required: true }), text("Best session"), matrix("Rate", ["Speakers", "Venue", "Food", "Networking", "Organization"], ["Poor", "Fair", "Good", "Great"]), long("What should we change?"), email("Email", { required: false })],
    submit: "Send my feedback",
    end: ["Thank you", "See you next time."],
  }),
  tpl("events.volunteer", "events", "Volunteer sign-up", ["registration"], "Say yes, maybe or no to each job.", {
    parts: [
      ["The jobs", matrix("Jobs you could do", ["Welcome desk", "Setting up", "Food and drinks", "Photos", "Packing down"], ["Happy to", "If you're short", "No"], { required: true })],
      ["You", one("T-shirt size", ["S", "M", "L", "XL"]), yesno("Are you 18 or older?", { required: true }), fullName(), email("Email"), phone()],
    ],
    submit: "Sign up to help",
    end: ["Thanks for volunteering", "We'll send your schedule a week before."],
  }),
  tpl("events.meeting-request", "events", "Meeting request at event", ["booking", "lead"], "Pick a slot at the event and a place to meet.", {
    parts: [
      ["The slot",
        times("Slots that work", ["Day 1", "Day 2", "Day 3"], ["10 am", "Noon", "2 pm", "4 pm"], { required: true }),
        one("Where shall we meet?", ["At your booth", "At the coffee bar", "In a quiet room"]),
      ],
      ["You", text("What should we talk about?", { required: true }), fullName(), email(), company()],
    ],
    submit: "Request a meeting",
    end: { title: "Thanks", text: "We'll reach out within one business day to set a time at the event." },
  }),
];

export const NONPROFIT = [
  tpl("nonprofit.volunteer", "nonprofit", "Volunteer application", ["application", "registration"], "Recruit and screen volunteers.", {
    featured: true,
    version: 2,
    resume: true,
    pages: [
      {
        title: "About you",
        fields: [fullName(), email("Email"), phone(), yesno("Are you 18 or older?", { required: true }), text("Emergency contact name and phone", { required: true })],
      },
      {
        title: "Interests",
        fields: [
          many("Interests", ["Events", "Mentoring", "Fundraising", "Office help", "Outreach", "Skilled work"], { required: true }),
          many("Skills you can share", ["Teaching", "Driving", "Languages", "Computers", "Cooking", "Building and repairs", "Other"]),
          long("Why do you want to volunteer?"),
          yesno("Have you volunteered before?", { required: true }),
        ],
      },
      {
        title: "Availability",
        fields: [
          many("Availability", ["Weekdays", "Evenings", "Weekends"], { required: true }),
          one("How often can you help?", ["One time", "A few times a year", "Monthly", "Weekly"], { required: true }),
          date("When can you start?"),
        ],
        skip: go("Have you volunteered before?", "is", false, "Background check"),
      },
      {
        title: "Experience",
        fields: [
          text("Where did you volunteer?", { required: true }),
          long("What did you do there?"),
          one("How long did you volunteer there?", ["Under 6 months", "6–12 months", "1–3 years", "Over 3 years"]),
          text("A reference from there (name and phone)"),
        ],
      },
      {
        title: "Background check",
        fields: [yesno("Do you agree to a background check if the role needs one?", { required: true }), agree("The information I gave is true and complete."), sign("Signature")],
      },
    ],
    submit: "Apply to volunteer",
    end: ["Thank you", "Our volunteer team will be in touch."],
  }),
  tpl("nonprofit.donation-pledge", "nonprofit", "Donation pledge", ["order", "lead"], "Slide a monthly gift and see what it adds up to.", {
    kind: "sliders",
    parts: [
      ["Your pledge",
        slider("I'd like to give each month", 5, 500, { required: true, format: "money", step: 5, key: "monthly" }),
        slider("For how many months?", 1, 36, { required: true, key: "months", unit: "months" }), calc("Your pledge in all", "pledge", "{monthly} * {months}"),
      ],
      ["You", yesno("Give in honor of someone?"), text("Their name", { show: when("Give in honor of someone?", "is", true) }), fullName(), email("Email")],
    ],
    submit: "Pledge", end: ["Thank you for your pledge", "We'll send a receipt and how to complete your gift."],
  }),
  tpl("nonprofit.grant-application", "nonprofit", "Grant application", ["application"], "Collect proposals and budgets.", {
    version: 2,
    cover: { title: "Grant application", text: "About 20 minutes. Have your budget and latest financial statement ready.", button: "Start" },
    resume: true,
    copy: true,
    pages: [
      {
        title: "Organization",
        fields: [
          company("Organization name", { required: true }),
          website(),
          one("Organization type", ["Nonprofit or charity", "School", "Faith group", "Community group", "Public agency", "Other"], { required: true }),
          file("Proof of nonprofit status"),
          long("Your mission", { required: true }),
          one("What are you applying for?", ["A project grant", "General operating support"], { required: true }),
        ],
      },
      {
        title: "Contact",
        fields: [
          fullName("Contact name"),
          jobTitle(),
          email("Email"),
          phone(),
          address("Mailing address"),
          yesno("Have you had a grant from us before?"),
          text("Which grant, and when?", { show: when("Have you had a grant from us before?", "is", true) }),
        ],
        skip: go("What are you applying for?", "is", "General operating support", "Budget"),
      },
      {
        title: "Project",
        fields: [
          text("Project name", { required: true }),
          long("What will it do?", { required: true }),
          long("Who will it serve?", { required: true }),
          num("About how many people will it reach?", { min: 0 }),
          range("Project dates"),
        ],
      },
      {
        title: "Budget",
        fields: [
          money("Amount requested", { required: true }),
          money("Total budget for this work", { required: true }),
          one("Your organization's yearly budget", ["Under $100,000", "$100,000–$500,000", "$500,000–$1M", "$1M–$5M", "Over $5M"]),
          long("How will you use the money?", { required: true }),
          long("Other funding you have or have asked for"),
        ],
      },
      {
        title: "Outcomes",
        fields: [long("What will change because of this grant?", { required: true }), long("How will you measure success?", { required: true }), long("How will the work go on after the grant?")],
      },
      {
        title: "Uploads",
        fields: [files("Budget", { required: true }), file("Proof of nonprofit status"), file("Latest financial statement"), files("Letters of support")],
      },
      {
        title: "Certify",
        fields: [agree("The information in this application is true and complete."), agree("If funded, we will use the money as described."), text("Signer's name and title", { required: true }), sign("Signature")],
      },
    ],
    submit: "Send our application",
    end: ["Application received", "We'll announce decisions by email."],
  }),
  tpl("nonprofit.program-intake", "nonprofit", "Program intake", ["intake"], "Enroll people in services.", {
    fields: [long("What kind of help do you need?", { required: true }), num("People in household", { min: 1 }), files("Documents"), fullName(), email("Email", { required: false }), phone("Phone", { required: true })],
    submit: "Send my details",
    end: ["Received", "A caseworker will contact you."],
  }),
  tpl("nonprofit.event-rsvp", "nonprofit", "Event RSVP", ["registration"], "RSVP for the whole group, with a line for each guest.", {
    parts: [
      ["Will you come?",
        one("Can you make it?", ["Yes", "Sorry, no"], { required: true }),
        rows("Guests you're bringing", ["Guest's name", "Meal", "Allergies"], "Add a guest", { show: when("Can you make it?", "is", "Yes") }),
      ],
      ["You", text("A note for the hosts"), fullName(), email("Email")],
    ],
    submit: "RSVP", end: ["Thanks for letting us know", "We'll send details before the event."],
  }),
];

export const HR = [
  tpl("hr.job-application", "hr", "Job application", ["application"], "Collect resumes and the basics for any role.", {
    featured: true,
    version: 2,
    cover: { title: "Job application", text: "About 10 minutes. Have your resume ready.", button: "Start" },
    resume: true,
    copy: true,
    pages: [
      {
        title: "About you",
        fields: [fullName(), email("Email"), phone("Phone", { required: true }), text("Where are you based?", { placeholder: "City and country" }), url("LinkedIn profile"), url("Portfolio or website")],
      },
      {
        title: "The role",
        fields: [
          text("Role applying for", { required: true }),
          one("Type of work", ["Full-time", "Part-time", "Contract", "Internship"], { required: true }),
          one("Where would you like to work?", ["In the office", "Remote", "Hybrid", "Any of these"]),
          date("Earliest start date"),
          text("Pay you're looking for"),
          one("Years of experience in this kind of work", ["None yet", "Under 1 year", "1–3 years", "3–5 years", "5–10 years", "Over 10 years"], { required: true }),
        ],
        skip: go("Years of experience in this kind of work", "is", "None yet", "Education"),
      },
      {
        title: "Experience",
        fields: [
          text("Current or most recent employer", { required: true }),
          text("Your job title there"),
          yesno("Do you work there now?"),
          long("What did you do there?"),
          long("Other experience that fits this role"),
        ],
      },
      {
        title: "Education",
        fields: [
          one("Highest level of education", ["High school or equivalent", "Some college", "Associate degree", "Bachelor's degree", "Master's degree", "Doctorate", "Other"]),
          text("School"),
          text("Field of study"),
          text("Licenses or certifications"),
        ],
      },
      {
        title: "A few questions",
        fields: [
          long("Why this role?", { required: true }),
          long("What work are you most proud of?"),
          yesno("Are you allowed to work in this country?", { required: true }),
          yesno("Will you need visa sponsorship?"),
        ],
      },
      {
        title: "Uploads and consent",
        fields: [
          file("Resume", { required: true }),
          file("Cover letter"),
          files("Work samples"),
          agree("The information I gave is true and complete."),
          agree("You may keep my application on file for other roles.", { required: false }),
        ],
      },
    ],
    submit: "Apply",
    end: ["Application received", "We'll be in touch about next steps."],
  }),
  tpl("hr.onboarding", "hr", "Employee onboarding", ["intake"], "New-hire details before day one.", {
    internal: true,
    version: 2,
    cover: { title: "Welcome aboard", text: "About 10 minutes. Have your tax form and bank details ready.", button: "Start" },
    resume: true,
    copy: true,
    pages: [
      {
        title: "You",
        fields: [fullName(), text("Name you go by"), email("Personal email"), phone(), date("Date of birth", { required: true }), address("Home address", { required: true })],
      },
      {
        title: "Pay and tax",
        fields: [
          files("Tax form", { required: true }),
          one("How would you like to be paid?", ["Direct deposit", "Paper check"], { required: true }),
          text("Bank name", { show: when("How would you like to be paid?", "is", "Direct deposit") }),
          files("Direct deposit form", { show: when("How would you like to be paid?", "is", "Direct deposit") }),
        ],
      },
      {
        title: "Emergency contact",
        fields: [text("Name", { required: true }), text("How are they related to you?"), phone2("Their phone", { required: true }), email2("Their email")],
      },
      {
        title: "Equipment and access",
        fields: [
          one("Where will you work?", ["Office", "Remote", "Hybrid"], { required: true }),
          { kind: "address", label: "Where should we ship your equipment?", show: when("Where will you work?", "any", ["Remote", "Hybrid"]) },
          one("Computer you'd like", ["Mac", "Windows", "No preference"]),
          long("Tools or accounts you'll need"),
          one("Shirt size", ["XS", "S", "M", "L", "XL", "XXL"]),
        ],
      },
      {
        title: "Policies",
        fields: [
          agree("I have read the employee handbook."),
          agree("I have read the code of conduct."),
          agree("I have read the IT and security policy."),
          yesno("May we share your photo and name on our team page?"),
        ],
      },
      {
        title: "Sign",
        fields: [agree("The information I gave is true and complete."), sign("Signature"), date("Today's date", { required: true })],
      },
    ],
    submit: "Finish my onboarding",
    end: ["All set", "See you on your first day."],
  }),
  tpl("hr.engagement", "hr", "Employee engagement survey", ["survey"], "An anonymous pulse on how people feel.", {
    internal: true,
    version: 2,
    cover: { title: "Employee engagement survey", text: "About 5 minutes. Your answers are anonymous.", button: "Start" },
    pages: [
      {
        title: "Work",
        fields: [
          matrix("Your work", ["I know what's expected of me", "I have what I need to do my job", "My work feels meaningful", "My workload is manageable"], AGREE5, { required: true }),
          scale("How happy are you at work?", "Not happy", "Very happy", { required: true }),
          long("What gets in the way of your work?"),
        ],
      },
      {
        title: "Team",
        fields: [
          matrix("Your team", ["People on my team help each other", "I can speak up without worry", "We share information openly", "I feel respected"], AGREE5, { required: true }),
          long("What would help your team work better together?"),
          yesno("Do you report to a manager?", { required: true }),
        ],
        skip: go("Do you report to a manager?", "is", false, "Growth"),
      },
      {
        title: "Manager",
        fields: [
          matrix("Your manager", ["My manager supports me", "I get useful feedback", "My manager notices good work", "I can bring problems to my manager"], AGREE5, { required: true }),
          one("How often do you meet one to one?", ["Weekly", "Every two weeks", "Monthly", "Rarely", "Never"]),
          long("What should your manager keep doing or change?"),
        ],
      },
      {
        title: "Growth",
        fields: [
          matrix("Your growth", ["I'm learning new skills", "I see a future here", "I know how to move up", "I get the training I need"], AGREE5, { required: true }),
          yesno("Have you talked about your goals with someone here this year?"),
          long("What would help you grow here?"),
        ],
      },
      {
        title: "Wellbeing",
        fields: [
          matrix("Your wellbeing", ["I can balance work and life", "My stress at work is manageable", "I can take time off when I need it"], AGREE5, { required: true }),
          one("How often do you work past your usual hours?", ["Rarely", "Sometimes", "Often", "Almost always"]),
          long("What would help your wellbeing at work?"),
        ],
      },
      {
        title: "Comments",
        fields: [nps("How likely are you to recommend working here?", { required: true }), long("What would make work better?"), long("Anything else you'd like to share?")],
      },
    ],
    submit: "Send my answers",
    end: ["Thank you", "Your answers are anonymous."],
  }),
  tpl("hr.exit-interview", "hr", "Exit interview", ["survey", "feedback"], "Learn why people leave.", {
    internal: true,
    fields: [one("Main reason for leaving", ["Pay", "Growth", "Manager", "Workload", "Relocation", "Other"], { required: true }), stars("Rate your manager"), yesno("Would you work here again?"), long("What should we change?")],
    submit: "Send my answers",
    end: ["Thank you", "We wish you the best."],
  }),
  tpl("hr.time-off", "hr", "Time-off request", ["request"], "Ask for days off in two sentences.", {
    internal: true,
    parts: [
      ["Your days",
        date("First day off", { required: true, key: "from" }), date("Back at work", { required: true, key: "back" }),
        drop("Kind of leave", ["vacation", "a sick day", "family", "something else"], { required: true, key: "kind", placeholder: "kind of leave" }),
      ],
      ["Your cover", text("Who's covering", { key: "cover", placeholder: "a teammate" }), fullName(), email("Email")],
    ],
    say: ["I'd like to be off from {from} and back on {back}, for {kind}.", "{cover} will cover my work.", "I'm {name}, at {email}."],
    submit: "Request my time off",
    end: ["Request sent", "Your manager will reply."],
  }),
  tpl("hr.360-feedback", "hr", "360 feedback", ["survey", "feedback"], "Peer feedback on strengths and growth.", {
    internal: true,
    fields: [text("Who is this about?", { required: true }), matrix("Rate", ["Communication", "Quality of work", "Teamwork", "Ownership"], ["Needs work", "Meets", "Exceeds"], { required: true }), long("Strengths"), long("Areas to grow")],
    submit: "Send my feedback",
    end: ["Thanks", "Your feedback is shared without your name."],
  }),
  tpl("hr.interview-feedback", "hr", "Interview feedback", ["survey"], "Structured scorecards after interviews.", {
    internal: true,
    fields: [text("Candidate", { required: true }), text("Role", { required: true }), matrix("Scores", ["Skills", "Experience", "Communication", "Culture add"], ["1", "2", "3", "4", "5"], { required: true }), one("Decision", ["Strong yes", "Yes", "No", "Strong no"], { required: true }), long("Notes")],
    submit: "Save my feedback",
    end: ["Saved", "Thanks for the scorecard."],
  }),
  tpl("hr.referral", "hr", "Employee referral", ["application"], "Let your team refer candidates.", {
    internal: true,
    fields: [text("Candidate name", { required: true }), text("Role", { required: true }), long("How do you know them?"), file("Resume"), fullName("Your name"), email("Your email")],
    submit: "Refer this person",
    end: ["Thanks for the referral", "Recruiting will reach out to the candidate."],
  }),
];

export const IT = [
  tpl("it.assessment", "it", "IT assessment request", ["lead", "request"], "Qualify businesses for managed IT.", {
    featured: true,
    fields: [num("Users", { required: true, min: 1, save: "users" }), num("Locations", { min: 1 }), text("Current IT provider"), many("Biggest issues", ["Slow computers", "Security worries", "Downtime", "Backups", "Email problems", "Cost"]), fullName(), email(), company(undefined, { required: true }), phone()],
    submit: "Request my assessment",
    end: { title: "Thanks", text: "We'll reach out within one business day to set up your free assessment." },
  }),
  tpl("it.support-ticket", "it", "Support ticket", ["request"], "Clear tickets with device and urgency.", {
    fields: [drop("Device", ["Windows PC", "Mac", "Phone", "Printer", "Network", "Other"], { required: true }), long("Issue", { required: true }), one("Urgency", ["Low", "Normal", "High", "Everything is down"], { required: true }), file("Screenshot"), fullName(), email("Email"), company()],
    submit: "Open a ticket",
    end: ["Ticket created", "A technician will respond shortly."],
  }),
  tpl("it.security-quiz", "it", "Security readiness quiz", ["quiz", "lead"], "A scored quiz that opens security conversations.", {
    fields: [
      yesno("Do all staff use multi-factor sign-in?", { required: true, points: [1, 0], options: ["Yes", "No"] }),
      yesno("Are backups tested every month?", { required: true, points: [1, 0], options: ["Yes", "No"] }),
      yesno("Do you train staff to spot phishing?", { required: true, points: [1, 0], options: ["Yes", "No"] }),
      yesno("Are computers updated automatically?", { required: true, points: [1, 0], options: ["Yes", "No"] }),
      yesno("Do you have a written incident plan?", { required: true, points: [1, 0], options: ["Yes", "No"] }),
      email(),
      company(),
    ],
    submit: "See my score",
    end: {
      title: "Your security score",
      text: "",
      score: [
        { min: 5, title: "Well protected", text: "You've covered the basics. Let's look at the next layer." },
        { min: 3, title: "Some gaps", text: "A few fixes would cut your risk a lot." },
        { min: 0, title: "At risk", text: "Let's close the biggest gaps first." },
      ],
    },
  }),
  tpl("it.cloud-migration", "it", "Cloud migration intake", ["intake", "lead"], "Scope a move to the cloud.", {
    fields: [long("Current setup", { required: true }), text("Main apps"), one("Data size", ["Under 1 TB", "1–10 TB", "10–100 TB", "Over 100 TB"]), date("Deadline"), fullName(), email(), company(undefined, { required: true })],
    submit: "Plan our migration",
    end: { title: "Thanks", text: "We'll reach out within one business day to set up a planning call." },
  }),
];
