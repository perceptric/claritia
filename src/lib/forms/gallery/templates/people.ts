// Hospitality and travel, events, nonprofits, HR and recruiting, IT services.
import { fullName, email, phone, company, website, jobTitle, address, text, long, num, money, url, email2, phone2, one, many, drop, yesno, agree, matrix, stars, nps, scale, date, time, range, file, files, sign, products, rows, times, slider, when, AGREE5, go, tpl } from "./build.ts";
import { calc } from "./calcKit.ts";

const DIET = ["None", "Vegetarian", "Vegan", "Gluten free", "Halal", "Kosher", "Other"];

export const HOSPITALITY = [
  tpl("hospitality.group-booking", "hospitality", "Group booking / event inquiry", ["request", "lead"], "Collect the date, guest count and budget for private events and group stays.", {
    featured: true,
    fields: [
      drop("Occasion", ["Wedding", "Corporate event", "Birthday celebration", "Group stay", "Other"], { required: true }),
      date("Event date", { required: true }),
      num("Number of guests", { required: true, min: 1 }),
      one("Budget", ["Under $2,000", "$2,000–$10,000", "$10,000–$50,000", "Over $50,000"], { save: "budget" }),
      fullName(),
      email("Email"),
      phone(),
      long("Additional details", { key: "tell_us_more" }),
    ],
    submit: "Submit inquiry",
    end: { title: "Your inquiry has been received", text: "We will contact you within one business day to arrange a call with our events team." },
  }),
  tpl("hospitality.catering", "food", "Catering request", ["request", "order"], "Collect the date, guest count, service style and dietary needs for catering.", {
    fields: [date("Event date", { required: true }), time("Serving time"), num("Expected number of guests", { required: true, min: 1 }), one("Service style", ["Buffet", "Plated", "Family style", "Drop-off delivery"], { key: "style", required: true }), many("Dietary requirements", DIET), fullName(), email("Email"), phone()],
    submit: "Request catering",
    end: ["Your catering request has been received", "We will send you menu options and a quote."],
  }),
  tpl("hospitality.guest-feedback", "hospitality", "Guest feedback", ["feedback", "survey"], "Collect guests' ratings and comments after each stay.", {
    fields: [range("Dates of your stay"), stars("Overall rating", { required: true }), matrix("How would you rate each part of your stay?", ["Room", "Cleanliness", "Staff", "Food", "Value for money"], ["Poor", "Fair", "Good", "Excellent"], { key: "rate_your_stay" }), long("Additional comments", { key: "comments" }), email("Email", { required: false })],
    submit: "Submit feedback",
    end: ["Thank you for your feedback", "We look forward to welcoming you again."],
  }),
  tpl("hospitality.travel-inquiry", "hospitality", "Travel inquiry", ["request", "lead"], "Collect the destination, dates, budget and interests needed to plan a trip.", {
    fields: [text("Destination", { required: true }), range("Travel dates", { required: true }), num("Number of travelers", { key: "travelers", required: true, min: 1 }), money("Budget per person"), many("Travel interests", ["Beaches", "Culture", "Food", "Adventure", "Relaxation", "Family activities"], { key: "interests" }), fullName(), email("Email")],
    submit: "Submit inquiry",
    end: { title: "Your travel inquiry has been received", text: "We will contact you within one business day to arrange a call to plan your trip." },
  }),
  tpl("hospitality.reservation", "food", "Reservation request", ["booking"], "Let guests request a table by date, time, party size and seating preference.", {
    kind: "tap",
    parts: [
      ["Your table",
        date("Reservation date", { required: true }), one("Number of guests", ["1", "2", "3", "4", "5", "6 or more"], { required: true }),
        one("Preferred time", ["5:30", "6:30", "7:30", "8:30"], { required: true }), one("Where would you like to sit?", ["Indoors", "On the patio", "At the bar", "No preference"]),
      ],
      ["Your details", text("Special requests, such as a birthday, an allergy or a high chair"), fullName(), phone("Phone", { required: true }), email("Email")],
    ],
    submit: "Request table", end: ["Your reservation request has been received", "We will confirm your table by text message."],
  }),
];

export const EVENTS = [
  tpl("events.registration", "events", "Event registration", ["registration", "lead"], "Register attendees with ticket choices, dietary requirements and a total cost.", {
    featured: true,
    parts: [
      ["Your tickets",
        products("Ticket selection", { "General admission": 120, "VIP": 280, "Student": 45 }, { required: true, key: "tickets" }), drop("Dietary requirements", DIET),
        calc("Ticket total", "ticket_total", "ifempty({tickets}, 0)"),
      ],
      ["Your details", fullName(), email(), company(undefined, { half: true }), jobTitle(undefined, { half: true }), agree("I agree to the code of conduct.")],
    ],
    submit: "Register", end: ["Your registration is confirmed", "Your ticket will be sent to you by email."],
  }),
  tpl("events.speaker-application", "events", "Speaker application", ["application"], "Collect talk proposals, a biography and travel needs from prospective speakers.", {
    featured: true, comes: "multi",
    parts: [
      ["Proposed talks", rows("Talks you would like to propose", ["Title", "Length in minutes:number", "Intended audience"], "Add another talk", { required: true, max: 5 }), url("Video of a previous talk")],
      ["Speaker information", long("Short biography", { required: true }), file("Professional headshot"), yesno("Do you require travel expenses to be covered?"), fullName(), email(), company(), jobTitle()],
    ],
    submit: "Submit proposal",
    end: ["Your proposal has been received", "We will announce the selected speakers by email."],
  }),
  tpl("events.sponsor-inquiry", "events", "Sponsor inquiry", ["lead"], "Let sponsors select priced packages and share their sponsorship goals.", {
    parts: [
      ["Packages",
        products("Sponsor packages", { "Coffee bar": 1500, "Name badges": 2500, "Evening party": 6000, "Main stage": 10000 }, { required: true, key: "packs" }),
        calc("Sponsorship total", "sum", "ifempty({packs}, 0)"),
      ],
      ["Your goals", many("What are your sponsorship goals?", ["Lead generation", "Brand visibility", "Recruitment", "Customer engagement"]), long("Additional comments")],
      ["Your information", fullName(), email(), company("Company", { required: true }), website()],
    ],
    submit: "Submit inquiry",
    end: { title: "Your sponsorship inquiry has been received", text: "We will contact you within one business day to arrange a call with our partnerships team." },
  }),
  tpl("events.exhibitor", "events", "Exhibitor sign-up", ["registration", "order"], "Collect booth size, power needs and contact details from exhibitors.", {
    fields: [company(undefined, { required: true }), fullName("Booth contact"), email(), phone(), one("Booth size", ["10×10", "10×20", "20×20", "Custom"], { required: true }), yesno("Do you need electrical power at your booth?"), num("Staff members attending", { min: 1 })],
    submit: "Reserve booth",
    end: ["Your exhibitor sign-up has been received", "We will send you an exhibitor kit."],
  }),
  tpl("events.post-event", "events", "Post-event survey", ["survey", "feedback"], "Collect attendees' ratings and suggestions for improving future events.", {
    fields: [nps("How likely are you to attend again?", { required: true }), text("Which session did you find most valuable?", { key: "best_session" }), matrix("How would you rate each part of the event?", ["Speakers", "Venue", "Food", "Networking", "Organization"], ["Poor", "Fair", "Good", "Excellent"]), long("What could we improve?", { key: "what_should_we_change" }), email("Email", { required: false })],
    submit: "Submit feedback",
    end: ["Thank you for your feedback", "We hope to see you at our next event."],
  }),
  tpl("events.volunteer", "events", "Volunteer sign-up", ["registration"], "Let volunteers indicate which event roles they are willing to take on.", {
    parts: [
      ["The jobs", matrix("Which volunteer roles would you be willing to take on?", ["Welcome desk", "Event setup", "Food and beverage service", "Photography", "Event cleanup"], ["Yes", "If needed", "No"], { required: true })],
      ["Your information", one("T-shirt size", ["S", "M", "L", "XL"]), yesno("Are you 18 or older?", { required: true }), fullName(), email("Email"), phone()],
    ],
    submit: "Sign up to volunteer",
    end: ["Thank you for volunteering", "We will send your schedule one week before the event."],
  }),
  tpl("events.meeting-request", "events", "Meeting request at event", ["booking", "lead"], "Let attendees request a meeting by time, location and topic during an event.", {
    parts: [
      ["Time slot",
        times("When are you available to meet?", ["Day 1", "Day 2", "Day 3"], ["10 am", "Noon", "2 pm", "4 pm"], { required: true }),
        one("Where would you like to meet?", ["At your booth", "At the coffee bar", "In a quiet room"]),
      ],
      ["Your information", text("Topic of the meeting", { required: true }), fullName(), email(), company()],
    ],
    submit: "Request meeting",
    end: { title: "Your meeting request has been received", text: "We will contact you within one business day to arrange a time at the event." },
  }),
];

export const NONPROFIT = [
  tpl("nonprofit.volunteer", "nonprofit", "Volunteer application", ["application", "registration"], "Collect volunteers' interests, availability, experience and background check consent.", {
    featured: true,
    version: 2,
    resume: true,
    pages: [
      {
        title: "Personal information",
        fields: [fullName(), email("Email"), phone(), yesno("Are you 18 or older?", { required: true }), text("Emergency contact name and phone", { required: true })],
      },
      {
        title: "Interests",
        fields: [
          many("Interests", ["Events", "Mentoring", "Fundraising", "Office support", "Outreach", "Skilled work"], { required: true }),
          many("Which skills would you like to share?", ["Teaching", "Driving", "Languages", "Computer skills", "Cooking", "Building and repairs", "Other"]),
          long("Why would you like to volunteer with us?"),
          yesno("Have you volunteered before?", { required: true }),
        ],
      },
      {
        title: "Availability",
        fields: [
          many("Availability", ["Weekdays", "Evenings", "Weekends"], { required: true }),
          one("How often are you available to volunteer?", ["Once", "A few times a year", "Monthly", "Weekly"], { required: true }),
          date("Available start date"),
        ],
        skip: go("Have you volunteered before?", "is", false, "Background check"),
      },
      {
        title: "Volunteer experience",
        fields: [
          text("Where have you volunteered?", { required: true }),
          long("What were your responsibilities there?"),
          one("How long did you volunteer there?", ["Under 6 months", "6–12 months", "1–3 years", "Over 3 years"]),
          text("Reference from that organization (name and phone)"),
        ],
      },
      {
        title: "Background check",
        fields: [yesno("Do you agree to a background check if the role requires one?", { required: true }), agree("The information I have provided is true and complete."), sign("Signature")],
      },
    ],
    submit: "Submit application",
    end: ["Your application has been received", "Our volunteer team will contact you."],
  }),
  tpl("nonprofit.donation-pledge", "nonprofit", "Donation pledge", ["order", "lead"], "Let donors pledge a monthly gift and see the total over the full pledge period.", {
    kind: "sliders",
    parts: [
      ["Your pledge",
        slider("Monthly gift amount", 5, 500, { required: true, format: "money", step: 5, key: "monthly" }),
        slider("Number of months", 1, 36, { required: true, key: "months", unit: "months" }), calc("Total pledge amount", "pledge", "{monthly} * {months}"),
      ],
      ["Your information", yesno("Would you like to give in honor of someone?", { key: "give_in_honor_of_someone" }), text("Honoree's name", { show: when("Would you like to give in honor of someone?", "is", true) }), fullName(), email("Email")],
    ],
    submit: "Submit pledge", end: ["Thank you for your pledge", "We will send a receipt and instructions for completing your gift."],
  }),
  tpl("nonprofit.grant-application", "nonprofit", "Grant application", ["application"], "Collect grant proposals, budgets and supporting documents from applicants.", {
    version: 2,
    cover: { title: "Grant application", text: "This form takes about 20 minutes. Please have your budget and latest financial statement ready.", button: "Start" },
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
          long("Your organization's mission", { required: true }),
          one("What are you applying for?", ["Project grant", "General operating support"], { required: true }),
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
          yesno("Have you received a grant from us before?", { key: "have_you_had_a_grant" }),
          text("Which grant did you receive, and when?", { show: when("Have you received a grant from us before?", "is", true) }),
        ],
        skip: go("What are you applying for?", "is", "General operating support", "Budget"),
      },
      {
        title: "Project",
        fields: [
          text("Project name", { required: true }),
          long("What will the project accomplish?", { required: true }),
          long("Who will the project serve?", { required: true }),
          num("Estimated number of people reached", { min: 0 }),
          range("Project dates"),
        ],
      },
      {
        title: "Budget",
        fields: [
          money("Amount requested", { required: true }),
          money("Total budget for this work", { required: true }),
          one("Your organization's annual budget", ["Under $100,000", "$100,000–$500,000", "$500,000–$1M", "$1M–$5M", "Over $5M"]),
          long("How will the funds be used?", { required: true }),
          long("Other funding received or requested"),
        ],
      },
      {
        title: "Outcomes",
        fields: [long("What outcomes do you expect from this grant?", { required: true }), long("How will you measure success?", { required: true }), long("How will the work continue after the grant period?")],
      },
      {
        title: "Supporting documents",
        fields: [files("Budget", { required: true }), file("Proof of nonprofit status"), file("Latest financial statement"), files("Letters of support")],
      },
      {
        title: "Certification",
        fields: [agree("The information in this application is true and complete."), agree("If funded, we will use the funds as described."), text("Signer's name and title", { required: true }), sign("Signature")],
      },
    ],
    submit: "Submit application",
    end: ["Your application has been received", "We will announce decisions by email."],
  }),
  tpl("nonprofit.program-intake", "nonprofit", "Program intake", ["intake"], "Collect the household details and documents needed to enroll people in services.", {
    fields: [long("What type of assistance do you need?", { required: true }), num("Number of people in your household", { min: 1 }), files("Supporting documents", { key: "documents" }), fullName(), email("Email", { required: false }), phone("Phone", { required: true })],
    submit: "Submit information",
    end: ["Your information has been received", "A caseworker will contact you."],
  }),
  tpl("nonprofit.event-rsvp", "nonprofit", "Event RSVP", ["registration"], "Let invitees reply for their whole group, with a line for each guest.", {
    parts: [
      ["Attendance",
        one("Will you be able to attend?", ["Yes", "No"], { key: "can_you_make_it", required: true }),
        rows("Guests attending with you", ["Guest's name", "Meal", "Allergies"], "Add a guest", { show: when("Will you be able to attend?", "is", "Yes") }),
      ],
      ["Your information", text("Message for the hosts"), fullName(), email("Email")],
    ],
    submit: "Submit RSVP", end: ["Thank you for your reply", "We will send details before the event."],
  }),
];

export const HR = [
  tpl("hr.job-application", "hr", "Job application", ["application"], "Collect resumes, experience and qualifications from applicants for any role.", {
    featured: true,
    version: 2,
    cover: { title: "Job application", text: "This form takes about 10 minutes. Please have your resume ready.", button: "Start" },
    resume: true,
    copy: true,
    pages: [
      {
        title: "About you",
        fields: [fullName(), email("Email"), phone("Phone", { required: true }), text("Current location", { placeholder: "City and country" }), url("LinkedIn profile"), url("Portfolio or website")],
      },
      {
        title: "Role details",
        fields: [
          text("Role you are applying for", { required: true }),
          one("Type of work", ["Full-time", "Part-time", "Contract", "Internship"], { required: true }),
          one("Preferred work arrangement", ["On-site", "Remote", "Hybrid", "No preference"]),
          date("Earliest start date"),
          text("Desired compensation"),
          one("Years of experience in this type of work", ["No experience", "Under 1 year", "1–3 years", "3–5 years", "5–10 years", "Over 10 years"], { key: "years_of_experience_in_this", required: true }),
        ],
        skip: go("Years of experience in this type of work", "is", "No experience", "Education"),
      },
      {
        title: "Experience",
        fields: [
          text("Current or most recent employer", { required: true }),
          text("Job title"),
          yesno("Are you currently employed there?"),
          long("Main responsibilities"),
          long("Other relevant experience"),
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
        title: "Additional questions",
        fields: [
          long("Why are you interested in this role?", { required: true }),
          long("Which professional accomplishment are you most proud of?"),
          yesno("Are you legally authorized to work in this country?", { required: true }),
          yesno("Will you need visa sponsorship?"),
        ],
      },
      {
        title: "Uploads and consent",
        fields: [
          file("Resume", { required: true }),
          file("Cover letter"),
          files("Work samples"),
          agree("The information I have provided is true and complete."),
          agree("You may keep my application on file for other roles.", { required: false }),
        ],
      },
    ],
    submit: "Submit application",
    end: ["Your application has been received", "We will contact you about next steps."],
  }),
  tpl("hr.onboarding", "hr", "Employee onboarding", ["intake"], "Collect new-hire details, tax forms and equipment needs before the first day.", {
    internal: true,
    version: 2,
    cover: { title: "Welcome to the team", text: "This form takes about 10 minutes. Please have your tax form and bank details ready.", button: "Start" },
    resume: true,
    copy: true,
    pages: [
      {
        title: "Personal information",
        fields: [fullName(), text("Preferred name"), email("Personal email"), phone(), date("Date of birth", { required: true }), address("Home address", { required: true })],
      },
      {
        title: "Payment and tax",
        fields: [
          files("Tax form", { required: true }),
          one("How would you like to be paid?", ["Direct deposit", "Paper check"], { required: true }),
          text("Bank name", { show: when("How would you like to be paid?", "is", "Direct deposit") }),
          files("Direct deposit form", { show: when("How would you like to be paid?", "is", "Direct deposit") }),
        ],
      },
      {
        title: "Emergency contact",
        fields: [text("Name", { required: true }), text("Relationship to you"), phone2("Emergency contact's phone", { required: true }), email2("Emergency contact's email")],
      },
      {
        title: "Equipment and access",
        fields: [
          one("Work location", ["Office", "Remote", "Hybrid"], { key: "where_will_you_work", required: true }),
          { kind: "address", label: "Where should we ship your equipment?", show: when("Work location", "any", ["Remote", "Hybrid"]) },
          one("Preferred computer", ["Mac", "Windows", "No preference"]),
          long("Tools or accounts you will need"),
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
        title: "Review and sign",
        fields: [agree("The information I have provided is true and complete."), sign("Signature"), date("Today's date", { required: true })],
      },
    ],
    submit: "Submit onboarding form",
    end: ["Your onboarding form has been received", "We look forward to seeing you on your first day."],
  }),
  tpl("hr.engagement", "hr", "Employee engagement survey", ["survey"], "Survey employees anonymously about their work, team, manager, growth and wellbeing.", {
    internal: true,
    version: 2,
    cover: { title: "Employee engagement survey", text: "This survey takes about 5 minutes. Your answers are anonymous.", button: "Start" },
    pages: [
      {
        title: "Work",
        fields: [
          matrix("Your work", ["I know what's expected of me", "I have what I need to do my job", "My work feels meaningful", "My workload is manageable"], AGREE5, { required: true }),
          scale("How satisfied are you at work?", "Not satisfied", "Very satisfied", { required: true }),
          long("What obstacles do you face in your work?"),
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
          one("How often do you and your manager meet one-on-one?", ["Weekly", "Every two weeks", "Monthly", "Rarely", "Never"]),
          long("What should your manager continue doing or change?"),
        ],
      },
      {
        title: "Growth",
        fields: [
          matrix("Your growth", ["I'm learning new skills", "I see a future here", "I know how to advance in my career", "I get the training I need"], AGREE5, { required: true }),
          yesno("Have you discussed your goals with anyone here this year?"),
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
        fields: [nps("How likely are you to recommend working here?", { required: true }), long("What would improve your experience at work?"), long("Is there anything else you would like to share?")],
      },
    ],
    submit: "Submit survey",
    end: ["Thank you for your feedback", "Your answers are anonymous."],
  }),
  tpl("hr.exit-interview", "hr", "Exit interview", ["survey", "feedback"], "Learn why employees leave and what the organization could improve.", {
    internal: true,
    fields: [one("Primary reason for leaving", ["Compensation", "Career growth", "Management", "Workload", "Relocation", "Other"], { required: true }), stars("How would you rate your manager?", { key: "rate_your_manager" }), yesno("Would you consider working here again?"), long("What could we improve?", { key: "what_should_we_change" })],
    submit: "Submit feedback",
    end: ["Thank you for your feedback", "We wish you all the best."],
  }),
  tpl("hr.time-off", "hr", "Time-off request", ["request"], "Let employees request leave and name the colleague covering their work.", {
    internal: true,
    parts: [
      ["Your days",
        date("First day of leave", { required: true, key: "from" }), date("Return date", { required: true, key: "back" }),
        drop("Type of leave", ["vacation", "illness", "family reasons", "another reason"], { required: true, key: "kind", placeholder: "type of leave" }),
      ],
      ["Your cover", text("Colleague covering your work", { key: "cover", placeholder: "a colleague" }), fullName(), email("Email")],
    ],
    say: ["I would like to request time off from {from}, returning on {back}, for {kind}.", "{cover} will cover my work.", "My name is {name}, and my email is {email}."],
    submit: "Submit request",
    end: ["Your request has been sent", "Your manager will reply."],
  }),
  tpl("hr.360-feedback", "hr", "360 feedback", ["survey", "feedback"], "Collect peer feedback on a colleague's strengths and areas for growth.", {
    internal: true,
    fields: [text("Name of the colleague you are reviewing", { required: true }), matrix("Performance ratings", ["Communication", "Quality of work", "Teamwork", "Ownership"], ["Needs improvement", "Meets expectations", "Exceeds expectations"], { key: "rate", required: true }), long("Strengths"), long("Areas for growth")],
    submit: "Submit feedback",
    end: ["Thank you for your feedback", "Your feedback will be shared without your name."],
  }),
  tpl("hr.interview-feedback", "hr", "Interview feedback", ["survey"], "Collect a structured scorecard from each interviewer after an interview.", {
    internal: true,
    fields: [text("Candidate", { required: true }), text("Role", { required: true }), matrix("Scores", ["Skills", "Experience", "Communication", "Culture add"], ["1", "2", "3", "4", "5"], { required: true }), one("Hiring recommendation", ["Strong yes", "Yes", "No", "Strong no"], { key: "decision", required: true }), long("Additional notes")],
    submit: "Submit feedback",
    end: ["Your feedback has been saved", "Thank you for completing the scorecard."],
  }),
  tpl("hr.referral", "hr", "Employee referral", ["application"], "Let employees refer candidates for open roles.", {
    internal: true,
    fields: [text("Candidate name", { required: true }), text("Role", { required: true }), long("How do you know the candidate?", { key: "how_do_you_know_them" }), file("Resume"), fullName("Your name"), email("Your email")],
    submit: "Submit referral",
    end: ["Thank you for your referral", "Our recruiting team will contact the candidate."],
  }),
];

export const IT = [
  tpl("it.assessment", "it", "IT assessment request", ["lead", "request"], "Collect assessment requests from businesses considering managed IT services.", {
    featured: true,
    fields: [num("Number of users", { required: true, min: 1, save: "users" }), num("Number of locations", { min: 1 }), text("Current IT provider"), many("Main IT challenges", ["Slow computers", "Security concerns", "Downtime", "Backups", "Email problems", "Cost"], { key: "biggest_issues" }), fullName(), email(), company(undefined, { required: true }), phone()],
    submit: "Request assessment",
    end: { title: "Your assessment request has been received", text: "We will contact you within one business day to arrange your free assessment." },
  }),
  tpl("it.support-ticket", "it", "Support ticket", ["request"], "Collect support requests with the device, issue and urgency.", {
    fields: [drop("Device", ["Windows PC", "Mac", "Phone", "Printer", "Network", "Other"], { required: true }), long("Please describe the issue", { required: true }), one("Urgency", ["Low", "Normal", "High", "Critical, all systems down"], { required: true }), file("Screenshot"), fullName(), email("Email"), company()],
    submit: "Submit ticket",
    end: ["Your support ticket has been created", "A technician will respond shortly."],
  }),
  tpl("it.security-quiz", "it", "Security readiness quiz", ["quiz", "lead"], "Score a business's security practices to start a conversation about improvements.", {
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
        { min: 5, title: "Well protected", text: "You have the fundamentals in place. The next step is an additional layer of protection." },
        { min: 3, title: "Some improvements needed", text: "A few improvements would significantly reduce your risk." },
        { min: 0, title: "At risk", text: "We recommend addressing the most significant gaps first." },
      ],
    },
  }),
  tpl("it.cloud-migration", "it", "Cloud migration intake", ["intake", "lead"], "Collect the details needed to scope a move to the cloud.", {
    fields: [long("Current IT environment", { required: true }), text("Main applications"), one("Approximate data volume", ["Under 1 TB", "1–10 TB", "10–100 TB", "Over 100 TB"], { key: "data_size" }), date("Deadline"), fullName(), email(), company(undefined, { required: true })],
    submit: "Submit migration details",
    end: { title: "Your migration details have been received", text: "We will contact you within one business day to arrange a planning call." },
  }),
];
