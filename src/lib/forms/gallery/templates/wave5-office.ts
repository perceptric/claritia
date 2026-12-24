// Wave 5 (docs/diverse-forms-plan.md Part 4). Offices and services: money, law, cover, city halls, coaches, creators and software teams.
// Each names its pages beside their questions, and asks for contact details last.
import type { FormTemplate } from "../types.ts";
import { fullName, email, phone, company, jobTitle, address, text, long, num, money, url, phone2, one, many, drop, yesno, matrix, stars, nps, scale, date, file, files, sign, products, table, rows, DAYS, WEEK, times, smileys, thumbs, slider, between, terms, fresh, signing } from "./build.ts";
import { calc } from "./calcKit.ts";

export const WAVE5_OFFICE: FormTemplate[] = [
  fresh("general.score-in-a-sentence", "general", "Score in a sentence", ["survey"], "Measure how likely customers are to recommend you, and learn the reason why.", "nps feedback", "success", [
    [
      "Your score",
      drop("Your score", ["10", "9", "8", "7", "6", "5", "4", "3", "2", "1", "0"], { required: true, key: "score", placeholder: "0 to 10" }),
      text("Reason for your score", { required: true, key: "because", placeholder: "your reason" }),
    ],
    ["Next steps", text("What could we do to improve your score?", { key: "lift", placeholder: "improved one thing" }), email("Email", { required: false })],
  ], "Submit feedback", ["Thank you for your feedback", "A member of our team reads every response."], { say: ["My likelihood of recommending you is {score} out of 10, because {because}.", "My score would be higher if you {lift}.", "You may contact me at {email} to discuss my feedback."] }),
  fresh("general.use-my-review", "general", "Review usage permission", ["feedback"], "Request signed permission to use a customer's review in your marketing.", "testimonial release", "marketing success", [
    ["Your words", long("Review text we would like to share", { required: true }), one("How would you like to be credited?", ["My full name", "My first name only", "Without my name"], { required: true })],
    [
      "Approval",
      terms("Permission details", ["We may use your words on our website and in ads.", "We may shorten your words, and we will keep their meaning.", "You may ask us to remove your words."]),
      fullName(), sign("Signature to grant permission"),
    ],
  ], "Grant permission", ["Thank you for your permission", "We will send you a link when your review is published."]),
  fresh("general.privacy-choices", "general", "Privacy choices", ["request"], "Let visitors choose how their data may be used and for how long.", "terms data-request", "operations marketing", [
    [
      "Your choices",
      one("May we use data about your visits to improve the site?", ["Yes", "No"], { required: true }), one("May we show you ads based on pages you have viewed?", ["Yes", "No"], { required: true }),
      one("May we share your data with our partners?", ["Yes", "No"], { required: true }),
    ],
    ["Savings", one("How long should we keep these choices?", ["For this visit only", "For one year", "Until I change my choices"], { required: true }), email("Email", { required: false })],
  ], "Save privacy choices", ["Your privacy choices have been saved", "You may return and change these choices at any time."], { kind: "tap" }),
  fresh("general.ask-what-you-know-about-me", "general", "Personal data request", ["request"], "Let people request a copy, deletion or correction of their personal data.", "data-request", "operations support", [
    [
      "Your request",
      drop("What would you like to request?", ["a copy of my data", "deletion of my data", "a correction to my data"], { required: true, key: "ask", placeholder: "what you'd like" }),
      text("How do you know us?", { required: true, key: "tie", placeholder: "I shopped here in May" }),
      drop("Where do you live?", ["the EU or UK", "California", "another US state", "somewhere else"], { required: true, key: "place", placeholder: "where you live" }),
    ],
    ["Contact details", fullName(), email("Email")],
  ], "Submit request", ["Your request has been received", "We respond within 30 days, and often much sooner."], { say: ["I'm writing to ask for {ask}.", "You may have my data because {tie}, and I live in {place}.", "I'm {name}. Please reply to {email}."] }),
  fresh("general.ask-to-buy-something", "general", "Single purchase request", ["request"], "Let employees request a purchase with the cost, supplier and reason.", "purchase-request", "finance operations", [
    [
      "Item details",
      text("Item requested", { required: true, key: "item", placeholder: "a standing desk" }), num("Estimated cost", { required: true, key: "cost", placeholder: "350" }),
      text("Supplier or store", { key: "shop", placeholder: "the store" }),
    ],
    [
      "Reason for the request",
      text("How will this purchase help?", { required: true, key: "why", placeholder: "it lets me stand while I work" }),
      text("Your manager's name", { required: true, key: "boss", placeholder: "your manager" }), email(),
    ],
  ], "Submit request", ["Your request has been submitted", "You will receive a response by email."], { say: ["I'd like to buy {item} for about ${cost} from {shop}.", "It would help because {why}.", "{boss} can approve this purchase. Please contact me at {email}."], internal: true, comes: "multi" }),
  fresh("saas.idea-in-a-sentence", "saas", "Idea in a sentence", ["feedback"], "Collect feature ideas along with when they are needed and the benefit expected.", "feature-request product-feedback", "product success", [
    [
      "Your idea",
      text("When do you need this feature?", { required: true, key: "when", placeholder: "I close the month" }),
      text("What would you like to be able to do?", { required: true, key: "wish", placeholder: "compare it with last year" }),
      text("What would this save you?", { key: "save", placeholder: "an hour a week" }),
    ],
    ["Your information", email()],
  ], "Submit idea", ["Thank you for your suggestion", "We will write to you if we build this feature or need more information."], { say: ["When {when}, I wish I could {wish}.", "It would save me {save}.", "For more information, you may contact me at {email}."] }),
  fresh("saas.before-you-report-a-bug", "saas", "Before you report a bug", ["request"], "Guide users through common fixes, then collect details of any remaining issue.", "bug-report", "support product", [
    ["Quick checks", matrix("Have you tried these steps?", ["Refreshed the page", "Signed out and back in", "Used another browser", "Turned off browser extensions"], ["Yes, without success", "Not yet"], { required: true })],
    ["Observations", long("Please describe the issue step by step", { required: true }), file("Screenshot of the issue"), text("Link to the affected page"), email()],
  ], "Submit report", ["Your report has been received", "Our team has the information it needs to begin investigating."]),
  fresh("saas.bug-bash-log", "saas", "Bug testing log", ["feedback"], "Let testers record each bug with its location, severity and screenshots.", "bug-report", "product it", [
    ["Findings", rows("Bugs found", ["Issue", "Location", "Severity, 1 to 3:number"], "Add a bug", { required: true, max: 25 }), files("Screenshots of the bugs")],
    ["Your setup", one("Device used for testing", ["Phone", "Laptop", "Tablet"], { required: true }), text("Tester's name", { required: true })],
  ], "Submit bug log", ["Your bug log has been received", "We will review the list this afternoon."], { internal: true }),
  fresh("saas.leaving-in-three-taps", "saas", "Account cancellation", ["feedback"], "Let customers close their account and share their reason for leaving.", "exit survey", "success product", [
    [
      "Final comments",
      one("What is your primary reason for leaving?", ["Price", "Missing features", "Difficulty of use", "Project completed"], { required: true }),
      one("What will you use instead?", ["Another product", "Spreadsheets", "No replacement needed"], { required: true }),
    ],
    ["Additional comments", one("Would you consider returning in the future?", ["Yes, if this issue is resolved", "Possibly", "No"], { required: true }), text("Additional comments")],
  ], "Close account", ["Your account is closed", "Your data will be kept safe for 30 days in case you change your mind."]),
  fresh("it.whats-acting-up", "it", "Type of technical issue", ["request"], "Collect the details of a technical issue and how much it affects work.", "it-request bug-report", "it support", [
    [
      "The problem",
      one("Type of technical issue", ["Laptop", "Phone", "Wi-Fi", "Printer", "Application"], { required: true }),
      one("How is this affecting your work?", ["I can work normally", "I can work, but slowly", "I am unable to work"], { required: true }),
      one("Was it working yesterday?", ["Yes", "No", "I had not used it before"], { required: true }),
    ],
    ["Location", text("Your desk or office location"), email()],
  ], "Submit request", ["Your request has been received", "Priority is given to anyone who is unable to work."], { internal: true }),
  fresh("it.ask-it-in-a-sentence", "it", "Ask IT in a sentence", ["request"], "Let staff request access, software or equipment and explain how it will be used.", "it-request", "it", [
    [
      "The request",
      drop("Type of request", ["access to", "a new", "a repair for", "help with"], { required: true, key: "kind", placeholder: "type of request" }),
      text("Item or system needed", { required: true, key: "thing", placeholder: "the sales folder" }), date("Date needed", { key: "by" }),
      text("How will you use it?", { required: true, key: "use", placeholder: "send the May report" }),
    ],
    ["Your details", fullName(), email("Email")],
  ], "Submit request", ["Your request has been received", "We will notify you when your request has been completed."], { say: ["I need {kind} {thing} by {by}.", "I will use it to {use}.", "I'm {name}, at {email}."], internal: true, comes: "multi" }),
  fresh("it.new-laptop-setup", "it", "New laptop setup", ["request"], "Tell IT which software and laptop a new employee needs before their first day.", "it-request employee-onboarding", "it hr", [
    [
      "Laptop requirements",
      matrix("Which software is required?", ["Email and calendar", "Design tools", "Development tools", "Accounting apps", "VPN"], ["Yes", "No", "Not sure"], { required: true }),
      one("Preferred laptop", ["Mac", "Windows"], { required: true }),
    ],
    ["Employee details", text("New employee's name", { required: true }), date("First day", { required: true }), address("Shipping address"), email("Manager's email")],
  ], "Request laptop setup", ["Your setup request has been received", "The laptop will ship three days before the employee's first day."], { internal: true, comes: "multi" }),
  fresh("hr.skills-self-check", "hr", "Skills self-check", ["survey"], "Let employees assess their current skills and set goals for development.", "evaluation scorecard", "hr", [
    [
      "Current skills",
      slider("Writing clearly", 0, 10, { required: true }), slider("Working with numbers", 0, 10, { required: true }),
      slider("Leading a meeting", 0, 10, { required: true }), slider("Giving feedback", 0, 10, { required: true }),
    ],
    ["Development goals", text("Which skill would you most like to develop?", { required: true }), text("A project that would help you develop"), email()],
  ], "Share with manager", ["Thank you for completing your self-check", "You and your manager will review it at your next one-on-one meeting."], { internal: true, comes: "multi" }),
  fresh("hr.equipment-return-sign-off", "hr", "Equipment return sign-off", ["intake"], "Record company equipment returned by a departing employee, with a signature.", "offboarding", "hr it", [
    ["Returned items", many("Items returned today", ["Laptop", "Charger", "Phone", "Badge", "Keys"], { required: true }), text("Are any items missing or damaged?")],
    [
      "Signature",
      terms("Terms of return", ["The items listed above have been returned.", "Work files remain with the company.", "The final paycheck will not be delayed by this form."]),
      text("Employee's name", { required: true }), date("Last day of employment", { required: true }), sign("Employee's signature"),
    ],
  ], "Sign and submit", ["Your equipment return has been recorded", "Thank you for your contributions. We wish you well."], { internal: true, copy: true }),
  fresh("hr.interview-times", "hr", "Interview times", ["booking"], "Let candidates share their interview availability, time zone and preferred format.", "job-application appointment", "recruiting hr", [
    ["Your availability", times("When are you available for an interview?", DAYS, ["9 am", "11 am", "2 pm", "4 pm"], { required: true }), text("Your time zone", { required: true })],
    [
      "Interview preferences",
      one("Preferred interview format", ["Video call", "Phone call", "In person"], { required: true }), text("Do you require any accommodations?"), fullName(),
      email("Email"),
    ],
  ], "Submit availability", ["Your availability has been received", "We will send an invitation with the names of your interviewers."], { comes: "multi" }),
  fresh("accounting.expense-in-a-sentence", "accounting", "Expense in a sentence", ["request"], "Let employees claim a single expense with the amount, purpose and receipt.", "expense", "finance", [
    [
      "Expense details",
      num("Amount spent", { required: true, key: "amount", placeholder: "42.50" }), text("Purpose of the expense", { required: true, key: "what", placeholder: "lunch with a client" }),
      date("Date of expense", { required: true, key: "day" }),
      drop("Payment method", ["my personal card", "the company card", "cash"], { required: true, key: "paid", placeholder: "payment method" }),
    ],
    ["Receipt", file("Photo of the receipt", { required: true }), email()],
  ], "Submit claim", ["Your expense claim has been received", "Your reimbursement will be included with the next payday."], { say: ["I spent ${amount} on {what} on {day}.", "I paid with {paid}. My email is {email}."], internal: true, comes: "multi" }),
  fresh("accounting.tax-appointment", "accounting", "Tax appointment", ["booking"], "Let clients request a tax appointment and choose how they would like to meet.", "appointment", "operations", [
    [
      "Appointment",
      times("Preferred appointment times", ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], ["9 am", "Noon", "3 pm", "6 pm"], { required: true }),
      one("How would you like to meet?", ["In person at our office", "Video call", "Document drop-off"], { required: true }),
    ],
    [
      "Tax information",
      many("Which of these applied to you this year?", ["Employment income", "Self-employment or business income", "Rental income", "Investment or cryptocurrency income", "Birth or adoption of a child"], { required: true }), fullName(),
      phone("Phone", { required: true }), email("Email"),
    ],
  ], "Request appointment", ["Your appointment request has been received", "We will send you a list of documents to bring."], { seasons: [1, 2, 3, 4], comes: "multi" }),
  fresh("accounting.engagement-letter", "accounting", "Engagement letter", ["intake"], "Set out accounting services, monthly fees and terms, and collect a signature.", "terms client-onboarding", "finance founders", [
    ["Services and fees", many("Services included", ["Monthly bookkeeping", "Payroll", "Sales tax", "Annual tax return"], { required: true }), money("Monthly fee", { required: true })],
    [
      "Terms and signature",
      terms("Terms of engagement", ["You provide bank statements by the 5th.", "We complete the month's books by the 20th.", "You review each return before we file it.", "Either party may end this engagement with 30 days' notice."]),
      company("Client name", { required: true }), fullName("Name of the person signing"), email(), sign("Sign the letter"),
    ],
  ], "Sign the letter", ["Your signed letter has been received", "We will send you the first list of required documents tomorrow."], { copy: true, comes: "multi" }),
  fresh("accounting.e-file-permission", "accounting", "E-file permission", ["intake"], "Collect a client's signed permission to file their tax return electronically.", "consent", "finance", [
    [
      "Your return",
      drop("Tax year", ["This year", "Last year", "Earlier year"], { required: true }), money("Refund or amount due", { required: true }),
      yesno("Have you reviewed every page of your return?", { required: true }),
    ],
    [
      "Approval",
      terms("By signing, you agree to the following", ["We will send your return to the tax office.", "The numbers above match your copy.", "You are responsible for the contents of your return."]),
      text("Taxpayer's name", { required: true }), sign("Taxpayer's signature"),
    ],
  ], "Authorize e-filing", ["Your authorization has been received", "We will write to you when the tax office accepts your return."], { copy: true }),
  fresh("accounting.tax-season-feedback", "accounting", "Tax season feedback", ["feedback"], "Gather client feedback on your service after tax season.", "csat feedback", "success", [
    [
      "Your experience",
      stars("How clear was your invoice?", { required: true }), stars("How promptly did we respond to you?", { required: true }),
      stars("How confident do you feel about your return?", { required: true }), smileys("How would you rate our service overall?", { required: true }),
    ],
    ["Next year", one("Will you file with us again?", ["Yes", "Probably", "Not sure"]), text("How could we save you time?")],
  ], "Submit feedback", ["Thank you for your feedback", "We appreciate your business and wish you a pleasant year."], { seasons: [4, 5], comes: "multi" }),
  fresh("accounting.how-tidy-are-your-books", "accounting", "Bookkeeping health check", ["quiz"], "Assess the state of a business's bookkeeping with four short questions.", "quiz scorecard", "marketing sales", [
    [
      "Your habits",
      one("When did you last reconcile your books with the bank?", ["This month", "This quarter", "Not sure"], { required: true, points: [3, 2, 0] }),
      one("Where do you keep your receipts?", ["In an app", "In a folder", "In no particular place"], { required: true, points: [3, 2, 0] }),
    ],
    [
      "Your numbers",
      one("Do you know last month's profit?", ["Yes, exactly", "Approximately", "No"], { required: true, points: [3, 1, 0] }),
      one("How do you keep business and personal funds?", ["In separate accounts", "Mostly in separate accounts", "In the same account"], { required: true, points: [3, 1, 0] }), email("Email"),
    ],
  ], "View score", { title: "Your score", text: "We have emailed you some recommended next steps.", score: [{ min: 9, title: "Very well organized", text: "Your books are in excellent condition. Tax season should be straightforward." }, { min: 4, title: "Good progress", text: "A monthly review would help you complete the remaining steps." }, { min: 0, title: "Improvements recommended", text: "Many business owners are in this position. We will send a simple first step." }] }),
  fresh("legal.mediation-times", "legal", "Mediation times", ["booking"], "Collect availability from everyone involved to schedule a mediation session.", "appointment poll", "operations", [
    ["Your availability", times("Times you are available to attend", DAYS, ["9 am", "1 pm"], { required: true }), slider("Number of hours you are available", 1, 8, { required: true, unit: "hours" })],
    [
      "Case details",
      text("Case name or number", { required: true }), one("Your role in the case", ["Party to the case", "Lawyer", "Mediator"], { required: true }),
      yesno("Would you prefer separate rooms?"), fullName(), email("Email"),
    ],
  ], "Submit availability", ["Your availability has been received", "We will propose a date that suits everyone."], { comes: "multi" }),
  fresh("legal.asset-and-debt-list", "legal", "Asset and debt list", ["intake"], "Collect an itemized list of a client's assets and debts for a legal matter.", "intake", "operations", [
    ["Assets", rows("List of assets", ["Asset", "Estimated value:number", "Name of owner"], "Add something", { required: true, max: 30 })],
    ["Debts", rows("List of debts", ["Creditor", "Amount owed:number"], "Add a debt", { max: 20 }), files("Account statements"), text("Related legal matter"), fullName(), email("Email")],
  ], "Submit list", ["Your list has been received", "We will contact you if we need documents for any item."], { comes: "multi", resume: true }),
  fresh("legal.law-firm-client-feedback", "legal", "Law firm client feedback", ["feedback"], "Gather client feedback on communication and billing after a matter closes.", "csat testimonial", "success", [
    [
      "Your lawyer",
      stars("Clarity of explanations", { required: true }), stars("Responsiveness to your calls", { required: true }), stars("Regular updates on your matter", { required: true }),
      scale("Did the bill match your expectations?", "Much higher", "As expected", { required: true }),
    ],
    ["Your comments", text("What would you tell someone considering our firm?"), yesno("May we call you about your feedback?")],
  ], "Submit feedback", ["Thank you for your feedback", "We appreciate the time you have taken to share your experience."], { comes: "multi" }),
  fresh("legal.startup-legal-checkup", "legal", "Startup legal checkup", ["quiz"], "Help founders identify legal gaps before they speak with investors.", "scorecard eligibility", "marketing sales", [
    [
      "Your company",
      one("Is the company legally formed?", ["Yes", "In progress", "No"], { required: true, points: [3, 1, 0] }),
      one("Has everyone assigned their work to the company?", ["Everyone", "Some people", "No one yet"], { required: true, points: [3, 1, 0] }),
    ],
    [
      "Documents",
      one("Are the founders' shares subject to vesting?", ["Yes", "No", "Not familiar with vesting"], { required: true, points: [3, 0, 0] }),
      one("Is your company name trademarked?", ["Yes", "Filed", "No"], { required: true, points: [2, 1, 0] }), email(),
    ],
  ], "View result", { title: "Your legal checkup result", text: "We have emailed you notes on each of your answers.", score: [{ min: 9, title: "Ready for investors", text: "Your documents are in good order. We suggest keeping them in one folder." }, { min: 4, title: "Some gaps to address", text: "Most can be resolved quickly. Begin with ownership of the work." }, { min: 0, title: "A consultation is recommended", text: "An early stage is the easiest time to address these matters." }] }),
  fresh("legal.speak-for-me", "legal", "Case contact authorization", ["intake"], "Let clients authorize a trusted person to discuss their case with your firm.", "consent", "operations", [
    [
      "Authorized contacts",
      text("Name of the authorized person", { required: true }), phone2("Authorized person's phone number", { required: true }),
      many("What may this person do?", ["Receive updates", "Send documents", "Make appointments"], { required: true }),
    ],
    [
      "Signature",
      terms("Terms of authorization", ["We may share case details with this person.", "This person cannot make decisions for you.", "You may withdraw this authorization in writing."]),
      fullName("Client name"), sign("Client signature"),
    ],
  ], "Submit authorization", ["Your authorization has been saved", "We will check this authorization each time this person calls."], { copy: true }),
  fresh("insurance.home-inventory", "insurance", "Home inventory", ["intake"], "Help policyholders record their belongings, with photos, in case of a claim.", "intake tracking", "support", [
    ["Your belongings", rows("Items in your home", ["Item", "Room", "Purchase date:date", "Purchase price:number"], "Add an item", { required: true, max: 30 }), files("Photos of each room")],
    ["Your policy", text("Policy number, if available"), address("Address of the insured home"), fullName(), email("Email")],
  ], "Save inventory", ["Your home inventory has been saved", "We recommend updating it once a year or after a major purchase."], { also: ["personal"], resume: true, comes: "multi" }),
  fresh("insurance.adjuster-visit-times", "insurance", "Adjuster visit times", ["booking"], "Schedule an adjuster's inspection after a customer files a claim.", "appointment inspection", "operations", [
    [
      "Visit details",
      times("Preferred times for the adjuster's visit", DAYS, ["8 to 10", "10 to 12", "1 to 3", "3 to 5"], { required: true }),
      one("Is the property safe to enter?", ["Yes", "Partially", "No"], { required: true }),
    ],
    ["Your claim", text("Claim number", { required: true }), address("Location of the damage", { required: true }), phone("Phone", { required: true }), email("Email")],
  ], "Request visit", ["Your visit request has been received", "The adjuster will call you when they are on the way."], { comes: "multi" }),
  fresh("insurance.cancel-my-policy", "insurance", "Request policy cancellation", ["request"], "Let customers request a policy cancellation with a date, reason and signature.", "exit terms", "support operations", [
    [
      "Your policy",
      text("Policy number to cancel", { required: true }), date("Cancellation date", { required: true }),
      one("What is your primary reason for canceling?", ["Found a better price", "Sold the insured car or home", "Covered by another policy", "Other"], { required: true }),
    ],
    [
      "Acknowledgment and signature",
      terms("Important information about cancellation", ["You will not be covered after this date.", "Any money remaining will be refunded to you.", "A gap in coverage may increase your next premium."]),
      fullName("Policyholder's name"), email("Email"), sign("Policyholder's signature"),
    ],
  ], "Request policy cancellation", ["Your request has been received", "We will send you confirmation that the policy has ended."], { comes: "multi" }),
  fresh("insurance.renewal-checkup", "insurance", "Policy renewal review", ["survey"], "Learn about changes in a customer's circumstances before their policy renews.", "questionnaire", "sales success", [
    ["This year", matrix("Have any of these changed in the past year?", ["Moved to a new home", "Purchased a car", "Added a new driver", "Renovated the home", "Purchased jewelry or art"], ["Yes", "No"], { required: true })],
    ["Next year", between("Preferred deductible ($)", 250, 5000, { step: 250 }), text("Please provide details of any changes"), fullName(), email("Email")],
  ], "Submit changes", ["Your information has been received", "We will compare options before your renewal date."]),
  fresh("insurance.claim-feedback", "insurance", "Claim feedback", ["feedback"], "Gather feedback on the claims experience after a claim has been paid.", "csat feedback", "success", [
    [
      "Your claim experience",
      stars("How easy was it to file your claim?", { required: true }), stars("How courteous was our team?", { required: true }), stars("How satisfied were you with the speed of your claim?", { required: true }),
      nps("Would you recommend us to a friend?", { required: true }),
    ],
    ["Your comments", text("What was the most difficult part of the process?"), text("Claim number")],
  ], "Submit feedback", ["Thank you for your feedback", "We are sorry for what you experienced and appreciate your comments."], { comes: "multi" }),
  fresh("insurance.what-cover-do-i-need", "insurance", "Coverage needs assessment", ["lead"], "Learn about a customer's situation so an agent can suggest suitable coverage.", "qualify lead-generation", "sales", [
    [
      "Lifestyle",
      one("Do you own your home?", ["Yes", "No, I rent"], { required: true }), one("Does anyone depend on your income?", ["Yes", "No"], { required: true }),
      one("Number of cars in your household", ["None", "One", "Two or more"], { required: true }),
    ],
    ["Concerns", one("Which risk concerns you most?", ["Major medical expenses", "Loss of income", "Damage at home", "Legal liability"], { required: true }), email("Email")],
  ], "Request suggestions", ["Your request has been received", "An agent will send you a short list and explain each type of coverage clearly."]),
  fresh("government.records-copies-order", "government", "Records copies order", ["order"], "Let residents order certified copies of official records and view the fee.", "order data-request", "operations", [
    [
      "Copies requested",
      products("Certified copies", { "Birth certificate": 15, "Marriage certificate": 12, "Property deed": 5, "Courier delivery": 20 }, { required: true, key: "copies" }),
      calc("Total fee", "fee", "ifempty({copies}, 0)"),
    ],
    [
      "Record details",
      text("Name on the record", { required: true }), text("Year of the record, approximate if unknown", { required: true, half: true }), file("Copy of your photo ID", { required: true }),
      fullName("Your name"), address("Mailing address", { required: true }),
    ],
  ], "Order copies", ["Your order has been received", "Copies are mailed within ten business days."], { comes: "multi" }),
  fresh("government.building-inspection-times", "government", "Building inspection times", ["booking"], "Let property owners request an inspection time and list the work to be inspected.", "appointment inspection", "operations", [
    [
      "The inspection",
      times("Preferred inspection times", DAYS, ["Morning", "Afternoon"], { required: true }),
      many("Work ready for inspection", ["Foundation", "Framing", "Electrical wiring", "Plumbing", "Final inspection"], { required: true }),
    ],
    ["The site", text("Permit number", { required: true }), address("Address of the inspection site", { required: true }), phone("Contact person at the site", { required: true })],
  ], "Request inspection", ["Your inspection request has been received", "Please call before 7 am if you need to cancel."], { also: ["construction"] }),
  fresh("government.park-shelter-permit", "government", "Park shelter permit", ["application"], "Let residents reserve a park shelter and agree to the park rules.", "reservation terms", "operations", [
    [
      "Reservation details",
      one("Preferred shelter", ["Lakeside", "Oak grove", "Playground"], { required: true }), date("Preferred date", { required: true }),
      num("Number of guests", { required: true }),
    ],
    [
      "Park rules",
      terms("Rules of use", ["Shelters close at sunset.", "Fires are permitted only in the grills.", "Take your trash with you.", "Keep music at a level that allows normal conversation."]),
      fullName("Permit holder's name"), phone("Phone", { required: true }), sign("Permit holder's signature"),
    ],
  ], "Submit application", ["Your application has been received", "Please bring the permit with you on the day of your visit."], { comes: "multi" }),
  fresh("government.library-hours-poll", "government", "Library hours poll", ["survey"], "Gather visitors' preferences on library opening hours.", "poll survey", "operations", [
    [
      "The hours",
      one("When would you be most likely to visit?", ["Early morning", "Lunchtime", "After work", "Sunday"], { required: true }),
      one("Which hours could be reduced to extend weekends?", ["Monday mornings", "Friday nights", "None of these"], { required: true }),
    ],
    [
      "Your visits",
      one("What is your main reason for visiting?", ["Books", "Quiet study space", "Computers", "Children's events"], { required: true }),
      one("How did you get here today?", ["On foot", "By bus", "By car", "By bicycle"]),
    ],
  ], "Submit vote", ["Thank you for your vote", "New hours will be posted at the end of the month."]),
  fresh("government.city-services-survey", "government", "City services survey", ["survey"], "Let residents rate city services and identify priorities in their neighborhood.", "survey csat", "operations", [
    [
      "City services",
      stars("Trash pickup", { required: true }), stars("Street repair", { required: true }), stars("Parks", { required: true }), stars("Street lights", { required: true }),
      stars("Snow and leaf removal"),
    ],
    ["Your neighborhood", text("Neighborhood or ZIP", { required: true }), text("What should the city address first?")],
  ], "Submit ratings", ["Thank you for your feedback", "Results will be presented at the council meeting, which is open to everyone."], { comes: "multi" }),
  fresh("government.neighborhood-needs-check", "government", "Neighborhood needs check", ["survey"], "Learn from residents which amenities their block has, lacks or needs repaired.", "survey checklist", "operations volunteers", [
    ["Your block", matrix("Does your block have each of these?", ["A safe crossing", "Shade trees", "A bus stop nearby", "Working lights", "A place to sit"], ["Yes", "No", "Yes, but it needs repair"], { required: true })],
    ["Your opinion", text("Nearest corner", { required: true }), one("Would you like to volunteer to plant or paint?", ["Yes", "Maybe", "No"]), email("Email", { required: false })],
  ], "Submit responses", ["Thank you for your responses", "We will map every response and share the results."], { also: ["nonprofit"] }),
  fresh("government.pothole-in-a-sentence", "government", "Street problem report", ["request"], "Let residents report a street problem with its location, severity and a photo.", "maintenance report", "operations", [
    [
      "The problem",
      drop("Type of problem", ["a pothole", "a dark street light", "a fallen branch", "a missing sign"], { required: true, key: "what", placeholder: "what you see" }),
      text("Location", { required: true, key: "where", placeholder: "5th and Oak" }),
      drop("Severity", ["small", "getting worse", "dangerous"], { required: true, key: "bad", placeholder: "severity" }),
    ],
    ["Proof", file("Photo of the problem"), email("Email", { required: false })],
  ], "Submit report", ["Your report has been received", "A crew is sent the same day for dangerous problems."], { say: ["There is {what} at {where}, and it is {bad}.", "Please notify me at {email} when it has been repaired."] }),
  fresh("coaching.group-call-times", "coaching", "Group call times", ["survey"], "Find the group call time that suits the most participants.", "poll class", "operations", [
    ["Your times", times("Times you are available to join live", WEEK, ["7 am", "Noon", "6 pm", "8 pm"], { required: true }), text("City you will be calling from", { required: true })],
    ["The call", one("If you are unable to attend", ["Please send the recording", "Please send notes", "I expect to attend"], { required: true }), text("Suggested topic for the group"), email("Email")],
  ], "Submit availability", ["Your availability has been received", "The time with the most votes will be selected."]),
  fresh("coaching.coaching-agreement", "coaching", "Coaching agreement", ["intake"], "Set out the coaching period, goals and confidentiality terms, and collect a signature.", "terms client-onboarding", "founders sales", [
    ["Our work", one("Length of the coaching program", ["Three months", "Six months", "A year"], { required: true }), text("What would you like to achieve through coaching?", { required: true })],
    [
      "The agreement",
      terms("Coaching terms", ["We meet twice a month for 50 minutes.", "Sessions may be rescheduled with one day's notice.", "What you share remains confidential between us.", "Coaching is not therapy or medical care."]),
      fullName("Client name"), email("Email"), sign("Client signature"),
    ],
  ], "Sign agreement", ["Your signed agreement has been received", "I will email you the first set of available session times."], { copy: true }),
  fresh("coaching.session-feedback", "coaching", "Session feedback", ["feedback"], "Gather brief client feedback after a session to improve the next one.", "feedback", "success", [
    [
      "Today",
      smileys("How do you feel after the session?", { required: true }), scale("Did we discuss what matters most to you?", "Not at all", "Completely", { required: true }),
      scale("How clear are your next steps?", "Unclear", "Clear", { required: true }),
    ],
    ["Future visits", text("What was most valuable to you?"), text("What should we leave out next time?")],
  ], "Submit feedback", ["Thank you for your feedback", "I will read your comments before our next session."]),
  fresh("coaching.how-you-like-to-work", "coaching", "Working style preferences", ["survey"], "Help team members understand each other's working styles across five scales.", "personality questionnaire", "hr success", [
    [
      "Work preferences",
      scale("How do you think best?", "Alone", "In discussion with others", { required: true }), scale("How detailed do you like plans to be?", "Flexible", "Very detailed", { required: true }),
      scale("How do you prefer to receive difficult news?", "Gently", "Directly", { required: true }),
    ],
    [
      "Working with others",
      scale("What is your usual role in meetings?", "Mostly listening", "Mostly speaking", { required: true }), scale("How do you make decisions?", "Slowly", "Quickly", { required: true }),
      text("Your first name and team", { required: true }),
    ],
  ], "Submit preferences", ["Your preferences have been received", "We encourage you to compare your preferences with those of your team."], { also: ["hr", "consulting"], comes: "multi" }),
  fresh("coaching.mood-and-energy-log", "coaching", "Mood and energy log", ["survey"], "Help clients track their daily mood, energy and focus and what affects them.", "tracking", "care success", [
    ["Today", slider("Mood", 0, 10, { required: true }), slider("Energy", 0, 10, { required: true }), slider("Focus", 0, 10, { required: true })],
    ["Your day", text("What improved your mood or energy today?"), text("What reduced your energy today?"), date("Date of this entry", { required: true })],
  ], "Save entry", ["Your entry has been saved", "We encourage you to return tomorrow. A week of entries can reveal helpful patterns."], { also: ["wellness", "personal"], comes: "multi" }),
  fresh("consulting.mutual-nda", "consulting", "Mutual NDA", ["intake"], "Set out confidentiality terms for both parties and collect a signature.", "terms", "founders sales", [
    ["The parties", company("Your company name", { required: true }), text("Subject of our discussions", { required: true })],
    [
      "The agreement",
      terms("Both parties agree to the following", ["Use the information shared only for this project.", "Share the information only with people who need it.", "Return or delete the information if asked.", "This agreement lasts for two years."]),
      fullName("Name of the person signing"), jobTitle("Your job title"), email(), sign("Signature"),
    ],
  ], "Sign agreement", ["Your signed agreement has been received", "We will add our signature and send you a copy."], { also: ["legal", "agency"], copy: true, comes: "multi" }),
  fresh("consulting.process-health-check", "consulting", "Process health check", ["survey"], "Assess how well a business process is managed and where time is lost.", "scorecard evaluation", "operations sales", [
    [
      "The process",
      text("Name of the process", { required: true }),
      matrix("Does each statement apply to this process today?", ["One person is responsible for it", "It is documented", "It is measured", "New employees can learn it in a day", "It continues when someone is absent"], ["Yes", "Partly", "No"], { required: true }),
    ],
    ["The cost", slider("Estimated hours lost per week", 0, 80, { unit: "hours" }), email()],
  ], "Request review", ["Your responses have been received", "We will send notes on the two areas most in need of improvement."]),
  fresh("consulting.workshop-pulse", "consulting", "Workshop midpoint feedback", ["feedback"], "Gather participant feedback at the break to improve the rest of the workshop.", "engagement feedback", "success", [
    [
      "Current situation",
      thumbs("Is the pace of the workshop right for you?", { required: true }), thumbs("Is the content useful for your work?", { required: true }),
      thumbs("Are you able to see and hear clearly?", { required: true }),
    ],
    ["After the break", text("What would you like more of?"), text("Is there a question you would like us to answer?")],
  ], "Submit feedback", ["Thank you for your feedback", "We will make the changes we can before we resume."], { also: ["events", "education"] }),
  fresh("consulting.how-i-buy", "consulting", "Buyer decision survey", ["survey"], "Learn what prompts business purchases, what delays them and who decides.", "market-research", "marketing product", [
    [
      "Previous experience",
      text("What did you purchase?", { required: true, key: "thing", placeholder: "payroll software" }),
      text("What prompted the purchase?", { required: true, key: "spark", placeholder: "a late payday" }),
      text("What almost prevented the purchase?", { required: true, key: "block", placeholder: "the setup fee" }),
    ],
    ["Decision factors", drop("Who made the final decision?", ["I decided alone", "my manager decided", "the team decided"], { required: true, key: "who", placeholder: "who decided" }), email()],
  ], "Submit response", ["Thank you for your response", "Your gift card will be sent to you by email."], { say: ["The last thing I bought for work was {thing}, after {spark}.", "What almost prevented the purchase was {block}. In the end, {who}.", "You may contact me at {email} with further questions."] }),
  fresh("media.fan-merch-order", "media", "Fan merchandise order", ["order"], "Let fans order shirts, stickers and posters from a link in your profile.", "order", "marketing sales", [
    [
      "Selections",
      products("Merchandise", { "Logo tee": 28, "Hoodie": 55, "Sticker pack": 6, "Signed poster": 20 }, { required: true, key: "shop" }),
      one("Shirt or hoodie size", ["S", "M", "L", "XL", "2XL"]), calc("Order total", "shop_total", "ifempty({shop}, 0)"),
    ],
    ["Shipping", fullName(), address("Shipping address", { required: true }), email("Email")],
  ], "Place order", ["Your order has been received", "Your order will ship within one week."], { also: ["ecommerce"] }),
  fresh("media.recording-slots", "media", "Recording slots", ["booking"], "Let guests choose a recording time and share their microphone setup.", "appointment", "operations", [
    [
      "Time slot",
      times("Times you are available to record", DAYS, ["10 am", "1 pm", "4 pm", "7 pm"], { required: true }),
      one("What type of microphone will you use?", ["Dedicated microphone", "Headset microphone", "Built-in laptop microphone"], { required: true }),
    ],
    ["The episode", text("How is your name pronounced?", { required: true }), url("Link you would like us to share"), email("Email")],
  ], "Submit availability", ["Your availability has been received", "We will send you the recording link and a few introductory questions."]),
  fresh("media.brand-deal-agreement", "media", "Brand partnership agreement", ["intake"], "Set out the content, deadlines, fee and terms of a brand partnership.", "sponsorship terms", "sales founders", [
    ["Partnership details", table("Content to be delivered", ["Videos", "Stories", "Posts"], ["Quantity", "Publication deadline"], { required: true }), money("Fee", { required: true })],
    [
      "Terms and signature",
      terms("Terms of agreement", ["Every post will state that it is an advertisement.", "One round of changes is included.", "Half of the fee is due now, and half is due when the content is live.", "You may reuse the posts for 90 days."]),
      company("Brand name", { required: true }), fullName("Name of the brand representative"), email(), sign("Brand signature"),
    ],
  ], "Sign agreement", ["Your signed agreement has been received", "Please send us the product, and we will begin filming."], { kind: "sign", copy: true, comes: "multi" }),
  fresh("media.episode-launch-checklist", "media", "Episode launch checklist", ["feedback"], "Confirm that every task is complete before a new episode is published.", "checklist", "marketing", [
    ["The episode", matrix("Status of each task", ["Final audio", "Title and show notes", "Cover art", "Guest approval", "Social media clips"], ["Completed", "In progress", "Not needed"], { required: true })],
    ["Launch day", date("Publication date", { required: true }), text("Episode title", { required: true }), text("Person responsible for publishing")],
  ], "Submit checklist", ["Your checklist has been submitted", "Thank you for your work on this episode."], { internal: true }),
  fresh("media.ready-to-start-a-podcast", "media", "Podcast readiness assessment", ["quiz"], "Help future hosts assess their ideas, audience and time before they begin.", "quiz", "marketing", [
    [
      "Your idea",
      one("How many episode ideas do you have today?", ["20 or more", "About ten", "Two or three"], { required: true, points: [3, 2, 0] }),
      one("How well do you know your intended audience?", ["I have a specific listener in mind", "I have a general group in mind", "It is for everyone"], { required: true, points: [3, 1, 0] }),
    ],
    [
      "Your time",
      one("Hours available each week", ["Five or more", "Two to four", "Fewer than two"], { required: true, points: [3, 2, 0] }),
      one("What would you do if growth were slow for six months?", ["Continue as planned", "Change the approach", "Stop the podcast"], { required: true, points: [3, 2, 0] }), email("Email"),
    ],
  ], "View result", { title: "Your result", text: "We have emailed you a starter list.", score: [{ min: 10, title: "Ready to begin", text: "You have the ideas and the time. Start with three episodes." }, { min: 5, title: "Nearly ready", text: "Choose one type of listener, and write ten titles for that person." }, { min: 0, title: "Consider a five-episode season", text: "A short season is a good way to find out whether you enjoy podcasting." }] }),
  fresh("creative.photo-print-order", "creative", "Photo print order", ["order"], "Let clients order prints, frames and photo books from their gallery.", "order", "sales", [
    [
      "Print selection",
      products("Prints and frames", { "4 x 6 print": 3, "8 x 10 print": 14, "Framed 11 x 14": 75, "Photo book": 120 }, { required: true, key: "sizes" }),
      text("Photo numbers from the gallery", { required: true }), calc("Order total", "prints_total", "ifempty({sizes}, 0)"),
    ],
    ["Finish and delivery", one("Paper finish", ["Matte", "Glossy"], { required: true }), address("Delivery address", { required: true }), fullName(), email("Email")],
  ], "Order prints", ["Your print order has been received", "Your prints should arrive in about ten days."], { comes: "multi" }),
  fresh("healthcare.medical-records-release", "healthcare", "Medical records release", ["intake"], "Let patients authorize a clinic to share their medical records.", "patient-intake consent", "care operations", [
    [
      "The patient",
      text("Patient's full name", { required: true }), date("Date of birth", { required: true }), phone("Phone"),
    ],
    [
      "Records requested",
      text("Clinic that holds your records", { required: true }), text("Clinic's phone, fax or address", { required: true, key: "from_contact" }),
      many("Records to be shared", ["Visit notes", "Lab results", "X-rays and scans", "Immunization records", "Medication list", "Billing records", "All records"], { required: true }),
      many("Sensitive records to share, only if selected", ["Mental health care", "Alcohol and drug treatment", "HIV testing and care", "Genetic tests"], { key: "protected_records" }),
      one("Date range of the records", ["All dates", "The past year", "The past 2 years", "Other dates"], { required: true, key: "dates" }),
      text("Please specify the dates", { required: true, key: "other_dates", show: { key: "dates", op: "is", value: "Other dates" } }),
    ],
    [
      "Recipient details",
      text("Name of the recipient", { required: true }), text("Recipient's phone, fax or address", { required: true, key: "to_contact" }),
      one("Purpose of the release", ["Continuing my care", "Insurance", "Legal", "Personal use", "Other"], { required: true, key: "purpose" }),
      date("Expiration date of this permission", { required: true, key: "ends_on" }),
    ],
    [
      "Authorization and signature",
      terms("Terms of this authorization", [
        "We will share only the records you selected, with the person or clinic you named.",
        "You are not required to sign. Your care, payment and benefits do not depend on it.",
        "You may withdraw this permission in writing at any time. This will not undo what has already been shared.",
        "Once shared, the records may be shared again by the recipient, and privacy law may no longer protect them.",
        "You will receive a copy of this form after you sign.",
      ]),
      ...signing(),
    ],
  ], "Authorize release", ["Your authorization has been received", "Most clinics send records within a week."], { phi: true, copy: true, comes: "multi", version: 2 }),
  fresh("wellness.pain-and-sleep-check-in", "wellness", "Pain and sleep check-in", ["intake"], "Learn about a client's pain, sleep and stress before their next visit.", "patient-intake", "care", [
    [
      "Your week",
      slider("Current pain level", 0, 10, { required: true, help: "0 is no pain, 10 is the worst pain you have experienced." }), slider("Pain level on your most difficult day", 0, 10, { required: true }),
      slider("Average hours of sleep per night", 0, 12, { required: true, unit: "hours" }), slider("Stress level", 0, 10),
    ],
    ["Your visit", text("What helped relieve your symptoms?"), text("Patient's name", { required: true }), date("Date of birth", { required: true }), date("Date of your next visit")],
  ], "Submit check-in", ["Your check-in has been received", "Your therapist will review your responses before you arrive."], { phi: true, comes: "multi" }),
];
