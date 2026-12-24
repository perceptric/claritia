// Wave 3, plain multi-page forms (docs/template-wave3-plan.md Part 3): 3 to 6 titled pages, no welcome screen or
// photo. Feedback, Quizzes, Intake, Operations and Consent.
import type { FormTemplate } from "../types.ts";
import { address, AGREE5, agree, company, date, email, email2, file, files, fullName, go, jobTitle, long, many, matrix, nps, one, phone, range, scale, sign, stars, TEAM_SIZE, text, time, tpl, url, website, when, yesno, terms } from "./build.ts";

const ADDED = "2026-11-08";
const OPT_EMAIL = () => email2("Email, if you would like a reply");

export const WAVE3_MULTIPAGE_B: FormTemplate[] = [
  // Feedback and surveys
  tpl("general.csat-survey-sections", "general", "Sectioned customer satisfaction survey", ["survey", "feedback"], "Measure customer satisfaction with your product, service and value.", {
    cats: "csat survey",
    teams: "success support",
    added: ADDED,
    also: ["retail", "saas"],
    pages: [
      { title: "Overall satisfaction", fields: [scale("How satisfied are you overall?", "Not at all", "Very", { required: true }), one("How long have you been a customer?", ["Under 6 months", "6 to 12 months", "1 to 3 years", "Over 3 years"])] },
      { title: "Product", fields: [stars("Product quality", { required: true }), stars("Ease of use"), text("What improvements would you suggest?")] },
      { title: "Service", fields: [yesno("Have you contacted us for assistance?", { key: "helped" }), stars("How helpful was our team?", { show: when("helped", "is", true) }), stars("How would you rate our response time?", { show: when("helped", "is", true) })] },
      { title: "Value", fields: [scale("Is the product worth the price you pay?", "No", "Yes", { required: true }), nps("How likely are you to recommend us?"), OPT_EMAIL()] },
    ],
    submit: "Submit survey",
    end: ["Thank you for your feedback", "Your responses help us improve."],
  }),
  tpl("saas.product-feedback-feature-pages", "saas", "Product feedback with feature pages", ["feedback"], "Collect ratings of product features, suggestions and overall satisfaction from users.", {
    cats: "product-feedback survey",
    teams: "product",
    added: ADDED,
    pages: [
      { title: "About you", fields: [email(), one("Your role", ["Admin", "Daily user", "Occasional user", "Buyer"], { required: true }), one("Team size", TEAM_SIZE)] },
      { title: "Features", fields: [matrix("How useful is each feature?", ["Dashboard", "Reports", "Integrations", "Mobile app"], ["Not useful", "Somewhat useful", "Very useful", "I do not use this"], { required: true })] },
      { title: "Suggestions", fields: [long("What features would you like us to add?"), text("What features would you remove?")] },
      { title: "Overall experience", fields: [nps("How likely are you to recommend us?", { required: true }), yesno("Would you be willing to join a 20-minute research call?")] },
    ],
    submit: "Submit feedback",
    end: ["Thank you for your feedback", "Our product team reads every response."],
  }),
  tpl("saas.bug-report-steps-environment", "saas", "Bug report with steps and environment", ["request"], "Collect a description of the problem, steps to reproduce it and device details.", {
    cats: "bug-report request",
    teams: "support product",
    added: ADDED,
    also: ["it"],
    pages: [
      { title: "Problem description", fields: [text("Summary of the problem", { required: true }), one("How severe is the problem?", ["Minor inconvenience", "Difficult to work around", "Blocks my work", "Data is lost or incorrect"], { required: true }), url("Page where the problem occurred")] },
      { title: "Steps", fields: [long("Steps to reproduce the problem", { required: true, placeholder: "1. Open...\n2. Click...\n3. See..." }), long("What did you expect to happen?"), long("What happened instead?", { required: true })] },
      { title: "Environment", fields: [one("Device", ["Computer", "Phone", "Tablet"], { required: true }), one("Browser", ["Chrome", "Safari", "Firefox", "Edge", "Our app"]), text("Version or operating system")] },
      { title: "Attachments and follow-up", fields: [files("Screenshots or video"), email(), yesno("May we contact you with questions?")] },
    ],
    submit: "Submit bug report",
    end: ["Thank you for your report", "We will email you when the problem is fixed."],
  }),
  tpl("hr.exit-interview-pages", "hr", "Exit interview in parts", ["feedback"], "Learn why an employee is leaving and gather feedback on their role and team.", {
    cats: "exit offboarding",
    teams: "hr",
    added: ADDED,
    internal: true,
    pages: [
      { title: "Your departure", fields: [date("Last day of employment", { required: true }), one("What is your primary reason for leaving?", ["New position", "Compensation", "Career growth", "Relationship with manager", "Relocation", "Other"], { required: true }), text("Where will you be working next, if you wish to share?")] },
      { title: "Your role", fields: [scale("Did the role match the description you were given?", "No", "Yes"), scale("Did you have the resources you needed?", "No", "Yes"), long("What might have encouraged you to stay?")] },
      { title: "Your team", fields: [one("My manager supported me", AGREE5), one("I felt part of the team", AGREE5), long("Is there anything about your team you would like to share?")] },
      { title: "Final comments", fields: [yesno("Would you consider returning in the future?"), yesno("Would you recommend us as an employer?"), long("Do you have any other comments?")] },
    ],
    submit: "Submit responses",
    end: ["Thank you for your feedback", "Your responses are kept private within HR."],
  }),
  tpl("hr.engagement-survey-parts", "hr", "Four-part engagement survey", ["survey"], "Measure how employees feel about their work, growth, team and wellbeing.", {
    cats: "engagement survey",
    teams: "hr",
    added: ADDED,
    internal: true,
    also: ["general"],
    pages: [
      { title: "Your work", fields: [matrix("How much do you agree?", ["My work matters", "I know what is expected of me", "I have the tools I need"], AGREE5, { required: true })] },
      { title: "Growth and development", fields: [matrix("How much do you agree?", ["I am learning in my role", "I can see a path for advancement here", "I get useful feedback"], AGREE5, { required: true })] },
      { title: "Team", fields: [matrix("How much do you agree?", ["My team works well together", "I trust my manager", "I feel that my opinions are heard"], AGREE5, { required: true })] },
      { title: "Wellbeing", fields: [scale("How is your workload?", "Too light", "Too heavy"), scale("How would you rate your stress level at work?", "Very low", "Very high"), long("What is one change you would recommend?")] },
    ],
    submit: "Submit survey",
    end: ["Thank you for your feedback", "Your responses are anonymous."],
  }),
  tpl("general.market-research-survey", "general", "Market research survey", ["survey"], "Research customers' backgrounds, current tools, needs and price expectations.", {
    cats: "market-research survey",
    teams: "marketing founders",
    added: ADDED,
    also: ["saas", "ecommerce"],
    pages: [
      { title: "About you", fields: [one("Age range", ["Under 25", "25 to 34", "35 to 49", "50 to 64", "65 or older"], { required: true }), one("Which best describes you?", ["Business owner", "Employee", "Freelancer", "Student", "Retired"]), text("Country")] },
      { title: "Current solution", fields: [many("What do you currently use?", ["Paid app", "Free app", "Spreadsheets", "Pen and paper", "Nothing"], { required: true }), stars("How satisfied are you with your current solution?")] },
      { title: "Your needs", fields: [long("What is your greatest challenge today?", { required: true }), many("Essential features", ["Low price", "Ease of learning", "Mobile access", "Good support", "Privacy"])] },
      { title: "Pricing", fields: [one("How much would you expect to pay per month?", ["Nothing", "Under $10", "$10 to $30", "$30 to $100", "Over $100"], { required: true }), OPT_EMAIL()] },
    ],
    submit: "Submit survey",
    end: ["Thank you for your participation", "Your responses will help us build a product that meets your needs."],
  }),

  // Quizzes and assessments
  tpl("general.personality-quiz-parts", "general", "Three-part personality quiz", ["quiz", "lead"], "Offer a short quiz on work style, social style and decision-making.", {
    cats: "personality quiz",
    teams: "marketing hr",
    added: ADDED,
    also: ["coaching"],
    pages: [
      { title: "Work style", fields: [one("How do you prefer your day to be?", ["Planned", "Partly planned", "Unplanned"], { required: true, points: [0, 1, 2] }), one("How do you usually start a new project?", ["Making a list", "Discussing it with others", "Starting right away"], { required: true, points: [0, 1, 2] })] },
      { title: "Social style", fields: [one("What do you usually do at a party?", ["Stay with a few friends", "Meet a few new people", "Talk to everyone"], { required: true, points: [0, 1, 2] }), one("How do you prefer to unwind after a long week?", ["Rest on my own", "Spend time with a friend", "Go out with a group"], { required: true, points: [0, 1, 2] })] },
      { title: "Decision-making style", fields: [one("How do you approach major decisions?", ["Take time to consider", "Ask others for advice", "Follow my instincts"], { required: true, points: [0, 1, 2] }), one("How does change make you feel?", ["Uneasy", "Curious", "Excited"], { required: true, points: [0, 1, 2] })] },
      { title: "Your result", fields: [text("First name"), email("Email")] },
    ],
    submit: "View results",
    end: { title: "Your personality type", text: "", score: [{ min: 9, title: "The Spark", text: "You act quickly, enjoy new experiences and bring energy to those around you." }, { min: 5, title: "The Bridge", text: "You balance plans and people, and you help others get along." }, { min: 0, title: "The Anchor", text: "You think things through and keep others steady." }] },
  }),
  tpl("ecommerce.product-finder-follow-up", "ecommerce", "Product finder with follow-up questions", ["quiz", "lead"], "Recommend a product based on who will use it, how it will be used and the budget.", {
    cats: "product-finder quiz",
    teams: "sales marketing",
    added: ADDED,
    also: ["retail"],
    pages: [
      { title: "Recipient", fields: [one("Who are you shopping for?", ["Myself", "Someone else, as a gift"], { required: true, key: "who" }), one("Level of experience", ["Beginner", "Some experience", "Experienced"], { required: true, points: [0, 1, 2] })], skip: go("who", "is", "Myself", "Intended use") },
      { title: "Gift details", fields: [text("Who will receive the gift?"), one("Recipient's age range", ["Under 18", "18 to 34", "35 to 54", "55 or older"]), date("Date needed")] },
      { title: "Intended use", fields: [one("How often will the product be used?", ["Occasionally", "Weekly", "Every day"], { required: true, points: [0, 1, 2] }), many("Where will the product be used?", ["Home", "Work", "Travel", "Outdoors"])] },
      { title: "Budget", fields: [one("Budget", ["Under $50", "$50 to $150", "Over $150"], { required: true, points: [0, 1, 2] }), email("Email")] },
    ],
    submit: "View recommendation",
    end: { title: "Your recommended product", text: "", score: [{ min: 5, title: "The Pro", text: "Our top pick for daily use." }, { min: 3, title: "The Plus", text: "An upgraded option at a moderate price." }, { min: 0, title: "The Starter", text: "A simple option that is well suited to beginners." }] },
  }),

  // Intake and onboarding
  tpl("hr.employee-onboarding-packet", "hr", "Employee onboarding packet", ["intake"], "Collect personal details, payroll information, an emergency contact and policy consent.", {
    cats: "employee-onboarding intake",
    teams: "hr",
    added: ADDED,
    internal: true,
    also: ["general"],
    resume: true,
    pages: [
      { title: "About you", fields: [fullName("Legal name"), text("Preferred name"), email("Personal email"), phone("Phone", { required: true }), address("Home address", { required: true })] },
      { title: "Payroll information", fields: [one("Preferred payment method", ["Direct deposit", "Check"], { required: true, key: "pay" }), text("Bank name", { show: when("pay", "is", "Direct deposit") }), file("Voided check or bank letter", { show: when("pay", "is", "Direct deposit") })] },
      { title: "Emergency contact", fields: [text("Name", { required: true, key: "ec_name" }), { kind: "phone", label: "Emergency contact's phone", required: true, key: "ec_phone" }, text("Emergency contact's relationship to you")] },
      { title: "Your first day", fields: [one("Shirt size", ["S", "M", "L", "XL", "XXL"]), text("Dietary requirements for team lunches"), many("Equipment needed", ["Laptop", "Phone", "Badge", "Parking pass"])] },
      { title: "Policies", fields: [agree("I have read the employee handbook."), agree("I agree to the code of conduct."), sign("Signature")] },
    ],
    submit: "Submit onboarding packet",
    end: ["Your onboarding packet has been received", "HR will email you a plan for your first day."],
  }),
  tpl("hr.offboarding-handover", "hr", "Offboarding with handover", ["intake"], "Record a departing employee's open work, accounts and equipment to be returned.", {
    cats: "offboarding request",
    teams: "hr it",
    added: ADDED,
    internal: true,
    pages: [
      { title: "About you", fields: [fullName(), email(), text("Team"), date("Last day of employment", { required: true })] },
      { title: "Handover", fields: [long("Open work and the person taking over each item", { required: true }), text("Where are your work files stored?"), text("Who should clients contact after your departure?")] },
      { title: "Accounts", fields: [many("Accounts to be closed", ["Email", "Chat", "Shared drives", "Sales tools", "Admin access"]), long("Person receiving your keys and shared logins")] },
      { title: "Equipment", fields: [many("Items to be returned", ["Laptop", "Phone", "Badge", "Keys", "Card"], { required: true }), one("How will you return your equipment?", ["In person", "By mail"], { required: true, key: "how" }), address("Shipping address for the return box", { show: when("how", "is", "By mail") })] },
    ],
    submit: "Submit handover",
    end: ["Your handover has been received", "HR and IT will email you the final steps."],
  }),
  tpl("agency.detailed-project-brief", "agency", "Detailed project brief", ["intake", "request"], "Collect the goals, audience, scope, timing and budget of a new client project.", {
    cats: "brief intake",
    teams: "sales success",
    added: ADDED,
    also: ["creative", "media"],
    pages: [
      { title: "Goals", fields: [long("What is the purpose of this project?", { required: true }), text("How will you measure success?")] },
      { title: "Audience", fields: [long("Who is the target audience?", { required: true }), text("Brands or work you admire")] },
      { title: "Scope", fields: [many("Which services do you need?", ["Strategy", "Design", "Writing", "Video", "Website", "Ads"], { required: true }), files("Reference files or examples")] },
      { title: "Timing and budget", fields: [date("Target launch date"), one("Project budget", ["Under $5,000", "$5,000 to $15,000", "$15,000 to $50,000", "Over $50,000"], { required: true }), text("Who will give final approval?")] },
      { title: "About you", fields: [fullName(), email(), company(), website()] },
    ],
    submit: "Submit brief",
    end: ["Your project brief has been received", "We will reply with questions or a proposal."],
  }),
  tpl("consulting.client-onboarding-access-billing", "consulting", "Client onboarding with access and billing", ["intake"], "Collect contacts, tool access and billing details from a new consulting client.", {
    cats: "client-onboarding intake",
    teams: "success finance",
    added: ADDED,
    also: ["agency", "accounting"],
    resume: true,
    pages: [
      { title: "Contacts", fields: [fullName("Primary contact"), email(), phone(), jobTitle(), text("Other contacts to include")] },
      { title: "Tool access", fields: [many("Tools we will need to access", ["Website", "Analytics", "Ad accounts", "Email platform", "Shared drive"], { key: "tools_well_need_access_to" }), long("Is there anything we should leave unchanged?", { show: when("Tools we will need to access", "answered") })] },
      { title: "Billing details", fields: [company("Legal company name", { required: true }), address("Billing address", { required: true }), email2("Billing email", { required: true }), text("PO number")] },
      { title: "Kickoff", fields: [date("Preferred kickoff date"), long("Top goals for the first 90 days", { required: true }), agree("I agree to the service terms.")] },
    ],
    submit: "Submit onboarding form",
    end: ["Your onboarding form has been received", "We will email you to schedule the kickoff meeting."],
  }),

  // Operations
  tpl("general.incident-investigation", "general", "Incident investigation", ["request"], "Record the details of an incident, the people involved, its cause and corrective actions.", {
    cats: "incident report",
    teams: "operations hr",
    added: ADDED,
    internal: true,
    also: ["construction", "manufacturing"],
    pages: [
      { title: "Incident details", fields: [date("Date of incident", { required: true, half: true }), time("Time of incident", { half: true }), text("Location of incident", { required: true }), one("Type of incident", ["Injury", "Near miss", "Property damage", "Security", "Other"], { required: true, key: "kind" })] },
      { title: "People involved", fields: [long("Who was involved?", { required: true }), long("Witnesses"), yesno("Did anyone require medical care?", { show: when("kind", "is", "Injury") })] },
      { title: "Description of events", fields: [long("Please describe the events in the order they occurred", { required: true }), files("Photos")] },
      { title: "Cause", fields: [many("Contributing causes", ["Equipment", "Training", "Process", "Time pressure", "Weather", "Other"]), long("Root cause")] },
      { title: "Corrective action", fields: [long("What corrective action will be taken?", { required: true }), text("Person responsible"), date("Target completion date"), text("Investigated by", { required: true })] },
    ],
    submit: "Submit investigation",
    end: ["Your investigation has been saved", "The report has been filed."],
  }),
  tpl("hr.time-off-coverage", "hr", "Time-off request with coverage", ["request"], "Let employees request time off and arrange coverage for their work.", {
    cats: "time-off request",
    teams: "hr operations",
    added: ADDED,
    internal: true,
    also: ["general"],
    pages: [
      { title: "About you", fields: [fullName(), email(), text("Team"), text("Manager", { required: true })] },
      { title: "Dates", fields: [range("Dates requested", { required: true }), one("Type of leave", ["Vacation", "Sick", "Personal", "Parental", "Unpaid"], { required: true }), yesno("Does your request include any half days?")] },
      { title: "Coverage", fields: [text("Who will cover your work?", { required: true }), long("Information your colleague will need"), yesno("Will you be checking messages while away?")] },
    ],
    submit: "Request time off",
    end: ["Your time-off request has been sent", "Your manager will respond by email."],
  }),
  tpl("it.onboarding-request", "it", "IT onboarding request", ["request"], "Request the accounts, hardware and access a new team member will need.", {
    cats: "it-request employee-onboarding",
    teams: "it hr",
    added: ADDED,
    internal: true,
    pages: [
      { title: "New team member", fields: [text("Name", { required: true }), jobTitle(), text("Team"), date("Start date", { required: true })] },
      { title: "Hardware", fields: [one("Laptop", ["Mac", "Windows", "None"], { required: true }), many("Additional equipment", ["Monitor", "Headset", "Phone", "Keyboard and mouse"]), address("Shipping address")] },
      { title: "Accounts needed", fields: [many("Accounts needed", ["Email", "Chat", "Video calls", "Shared drive", "Sales tools", "Code tools"], { required: true }), text("Email groups to join")] },
      { title: "Access", fields: [long("Folders or systems required"), text("Approving manager", { required: true }), email2("Manager's email")] },
    ],
    submit: "Submit setup request",
    end: ["Your setup request has been sent", "IT will email you when everything is ready."],
  }),
  tpl("manufacturing.equipment-inspection-area", "manufacturing", "Equipment inspection by area", ["request"], "Record inspection results for a machine's guards, power, fluids and wear.", {
    cats: "inspection checklist",
    teams: "operations",
    added: ADDED,
    internal: true,
    also: ["construction", "logistics"],
    pages: [
    { title: "Machine details", fields: [text("Machine or asset tag", { required: true }), text("Inspector", { required: true, half: true }), date("Date", { required: true, half: true })] },
    { title: "Guards and power", fields: [
      matrix("Guards and safety", ["Guards in place", "Emergency stop works", "Labels readable"], ["Pass", "Fail", "N/A"], { required: true }),
      matrix("Power and controls", ["Cords and plugs", "Controls respond", "Warning lights"], ["Pass", "Fail", "N/A"], { required: true }),
    ] },
    { title: "Fluids and wear", fields: [
      matrix("Fluids and wear", ["Oil level", "No leaks", "Belts and chains", "Bearings"], ["Pass", "Fail", "N/A"], { required: true }),
    ] },
    { title: "Inspection result", fields: [one("Overall result", ["Approved for operation", "Approved with caution", "Tagged out of service"], { required: true }), files("Photos"), long("Notes")] },
  ],
    submit: "Save inspection",
    end: ["Your inspection has been saved", "The inspection has been logged."],
  }),

  // Consent and legal
  tpl("general.data-request-identity-check", "general", "Data request with identity check", ["request"], "Collect a personal data request, proof of identity and the preferred response method.", {
    cats: "data-request request",
    teams: "support it",
    added: ADDED,
    also: ["saas", "ecommerce"],
    pages: [
      { title: "About you", fields: [fullName(), email("Email address associated with your account"), text("Country", { required: true }), phone()] },
      { title: "Your request", fields: [one("What would you like us to do?", ["Send me a copy of my data", "Delete my data", "Correct my data", "Stop selling my data"], { required: true }), long("Additional details")] },
      { title: "Identity check", fields: [text("Account or order number"), file("Photo ID or other proof of identity", { required: true }), yesno("Are you making this request on behalf of someone else?", { key: "other" }), file("Proof of your authority to act on their behalf", { show: when("other", "is", true) })] },
      { title: "Confirmation", fields: [one("Preferred response method", ["Email", "Mail"], { required: true }), agree("The information I have provided is true.")] },
    ],
    submit: "Submit request",
    end: ["Your request has been received", "We will email you within 30 days."],
  }),
  tpl("general.terms-acceptance-clauses", "general", "Terms acceptance with clauses by section", ["intake"], "Ask clients to accept your service, payment and privacy terms one section at a time.", {
    cats: "terms consent",
    teams: "operations sales",
    added: ADDED,
    also: ["saas", "agency"],
    pages: [
    { title: "Service", fields: [terms("Service", ["The services we provide are described in your order.", "Changes will be agreed in writing before we begin them.", "We will notify you in advance of planned downtime."]), agree("I accept the service terms.")] },
    { title: "Payment", fields: [terms("Payment", ["Invoices are due within 30 days.", "Late payments may pause the service.", "Prices may change with 60 days' notice."]), agree("I accept the payment terms.")] },
    { title: "Privacy", fields: [terms("Privacy", ["We keep only the data we need to run the service.", "We never sell your data.", "You may request a copy of your data or have it deleted."]), agree("I accept the privacy terms.")] },
    { title: "Signature and date", fields: [fullName(), email("Email"), company(), date("Date", { required: true }), sign("Signature")] },
  ],
    submit: "Accept and sign",
    end: ["Thank you", "We will email you a copy of the signed terms."],
  }),
];

