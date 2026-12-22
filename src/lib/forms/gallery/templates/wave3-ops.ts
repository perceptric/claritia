// Wave 3, simple forms: Intake and onboarding, Operations, and Consent and legal (docs/template-wave3-plan.md Part 2).
import { agree, date, email, file, files, fullName, long, many, money, num, one, phone, quick, sign, text, time, url, yesno, matrix, table, drop, times, WEEK, rows, terms } from "./build.ts";

export const WAVE3_INTAKE = [
  // Intake
  quick("general.two-minute-intake", "general", "Two-minute intake", ["intake"], "Who you are and what you need, short.", "intake", "operations success", [fullName(), email("Email"), phone(), text("What do you need help with?", { required: true })], "Send", ["Thanks, we got it", "We'll reach out to get started."], { also: ["consulting", "legal"] }),
  quick("coaching.new-client-basics", "coaching", "New client basics", ["intake"], "Goal, timeline and how to reach you.", "intake", "care founders", [fullName(), email("Email"), text("Your main goal", { required: true }), one("When do you want results?", ["In a month", "In 3 months", "This year"])], "Send", ["Thanks", "We'll use this for your first session."], { also: ["wellness"] }),
  quick("accounting.tax-intake-short", "accounting", "Short tax intake", ["intake"], "Filing status and what changed this year.", "intake", "finance", [fullName(), email("Email"), one("Filing status", ["Single", "Married filing jointly", "Married filing separately", "Head of household"], { required: true }), many("New this year", ["New job", "New home", "New baby", "Started a business", "None"])], "Send", ["Thanks, we got it", "We'll email a document list."]),

  // Client onboarding
  quick("agency.welcome-questions", "agency", "Welcome questions", ["intake"], "Main contact, goal and a link to start.", "client-onboarding", "success", [fullName("Main contact"), email(), url("Website"), text("Top goal for the first 90 days", { required: true })], "Send", ["Welcome aboard", "We'll use this for our kickoff."], { also: ["consulting", "saas"] }),
  quick("saas.setup-call-prep", "saas", "Setup call prep", ["intake"], "Three answers before a setup call.", "client-onboarding", "success", [email(), one("Team size", ["1 to 5", "6 to 20", "21 to 100", "Over 100"], { required: true }), text("Tools you use today")], "Send", ["Thanks", "We'll come prepared."]),
  quick("finance.new-client-checklist", "finance", "New client checklist", ["intake"], "Accounts and a document upload to start.", "client-onboarding", "finance success", [fullName(), email("Email"), many("Accounts to move over", ["401(k)", "IRA", "Brokerage", "Bank"]), file("Latest statement")], "Send", ["Thanks, we got it", "We'll review and email next steps."], { also: ["accounting"] }),

  // Employee onboarding
  quick("hr.first-day-details", "hr", "First-day details", ["intake"], "What's ready for day one, and what isn't.", "employee-onboarding", "hr", [
    fullName("New hire name"), date("Start date", { required: true, half: true }),
    matrix("Ready for day one", ["Laptop and logins", "Desk or home kit", "Badge and keys", "First-week calendar", "Lunch buddy"], ["Ready", "On its way", "Not needed"], { required: true, key: "ready" }),
    text("T-shirt size", { half: true }), text("Food allergies", { half: true }), text("Emergency contact name and phone", { required: true }),
  ], "Send", ["Thanks", "See you on your first day."], { kind: "checklist", internal: true, also: ["general"] }),
  quick("it.laptop-preference", "it", "Laptop preference", ["intake"], "New hires pick a laptop and setup.", "employee-onboarding", "it hr", [fullName(), email(), one("Laptop", ["Mac", "Windows"], { required: true }), yesno("Need a second screen?")], "Send", ["Thanks", "Your laptop will be ready on day one."], { internal: true }),
  quick("food.new-staff-basics", "food", "New staff basics", ["intake"], "Contact, shirt size and food handler card.", "employee-onboarding", "hr operations", [fullName(), email("Email"), phone("Phone", { required: true }), one("Shirt size", ["S", "M", "L", "XL"]), file("Food handler card")], "Send", ["Thanks", "See you at your first shift."], { internal: true, also: ["hospitality"] }),

  // Patient intake
  quick("healthcare.new-patient-basics", "healthcare", "New patient basics", ["intake"], "Name, birth date, insurance and reason.", "patient-intake", "care", [fullName(), email("Email"), date("Date of birth", { required: true }), text("Insurance"), text("Reason for your visit", { required: true })], "Send", ["Thanks, we got it", "We'll see you at your visit."], { phi: true }),
  quick("wellness.massage-intake-short", "wellness", "Short massage intake", ["intake"], "Pressure, focus areas and health notes.", "patient-intake", "care", [fullName(), email("Email"), one("Pressure", ["Light", "Medium", "Firm"], { required: true }), text("Areas to focus on"), text("Injuries or health notes")], "Send", ["Thanks", "Your therapist will read this before your session."], { phi: true, also: ["beauty"] }),
  quick("pets.new-pet-basics", "pets", "New pet basics", ["intake"], "Pet name, kind, age and owner email.", "patient-intake", "care", [fullName("Owner name"), email("Email"), text("Pet's name", { required: true }), one("Kind", ["Dog", "Cat", "Other"], { required: true }), num("Age in years")], "Send", ["Thanks", "We'll see you and your pet soon."]),

  // Project brief
  quick("agency.one-page-brief", "agency", "One-page brief", ["intake", "request"], "What, when and how much in four answers.", "brief", "sales success", [fullName(), email(), long("What do you need?", { required: true }), date("Deadline")], "Send brief", ["Thanks, we got it", "We'll reply with questions or a quote."], { also: ["creative"] }),
  quick("creative.design-brief-short", "creative", "Short design brief", ["intake", "request"], "Project, style and a sample link.", "brief", "sales", [fullName(), email("Email"), one("Project", ["Logo", "Flyer", "Social posts", "Website", "Other"], { required: true }), url("A design you like")], "Send brief", ["Thanks, we got it", "We'll email a quote and timeline."], { also: ["agency"] }),
  quick("media.video-brief-short", "media", "Short video brief", ["intake", "request"], "Length, goal and due date for a video.", "brief", "marketing", [fullName(), email(), one("Length", ["Under 30 seconds", "1 minute", "2 to 5 minutes"], { required: true }), text("Goal of the video", { required: true }), date("Due date")], "Send brief", ["Thanks, we got it", "We'll email a plan and price."], { also: ["creative"] }),

  // Offboarding
  quick("hr.exit-reason", "hr", "Exit reason", ["intake"], "Last day and why, for the file.", "offboarding", "hr", [fullName(), email(), date("Last day", { required: true }), one("Reason", ["New job", "Moving", "School", "Retiring", "Other"], { required: true })], "Send", ["Thanks", "HR will email your final steps."], { internal: true }),
  quick("it.return-my-equipment", "it", "Return my equipment", ["intake"], "List what's going back and how.", "offboarding", "it", [fullName(), email(), many("Items", ["Laptop", "Phone", "Badge", "Monitor", "Keys"], { required: true }), one("How?", ["Drop off", "Ship it"], { required: true })], "Send", ["Thanks", "We'll email a label or drop-off time."], { internal: true }),
  quick("saas.client-wrap-up", "saas", "Client wrap-up", ["intake"], "Close out an account with export and reason.", "offboarding", "success", [email(), yesno("Do you want an export of your data?", { required: true }), one("Main reason", ["Project done", "Budget", "Switching tools", "Other"])], "Send", ["Thanks", "We'll email your export and final invoice."], { also: ["agency"] }),
];

export const WAVE3_OPS = [
  // Checklist
  quick("general.quick-checklist", "general", "Quick opening checklist", ["request"], "Five ticks to open the doors.", "checklist", "operations", [text("Your name", { required: true }), yesno("Lights and signs on?", { required: true }), yesno("Till counted?", { required: true }), yesno("Floors clear?", { required: true }), yesno("Doors unlocked?", { required: true })], "Done", ["Saved", "The store is open."], { internal: true, also: ["retail", "food"] }),
  quick("hospitality.room-turn-check", "hospitality", "Room turn check", ["request"], "Bed, bath and supplies, marked line by line.", "checklist", "operations", [
    text("Room", { required: true, half: true }), text("Cleaned by", { required: true, half: true }),
    matrix("The room", ["Bed made", "Bathroom cleaned", "Floors vacuumed", "Trash out", "Towels and soap stocked", "Minibar filled"], ["Done", "Not yet"], { required: true }),
    text("Anything broken?"), file("Photo"),
  ], "Done", ["Saved", "The room is ready."], { internal: true }),
  quick("logistics.truck-pre-trip", "logistics", "Truck pre-trip check", ["request"], "Walk around the truck and mark each part.", "checklist", "operations", [
    text("Driver", { required: true, half: true }), text("Truck number", { required: true, half: true }),
    matrix("Outside", ["Tires and wheels", "Lights and signals", "Mirrors and glass", "Coupling and lines"], ["Pass", "Fail", "N/A"], { required: true }),
    matrix("In the cab", ["Brakes", "Steering", "Horn and wipers", "Seat belt"], ["Pass", "Fail", "N/A"], { required: true }),
    text("Problems found"),
  ], "Done", ["Saved", "Drive safe."], { internal: true }),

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
  quick("general.end-of-day-report", "general", "End-of-day report", ["request"], "What got done and what's stuck.", "report", "operations", [text("Your name", { required: true }), long("What got done today?", { required: true }), text("Anything blocking you?")], "Send", ["Thanks", "Have a good evening."], { internal: true, also: ["construction", "retail"] }),
  quick("retail.daily-sales-report", "retail", "Daily sales report", ["request"], "Cash, card and online sales on one sheet.", "report", "operations finance", [
    date("Date", { required: true, half: true }), text("Store", { required: true, half: true }),
    table("Sales", ["Cash", "Card", "Online", "Gift cards"], ["Orders", "Total", "Refunds"], { required: true }),
    num("Cash in the drawer", { half: true }), text("Closed by", { required: true, half: true }),
    long("Notes for tomorrow"),
  ], "Send", ["Saved", "Today's numbers are in."], { internal: true }),
  quick("education.behavior-note", "education", "Behavior note", ["request"], "Log a classroom note to share with a family.", "report", "teachers", [text("Student", { required: true }), one("Kind", ["Praise", "Concern"], { required: true }), text("What happened?", { required: true })], "Save", ["Saved", "The note is logged."], { internal: true }),

  // Request
  quick("general.simple-request", "general", "Simple request", ["request"], "What you need and by when.", "request", "operations", [fullName(), email(), text("What do you need?", { required: true }), date("Needed by")], "Send", ["Request sent", "We'll email when it's done."], { internal: true, also: ["hr", "it"] }),
  quick("general.status-update", "general", "Status update", ["request"], "Project, status and next step.", "request", "operations", [text("Project", { required: true }), one("Status", ["On track", "At risk", "Blocked", "Done"], { required: true }), text("Next step")], "Send", ["Thanks", "The update is saved."], { internal: true, also: ["agency"] }),
  quick("government.service-request", "government", "City service request", ["request"], "Report a pothole, streetlight or trash pickup.", "request", "operations", [one("Issue", ["Pothole", "Streetlight out", "Missed trash pickup", "Graffiti", "Other"], { required: true }), text("Location", { required: true }), file("Photo"), email("Email")], "Send", ["Thanks for reporting", "We'll email when it's fixed."]),
  quick("faith.prayer-request", "faith", "Prayer request", ["request"], "Share a request, with or without your name.", "request", "volunteers", [text("Your name, if you'd like"), long("Your request", { required: true }), yesno("May we share it with the prayer team?")], "Send", ["Thank you", "We're keeping you in our prayers."]),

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
  quick("hospitality.guest-incident", "hospitality", "Guest incident", ["request"], "Log a guest complaint or accident.", "incident", "operations", [text("Room or area", { required: true }), one("Kind", ["Complaint", "Injury", "Damage", "Lost item"], { required: true }), text("What happened?", { required: true })], "Report", ["Saved", "The manager will follow up."], { internal: true, also: ["food"] }),

  // Time off
  quick("hr.day-off-request", "hr", "Day off request", ["request"], "Ask for time off in one line.", "time-off", "hr", [
    date("From", { required: true, key: "from" }), date("To", { required: true, key: "to" }),
    drop("Type", ["vacation", "sick leave", "a personal day", "family care"], { required: true, key: "type", placeholder: "the reason" }),
    text("Who's covering", { key: "cover", placeholder: "who's covering" }), fullName(), email(),
  ], "Request", ["Request sent", "Your manager will reply by email."], { say: ["I'd like time off from {from} to {to} for {type}.","{cover} is covering for me.","From {name}, at {email}."], internal: true, also: ["general"] }),
  quick("food.trade-a-shift", "food", "Trade a shift", ["request"], "The shift you can't work, and ones you could.", "time-off", "operations hr", [
    date("Shift you can't work", { required: true, key: "shift", half: true }), text("Who's covering?", { key: "cover", half: true, placeholder: "Leave empty if no one yet" }),
    times("Shifts I could take instead", WEEK, ["Open", "Mid", "Close"], { required: true, key: "could_take" }),
    fullName(), email("Email"),
  ], "Request", ["Request sent", "Your manager will confirm."], { internal: true, also: ["retail", "hospitality"] }),
  quick("education.sub-request", "education", "Substitute request", ["request"], "Teachers ask for a sub.", "time-off", "teachers hr", [fullName(), email(), date("Date", { required: true }), text("Class and room", { required: true }), file("Lesson plan")], "Request", ["Request sent", "The office will confirm your sub."], { internal: true }),

  // IT request
  quick("it.password-reset", "it", "Password reset", ["request"], "Account and a way to reach you.", "it-request", "it", [fullName(), email(), one("Account", ["Email", "Laptop", "VPN", "Other app"], { required: true }), phone("Phone to reach you")], "Request", ["Request sent", "IT will reach you shortly."], { internal: true }),
  quick("it.tool-access", "it", "Tool access request", ["request"], "Ask for access to a tool or folder.", "it-request", "it", [fullName(), email(), text("Tool or folder", { required: true }), text("Approving manager", { required: true })], "Request", ["Request sent", "We'll email when you have access."], { internal: true, also: ["general"] }),
  quick("it.something-is-broken", "it", "Something is broken", ["request"], "What's broken and how bad.", "it-request", "it support", [fullName(), email(), text("What's broken?", { required: true }), one("How bad?", ["I can still work", "Slowing me down", "I can't work"], { required: true })], "Send", ["Ticket opened", "IT will be in touch."], { internal: true }),

  // Purchase request
  quick("general.buy-this", "general", "Buy this", ["request"], "A shopping list for work, one line an item.", "purchase-request", "operations finance", [
    rows("What to buy", ["Item", "Link", "How many:number", "Price each:number"], "Add an item", { required: true }),
    one("Needed", ["Today", "This week", "This month"], { required: true }),
    long("Why we need it"),
    fullName(), email(),
  ], "Request", ["Request sent", "Your manager will approve or reply."], { internal: true }),
  quick("education.classroom-supply-request", "education", "Classroom supply request", ["request"], "Teachers ask for supplies.", "purchase-request", "teachers finance", [fullName(), email(), text("What do you need?", { required: true }), num("How many?"), money("About how much?")], "Request", ["Request sent", "The office will order it."], { internal: true }),
  quick("construction.material-order-request", "construction", "Material order request", ["request"], "Crew asks for materials on a job.", "purchase-request", "operations", [text("Your name", { required: true }), text("Job", { required: true }), text("Materials and amounts", { required: true }), date("Needed on site by")], "Request", ["Request sent", "The office will order it."], { internal: true }),

  // Expense claim
  quick("general.receipt-upload", "general", "Receipt upload", ["request"], "Photo of a receipt and what it was for.", "expense", "finance", [fullName(), email(), file("Receipt", { required: true }), money("Amount", { required: true }), text("What was it for?", { required: true })], "Send", ["Receipt received", "Finance will add it to your next payout."], { internal: true }),
  quick("general.mileage-claim", "general", "Mileage claim", ["request"], "Miles for each reason, side by side.", "expense", "finance", [
    table("Miles this month", ["Client visits", "Site visits", "Training", "Errands for work"], ["Trips", "Miles"], { required: true }),
    one("Month", ["This month", "Last month"], { required: true }),
    fullName(), email(),
  ], "Send", ["Claim received", "Finance will add it to your next payout."], { internal: true, also: ["healthcare", "construction"] }),
  quick("nonprofit.volunteer-reimbursement", "nonprofit", "Volunteer reimbursement", ["request"], "What you spent, line by line, with receipts.", "expense", "finance volunteers", [
    rows("What you spent", ["What it was for", "Date:date", "Amount:number"], "Add a cost", { required: true }),
    files("Receipts", { required: true }),
    one("Pay me back by", ["Bank transfer", "Check", "Keep it as a gift"], { required: true }),
    fullName(), email("Email"),
  ], "Send", ["Thanks, we got it", "We'll pay you back within two weeks."], { also: ["faith"] }),

  // Maintenance request
  quick("general.fix-this", "general", "Fix this", ["request"], "What's broken, where, and a photo.", "maintenance", "operations", [text("What's broken?", { required: true }), text("Where?", { required: true }), file("Photo"), email()], "Send", ["Request sent", "We'll email when it's fixed."], { internal: true, also: ["education", "hospitality"] }),
  quick("real_estate.tenant-repair-request", "real_estate", "Tenant repair request", ["request"], "Unit, problem and when we can come in.", "maintenance", "operations", [fullName(), email("Email"), text("Unit", { required: true }), text("What needs fixing?", { required: true }), yesno("May we enter if you're not home?")], "Send", ["Request sent", "We'll email to set a time."]),
  quick("manufacturing.machine-issue", "manufacturing", "Machine issue", ["request"], "Machine, problem and how urgent.", "maintenance", "operations", [text("Machine", { required: true }), text("Problem", { required: true }), one("Urgency", ["Can wait", "Today", "Line is down"], { required: true }), text("Reported by", { required: true })], "Send", ["Sent to maintenance", "Someone is on the way."], { internal: true }),

  // Return and warranty
  quick("ecommerce.quick-return", "ecommerce", "Quick return", ["request"], "Order number, item and reason.", "return", "support", [email("Email"), text("Order number", { required: true }), text("Item", { required: true }), one("Reason", ["Wrong size", "Damaged", "Not as shown", "Changed my mind"], { required: true })], "Request return", ["Request received", "We'll email a return label."], { also: ["retail"] }),
  quick("general.warranty-check", "general", "Warranty check", ["request"], "Is my product still covered?", "return", "support", [email("Email"), text("Product", { required: true }), text("Serial number"), date("Purchase date", { required: true })], "Check", ["Thanks, we got it", "We'll email whether it's covered."], { also: ["manufacturing", "automotive"] }),
  quick("retail.exchange-request", "retail", "Exchange request", ["request"], "Swap an item for a different size or color.", "return", "support operations", [fullName(), email("Email"), text("Item", { required: true }), text("What would you like instead?", { required: true })], "Request", ["Request received", "We'll email when it's ready."], { also: ["ecommerce"] }),
];

export const WAVE3_LEGAL = [
  // Consent
  quick("general.simple-consent", "general", "Simple consent", ["intake"], "Name, a yes and a signature.", "consent", "operations", [fullName(), email("Email"), agree("I agree to take part."), sign("Signature")], "Sign", ["Thank you", "Your consent is on file."], { also: ["education", "nonprofit"] }),
  quick("healthcare.text-reminder-consent", "healthcare", "Text reminder consent", ["intake"], "Patients agree to text reminders.", "consent", "care", [fullName(), email("Email"), phone("Mobile phone", { required: true }), agree("You may text me visit reminders.")], "Agree", ["Thank you", "You'll get reminders by text."], { phi: true }),
  quick("education.app-use-consent", "education", "Learning app consent", ["intake"], "Parents agree to a learning app.", "consent", "teachers", [fullName("Parent or guardian name"), email("Email"), text("Student", { required: true }), agree("My child may use the learning app.")], "Agree", ["Thank you", "Your consent is on file."]),

  // Waiver
  quick("general.quick-waiver", "general", "Quick waiver", ["intake"], "Read, agree and sign.", "waiver", "operations", [fullName(), email("Email"), agree("I understand the risks and release the business from claims."), sign("Signature")], "Sign", ["Thank you", "Your waiver is on file."], { also: ["fitness", "sports"] }),
  quick("sports.minor-waiver-short", "sports", "Short minor waiver", ["intake"], "A parent signs for a child.", "waiver", "volunteers", [fullName("Parent or guardian name"), email("Email"), text("Child's name", { required: true }), agree("I give permission for my child to take part."), sign("Parent or guardian signature")], "Sign", ["Thank you", "Your waiver is on file."], { also: ["education"] }),
  quick("events.activity-waiver", "events", "Activity waiver", ["intake"], "A one-day waiver for an activity.", "waiver", "events operations", [fullName(), email("Email"), date("Activity date", { required: true }), agree("I accept the risks of this activity."), sign("Signature")], "Sign", ["Thank you", "Have fun out there."], { also: ["hospitality"] }),

  // Photo release
  quick("general.photo-ok", "general", "Photo OK", ["intake"], "A yes to photos, with a signature.", "release", "marketing", [fullName(), email("Email"), one("Photos of me may be used", ["Anywhere", "Only inside the company", "Not at all"], { required: true }), sign("Signature")], "Sign", ["Thank you", "Your choice is on file."], { also: ["events"] }),
  quick("education.student-photo-ok", "education", "Student photo OK", ["intake"], "Parents say yes or no to class photos.", "release", "teachers", [fullName("Parent or guardian name"), email("Email"), text("Student", { required: true }), one("Photos of my child may be used", ["Yes", "Only in school", "No"], { required: true })], "Send", ["Thank you", "Your choice is on file."]),
  quick("creative.model-release-short", "creative", "Short model release", ["intake"], "A model agrees to photo use.", "release", "operations", [fullName(), email("Email"), date("Shoot date", { required: true }), agree("I allow use of photos from this shoot."), sign("Signature")], "Sign", ["Thank you", "The release is on file."], { also: ["media"] }),

  // Data request
  quick("general.delete-my-data", "general", "Delete my data", ["request"], "Ask a business to delete your data.", "data-request", "support it", [fullName(), email("Email you use with us"), agree("Please delete my personal data.")], "Send request", ["Request received", "We'll email when it's done, within 30 days."], { also: ["saas", "ecommerce"] }),
  quick("general.copy-of-my-data", "general", "Copy of my data", ["request"], "Ask for a copy of what a business holds about you.", "data-request", "support it", [fullName(), email("Email you use with us"), one("Format", ["PDF", "Spreadsheet"], { required: true })], "Send request", ["Request received", "We'll email your data within 30 days."], { also: ["saas"] }),
  quick("general.stop-marketing-emails", "general", "Stop marketing emails", ["request"], "Opt out of marketing in one step.", "data-request", "marketing support", [email("Email"), many("Stop", ["Emails", "Texts", "Calls", "Mail"], { required: true }), text("Anything else?")], "Opt out", ["Done", "You won't hear from us for marketing."], { also: ["retail", "media"] }),

  // Terms agreement
  quick("general.accept-the-terms", "general", "Accept the terms", ["intake"], "Name, email and a yes to the terms.", "terms", "operations", [fullName(), email("Email"), text("Company", { map: "company" }), agree("I have read and accept the terms.")], "Accept", ["Thank you", "Your acceptance is on file."], { also: ["saas"] }),
  quick("real_estate.house-rules-ok", "real_estate", "House rules OK", ["intake"], "House rules a guest or tenant reads and accepts.", "terms", "operations", [
    terms("House rules", ["Quiet hours are 10 pm to 7 am.", "No smoking or vaping indoors.", "Pets need a yes from us first.", "Parties and extra overnight guests aren't allowed.", "Tell us about anything broken the same day."]),
    fullName(), email("Email"), text("Unit or stay dates", { required: true, key: "stay" }), agree("I accept the house rules."), sign("Signature"),
  ], "Accept", ["Thank you", "Enjoy your stay."], { also: ["hospitality"] }),
  quick("agency.scope-sign-off", "agency", "Scope sign-off", ["intake"], "A client signs off on a project scope.", "terms", "success sales", [fullName(), email(), text("Project", { required: true }), agree("I approve the scope we discussed."), sign("Signature")], "Sign off", ["Thank you", "We'll get started."], { also: ["consulting", "creative"] }),
];

