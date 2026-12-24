// Wave 6 (docs/specific-forms.md). Software, IT, HR, agencies and consulting: one form for each very specific job.
import type { FormTemplate } from "../types.ts";
import { address, calc, call, company, date, drop, email, email2, files, fullName, jobs, jobTitle, long, many, matrix, me, money, nps, num, office, one, order, phone, phone2, photo, pick, points, rank, rows, scale, sign, slider, smileys, stars, table, terms, text, time, times, url, WEEK, website, when } from "./jobKit.ts";

const soft = jobs("saas");
const desk = jobs("it");
const people = jobs("hr");
const studio = jobs("agency");
const advise = jobs("consulting");
const internal = true as const;

export const WAVE6_SAAS: FormTemplate[] = [
  soft("Data migration intake", "Plan a move from another tool with records, custom fields and a go-live date.", "Tell us about your current setup and we will prepare the import.", "client-onboarding intake", "success operations", [
    ["Current tool", text("Tool you are moving from*~", { placeholder: "Salesforce" }), num("Approximate number of records*~"), many("Data to move*", ["Contacts", "Deals", "Notes", "Files", "Email history"]), one("Export file*", ["Ready now", "In progress", "We need help exporting"]), files("Sample export file")],
    ["The new setup", long("Custom fields that must be kept"), one("Duplicate records*", ["Merge them", "Keep them", "Please advise us"]), date("Preferred go-live date*")],
    ["Contact details", text("Person who will approve the import"), office()],
  ], "Start the migration", ["Your migration plan has begun", "A specialist will send a test import within two business days for you to review."]),
  soft("Annual plan renewal check-in", "Ask customers about seats, value and gaps ahead of a yearly renewal.", "Your renewal is approaching. A few answers help us prepare the right plan.", "questionnaire feedback", "success sales", [
    ["Your use", slider("Seats in regular use*", 1, 500), slider("Value you receive from the product*", 1, 10), slider("Seats you expect to need next year*", 1, 500), many("Features your team relies on*", ["Reports", "Automations", "Integrations", "Mobile app", "Permissions"])],
    ["The renewal", long("Features you are missing"), one("Plan for the renewal*", ["Renew as it is", "Add seats", "Reduce seats", "Undecided"]), text("Person who signs the renewal*")],
    ["Contact details", office()],
  ], "Send renewal check-in", ["Your answers have been received", "Your account manager will send a renewal proposal within three business days."]),
  soft("Seat increase request", "Order additional seats with the plan, start date and purchase order.", "New seats are active within one business day.", "order", "finance success", [
    ["Seats", order("Seats to add*", { "Viewer seat": 8, "Standard seat": 24, "Admin seat": 40, "Priority support, per workspace": 120 }, "Added each month")],
    ["Billing", date("Start date for the seats*~"), text("Purchase order number~"), text("Team receiving the seats*~"), one("Billing for the seats*~", ["Add to my next invoice", "Send a new invoice"]), text("Name of the approver*")],
    ["Contact details", office()],
  ], "Request seats", ["Your request has been received", "We will confirm the new total and activate the seats within one business day."]),
  soft("Service credit request", "Process a service credit after an outage, with times and affected users.", "We are sorry for the interruption. Requests are accepted within 30 days of an outage.", "request", "support finance", [
    ["The outage", date("Date of the outage*~"), time("Start time*~"), time("End time~"), text("Time zone*~"), many("Parts of the service affected*", ["Sign-in", "App pages", "API", "Email delivery", "Reports"])],
    ["The effect", num("Users affected*~"), text("Support ticket number~"), long("How did the outage affect your work?*"), files("Screenshots or logs")],
    ["Contact details", office()],
  ], "Request a credit", ["Your request has been received", "We will compare it with our records and reply within five business days."]),
  soft("Single sign-on setup", "Confirm each step of a single sign-on setup before the switch.", "Complete the steps in order. Existing passwords keep working until launch day.", "checklist client-onboarding", "it success", [
    ["Setup steps", matrix("Status of each step*", ["Domain confirmed", "Metadata file exported", "User groups mapped", "Test user created", "Backup admin account kept", "Employees informed"], ["Done", "In progress", "Need help"]), drop("Identity provider*", ["Okta", "Microsoft Entra ID", "Google Workspace", "OneLogin", "Another provider"])],
    ["Launch", text("Company email domain*~", { placeholder: "acme.com" }), date("Planned launch date*~"), files("Metadata file"), text("Test user's email*")],
    ["Contact details", office()],
  ], "Submit setup details", ["Your setup details have been received", "An engineer will schedule the test and confirm when it is safe to launch."]),
  soft("Sandbox access request", "Give developers test access with a use case, sample data and end date.", "The sandbox holds sample data only. Please never upload customer data.", "request signup", "product it", [
    ["Your project", long("What will you build or test?*"), many("Parts of the API you need*", ["Contacts", "Billing", "Messages", "Webhooks", "Reports"]), one("Sample data*", ["Small set", "Large set", "Empty account"]), url("Project or company website")],
    ["Access", rows("Developers who need access", ["Name", "Email:email", "Role:choice:Admin;Developer;Viewer"], "Add a developer", { max: 10 }), date("Access needed until*"), one("Have you built with our API before?", ["Yes", "No"])],
    ["Contact details", office()],
  ], "Request sandbox access", ["Your request has been received", "Keys will arrive by email within one business day."], { kind: "classic" }),
  soft("Nonprofit discount application", "Verify a nonprofit for discounted pricing with its number and proof.", "Registered nonprofits receive a reduced price on every plan.", "application", "sales finance", [
    ["The organization", text("Legal name of the organization*"), text("Registration number*~"), text("Country of registration*~"), url("Organization's website*"), files("Proof of nonprofit status*")],
    ["Planned use", num("People who will use the product*~"), one("Plan of interest*~", ["Starter", "Team", "Business", "Not sure"]), long("How will the product support your mission?*"), one("Are you a customer already?*", ["Yes", "No"])],
    ["Contact details", text("Your role*"), me()],
  ], "Apply for the discount", ["Your application has been received", "We verify most organizations within three business days."], { also: ["nonprofit"] }),
  soft("Win and loss interview", "Learn why a buyer chose or declined a product, in short ratings.", "Your honest view helps us improve. Your answers are not shared with the sales team by name.", "market-research feedback", "marketing sales", [
    ["Your decision", one("What did you decide?*", ["Chose your product", "Chose another product", "Stayed with our current tool", "Paused the project"]), stars("How well did we understand your needs?*"), stars("How clear was our pricing?*"), stars("How would you rate the product demo?*"), scale("How did our price compare?*", "Much lower", "Much higher")],
    ["The deciding reason", text("Other products you considered"), long("What was the deciding reason?*"), many("People involved in the decision", ["Team lead", "Finance", "IT", "Executive", "Procurement"]), email("Email", { required: false })],
  ], "Share my view", ["Thank you for your honesty", "Our product team reads every response."]),
  soft("Usability test recruiting", "Recruit test participants by role, device and free times.", "Sessions last 45 minutes by video, and participants receive a gift card.", "registration survey", "product", [
    ["Your availability", times("Times you could join a session*", ["Mon", "Tue", "Wed", "Thu", "Fri"], ["9 am", "12 pm", "3 pm", "6 pm"]), text("Time zone*")],
    ["About your work", text("Your job title*~"), num("People in your company~"), many("Tools you use each day*", ["Spreadsheets", "CRM", "Project board", "Design tool", "Code editor"]), one("Device you would use*", ["Mac", "Windows", "iPhone", "Android"]), one("May we record the session?*", ["Yes", "Audio only", "No"])],
    ["Contact details", me()],
  ], "Join the test panel", ["You are on our test panel", "We will email you when a study matches your answers."]),
  soft("App marketplace listing submission", "Receive partner app listings with screenshots, links and permissions.", "We review each listing for accuracy, security and support.", "application partner", "product marketing", [
    ["The app", text("App name*~"), drop("Marketplace category*~", ["Sales", "Marketing", "Support", "Finance", "Productivity"]), text("One-line summary*", { help: "Up to 80 characters." }), long("What does the app do?*"), files("Logo and screenshots*")],
    ["Technical review", many("Permissions the app needs*", ["Read contacts", "Edit contacts", "Read messages", "Send messages", "Billing data"]), url("Support page*"), url("Privacy policy*"), text("Test account for our reviewers"), one("Pricing of the app*", ["Free", "Paid", "Free with paid plans"])],
    ["Contact details", office()],
  ], "Submit the listing", ["Your listing has been submitted", "Our review takes about ten business days. We will email any changes needed."]),
  soft("Release notes feedback", "Rate a release on clarity and usefulness, then ask for the next change.", "One minute, and it shapes what we build next.", "product-feedback feedback", "product", [
    ["This release", smileys("How do you feel about this release?*"), stars("How useful are the changes to you?*"), stars("How clear were the release notes?*"), many("Changes you have tried", ["New editor", "Faster search", "Shared views", "None yet"])],
    ["Next release", text("Anything that confused you"), long("Change you would most like to see next"), email("Email", { required: false })],
  ], "Send release feedback", ["Thank you for your feedback", "We read every response before planning the next release."]),
  soft("Startup program application", "Accept startups into a credits program by funding, stage and investor.", "Accepted startups receive one year of credits and technical support.", "application", "marketing founders", [
    ["The startup", text("Startup name*~"), website("Website~"), date("Date the company was founded*~"), num("People on the team*~"), one("Funding so far*", ["Self-funded", "Pre-seed", "Seed", "Series A", "Later"]), text("Investor or accelerator")],
    ["The product", long("What are you building?*"), one("Launch*", ["Already live", "Within 3 months", "Later this year"]), one("Expected use of our product*", ["Core part of our product", "Internal tools", "Testing for now"]), url("Demo or pitch deck")],
    ["Contact details", text("Your role*"), me()],
  ], "Apply to the program", ["Your application has been received", "We review applications every Friday and reply to everyone."]),
];

export const WAVE6_IT: FormTemplate[] = [
  desk("Office move network plan", "Plan network, cabling and printers for an office move.", "Internet lines can take 60 days to install, so please send this early.", "intake request", "it operations", [
    ["The new office", address("Address of the new office", { required: true }), date("Moving date*~"), num("Number of desks*~"), num("Meeting rooms~"), files("Floor plan")],
    ["Network needs", one("Existing cabling*", ["In place and tested", "In place, not tested", "None", "Not sure"]), many("Equipment moving with you", ["Servers", "Printers", "Phones", "Access points", "Cameras"]), one("Has internet been ordered?*", ["Yes", "No"]), date("Date the internet was ordered", { show: when("Has internet been ordered?", "is", "Yes") })],
    ["Contact details", text("Landlord or building manager contact"), office()],
  ], "Request a network plan", ["Your details have been received", "A network engineer will contact you within two business days to arrange a site survey."]),
  desk("New location internet order", "Order internet and backup lines for a new location with a clear total.", "Choose the lines you need. Installation dates depend on the provider.", "order", "it operations", [
    ["Your lines", order("Services for this location*", { "Business fiber, 300 Mbps": 110, "Business fiber, 1 Gbps": 220, "Backup mobile line": 65, "Static address": 20, "Managed firewall": 85 }, "Monthly total")],
    ["The location", address("Address of the location", { required: true }), date("Service needed by*~"), text("Suite and floor~"), one("Installation window*", ["Morning", "Afternoon", "After hours"]), text("On-site contact and phone*")],
    ["Contact details", office()],
  ], "Order internet service", ["Your order has been received", "We will confirm provider availability within two business days."]),
  desk("Shared mailbox request", "Set up a shared mailbox with its members, send rights and end date.", "Shared mailboxes are created within one business day.", "it-request", "it", [
    ["The mailbox", text("Email address requested*", { placeholder: "events@acme.com" }), text("Name shown to recipients*"), long("Purpose of the mailbox*"), text("Mailbox owner*")],
    ["Members and access", long("People who need access*", { placeholder: "One email address on each line" }), one("Can members send from this address?*", ["Everyone", "Only the owner", "Selected members"]), one("Keep the mailbox*", ["Permanently", "Until an end date"]), date("End date", { show: when("Keep the mailbox", "is", "Until an end date") })],
    ["Requester", fullName("Requested by"), email()],
  ], "Request the mailbox", ["Your request has been received", "You will receive an email when the mailbox is ready."], { internal }),
  desk("Suspicious email report", "Let employees report phishing with what they opened and a screenshot.", "Thank you for checking. Please do not delete the email yet.", "report it-request", "it", [
    ["The email", one("What made it look suspicious?*", ["Unknown sender", "Request for money", "Request for a password", "Strange link", "Unexpected attachment"]), one("Did you click a link?*", ["Yes", "No", "Not sure"]), one("Did you open an attachment?*", ["Yes", "No"]), one("Did you enter a password?*", ["Yes", "No"])],
    ["Details", text("Sender's address*"), photo("Screenshot of the email"), email()],
  ], "Report to security", ["Your report has been received", "If you clicked a link or entered a password, security will call you within minutes. Please stay at your computer."], { internal, kind: "tap" }),
  desk("Printer setup request", "Set up a printer by location, users and scanning needs.", "Four quick answers and we will take care of the rest.", "it-request", "it", [
    ["The printer", one("What do you need?*", ["A new printer", "Move a printer", "Connect my computer", "Repair"]), one("Number of people who will use it*", ["Just me", "2 to 10", "Over 10"]), one("Printing you need*", ["Black and white", "Color", "Labels", "Large format"]), one("Scanning*", ["To email", "To a shared folder", "Not needed"]), one("How soon do you need it?*", ["Today", "This week", "This month"])],
    ["Location", text("Building, floor and room*"), text("Printer model, if known"), email()],
  ], "Request printer setup", ["Your request has been received", "The service desk will confirm a time by email."], { internal }),
  desk("Backup restore request", "Recover a lost file or folder from backup, with its owner's approval.", "Please stop working in the folder until the restore is complete.", "it-request request", "it", [
    ["The lost data", one("What needs to be restored?*", ["A file", "A folder", "A mailbox", "A database", "A whole computer"]), text("Exact name and location*", { placeholder: "Shared drive, Finance, Budget 2026" }), date("Last day it was correct*~"), time("Approximate time~"), one("How was it lost?", ["Deleted", "Overwritten", "Damaged", "Not sure"])],
    ["Restore details", one("Urgency*", ["Work has stopped", "Needed today", "Needed this week"]), one("Place to restore it*", ["Original location", "A new folder"]), text("Data owner who approves*")],
    ["Requester", fullName("Requested by"), email()],
  ], "Request the restore", ["Your request has been received", "We will contact the data owner and begin as soon as they approve."], { internal, kind: "classic" }),
  desk("Firewall change request", "Request firewall rules with source, destination, port and end date.", "One request for each project. Rules without a reason cannot be approved.", "it-request request", "it", [
    ["The rules", rows("Rules to add or change", ["Source", "Destination", "Port", "Action:choice:Allow;Block", "End date:date"], "Add a rule", { required: true, max: 12 }), long("Business reason*")],
    ["Risk and approval", one("Does the rule open access from the internet?*", ["Yes", "No"]), date("Change needed by*~"), text("System owner*~"), text("How will you confirm it works?"), long("Steps to undo the change")],
    ["Requester", fullName("Requested by"), email()],
  ], "Submit change request", ["Your change request has been received", "The security team reviews requests every business day at 2 pm."], { internal }),
  desk("Quarterly IT review", "Rate support, devices and security with a client every quarter.", "Please answer before our review meeting so we can spend it on what matters.", "evaluation csat", "success it", [
    ["This quarter", stars("How would you rate our response time?*"), stars("How would you rate the quality of repairs?*"), stars("How reliable was your network?*"), stars("How well do we explain technical issues?*")],
    ["Plans and risks", num("Computers older than four years~"), money("Technology budget for next quarter~"), many("Topics for the meeting", ["Security risks", "New employees", "Office move", "Software costs", "Backup tests"]), long("Problems that keep coming back")],
    ["Contact details", office()],
  ], "Send review answers", ["Your answers have been received", "We will bring a plan for each topic to the meeting."]),
  desk("Data center visit access", "Approve data center visitors with ID, rack, time window and escort.", "Requests need 24 hours' notice. Every visitor must bring a government photo ID.", "request registration", "it operations", [
    ["Visitors", rows("People visiting", ["Full name", "Company", "ID type:choice:Passport;Driver's license;National ID", "Phone:phone"], "Add a visitor", { required: true, max: 6 })],
    ["The visit", date("Date of the visit*~"), time("Arrival time*~"), num("Hours on site*~"), text("Rack or cage number*~"), one("Purpose*", ["Install equipment", "Repair", "Audit or tour", "Remove equipment"]), one("Escort*", ["Required", "Visitor is already approved"]), text("Equipment going in or out")],
    ["Approver", fullName("Requested by"), email()],
  ], "Request visit access", ["Your request has been received", "Badges will be waiting at the front desk once the visit is approved."], { internal }),
  desk("Phone system quote", "Price a business phone system by users, headsets and numbers to keep.", "See an approximate monthly price now. We will confirm it after a short call.", "calculator quote", "sales it", [
    ["Your system", num("People who need a phone*", { min: 1, max: 1000, key: "users" }), pick("Plan*", { "Calls only": 14, "Calls, video and text": 22, "Call center": 45 }, "plan"), pick("Call menu*", { "None": 0, "Simple menu": 25, "Several menus and queues": 90 }, "menu"), num("Desk phones to rent", { min: 0, max: 1000, key: "desk" }), calc("Approximate monthly price", "total", "round({users} * {plan} + {menu} + ifempty({desk}, 0) * 6)")],
    ["Your numbers", num("Phone numbers to keep~"), text("Current phone provider~"), office()],
  ], "Request phone quote", ["Your estimate has been received", "We will confirm the price and a switch date within one business day."]),
  desk("Contractor account setup", "Open a contractor's account with sponsor, tools, end date and signed terms.", "The sponsor completes the first page, and the contractor signs the second.", "it-request terms", "it hr", [
    ["The contractor", terms("Rules for contractor accounts", ["The account is for one person and may not be shared.", "Company data stays in company tools.", "The account closes on the end date.", "Suspicious activity must be reported at once."]), text("Contractor's full name*~"), company("Contractor's company*~"), email2("Contractor's email*"), text("Internal sponsor*")],
    ["Access and signature", many("Tools needed*", ["Email", "Chat", "Shared files", "Code repository", "VPN"]), date("Start of access*~"), date("End of access*~"), sign("Contractor's signature")],
  ], "Set up the account", ["The account request has been received", "Sign-in details will be sent on the start date."], { internal, copy: true }),
  desk("Disaster recovery readiness", "Score how quickly a business could recover from an outage or attack.", "Answer for your most important system.", "scorecard quiz", "marketing it", [
    ["Backups", pick("When did you last test a restore?*", { "Within 6 months": 4, "Within a year": 2, "Never or not sure": 0 }), pick("Where are backups kept?*", { "In more than one location": 4, "In one other location": 2, "In the same building": 0 }), pick("How long would a full recovery take?*", { "Under 4 hours": 4, "Within a day": 2, "Not sure": 0 })],
    ["People", pick("Is there a written recovery plan?*", { "Yes, reviewed this year": 4, "Yes, out of date": 1, "No": 0 }), pick("Who can carry out the plan?*", { "Several people": 3, "One person": 1, "Nobody has been assigned": 0 }), text("System you could not work without*")],
    ["Contact details", office()],
  ], "See my readiness", ["Your readiness score is below", "We will email a short list of the gaps to close first."], { bands: [[14, "Well prepared", "Keep testing twice a year and after every large change."], [7, "Partly prepared", "The basics are there. A tested restore would close the largest gap."], [0, "At risk", "An outage today could last days. Begin with an offsite backup and a named owner."]] }),
];

export const WAVE6_HR: FormTemplate[] = [
  people("Remote work agreement", "Set out hours, equipment and data safety for remote work, with a signature.", "Please read the terms, then confirm your remote setup.", "terms request", "hr", [
    ["The agreement", terms("Terms for remote work", ["You are reachable during your agreed hours.", "Company equipment is returned when the agreement ends.", "Company data is kept off personal devices.", "Work injuries at home are reported the same day.", "Either side may review this agreement at any time."]), one("Work schedule*", ["Fully remote", "Hybrid", "Temporary"])],
    ["Your setup", text("Remote work address*"), text("Core working hours*~", { placeholder: "9 am to 3 pm" }), date("Start of the agreement*~"), many("Company equipment provided", ["Laptop", "Monitor", "Headset", "Chair"])],
    ["Signature", fullName("Employee's name"), email(), text("Manager's name*"), sign("Employee's signature")],
  ], "Sign the agreement", ["Your agreement has been received", "Your manager and HR will receive a signed copy."], { internal, copy: true }),
  people("Workplace accommodation request", "Request a workplace accommodation privately, with tasks and time needed.", "This request is confidential. You do not need to share a diagnosis here.", "request", "hr", [
    ["Your request", long("Change that would help you at work*"), many("Type of accommodation", ["Equipment", "Schedule", "Workspace", "Remote work", "Changed duties", "Leave"]), long("Parts of your job that are difficult now*")],
    ["Timing and support", one("How long will you need it?*", ["A few weeks", "A few months", "Permanently", "Not sure"]), date("Date you need it by"), one("Have you used this accommodation before?", ["Yes", "No"]), files("Supporting documents, if you wish to share them"), one("May HR speak with your manager?*", ["Yes", "Only about the arrangement", "Not yet"])],
    ["Your details", fullName(), email()],
  ], "Submit private request", ["Your request has been received", "An HR partner will contact you privately within three business days."], { internal }),
  people("Workplace concern report", "Give employees a safe way to report a concern, with or without their name.", "You may report without giving your name. Retaliation is not tolerated.", "report incident", "hr", [
    ["The concern", one("Type of concern*", ["Harassment", "Discrimination", "Safety", "Theft or fraud", "Conduct", "Something else"]), long("What happened?*"), date("Date it happened~"), text("Place or meeting~"), one("Is it still happening?*", ["Yes", "No", "Not sure"])],
    ["People and evidence", text("People involved"), text("Witnesses"), files("Messages, photos or documents"), one("Has it been reported before?", ["Yes", "No"])],
    ["Contact details", one("Would you like to give your name?*", ["Yes", "No, keep me anonymous"]), text("Name", { show: when("Would you like to give your name?", "is", "Yes") }), phone2("Phone or preferred number", { show: when("Would you like to give your name?", "is", "Yes") })],
  ], "Submit the report", ["Your report has been received", "HR reviews every report within two business days. If anyone is in danger, please call emergency services."], { internal }),
  people("Reference check by email", "Collect a former manager's ratings and view of a candidate.", "Thank you for your time. The candidate has agreed to this reference.", "evaluation questionnaire", "recruiting", [
    ["Working together", text("Candidate's name*~"), text("Your job title at the time*~"), one("Your relationship*", ["Direct manager", "Colleague", "Client", "They managed me"]), text("Dates you worked together*")],
    ["Ratings", stars("How would you rate the quality of their work?*"), stars("How would you rate their reliability?*"), stars("How would you rate their communication?*"), stars("How well did they handle pressure?*"), stars("How well did they work with others?*")],
    ["Final view", one("Would you hire them again?*", ["Yes", "Yes, in a different role", "No"]), long("Greatest strength*"), text("Advice for their next manager"), fullName("Your name"), email()],
  ], "Send reference", ["Thank you for your reference", "Your answers will be seen only by the hiring team."], { internal }),
  people("Interview panel scorecard", "Score a candidate skill by skill, with evidence and a hiring decision.", "Please complete this before speaking with the other interviewers.", "scorecard evaluation", "recruiting", [
    ["Skills", stars("How strong is their problem solving?*"), stars("How strong is their role knowledge?*"), stars("How clearly do they communicate?*"), stars("How well do they take feedback?*"), stars("How strong is their interest in the role?*")],
    ["Evidence and decision", long("Examples that support your ratings*"), text("Concerns to explore further"), one("Your decision*", ["Strong yes", "Yes", "No", "Strong no"]), text("Candidate's name and role*"), text("Interviewer's name*")],
  ], "Submit scorecard", ["Your scorecard has been submitted", "You can see the other scores once every interviewer has finished."], { internal }),
  people("Graduate program application", "Receive graduate applications with degree, locations and team preferences.", "Applications close on January 31. You may apply in your final year.", "job-application application", "recruiting", [
    ["Your studies", text("University*~"), text("Degree and subject*~"), date("Graduation date*~"), text("Grade or expected grade~"), files("CV and transcript*")],
    ["Your preferences", many("Locations you would accept*", ["New York", "Chicago", "Austin", "London", "Remote"]), rank("Rank the teams by interest", ["Finance", "Engineering", "Marketing", "Operations"]), long("Tell us about a project you are proud of*"), one("Do you need a work visa?*", ["Yes", "No"])],
    ["Contact details", fullName(), phone("Phone~"), email("Email")],
  ], "Submit application", ["Your application has been received", "We will write to every applicant by the end of February."], { seasons: [9, 10, 11, 1] }),
  people("Restaurant server application", "Take server applications by the shifts people can work and their experience.", "It takes two minutes. No CV is needed.", "job-application", "recruiting", [
    ["Shifts you can work", times("Shifts you can work each week*", WEEK, ["Lunch", "Dinner", "Late"])],
    ["Your experience", one("Serving experience*", ["None yet", "Under a year", "1 to 3 years", "Over 3 years"]), text("Last restaurant you worked at"), one("Food handler card*", ["Yes", "No, but I can get one"]), one("Are you old enough to serve alcohol?*", ["Yes", "No"]), date("Earliest start date*")],
    ["Contact details", call()],
  ], "Apply as a server", ["Your application has been received", "The manager will call you within three days, usually between lunch and dinner."], { also: ["food"] }),
  people("Truck driver application", "Screen driver applicants by license, endorsements, miles and record.", "Please have your license nearby.", "job-application", "recruiting operations", [
    ["License and experience", one("Commercial license class*", ["Class A", "Class B", "Class C"]), many("Endorsements", ["Hazardous materials", "Tanker", "Doubles and triples", "Passenger", "None"]), num("Years of driving experience*~"), num("Approximate miles driven~"), date("Driver certification expires on*")],
    ["Record and preferences", num("Accidents in the past three years*~"), num("Moving violations in the past three years*~"), one("Routes you prefer*", ["Local", "Regional", "Long distance"]), many("Trailers you have driven", ["Dry van", "Refrigerated", "Flatbed", "Tanker"]), files("Photo of your license")],
    ["Contact details", text("City and state*"), call()],
  ], "Apply to drive", ["Your application has been received", "A recruiter will call you within two business days."], { also: ["logistics"] }),
  people("Return from leave plan", "Plan a return from leave with phased hours, handover and support.", "We look forward to having you back. You can change these answers later.", "request questionnaire", "hr", [
    ["Your return", date("Return date*~"), one("Type of leave*~", ["Parental", "Medical", "Family care", "Study", "Other"]), one("Working hours at first*", ["Full time from day one", "Reduced hours for 2 weeks", "Reduced hours for 4 weeks", "I would like to discuss this"]), text("Days or hours you prefer")],
    ["Handover and support", text("Person covering your work"), many("Support that would help", ["Catch-up with my manager", "Updated training", "Quiet or private room", "Remote days", "Computer and access check"]), long("Projects you would like news about"), long("Anything you would like your team to know")],
    ["Your details", fullName(), email()],
  ], "Share my plan", ["Your plan has been received", "HR and your manager will confirm the arrangements within three business days."], { internal }),
  people("Internal job move request", "Let employees apply for another role inside the company.", "Your current manager is told only when you agree.", "application request", "hr recruiting", [
    ["The move", text("Role you are interested in*~"), text("Team or location*~"), long("What interests you about this role?*"), many("Skills you would bring*", ["Leadership", "Customer work", "Data", "Technical", "Writing", "Languages"])],
    ["Your current role", text("Current role and team*"), num("Months in your current role*~"), one("Have you told your manager?*~", ["Yes", "Not yet", "Please keep it private"]), text("Skills you would like to build"), files("Updated CV")],
    ["Your details", fullName(), email()],
  ], "Request the move", ["Your request has been received", "The talent team will contact you within five business days."], { internal }),
  people("Promotion self-review", "Guide employees through results, growth and the role they seek.", "Move each slider honestly, then support it with examples.", "evaluation questionnaire", "hr", [
    ["Your self-review", slider("Results against your goals*", 1, 10), slider("Leadership shown this year*", 1, 10), slider("Knowledge needed for the next role*", 1, 10), text("Role you are seeking*")],
    ["Evidence", long("Your most important result this year*"), long("A time you helped someone else succeed"), text("Skill you are still building*"), files("Supporting documents")],
    ["Your details", text("Manager's name*"), fullName(), email()],
  ], "Submit self-review", ["Your self-review has been submitted", "Your manager will meet you before the review panel."], { internal, kind: "sliders" }),
  people("Relocation support request", "Let new hires choose relocation support within a set budget.", "Choose the support you need. The total is taken from your relocation budget.", "order request", "hr finance", [
    ["Support", order("Relocation support*", { "Moving company": 3200, "Flights for the household": 900, "Temporary housing, one month": 2800, "Storage, one month": 250, "Home search help": 750, "Pet transport": 600 }, "Support total")],
    ["The move", text("Moving from*~"), text("Moving to*~"), date("Arrival date*~"), num("People moving*~"), text("School or job help for family members")],
    ["Your details", text("Role and start date*"), fullName(), email("Email")],
  ], "Request support", ["Your request has been received", "A relocation partner will contact you within two business days."], { internal }),
];

export const WAVE6_AGENCY: FormTemplate[] = [
  studio("Social media account handover", "Check that accounts, admins and brand rules are ready for a handover.", "Please never send passwords here. We will ask for access through each platform.", "checklist client-onboarding", "marketing success", [
    ["Handover items", matrix("Status of each item*", ["Admin access granted", "Two-step sign-in moved", "Brand rules shared", "Scheduled posts reviewed", "Ad accounts connected", "Past reports shared"], ["Done", "In progress", "Not applicable"]), many("Accounts included*", ["Instagram", "Facebook", "LinkedIn", "TikTok", "YouTube", "X"])],
    ["Working together", text("Person who approves posts*"), one("Time needed to approve a post*", ["Same day", "1 to 2 days", "Up to a week"]), long("Topics or words to avoid"), files("Brand rules and logos")],
    ["Contact details", office()],
  ], "Complete the handover", ["Your handover has been received", "We will confirm access to each account within two business days."]),
  studio("Influencer campaign brief", "Brief an influencer campaign by audience, creators, budget and rights.", "Slide to set the size of the campaign. We will suggest creators to match.", "brief", "marketing sales", [
    ["Size of the campaign", slider("Number of creators*", 1, 50), slider("Total budget*", 2000, 200000, { step: 1000, format: "money" }), slider("Posts from each creator*", 1, 10), date("Launch date*")],
    ["Audience and content", text("Audience you want to reach*"), many("Platforms*", ["Instagram", "TikTok", "YouTube", "Podcasts", "Newsletters"]), one("Use of the content*", ["Creator's page only", "Our pages for 3 months", "Paid ads"])],
    ["Contact details", text("Product being promoted*"), office()],
  ], "Send campaign brief", ["Your brief has been received", "We will send a list of creators and costs within three business days."]),
  studio("Logo feedback round", "Gather focused feedback on logo options before the next round.", "Please rate each option on its own before comparing them.", "evaluation feedback", "marketing", [
    ["The options", stars("How well does option A fit the brand?*"), stars("How well does option B fit the brand?*"), stars("How well does option C fit the brand?*"), one("Option to take forward*", ["Option A", "Option B", "Option C", "None yet"])],
    ["Changes", many("Parts to refine", ["Symbol", "Lettering", "Color", "Spacing", "Overall feeling"]), long("What works well, and what does not?*"), text("Person who makes the final decision*"), date("Feedback deadline"), me()],
  ], "Send logo feedback", ["Your feedback has been received", "The designer will send the next round within three business days."]),
  studio("Product launch brief", "Brief a launch team on the product, audience, date and proof.", "The more we know, the stronger the launch plan will be.", "brief", "marketing product", [
    ["The product", text("Product being launched*~", { placeholder: "A refillable hand soap" }), date("Launch day*~"), long("What problem does it solve?*"), text("Price or price range~"), url("Product page or prototype")],
    ["The audience", long("Who is it for?*"), many("Channels to use*", ["Email", "Social media", "Press", "Events", "Paid ads", "Partners"]), long("Proof that supports your claims", { placeholder: "Test results, reviews, awards" }), money("Launch budget~"), text("Main competitor~")],
    ["Contact details", office()],
  ], "Send launch brief", ["Your brief has been received", "We will reply within two business days with questions and a first plan."]),
  studio("Trade show booth design brief", "Brief a booth designer on size, screens, storage and shipping.", "Set the size and budget first, and we will design within them.", "brief quote", "marketing events", [
    ["Size and budget", slider("Booth width (feet)*", 8, 60, { step: 2 }), slider("Booth depth (feet)*", 8, 60, { step: 2 }), slider("Budget for design and build*", 2000, 150000, { step: 1000, format: "money" }), one("Open sides*", ["One", "Two", "Three", "Four"])],
    ["The booth", many("Features needed*", ["Screens", "Product shelves", "Meeting table", "Locked storage", "Demo counter", "Hanging sign"]), text("Show name and city*"), date("Booth must arrive by*"), one("Will you use it again?*", ["Yes, several shows", "Once"])],
    ["Contact details", office()],
  ], "Send booth brief", ["Your brief has been received", "A designer will send first sketches within five business days."]),
  studio("Email list audit", "Score the health of an email list by consent, age and open rate.", "Six answers show whether your list is ready for its next campaign.", "scorecard quiz", "marketing", [
    ["Your list", pick("How did people join your list?*", { "They signed up and confirmed": 4, "They signed up": 3, "Added after a purchase": 2, "The list was bought": 0 }), pick("When did you last send an email?*", { "Within a month": 4, "Within 6 months": 2, "Longer ago": 0 }), pick("What is your average open rate?*", { "Over 35%": 4, "20% to 35%": 3, "Under 20%": 1, "Not sure": 0 })],
    ["Your habits", pick("How often do you remove inactive people?*", { "Every few months": 3, "Once a year": 2, "Never": 0 }), pick("Is your sending domain verified?*", { "Yes": 3, "Not sure": 0, "No": 0 }), num("People on the list*")],
    ["Contact details", me()],
  ], "Score my list", ["Your list score is below", "We will email three steps that would raise it the most."], { bands: [[14, "A healthy list", "Your list is ready for regular campaigns."], [7, "Some cleaning needed", "Remove inactive people and verify your domain before the next large send."], [0, "High risk of the spam folder", "Send only to people who agreed, and rebuild the list with a sign-up form."]] }),
  studio("Landing page copy brief", "Brief a copywriter with one offer, one reader and one action.", "Finish the sentences. Short answers make the best briefs.", "brief", "marketing", [
    ["The message", text("Offer", { required: true, key: "offer", placeholder: "a free roof inspection" }), text("Reader", { required: true, key: "reader", placeholder: "homeowners after a storm" }), text("Objection", { required: true, key: "doubt", placeholder: "think it is a sales trick" }), text("Proof", { required: true, key: "proof", placeholder: "4,000 inspections since 2012" }), text("Action", { required: true, key: "act", placeholder: "book a visit" })],
    ["Your details", fullName(), email()],
  ], "Send copy brief", ["Your brief has been received", "A copywriter will send a first draft within three business days."], { say: ["We are offering {offer} to {reader}.", "They may hesitate because they {doubt}, but we can show {proof}.", "After reading, they should {act}.", "I'm {name}, at {email}."] }),
  studio("Client testimonial video consent", "Get signed permission to film and use a client's testimonial.", "Please read the terms. You may ask us any question before signing.", "release consent", "marketing", [
    ["Permission", terms("Terms of use", ["We may film, edit and publish your testimonial.", "You will see the final video before it is published.", "You receive no payment for its use.", "You may withdraw permission in writing, and we will remove the video within 30 days."]), many("Places the video may appear*", ["Website", "Social media", "Paid ads", "Events", "Sales presentations"]), one("Name to show*", ["Full name and company", "First name only", "No name"])],
    ["Signature", date("Filming date"), fullName(), company("Company~"), jobTitle("Job title~"), email(), sign("Signature")],
  ], "Sign the consent", ["Your consent has been received", "Thank you. We will send the video for your review before it is published."], { copy: true }),
  studio("Public relations story intake", "Shape a press story with the news, spokesperson and release date.", "Editors ask why this matters now. Your answers help us tell them.", "brief intake", "marketing", [
    ["The story", text("The news in one sentence*"), long("Why does it matter now?*"), many("Who should hear about it?*", ["National press", "Local press", "Trade magazines", "Podcasts", "Television"]), date("Preferred release date*~"), one("Can it be shared early with editors?*~", ["Yes", "No"])],
    ["People and materials", text("Spokesperson and role*"), one("Has the spokesperson given interviews before?", ["Yes", "No"]), files("Photos, data or press kit"), long("Questions you would rather not receive")],
    ["Contact details", office()],
  ], "Send story to PR", ["Your story has been received", "We will send a draft pitch within two business days."]),
  studio("Local search listing setup", "Collect hours, areas and categories for a business's search listings.", "Please write the name and address exactly as they appear on your sign.", "client-onboarding intake", "marketing success", [
    ["The business", text("Business name on the sign*"), address("Business address", { required: true }), phone2("Public phone number*~"), website("Website~"), text("Main category*~", { placeholder: "Family dentist" }), text("Areas you serve~")],
    ["Opening hours", table("Opening hours", ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"], ["Opens", "Closes"], { required: true }), many("Services to show*", ["Online booking", "Delivery", "Wheelchair access", "Free parking", "Emergency service"]), files("Photos of the outside, inside and team")],
    ["Contact details", me()],
  ], "Submit listing details", ["Your listing details have been received", "Listings usually appear within a week of verification."]),
  studio("Retainer scope change", "Agree on added work, hours and cost under a retainer, with a signature.", "Please review the change. The new scope begins after you sign.", "terms request", "success finance", [
    ["The change", terms("Terms of the scope change", ["This change adds to the current retainer and replaces nothing.", "Unused hours do not carry over unless stated below.", "The new monthly fee begins on the start date.", "Either side may end the added work with 30 days' notice."]), long("Work being added*"), num("Added hours each month*~"), money("Added monthly fee*~"), date("Start of the new scope*")],
    ["Approval", company("Client company*"), fullName("Approved by"), email(), sign("Client's signature")],
  ], "Approve the scope", ["The new scope has been approved", "A signed copy has been sent to both teams."], { copy: true }),
  studio("Campaign results review", "Review a campaign's results and split the next budget by channel.", "Your view of the results helps us plan the next campaign.", "evaluation feedback", "success marketing", [
    ["Results", slider("How well did the campaign meet its goals?*", 1, 10), slider("Quality of the leads*", 1, 10), points("Split the next budget across channels*", ["Search ads", "Social ads", "Email", "Content", "Events"])],
    ["Next campaign", one("Best channel this time*", ["Search ads", "Social ads", "Email", "Content", "Events"]), long("What should we do differently?"), one("Next budget*", ["Same as before", "Higher", "Lower"])],
    ["Contact details", office()],
  ], "Send results review", ["Your review has been received", "We will bring a plan for the next campaign to our meeting."]),
];

export const WAVE6_CONSULTING: FormTemplate[] = [
  advise("Leadership team offsite brief", "Shape a leadership offsite around its goal, tensions, days and place.", "Your answers are confidential and will not be shared with the team.", "brief", "founders operations", [
    ["The team today", slider("How aligned is the leadership team?*", 1, 10), slider("How openly does the team disagree?*", 1, 10), slider("People attending*", 3, 40), slider("Days available*", 1, 5, { unit: "days" })],
    ["The offsite", text("Decision the offsite must reach*"), long("Tensions the facilitator should know about"), one("Preferred place*", ["Our office", "Nearby hotel", "Retreat in nature", "Online"]), date("Preferred week")],
    ["Contact details", office()],
  ], "Send offsite brief", ["Your brief has been received", "A facilitator will call you within two business days to plan the agenda."]),
  advise("Cost reduction review", "Set savings targets and limits by spend area before a cost review.", "Slide to your best estimate. We will confirm the figures together.", "consultation intake", "finance operations", [
    ["Targets", slider("Yearly spend under review*", 100000, 50000000, { step: 100000, format: "money" }), slider("Savings you hope to find*", 1, 40, { unit: "%" }), slider("Months to reach the savings*", 1, 24, { unit: "months" })],
    ["Areas and limits", many("Areas to review*", ["Suppliers", "Software", "Travel", "Property", "Logistics", "Energy"]), long("Areas that must not change"), one("Spending data available*", ["Detailed", "Summary only", "Very little"])],
    ["Contact details", office()],
  ], "Request a cost review", ["Your request has been received", "We will reply within two business days with a proposed scope."]),
  advise("Employee engagement diagnosis", "Rate trust, workload and growth to find what weakens engagement.", "Please answer for the whole company, not only your own team.", "engagement evaluation", "hr operations", [
    ["Ratings", stars("How well do employees trust leadership?*"), stars("How manageable is the workload?*"), stars("How clear are opportunities to grow?*"), stars("How often is good work recognized?*")],
    ["Facts", num("Number of employees*~"), num("People who left in the past year*~"), text("Teams with the most departures"), many("Changes in the past year", ["New leadership", "Reorganization", "Layoffs", "Return to office", "Fast growth", "None"])],
    ["Contact details", office()],
  ], "Request a diagnosis", ["Your answers have been received", "We will send a first view of the causes within three business days."]),
  advise("Market entry assessment", "Assess a plan to enter a new country, with product, rivals and budget.", "Your answers shape the agenda for our first session.", "consultation intake", "sales founders", [
    ["The market", text("Country or region to enter*~", { placeholder: "Brazil" }), text("Product or service*~"), one("Stage of the plan*", ["Exploring", "Planning", "Committed", "Already selling there"]), text("Known competitors there"), date("Target launch date")],
    ["The plan", many("Topics to assess*", ["Demand", "Pricing", "Partners", "Regulation", "Hiring", "Logistics"]), money("Budget for the first year~"), one("Existing contacts in the country*", ["Customers", "Partners", "None"]), long("What would make you decide not to enter?")],
    ["Contact details", office()],
  ], "Request an assessment", ["Your request has been received", "A partner will contact you within two business days."]),
  advise("Warehouse layout review", "Prepare a warehouse review with size, order volume and bottlenecks.", "A floor plan and a few figures let us arrive prepared.", "intake consultation", "operations", [
    ["The warehouse", num("Floor area (square feet)*~"), num("Ceiling height under beams (feet)~"), num("Orders shipped each day*~"), num("Different products stored*~"), files("Floor plan or photos")],
    ["Problems to solve", many("Bottlenecks today*", ["Receiving", "Finding stock", "Picking", "Packing", "Loading", "Returns"]), long("Describe the worst hour of a normal day*"), one("Planned changes", ["New building", "New racks", "Automation", "None"]), text("Warehouse software in use")],
    ["Contact details", address("Warehouse address"), office()],
  ], "Request a layout review", ["Your request has been received", "An engineer will contact you within two business days to plan a site visit."], { also: ["logistics"] }),
  advise("Sales process audit", "Rate each stage of a sales process, from first reply to handover.", "Rate how things work today, not how they should work.", "evaluation scorecard", "sales operations", [
    ["Stages", stars("How quickly are new leads contacted?*"), stars("How well are leads qualified?*"), stars("How strong are your proposals?*"), stars("How consistent is follow-up?*"), stars("How smooth is the handover after a sale?*")],
    ["Figures and tools", num("Win rate (%)~", { min: 0, max: 100 }), num("Days from first call to signature~"), num("People selling*~"), text("CRM in use~"), text("Stage where most deals are lost*")],
    ["Contact details", office()],
  ], "Request a sales audit", ["Your answers have been received", "We will send three first findings within three business days."]),
  advise("Family business succession", "Open a succession conversation with owners, wishes, timing and concerns.", "Every family is different. Your answers stay between you and your adviser.", "consultation intake", "founders", [
    ["The business", text("Business and industry*"), one("Generation in charge today*", ["First", "Second", "Third or later"]), num("Family members who own shares*~"), num("Family members who work there*~"), one("Is there a written plan?*", ["Yes", "A draft", "No"])],
    ["The future", one("Preferred future*", ["Pass to family", "Sell to employees", "Sell to an outside buyer", "Undecided"]), one("Time until the change*", ["Within 2 years", "3 to 5 years", "Over 5 years"]), long("Your greatest concern about the change*"), one("Has the family discussed this openly?*", ["Yes", "A little", "Not yet"])],
    ["Contact details", call()],
  ], "Request a private meeting", ["Your request has been received", "A senior adviser will call you personally within two business days."]),
  advise("Change readiness check", "Score how ready an organization is for a large change.", "Answer for the change you are planning now.", "scorecard quiz", "operations hr", [
    ["Leaders", pick("How aligned are leaders on the reason for the change?*", { "Fully aligned": 4, "Mostly": 2, "Not aligned": 0 }), pick("How clearly has the change been explained?*", { "Everyone can explain it": 4, "Managers can": 2, "Only leaders can": 0 }), pick("How did the last large change go?*", { "Well": 3, "Mixed": 1, "Poorly": 0 })],
    ["Teams", pick("How heavy is the workload now?*", { "Manageable": 3, "Busy": 2, "Overloaded": 0 }), pick("How much training is planned?*", { "For everyone affected": 4, "For some teams": 2, "None": 0 }), text("The change you are planning*")],
    ["Contact details", office()],
  ], "Check our readiness", ["Your readiness score is below", "A consultant will send advice on the lowest-scoring area."], { bands: [[14, "Ready to begin", "Leaders and teams are prepared. Keep communication regular."], [7, "Ready with preparation", "Strengthen training or communication before the start date."], [0, "Not ready yet", "Starting now would risk strong resistance. Align leaders first."]] }),
  advise("Grant writing support request", "Request grant writing help with the funder, deadline, budget and program.", "Please send this at least four weeks before the deadline.", "request consultation", "operations", [
    ["The grant", text("Funder and grant name*"), url("Link to the guidelines"), date("Application deadline*~"), money("Amount requested*~"), files("Guidelines or past applications")],
    ["The program", long("Program the grant would fund*"), text("People who would benefit*"), one("Past grants received*", ["None", "1 to 3", "More than 3"]), many("Documents you have ready", ["Budget", "Outcomes data", "Letters of support", "Proof of tax status"])],
    ["Contact details", text("Organization*"), me()],
  ], "Request grant support", ["Your request has been received", "We will confirm whether we can meet the deadline within one business day."], { also: ["nonprofit"] }),
  advise("Steering committee update", "Report status, risks and decisions to a steering committee each month.", "Keep each entry to one line. Details can wait for the meeting.", "report", "operations", [
    ["Status", text("Project*~"), date("Period ending*~"), one("Overall status*", ["On track", "At risk", "Off track"]), rows("Risks and decisions", ["Topic", "Type:choice:Risk;Decision;Issue", "Owner", "Due:date"], "Add a line", { required: true, max: 12 })],
    ["Next steps", long("Progress since the last update*"), long("Next steps*"), money("Budget spent so far~"), num("Percent complete~", { min: 0, max: 100 }), text("Prepared by*")],
  ], "Send the update", ["The update has been submitted", "Committee members will receive it before the meeting."], { internal }),
  advise("Stakeholder interview guide", "Prepare stakeholder interviews with goals, worries and one wished-for change.", "Your answers help us use our time together well. They will not be quoted by name.", "questionnaire", "operations", [
    ["Your role", text("Your role in the project*"), long("What would success look like for you?*"), long("What worries you most about this project?*")],
    ["Working together", text("One change you would make first*"), text("People we should also speak with"), long("What has been tried before?"), one("How often would you like updates?*", ["Weekly", "Twice a month", "Monthly"]), one("Preferred interview format", ["Video call", "In person", "In writing"])],
    ["Contact details", fullName(), email()],
  ], "Send interview answers", ["Your answers have been received", "We will be in touch to arrange the interview."]),
  advise("Project closeout review", "Close a project with ratings, lessons and a referral question.", "Thank you for working with us. Please tell us how it went.", "csat testimonial", "success", [
    ["The project", stars("How well did we meet the goals?*"), stars("How would you rate the quality of our advice?*"), stars("How would you rate our communication?*"), nps("How likely are you to recommend us?*")],
    ["Lessons", long("What should we do differently next time?"), long("Result you value most"), one("May we use your words as a testimonial?*", ["Yes", "Yes, without my name", "No"]), text("Someone who may need our help"), office()],
  ], "Submit closeout review", ["Thank you for your review", "The project lead will read it with the whole team."]),
];
