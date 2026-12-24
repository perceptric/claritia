// Wave 3, simple forms: Intake and onboarding, Operations, and Consent and legal (docs/template-wave3-plan.md Part 2).
import { fullName, email, phone, company, jobTitle, text, long, num, money, url, one, many, drop, yesno, agree, matrix, stars, date, time, file, files, sign, products, table, rows, WEEK, times, slider, terms, tpl, quick } from "./build.ts";
import { calc } from "./calcKit.ts";

export const WAVE3_INTAKE = [
  // Intake
  tpl("general.two-minute-intake", "general", "Short client intake", ["intake"], "Learn whether a client is new, what they need and when they would like to begin.", {
    cats: "intake", teams: "operations success", also: ["consulting", "legal"], added: "2026-11-08", kind: "tap",
    parts: [
      ["Requirements",
        one("Have you worked with us before?", ["Yes", "No, I am a new client"], { required: true }),
        one("What is the reason for your inquiry?", ["Starting a new project", "Resolving an existing problem", "Getting a second opinion"], { required: true }),
        one("When would you like to begin?", ["As soon as possible", "Next month", "Later this year"]),
      ],
      ["Your information", text("Is there anything we should know before we begin?"), fullName(), email("Email"), phone()],
    ],
    submit: "Submit intake form", end: ["Your information has been received", "We will contact you to get started."],
  }),
  tpl("coaching.new-client-basics", "coaching", "New client basics", ["intake"], "Ask new coaching clients to rate key areas of life and choose where to begin.", {
    cats: "intake", teams: "care founders", also: ["wellness"], added: "2026-11-08",
    parts: [
      ["Your week", stars("How would you rate your work life?", { required: true }), stars("How would you rate your health?", { required: true }), stars("How would you rate your relationships with family and friends?", { required: true }), stars("How would you rate your finances?", { required: true })],
      ["Your start", text("Which area would you like to start with?", { required: true }), fullName(), email("Email")],
    ],
    submit: "Submit details", end: ["Thank you for your responses", "We will use this information in your first session."],
  }),
  quick("accounting.tax-intake-short", "accounting", "Short tax intake", ["intake"], "Collect a client's filing status and any major changes during the tax year.", "intake", "finance", [one("Filing status", ["Single", "Married filing jointly", "Married filing separately", "Head of household"], { required: true }), many("Changes this year", ["Started a new job", "Moved to a new home", "Had or adopted a child", "Started a business", "None of these"]), fullName(), email("Email")], "Submit tax information", ["Your tax information has been received", "We will email you a list of documents."]),

  // Client onboarding
  quick("agency.welcome-questions", "agency", "Welcome questions", ["intake"], "Collect a new client's primary contact and top goal before the project kickoff.", "client-onboarding", "success", [url("Website"), text("Top goal for the first 90 days", { required: true }), fullName("Primary contact"), email()], "Submit details", ["Welcome, and thank you for your details", "We will use this information for our kickoff meeting."], { also: ["consulting", "saas"] }),
  tpl("saas.setup-call-prep", "saas", "Setup call preparation", ["intake"], "Check a customer's progress on key tasks before their setup call.", {
    cats: "client-onboarding", teams: "success", added: "2026-11-08",
    parts: [
      ["Before the call",
        matrix("What is the status of each task?", ["Admin account created", "Data exported from the previous tool", "Teammates invited", "Goals agreed"], ["Completed", "In progress", "Help needed"], { required: true }),
      ],
      ["The call", text("Which feature would you like to set up first?", { required: true }), email()],
    ],
    submit: "Submit status", end: ["Thank you for your update", "We will use this information to prepare for your call."],
  }),
  quick("finance.new-client-checklist", "finance", "New client checklist", ["intake"], "Collect the accounts a new client would like to transfer and a recent statement.", "client-onboarding", "finance success", [many("Accounts to transfer", ["401(k)", "IRA", "Brokerage", "Bank"]), file("Most recent account statement"), fullName(), email("Email")], "Submit checklist", ["Your checklist has been received", "We will review it and email you the next steps."], { also: ["accounting"] }),

  // Employee onboarding
  quick("hr.first-day-details", "hr", "First-day details", ["intake"], "Track what is ready for a new hire's first day and collect their details.", "employee-onboarding", "hr", [
    fullName("New hire's name"), date("Start date", { required: true, half: true }),
    matrix("First-day readiness", ["Laptop and logins", "Desk or home office equipment", "Badge and keys", "First-week calendar", "Lunch companion"], ["Ready", "In progress", "Not needed"], { required: true, key: "ready" }),
    text("T-shirt size", { half: true }), text("Food allergies", { half: true }), text("Emergency contact name and phone", { required: true }),
  ], "Submit details", ["The first-day details have been received", "We look forward to seeing you on your first day."], { kind: "checklist", internal: true, also: ["general"] }),
  quick("it.laptop-preference", "it", "Laptop preference", ["intake"], "Let new hires choose a laptop and request a second screen.", "employee-onboarding", "it hr", [one("Preferred laptop", ["Mac", "Windows"], { required: true }), yesno("Do you need a second screen?"), fullName(), email()], "Submit preference", ["Your preference has been received", "Your laptop will be ready on your first day."], { internal: true }),
  tpl("food.new-staff-basics", "food", "New staff basics", ["intake"], "Collect required documents, shirt size and an emergency contact from new staff.", {
    cats: "employee-onboarding", teams: "hr operations", also: ["hospitality"], added: "2026-11-08", internal: true,
    parts: [
      ["Documents", matrix("Do you have the following documents?", ["Food handler card", "Photo ID", "Bank details for payroll"], ["Yes", "In progress", "Help needed"], { required: true })],
      ["Your information", one("Work shirt size", ["S", "M", "L", "XL"], { required: true }), text("Whom should we contact in an emergency?", { required: true }), fullName(), email("Email"), phone()],
    ],
    submit: "Submit details", end: ["Your details have been received", "We look forward to seeing you at your first shift."],
  }),

  // Patient intake
  quick("healthcare.new-patient-basics", "healthcare", "New patient basics", ["intake"], "Collect a new patient's birth date, insurance details and reason for visiting.", "patient-intake", "care", [fullName(), date("Date of birth", { required: true }), email("Email"), text("Insurance provider", { key: "insurance" }), text("Insurance member ID"), text("Reason for your visit", { required: true })], "Submit details", ["Your information has been received", "We look forward to seeing you at your visit."], { phi: true, version: 2 }),
  quick("wellness.massage-intake-short", "wellness", "Short massage intake", ["intake"], "Collect pressure preference, focus areas and health information before a massage.", "patient-intake", "care", [one("Preferred pressure", ["Light", "Medium", "Firm"], { required: true }), text("Areas to focus on"), many("Do any of the following apply to you?", ["Pregnancy", "Recent injury or surgery", "Blood clots or use of blood thinners", "Skin condition", "None of these"], { required: true, key: "health_check" }), text("Injuries or other health information"), fullName(), email("Email")], "Submit intake form", ["Your intake form has been received", "Your therapist will review it before your session."], { phi: true, version: 2, also: ["beauty"] }),
  quick("pets.new-pet-basics", "pets", "New pet basics", ["intake"], "Collect a new pet's name, type and age with the owner's details.", "patient-intake", "care", [text("Pet's name", { required: true }), one("Type of pet", ["Dog", "Cat", "Other"], { required: true }), num("Pet's age (years)"), fullName("Owner's name"), email("Email")], "Submit pet details", ["Your pet's details have been received", "We look forward to seeing you and your pet."]),

  // Project brief
  tpl("agency.one-page-brief", "agency", "One-page brief", ["intake", "request"], "Collect a project brief written as one short paragraph.", {
    cats: "brief", teams: "sales success", also: ["creative"], added: "2026-11-08",
    parts: [
      ["The work",
        text("Project deliverable", { required: true, key: "piece", placeholder: "a launch video" }),
        text("Target audience", { required: true, key: "audience", placeholder: "busy parents" }),
        text("Desired audience action", { required: true, key: "goal", placeholder: "book a visit" }),
      ],
      ["Dates", date("Deadline", { required: true, key: "deadline" }), fullName(), email("Email")],
    ],
    say: ["We need {piece} for {audience} by {deadline}.", "After seeing it, we would like them to {goal}.", "My name is {name}. Please send questions to {email}."],
    submit: "Submit brief", end: ["Your brief has been received", "We will reply with questions or a quote."],
  }),
  tpl("creative.design-brief-short", "creative", "Short design brief", ["intake", "request"], "Collect a client's style preferences for a design project.", {
    cats: "brief", teams: "sales", also: ["agency"], added: "2026-11-08",
    parts: [
      ["The look",
        text("What would you like us to design?", { required: true }), slider("Should the design be playful or serious?", 0, 10, { required: true, help: "0 is playful, 10 is serious." }),
        slider("Should the design be understated or bold?", 0, 10, { required: true, help: "0 is understated, 10 is bold." }), slider("Should the design be classic or modern?", 0, 10, { help: "0 is classic, 10 is modern." }),
      ],
      ["Your information", url("An example of a design you admire"), fullName(), email("Email")],
    ],
    submit: "Submit brief", end: ["Your design brief has been received", "We will email you a quote and timeline."],
  }),
  quick("media.video-brief-short", "media", "Short video brief", ["intake", "request"], "Collect the length, goal and due date of a video project.", "brief", "marketing", [one("Video length", ["Under 30 seconds", "1 minute", "2 to 5 minutes"], { required: true }), text("Goal of the video", { required: true }), date("Due date"), fullName(), email()], "Submit brief", ["Your video brief has been received", "We will email you a plan and price."], { also: ["creative"] }),

  // Offboarding
  quick("hr.exit-reason", "hr", "Reason for departure", ["intake"], "Record a departing employee's last day and primary reason for leaving.", "offboarding", "hr", [date("Last day of employment", { required: true }), one("What is your primary reason for leaving?", ["New position", "Relocation", "Education", "Retirement", "Other"], { required: true }), fullName(), email()], "Submit response", ["Thank you for your response", "HR will email you the final steps."], { internal: true }),
  quick("it.return-my-equipment", "it", "Equipment return", ["intake"], "Let employees list the equipment they are returning and choose a return method.", "offboarding", "it", [many("Items to be returned", ["Laptop", "Phone", "Badge", "Monitor", "Keys"], { required: true }), one("How will you return the equipment?", ["In person", "By mail"], { required: true }), fullName(), email()], "Submit return request", ["Your return request has been received", "We will email you a shipping label or drop-off time."], { internal: true }),
  quick("saas.client-wrap-up", "saas", "Client offboarding", ["intake"], "Close a client's account, offer a data export and record the reason for leaving.", "offboarding", "success", [email(), yesno("Would you like an export of your data?", { key: "do_you_want_an_export", required: true }), one("What is your primary reason for leaving?", ["Project completed", "Budget", "Change of tools", "Other"], { key: "main_reason" })], "Submit request", ["Your request has been received", "We will email you your export and final invoice."], { also: ["agency"] }),
];

export const WAVE3_OPS = [
  // Checklist
  quick("general.quick-checklist", "general", "Quick opening checklist", ["request"], "Confirm that a store's opening tasks have been completed.", "checklist", "operations", [text("Your name", { required: true }), yesno("Are the lights and signs on?", { key: "lights_and_signs_on", required: true }), yesno("Has the cash register been counted?", { required: true }), yesno("Are the floors clear?", { key: "floors_clear", required: true }), yesno("Are the doors unlocked?", { required: true })], "Submit checklist", ["Your checklist has been saved", "The store is open."], { internal: true, also: ["retail", "food"] }),
  quick("hospitality.room-turn-check", "hospitality", "Room turnover checklist", ["request"], "Let housekeeping confirm that a guest room is clean and stocked.", "checklist", "operations", [
    text("Room number or name", { required: true, half: true }), text("Cleaned by", { required: true, half: true }),
    matrix("Room status", ["Bed made", "Bathroom cleaned", "Floors vacuumed", "Trash removed", "Towels and soap stocked", "Minibar filled"], ["Completed", "Not completed"], { key: "the_room", required: true }),
    text("Is anything damaged or not working?", { key: "anything_broken" }), file("Photo"),
  ], "Save room check", ["Your room check has been saved", "The room is ready."], { internal: true }),
  quick("logistics.truck-pre-trip", "logistics", "Truck pre-trip check", ["request"], "Record a driver's inspection of a truck's exterior and cab before a trip.", "checklist", "operations", [
    text("Driver's name", { required: true, half: true }), text("Truck number", { required: true, half: true }),
    matrix("Exterior", ["Tires and wheels", "Lights and signals", "Mirrors and glass", "Coupling and lines"], ["Pass", "Fail", "N/A"], { key: "outside", required: true }),
    matrix("Cab interior", ["Brakes", "Steering", "Horn and wipers", "Seat belt"], ["Pass", "Fail", "N/A"], { key: "in_the_cab", required: true }),
    text("Problems found"),
  ], "Submit inspection", ["Your inspection has been saved", "Please drive safely."], { internal: true }),

  // Inspection
  quick("general.spot-check", "general", "Spot check", ["request"], "Record a quick check of an area's cleanliness, safety, stock and condition.", "inspection", "operations", [
    text("Area checked", { required: true, half: true }), text("Checked by", { required: true, half: true }),
    matrix("Inspection results", ["Clean and tidy", "Safe to use", "Stocked", "Signs in place", "No damage found"], ["Pass", "Fail"], { required: true, key: "saw" }),
    file("Photo"), text("Notes"),
  ], "Save spot check", ["Your spot check has been saved", "The spot check has been logged."], { internal: true, also: ["manufacturing", "construction"] }),
  quick("food.cooler-temp-check", "food", "Cooler temp check", ["request"], "Record opening and closing temperatures for every refrigerator and freezer.", "inspection", "operations", [
    date("Date", { required: true, half: true }), text("Checked by", { required: true, half: true }),
    table("Temperatures (°F)", ["Walk-in cooler", "Prep refrigerator", "Beverage refrigerator", "Freezer"], ["Opening", "Closing"], { required: true, key: "temperatures" }),
    long("What action was taken for any temperature out of range?"),
  ], "Submit temperature log", ["Temperatures recorded", "Thank you for completing today's temperature check."], { internal: true }),
  quick("real_estate.move-out-walkthrough", "real_estate", "Move-out walkthrough", ["request"], "Record the condition of each room at move-out, with photos of any damage.", "inspection", "operations", [
    text("Unit", { required: true, half: true }), date("Move-out date", { required: true, half: true }),
    matrix("Condition of each room", ["Kitchen", "Bathroom", "Bedrooms", "Living room", "Floors and carpet", "Walls and paint", "Windows and blinds"], ["Good", "Worn", "Damaged"], { required: true, key: "rooms" }),
    yesno("Have all keys been returned?", { key: "all_keys_returned", required: true }), files("Photos"), long("Notes"),
  ], "Submit walkthrough", ["Walkthrough saved", "The move-out walkthrough has been recorded."], { internal: true }),

  // Report
  quick("general.end-of-day-report", "general", "End-of-day report", ["request"], "Collect each person's completed work and any obstacles at the end of the day.", "report", "operations", [text("Your name", { required: true }), long("What did you complete today?", { key: "what_got_done_today", required: true }), text("Is anything preventing your progress?", { key: "anything_blocking_you" })], "Submit report", ["Your report has been received", "Thank you, and have a good evening."], { internal: true, also: ["construction", "retail"] }),
  quick("retail.daily-sales-report", "retail", "Daily sales report", ["request"], "Record each day's cash, card, online and gift card sales in one report.", "report", "operations finance", [
    date("Date", { required: true, half: true }), text("Store", { required: true, half: true }),
    table("Sales", ["Cash", "Card", "Online", "Gift cards"], ["Orders", "Total", "Refunds"], { required: true }),
    num("Cash drawer balance", { key: "cash_in_the_drawer", half: true }), text("Closed by", { required: true, half: true }),
    long("Notes for tomorrow"),
  ], "Submit sales report", ["Sales report saved", "Today's sales figures have been recorded."], { internal: true }),
  tpl("education.behavior-note", "education", "Behavior note", ["request"], "Record praise or a concern about a student's behavior.", {
    cats: "report", teams: "teachers", added: "2026-11-08", internal: true, kind: "tap",
    parts: [
      ["The note",
        text("Student's name", { required: true }), one("Type of note", ["Praise", "Concern", "Serious incident"], { required: true }),
        one("Location", ["Classroom", "Hallway", "Cafeteria", "Bus"]), one("Should the family be notified?", ["Yes", "Already notified", "Not yet"]),
      ],
      ["Observations", long("What did you observe?", { required: true }), text("Your name")],
    ],
    submit: "Submit note", end: ["Your note has been saved", "The behavior note has been recorded."],
  }),

  // Request
  tpl("general.simple-request", "general", "Simple request", ["request"], "Let team members request an item, with the date and reason, in a few sentences.", {
    cats: "request", teams: "operations", also: ["hr", "it"], added: "2026-11-08", internal: true,
    parts: [
      ["The request",
        text("Item requested", { required: true, key: "thing", placeholder: "a new badge" }), date("When do you need this?", { required: true, key: "day" }),
        text("Purpose", { key: "reason", placeholder: "a client visit" }),
      ],
      ["Your information", fullName(), email("Email")],
    ],
    say: ["I would like to request {thing} by {day}.", "This is needed for {reason}.", "Thank you, {name}. You can reach me at {email}."],
    submit: "Submit request", end: ["Your request has been sent", "We will email you when it has been completed."],
  }),
  quick("general.status-update", "general", "Status update", ["request"], "Collect the current status and next step for each project.", "request", "operations", [text("Project", { required: true }), one("Status", ["On track", "At risk", "Blocked", "Done"], { required: true }), text("Next step")], "Submit update", ["Your update has been received", "Thank you. The status update has been saved."], { internal: true, also: ["agency"] }),
  quick("government.service-request", "government", "City service request", ["request"], "Let residents report a pothole, streetlight outage or missed trash pickup.", "request", "operations", [one("Issue", ["Pothole", "Streetlight out", "Missed trash pickup", "Graffiti", "Other"], { required: true }), text("Location", { required: true }), file("Photo"), email("Email")], "Submit service request", ["Thank you for your report", "We will email you when the issue has been resolved."]),
  quick("faith.prayer-request", "faith", "Prayer request", ["request"], "Let members share a prayer request, with or without their name.", "request", "volunteers", [text("Your name (optional)"), long("Your prayer request", { key: "your_request", required: true }), yesno("May we share it with the prayer team?")], "Submit prayer request", ["Thank you", "We are keeping you in our prayers."]),

  // Tracking
  quick("general.time-log", "general", "Time log", ["request"], "Record the hours worked on each project or job for every day of the week.", "tracking", "operations finance", [
    text("Your name", { required: true, half: true }), date("Week starting", { required: true, half: true }),
    table("Hours worked", ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"], ["Project or job", "Hours worked"], { key: "hours", required: true }),
    long("Additional notes"),
  ], "Submit hours", ["Your hours have been recorded", "Thank you. Your time log has been saved."], { internal: true, also: ["agency", "construction"] }),
  quick("logistics.delivery-confirmation", "logistics", "Delivery confirmation", ["request"], "Record proof of delivery with a photo and the recipient's name.", "tracking", "operations", [text("Order or stop number", { required: true }), text("Received by", { required: true }), file("Photo")], "Confirm delivery", ["Delivery confirmed", "The delivery has been recorded."], { internal: true }),
  quick("fitness.workout-log", "fitness", "Workout log", ["request"], "Record the sets, repetitions and weight for each lift.", "tracking", "care", [
    date("Date", { required: true, half: true }), num("Duration (minutes)", { min: 1, half: true }),
    table("Lifts", ["Squat", "Bench press", "Deadlift", "Row", "Overhead press"], ["Sets", "Reps", "Weight"], { required: true }),
    one("How would you rate the difficulty?", ["Easy", "Moderate", "Hard", "Too difficult"], { key: "how_did_it_feel" }),
    email("Email"),
  ], "Submit workout", ["Workout recorded", "Well done on completing your workout."], { also: ["wellness"] }),

  // Incident report
  quick("general.near-miss", "general", "Near miss", ["request"], "Record where a near miss occurred and what happened, to help prevent accidents.", "incident", "operations", [text("Location", { required: true }), long("Please describe the near miss", { key: "what_almost_happened", required: true }), text("Your name (optional)", { key: "your_name_if_youd_like" })], "Submit report", ["Thank you for your report", "Your report helps us keep everyone safe."], { internal: true, also: ["construction", "manufacturing"] }),
  quick("education.playground-incident", "education", "Playground incident", ["request"], "Record a playground incident, the student involved and the staff who assisted.", "incident", "teachers care", [text("Student's name", { required: true }), text("Description of the incident", { key: "what_happened", required: true }), time("Time of incident"), text("Staff who assisted", { key: "staff_who_helped", required: true })], "Submit report", ["Incident report saved", "The school office will call the family."], { internal: true }),
  tpl("hospitality.guest-incident", "hospitality", "Guest incident", ["request"], "Record the type, severity and details of an incident involving a guest.", {
    cats: "incident", teams: "operations", also: ["food"], added: "2026-11-08", internal: true, kind: "tap",
    parts: [
      ["Description",
        one("Type of incident", ["Injury", "Property damage", "Lost item", "Noise complaint", "Theft"], { required: true }),
        one("Severity", ["Minor", "Follow-up needed today", "Help has been called"], { required: true }),
        one("Is the guest safe?", ["Yes", "No", "Being confirmed"], { required: true }),
      ],
      ["The details", text("Room or location", { required: true }), long("What did you observe, and what action did you take?", { required: true }), files("Photos")],
    ],
    submit: "Submit report", end: ["Incident report saved", "The manager will follow up on this incident."],
  }),

  // Time off
  quick("hr.day-off-request", "hr", "Day off request", ["request"], "Let employees request time off and name the person covering for them.", "time-off", "hr", [
    date("Start date", { required: true, key: "from" }), date("End date", { required: true, key: "to" }),
    drop("Reason for time off", ["vacation", "sick leave", "personal time", "family care"], { required: true, key: "type", placeholder: "the reason" }),
    text("Person covering for you", { key: "cover", placeholder: "name of colleague" }), fullName(), email(),
  ], "Submit request", ["Your request has been sent", "Your manager will reply by email."], { say: ["I would like to request time off from {from} to {to} for {type}.","{cover} will cover my responsibilities.","Submitted by {name}, {email}."], internal: true, also: ["general"] }),
  quick("food.trade-a-shift", "food", "Trade a shift", ["request"], "Let staff request a shift trade and list the shifts they could work instead.", "time-off", "operations hr", [
    date("Shift you are unable to work", { required: true, key: "shift", half: true }), text("Employee covering the shift", { key: "cover", half: true, placeholder: "Leave blank if not yet arranged" }),
    times("Shifts you could work instead", WEEK, ["Opening", "Midday", "Closing"], { required: true, key: "could_take" }),
    fullName(), email("Email"),
  ], "Request shift trade", ["Your request has been sent", "Your manager will confirm the trade."], { internal: true, also: ["retail", "hospitality"] }),
  quick("education.sub-request", "education", "Substitute request", ["request"], "Let teachers request a substitute for a class and share the lesson plan.", "time-off", "teachers hr", [date("Date", { required: true }), text("Class and room", { required: true }), file("Lesson plan"), fullName(), email()], "Request a substitute", ["Your request has been sent", "The school office will confirm your substitute."], { internal: true }),

  // IT request
  quick("it.password-reset", "it", "Password reset", ["request"], "Let employees request a password reset and provide a contact number.", "it-request", "it", [fullName(), email(), one("Account", ["Email", "Laptop", "VPN", "Other application"], { required: true }), phone("Phone number")], "Request password reset", ["Your request has been sent", "The IT team will contact you shortly."], { internal: true }),
  quick("it.tool-access", "it", "Tool access request", ["request"], "Let employees request access to a tool or folder and name the approving manager.", "it-request", "it", [text("Tool or folder", { required: true }), text("Approving manager", { required: true }), fullName(), email()], "Request access", ["Your request has been sent", "We will email you when access has been granted."], { internal: true, also: ["general"] }),
  quick("it.something-is-broken", "it", "IT problem report", ["request"], "Let employees report a technical problem and how much it affects their work.", "it-request", "it support", [text("Please describe the problem", { required: true }), one("How is this affecting your work?", ["I am able to work normally", "My work is slowed", "I am unable to work"], { required: true }), fullName(), email()], "Submit ticket", ["Your ticket has been opened", "The IT team will contact you."], { internal: true }),

  // Purchase request
  quick("general.buy-this", "general", "Purchase approval request", ["request"], "Let employees request approval for work purchases, with one line for each item.", "purchase-request", "operations finance", [
    rows("Items to purchase", ["Item", "Link", "Quantity:number", "Unit price:number"], "Add an item", { required: true }),
    one("When are these items needed?", ["Today", "This week", "This month"], { key: "needed", required: true }),
    long("Business reason"),
    fullName(), email(),
  ], "Submit for approval", ["Your request has been sent", "Your manager will approve the request or reply to you."], { internal: true }),
  tpl("education.classroom-supply-request", "education", "Classroom supply request", ["request"], "Let teachers choose classroom supplies by price and see the total cost.", {
    cats: "purchase-request", teams: "teachers finance", added: "2026-11-08", internal: true,
    parts: [
      ["Your supplies",
        products("Classroom supplies", { "Copy paper, box": 42, "Markers, class set": 18, "Glue sticks, 12": 7, "Tissues, 6 boxes": 12, "Index cards": 4 }, { required: true, key: "supplies" }),
        calc("Supplies total", "supplies_total", "ifempty({supplies}, 0)"),
      ],
      ["Your information", text("Room number", { half: true }), text("Additional supplies not listed", { half: true }), fullName(), email("Email")],
    ],
    submit: "Request supplies", end: ["Your request has been sent", "The school office will order your supplies."],
  }),
  quick("construction.material-order-request", "construction", "Material order request", ["request"], "Let crew members request materials for a job site.", "purchase-request", "operations", [text("Your name", { required: true }), text("Job name or number", { required: true }), text("Materials and quantities", { key: "materials_and_amounts", required: true }), date("Date needed on site")], "Request materials", ["Your request has been sent", "The office will order the materials."], { internal: true }),

  // Expense claim
  quick("general.receipt-upload", "general", "Receipt upload", ["request"], "Collect a photo, amount and purpose for each expense receipt.", "expense", "finance", [file("Receipt", { required: true }), money("Amount", { required: true }), text("Purpose of expense", { required: true }), fullName(), email()], "Submit receipt", ["Your receipt has been received", "The finance team will add it to your next payout."], { internal: true }),
  quick("general.mileage-claim", "general", "Mileage claim", ["request"], "Collect the trips and miles employees are claiming, by purpose of travel.", "expense", "finance", [
    table("Miles this month", ["Client visits", "Site visits", "Training", "Work errands"], ["Trips", "Miles"], { required: true }),
    one("Month", ["This month", "Last month"], { required: true }),
    fullName(), email(),
  ], "Submit claim", ["Your claim has been received", "The finance team will add it to your next payout."], { internal: true, also: ["healthcare", "construction"] }),
  quick("nonprofit.volunteer-reimbursement", "nonprofit", "Volunteer reimbursement", ["request"], "Collect volunteers' itemized expenses and receipts for reimbursement.", "expense", "finance volunteers", [
    rows("Expenses", ["Purpose", "Date:date", "Amount:number"], "Add a cost", { required: true }),
    files("Receipts", { required: true }),
    one("Preferred reimbursement method", ["Bank transfer", "Check", "Donate the amount"], { required: true }),
    fullName(), email("Email"),
  ], "Submit claim", ["Your claim has been received", "Thank you. We will reimburse you within two weeks."], { also: ["faith"] }),

  // Maintenance request
  quick("general.fix-this", "general", "Repair request", ["request"], "Collect a description, location and photo of anything that needs repair.", "maintenance", "operations", [text("What needs to be repaired?", { required: true }), text("Location", { required: true }), file("Photo"), email()], "Request repair", ["Your request has been sent", "We will email you when the repair is complete."], { internal: true, also: ["education", "hospitality"] }),
  tpl("real_estate.tenant-repair-request", "real_estate", "Tenant repair request", ["request"], "Let tenants report what needs repair and how urgent it is.", {
    cats: "maintenance", teams: "operations", added: "2026-11-08", kind: "tap",
    parts: [
      ["The problem",
        one("What needs to be repaired?", ["Plumbing", "Heating or air conditioning", "Electrical", "Appliance", "Door or lock", "Other"], { required: true }),
        one("How urgent is the repair?", ["Not urgent", "Needed this week", "Emergency"], { required: true }),
        one("May we enter your home if you are not there?", ["Yes", "Please call me first"], { required: true }),
      ],
      ["The details", text("Unit number", { required: true }), files("Photos of the issue"), fullName(), email("Email")],
    ],
    submit: "Request repair", end: ["Your repair request has been sent", "We will email you to arrange a time."],
  }),
  quick("manufacturing.machine-issue", "manufacturing", "Machine issue", ["request"], "Record a machine problem and its urgency for the maintenance team.", "maintenance", "operations", [text("Machine", { required: true }), text("Description of the problem", { required: true }), one("Urgency", ["Not urgent", "Needed today", "Production line stopped"], { required: true }), text("Reported by", { required: true })], "Report machine issue", ["Your report has been sent to maintenance", "A member of the maintenance team is on the way."], { internal: true }),

  // Return and warranty
  quick("ecommerce.quick-return", "ecommerce", "Quick return", ["request"], "Collect the order number, item and reason for a return.", "return", "support", [email("Email"), text("Order number", { required: true }), text("Item to return", { key: "item", required: true }), one("Reason for return", ["Wrong size", "Damaged", "Not as described", "No longer wanted"], { required: true })], "Request return", ["Your return request has been received", "We will email you a return label."], { also: ["retail"] }),
  quick("general.warranty-check", "general", "Warranty check", ["request"], "Let customers ask whether their product is still under warranty.", "return", "support", [email("Email"), text("Product", { required: true }), text("Serial number"), date("Purchase date", { required: true })], "Check warranty", ["Your request has been received", "We will email you to confirm whether your product is covered."], { also: ["manufacturing", "automotive"] }),
  quick("retail.exchange-request", "retail", "Exchange request", ["request"], "Let customers request an exchange for a different size or color.", "return", "support operations", [text("Item to exchange", { required: true }), text("What would you like to receive instead?", { required: true }), fullName(), email("Email")], "Request exchange", ["Your exchange request has been received", "We will email you when your exchange is ready."], { also: ["ecommerce"] }),
];

export const WAVE3_LEGAL = [
  // Consent
  tpl("general.simple-consent", "general", "Simple consent", ["intake"], "Explain participation in clear terms and collect a signed consent.", {
    cats: "consent", teams: "operations", also: ["education", "nonprofit"], added: "2026-11-08",
    parts: [
      ["Terms and conditions",
        terms("About your participation", ["Participation is voluntary, and you may stop at any time.", "Your answers will be kept private.", "We will inform you if anything changes."]),
        text("Name of the activity or program", { required: true }),
      ],
      ["Your consent", agree("I agree to participate."), fullName(), email("Email"), sign("Your signature")],
    ],
    submit: "Submit consent", end: ["Thank you", "Your consent has been recorded."],
  }),
  quick("healthcare.text-reminder-consent", "healthcare", "Text reminder consent", ["intake"], "Collect patients' consent to receive visit reminders by text message.", "consent", "care", [fullName(), email("Email"), phone("Mobile phone number", { required: true }), agree("I agree to receive visit reminders by text message.")], "Submit consent", ["Thank you", "You will receive visit reminders by text message."], { phi: true }),
  tpl("education.app-use-consent", "education", "Learning app consent", ["intake"], "Collect a parent's permission for each way a child may use a learning app.", {
    cats: "consent", teams: "teachers", added: "2026-11-08",
    parts: [
      ["Permitted uses", matrix("I give permission for my child to", ["Use the app in class", "Use the app at home", "Have a profile with a first name", "Use the microphone"], ["Yes", "No"], { required: true })],
      ["Your child", text("Your child's name", { required: true }), text("Teacher's name"), fullName(), email("Email"), sign("Parent or guardian signature")],
    ],
    submit: "Submit consent", end: ["Thank you", "Your consent has been recorded."],
  }),

  // Waiver
  tpl("general.quick-waiver", "general", "Quick waiver", ["intake"], "Present three clear clauses and collect an acknowledgment and signature.", {
    cats: "waiver", teams: "operations", also: ["fitness", "sports"], added: "2026-11-08",
    parts: [
      ["The risks",
        terms("Before you participate", ["This activity can be physically demanding, and you could be injured.", "You agree to follow the staff's directions.", "You agree not to hold us responsible for accidents that are not our fault."]),
        agree("I understand the risks."),
      ],
      ["Signature", fullName(), date("Today's date", { required: true }), email("Email"), sign("Participant signature")],
    ],
    submit: "Sign waiver", end: ["Thank you", "Your signed waiver has been recorded."],
  }),
  quick("sports.minor-waiver-short", "sports", "Short minor waiver", ["intake"], "Collect a parent or guardian's permission for a child to participate.", "waiver", "volunteers", [fullName("Parent or guardian name"), email("Email"), text("Child's name", { required: true }), agree("I give permission for my child to participate.", { key: "i_give_permission_for_my" }), sign("Parent or guardian signature")], "Sign waiver", ["Thank you", "Your signed waiver has been recorded."], { also: ["education"] }),
  tpl("events.activity-waiver", "events", "Activity waiver", ["intake"], "Ask participants about their experience and injuries, then collect a signature.", {
    cats: "waiver", teams: "events operations", also: ["hospitality"], added: "2026-11-08",
    parts: [
      ["About you",
        matrix("Please answer yes or no to each statement", ["I can swim", "I have done this activity before", "I have an injury you should know about"], ["Yes", "No"], { required: true }),
        text("Is there anything else the guide should know?"),
      ],
      ["Signature", date("Date of the activity", { required: true }), fullName(), email("Email"), agree("I agree to participate at my own risk."), sign("Participant's signature")],
    ],
    submit: "Sign waiver", end: ["Thank you", "Your waiver has been recorded. Enjoy your activity."],
  }),

  // Photo release
  tpl("general.photo-ok", "general", "Photo consent", ["intake"], "Collect a person's permission for each place their photos may be used.", {
    cats: "release", teams: "marketing", also: ["events"], added: "2026-11-08",
    parts: [
      ["Permitted locations",
        matrix("May we use photos of you in the following places?", ["Our website", "Social media", "Printed flyers", "Advertisements"], ["Yes", "No"], { required: true }),
        yesno("May we include your first name with the photos?"),
      ],
      ["Signature", fullName(), email("Email"), sign("Signature")],
    ],
    submit: "Submit consent", end: ["Thank you", "Your photo preferences have been recorded."],
  }),
  tpl("education.student-photo-ok", "education", "Student photo consent", ["intake"], "Collect a parent or guardian's signed consent for the use of student photos.", {
    cats: "release", teams: "teachers", added: "2026-11-08",
    parts: [
      ["Child's name",
        text("Child's name", { required: true, key: "child", placeholder: "your child's name" }), text("Child's class", { key: "class_name", placeholder: "class" }),
        drop("Where photos may be used", ["inside the school only", "in the yearbook", "on the school website", "anywhere the school shares news"], { required: true, key: "place", placeholder: "where" }),
      ],
      ["Your information", fullName(), email("Email"), sign("Parent or guardian signature")],
    ],
    say: ["I am {name}, the parent or guardian of {child} in {class_name}.", "I give permission for photos of my child to be used {place}.", "My email is {email}."],
    submit: "Submit consent", end: ["Thank you", "Your choice has been recorded."],
  }),
  tpl("creative.model-release-short", "creative", "Short model release", ["intake"], "Present four short release clauses for a photo shoot and collect a signature.", {
    cats: "release", teams: "operations", also: ["media"], added: "2026-11-08",
    parts: [
      ["The release",
        terms("Permitted uses", ["The photographer may use photos from this shoot in a portfolio and online.", "Photos will not be sold to stock photo sites.", "You may ask us to remove a photo.", "You are 18 or older, or a parent is signing for you."]),
        text("Photographer's name"), date("Date of the shoot", { required: true }),
      ],
      ["Signature", fullName(), email("Email"), agree("I agree to these uses."), sign("Model's signature")],
    ],
    submit: "Sign release", end: ["Thank you", "Your signed release has been recorded."],
  }),

  // Data request
  tpl("general.delete-my-data", "general", "Delete my data", ["request"], "Let people request deletion of their personal data and explain how you know them.", {
    cats: "data-request", teams: "support it", also: ["saas", "ecommerce"], added: "2026-11-08",
    parts: [
      ["Data to delete",
        one("Which data would you like us to delete?", ["All of my personal data", "My marketing data only", "My account only"], { required: true }),
        one("What is your relationship with us?", ["Customer", "Newsletter subscriber", "Job applicant", "Not sure"], { required: true }),
      ],
      ["Finding your records", fullName(), email("Email")],
    ],
    submit: "Submit request", end: ["Your request has been received", "We will email you when it is complete, within 30 days."],
  }),
  tpl("general.copy-of-my-data", "general", "Copy of my data", ["request"], "Let people request a copy of the personal data you hold about them.", {
    cats: "data-request", teams: "support it", also: ["saas"], added: "2026-11-08",
    parts: [
      ["Email preferences",
        matrix("Which records would you like a copy of?", ["Account details", "Orders and payments", "Messages with our team", "Marketing history"], ["Yes", "No"], { required: true }),
        one("Preferred file format", ["PDF", "Spreadsheet"]),
      ],
      ["Finding your records", fullName(), email("Email")],
    ],
    submit: "Submit request", end: ["Your request has been received", "We will email your data to you within 30 days."],
  }),
  quick("general.stop-marketing-emails", "general", "Stop marketing emails", ["request"], "Let contacts opt out of marketing emails, texts, calls or mail.", "data-request", "marketing support", [email("Email"), many("Which communications would you like to stop?", ["Emails", "Texts", "Calls", "Postal mail"], { key: "stop", required: true }), text("Additional comments", { key: "anything_else" })], "Submit opt-out", ["Your opt-out has been received", "You will no longer receive marketing communications from us."], { also: ["retail", "media"] }),

  // Terms agreement
  tpl("general.accept-the-terms", "general", "Accept the terms", ["intake"], "Summarize your main terms and collect a company's signed acceptance.", {
    cats: "terms", teams: "operations", also: ["saas"], added: "2026-11-08",
    parts: [
      ["The main points",
        terms("Summary of our terms", ["You can cancel at any time.", "Billing takes place on the first of the month.", "Your data belongs to you.", "Your questions are answered by a member of our team."]),
        agree("I have read and accept the terms."),
      ],
      ["Signature", fullName(), company("Company you represent", { required: true }), email(), sign("Authorized signature")],
    ],
    submit: "Accept terms", end: ["Thank you", "Your acceptance has been recorded."],
  }),
  tpl("real_estate.house-rules-ok", "real_estate", "House rules acknowledgment", ["intake"], "Let tenants review each house rule, ask questions and sign.", {
    cats: "terms", teams: "operations", also: ["hospitality"], added: "2026-11-08",
    parts: [
      ["House rules",
        matrix("Do you accept each of these rules?", ["No smoking inside", "Quiet hours after 10 pm", "Trash out on Thursdays", "Pets on a leash", "Ask before painting"], ["Yes, accepted", "I have a question"], { required: true }),
        text("Your question, if any"),
      ],
      ["Signature", text("Home or unit", { required: true }), fullName(), email("Email"), sign("Tenant signature")],
    ],
    submit: "Accept house rules", end: ["Thank you", "Your acknowledgment has been recorded. Enjoy your stay."],
  }),
  quick("agency.scope-sign-off", "agency", "Scope sign-off", ["intake"], "Collect a client's signed approval of the agreed project scope.", "terms", "success sales", [text("Project name", { required: true }), fullName(), email(), agree("I approve the scope we discussed."), sign("Signature")], "Approve scope", ["Thank you", "Your approval has been received, and we will begin work."], { also: ["consulting", "creative"] }),
];

