// Wave 5 (docs/diverse-forms-plan.md Part 4). Offices and services: money, law, cover, city halls, coaches, creators and software teams.
// Each names its pages beside their questions, and asks for contact details last.
import type { FormTemplate } from "../types.ts";
import { fullName, email, phone, company, jobTitle, address, text, long, num, money, url, phone2, one, many, drop, yesno, matrix, stars, nps, scale, date, file, files, sign, products, table, rows, DAYS, WEEK, times, smileys, thumbs, slider, between, terms, fresh, signing } from "./build.ts";
import { calc } from "./calcKit.ts";

export const WAVE5_OFFICE: FormTemplate[] = [
  fresh("general.score-in-a-sentence", "general", "Score in a sentence", ["survey"], "The 0 to 10 question, asked the way a person would.", "nps feedback", "success", [
    [
      "Your score",
      drop("Your score", ["10", "9", "8", "7", "6", "5", "4", "3", "2", "1", "0"], { required: true, key: "score", placeholder: "0 to 10" }),
      text("Because", { required: true, key: "because", placeholder: "your reason" }),
    ],
    ["What's next", text("What would lift it", { key: "lift", placeholder: "one thing" }), email("Email", { required: false })],
  ], "Send my score", ["Thank you", "A real person reads every one of these."], { say: ["I'd give you {score} out of 10 for telling a friend, because {because}.", "It would go up if you {lift}.", "Write to me at {email} if you'd like to talk."] }),
  fresh("general.use-my-review", "general", "Use my review", ["feedback"], "Ask to quote a review, and get a signed yes.", "testimonial release", "marketing success", [
    ["Your words", long("The words we'd like to share", { required: true }), one("How should we sign it?", ["Full name", "First name", "No name"], { required: true })],
    [
      "Your OK",
      terms("What you're allowing", ["We may use your words on our website and in ads.", "We may shorten them, and we'll keep their meaning.", "You can ask us to take them down."]),
      fullName(), sign("Sign to share your words"),
    ],
  ], "Say yes", ["Thank you so much", "We'll send you a link when it's up."]),
  fresh("general.privacy-choices", "general", "Privacy choices", ["request"], "Let people choose what you may do with their data.", "terms data-request", "operations marketing", [
    [
      "Your choices",
      one("Use my visits to improve the site?", ["Yes", "No"], { required: true }), one("Show me ads based on what I looked at?", ["Yes", "No"], { required: true }),
      one("Share my data with partners?", ["Yes", "No"], { required: true }),
    ],
    ["Saving them", one("Keep these choices for", ["This visit", "A year", "Until I change them"], { required: true }), email("Email", { required: false })],
  ], "Save my choices", ["Saved", "You can come back and change these any time."], { kind: "tap" }),
  fresh("general.ask-what-you-know-about-me", "general", "Ask what you know about me", ["request"], "A data request that reads like a short letter.", "data-request", "operations support", [
    [
      "Your request",
      drop("What you'd like", ["a copy of my data", "my data deleted", "a mistake fixed"], { required: true, key: "ask", placeholder: "what you'd like" }),
      text("How you know us", { required: true, key: "tie", placeholder: "I shopped here in May" }),
      drop("Where you live", ["the EU or UK", "California", "another US state", "somewhere else"], { required: true, key: "place", placeholder: "where you live" }),
    ],
    ["Reaching you", fullName(), email("Email")],
  ], "Send my letter", ["Your letter arrived", "We answer within 30 days, and often much sooner."], { say: ["I'm writing to ask for {ask}.", "You may know me because {tie}, and I live in {place}.", "I'm {name}. Please reply to {email}."] }),
  fresh("general.ask-to-buy-something", "general", "Ask to buy something", ["request"], "One line for what you need, and your manager says yes.", "purchase-request", "finance operations", [
    [
      "The thing",
      text("Item you'd like", { required: true, key: "item", placeholder: "a standing desk" }), num("About how much", { required: true, key: "cost", placeholder: "350" }),
      text("Where it's sold", { key: "shop", placeholder: "the shop" }),
    ],
    [
      "The reason",
      text("Why it helps", { required: true, key: "why", placeholder: "my back hurts by noon" }),
      text("Your manager", { required: true, key: "boss", placeholder: "your manager" }), email(),
    ],
  ], "Ask", ["Your request is with your manager", "You'll hear back by email."], { say: ["I'd like to buy {item} for about ${cost} from {shop}.", "It would help because {why}.", "{boss} can approve it. Write to me at {email}."], internal: true, comes: "multi" }),
  fresh("saas.idea-in-a-sentence", "saas", "Idea in a sentence", ["feedback"], "Catch a feature idea before it slips away.", "feature-request product-feedback", "product success", [
    [
      "Your idea",
      text("When it comes up", { required: true, key: "when", placeholder: "I close the month" }),
      text("What you wish you could do", { required: true, key: "wish", placeholder: "see last year beside it" }),
      text("What it would save you", { key: "save", placeholder: "an hour a week" }),
    ],
    ["You", email()],
  ], "Send my idea", ["Good idea", "We'll write if we build it, or if we need to know more."], { say: ["When {when}, I wish I could {wish}.", "It would save me {save}.", "Ask me more at {email}."] }),
  fresh("saas.before-you-report-a-bug", "saas", "Before you report a bug", ["request"], "Three checks that fix most problems, then a way to report the rest.", "bug-report", "support product", [
    ["Quick checks", matrix("Have you tried these?", ["Refreshed the page", "Signed out and back in", "Used another browser", "Turned off add-ons"], ["Yes, no luck", "Not yet"], { required: true })],
    ["What you see", long("What happens, step by step?", { required: true }), file("A picture of the screen"), text("Link to the page"), email()],
  ], "Report it", ["Thanks for the detail", "Our team has everything it needs to start looking."]),
  fresh("saas.bug-bash-log", "saas", "Bug bash log", ["feedback"], "Everyone logs what they broke, one line at a time.", "bug-report", "product it", [
    ["What you found", rows("Bugs you hit", ["What broke", "Where", "How bad, 1 to 3:number"], "Add a bug", { required: true, max: 25 }), files("Pictures of the bugs")],
    ["Your setup", one("Tested on", ["Phone", "Laptop", "Tablet"], { required: true }), text("Tester", { required: true })],
  ], "Turn in my bugs", ["Nice hunting", "We'll sort the list this afternoon."], { internal: true }),
  fresh("saas.leaving-in-three-taps", "saas", "Leaving in three taps", ["feedback"], "Learn why people go, without making it hard to leave.", "exit survey", "success product", [
    [
      "Before you go",
      one("What's the main reason?", ["Price", "Missing something I need", "Too hard to use", "I'm done with the project"], { required: true }),
      one("Where are you headed?", ["Another tool", "Back to spreadsheets", "Nowhere, I'm finished"], { required: true }),
    ],
    ["One last thing", one("Would you come back?", ["Yes, if you fix that", "Maybe later", "No"], { required: true }), text("Anything we should hear?")],
  ], "Close my account", ["Your account is closed", "Your data stays safe for 30 days in case you change your mind."]),
  fresh("it.whats-acting-up", "it", "What's acting up?", ["request"], "Three taps that send a problem to the right person.", "it-request bug-report", "it support", [
    [
      "The problem",
      one("What's acting up?", ["Laptop", "Phone", "Wi-Fi", "Printer", "An app"], { required: true }),
      one("How much can you work?", ["Fine for now", "Slowly", "Not at all"], { required: true }),
      one("Did it work yesterday?", ["Yes", "No", "It's new to me"], { required: true }),
    ],
    ["Finding you", text("Where are you sitting?"), email()],
  ], "Get help", ["Help is coming", "If you can't work at all, you're first in line."], { internal: true }),
  fresh("it.ask-it-in-a-sentence", "it", "Ask IT in a sentence", ["request"], "Access, apps and gear, asked for in plain words.", "it-request", "it", [
    [
      "The request",
      drop("Kind of thing", ["access to", "a new", "a fix for", "help with"], { required: true, key: "kind", placeholder: "what kind" }),
      text("What it is", { required: true, key: "thing", placeholder: "the sales folder" }), date("When you need it", { key: "by" }),
      text("What you'll do with it", { required: true, key: "use", placeholder: "send the May report" }),
    ],
    ["You", fullName(), email("Email")],
  ], "Ask IT", ["We're on it", "You'll get a note when it's done."], { say: ["I need {kind} {thing} by {by}.", "I'll use it to {use}.", "I'm {name}, at {email}."], internal: true, comes: "multi" }),
  fresh("it.new-laptop-setup", "it", "New laptop setup", ["request"], "Tell IT what goes on the laptop before day one.", "it-request employee-onboarding", "it hr", [
    [
      "The laptop",
      matrix("What should be on it?", ["Email and calendar", "Design tools", "Code tools", "Accounting apps", "VPN"], ["Yes", "No", "Not sure"], { required: true }),
      one("Which one?", ["Mac", "Windows"], { required: true }),
    ],
    ["Who it's for", text("Person starting", { required: true }), date("First day", { required: true }), address("Ship it to"), email("Manager's email")],
  ], "Request the setup", ["We'll have it ready", "The laptop ships three days before they start."], { internal: true, comes: "multi" }),
  fresh("hr.skills-self-check", "hr", "Skills self-check", ["survey"], "People slide where they are today and where they'd like to be.", "evaluation scorecard", "hr", [
    [
      "Today",
      slider("Writing clearly", 0, 10, { required: true }), slider("Working with numbers", 0, 10, { required: true }),
      slider("Leading a meeting", 0, 10, { required: true }), slider("Giving feedback", 0, 10, { required: true }),
    ],
    ["Next", text("The skill you'd most like to grow", { required: true }), text("A project that would stretch you"), email()],
  ], "Share with my manager", ["Thanks for being honest", "You'll go over it together at your next one-on-one."], { internal: true, comes: "multi" }),
  fresh("hr.equipment-return-sign-off", "hr", "Equipment return sign-off", ["intake"], "Both sides sign when the laptop comes home.", "offboarding", "hr it", [
    ["What came back", many("Returned today", ["Laptop", "Charger", "Phone", "Badge", "Keys"], { required: true }), text("Anything missing or damaged?")],
    [
      "Sign here",
      terms("Both of us agree", ["The items above were handed back.", "Work files stay with the company.", "The last paycheck isn't held up by this form."]),
      text("Person leaving", { required: true }), date("Last day at work", { required: true }), sign("Signature of the person leaving"),
    ],
  ], "Sign off", ["All squared away", "Thank you for everything. We wish you well."], { internal: true, copy: true }),
  fresh("hr.interview-times", "hr", "Interview times", ["booking"], "Candidates mark when they can talk, in their own time zone.", "job-application appointment", "recruiting hr", [
    ["Your times", times("When could you interview?", DAYS, ["9 am", "11 am", "2 pm", "4 pm"], { required: true }), text("Your time zone", { required: true })],
    [
      "The interview",
      one("How would you like to talk?", ["Video", "Phone", "In person"], { required: true }), text("Anything that would make it easier for you?"), fullName(),
      email("Email"),
    ],
  ], "Send my times", ["Thank you", "We'll send an invite with the names of the people you'll meet."], { comes: "multi" }),
  fresh("accounting.expense-in-a-sentence", "accounting", "Expense in a sentence", ["request"], "Claim one cost in the time it takes to say it.", "expense", "finance", [
    [
      "The cost",
      num("Amount", { required: true, key: "amount", placeholder: "42.50" }), text("What it was for", { required: true, key: "what", placeholder: "lunch with a client" }),
      date("The day", { required: true, key: "day" }),
      drop("How you paid", ["my own card", "the company card", "cash"], { required: true, key: "paid", placeholder: "how" }),
    ],
    ["Proof", file("Receipt photo", { required: true }), email()],
  ], "Claim it", ["Claim received", "It goes out with the next payday."], { say: ["I spent ${amount} on {what} on {day}.", "I paid with {paid}. My email is {email}."], internal: true, comes: "multi" }),
  fresh("accounting.tax-appointment", "accounting", "Tax appointment", ["booking"], "Pick a time and say how you'd like to meet.", "appointment", "operations", [
    [
      "Your time",
      times("Times you could come in", ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], ["9 am", "Noon", "3 pm", "6 pm"], { required: true }),
      one("Meet how?", ["At the office", "On video", "Drop off papers"], { required: true }),
    ],
    [
      "Your taxes",
      many("This year you had", ["A job", "Your own business", "A rental", "Stocks or crypto", "A new baby"], { required: true }), fullName(),
      phone("Phone", { required: true }), email("Email"),
    ],
  ], "Book my time", ["You're on our calendar", "We'll send a list of papers to bring."], { seasons: [1, 2, 3, 4], comes: "multi" }),
  fresh("accounting.engagement-letter", "accounting", "Engagement letter", ["intake"], "What you'll do, what it costs and a signature.", "terms client-onboarding", "finance founders", [
    ["The work", many("We'll take care of", ["Monthly books", "Payroll", "Sales tax", "Yearly return"], { required: true }), money("Fee each month", { required: true })],
    [
      "The letter",
      terms("How we'll work", ["You send bank statements by the 5th.", "We finish the month's books by the 20th.", "You review each return before we file it.", "Either of us can stop with 30 days' notice."]),
      company("Client", { required: true }), fullName("Signed by"), email(), sign("Sign the letter"),
    ],
  ], "Sign the letter", ["Glad to have you", "We'll send the first list of papers tomorrow."], { copy: true, comes: "multi" }),
  fresh("accounting.e-file-permission", "accounting", "E-file permission", ["intake"], "A client says yes to filing, with the numbers in front of them.", "consent", "finance", [
    [
      "Your return",
      drop("Tax year", ["This year", "Last year", "An older year"], { required: true }), money("Refund or amount due", { required: true }),
      yesno("Have you looked over every page?", { required: true }),
    ],
    [
      "Your OK",
      terms("When you sign", ["We'll send your return to the tax office.", "The numbers above match your copy.", "You're the one responsible for what's in it."]),
      text("Taxpayer", { required: true }), sign("Taxpayer signature"),
    ],
  ], "File my return", ["Thank you", "We'll write when the tax office accepts it."], { copy: true }),
  fresh("accounting.tax-season-feedback", "accounting", "Tax season feedback", ["feedback"], "Ask in May, while clients still remember April.", "csat feedback", "success", [
    [
      "Your return",
      stars("How clear was the bill?", { required: true }), stars("How fast did we answer?", { required: true }),
      stars("How sure do you feel about your return?", { required: true }), smileys("And overall?", { required: true }),
    ],
    ["Next year", one("Will you file with us again?", ["Yes", "Probably", "I'm not sure"]), text("Something that would save you time")],
  ], "Send feedback", ["Thank you", "Enjoy the rest of the year."], { seasons: [4, 5], comes: "multi" }),
  fresh("accounting.how-tidy-are-your-books", "accounting", "How tidy are your books?", ["quiz"], "Four questions and an honest score.", "quiz scorecard", "marketing sales", [
    [
      "Your habits",
      one("When did you last match your books to the bank?", ["This month", "This quarter", "I don't remember"], { required: true, points: [3, 2, 0] }),
      one("Where are your receipts?", ["In an app", "In a folder", "In my glovebox"], { required: true, points: [3, 2, 0] }),
    ],
    [
      "Your numbers",
      one("Do you know last month's profit?", ["To the dollar", "Roughly", "No"], { required: true, points: [3, 1, 0] }),
      one("Business and personal money are", ["In separate accounts", "Mostly separate", "All mixed up"], { required: true, points: [3, 1, 0] }), email("Email"),
    ],
  ], "Get my score", { title: "Your score", text: "We've sent some next steps to your inbox.", score: [{ min: 9, title: "Very tidy", text: "Your books are in great shape. Tax time should be calm." }, { min: 4, title: "Getting there", text: "A monthly catch-up would get you the rest of the way." }, { min: 0, title: "Time for a tidy-up", text: "It happens to plenty of owners. We'll send a simple first step." }] }),
  fresh("legal.mediation-times", "legal", "Mediation times", ["booking"], "Each side marks their times, and you find the overlap.", "appointment poll", "operations", [
    ["Your times", times("Times you could attend", DAYS, ["9 am", "1 pm"], { required: true }), slider("Hours you could stay", 1, 8, { required: true, unit: "hours" })],
    [
      "The case",
      text("Case name or number", { required: true }), one("Who are you?", ["A party", "A lawyer", "The mediator"], { required: true }),
      yesno("Do you need separate rooms?"), fullName(), email("Email"),
    ],
  ], "Send my times", ["Thank you", "We'll propose a date that works for everyone."], { comes: "multi" }),
  fresh("legal.asset-and-debt-list", "legal", "Asset and debt list", ["intake"], "What you own and what you owe, line by line.", "intake", "operations", [
    ["What you own", rows("Things you own", ["What", "Worth:number", "In whose name"], "Add something", { required: true, max: 30 })],
    ["What you owe", rows("Money you owe", ["Who to", "How much:number"], "Add a debt", { max: 20 }), files("Statements"), text("Which matter is this for?"), fullName(), email("Email")],
  ], "Send my list", ["List received", "We'll ask if we need papers for any line."], { comes: "multi", resume: true }),
  fresh("legal.law-firm-client-feedback", "legal", "Law firm client feedback", ["feedback"], "A few stars once the matter is closed.", "csat testimonial", "success", [
    [
      "Your lawyer",
      stars("Explained things in plain words", { required: true }), stars("Answered your calls", { required: true }), stars("Kept you up to date", { required: true }),
      scale("Was the bill what you expected?", "Much higher", "Just as I expected", { required: true }),
    ],
    ["Your words", text("What would you tell a friend who needs a lawyer?"), yesno("May we call you about this?")],
  ], "Send feedback", ["Thank you", "It means a lot, after everything that went into this."], { comes: "multi" }),
  fresh("legal.startup-legal-checkup", "legal", "Startup legal checkup", ["quiz"], "Find the gaps before an investor does.", "scorecard eligibility", "marketing sales", [
    [
      "Your company",
      one("Is the company set up on paper?", ["Yes", "In progress", "No"], { required: true, points: [3, 1, 0] }),
      one("Did everyone sign over what they built?", ["Everyone", "Some people", "Nobody yet"], { required: true, points: [3, 1, 0] }),
    ],
    [
      "Your papers",
      one("Do founders' shares vest?", ["Yes", "No", "What's vesting?"], { required: true, points: [3, 0, 0] }),
      one("Is your name trademarked?", ["Yes", "Filed", "No"], { required: true, points: [2, 1, 0] }), email(),
    ],
  ], "See my result", { title: "Your checkup", text: "We've sent notes on each answer to your inbox.", score: [{ min: 9, title: "Ready for investors", text: "Your papers are in good order. Keep them in one folder." }, { min: 4, title: "A few gaps", text: "Most are quick to fix. Start with who owns the work." }, { min: 0, title: "Worth a call", text: "It's early, so this is the easiest time to set it right." }] }),
  fresh("legal.speak-for-me", "legal", "Speak for me", ["intake"], "Let someone you trust talk to us about your case.", "consent", "operations", [
    [
      "Who may speak",
      text("Person who may talk to us", { required: true }), phone2("Their phone", { required: true }),
      many("They may", ["Get updates", "Send papers", "Make appointments"], { required: true }),
    ],
    [
      "Sign here",
      terms("What this means", ["We may share case details with this person.", "They can't make decisions for you.", "You can take this back in writing."]),
      fullName("Client"), sign("Signature of the client"),
    ],
  ], "Allow it", ["Saved to your file", "We'll check this list each time they call."], { copy: true }),
  fresh("insurance.home-inventory", "insurance", "Home inventory", ["intake"], "A list of what you own, ready before you ever need it.", "intake tracking", "support", [
    ["Your things", rows("Things in your home", ["Item", "Room", "Bought:date", "Paid:number"], "Add an item", { required: true, max: 30 }), files("Photos of each room")],
    ["Your policy", text("Policy number, if you have it"), address("Home you're covering"), fullName(), email("Email")],
  ], "Save my inventory", ["Inventory saved", "Update it once a year, or after a big purchase."], { also: ["personal"], resume: true, comes: "multi" }),
  fresh("insurance.adjuster-visit-times", "insurance", "Adjuster visit times", ["booking"], "Set up the inspection after a claim.", "appointment inspection", "operations", [
    [
      "The visit",
      times("When could an adjuster come?", DAYS, ["8 to 10", "10 to 12", "1 to 3", "3 to 5"], { required: true }),
      one("Is it safe to go inside?", ["Yes", "Only part of it", "No"], { required: true }),
    ],
    ["Your claim", text("Claim number", { required: true }), address("Where is the damage?", { required: true }), phone("Phone", { required: true }), email("Email")],
  ], "Set up the visit", ["Thank you", "The adjuster will call when they're on the way."], { comes: "multi" }),
  fresh("insurance.cancel-my-policy", "insurance", "Cancel my policy", ["request"], "End a policy with a date, a reason and a signature.", "exit terms", "support operations", [
    [
      "Your policy",
      text("Policy to cancel", { required: true }), date("Cancel it on", { required: true }),
      one("What's the reason?", ["Found a better price", "Sold the car or home", "Covered somewhere else", "Something else"], { required: true }),
    ],
    [
      "Sign here",
      terms("Before you cancel", ["You won't be covered after this date.", "Any money left over goes back to you.", "A gap in cover can raise your next price."]),
      fullName("Policy holder"), email("Email"), sign("Policy holder's signature"),
    ],
  ], "Cancel my policy", ["Request received", "We'll send proof that the policy has ended."], { comes: "multi" }),
  fresh("insurance.renewal-checkup", "insurance", "Renewal checkup", ["survey"], "See what changed this year before the policy renews.", "questionnaire", "sales success", [
    ["This year", matrix("Did any of this change?", ["You moved", "You bought a car", "Someone new drives", "You did work on the house", "You bought jewelry or art"], ["Yes", "No"], { required: true })],
    ["Next year", between("Deductible you'd be fine with ($)", 250, 5000, { step: 250 }), text("Tell us about anything you marked yes"), fullName(), email("Email")],
  ], "Send my changes", ["Thanks for checking in", "We'll shop around before your renewal date."]),
  fresh("insurance.claim-feedback", "insurance", "Claim feedback", ["feedback"], "Ask how the claim went once it's paid.", "csat feedback", "success", [
    [
      "Your claim",
      stars("How easy was it to file?", { required: true }), stars("How kind were we?", { required: true }), stars("How fast did it move?", { required: true }),
      nps("Would you tell a friend to choose us?", { required: true }),
    ],
    ["Your words", text("The hardest part"), text("Claim it's about")],
  ], "Send feedback", ["Thank you", "We're sorry you had to go through it, and glad you told us."], { comes: "multi" }),
  fresh("insurance.what-cover-do-i-need", "insurance", "What cover do I need?", ["lead"], "Four taps, and an agent writes with a short list.", "qualify lead-generation", "sales", [
    [
      "Your life",
      one("Do you own your home?", ["Yes", "I rent"], { required: true }), one("Does anyone depend on your pay?", ["Yes", "No"], { required: true }),
      one("How many cars at home?", ["None", "One", "Two or more"], { required: true }),
    ],
    ["Your worries", one("What worries you most?", ["A big hospital bill", "Losing my income", "Damage at home", "Being sued"], { required: true }), email("Email")],
  ], "Get my list", ["Your list is coming", "An agent will explain each kind in plain words."]),
  fresh("government.records-copies-order", "government", "Records copies order", ["order"], "Residents order certified copies and see the fee.", "order data-request", "operations", [
    [
      "Your copies",
      products("Certified copies", { "Birth certificate": 15, "Marriage certificate": 12, "Property deed": 5, "Mail it by courier": 20 }, { required: true, key: "copies" }),
      calc("Fee", "fee", "ifempty({copies}, 0)"),
    ],
    [
      "The record",
      text("Name on the record", { required: true }), text("Year, as close as you know", { required: true, half: true }), file("Your photo ID", { required: true }),
      fullName("Your name"), address("Mail them to", { required: true }),
    ],
  ], "Order copies", ["Order received", "Copies go out within ten business days."], { comes: "multi" }),
  fresh("government.building-inspection-times", "government", "Building inspection times", ["booking"], "Owners pick a window and say what's ready to check.", "appointment inspection", "operations", [
    [
      "The inspection",
      times("Windows that work", DAYS, ["Morning", "Afternoon"], { required: true }),
      many("Ready to check", ["Foundation", "Framing", "Wiring", "Plumbing", "Final"], { required: true }),
    ],
    ["The site", text("Permit number", { required: true }), address("Site to inspect", { required: true }), phone("Who should we call at the site?", { required: true })],
  ], "Request the inspection", ["Request received", "Call before 7 am if you need to cancel."], { also: ["construction"] }),
  fresh("government.park-shelter-permit", "government", "Park shelter permit", ["application"], "Reserve a shelter, agree to the park rules and sign.", "reservation terms", "operations", [
    [
      "Your day",
      one("Which shelter?", ["Lakeside", "Oak grove", "Playground"], { required: true }), date("Day you'd like it", { required: true }),
      num("Guests at the park", { required: true }),
    ],
    [
      "Park rules",
      terms("In the park", ["Shelters close at sunset.", "Fires only in the grills.", "Take your trash with you.", "Music stays low enough to talk over."]),
      fullName("Permit holder"), phone("Phone", { required: true }), sign("Permit holder signs"),
    ],
  ], "Apply for a permit", ["Application received", "Bring the permit with you on the day."], { comes: "multi" }),
  fresh("government.library-hours-poll", "government", "Library hours poll", ["survey"], "Let readers vote on when the doors should open.", "poll survey", "operations", [
    [
      "The hours",
      one("When would you visit most?", ["Early morning", "Lunchtime", "After work", "Sunday"], { required: true }),
      one("What would you give up for longer weekends?", ["Monday mornings", "Friday nights", "Nothing"], { required: true }),
    ],
    [
      "Your visits",
      one("What do you come for?", ["Books", "A quiet desk", "Computers", "Kids' events"], { required: true }),
      one("How did you get here today?", ["Walked", "Bus", "Car", "Bike"]),
    ],
  ], "Cast my vote", ["Thanks for voting", "New hours are posted at the end of the month."]),
  fresh("government.city-services-survey", "government", "City services survey", ["survey"], "Residents rate the basics, street by street.", "survey csat", "operations", [
    [
      "Your street",
      stars("Trash pickup", { required: true }), stars("Street repair", { required: true }), stars("Parks", { required: true }), stars("Street lights", { required: true }),
      stars("Snow and leaf removal"),
    ],
    ["Your neighborhood", text("Neighborhood or ZIP", { required: true }), text("Fix this first")],
  ], "Send my ratings", ["Thank you", "Results go to the council meeting, and anyone may come."], { comes: "multi" }),
  fresh("government.neighborhood-needs-check", "government", "Neighborhood needs check", ["survey"], "A yes or no walk through what a block is missing.", "survey checklist", "operations volunteers", [
    ["Your block", matrix("Does your block have these?", ["A safe crossing", "Shade trees", "A bus stop nearby", "Working lights", "A place to sit"], ["Yes", "No", "It's broken"], { required: true })],
    ["Your say", text("Nearest corner", { required: true }), one("Would you help plant or paint?", ["Yes", "Maybe", "No"]), email("Email", { required: false })],
  ], "Share my needs", ["Thank you, neighbor", "We'll map every answer and share what we find."], { also: ["nonprofit"] }),
  fresh("government.pothole-in-a-sentence", "government", "Pothole in a sentence", ["request"], "Report a street problem while you're standing next to it.", "maintenance report", "operations", [
    [
      "The problem",
      drop("What it is", ["a pothole", "a dark street light", "a fallen branch", "a missing sign"], { required: true, key: "what", placeholder: "what you see" }),
      text("Where", { required: true, key: "where", placeholder: "5th and Oak" }),
      drop("How bad", ["small", "getting worse", "dangerous"], { required: true, key: "bad", placeholder: "how bad" }),
    ],
    ["Proof", file("Snap a picture"), email("Email", { required: false })],
  ], "Report it", ["Reported", "Dangerous ones get a crew the same day."], { say: ["There's {what} at {where}, and it's {bad}.", "Let me know at {email} when it's fixed."] }),
  fresh("coaching.group-call-times", "coaching", "Group call times", ["survey"], "Find the hour most of the group can make.", "poll class", "operations", [
    ["Your times", times("Hours you could join live", WEEK, ["7 am", "Noon", "6 pm", "8 pm"], { required: true }), text("City you'll call from", { required: true })],
    ["The call", one("If you miss it", ["Send the recording", "Send notes", "I'll be there"], { required: true }), text("A topic for the group"), email("Email")],
  ], "Send my times", ["Got it", "The time with the most votes wins."]),
  fresh("coaching.coaching-agreement", "coaching", "Coaching agreement", ["intake"], "How the work goes, what it costs and what stays private.", "terms client-onboarding", "founders sales", [
    ["Our work", one("How long will we work together?", ["Three months", "Six months", "A year"], { required: true }), text("What would make it worth it?", { required: true })],
    [
      "The agreement",
      terms("What we agree to", ["We meet twice a month for 50 minutes.", "Move a session with a day's notice.", "What you say stays between us.", "Coaching isn't therapy or medical care."]),
      fullName("Client"), email("Email"), sign("Client signs here"),
    ],
  ], "Start coaching", ["I'm glad you're here", "Look for the first set of times in your inbox."], { copy: true }),
  fresh("coaching.session-feedback", "coaching", "Session feedback", ["feedback"], "One minute after a call, so the next one goes better.", "feedback", "success", [
    [
      "Today",
      smileys("How do you feel right now?", { required: true }), scale("Did we talk about what matters?", "Not really", "Exactly", { required: true }),
      scale("How clear is your next step?", "Foggy", "Clear", { required: true }),
    ],
    ["Next time", text("What stood out?"), text("What should we skip next time?")],
  ], "Send my feedback", ["Thank you", "I'll read this before we talk again."]),
  fresh("coaching.how-you-like-to-work", "coaching", "How you like to work", ["survey"], "Five scales that show a team where they differ.", "personality questionnaire", "hr success", [
    [
      "At work",
      scale("I think best", "Alone", "Out loud", { required: true }), scale("I like plans", "Loose", "Down to the hour", { required: true }),
      scale("Bad news should be", "Softened", "Said straight", { required: true }),
    ],
    [
      "With others",
      scale("In meetings I", "Listen", "Talk", { required: true }), scale("I decide", "Slowly", "Fast", { required: true }),
      text("First name and team", { required: true }),
    ],
  ], "Share my style", ["Thanks for sharing", "Compare notes with your team, and see who's your opposite."], { also: ["hr", "consulting"], comes: "multi" }),
  fresh("coaching.mood-and-energy-log", "coaching", "Mood and energy log", ["survey"], "Three sliders a day that show what lifts you.", "tracking", "care success", [
    ["Today", slider("Mood", 0, 10, { required: true }), slider("Energy", 0, 10, { required: true }), slider("Focus", 0, 10, { required: true })],
    ["What happened", text("What gave you a lift?"), text("What wore you out?"), date("Which day is this?", { required: true })],
  ], "Log today", ["Logged", "Come back tomorrow. A week of these tells a story."], { also: ["wellness", "personal"], comes: "multi" }),
  fresh("consulting.mutual-nda", "consulting", "Mutual NDA", ["intake"], "Both sides agree to keep quiet, on one page.", "terms", "founders sales", [
    ["The two sides", company("Your company", { required: true }), text("What we'll be talking about", { required: true })],
    [
      "The agreement",
      terms("We both agree", ["Use what we hear only for this project.", "Share it only with people who need it.", "Give it back or delete it if asked.", "This lasts for two years."]),
      fullName("Signing for your side"), jobTitle("Your title"), email(), sign("Sign the NDA"),
    ],
  ], "Sign", ["Signed", "We'll add our signature and send you a copy."], { also: ["legal", "agency"], copy: true, comes: "multi" }),
  fresh("consulting.process-health-check", "consulting", "Process health check", ["survey"], "Mark how one process runs, and see where it leaks.", "scorecard evaluation", "operations sales", [
    [
      "The process",
      text("Which process?", { required: true }),
      matrix("Is this true today?", ["One person owns it", "It's written down", "We measure it", "New people learn it in a day", "It runs when someone's away"], ["Yes", "Partly", "No"], { required: true }),
    ],
    ["The cost", slider("Hours a week it wastes", 0, 80, { unit: "hours" }), email()],
  ], "Get my notes", ["Thanks", "We'll send notes on the two worst spots."]),
  fresh("consulting.workshop-pulse", "consulting", "Workshop pulse", ["feedback"], "Check the room at the break and fix the afternoon.", "engagement feedback", "success", [
    [
      "Right now",
      thumbs("Is the pace right?", { required: true }), thumbs("Is this useful for your job?", { required: true }),
      thumbs("Can you hear and see well?", { required: true }),
    ],
    ["After the break", text("Do more of this"), text("A question you haven't asked yet")],
  ], "Send my answers", ["Thanks", "We'll change what we can before we start again."], { also: ["events", "education"] }),
  fresh("consulting.how-i-buy", "consulting", "How I buy", ["survey"], "Learn how buyers decide, one honest line at a time.", "market-research", "marketing product", [
    [
      "The last time",
      text("What you bought", { required: true, key: "thing", placeholder: "payroll software" }),
      text("What set it off", { required: true, key: "spark", placeholder: "a late payday" }),
      text("What almost stopped you", { required: true, key: "block", placeholder: "the setup fee" }),
    ],
    ["How you chose", drop("Who decided", ["I decided alone", "my boss decided", "the team decided"], { required: true, key: "who", placeholder: "who decided" }), email()],
  ], "Share my story", ["Thank you", "Your gift card is on its way to your inbox."], { say: ["The last thing I bought for work was {thing}, after {spark}.", "What almost stopped me was {block}. In the end, {who}.", "Ask me more at {email}."] }),
  fresh("media.fan-merch-order", "media", "Fan merch order", ["order"], "Sell shirts and stickers from your bio link.", "order", "marketing sales", [
    [
      "Your picks",
      products("From the shop", { "Logo tee": 28, "Hoodie": 55, "Sticker pack": 6, "Signed poster": 20 }, { required: true, key: "shop" }),
      one("Shirt or hoodie size", ["S", "M", "L", "XL", "2XL"]), calc("Shop total", "shop_total", "ifempty({shop}, 0)"),
    ],
    ["Shipping", fullName(), address("Ship it to", { required: true }), email("Email")],
  ], "Order", ["You're the best", "Your order ships within a week."], { also: ["ecommerce"] }),
  fresh("media.recording-slots", "media", "Recording slots", ["booking"], "Guests pick a slot and tell you about their microphone.", "appointment", "operations", [
    [
      "The slot",
      times("Slots you could record", DAYS, ["10 am", "1 pm", "4 pm", "7 pm"], { required: true }),
      one("What will you talk into?", ["A real microphone", "A headset", "My laptop"], { required: true }),
    ],
    ["The episode", text("How do you say your name?", { required: true }), url("A link we should share"), email("Email")],
  ], "Save my slot", ["You're booked", "We'll send the link and a few warm-up questions."]),
  fresh("media.brand-deal-agreement", "media", "Brand deal agreement", ["intake"], "What you'll post, by when and for how much.", "sponsorship terms", "sales founders", [
    ["The deal", table("What you'll get", ["Videos", "Stories", "Posts"], ["How many", "Live by"], { required: true }), money("Fee", { required: true })],
    [
      "The terms",
      terms("The fine print, in big print", ["Every post says it's an ad.", "You get one round of changes.", "Half the fee is due now, half when it's live.", "You may reuse the posts for 90 days."]),
      company("Brand", { required: true }), fullName("Signing for the brand"), email(), sign("Brand signature"),
    ],
  ], "Sign the deal", ["It's a deal", "Send the product, and we'll start filming."], { kind: "sign", copy: true, comes: "multi" }),
  fresh("media.episode-launch-checklist", "media", "Episode launch checklist", ["feedback"], "Tick the boring parts, so launch day is fun.", "checklist", "marketing", [
    ["The episode", matrix("Ready to go?", ["Audio is final", "Title and notes", "Cover art", "Guest approved it", "Clips for social"], ["Done", "In progress", "Skip it"], { required: true })],
    ["Launch day", date("Goes live on", { required: true }), text("Episode title", { required: true }), text("Who's posting it?")],
  ], "Finish the list", ["Ready for launch", "Take a breath. You've done the hard part."], { internal: true }),
  fresh("media.ready-to-start-a-podcast", "media", "Ready to start a podcast?", ["quiz"], "Five honest questions before you buy a microphone.", "quiz", "marketing", [
    [
      "Your idea",
      one("Could you name 20 episodes today?", ["Easily", "Maybe ten", "Two or three"], { required: true, points: [3, 2, 0] }),
      one("Who is it for?", ["I can picture them", "A rough group", "Everyone"], { required: true, points: [3, 1, 0] }),
    ],
    [
      "Your time",
      one("Hours you have each week", ["Five or more", "Two to four", "Under two"], { required: true, points: [3, 2, 0] }),
      one("If nobody listens for six months, you'd", ["Keep going", "Change it", "Stop"], { required: true, points: [3, 2, 0] }), email("Email"),
    ],
  ], "Am I ready?", { title: "Your answer", text: "We've sent a starter list to your inbox.", score: [{ min: 10, title: "Press record", text: "You have the ideas and the time. Start with three episodes." }, { min: 5, title: "Almost", text: "Pick one listener, and write ten titles just for them." }, { min: 0, title: "Try a season of five", text: "A short season is a kind way to find out if you enjoy it." }] }),
  fresh("creative.photo-print-order", "creative", "Photo print order", ["order"], "Clients pick prints from the gallery and pay for the set.", "order", "sales", [
    [
      "Your prints",
      products("Prints and frames", { "4 x 6 print": 3, "8 x 10 print": 14, "Framed 11 x 14": 75, "Photo book": 120 }, { required: true, key: "sizes" }),
      text("Photo numbers from the gallery", { required: true }), calc("Prints come to", "prints_total", "ifempty({sizes}, 0)"),
    ],
    ["Sending them", one("Finish on the paper", ["Matte", "Glossy"], { required: true }), address("Send the prints to", { required: true }), fullName(), email("Email")],
  ], "Order prints", ["Off to the printer", "Prints arrive in about ten days."], { comes: "multi" }),
  fresh("healthcare.medical-records-release", "healthcare", "Medical records release", ["intake"], "Let one clinic share records with another, signed once.", "patient-intake consent", "care operations", [
    [
      "The patient",
      text("Patient's full name", { required: true }), date("Date of birth", { required: true }), phone("Phone"),
    ],
    [
      "The records",
      text("Clinic that has your records", { required: true }), text("Its phone, fax or address", { required: true, key: "from_contact" }),
      many("Please share", ["Visit notes", "Lab results", "X-rays and scans", "Shot records", "Medication list", "Bills", "Everything"], { required: true }),
      many("Share these too, only if ticked", ["Mental health care", "Alcohol and drug treatment", "HIV tests and care", "Genetic tests"], { key: "protected_records" }),
      one("From which dates?", ["All dates", "The past year", "The past 2 years", "Other dates"], { required: true, key: "dates" }),
      text("Which dates?", { required: true, key: "other_dates", show: { key: "dates", op: "is", value: "Other dates" } }),
    ],
    [
      "Where they go",
      text("Send them to", { required: true }), text("Phone, fax or address to send them to", { required: true, key: "to_contact" }),
      one("What are they for?", ["Continuing my care", "Insurance", "Legal", "My own use", "Other"], { required: true, key: "purpose" }),
      date("This permission ends on", { required: true, key: "ends_on" }),
    ],
    [
      "Sign here",
      terms("What you're agreeing to", [
        "We'll share only what you ticked, with the person or clinic you named.",
        "You don't have to sign. Your care, payment and benefits don't depend on it.",
        "You can take this back in writing at any time. It won't undo what was already shared.",
        "Once shared, the records may be shared again by whoever gets them, and privacy law may no longer protect them.",
        "You get a copy of this form after you sign.",
      ]),
      ...signing(),
    ],
  ], "Release my records", ["Thank you", "Most clinics send records within a week."], { phi: true, copy: true, comes: "multi", version: 2 }),
  fresh("wellness.pain-and-sleep-check-in", "wellness", "Pain and sleep check-in", ["intake"], "Slide how the week felt before you come in.", "patient-intake", "care", [
    [
      "Your week",
      slider("Pain right now", 0, 10, { required: true, help: "0 is none, 10 is the worst you've had." }), slider("Pain on the worst day", 0, 10, { required: true }),
      slider("Hours of sleep a night", 0, 12, { required: true, unit: "hours" }), slider("Stress", 0, 10),
    ],
    ["Your visit", text("What made it better?"), text("Patient", { required: true }), date("Date of birth", { required: true }), date("Your next visit")],
  ], "Send before my visit", ["Thank you", "Your therapist will look at this before you arrive."], { phi: true, comes: "multi" }),
];
