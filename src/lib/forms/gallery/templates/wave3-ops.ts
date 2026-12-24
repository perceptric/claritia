// Wave 3, simple forms: Intake and onboarding, Operations, and Consent and legal (docs/template-wave3-plan.md Part 2).
import { fullName, email, phone, company, jobTitle, text, long, num, money, url, one, many, drop, yesno, agree, matrix, stars, date, time, file, files, sign, products, table, rows, WEEK, times, slider, terms, tpl, quick } from "./build.ts";
import { calc } from "./calcKit.ts";

export const WAVE3_INTAKE = [
  // Intake
  tpl("general.two-minute-intake", "general", "Two-minute intake", ["intake"], "Three taps and a line, and we're ready for you.", {
    cats: "intake", teams: "operations success", also: ["consulting", "legal"], added: "2026-11-08", kind: "tap",
    parts: [
      ["What you need",
        one("Have you worked with us before?", ["Yes", "No, I'm new"], { required: true }),
        one("What brings you to us?", ["Something new", "Something to fix", "A second opinion"], { required: true }),
        one("When should we begin?", ["Right away", "Next month", "Later this year"]),
      ],
      ["You", text("Anything we should know first?"), fullName(), email("Email"), phone()],
    ],
    submit: "Send my answers", end: ["Thanks, we got it", "We'll reach out to get started."],
  }),
  tpl("coaching.new-client-basics", "coaching", "New client basics", ["intake"], "Rate the parts of your life, and pick where to begin.", {
    cats: "intake", teams: "care founders", also: ["wellness"], added: "2026-11-08",
    parts: [
      ["Your week", stars("Work", { required: true }), stars("Health", { required: true }), stars("Family and friends", { required: true }), stars("Money", { required: true })],
      ["Your start", text("Which one should we start with?", { required: true }), fullName(), email("Email")],
    ],
    submit: "Send my details", end: ["Thanks", "We'll use this for your first session."],
  }),
  quick("accounting.tax-intake-short", "accounting", "Short tax intake", ["intake"], "Filing status and what changed this year.", "intake", "finance", [one("Filing status", ["Single", "Married filing jointly", "Married filing separately", "Head of household"], { required: true }), many("New this year", ["New job", "New home", "New baby", "Started a business", "None"]), fullName(), email("Email")], "Send my tax details", ["Thanks, we got it", "We'll email a document list."]),

  // Client onboarding
  quick("agency.welcome-questions", "agency", "Welcome questions", ["intake"], "Main contact, goal and a link to start.", "client-onboarding", "success", [url("Website"), text("Top goal for the first 90 days", { required: true }), fullName("Main contact"), email()], "Send my answers", ["Welcome aboard", "We'll use this for our kickoff."], { also: ["consulting", "saas"] }),
  tpl("saas.setup-call-prep", "saas", "Setup call prep", ["intake"], "A short list to tick off before the setup call.", {
    cats: "client-onboarding", teams: "success", added: "2026-11-08",
    parts: [
      ["Before the call",
        matrix("Where are you with these?", ["Admin account made", "Data exported from the old tool", "Teammates invited", "Goals agreed"], ["Done", "Doing it", "Need help"], { required: true }),
      ],
      ["The call", text("The first thing you want working", { required: true }), email()],
    ],
    submit: "Send my answers", end: ["Thanks", "We'll come prepared."],
  }),
  quick("finance.new-client-checklist", "finance", "New client checklist", ["intake"], "Accounts and a document upload to start.", "client-onboarding", "finance success", [many("Accounts to move over", ["401(k)", "IRA", "Brokerage", "Bank"]), file("Latest statement"), fullName(), email("Email")], "Send my checklist", ["Thanks, we got it", "We'll review and email next steps."], { also: ["accounting"] }),

  // Employee onboarding
  quick("hr.first-day-details", "hr", "First-day details", ["intake"], "What's ready for day one, and what isn't.", "employee-onboarding", "hr", [
    fullName("New hire name"), date("Start date", { required: true, half: true }),
    matrix("Ready for day one", ["Laptop and logins", "Desk or home kit", "Badge and keys", "First-week calendar", "Lunch buddy"], ["Ready", "On its way", "Not needed"], { required: true, key: "ready" }),
    text("T-shirt size", { half: true }), text("Food allergies", { half: true }), text("Emergency contact name and phone", { required: true }),
  ], "Send my details", ["Thanks", "See you on your first day."], { kind: "checklist", internal: true, also: ["general"] }),
  quick("it.laptop-preference", "it", "Laptop preference", ["intake"], "New hires pick a laptop and setup.", "employee-onboarding", "it hr", [one("Laptop", ["Mac", "Windows"], { required: true }), yesno("Need a second screen?"), fullName(), email()], "Send my pick", ["Thanks", "Your laptop will be ready on day one."], { internal: true }),
  tpl("food.new-staff-basics", "food", "New staff basics", ["intake"], "Papers, shirt size and an emergency contact.", {
    cats: "employee-onboarding", teams: "hr operations", also: ["hospitality"], added: "2026-11-08", internal: true,
    parts: [
      ["Your papers", matrix("Do you have these?", ["Food handler card", "Photo ID", "Bank details for pay"], ["Yes", "On the way", "Need help"], { required: true })],
      ["You", one("Work shirt size", ["S", "M", "L", "XL"], { required: true }), text("Who should we call in an emergency?", { required: true }), fullName(), email("Email"), phone()],
    ],
    submit: "Send my details", end: ["Thanks", "See you at your first shift."],
  }),

  // Patient intake
  quick("healthcare.new-patient-basics", "healthcare", "New patient basics", ["intake"], "Name, birth date, insurance and reason.", "patient-intake", "care", [fullName(), date("Date of birth", { required: true }), email("Email"), text("Insurance"), text("Insurance member ID"), text("Reason for your visit", { required: true })], "Send my details", ["Thanks, we got it", "We'll see you at your visit."], { phi: true, version: 2 }),
  quick("wellness.massage-intake-short", "wellness", "Short massage intake", ["intake"], "Pressure, focus areas and health notes.", "patient-intake", "care", [one("Pressure", ["Light", "Medium", "Firm"], { required: true }), text("Areas to focus on"), many("Any of these apply to you?", ["Pregnant", "Recent injury or surgery", "Blood clots or blood thinners", "Skin problem", "None of these"], { required: true, key: "health_check" }), text("Injuries or health notes"), fullName(), email("Email")], "Send my intake", ["Thanks", "Your therapist will read this before your session."], { phi: true, version: 2, also: ["beauty"] }),
  quick("pets.new-pet-basics", "pets", "New pet basics", ["intake"], "Pet name, kind, age and owner email.", "patient-intake", "care", [text("Pet's name", { required: true }), one("Kind", ["Dog", "Cat", "Other"], { required: true }), num("Age in years"), fullName("Owner name"), email("Email")], "Send my pet's details", ["Thanks", "We'll see you and your pet soon."]),

  // Project brief
  tpl("agency.one-page-brief", "agency", "One-page brief", ["intake", "request"], "A brief that reads like one paragraph.", {
    cats: "brief", teams: "sales success", also: ["creative"], added: "2026-11-08",
    parts: [
      ["The work",
        text("What you need made", { required: true, key: "piece", placeholder: "a launch video" }),
        text("Who it's for", { required: true, key: "audience", placeholder: "busy parents" }),
        text("What they should do", { required: true, key: "goal", placeholder: "book a visit" }),
      ],
      ["The dates", date("Deadline", { required: true, key: "deadline" }), fullName(), email("Email")],
    ],
    say: ["We need {piece} for {audience} by {deadline}.", "After they see it, they should {goal}.", "I'm {name}. Send questions to {email}."],
    submit: "Send brief", end: ["Thanks, we got it", "We'll reply with questions or a quote."],
  }),
  tpl("creative.design-brief-short", "creative", "Short design brief", ["intake", "request"], "Slide the look you have in mind.", {
    cats: "brief", teams: "sales", also: ["agency"], added: "2026-11-08",
    parts: [
      ["The look",
        text("What are we designing?", { required: true }), slider("Playful or serious?", 0, 10, { required: true, help: "0 is playful, 10 is serious." }),
        slider("Quiet or bold?", 0, 10, { required: true, help: "0 is quiet, 10 is bold." }), slider("Classic or modern?", 0, 10, { help: "0 is classic, 10 is modern." }),
      ],
      ["You", url("A design you love"), fullName(), email("Email")],
    ],
    submit: "Send brief", end: ["Thanks, we got it", "We'll email a quote and timeline."],
  }),
  quick("media.video-brief-short", "media", "Short video brief", ["intake", "request"], "Length, goal and due date for a video.", "brief", "marketing", [one("Length", ["Under 30 seconds", "1 minute", "2 to 5 minutes"], { required: true }), text("Goal of the video", { required: true }), date("Due date"), fullName(), email()], "Send brief", ["Thanks, we got it", "We'll email a plan and price."], { also: ["creative"] }),

  // Offboarding
  quick("hr.exit-reason", "hr", "Exit reason", ["intake"], "Last day and why, for the file.", "offboarding", "hr", [date("Last day", { required: true }), one("Reason", ["New job", "Moving", "School", "Retiring", "Other"], { required: true }), fullName(), email()], "Send my reason", ["Thanks", "HR will email your final steps."], { internal: true }),
  quick("it.return-my-equipment", "it", "Return my equipment", ["intake"], "List what's going back and how.", "offboarding", "it", [many("Items", ["Laptop", "Phone", "Badge", "Monitor", "Keys"], { required: true }), one("How?", ["Drop off", "Ship it"], { required: true }), fullName(), email()], "Start my return", ["Thanks", "We'll email a label or drop-off time."], { internal: true }),
  quick("saas.client-wrap-up", "saas", "Client wrap-up", ["intake"], "Close out an account with export and reason.", "offboarding", "success", [email(), yesno("Do you want an export of your data?", { required: true }), one("Main reason", ["Project done", "Budget", "Switching tools", "Other"])], "Send my answers", ["Thanks", "We'll email your export and final invoice."], { also: ["agency"] }),
];

export const WAVE3_OPS = [
  // Checklist
  quick("general.quick-checklist", "general", "Quick opening checklist", ["request"], "Five ticks to open the doors.", "checklist", "operations", [text("Your name", { required: true }), yesno("Lights and signs on?", { required: true }), yesno("Till counted?", { required: true }), yesno("Floors clear?", { required: true }), yesno("Doors unlocked?", { required: true })], "Save checklist", ["Saved", "The store is open."], { internal: true, also: ["retail", "food"] }),
  quick("hospitality.room-turn-check", "hospitality", "Room turn check", ["request"], "Bed, bath and supplies, marked line by line.", "checklist", "operations", [
    text("Room", { required: true, half: true }), text("Cleaned by", { required: true, half: true }),
    matrix("The room", ["Bed made", "Bathroom cleaned", "Floors vacuumed", "Trash out", "Towels and soap stocked", "Minibar filled"], ["Done", "Not yet"], { required: true }),
    text("Anything broken?"), file("Photo"),
  ], "Save room check", ["Saved", "The room is ready."], { internal: true }),
  quick("logistics.truck-pre-trip", "logistics", "Truck pre-trip check", ["request"], "Walk around the truck and mark each part.", "checklist", "operations", [
    text("Driver", { required: true, half: true }), text("Truck number", { required: true, half: true }),
    matrix("Outside", ["Tires and wheels", "Lights and signals", "Mirrors and glass", "Coupling and lines"], ["Pass", "Fail", "N/A"], { required: true }),
    matrix("In the cab", ["Brakes", "Steering", "Horn and wipers", "Seat belt"], ["Pass", "Fail", "N/A"], { required: true }),
    text("Problems found"),
  ], "Save truck check", ["Saved", "Drive safe."], { internal: true }),

  // Inspection
  quick("general.spot-check", "general", "Spot check", ["request"], "Five things to look at, marked in a minute.", "inspection", "operations", [
    text("Area", { required: true, half: true }), text("Checked by", { required: true, half: true }),
    matrix("What you saw", ["Clean and tidy", "Safe to use", "Stocked", "Signs in place", "Nothing broken"], ["Pass", "Fail"], { required: true, key: "saw" }),
    file("Photo"), text("Notes"),
  ], "Save", ["Saved", "The spot check is logged."], { internal: true, also: ["manufacturing", "construction"] }),
  quick("food.cooler-temp-check", "food", "Cooler temp check", ["request"], "Every fridge and freezer, morning and night.", "inspection", "operations", [
    date("Date", { required: true, half: true }), text("Checked by", { required: true, half: true }),
    table("Temperatures (°F)", ["Walk-in cooler", "Prep fridge", "Drinks fridge", "Freezer"], ["Opening", "Closing"], { required: true, key: "temperatures" }),
    long("What did you do about any that were off?"),
  ], "Log it", ["Logged", "Thanks for checking."], { internal: true }),
  quick("real_estate.move-out-walkthrough", "real_estate", "Move-out walkthrough", ["request"], "Room by room, with photos of any damage.", "inspection", "operations", [
    text("Unit", { required: true, half: true }), date("Move-out date", { required: true, half: true }),
    matrix("Room by room", ["Kitchen", "Bathroom", "Bedrooms", "Living room", "Floors and carpet", "Walls and paint", "Windows and blinds"], ["Good", "Worn", "Damaged"], { required: true, key: "rooms" }),
    yesno("All keys returned?", { required: true }), files("Photos"), long("Notes"),
  ], "Save", ["Saved", "The walkthrough is logged."], { internal: true }),

  // Report
  quick("general.end-of-day-report", "general", "End-of-day report", ["request"], "What got done and what's stuck.", "report", "operations", [text("Your name", { required: true }), long("What got done today?", { required: true }), text("Anything blocking you?")], "Send my report", ["Thanks", "Have a good evening."], { internal: true, also: ["construction", "retail"] }),
  quick("retail.daily-sales-report", "retail", "Daily sales report", ["request"], "Cash, card and online sales on one sheet.", "report", "operations finance", [
    date("Date", { required: true, half: true }), text("Store", { required: true, half: true }),
    table("Sales", ["Cash", "Card", "Online", "Gift cards"], ["Orders", "Total", "Refunds"], { required: true }),
    num("Cash in the drawer", { half: true }), text("Closed by", { required: true, half: true }),
    long("Notes for tomorrow"),
  ], "Send today's sales", ["Saved", "Today's numbers are in."], { internal: true }),
  tpl("education.behavior-note", "education", "Behavior note", ["request"], "A quick note about a student: praise or a worry.", {
    cats: "report", teams: "teachers", added: "2026-11-08", internal: true, kind: "tap",
    parts: [
      ["The note",
        text("Student's name", { required: true }), one("What kind of note is it?", ["Praise", "A worry", "Something serious"], { required: true }),
        one("Where was it?", ["Class", "Hallway", "Lunch", "Bus"]), one("Tell the family?", ["Yes", "Already did", "Not yet"]),
      ],
      ["What you saw", long("What did you see?", { required: true }), text("Your name")],
    ],
    submit: "Save", end: ["Saved", "The note is logged."],
  }),

  // Request
  tpl("general.simple-request", "general", "Simple request", ["request"], "Ask a teammate for something in one sentence.", {
    cats: "request", teams: "operations", also: ["hr", "it"], added: "2026-11-08", internal: true,
    parts: [
      ["The request",
        text("Thing you need", { required: true, key: "thing", placeholder: "a new badge" }), date("When you need it", { required: true, key: "day" }),
        text("What it's for", { key: "reason", placeholder: "a client visit" }),
      ],
      ["You", fullName(), email("Email")],
    ],
    say: ["Please could I have {thing} by {day}?", "It's for {reason}.", "Thanks, {name}. You can reach me at {email}."],
    submit: "Send my request", end: ["Request sent", "We'll email when it's done."],
  }),
  quick("general.status-update", "general", "Status update", ["request"], "Project, status and next step.", "request", "operations", [text("Project", { required: true }), one("Status", ["On track", "At risk", "Blocked", "Done"], { required: true }), text("Next step")], "Post my update", ["Thanks", "The update is saved."], { internal: true, also: ["agency"] }),
  quick("government.service-request", "government", "City service request", ["request"], "Report a pothole, streetlight or trash pickup.", "request", "operations", [one("Issue", ["Pothole", "Streetlight out", "Missed trash pickup", "Graffiti", "Other"], { required: true }), text("Location", { required: true }), file("Photo"), email("Email")], "Report this to the city", ["Thanks for reporting", "We'll email when it's fixed."]),
  quick("faith.prayer-request", "faith", "Prayer request", ["request"], "Share a request, with or without your name.", "request", "volunteers", [text("Your name, if you'd like"), long("Your request", { required: true }), yesno("May we share it with the prayer team?")], "Share my prayer request", ["Thank you", "We're keeping you in our prayers."]),

  // Tracking
  quick("general.time-log", "general", "Time log", ["request"], "Hours for each day of the week.", "tracking", "operations finance", [
    text("Your name", { required: true, half: true }), date("Week starting", { required: true, half: true }),
    table("Hours", ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"], ["Project or job", "Hours"], { required: true }),
    long("Anything to flag"),
  ], "Log it", ["Logged", "Your hours are saved."], { internal: true, also: ["agency", "construction"] }),
  quick("logistics.delivery-confirmation", "logistics", "Delivery confirmation", ["request"], "Proof of delivery with a photo and name.", "tracking", "operations", [text("Order or stop number", { required: true }), text("Received by", { required: true }), file("Photo")], "Confirm", ["Confirmed", "Delivery is logged."], { internal: true }),
  quick("fitness.workout-log", "fitness", "Workout log", ["request"], "Sets, reps and weight for each lift.", "tracking", "care", [
    date("Date", { required: true, half: true }), num("Minutes", { min: 1, half: true }),
    table("Lifts", ["Squat", "Bench press", "Deadlift", "Row", "Overhead press"], ["Sets", "Reps", "Weight"], { required: true }),
    one("How did it feel?", ["Easy", "Solid", "Hard", "Too much"]),
    email("Email"),
  ], "Log it", ["Logged", "Nice work."], { also: ["wellness"] }),

  // Incident report
  quick("general.near-miss", "general", "Near miss", ["request"], "Something almost went wrong. Where and what.", "incident", "operations", [text("Where?", { required: true }), long("What almost happened?", { required: true }), text("Your name, if you'd like")], "Report", ["Thanks for reporting", "This helps keep everyone safe."], { internal: true, also: ["construction", "manufacturing"] }),
  quick("education.playground-incident", "education", "Playground incident", ["request"], "Student, what happened and who helped.", "incident", "teachers care", [text("Student", { required: true }), text("What happened?", { required: true }), time("Time"), text("Staff who helped", { required: true })], "Report", ["Saved", "The office will call the family."], { internal: true }),
  tpl("hospitality.guest-incident", "hospitality", "Guest incident", ["request"], "Tap what happened, then add the details.", {
    cats: "incident", teams: "operations", also: ["food"], added: "2026-11-08", internal: true, kind: "tap",
    parts: [
      ["What happened",
        one("What kind of incident?", ["Injury", "Damage", "Lost item", "Noise", "Theft"], { required: true }),
        one("How serious is it?", ["Small", "Needs follow-up today", "We called for help"], { required: true }),
        one("Is the guest safe?", ["Yes", "No", "We're checking"], { required: true }),
      ],
      ["The details", text("Room or place", { required: true }), long("What did you see and do?", { required: true }), files("Photos")],
    ],
    submit: "Report", end: ["Saved", "The manager will follow up."],
  }),

  // Time off
  quick("hr.day-off-request", "hr", "Day off request", ["request"], "Ask for time off in one line.", "time-off", "hr", [
    date("From", { required: true, key: "from" }), date("To", { required: true, key: "to" }),
    drop("Type", ["vacation", "sick leave", "a personal day", "family care"], { required: true, key: "type", placeholder: "the reason" }),
    text("Who's covering", { key: "cover", placeholder: "who's covering" }), fullName(), email(),
  ], "Request my day off", ["Request sent", "Your manager will reply by email."], { say: ["I'd like time off from {from} to {to} for {type}.","{cover} is covering for me.","From {name}, at {email}."], internal: true, also: ["general"] }),
  quick("food.trade-a-shift", "food", "Trade a shift", ["request"], "The shift you can't work, and ones you could.", "time-off", "operations hr", [
    date("Shift you can't work", { required: true, key: "shift", half: true }), text("Who's covering?", { key: "cover", half: true, placeholder: "Leave empty if no one yet" }),
    times("Shifts I could take instead", WEEK, ["Open", "Mid", "Close"], { required: true, key: "could_take" }),
    fullName(), email("Email"),
  ], "Request my trade", ["Request sent", "Your manager will confirm."], { internal: true, also: ["retail", "hospitality"] }),
  quick("education.sub-request", "education", "Substitute request", ["request"], "Teachers ask for a sub.", "time-off", "teachers hr", [date("Date", { required: true }), text("Class and room", { required: true }), file("Lesson plan"), fullName(), email()], "Request a substitute", ["Request sent", "The office will confirm your sub."], { internal: true }),

  // IT request
  quick("it.password-reset", "it", "Password reset", ["request"], "Account and a way to reach you.", "it-request", "it", [fullName(), email(), one("Account", ["Email", "Laptop", "VPN", "Other app"], { required: true }), phone("Phone to reach you")], "Request a reset", ["Request sent", "IT will reach you shortly."], { internal: true }),
  quick("it.tool-access", "it", "Tool access request", ["request"], "Ask for access to a tool or folder.", "it-request", "it", [text("Tool or folder", { required: true }), text("Approving manager", { required: true }), fullName(), email()], "Request access", ["Request sent", "We'll email when you have access."], { internal: true, also: ["general"] }),
  quick("it.something-is-broken", "it", "Something is broken", ["request"], "What's broken and how bad.", "it-request", "it support", [text("What's broken?", { required: true }), one("How bad?", ["I can still work", "Slowing me down", "I can't work"], { required: true }), fullName(), email()], "Open a ticket", ["Ticket opened", "IT will be in touch."], { internal: true }),

  // Purchase request
  quick("general.buy-this", "general", "Buy this", ["request"], "A shopping list for work, one line an item.", "purchase-request", "operations finance", [
    rows("What to buy", ["Item", "Link", "How many:number", "Price each:number"], "Add an item", { required: true }),
    one("Needed", ["Today", "This week", "This month"], { required: true }),
    long("Why we need it"),
    fullName(), email(),
  ], "Send for approval", ["Request sent", "Your manager will approve or reply."], { internal: true }),
  tpl("education.classroom-supply-request", "education", "Classroom supply request", ["request"], "Pick supplies with prices, and see the total.", {
    cats: "purchase-request", teams: "teachers finance", added: "2026-11-08", internal: true,
    parts: [
      ["Your supplies",
        products("Supplies for the classroom", { "Copy paper, box": 42, "Markers, class set": 18, "Glue sticks, 12": 7, "Tissues, 6 boxes": 12, "Index cards": 4 }, { required: true, key: "supplies" }),
        calc("Supplies total", "supplies_total", "ifempty({supplies}, 0)"),
      ],
      ["You", text("Room number", { half: true }), text("Anything that's missing from the list", { half: true }), fullName(), email("Email")],
    ],
    submit: "Request supplies", end: ["Request sent", "The office will order it."],
  }),
  quick("construction.material-order-request", "construction", "Material order request", ["request"], "Crew asks for materials on a job.", "purchase-request", "operations", [text("Your name", { required: true }), text("Job", { required: true }), text("Materials and amounts", { required: true }), date("Needed on site by")], "Request materials", ["Request sent", "The office will order it."], { internal: true }),

  // Expense claim
  quick("general.receipt-upload", "general", "Receipt upload", ["request"], "Photo of a receipt and what it was for.", "expense", "finance", [file("Receipt", { required: true }), money("Amount", { required: true }), text("What was it for?", { required: true }), fullName(), email()], "Send my receipt", ["Receipt received", "Finance will add it to your next payout."], { internal: true }),
  quick("general.mileage-claim", "general", "Mileage claim", ["request"], "Miles for each reason, side by side.", "expense", "finance", [
    table("Miles this month", ["Client visits", "Site visits", "Training", "Errands for work"], ["Trips", "Miles"], { required: true }),
    one("Month", ["This month", "Last month"], { required: true }),
    fullName(), email(),
  ], "Send my claim", ["Claim received", "Finance will add it to your next payout."], { internal: true, also: ["healthcare", "construction"] }),
  quick("nonprofit.volunteer-reimbursement", "nonprofit", "Volunteer reimbursement", ["request"], "What you spent, line by line, with receipts.", "expense", "finance volunteers", [
    rows("What you spent", ["What it was for", "Date:date", "Amount:number"], "Add a cost", { required: true }),
    files("Receipts", { required: true }),
    one("Pay me back by", ["Bank transfer", "Check", "Keep it as a gift"], { required: true }),
    fullName(), email("Email"),
  ], "Send my claim", ["Thanks, we got it", "We'll pay you back within two weeks."], { also: ["faith"] }),

  // Maintenance request
  quick("general.fix-this", "general", "Fix this", ["request"], "What's broken, where, and a photo.", "maintenance", "operations", [text("What's broken?", { required: true }), text("Where?", { required: true }), file("Photo"), email()], "Request this fix", ["Request sent", "We'll email when it's fixed."], { internal: true, also: ["education", "hospitality"] }),
  tpl("real_estate.tenant-repair-request", "real_estate", "Tenant repair request", ["request"], "Tap what broke and how bad it is.", {
    cats: "maintenance", teams: "operations", added: "2026-11-08", kind: "tap",
    parts: [
      ["The problem",
        one("What needs fixing?", ["Water", "Heat or air", "Power", "Appliance", "Door or lock", "Other"], { required: true }),
        one("How bad is it?", ["It can wait", "This week please", "It's an emergency"], { required: true }),
        one("May we come in if you're out?", ["Yes", "Call me first"], { required: true }),
      ],
      ["The details", text("Your unit", { required: true }), files("Photos of it"), fullName(), email("Email")],
    ],
    submit: "Request this repair", end: ["Request sent", "We'll email to set a time."],
  }),
  quick("manufacturing.machine-issue", "manufacturing", "Machine issue", ["request"], "Machine, problem and how urgent.", "maintenance", "operations", [text("Machine", { required: true }), text("Problem", { required: true }), one("Urgency", ["Can wait", "Today", "Line is down"], { required: true }), text("Reported by", { required: true })], "Report this machine", ["Sent to maintenance", "Someone is on the way."], { internal: true }),

  // Return and warranty
  quick("ecommerce.quick-return", "ecommerce", "Quick return", ["request"], "Order number, item and reason.", "return", "support", [email("Email"), text("Order number", { required: true }), text("Item", { required: true }), one("Reason", ["Wrong size", "Damaged", "Not as shown", "Changed my mind"], { required: true })], "Request return", ["Request received", "We'll email a return label."], { also: ["retail"] }),
  quick("general.warranty-check", "general", "Warranty check", ["request"], "Is my product still covered?", "return", "support", [email("Email"), text("Product", { required: true }), text("Serial number"), date("Purchase date", { required: true })], "Check", ["Thanks, we got it", "We'll email whether it's covered."], { also: ["manufacturing", "automotive"] }),
  quick("retail.exchange-request", "retail", "Exchange request", ["request"], "Swap an item for a different size or color.", "return", "support operations", [text("Item", { required: true }), text("What would you like instead?", { required: true }), fullName(), email("Email")], "Request my exchange", ["Request received", "We'll email when it's ready."], { also: ["ecommerce"] }),
];

export const WAVE3_LEGAL = [
  // Consent
  tpl("general.simple-consent", "general", "Simple consent", ["intake"], "What you're agreeing to in plain words, and a signature.", {
    cats: "consent", teams: "operations", also: ["education", "nonprofit"], added: "2026-11-08",
    parts: [
      ["What it means",
        terms("Taking part", ["Joining is your choice, and you can stop at any time.", "We keep your answers private.", "We'll tell you if anything changes."]),
        text("What are you taking part in?", { required: true }),
      ],
      ["Your consent", agree("I agree to take part."), fullName(), email("Email"), sign("Signed by you")],
    ],
    submit: "Sign", end: ["Thank you", "Your consent is on file."],
  }),
  quick("healthcare.text-reminder-consent", "healthcare", "Text reminder consent", ["intake"], "Patients agree to text reminders.", "consent", "care", [fullName(), email("Email"), phone("Mobile phone", { required: true }), agree("You may text me visit reminders.")], "Agree", ["Thank you", "You'll get reminders by text."], { phi: true }),
  tpl("education.app-use-consent", "education", "Learning app consent", ["intake"], "Yes or no to each way your child may use the app.", {
    cats: "consent", teams: "teachers", added: "2026-11-08",
    parts: [
      ["What's OK", matrix("My child may", ["Use the app in class", "Use it at home", "Have a profile with a first name", "Turn on the microphone"], ["Yes", "No"], { required: true })],
      ["Your child", text("Your child's name", { required: true }), text("Teacher"), fullName(), email("Email"), sign("Parent or guardian signature")],
    ],
    submit: "Agree", end: ["Thank you", "Your consent is on file."],
  }),

  // Waiver
  tpl("general.quick-waiver", "general", "Quick waiver", ["intake"], "Three plain clauses, one tick and a signature.", {
    cats: "waiver", teams: "operations", also: ["fitness", "sports"], added: "2026-11-08",
    parts: [
      ["The risks",
        terms("Before you start", ["This activity can be tiring, and you could get hurt.", "You'll follow the staff's directions.", "You won't hold us responsible for accidents that aren't our fault."]),
        agree("I understand the risks."),
      ],
      ["Sign here", fullName(), date("Today's date", { required: true }), email("Email"), sign("Your signature")],
    ],
    submit: "Sign", end: ["Thank you", "Your waiver is on file."],
  }),
  quick("sports.minor-waiver-short", "sports", "Short minor waiver", ["intake"], "A parent signs for a child.", "waiver", "volunteers", [fullName("Parent or guardian name"), email("Email"), text("Child's name", { required: true }), agree("I give permission for my child to take part."), sign("Parent or guardian signature")], "Sign", ["Thank you", "Your waiver is on file."], { also: ["education"] }),
  tpl("events.activity-waiver", "events", "Activity waiver", ["intake"], "A few yes or no questions, then sign.", {
    cats: "waiver", teams: "events operations", also: ["hospitality"], added: "2026-11-08",
    parts: [
      ["About you",
        matrix("Tell us yes or no", ["I can swim", "I've done this before", "I have an injury you should know about"], ["Yes", "No"], { required: true }),
        text("Anything else the guide should know?"),
      ],
      ["Sign here", date("Day of the activity", { required: true }), fullName(), email("Email"), agree("I'll take part at my own risk."), sign("Sign to join in")],
    ],
    submit: "Sign", end: ["Thank you", "Have fun out there."],
  }),

  // Photo release
  tpl("general.photo-ok", "general", "Photo OK", ["intake"], "Say where we may use photos of you.", {
    cats: "release", teams: "marketing", also: ["events"], added: "2026-11-08",
    parts: [
      ["Where it's OK",
        matrix("May we use photos of you here?", ["Our website", "Social media", "Printed flyers", "Ads"], ["Yes", "No"], { required: true }),
        yesno("May we add your first name?"),
      ],
      ["Sign here", fullName(), email("Email"), sign("Sign for the photos")],
    ],
    submit: "Sign", end: ["Thank you", "Your choice is on file."],
  }),
  tpl("education.student-photo-ok", "education", "Student photo OK", ["intake"], "One sentence of consent, signed.", {
    cats: "release", teams: "teachers", added: "2026-11-08",
    parts: [
      ["Your child",
        text("Your child", { required: true, key: "child", placeholder: "your child's name" }), text("Class", { key: "class_name", placeholder: "class" }),
        drop("Where photos may be used", ["inside the school only", "in the yearbook", "on the school website", "anywhere the school shares news"], { required: true, key: "place", placeholder: "where" }),
      ],
      ["You", fullName(), email("Email"), sign("Signature of a parent or guardian")],
    ],
    say: ["I'm {name}, parent or guardian of {child} in {class_name}.", "You may use photos of my child {place}.", "My email is {email}."],
    submit: "Save my choice", end: ["Thank you", "Your choice is on file."],
  }),
  tpl("creative.model-release-short", "creative", "Short model release", ["intake"], "Four short clauses for a shoot, and a signature.", {
    cats: "release", teams: "operations", also: ["media"], added: "2026-11-08",
    parts: [
      ["The release",
        terms("What you're allowing", ["The photographer may use photos from this shoot in a portfolio and online.", "Photos won't be sold to stock sites.", "You may ask us to take one down.", "You're 18 or older, or a parent signs for you."]),
        text("Photographer"), date("Day of the shoot", { required: true }),
      ],
      ["Sign here", fullName(), email("Email"), agree("I allow these uses."), sign("Model's signature")],
    ],
    submit: "Sign", end: ["Thank you", "The release is on file."],
  }),

  // Data request
  tpl("general.delete-my-data", "general", "Delete my data", ["request"], "Tap what to delete, and tell us how to find you.", {
    cats: "data-request", teams: "support it", also: ["saas", "ecommerce"], added: "2026-11-08",
    parts: [
      ["What to delete",
        one("What should we delete?", ["Everything you have on me", "Just my marketing data", "Just my account"], { required: true }),
        one("How do you know us?", ["I'm a customer", "I signed up for news", "I applied for a job", "I'm not sure"], { required: true }),
      ],
      ["Finding your records", fullName(), email("Email")],
    ],
    submit: "Send request", end: ["Request received", "We'll email when it's done, within 30 days."],
  }),
  tpl("general.copy-of-my-data", "general", "Copy of my data", ["request"], "Mark what you'd like a copy of.", {
    cats: "data-request", teams: "support it", also: ["saas"], added: "2026-11-08",
    parts: [
      ["What to send",
        matrix("Send me a copy of", ["Account details", "Orders and payments", "Messages with you", "Marketing history"], ["Yes", "No"], { required: true }),
        one("File type", ["PDF", "Spreadsheet"]),
      ],
      ["Finding your records", fullName(), email("Email")],
    ],
    submit: "Send request", end: ["Request received", "We'll email your data within 30 days."],
  }),
  quick("general.stop-marketing-emails", "general", "Stop marketing emails", ["request"], "Opt out of marketing in one step.", "data-request", "marketing support", [email("Email"), many("Stop", ["Emails", "Texts", "Calls", "Mail"], { required: true }), text("Anything else?")], "Opt out", ["Done", "You won't hear from us for marketing."], { also: ["retail", "media"] }),

  // Terms agreement
  tpl("general.accept-the-terms", "general", "Accept the terms", ["intake"], "The main points in plain words, one tick and a signature.", {
    cats: "terms", teams: "operations", also: ["saas"], added: "2026-11-08",
    parts: [
      ["The main points",
        terms("Our terms, in short", ["You can cancel at any time.", "We bill on the first of the month.", "Your data belongs to you.", "Questions go to a real person."]),
        agree("I've read the terms and I accept them."),
      ],
      ["Sign here", fullName(), company("Company you sign for", { required: true }), email(), sign("Signature for the company")],
    ],
    submit: "Accept", end: ["Thank you", "Your acceptance is on file."],
  }),
  tpl("real_estate.house-rules-ok", "real_estate", "House rules OK", ["intake"], "Go through the house rules one by one, then sign.", {
    cats: "terms", teams: "operations", also: ["hospitality"], added: "2026-11-08",
    parts: [
      ["House rules",
        matrix("Are these OK with you?", ["No smoking inside", "Quiet after 10 pm", "Trash out on Thursdays", "Pets on a leash", "Ask before painting"], ["OK", "I have a question"], { required: true }),
        text("Your question, if you have one"),
      ],
      ["Sign here", text("Home or unit", { required: true }), fullName(), email("Email"), sign("Tenant signature")],
    ],
    submit: "Accept", end: ["Thank you", "Enjoy your stay."],
  }),
  quick("agency.scope-sign-off", "agency", "Scope sign-off", ["intake"], "A client signs off on a project scope.", "terms", "success sales", [text("Project", { required: true }), fullName(), email(), agree("I approve the scope we discussed."), sign("Signature")], "Sign off", ["Thank you", "We'll get started."], { also: ["consulting", "creative"] }),
];

