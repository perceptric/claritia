// Wave 6 (docs/specific-forms.md). Law, money and cover: one form for each very specific job.
import type { FormTemplate } from "../types.ts";
import { address, calc, call, date, drop, email, files, fullName, jobs, long, many, matrix, me, money, num, office, one, phone, phone2, pick, points, range, rank, rows, sign, slider, table, terms, text, times, WEEK, when, yesno } from "./jobKit.ts";

const law = jobs("legal");
const tax = jobs("accounting");
const fin = jobs("finance");
const cover = jobs("insurance");

export const WAVE6_LEGAL: FormTemplate[] = [
  law("Slip and fall claim", "Collect the place, cause and injuries after a fall, for a first case review.", "Please tell us what happened. A lawyer reviews every claim, and what you share stays confidential.", "intake eligibility", "operations sales", [
    ["The fall", date("Date of the fall*~"), text("Place where you fell*~", { placeholder: "Store, sidewalk, workplace" }), one("What caused the fall?*", ["Wet floor", "Broken step or surface", "Poor lighting", "Ice or snow", "Something else"]), yesno("Was an incident report made?*"), text("Person who took the report", { show: when("Was an incident report made?", "is", true) })],
    ["Injuries and evidence", long("Describe your injuries and any treatment so far*"), many("Evidence you have", ["Photos of the hazard", "Names of witnesses", "Medical bills", "The shoes you were wearing"]), files("Photos of the scene or your injuries")],
    ["Contact details", call()],
  ], "Request a case review", ["Your claim has been received", "A lawyer will review the details and call you within one business day. This form does not create a lawyer and client relationship."], { subs: "personal-injury" }),
  law("Medical malpractice review", "Gather the treatment, dates and lasting harm behind a malpractice question.", "We are sorry you are going through this. Share what you can, and leave blank anything you are unsure of.", "intake", "operations", [
    ["The treatment", text("Hospital, clinic or doctor*"), text("State where you were treated*~"), date("Date of the treatment*~"), date("Date you first suspected a problem"), one("Type of concern*", ["Surgery", "Diagnosis", "Medication", "Birth injury", "Other care"])],
    ["The harm", long("What went wrong, in your own words?*"), one("Lasting effect today*", ["Fully recovered", "Still in treatment", "Permanent harm", "The patient has passed away"]), many("Records you have in hand", ["Medical chart", "Test results", "Bills", "Letters from the hospital", "None yet"])],
    ["Contact details", one("Your relationship to the patient*", ["I am the patient", "Spouse", "Parent", "Child", "Legal representative"]), call()],
  ], "Request a review", ["Your information has been received", "A nurse and a lawyer review each case together. We will contact you within three business days."], { subs: "personal-injury" }),
  law("Prenuptial agreement intake", "List each partner's assets and debts before drafting a prenuptial agreement.", "Estimates are fine at this stage. Each partner should have their own lawyer before signing.", "intake client-onboarding", "operations", [
    ["The couple", text("First partner's full name*~"), text("Second partner's full name*~"), date("Wedding date*~"), text("State where you will live*~"), yesno("Does either of you have children?*")],
    ["Assets and debts", rows("Assets and debts", ["Item", "Belongs to:choice:First partner;Second partner;Both", "Type:choice:Asset;Debt", "Approximate value:number"], "Add an item", { required: true }), many("Topics the agreement should cover", ["Family business", "Home ownership", "Retirement accounts", "Future inheritance", "Spousal support"])],
    ["Lawyers and contact", one("Does each partner have a lawyer?*", ["Both of us", "One of us", "Neither of us yet"]), me()],
  ], "Start the agreement", ["Your details have been received", "We will send a list of documents to gather and contact you to arrange a first meeting."], { subs: "family-law" }),
  law("Child custody schedule proposal", "Let a parent propose a weekly custody schedule, holidays and handovers.", "Mark the times you propose to have the children. Your lawyer will turn this into a parenting plan.", "intake request", "operations care", [
    ["Weekly schedule", num("Number of children*~", { min: 1, max: 12 }), text("Ages of the children*~", { placeholder: "4, 7 and 11" }), times("Times the children would be with you*", WEEK, ["Before school", "After school", "Overnight"])],
    ["Holidays and handovers", many("Holidays you would like this year", ["New Year", "Spring break", "Summer break", "Thanksgiving", "Winter break"]), one("Preferred handover place*", ["School", "A parent's home", "A public place", "A supervised center"]), long("Anything the schedule must work around", { placeholder: "Work shifts, travel distance, activities" })],
    ["Contact details", me()],
  ], "Submit proposal", ["Your proposed schedule has been received", "Your lawyer will review it and send you a draft parenting plan."], { subs: "family-law" }),
  law("Trust or estate settlement", "Start settling an estate with the will, the executor and the property involved.", "Please accept our condolences. These answers help us tell you which steps apply and which do not.", "intake", "operations care", [
    ["The person who passed away", text("Full name of the person who passed away*"), date("Date of passing*~"), text("County and state of residence*~"), one("Is there a will or trust?*", ["A will", "A trust", "Both", "Neither", "Not sure"])],
    ["The estate", text("Executor or trustee", { placeholder: "If one was named" }), many("Property and accounts*", ["A home or land", "Bank accounts", "Retirement accounts", "Life insurance", "A business", "Vehicles"]), one("Does anyone disagree about the estate?", ["No", "Possibly", "Yes"]), files("Will, trust or death certificate")],
    ["Contact details", text("Your relationship to them*"), call()],
  ], "Request guidance", ["Your details have been received", "We will contact you within two business days to explain the next steps."]),
  law("Work visa petition intake", "Gather the job offer, current status and family details for a work visa.", "Please have your passport and job offer nearby. This takes about five minutes.", "intake client-onboarding", "operations hr", [
    ["The job offer", text("Employer's name*~"), text("Position offered*~"), text("Work location*~"), money("Yearly salary offered~"), date("Requested start date*")],
    ["Immigration status", text("Country of citizenship*~"), drop("Current status*~", ["H-1B", "F-1 student", "L-1", "TN", "Visitor", "Outside the United States", "Other"]), date("Status expiry date", { show: when("Current status", "not", "Outside the United States") }), one("Has a visa ever been refused?*", ["No", "Yes", "Not sure"]), rows("Family members to include", ["Full name", "Relationship:choice:Spouse;Child", "Date of birth:date"], "Add a family member")],
    ["Contact details", me(), files("Offer letter and CV")],
  ], "Submit intake", ["Your intake has been received", "An immigration lawyer will review it and send a document checklist within two business days."], { subs: "immigration" }),
  law("Commercial lease review", "Collect the lease, key terms and signing deadline before a legal review.", "Send us the lease and the points that concern you. We return written comments before your deadline.", "intake consultation", "operations sales", [
    ["The lease", files("Lease or letter of intent*"), one("Your side of the lease*", ["Tenant", "Landlord", "Guarantor"]), address("Property address"), money("Monthly rent*~"), one("Lease length*", ["Under 3 years", "3 to 5 years", "6 to 10 years", "Over 10 years"])],
    ["Points to review", many("Clauses of concern", ["Rent increases", "Repairs", "Personal guarantee", "Early exit", "Exclusive use", "Assignment"]), long("Changes you hope to negotiate"), date("Signing deadline*")],
    ["Contact details", office()],
  ], "Request lease review", ["Your lease has been received", "A lawyer will confirm the fee and return date within one business day."]),
  law("Wrongful termination check", "Help people see whether losing their job may have been unlawful.", "Seven short questions. The result is general information, not legal advice.", "eligibility quiz", "marketing sales", [
    ["Your job", pick("How long did you work there?*", { "Under 1 year": 1, "1 to 5 years": 2, "Over 5 years": 3 }), pick("Did you receive written warnings before losing your job?*", { "No warnings": 3, "One warning": 1, "Several warnings": 0 }), pick("What reason were you given?*", { "No reason": 3, "Poor performance": 1, "Job eliminated": 1, "Misconduct": 0 })],
    ["Before it happened", pick("In the months before, did you report a problem or take leave?*", { "Reported discrimination or safety issues": 4, "Took medical or family leave": 4, "Neither": 0 }), pick("Did you sign a severance agreement?*", { "No": 2, "Not yet, but I have one to review": 2, "Yes": 0 }), pick("Are you still owed wages or overtime?*", { "Yes": 3, "Not sure": 1, "No": 0 }), date("Last day of work*")],
    ["Contact details", me()],
  ], "See my result", ["Your result is ready", "A lawyer can review your situation in a free first call. Deadlines apply, so please contact us soon."], { bands: [[11, "Your situation deserves a legal review", "Several of your answers are signs that the termination may have been unlawful."], [5, "There may be grounds for a claim", "Some details need a closer look, including the reason you were given and what happened before."], [0, "A claim looks less likely", "Your answers show few warning signs, though a short call can confirm this."]] }),
  law("Landlord and tenant dispute", "Sort a rental dispute by side, notice, rent and court date in a few taps.", "Answer a few quick questions so we can direct you to the right lawyer.", "intake qualify", "operations", [
    ["Your situation", one("Which side are you on?*", ["Tenant", "Landlord", "Property manager"]), one("What is the dispute about?*", ["Eviction", "Unpaid rent", "Security deposit", "Repairs", "Lease terms"]), one("Has a written notice been given?*", ["Yes, less than a week ago", "Yes, more than a week ago", "No"]), one("Is the rent up to date?*", ["Yes", "Partly paid", "No"])],
    ["Court", one("Is there a court date?*", ["Yes", "Not yet", "Not sure"]), date("Date of the hearing*", { show: when("Is there a court date?", "is", "Yes") }), call()],
  ], "Request legal help", ["Your request has been received", "If a hearing is set within seven days, we will call you today. Otherwise expect a reply within one business day."]),
  law("Expungement eligibility check", "Show people whether an old record may be cleared, in four questions.", "Rules differ by state. This check gives a first indication and is private.", "eligibility quiz", "marketing operations", [
    ["Your record", drop("State where it happened*", ["California", "Florida", "Illinois", "New York", "Ohio", "Pennsylvania", "Texas", "Another state"]), pick("What type of charge was it?*", { "Traffic or infraction": 4, "Misdemeanor": 3, "Felony, nonviolent": 2, "Felony, violent": 0 }), pick("How did the case end?*", { "Dismissed or not guilty": 5, "Diversion completed": 4, "Convicted": 1 })],
    ["Since then", pick("How many years have passed since the case ended?*", { "Under 1": 0, "1 to 3": 1, "4 to 7": 3, "8 or more": 4 }), pick("Have there been any new charges since?*", { "None": 3, "One": 1, "More than one": 0 }), many("Areas of life the record affects", ["Work", "Housing", "Licensing", "Travel", "School"])],
    ["Contact details", me()],
  ], "Check my eligibility", ["Your result is ready", "We will check your state's current rules and write to you with the options."], { bands: [[12, "You appear likely to qualify", "Your answers match what many states ask for. A lawyer can prepare the petition."], [7, "You may qualify", "One or two points depend on your state's rules and the waiting period."], [0, "You may not qualify yet", "The waiting period or the type of charge may stand in the way. Other relief may be available."]] }),
  law("Power of attorney request", "Take instructions for a power of attorney, with the agent and powers granted.", "Please read the statements first. We prepare the final document for you to sign before a notary.", "consent request", "operations", [
    ["Powers and agent", terms("Before you continue", ["Your agent may act for you only within the powers you choose.", "You may cancel this document at any time while you are able to decide.", "Your agent must act in your interest and keep records.", "The document takes effect once it is signed and notarized."]), many("Powers to grant*", ["Banking", "Real estate", "Taxes", "Health care decisions", "Business matters"]), one("Start of the powers*", ["Immediately", "Only if I cannot decide for myself"])],
    ["The people", text("Agent's full name*~"), phone2("Agent's phone~"), text("Backup agent's full name"), fullName("Your full name"), email("Email")],
    ["Signature", sign("Your signature"), date("Date signed*")],
  ], "Submit instructions", ["Your instructions have been received", "We will prepare the document and arrange a notary appointment with you."], { copy: true }),
  law("Business partner dispute", "Understand a partnership dispute: shares, agreement, tension and the goal.", "What you share here is confidential. Move each slider to the closest answer.", "intake consultation", "operations", [
    ["The business", slider("Your ownership share*", 0, 100, { unit: "%", step: 5 }), slider("Number of partners*", 2, 10), one("Is there a written partnership agreement?*", ["Yes, signed", "Yes, never signed", "No"])],
    ["The dispute", slider("How serious is the disagreement today?*", 1, 10), many("Subject of the dispute*", ["Money", "Roles and workload", "Direction of the business", "Suspected misconduct", "One partner leaving"]), one("Preferred outcome*", ["Keep working together", "Buy out my partner", "Sell my share", "Close the business"])],
    ["Contact details", me()],
  ], "Request a private call", ["Your details have been received", "A business lawyer will call you within one business day. We will not contact your partner."]),
];

export const WAVE6_ACCOUNTING: FormTemplate[] = [
  tax("Rental property tax worksheet", "Collect a year of rent, repairs and interest for each rental property.", "Enter totals for the tax year. Estimates are fine for now, and we will confirm them with you.", "intake checklist", "finance", [
    ["The property", address("Rental property address", { required: true }), num("Days rented this year*~", { min: 0, max: 366 }), num("Days of personal use*~", { min: 0, max: 366 })],
    ["Income and expenses", money("Rent received this year*"), table("Expenses for the year", ["Mortgage interest", "Repairs", "Insurance", "Property tax", "Management fees", "Utilities"], ["Amount", "Notes"]), files("Mortgage statement and receipts")],
    ["Contact details", me()],
  ], "Send to my accountant", ["Your worksheet has been received", "We will review the figures and contact you if anything is missing."], { seasons: [1, 2, 3] }),
  tax("Crypto tax intake", "Check which exchange records, wallets and trades a client has ready for taxes.", "Mark what you have ready. It is common to be missing a few records, and we can help recover them.", "intake checklist", "finance", [
    ["Your records", matrix("Records you have ready*", ["Trade history from each exchange", "Wallet addresses", "Transfers between wallets", "Staking or mining income", "Purchases made with crypto"], ["Ready", "Partly", "Not applicable"]), many("Exchanges and apps used*", ["Coinbase", "Kraken", "Binance", "Gemini", "A private wallet", "Other"])],
    ["The year", one("Approximate number of trades*", ["Under 50", "50 to 500", "500 to 5,000", "Over 5,000"]), one("Did you report crypto in past years?*", ["Yes", "No", "This is my first year"]), files("Exported transaction files")],
    ["Contact details", me()],
  ], "Submit crypto records", ["Your records have been received", "We will tell you which reports are missing and how to export them."], { seasons: [1, 2, 3, 4] }),
  tax("Expat tax return intake", "Record countries, days abroad and foreign income for a citizen living overseas.", "Please list each country where you lived or worked during the tax year.", "intake", "finance", [
    ["Your year abroad", rows("Countries and days", ["Country", "Arrived:date", "Left:date", "Days there:number"], "Add a country", { required: true }), text("Country of tax residence*~"), text("Citizenship or green card held*~")],
    ["Income and accounts", many("Income during the year*", ["Salary from a foreign employer", "Salary from a US employer", "Self-employment", "Rent", "Pension"]), one("Did your foreign accounts ever total over $10,000?*", ["Yes", "No", "Not sure"]), one("Did you pay tax in another country?*", ["Yes", "No"])],
    ["Contact details", text("Time zone~", { placeholder: "Central European Time" }), me()],
  ], "Submit intake", ["Your intake has been received", "We will confirm which returns and foreign account reports you need to file."]),
  tax("Late tax return help", "Learn how many returns are missing and which tax letters have arrived.", "Late returns are more common than you may think. A few taps tell us where to begin.", "intake request", "finance sales", [
    ["Missing years", many("Which years are missing?*", ["2025", "2024", "2023", "2022", "2021 or earlier"]), many("Income in those years*", ["Wages", "Self-employment", "Investments", "Rental income", "None"]), one("Have you received letters from the tax office?*", ["No", "One letter", "Several letters", "A notice about wages or bank accounts"])],
    ["Records", one("Do you still have your income records?*", ["Most of them", "Some of them", "None"]), one("Do you expect to owe or receive money?*", ["Owe", "Receive a refund", "Not sure"]), me()],
  ], "Request help", ["Your request has been received", "We will write to you within one business day with a plan and a fixed fee."]),
  tax("Payroll setup", "Set up payroll with staff details, pay dates and tax account numbers.", "Please have your tax account letters nearby. Bank details are collected later through a secure link.", "client-onboarding intake", "finance hr", [
    ["The business", text("Legal business name*"), one("Employer identification number*~", ["We have one", "Applied for", "We need help"]), one("State payroll registration*~", ["Registered", "Not yet", "Not sure"]), one("Pay schedule*", ["Weekly", "Every two weeks", "Twice a month", "Monthly"]), date("First pay date*")],
    ["Employees", rows("Employees", ["Full name", "Email:email", "Pay type:choice:Hourly;Salary", "Rate:number"], "Add an employee", { required: true, max: 30 }), many("Benefits to deduct", ["Health insurance", "Retirement plan", "Commuter costs", "None"])],
    ["Contact details", fullName("Payroll contact"), email()],
  ], "Set up payroll", ["Your payroll details have been received", "We will send secure links for bank and tax details, then run a test before the first pay date."]),
  tax("Month-end close checklist", "Track each step of the monthly close until the books are signed off.", "Mark every step before the books are locked for the month.", "checklist report", "finance", [
    ["Closing steps", text("Month being closed*~", { placeholder: "November 2026" }), text("Client or entity*~"), matrix("Status of each step*", ["Bank accounts matched", "Credit cards matched", "Customer invoices sent", "Supplier bills entered", "Accruals posted", "Payroll recorded", "Depreciation posted"], ["Done", "In progress", "Not applicable"])],
    ["Review", money("Difference still unexplained"), long("Notes for the reviewer"), text("Prepared by*~"), date("Date completed*~")],
  ], "Submit for review", ["The checklist has been submitted", "The reviewer has been notified and will lock the month."], { internal: true }),
  tax("Restaurant bookkeeping quote", "Price monthly restaurant bookkeeping by locations, payroll and tips.", "Answer four questions to see an approximate monthly price.", "quote calculator", "sales finance", [
    ["Your restaurant", num("Number of locations*", { min: 1, max: 50, key: "sites" }), pick("Monthly sales per location*", { "Under $50,000": 450, "$50,000 to $150,000": 700, "Over $150,000": 1050 }, "sales"), pick("Staff on payroll per location*", { "Under 10": 90, "10 to 30": 180, "Over 30": 320 }, "staff"), pick("How are tips recorded?*", { "In the sales system": 0, "On paper": 120, "A mix of both": 80 }, "tips"), calc("Approximate monthly price", "total", "round({sites} * ({sales} + {staff} + {tips}))")],
    ["Contact details", drop("Sales system", ["Toast", "Square", "Clover", "Lightspeed", "Another system"]), text("Restaurant name*"), me()],
  ], "Request exact quote", ["Your estimate has been received", "We will review your sales system and confirm a fixed monthly price within one business day."]),
  tax("1099 contractor details", "Gather contractor names, amounts and addresses before filing 1099 forms.", "List every contractor you paid $600 or more during the year.", "request intake", "finance", [
    ["Contractors", rows("Contractors paid this year", ["Name or business", "Email:email", "Total paid:number", "Tax form on file:choice:Yes;No"], "Add a contractor", { required: true, max: 40 }), one("How were most of them paid?*", ["Bank transfer or check", "Card or payment app", "A mix"])],
    ["Filing details", text("Business name as it appears on tax forms*"), one("Signed W-9 forms on file*~", ["For every contractor", "For some", "None yet"]), one("Delivery to contractors*", ["By email", "By mail", "Both"]), fullName("Prepared by"), email()],
  ], "Submit contractor list", ["Your contractor list has been received", "We will request any missing tax forms and file before the January deadline."], { seasons: [12, 1] }),
  tax("Quarterly tax estimate", "Estimate the next quarterly payment from income, expenses and tax paid so far.", "Enter figures for the year so far. The result is an estimate and updates as you type.", "calculator", "finance", [
    ["Year to date", money("Business income so far*", { key: "income" }), money("Business expenses so far*", { key: "costs" }), money("Estimated tax already paid*", { key: "paid" }), pick("State income tax*", { "No state income tax": 0, "Low rate": 0.03, "Medium rate": 0.05, "High rate": 0.09 }, "state"), calc("Suggested next payment", "due", "round(max(({income} - {costs}) * (0.153 + 0.17 + {state}) - {paid}, 0))")],
    ["Contact details", one("Quarter being paid*", ["April", "June", "September", "January"]), me()],
  ], "Send me the estimate", ["Your estimate has been sent for review", "An accountant will confirm the amount and send payment instructions before the deadline."]),
  tax("Audit document request list", "Show which audit documents are uploaded and who is responsible for the rest.", "Please update this list each week until every item is marked as uploaded.", "checklist request", "finance operations", [
    ["Documents", matrix("Status of each document*", ["Trial balance", "Bank confirmations", "Fixed asset register", "Loan agreements", "Board minutes", "Payroll summary", "Inventory count"], ["Uploaded", "In progress", "Not applicable"]), files("Documents ready to send")],
    ["Responsibility", text("Period under audit*~", { placeholder: "January to December 2026" }), text("Person collecting the remaining items*~"), date("Expected completion date*"), long("Questions for the audit team"), fullName("Submitted by"), email()],
  ], "Update document list", ["The document list has been updated", "The audit team has been notified of the new uploads."]),
  tax("Business sale readiness", "Score how prepared a company is to be sold, from records to owner's role.", "Buyers look at these points first. Answer as the business stands today.", "scorecard quiz", "marketing sales", [
    ["Records and profit", pick("How current are your financial statements?*", { "Reviewed within the past year": 4, "Prepared in house": 2, "Out of date": 0 }), pick("What has profit done over three years?*", { "Grown each year": 4, "Stayed level": 2, "Fallen": 0 }), pick("How much debt does the business carry?*", { "None or very little": 3, "A manageable amount": 2, "A heavy amount": 0 })],
    ["Operations", pick("Could the business run for a month without you?*", { "Yes": 4, "With some difficulty": 2, "No": 0 }), pick("How much of revenue comes from your largest customer?*", { "Under 15%": 3, "15% to 40%": 1, "Over 40%": 0 }), one("Preferred time to sell*", ["Within a year", "In 1 to 3 years", "In more than 3 years"])],
    ["Contact details", text("Industry of the business~"), me()],
  ], "See my readiness score", ["Your readiness score is below", "An adviser will send notes on the points buyers are likely to raise."], { bands: [[14, "Ready for buyers", "Your records and results would hold up well in a buyer's review."], [7, "Nearly ready", "A few months of preparation could raise the price you are offered."], [0, "Preparation needed", "Start with your financial statements and reducing the business's reliance on you."]] }),
  tax("Charity annual filing intake", "Collect gifts, programs and board details for a nonprofit's yearly filing.", "This covers what we need for your annual return. Attach documents where you have them.", "intake", "finance volunteers", [
    ["The organization", text("Registered charity name*"), date("Fiscal year end*~"), money("Total revenue for the year*~"), money("Largest single gift~"), num("Number of board members*~")],
    ["Programs and fundraising", long("Main programs and the people they served*"), many("Fundraising during the year", ["Events", "Online appeals", "Grants", "Raffles or auctions", "Paid fundraisers"]), one("Did any board member receive payment?*", ["No", "Yes"]), files("Financial statements and board list")],
    ["Contact details", me()],
  ], "Submit filing details", ["Your filing details have been received", "We will prepare a draft return for your board to review."]),
];

export const WAVE6_FINANCE: FormTemplate[] = [
  fin("First home savings plan", "Show first-time buyers how many months it takes to save a deposit.", "Enter your target and see how long your current savings rate would take.", "calculator consultation", "sales marketing", [
    ["Your target", money("Target home price*", { key: "price" }), pick("Planned deposit*", { "3.5%": 0.035, "5%": 0.05, "10%": 0.1, "20%": 0.2 }, "share"), money("Savings so far*", { key: "saved" }), money("Amount you can save each month*", { key: "monthly" }), calc("Months until you reach your deposit", "months", "round(max({price} * {share} - {saved}, 0) / max({monthly}, 1))", "number")],
    ["Contact details", date("Date you hope to buy"), me()],
  ], "Send me the plan", ["Your savings plan has been received", "An adviser will write to you with programs that could shorten the time."], { tags: ["lead"] }),
  fin("Debt consolidation check", "List debts, rates and payments to see whether one loan would cost less.", "List each debt you would like to combine. This check does not affect your credit score.", "eligibility application", "sales finance", [
    ["Your debts", rows("Debts to combine", ["Lender", "Type:choice:Credit card;Personal loan;Medical bill;Store card", "Balance:number", "Interest rate:number", "Monthly payment:number"], "Add a debt", { required: true, max: 15 })],
    ["Income and credit", money("Monthly income before tax*~"), drop("Credit score range*~", ["Under 580", "580 to 669", "670 to 739", "740 or higher", "Not sure"]), one("Main goal*", ["Lower monthly payment", "Pay less interest", "One payment date", "Finish sooner"])],
    ["Contact details", me()],
  ], "Check my options", ["Your debts have been received", "We will compare the total cost and send the result by email within one business day."]),
  fin("Car loan pre-check", "Estimate a monthly car payment from price, deposit, trade-in and term.", "See an approximate monthly payment before you visit a dealer.", "calculator application", "sales", [
    ["The car", money("Price of the car*", { key: "price" }), money("Cash deposit", { key: "down" }), money("Trade-in value", { key: "trade" }), pick("Loan length*", { "36 months": 0.0311, "48 months": 0.0242, "60 months": 0.0201, "72 months": 0.0174 }, "term"), calc("Approximate monthly payment", "monthly", "round(max({price} - ifempty({down}, 0) - ifempty({trade}, 0), 0) * {term})")],
    ["Income and contact", money("Monthly income*"), one("Employment*", ["Full time", "Part time", "Self-employed", "Retired"]), me()],
  ], "Request pre-approval", ["Your request has been received", "A loan officer will confirm your rate within one business day."], { also: ["automotive"] }),
  fin("Student loan options review", "Point borrowers to repayment options based on loan, income and employer.", "Five questions show which repayment options may suit you. This does not affect your credit.", "eligibility product-finder", "marketing success", [
    ["Your loans", pick("What type of loans do you have?*", { "All federal": 4, "Federal and private": 2, "All private": 0 }), money("Total loan balance*"), pick("How does your balance compare with your yearly income?*", { "Higher than my income": 3, "About the same": 2, "Lower than my income": 1 })],
    ["Your work", pick("Who do you work for?*", { "Government": 4, "A nonprofit": 4, "A private company": 1, "I am not working": 2 }), pick("How are your payments going?*", { "Hard to keep up": 3, "Manageable": 1, "Paused": 2 })],
    ["Contact details", me()],
  ], "Review my options", ["Your options are below", "An adviser will send the application steps for each option by email."], { bands: [[10, "Forgiveness and income-based plans", "Your answers fit programs that lower payments and may forgive a balance over time."], [6, "Income-based repayment", "A plan tied to your income may lower the monthly payment."], [0, "Refinancing", "A lower private rate may save you the most. Compare it with your current terms first."]] }),
  fin("Small business line of credit", "Take a line of credit request with revenue, time in business and planned use.", "Most applications receive an answer within two business days.", "application", "sales finance", [
    ["The business", text("Legal name of the business*~"), date("Date the business started*~"), drop("Business type*~", ["Sole owner", "LLC", "Corporation", "Partnership", "Nonprofit"]), money("Average monthly revenue*~")],
    ["The request", money("Credit limit requested*"), many("Planned use of the credit*", ["Inventory", "Payroll", "Equipment", "Seasonal gaps", "Marketing"]), one("Existing business loans*", ["None", "One", "More than one"]), files("Last three bank statements")],
    ["Contact details", text("Your role in the business*"), fullName(), phone("Phone*~"), email("Email~")],
  ], "Apply for a line of credit", ["Your application has been received", "A loan officer will reply within two business days."]),
  fin("Invoice financing inquiry", "List unpaid invoices to see how much cash a business could receive now.", "List the invoices you would like to finance. Your customers are not contacted at this stage.", "quote qualify", "sales", [
    ["Your invoices", rows("Unpaid invoices", ["Customer", "Invoice amount:number", "Date sent:date", "Due date:date"], "Add an invoice", { required: true, max: 20 }), one("Usual time until customers pay*", ["Under 30 days", "30 to 60 days", "Over 60 days"])],
    ["The business", text("Industry*~"), money("Average amount invoiced each month*~"), one("How often would you use this service?*", ["Once", "Now and then", "Every month"])],
    ["Contact details", office()],
  ], "Request an offer", ["Your invoices have been received", "We will send an offer with the advance rate and fee within one business day."]),
  fin("Investment property loan", "Qualify a rental purchase with expected rent, deposit and credit range.", "We lend on the property's income as well as yours. Estimates are fine.", "application qualify", "sales", [
    ["The property", address("Property address or area"), one("Property type*", ["Single home", "2 to 4 units", "5 or more units", "Condominium"]), money("Purchase price*~"), money("Expected monthly rent*~"), one("Stage of the purchase*", ["Offer accepted", "Making offers", "Researching"])],
    ["The borrower", money("Deposit available*~"), drop("Estimated credit score*~", ["Under 640", "640 to 699", "700 to 759", "760 or higher"]), num("Rental properties you own today*")],
    ["Contact details", me()],
  ], "Request loan terms", ["Your request has been received", "A mortgage specialist will send terms within one business day."], { also: ["real_estate"] }),
  fin("Divorce financial planning", "Map shared accounts, the home and pensions before a divorce settlement.", "List what you know today. Private notes stay with your planner only.", "intake consultation", "operations care", [
    ["Shared finances", table("What you own and owe together", ["Family home", "Bank accounts", "Pensions and retirement", "Investments", "Vehicles", "Loans and cards"], ["Approximate value", "Held in the name of"]), one("Plans for the home*", ["Keep it", "Sell it", "Undecided", "We rent"])],
    ["Family and timing", num("Children under 18*~", { min: 0, max: 12 }), one("Stage of the divorce*", ["Considering it", "Filed", "In mediation", "Final"]), long("Main worries about your finances")],
    ["Contact details", one("Safest way to contact you*", ["Email", "Phone", "Text message"]), call()],
  ], "Request a planning session", ["Your details have been received", "A certified planner will contact you in the way you chose within one business day."]),
  fin("Inheritance planning call", "Prepare a first call about an inheritance, its assets and the tax questions.", "An inheritance can bring many decisions at once. We will help you put them in order.", "consultation callback", "sales operations", [
    ["The inheritance", one("Approximate total*", ["Under $50,000", "$50,000 to $250,000", "$250,000 to $1 million", "Over $1 million"]), many("What did you inherit?*", ["Cash", "Investments", "A home or land", "A retirement account", "A business share"]), one("Have the assets been transferred to you?*", ["Yes", "Partly", "Not yet"])],
    ["Your wishes", rank("Rank what matters most to you", ["Pay off debt", "Invest for later", "Help family", "Give to charity"]), long("Questions about tax or deadlines"), date("Date by which you must decide")],
    ["Contact details", call()],
  ], "Request a planning call", ["Your request has been received", "An adviser will call you within one business day."]),
  fin("Annual portfolio check-in", "Review a client's risk comfort, cash needs and life changes once a year.", "Move each slider to where you are today. Your adviser will compare it with last year.", "questionnaire survey", "success finance", [
    ["Your outlook", slider("Comfort with market ups and downs*", 1, 10), slider("Years until you need this money*", 0, 40, { unit: "years" }), slider("Cash you may need in the next year*", 0, 100000, { step: 1000, format: "money" })],
    ["Changes this year", many("Life changes this year", ["New job", "Marriage or divorce", "New child", "Home purchase", "Retirement", "Health concerns"]), long("Goals you would like to add or change"), one("Preferred review format*", ["Video call", "Office visit", "Phone call"])],
    ["Contact details", me()],
  ], "Send to my adviser", ["Your check-in has been received", "Your adviser will contact you to schedule the annual review."]),
  fin("Beneficiary update", "Update the people on an account and split their shares to a full 100.", "The shares must add up to 100. This replaces any earlier instructions on file.", "request consent", "operations finance", [
    ["The account", one("Account type*", ["Retirement", "Brokerage", "Life insurance", "Bank account"])],
    ["Beneficiaries", rows("People to name", ["Full name", "Relationship", "Date of birth:date"], "Add a person", { required: true, max: 6 }), points("Share for each person, in the order listed", ["First person", "Second person", "Third person", "Fourth person"], { required: true }), one("Is your spouse named?*", ["Yes", "No", "I am not married"])],
    ["Signature", fullName("Account holder"), email("Email"), sign("Account holder's signature")],
  ], "Submit update", ["Your update has been received", "You will receive written confirmation once the change is recorded."], { kind: "sliders", copy: true }),
  fin("Hardship payment request", "Let borrowers in difficulty ask for lower payments with a few taps.", "If payments have become difficult, please tell us early. Asking does not affect your credit score.", "request", "support finance", [
    ["Your situation", one("What has changed?*", ["Loss of work", "Fewer hours", "Illness or injury", "Higher bills", "Family change"]), one("Which loan is this about?*", ["Mortgage", "Car loan", "Personal loan", "Credit card"]), one("How much could you pay each month?*", ["The full amount", "About half", "A small amount", "Nothing right now"]), one("How long do you expect this to last?*", ["1 to 3 months", "4 to 6 months", "Longer", "Not sure"])],
    ["Contact details", one("Preferred contact method*", ["Email", "Phone", "Letter"]), one("Type of loan", ["Mortgage", "Car loan", "Personal loan", "Credit card"]), me()],
  ], "Request payment help", ["Your request has been received", "A specialist will reply within two business days with the options available to you."]),
];

export const WAVE6_INSURANCE: FormTemplate[] = [
  cover("Life insurance needs check", "Estimate how much life cover a family needs from income, debts and children.", "A few numbers show the amount of cover that would protect your family.", "calculator quote", "sales marketing", [
    ["Your family's needs", money("Your yearly income*", { key: "income" }), slider("Years of income to replace*", 5, 25, { unit: "years", key: "years" }), money("Mortgage and other debts*", { key: "debts" }), num("Number of children*", { min: 0, max: 12, key: "kids" }), money("Life cover you already have", { key: "have" }), calc("Suggested amount of cover", "need", "max(round({income} * {years} + {debts} + {kids} * 50000 - ifempty({have}, 0)), 0)")],
    ["About you", date("Date of birth*~"), one("Do you use tobacco or nicotine?*", ["No", "Yes", "I stopped within a year"]), me()],
  ], "Request quotes", ["Your estimate has been received", "A licensed agent will send quotes from several insurers within one business day."]),
  cover("Workers' compensation quote", "Quote workers' compensation by job role, payroll and claims history.", "List each type of job, as the rate depends on the work people do.", "quote", "sales", [
    ["Jobs and payroll", rows("Job roles", ["Role", "Number of people:number", "Yearly payroll:number"], "Add a role", { required: true }), text("State where the work is done*~"), date("Date cover should start*~")],
    ["Claims and safety", one("Claims in the past three years*", ["None", "1 or 2", "3 or more"]), many("Safety measures in place", ["Written safety program", "Regular training", "Return to work program", "Drug testing"]), one("Do you use subcontractors?*", ["Yes, insured", "Yes, not insured", "No"])],
    ["Contact details", office()],
  ], "Request a quote", ["Your quote request has been received", "We will compare insurers and reply within two business days."]),
  cover("Event insurance request", "Collect the venue, guests and alcohol details behind an event policy.", "Many venues need a certificate before they confirm. We can issue one the same day.", "quote request", "sales events", [
    ["The event", text("Type of event*~", { placeholder: "Wedding, fair, concert" }), num("Expected guests*~"), range("Event dates*"), text("Venue name and city*"), one("Setting*", ["Indoors", "Outdoors", "Both"])],
    ["Risks to cover", one("Will alcohol be served?*", ["No", "Yes, by a licensed bar", "Yes, by the host"]), many("Activities", ["Live music", "Dancing", "Inflatables", "Fireworks", "Sports"]), one("Does the venue need a certificate?*", ["Yes", "No", "Not sure"]), text("Name to appear on the certificate", { show: when("Does the venue need a certificate?", "is", "Yes") })],
    ["Contact details", me()],
  ], "Request event cover", ["Your request has been received", "A quote will arrive by email within one business day."]),
  cover("Flood insurance quote", "Quote flood cover from the address, zone, floor height and past flooding.", "We compare several insurers and reply within one business day.", "quote", "sales", [
    ["The home", address("Address of the home", { required: true }), one("Flood zone*", ["High risk", "Moderate or low risk", "Not sure"]), one("Lowest floor*", ["Basement", "Ground level", "Raised above ground"]), num("Year built*~")],
    ["Flood history", one("Has the property flooded before?*", ["Never", "Once", "More than once"]), text("Year and depth of the last flood", { show: when("Has the property flooded before?", "any", ["Once", "More than once"]) }), money("Estimated cost to rebuild~"), files("Elevation certificate")],
    ["Contact details", me()],
  ], "Request flood quote", ["Your quote request has been received", "We will send prices from several insurers within one business day. New policies often begin after 30 days."]),
  cover("Motorcycle insurance quote", "Quote motorcycle cover by bike, rider experience, storage and mileage.", "Tell us about the bike and how you ride.", "quote", "sales", [
    ["The motorcycle", text("Year, make and model of the bike*", { placeholder: "2022 Triumph Bonneville T120" }), num("Engine size (cc)*~"), money("Value today~"), one("Overnight storage*", ["Locked garage", "Driveway", "Street", "Storage unit"])],
    ["The rider", num("Years of riding experience*~"), num("Miles ridden each year*~"), one("Have you completed a rider safety course?", ["Yes", "No"]), many("Cover you would like", ["Liability", "Collision", "Theft", "Roadside help", "Riding gear"])],
    ["Contact details", date("Date of birth*"), me()],
  ], "Request motorcycle quote", ["Your quote request has been received", "We will send your options within one business day."]),
  cover("Landlord insurance quote", "Quote cover for a rented property by units, tenants, age and past claims.", "One form for each rental building, please.", "quote", "sales", [
    ["The rental", address("Rental address", { required: true }), num("Number of units*~"), num("Year the building was built*~"), one("Tenants*", ["Long-term tenants", "Students", "Short stays", "Vacant at the moment"])],
    ["Condition and claims", many("Updated in the past 15 years", ["Roof", "Wiring", "Plumbing", "Heating"]), one("Claims in the past five years*", ["None", "One", "Two or more"]), money("Yearly rental income*~"), date("Current policy ends on~")],
    ["Contact details", me()],
  ], "Request landlord quote", ["Your quote request has been received", "An agent will reply within one business day."], { also: ["real_estate"] }),
  cover("Cyber insurance readiness", "Score a company's security habits before it applies for cyber cover.", "Insurers ask these questions on every application. See how you would do.", "scorecard quiz", "marketing sales", [
    ["Protection", pick("Is two-step sign-in used for email?*", { "For everyone": 4, "For some people": 2, "No": 0 }), pick("How often are backups made?*", { "Daily, with an offline copy": 4, "Weekly": 2, "Rarely or never": 0 }), pick("How quickly are software updates installed?*", { "Within two weeks": 3, "Within a few months": 1, "Not tracked": 0 })],
    ["People and history", pick("Do employees receive security training?*", { "Every year": 3, "When they join": 1, "No": 0 }), pick("Is there a written plan for a security incident?*", { "Yes, and we have tested it": 3, "Yes, untested": 2, "No": 0 }), pick("Has there been an incident in the past three years?*", { "No": 2, "Yes, now resolved": 1, "Yes, ongoing": 0 })],
    ["Contact details", office()],
  ], "See my readiness", ["Your readiness score is below", "An agent will send a list of the changes that insurers value most."], { bands: [[14, "Ready to apply", "Your answers meet what most insurers ask for."], [7, "Close to ready", "One or two changes, often two-step sign-in and tested backups, would improve your price."], [0, "Work to do first", "Many insurers would decline today. Begin with backups and sign-in security."]] }),
  cover("Add a teen driver", "Add a new teen driver to a family policy and check for student discounts.", "Good grades and a training course can both reduce the cost.", "request", "support operations", [
    ["The driver", text("Teen driver's full name*"), date("Teen's date of birth*~"), date("Date the license was issued*~"), text("State that issued the license*")],
    ["Driving and discounts", one("Car they will drive most*", ["A family car", "Their own car", "Any car at home"]), text("Year, make and model of their car", { show: when("Car they will drive most", "is", "Their own car") }), one("Grade average", ["B or higher", "Below B", "Not in school"]), yesno("Have they completed a driver training course?*"), files("Report card or course certificate")],
    ["Policyholder", text("Policy number*~"), date("Date to add them*~"), me()],
  ], "Add the driver", ["Your request has been received", "We will confirm the new price and the start date within one business day."]),
  cover("Roof damage claim photos", "Receive storm damage photos of a roof with the date, slopes and leaks.", "Please stay off the roof. Photos taken from the ground and inside are enough.", "report intake", "support operations", [
    ["The storm", date("Date of the storm*~"), text("Claim or policy number*~"), one("Type of damage*", ["Hail", "Wind", "Fallen tree", "Snow or ice"]), many("Sides of the roof affected*", ["Front", "Back", "Left", "Right", "Not sure"])],
    ["Photos and leaks", files("Photos of the roof from the ground*"), yesno("Is water coming inside?*"), files("Photos of the damage inside", { show: when("Is water coming inside?", "is", true) }), one("Has a temporary cover been fitted?*", ["Yes", "No", "Not needed"]), num("Approximate age of the roof (years)")],
    ["Contact details", address("Address of the property"), call()],
  ], "Submit claim photos", ["Your photos have been received", "An adjuster will contact you within one business day. Please keep receipts for any temporary repairs."]),
  cover("Wedding ring coverage", "Insure a wedding or engagement ring with its appraisal, value and storage.", "Cover can begin as soon as we receive a receipt or an appraisal.", "quote application", "sales", [
    ["The ring", text("Description of the ring*", { placeholder: "Platinum band, 1.2 carat oval diamond" }), money("Value of the ring*~"), date("Date of the appraisal or purchase*~"), files("Appraisal, receipt or photo")],
    ["Wear and storage", one("How often is the ring worn?*", ["Every day", "On occasions", "Rarely"]), one("Storage when not worn*", ["Home safe", "Jewelry box", "Bank deposit box"]), many("Protection you would like", ["Loss", "Theft", "Damage", "Travel abroad"]), text("City where the ring is kept*")],
    ["Contact details", me()],
  ], "Request ring cover", ["Your request has been received", "We will send a price and the start date within one business day."]),
  cover("Restaurant insurance quote", "Quote a restaurant policy by seats, cooking, alcohol sales and delivery.", "These details decide most of the price, so please be as exact as you can.", "quote", "sales", [
    ["The restaurant", text("Name of the restaurant*"), num("Number of seats*~"), money("Yearly food sales*~"), money("Yearly alcohol sales~"), one("Type of cooking*", ["Open flame or grill", "Deep frying", "Oven only", "No cooking"])],
    ["Safety and service", one("Kitchen fire system last serviced*", ["Within 6 months", "Within a year", "Longer ago", "No system"]), many("Services you offer", ["Delivery by our staff", "Catering", "Live entertainment", "Outdoor seating", "Valet parking"]), date("Current cover ends on")],
    ["Contact details", me()],
  ], "Request restaurant quote", ["Your quote request has been received", "We will compare insurers and reply within two business days."], { also: ["food"] }),
  cover("Medicare plan review", "Compare Medicare plans by a client's doctors, budget and travel.", "Please have your Medicare card nearby.", "questionnaire consultation", "sales care", [
    ["Your doctors and coverage", rows("Doctors you want to keep", ["Doctor's name", "Specialty", "City"], "Add a doctor"), one("Drug coverage*", ["Include it", "Not needed", "Not sure"])],
    ["Your plan", one("Plan you have today*", ["Original Medicare only", "Medicare with a supplement", "Medicare Advantage", "Not enrolled yet"]), slider("Comfortable monthly cost", 0, 400, { format: "money", step: 10 }), one("How much do you travel?*", ["Rarely", "Within the country", "Abroad"]), many("Extras that matter to you", ["Dental", "Vision", "Hearing", "Gym membership"])],
    ["Contact details", text("ZIP code*~"), date("Date of birth*~"), call()],
  ], "Request plan comparison", ["Your details have been received", "A licensed agent will call you with a comparison. There is no charge and no obligation."], { seasons: [10, 11, 12] }),
];
