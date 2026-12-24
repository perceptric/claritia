// Wave 6 (docs/specific-forms.md). Schools, faith, charities, families, sports, pets and city halls: one form for each
// very specific job.
import type { FormTemplate } from "../types.ts";
import { address, agree, call, callOnly, date, drop, email, files, fullName, jobs, long, many, matrix, me, money, num, one, order, phone, phone2, photo, pick, range, rank, rows, sign, slider, stars, table, terms, text, time, times, url, WEEK, when, yesno } from "./jobKit.ts";

const learn = jobs("education");
const church = jobs("faith");
const give = jobs("nonprofit");
const home = jobs("personal");
const play = jobs("sports");
const pet = jobs("pets");
const city = jobs("government");
const internal = true as const;

export const WAVE6_EDUCATION: FormTemplate[] = [
  learn("Parent-teacher conference times", "Let parents offer times for a conference and the topics to cover.", "Choose the times that suit your family. Each meeting lasts 20 minutes.", "appointment", "teachers", [
    ["Conference times", times("Times when you are available*", ["Tue", "Wed", "Thu"], ["3 pm", "4 pm", "5 pm", "6 pm"]), one("How would you like to meet?*", ["At school", "By video", "By phone"])],
    ["Topics", text("Student's name*~"), text("Teacher's name*~"), many("Topics to discuss*", ["Reading", "Math", "Friendships", "Homework", "Behavior", "Special support"]), text("Questions for the teacher"), text("Interpreter needed, and language")],
    ["Contact details", fullName("Parent or guardian"), email("Email")],
  ], "Request a conference", ["Your request has been received", "The teacher will confirm your time by email."], { subs: "schools" }),
  learn("Private school admission inquiry", "Welcome families with a child's grade, start year, interests and tour date.", "Thank you for your interest. We would like to learn about your child.", "enrollment contact", "marketing teachers", [
    ["Your child", text("Child's name*~"), date("Child's birth date*~"), drop("Grade applying for*~", ["Pre-K", "Kindergarten", "Grades 1 to 5", "Grades 6 to 8", "Grades 9 to 12"]), text("Start year*~", { placeholder: "Fall 2027" }), text("Current school"), many("Interests", ["Sports", "Arts", "Music", "Science", "Languages", "Theater"])],
    ["Your visit", one("Would you like a tour?*", ["Yes, in person", "Yes, online", "Not yet"]), date("Preferred date for the tour", { show: when("Would you like a tour?", "not", "Not yet") }), one("Do you plan to apply for financial aid?", ["Yes", "No", "Not sure"]), long("What are you looking for in a school?")],
    ["Contact details", call()],
  ], "Send my inquiry", ["Your inquiry has been received", "Our admissions team will write to you within two business days."], { subs: "schools" }),
  learn("College essay review request", "Review a college essay with its prompt, word limit, deadline and draft.", "We comment on your writing and keep your voice. We never write the essay for you.", "request", "teachers", [
    ["The essay", long("Essay prompt*"), num("Word limit*~"), text("College or application*~"), date("Submission deadline*"), files("Your draft*")],
    ["Feedback you want", many("Feedback you would like*", ["Structure", "Opening", "Grammar", "Tone", "Shortening", "Overall impression"]), text("Part you are least sure about"), one("How many reviews would you like?", ["One review", "Two reviews", "Until the deadline"]), one("Who else has read it?", ["Nobody", "A teacher", "A parent", "A friend"])],
    ["Contact details", fullName("Student's name"), email("Email")],
  ], "Submit my essay", ["Your essay has been received", "Comments will arrive within three business days."], { subs: "tutoring", seasons: [8, 9, 10, 11, 12] }),
  learn("Reading level check-in", "Place a child's reading level from habits, confidence and trouble spots.", "Answer for a usual week. There is no wrong answer.", "quiz evaluation", "teachers", [
    ["Reading habits", pick("How often does your child read for pleasure?*", { "Most days": 4, "Once or twice a week": 2, "Rarely": 0 }), pick("How does your child handle a new word?*", { "Sounds it out": 4, "Guesses from the picture": 2, "Stops and waits": 0 }), pick("How long can your child read alone?*", { "Over 20 minutes": 4, "10 to 20 minutes": 3, "Under 10 minutes": 1 })],
    ["Understanding", pick("How well can your child retell a story?*", { "With details": 4, "The main idea": 2, "With difficulty": 0 }), many("Books your child enjoys", ["Animals", "Adventure", "Facts", "Comics", "Funny stories"]), num("Child's age*~", { min: 3, max: 18 }), text("Child's first name*~")],
    ["Contact details", me()],
  ], "See the reading level", ["The result is below", "A tutor will email three books at the right level."], { subs: "tutoring", bands: [[13, "Confident reader", "Ready for longer chapter books and new kinds of stories."], [7, "Growing reader", "Short chapters and reading aloud together will build speed."], [0, "Early reader", "Picture books, sound games and ten minutes a day will help most."]] }),
  learn("English class placement", "Place adult learners by speaking, reading and listening comfort.", "Move the sliders to show how comfortable you feel in English today.", "enrollment questionnaire", "teachers", [
    ["Your English today", slider("How comfortable are you speaking?*", 1, 10), slider("How comfortable are you reading?*", 1, 10), slider("How comfortable are you writing?*", 1, 10), slider("How well do you understand a phone call?*", 1, 10)],
    ["Your class", text("First language*"), one("Main goal*", ["Work", "Daily life", "Exams", "Citizenship"]), many("Days that suit you*", ["Mon", "Tue", "Wed", "Thu", "Sat"]), one("Class time*", ["Morning", "Afternoon", "Evening"])],
    ["Contact details", me()],
  ], "Find my class", ["Your answers have been received", "We will suggest a class and invite you to a short conversation."], { subs: "tutoring" }),
  learn("Driving school enrollment", "Enroll learner drivers with a lesson package, pickup place and consent.", "Lessons begin once we have checked the learner's permit.", "enrollment order", "operations teachers", [
    ["Your package", order("Lessons*", { "Single lesson, 90 minutes": 85, "Six lessons": 470, "Ten lessons": 750, "Classroom course": 120, "Car for the road test": 95 }, "Package total")],
    ["The learner", text("State that issued the permit*~"), date("Permit issue date*~"), one("Driving experience*", ["None", "A few hours", "Over 20 hours"]), text("Pickup place for lessons*"), many("Days that suit lessons", WEEK)],
    ["Contact details", fullName("Learner's name"), date("Learner's date of birth*"), agree("A parent or guardian agrees to these lessons if the learner is under 18"), call().slice(1)],
  ], "Enroll in lessons", ["Your enrollment has been received", "An instructor will call to schedule the first lesson."]),
  learn("Infant daily care sheet", "Share an infant's feeds, naps, diapers and mood with parents each day.", "Complete one sheet for each infant before pickup.", "report tracking", "teachers care", [
    ["Today's care", rows("Feeds, naps and changes", ["Time", "Type:choice:Bottle;Food;Nap;Diaper", "Details"], "Add an entry", { required: true, max: 20 }), one("Mood today*", ["Happy", "Calm", "Fussy", "Tired"])],
    ["Notes for the family", many("Items to bring tomorrow", ["Diapers", "Wipes", "Formula", "Spare clothes", "Cream", "Nothing"]), text("New skill or happy moment"), text("Health note, if any"), text("Infant's name*~"), date("Care date*~"), text("Caregiver*")],
  ], "Send to the family", ["The daily sheet has been sent", "The family will see it before pickup."], { internal, subs: "childcare" }),
  learn("Summer reading challenge log", "Log books, minutes and favorites during a summer reading challenge.", "Every minute counts, and being read to counts too.", "tracking", "teachers volunteers", [
    ["Books read", rows("Books finished", ["Title", "Author", "Minutes:number", "Rating:choice:Loved it;Liked it;Not for me"], "Add a book", { required: true, max: 30 }), text("Favorite character")],
    ["The reader", text("Reader's first name*~"), num("Reader's age*~"), one("Reward you would choose*", ["A free book", "Bookstore card", "Sticker set", "Lunch with the librarian"]), email("Parent's email")],
  ], "Save my reading", ["Your reading has been saved", "Your progress will appear on the challenge wall this week."], { seasons: [5, 6, 7, 8] }),
  learn("Student club proposal", "Receive club proposals with aim, adviser, members, meetings and budget.", "A club needs one adviser and at least six members.", "application", "teachers", [
    ["The club", text("Name of the club*~"), one("Type of club*~", ["Academic", "Arts", "Service", "Sports", "Culture"]), long("Purpose of the club*"), long("Three activities for this year*"), one("Meeting day*~", ["Mon", "Tue", "Wed", "Thu", "Fri"]), text("Meeting room~")],
    ["People and budget", text("Teacher adviser*~"), num("Students ready to join*~"), money("Budget requested~"), text("Use of the budget"), one("Is a similar club already running?*", ["No", "Yes", "Not sure"])],
    ["Student contact", fullName("Proposed by"), email("School email")],
  ], "Propose the club", ["Your proposal has been received", "The activities office will reply within two weeks."], { subs: "schools", internal }),
  learn("Transcript request", "Release a transcript with years attended, destination and signed consent.", "Federal law requires your signature before we may release your record.", "release request", "operations", [
    ["Consent", terms("By signing, you agree that", ["We may release your transcript to the recipient you name.", "This consent covers this request only.", "Unpaid balances may delay the release.", "Official copies are sent directly to the recipient."]), text("Student ID, if known~"), text("Years attended*~", { placeholder: "2019 to 2023" }), text("Name used while enrolled*")],
    ["Delivery", text("Recipient and address or email*"), one("Copy type*", ["Official", "Unofficial"]), one("Send it*", ["Now", "After final grades", "After my degree is recorded"]), date("Recipient's deadline")],
    ["Signature", date("Date of birth*"), me(), sign("Student's signature")],
  ], "Release my transcript", ["Your request has been received", "Most transcripts are sent within three business days."], { copy: true }),
  learn("Coding bootcamp readiness check", "Show applicants how ready they are for a coding bootcamp.", "Six quick questions. Beginners are welcome.", "quiz eligibility", "marketing teachers", [
    ["Experience and time", pick("How much coding have you done?*", { "I have built small projects": 4, "I have finished a tutorial": 3, "None yet": 1 }), pick("How many hours can you study each week?*", { "Over 30": 4, "15 to 30": 3, "Under 15": 0 }), pick("How do you react when something does not work?*", { "I search and try again": 4, "I ask for help": 3, "I tend to stop": 0 })],
    ["Practical details", pick("What computer do you have?*", { "A laptop under four years old": 3, "An older laptop": 1, "None": 0 }), one("Goal after the bootcamp*", ["First job in software", "Better pay in my current job", "My own product"]), one("Plan for paying the tuition*", ["Savings", "Employer", "Loan or installments", "Scholarship"])],
    ["Contact details", me()],
  ], "Check my readiness", ["Your readiness score is below", "We will email a free study plan that matches your result."], { subs: "online-courses", bands: [[11, "Ready to apply", "Your time and habits fit the full program."], [6, "Nearly ready", "Two or three weeks of our free course will prepare you."], [0, "Start with the basics", "Begin with a part-time course and apply next term."]] }),
  learn("Bus route change request", "Change a student's bus stop with dates, addresses and approved adults.", "Changes take up to three school days.", "request", "operations", [
    ["The change", text("Student's name and grade*"), text("Current route and stop*~"), text("New stop or address*~"), date("Start of the change*~"), one("Length of the change*~", ["Permanent", "Until a set date"]), one("Applies to*", ["Morning", "Afternoon", "Both"])],
    ["Safety", text("Adults allowed to meet the bus*"), one("May the student walk home alone?*", ["Yes", "No"]), text("Medical or mobility needs"), text("Reason for the request")],
    ["Contact details", call()],
  ], "Request a new stop", ["Your request has been received", "The transport office will confirm the route and time by email."], { subs: "schools" }),
];

export const WAVE6_FAITH: FormTemplate[] = [
  church("First-time visitor card", "Welcome first-time visitors and learn their questions and next step.", "We are glad you came. Please share as much or as little as you like.", "contact", "volunteers", [
    ["Your visit", one("How did you hear about us?*", ["A friend", "Online", "I live nearby", "An event"]), one("What would help you most?*", ["Meeting people", "Learning about the faith", "Activities for children", "I am just visiting"]), many("Ages of children with you", ["Under 3", "3 to 5", "6 to 11", "12 to 18", "None"]), one("Would you like someone to contact you?*", ["Yes, by phone", "Yes, by email", "Not now"])],
    ["Your details", long("Prayer request or question"), fullName(), email("Email", { required: false }), phone()],
  ], "Share my card", ["Thank you for visiting", "We hope to see you again on Sunday."], { kind: "tap" }),
  church("Vacation Bible school registration", "Register children with age, allergies, pickup adults and shirt size.", "The week runs from 9 am to 12 pm, and every child is welcome.", "registration", "volunteers care", [
    ["Your child", text("Child's full name*"), date("Child's date of birth*~"), drop("Shirt size*~", ["Youth small", "Youth medium", "Youth large", "Adult small"]), text("Friend to place in the same group"), text("Allergies and medical needs*", { placeholder: "Write none if there are none" })],
    ["Pickup and photos", text("Adults allowed to collect your child*"), one("Days attending*", ["All five days", "Some days"]), one("May we take photos of your child?*", ["Yes", "No"]), text("Home church, if any"), one("Could you help for a day?", ["Yes", "Not this year"])],
    ["Parent or guardian", call(), text("Emergency contact and phone*")],
  ], "Register my child", ["Your child is registered", "We will email the schedule and drop-off map one week before."], { seasons: [4, 5, 6] }),
  church("Small group finder", "Match people with a small group by stage of life, evening and interest.", "Answer five questions and we will suggest where to begin.", "product-finder quiz", "volunteers", [
    ["About you", pick("How would you describe your stage of life?*", { "Student or young adult": 1, "Parent of young children": 3, "Parent of teenagers": 4, "Retired": 6 }), pick("How large a group do you enjoy?*", { "Up to 6 people": 1, "7 to 12 people": 2, "Over 12 people": 4 }), pick("What would you like most?*", { "Friendship": 1, "Bible study": 3, "Serving others": 5 })],
    ["Practical details", many("Evenings you are free*", ["Mon", "Tue", "Wed", "Thu", "Sun"]), text("Part of town where you live*"), one("Is childcare needed?*", ["Yes", "No"]), text("Topic you would enjoy")],
    ["Your details", me()],
  ], "Find my group", ["Your suggestion is below", "A group leader will contact you this week."], { bands: [[11, "A service group", "You may enjoy groups that meet to help neighbors and share a meal."], [6, "A family study group", "Weekly study with other families, and childcare in the next room."], [0, "A dinner group", "A small table, a shared meal and time to know one another."]] }),
  church("Hospital visit request", "Ask a pastor to visit someone in hospital, with wishes and family contact.", "Please ask the patient or family for permission first.", "request", "care volunteers", [
    ["The person", text("Name of the person in hospital*~"), text("Hospital and room*~"), one("Visit wanted*", ["Today if possible", "This week", "Before surgery"]), date("Date of surgery", { show: when("Visit wanted", "is", "Before surgery") }), one("Have they agreed to a visit?*", ["Yes", "The family has", "Please ask them"])],
    ["Wishes", many("Requests for the visit", ["Prayer", "Communion", "Anointing", "Scripture reading", "Quiet company"]), text("Things we should know before visiting"), text("Family contact and phone*")],
    ["Your details", text("Your relationship to them~"), callOnly()],
  ], "Request a visit", ["Your request has been received", "A pastor will call you today. For an emergency at night, please call the church office line."]),
  church("Meals for a new family", "Organize meals for a new baby by date, family size and allergies.", "Thank you for caring for this family. Choose the times you can bring a meal.", "volunteer", "volunteers care", [
    ["Drop-off times", times("Meals you can bring*", WEEK, ["Lunch", "Dinner"]), date("First week you can help*")],
    ["The meal", one("Kind of help*", ["Home-cooked meal", "Restaurant gift card", "Groceries"]), text("Dish you plan to bring"), one("Have you read the family's allergy note?*", ["Yes", "Please send it to me"]), one("Dishes", ["Disposable", "Please return them"])],
    ["Your details", callOnly(), email("Email", { required: false })],
  ], "Sign up to help", ["Thank you for your kindness", "We will send the family's address and preferred drop-off time."]),
  church("Choir and music sign-up", "Welcome singers and musicians by voice, instrument and rehearsal nights.", "All voices are welcome. Rehearsals are held on Thursday evenings.", "signup volunteer", "volunteers", [
    ["Your music", one("Voice or instrument*", ["Soprano", "Alto", "Tenor", "Bass", "Instrument", "Not sure"]), one("Experience*", ["New to music", "Some choir or band", "Many years"]), one("Can you read music?*", ["Yes", "A little", "No"]), many("Rehearsals you can attend*", ["Thursday evening", "Sunday before service", "Holiday rehearsals"]), one("Would you sing a solo?", ["Yes", "Maybe later", "No"])],
    ["Your details", text("Instruments you play"), me()],
  ], "Join the music team", ["Welcome to the music team", "Our director will contact you before the next rehearsal."], { kind: "tap" }),
  church("Premarital counseling intake", "Prepare a couple for premarital sessions with topics, date and times.", "Congratulations. Each couple meets with a pastor for five sessions.", "intake", "care", [
    ["The couple", text("First partner's name*~"), text("Second partner's name*~"), date("Wedding day*~"), text("Place of the wedding*~"), one("How long have you been together?*", ["Under a year", "1 to 3 years", "Over 3 years"])],
    ["Sessions", many("Topics you would like to cover*", ["Communication", "Money", "Faith", "Children", "Families", "Roles at home"]), one("Has either of you been married before?*", ["No", "Yes"]), one("Time that suits you both*", ["Weekday daytime", "Weekday evening", "Saturday"]), long("Questions or concerns to share privately")],
    ["Contact details", me(), phone("Phone~")],
  ], "Begin our sessions", ["Your details have been received", "The pastor will write within three business days with dates for the first session."]),
  church("Hall rental for a private event", "Rent the church hall with hours, kitchen use, deposit and signed rules.", "Please read the hall rules before you reserve.", "rental terms", "operations", [
    ["Hall rules", terms("Rules for using the hall", ["The hall is left clean, with chairs stacked and trash removed.", "Alcohol and smoking are not allowed.", "Music ends by 10 pm.", "The deposit is returned within ten days if there is no damage."]), text("Type of private event*~"), num("Number of people*~")],
    ["The booking", date("Date of the event*~"), time("Start, with setup*~"), time("End, with cleaning*~"), many("Rooms and equipment*", ["Main hall", "Kitchen", "Tables and chairs", "Sound system", "Projector"])],
    ["Signature", call(), sign("Signature of the person responsible")],
  ], "Request the hall", ["Your request has been received", "We will confirm the date and deposit within two business days."], { copy: true }),
  church("Ramadan iftar volunteer sign-up", "Schedule iftar volunteers by evening, task, food safety and team.", "Ramadan Mubarak. Please choose the evenings and tasks that suit you.", "volunteer", "volunteers events", [
    ["Evenings and shifts", times("Evenings you can help*", ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"], ["Setup", "Serving", "Cleaning"]), date("First evening you can come*")],
    ["Your task", many("Tasks you would enjoy*", ["Cooking", "Serving food", "Welcoming guests", "Children's area", "Parking", "Driving meals"]), one("Food safety card*", ["Yes", "No", "I would like training"]), one("Preferred team*", ["Women's team", "Men's team", "Either"]), num("People coming with you")],
    ["Your details", callOnly(), email("Email", { required: false })],
  ], "Volunteer for iftar", ["Thank you for volunteering", "The team leader will send your schedule by text message."], { seasons: [1, 2, 3] }),
  church("Hebrew school enrollment", "Enroll children in Hebrew school with level, goals, days and membership.", "Classes welcome children of every background and level.", "enrollment", "teachers", [
    ["The student", text("Student's English name*~"), text("Student's Hebrew name~"), date("Student's date of birth*~"), text("School and grade*~"), one("Hebrew reading*", ["New to Hebrew", "Knows some letters", "Reads slowly", "Reads fluently"])],
    ["The program", many("Goals*", ["Reading", "Prayer", "Bar or bat mitzvah", "Holidays and culture", "Conversation"]), one("Class day*", ["Sunday morning", "Tuesday afternoon", "Both"]), one("Synagogue membership*", ["Member", "Not a member", "I would like to join"]), text("Learning needs or allergies")],
    ["Parent or guardian", call()],
  ], "Enroll my child", ["Your enrollment has been received", "The education director will call to welcome your family."], { seasons: [6, 7, 8] }),
  church("Temple festival participation", "Organize festival roles, offerings, times and group size at a temple.", "Everyone is welcome to take part. Choose how you would like to join.", "event-registration volunteer", "volunteers events", [
    ["Taking part", one("How would you like to take part?*", ["Attend", "Volunteer", "Perform", "Sponsor an offering"]), one("Time of the festival*", ["Morning ceremony", "Afternoon program", "Evening lights", "All day"]), many("Offerings you would bring", ["Flowers", "Fruit", "Sweets", "Lamps", "Donation"]), one("People in your group*", ["Just me", "2 to 4", "5 to 10", "Over 10"])],
    ["Your details", text("Performance or special role"), text("Accessibility needs"), me()],
  ], "Join the festival", ["Thank you for joining us", "We will email the program, parking map and dress guidance."]),
  church("Camp scholarship request", "Consider camp scholarships with the camper, cost and amount possible.", "No child should miss camp because of cost. Requests are private.", "application grant", "volunteers", [
    ["The camper", text("Camper's name*~"), num("Camper's age*~"), text("Camp and week*~"), money("Camp fee*~"), one("Has the camper been to camp before?", ["Yes", "No"])],
    ["The request", money("Amount your family can pay*~"), one("Other support*~", ["None", "Applied for", "Received"]), long("Reason for the request*"), long("Message from the camper", { help: "Optional. What are you looking forward to?" })],
    ["Parent or guardian", call()],
  ], "Request a scholarship", ["Your request has been received", "The youth pastor will reply privately within one week."], { seasons: [3, 4, 5] }),
];

export const WAVE6_NONPROFIT: FormTemplate[] = [
  give("Animal rescue transport volunteer", "Recruit rescue drivers by route, vehicle, crates and free days.", "Each trip brings an animal closer to a home. Most drivers cover one to two hours.", "volunteer", "volunteers", [
    ["Days you can drive", times("Times you can drive*", ["Fri", "Sat", "Sun"], ["Morning", "Afternoon", "Evening"]), num("Farthest distance one way (miles)*~"), one("Could an animal stay overnight?*~", ["Yes", "No"])],
    ["Vehicle and animals", text("Vehicle type*"), many("Crates you have", ["Small", "Medium", "Large", "Extra large", "None"]), many("Animals you can carry*", ["Dogs", "Cats", "Rabbits", "Birds"]), text("Pets at home, and their vaccines")],
    ["Contact details", text("Home city and state*"), call()],
  ], "Volunteer to drive", ["Thank you for volunteering", "A coordinator will call to welcome you and explain the first trip."], { also: ["pets"] }),
  give("Hospital visitor volunteer", "Screen hospital visitors by health checks, language and training dates.", "A friendly visit can change someone's day. Volunteers commit to two hours a week.", "volunteer application", "volunteers care", [
    ["About you", many("Languages you speak well*", ["English", "Spanish", "Mandarin", "Arabic", "French", "Other"]), many("Days you are free*", WEEK), long("What draws you to this role?*"), one("Experience with patients*", ["None", "As a family member", "As a volunteer", "As a professional"])],
    ["Health and training", one("Are your vaccines up to date?*", ["Yes", "No", "Not sure"]), one("Flu vaccine this season*", ["Yes", "Not yet"]), one("Training date*", ["First Saturday", "Third Tuesday evening", "Online"]), agree("I agree to a background check and a tuberculosis test")],
    ["Contact details", date("Date of birth*"), call(), text("Name and phone of a reference*")],
  ], "Apply to visit", ["Your application has been received", "The volunteer office will contact you within one week."]),
  give("Holiday gift family sign-up", "Collect children's ages, sizes and wishes for a holiday gift program.", "Gifts arrive wrapped. Your family's name is never shared with donors.", "registration request", "volunteers", [
    ["The children", rows("Children in your home", ["First name", "Age:number", "Clothing size", "Shoe size", "Wish"], "Add a child", { required: true, max: 10 })],
    ["Delivery", one("Delivery or pickup*", ["Home delivery", "Pickup at our center"]), many("Other help that would be useful", ["Food box", "Winter coats", "Blankets", "Diapers"]), text("Language spoken at home~"), one("Have you joined before?~", ["Yes", "No"])],
    ["Parent or guardian", address("Home address"), callOnly()],
  ], "Sign up our family", ["Your family is signed up", "We will call in early December to arrange delivery."], { seasons: [10, 11] }),
  give("Emergency rent help request", "Help families behind on rent with the amount, notice and documents.", "Your answers are private. A caseworker replies within two business days.", "application request", "care operations", [
    ["Your rent", money("Amount of rent owed*~"), money("Monthly rent*~"), one("Have you received a notice from your landlord?*", ["Yes", "No", "Not sure"]), date("Date on the notice", { show: when("Have you received a notice from your landlord?", "is", "Yes") }), one("What caused the late rent?*", ["Loss of work", "Fewer hours", "Medical bills", "Family change", "Other"])],
    ["Your household", num("People living in your home*~"), num("Children under 18~"), money("Household income last month*~"), files("Lease, notice and proof of income"), text("Landlord's name and phone*")],
    ["Contact details", one("Language you prefer", ["English", "Spanish", "Another language"]), callOnly(), email("Email", { required: false })],
  ], "Request rent help", ["Your request has been received", "If you must leave your home within three days, please call our emergency line today."]),
  give("In memory of donation", "Take memorial gifts with an amount, a message and a family to notify.", "Your gift honors a life and carries their kindness forward.", "donation", "marketing", [
    ["Your gift", order("Gift in their memory*", { "Memorial gift of $25": 25, "Memorial gift of $50": 50, "Memorial gift of $100": 100, "Engraved garden stone": 250, "Memorial bench": 1500 }, "Gift total")],
    ["The person remembered", text("Name of the person remembered*"), text("Family member to notify~"), text("Their address or email~"), long("Message for the family"), one("Should we mention the amount to the family?*", ["No", "Yes"])],
    ["Donor details", fullName("Donor's name"), email("Email"), yesno("Would you like to give without your name?")],
  ], "Make a memorial gift", ["Thank you for your gift", "We will email a payment link and send a card to the family once it is complete."]),
  give("Employer match details", "Track matching gifts with the donor's employer, amount and company form.", "Many employers match donations, which can double your gift at no cost to you.", "donation request", "finance marketing", [
    ["Your gift", date("Date of your donation*~"), money("Donation amount*~"), one("Method of your gift*", ["Card", "Check", "Bank transfer", "Payroll"]), text("Name on the donation receipt")],
    ["Your employer", text("Employer's full name*"), one("Employment status*", ["Employee", "Retired from there", "Spouse is employed there"]), one("Has the match been requested?*", ["Yes, online", "No, I need help", "There is a paper form"]), files("Matching gift form"), text("Match confirmation number")],
    ["Contact details", me()],
  ], "Request the match", ["Thank you for doubling your gift", "We will confirm the donation with your employer within ten business days."], { tags: ["request"] }),
  give("Peer fundraiser page setup", "Help supporters start a fundraising page with a goal, reason and team.", "Complete the sentences. We will build the page and send you the link.", "signup", "marketing volunteers", [
    ["Your page", money("Goal", { required: true, key: "goal", placeholder: "1,000" }), text("Cause", { required: true, key: "cause", placeholder: "clean water for schools" }), text("Reason", { required: true, key: "why", placeholder: "my daughter's school had none" }), text("Activity", { required: true, key: "act", placeholder: "running a half marathon" }), date("End date", { required: true, key: "ends" })],
    ["Your details", text("Team name", { key: "team", placeholder: "the Riverside Runners" }), fullName(), email("Email")],
  ], "Create my page", ["Your page is being prepared", "We will email the link within one business day."], { say: ["I want to raise ${goal} for {cause} by {ends}.", "This matters to me because {why}.", "I am {act} with {team}.", "I'm {name}. Please send my page to {email}."] }),
  give("Board member application", "Review board candidates by skills, committees, time and conflicts.", "Board members serve three years and meet six times a year.", "application", "founders volunteers", [
    ["Your experience", long("What draws you to our mission?*"), many("Skills you would bring*", ["Finance", "Law", "Fundraising", "Marketing", "Human resources", "Community ties"]), text("Current role and employer*"), text("Boards you have served on"), files("CV or profile")],
    ["Service", many("Committees of interest*", ["Finance", "Governance", "Fundraising", "Programs"]), num("Hours you can give each month*~"), one("Can you attend meetings in person?*", ["Yes", "Sometimes", "Online only"]), long("Possible conflicts of interest*", { help: "Write none if there are none." }), text("Two references with phone or email*")],
    ["Contact details", me()],
  ], "Apply to the board", ["Your application has been received", "The governance committee meets monthly and replies to every candidate."]),
  give("Mentor and mentee matching", "Pair mentors with young people by interests, goals and free time.", "Move the sliders to describe the match that would suit you.", "volunteer questionnaire", "volunteers", [
    ["Your match", one("Your role*", ["I would like to mentor", "I would like a mentor"]), slider("Hours you can meet each month*", 1, 12, { unit: "hours" }), slider("How outgoing are you?*", 1, 10), slider("Miles you can travel*", 1, 50, { unit: "miles" })],
    ["Interests and goals", many("Interests*", ["Sports", "Music", "Technology", "Cooking", "Art", "Outdoors"]), many("Topics to work on*", ["School", "First job", "College plans", "Confidence", "Friendships"]), one("Do you agree to a background check?*", ["Yes", "Not required, I am a mentee"]), text("Languages you speak")],
    ["Contact details", date("Date of birth*"), me()],
  ], "Find my match", ["Your answers have been received", "A coordinator will call you before we suggest a match."]),
  give("Free tax help appointment", "Check documents and income types before a free tax help appointment.", "Free for households earning under $67,000. Please bring the items marked as ready.", "checklist appointment", "volunteers finance", [
    ["Documents", matrix("Documents you have ready*", ["Photo ID", "Social Security cards", "Wage statements", "Last year's return", "Bank account details", "Health insurance form"], ["Yes", "No", "Not sure"]), many("Income during the year*", ["Wages", "Self-employment", "Social Security", "Unemployment", "Gig work"])],
    ["Your appointment", one("Preferred time slot*", ["Weekday morning", "Weekday evening", "Saturday"]), one("Language for the appointment*", ["English", "Spanish", "Vietnamese", "Another language"]), one("Are you filing with a spouse?*", ["Yes", "No"]), yesno("Do you need wheelchair access?")],
    ["Contact details", callOnly(), email("Email", { required: false })],
  ], "Request tax help", ["Your request has been received", "We will call to confirm your appointment and answer questions."], { seasons: [1, 2, 3, 4], also: ["accounting"] }),
  give("Refugee family welcome intake", "Welcome refugee families with languages, urgent needs and school ages.", "A caseworker or sponsor may complete this together with the family.", "intake", "care volunteers", [
    ["The family", rows("Family members", ["Name", "Age:number", "Languages", "In school:choice:Yes;No"], "Add a person", { required: true, max: 12 }), date("Date of arrival*~"), one("Interpreter needed*~", ["Yes", "No"])],
    ["Needs", many("Urgent needs*", ["Housing", "Food", "Warm clothing", "Medical care", "Beds and furniture", "Phone"]), one("Would a nurse visit in the first week help?", ["Yes", "No", "Not sure"]), many("Help in the coming weeks", ["School enrollment", "English classes", "Job search", "Transport", "Legal papers"]), text("Food customs or faith needs")],
    ["Contact person", text("Relationship to the family*"), callOnly()],
  ], "Submit family intake", ["The intake has been received", "A welcome volunteer will call today or tomorrow."]),
  give("Program impact follow-up", "Measure change in housing, work and confidence after a program.", "Your answers help us improve and show funders what works.", "survey evaluation", "success volunteers", [
    ["Life since the program", stars("How stable is your housing now?*"), stars("How confident do you feel about the future?*"), stars("How well can you cover monthly bills?*"), stars("How useful was the program to you?*")],
    ["Changes and story", one("Work today*", ["Full time", "Part time", "Studying", "Looking for work", "Not working"]), long("Biggest change in your life since joining"), one("Would you share your story?*", ["Yes, with my name", "Yes, without my name", "No"]), text("Support you still need"), email("Email", { required: false })],
  ], "Share my progress", ["Thank you for sharing", "If you asked for more support, a caseworker will contact you this week."]),
];

export const WAVE6_PERSONAL: FormTemplate[] = [
  home("Retirement party RSVP", "Gather replies, dishes and memories for a retirement party.", "Please reply by the first of the month so we can plan the food.", "rsvp party", "personal events", [
    ["Your reply", one("Will you join us?*", ["Yes, gladly", "I cannot come"]), one("How many guests will you bring?*", ["Just me", "One guest", "Two or more"]), one("Which dish could you bring?", ["Starter", "Salad", "Dessert", "Drinks", "Nothing this time"]), one("May we read your memory aloud?", ["Yes", "Please keep it private"])],
    ["Your memory", long("A favorite memory of working together"), fullName()],
  ], "Send my reply", ["Thank you for your reply", "Your memory will be kept in the guest book."]),
  home("Engagement party guest list", "Build an engagement party guest list with addresses and dietary needs.", "Add each household on its own line.", "party rsvp", "personal", [
    ["Guests", rows("Guest households", ["Names", "Address or email", "People:number", "Side:choice:Hers;His;Theirs;Both"], "Add a household", { required: true, max: 40 })],
    ["Notes", text("Dietary needs and allergies"), text("Guests who must not sit together"), date("Date the invitations go out"), text("List prepared by*")],
  ], "Save guest list", ["Your guest list has been saved", "You may send this form again to add more households."]),
  home("Kid's birthday drop-off details", "Collect parent phones, allergies and pickup times for a child's party.", "Parents are welcome to stay or to enjoy a quiet afternoon.", "party", "personal", [
    ["Your child", text("Child's name*~"), num("Age of your child*~"), text("Food allergies*", { placeholder: "Write none if there are none" }), text("Medicine or health needs"), one("Can your child swim?", ["Yes", "With help", "No"])],
    ["Drop-off and pickup", time("Pickup time*~"), text("Person collecting your child*~"), one("Will you stay at the party?*", ["Yes", "No"]), one("May we take group photos?*", ["Yes", "Yes, but please do not post them", "No"]), phone2("Your phone during the party*")],
  ], "Send party details", ["Thank you", "We will text you the address and parking tips."]),
  home("Babysitter instructions", "Leave a babysitter bedtime, meals, medicine and emergency numbers.", "Everything the sitter needs, on one page.", "request", "personal", [
    ["The evening", text("Children's names and ages*"), time("Bedtime*~"), time("Expected return*~"), long("Dinner and snacks*"), one("Screen time*", ["None", "One show", "One film", "Sitter may decide"]), long("Bedtime routine")],
    ["Safety", text("Allergies in the house*"), text("Medicine, dose and time"), text("Parent's phone*~"), text("Neighbor or relative to call*~"), text("Places the children may not go"), text("Wi-Fi and alarm notes")],
  ], "Share instructions", ["Your instructions have been saved", "Send the link to your sitter before they arrive."]),
  home("House sitter checklist", "Tick off plants, mail, alarm and bins while the owners are away.", "Please mark each task on every visit. Thank you for looking after our home.", "checklist", "personal", [
    ["This visit", matrix("Home tasks*", ["Plants watered", "Mail collected", "Bins taken out", "Pets fed", "Windows closed", "Alarm set"], ["Done", "Not needed today"])],
    ["Notes", date("Day of the visit*~"), time("Time you left~"), text("Anything broken or unusual"), photo("Photo, if something needs attention"), text("House sitter's name*")],
  ], "Finish the visit", ["Thank you for the visit", "The owners will receive your notes."]),
  home("Family recipe collection", "Save family recipes with ingredients, steps and the person behind them.", "We are making a family cookbook. Please send as many recipes as you like.", "request", "personal", [
    ["The recipe", text("Name of the dish*~"), text("Person who made it best*~"), rows("Ingredients", ["Ingredient", "Amount"], "Add an ingredient", { required: true, max: 25 }), long("Steps*")],
    ["The story", long("Story or memory behind the dish"), num("Number of servings~"), text("Holiday or season~"), files("Photo of the dish or the handwritten card"), text("Recipe sent by*")],
  ], "Add my recipe", ["Your recipe has been added", "We will share the finished cookbook with the whole family."]),
  home("Holiday gift exchange", "Run a gift exchange with likes, sizes, budget and an address.", "Complete the sentences and your secret gift giver will do the rest.", "party", "personal", [
    ["Your wishes", text("Likes", { required: true, key: "likes", placeholder: "gardening and mystery novels" }), text("Dislikes", { required: true, key: "avoid", placeholder: "strong perfume" }), text("Sizes", { key: "size", placeholder: "a medium sweater" }), drop("Budget", ["$20", "$35", "$50"], { required: true, key: "budget", placeholder: "amount" }), text("Address", { required: true, key: "place", placeholder: "12 Elm Street, Dayton" })],
    ["Your name", fullName()],
  ], "Join the exchange", ["You are in the exchange", "You will receive a name once everyone has joined."], { say: ["I'm {name}, and I would enjoy anything to do with {likes}.", "Please avoid {avoid}. My size is {size}.", "Let's keep gifts to about {budget}.", "Please send mine to {place}."], seasons: [11, 12] }),
  home("Book club next pick", "Choose the next book, date and host by ranking and quick sliders.", "Your votes decide our next book.", "poll", "personal", [
    ["The next book", rank("Rank these books from first to last*", ["The mystery", "The memoir", "The classic novel"]), slider("Pages you would like to read each week*", 20, 200, { step: 10, unit: "pages" }), slider("Weeks until we meet*", 2, 10, { unit: "weeks" })],
    ["The meeting", many("Evenings that suit you*", ["Mon", "Tue", "Wed", "Thu", "Sun"]), one("Could you host?*", ["Yes", "Not this time"]), text("Book to suggest for later"), text("Member's first name*")],
  ], "Send my votes", ["Your votes are in", "The winning book will be shared with everyone on Sunday."]),
  home("Group cabin room picks", "Assign cabin rooms and split costs by nights, beds and extras.", "Choose your bed first. The total updates as you add nights and extras.", "reservation order", "personal", [
    ["Your place", order("Nights and extras*", { "Shared room, one night": 45, "Private room, one night": 80, "Sofa bed, one night": 25, "Groceries, whole stay": 60, "Ski storage": 10 }, "Your share")],
    ["The trip", text("Person sharing your room"), one("Travel to the cabin*", ["I can drive others", "I need a seat", "I have my own ride"]), num("Seats you can offer", { show: when("Travel to the cabin", "is", "I can drive others") }), text("Food allergies"), text("Your name*")],
  ], "Claim my room", ["Your room is noted", "Payment details will be shared once every bed is taken."]),
  home("Elder care family schedule", "Share visits, rides, meals and reminders for a parent among relatives.", "Choose the times you can help this month.", "volunteer request", "personal care", [
    ["Times you can help", times("Visits you can cover*", WEEK, ["Morning", "Midday", "Evening"]), date("Schedule begins*")],
    ["Kind of help", many("Help you can give*", ["Company", "Meals", "Medicine reminder", "Rides to the doctor", "Shopping", "Overnight stay"]), date("Next doctor's appointment you can drive to"), text("Days you are away"), long("Changes you have noticed lately")],
    ["Family member", text("Your name*~"), phone2("Your phone*~")],
  ], "Share my times", ["Thank you for helping", "The family schedule will be sent to everyone on Sunday."]),
  home("Moving day helpers", "Organize friends for moving day by shift, truck and lifting ability.", "We provide the boxes, the coffee and the pizza.", "volunteer", "personal", [
    ["Your shift", times("Shifts you can join*", ["Sat", "Sun"], ["8 to 11 am", "11 am to 2 pm", "2 to 5 pm"]), one("What are you able to lift?*", ["Heavy furniture", "Boxes", "Light items only"])],
    ["Vehicle and lunch", one("Vehicle you could bring", ["Truck", "Van or large car", "Small car", "None"]), many("Other help you can offer", ["Packing", "Cleaning", "Watching children or pets", "Assembling furniture"]), one("Pizza choice*", ["Cheese", "Pepperoni", "Vegetable", "Gluten free"]), text("First name*~"), phone2("Best phone*~")],
  ], "Offer my help", ["Thank you so much", "We will text you the address the evening before."]),
  home("Memorial tribute message", "Collect memories, photos and messages for a memorial book.", "Share a memory. The family will gather every message in a book.", "request", "personal", [
    ["Your memory", long("Your memory of them*"), text("How did you know them?*", { placeholder: "Neighbor and friend" }), files("Photos to share"), text("A word that describes them")],
    ["Sharing", one("May we read this at the service?*", ["Yes", "Yes, without my name", "Please keep it private"]), one("Will you attend the service?", ["Yes", "Online", "No"]), text("Song or reading that reminds you of them"), fullName("Name to appear in the book")],
  ], "Share my memory", ["Thank you for sharing", "Your words will mean a great deal to the family."]),
];

export const WAVE6_SPORTS: FormTemplate[] = [
  play("Little league registration", "Register young players with age group, position, shirt and medical note.", "Registration for the spring season closes on March 1.", "registration", "volunteers", [
    ["The player", text("Player's name*~"), date("Player's date of birth*~"), one("Seasons played*", ["First season", "1 to 2", "3 or more"]), many("Preferred positions", ["Pitcher", "Catcher", "Infield", "Outfield", "Not sure"]), drop("Shirt size*~", ["Youth small", "Youth medium", "Youth large", "Adult small"]), num("Shirt number you would like~", { min: 0, max: 99 })],
    ["Health and team", text("Medical notes for the coach*", { placeholder: "Write none if there are none" }), text("Doctor and phone"), text("Teammate or coach requested"), many("Ways you could help", ["Coach", "Scorekeeper", "Snack stand", "Field care", "Team photos"])],
    ["Parent or guardian", call()],
  ], "Register the player", ["Your player is registered", "The coach will write before the first practice."], { seasons: [1, 2, 3] }),
  play("Golf lesson request", "Match golfers with a coach by handicap, goals and lesson length.", "Tell us about your game and we will choose the right coach.", "class booking", "teachers sales", [
    ["Your game", slider("Your handicap, or 36 if you are new*", 0, 36), slider("Rounds you play each month*", 0, 20), slider("Average drive (yards)", 50, 320, { step: 5, unit: "yards" }), many("Parts to improve*", ["Driving", "Irons", "Short game", "Putting", "Course strategy"])],
    ["The lesson", one("Swing*", ["Right-handed", "Left-handed"]), one("Lesson length*", ["30 minutes", "60 minutes", "Playing lesson, 9 holes"]), one("Would you like video analysis?", ["Yes", "No"]), one("Do you need clubs?*", ["No", "Yes"]), date("Lesson date you prefer")],
    ["Contact details", me()],
  ], "Request a lesson", ["Your request has been received", "Your coach will contact you within one business day."]),
  play("Tennis ladder match result", "Record tennis ladder results with set scores, date and any dispute.", "Either player may submit the result within 24 hours.", "report", "volunteers", [
    ["The match", text("Winner*~"), text("Opponent*~"), table("Set scores", ["Set 1", "Set 2", "Set 3"], ["Winner's games", "Opponent's games"], { required: true }), one("Match ended by*", ["Full match", "Retirement", "Walkover"])],
    ["Details", date("Day of the match*~"), text("Court~"), one("Do both players agree on the score?*", ["Yes", "No"]), text("Describe the disagreement", { show: when("Do both players agree on the score?", "is", "No") }), text("Result submitted by*")],
  ], "Record the result", ["The result has been recorded", "The ladder will be updated tonight."]),
  play("Soccer tryout evaluation", "Rate players at a tryout on touch, passing, speed and attitude.", "One form for each player. Please rate before speaking with other coaches.", "evaluation scorecard", "volunteers teachers", [
    ["Ratings", stars("How good is the first touch?*"), stars("How accurate is the passing?*"), stars("How quick is the player?*"), stars("How well does the player read the game?*"), stars("How positive is the attitude?*")],
    ["Decision", num("Player number*~"), one("Best position*~", ["Goalkeeper", "Defender", "Midfielder", "Forward"]), one("Recommendation*", ["First team", "Second team", "Call back", "Not this season"]), text("Notes for the player"), text("Coach's name*")],
  ], "Submit evaluation", ["The evaluation has been saved", "Results will be combined after the last session."], { internal }),
  play("Referee availability", "Assign referees by free times, level, travel distance and license.", "Please send your availability by Wednesday for the coming weekend.", "request", "operations volunteers", [
    ["Times you can referee", times("Matches you can cover*", ["Fri", "Sat", "Sun"], ["Morning", "Afternoon", "Evening"]), num("Most matches in one day*", { min: 1, max: 6 })],
    ["Level and travel", drop("Referee grade*~", ["Entry level", "Regional", "State", "National"]), date("License expires on*~"), num("Miles you will travel*~"), many("Age groups you prefer*", ["Under 10", "Under 14", "Under 18", "Adults"]), text("Clubs you cannot referee")],
    ["Your details", callOnly(), email("Email", { required: false })],
  ], "Send my availability", ["Your availability has been received", "Assignments are sent every Thursday evening."]),
  play("Game day transport consent", "Collect signed consent for a player's ride to and from a game.", "Each player needs a signed form before every away game.", "consent", "volunteers", [
    ["The consent", terms("By signing, you agree that", ["Your child may travel with the driver named below.", "Drivers hold a license and insurance and have passed a check.", "Your child will wear a seat belt at all times.", "The team may seek medical care in an emergency."]), text("Name of the player*~"), text("Team and coach*~")],
    ["The trip", text("Game and location*"), text("Driver's name*~"), time("Expected return time*~"), one("Ride home*", ["With the driver", "With a parent"]), text("Medical notes for the driver")],
    ["Signature", fullName("Parent's name"), phone("Phone*"), sign("Parent's signature")],
  ], "Sign the consent", ["Your consent has been received", "The coach will text you when the group leaves and returns."], { copy: true }),
  play("Dance recital costume sizing", "Gather dancer measurements, shoes and balance due for recital costumes.", "Please measure over fitted clothing, with the tape held loosely.", "order registration", "operations volunteers", [
    ["Measurements", table("Measurements in inches", ["Chest", "Waist", "Hips", "Shoulder to floor", "Inside leg"], ["Inches"], { required: true }), text("Tights size and color*~"), text("Dance shoe size*~")],
    ["Costume details", text("Dancer's name*~"), text("Class and teacher*~"), one("Fit you prefer*", ["Exact", "Room to grow"]), one("Balance due*", ["Pay at the studio", "Send me a link"]), text("Skin sensitivities to fabric or metal")],
    ["Parent or guardian", me()],
  ], "Submit measurements", ["The measurements have been received", "Costumes arrive about six weeks before the recital."]),
  play("Gymnastics skill placement", "Place gymnasts in a class from their skills, years and goals.", "Mark what the gymnast can do today without help.", "quiz evaluation", "teachers", [
    ["Skills today", pick("How well is the cartwheel done?*", { "Straight legs, both sides": 4, "One side": 2, "Still learning": 0 }), pick("How long can a handstand be held?*", { "Over 5 seconds": 4, "1 to 5 seconds": 2, "Against a wall": 0 }), pick("How is the back walkover?*", { "Without help": 4, "With a spotter": 2, "Not tried yet": 0 }), pick("Which bar skill comes next?*", { "Kip": 4, "Back hip circle": 3, "Pullover": 1 })],
    ["The gymnast", text("Gymnast's name and age*"), num("Years of training*~"), one("Goal*~", ["Fun and fitness", "Join a team", "Compete higher"]), text("Injuries now or in the past"), date("Trial class date*")],
    ["Parent or guardian", me()],
  ], "Find the right class", ["The suggested class is below", "A coach will confirm it during the trial class."], { bands: [[12, "Team track", "Skills are ready for a competitive group."], [5, "Intermediate class", "A strong base, with walkovers and bar work to build."], [0, "Beginner class", "Shapes, rolls and cartwheels come first."]] }),
  play("Ski club trip sign-up", "Sign members up for a ski trip with rentals, passes and rooms.", "Places are confirmed in the order we receive them.", "event-registration order", "events volunteers", [
    ["Your trip", order("Trip and extras*", { "Trip, bus and two nights": 290, "Two-day lift pass": 165, "Ski or snowboard rental": 70, "Helmet rental": 15, "Group lesson": 60 }, "Trip total")],
    ["Level and room", one("Level*", ["First time", "Beginner", "Intermediate", "Advanced"]), text("Height, weight and shoe size for rentals"), text("Roommates you prefer"), one("Bus pickup*", ["Town center", "North parking lot"]), text("Help you may need on the trip")],
    ["Contact details", call(), text("Emergency contact and phone*")],
  ], "Join the trip", ["You are on the list", "We will email a payment link and the packing list."], { seasons: [10, 11, 12, 1] }),
  play("Athlete recruiting profile", "Present an athlete to college coaches with stats, video and grades.", "Coaches look at video first, so please check that your link works.", "application", "recruiting", [
    ["The athlete", text("Sport and position*~"), num("Graduation year*~"), text("Height and weight*~"), text("High school and city*~"), url("Link to highlight video*"), long("Key statistics*", { placeholder: "Season averages, times or records" })],
    ["School and references", text("Grade average*~", { placeholder: "3.6" }), text("Test scores~"), text("Intended field of study~"), one("Eligibility center account~", ["Registered", "Not yet"]), text("Coach's name and phone*"), text("Awards and team roles")],
    ["Contact details", fullName("Athlete's name"), email("Email"), phone("Phone*")],
  ], "Share my profile", ["Your profile has been received", "Our recruiting staff will reply if there is a place that fits."]),
  play("Swim meet volunteer slots", "Fill swim meet jobs such as timer and marshal by session.", "Each family covers two sessions a season. No experience is needed.", "volunteer", "volunteers events", [
    ["Sessions", times("Sessions you can work*", ["Fri", "Sat", "Sun"], ["Warm-up", "First half", "Second half"])],
    ["Your job", rank("Rank the jobs you prefer", ["Timer", "Marshal", "Snack stand", "Awards", "Setup"]), one("Have you done this before?*", ["Yes", "No"]), one("Are you a certified official?", ["Yes", "No"]), text("Name of your swimmer*")],
    ["Contact details", callOnly()],
  ], "Claim my sessions", ["Thank you for volunteering", "You will receive a reminder two days before the meet."]),
  play("Hockey equipment swap", "List hockey gear to sell or trade with size, condition and price.", "Helmets must be certified and undamaged.", "registration", "volunteers", [
    ["Your gear", rows("Items to swap", ["Item", "Size", "Condition:choice:New;Good;Fair", "Price:number"], "Add an item", { required: true, max: 20 }), one("You would like to*", ["Sell", "Trade", "Donate", "Any of these"])],
    ["The swap", text("Gear you are looking for"), one("Drop-off*", ["Friday evening", "Saturday morning"]), one("Unsold gear*", ["I will collect it", "Donate it to the club"]), text("Player's age group")],
    ["Contact details", me()],
  ], "List my gear", ["Your gear is listed", "Please bring it to the rink at the time you chose."], { seasons: [8, 9, 10] }),
];

export const WAVE6_PETS: FormTemplate[] = [
  pet("Kitten first visit", "Prepare a kitten's first vet visit with age, vaccines, food and litter.", "Welcome to the family. This helps us prepare for the first appointment.", "patient-intake appointment", "care", [
    ["Your kitten", text("Kitten's name*~"), one("Kitten's age*~", ["Under 8 weeks", "2 to 4 months", "4 to 12 months"]), one("Where did your kitten come from?*", ["Shelter", "Breeder", "Friend or family", "Found outside"]), many("Vaccines so far", ["FVRCP", "Rabies", "Leukemia", "None", "Not sure"]), files("Vaccine certificate from the shelter or breeder")],
    ["Life at home", text("Food brand and amount~"), one("Living arrangement*~", ["Indoor", "Outdoor", "Both"]), one("Is the litter box used every time?*", ["Yes", "Mostly", "No"]), text("Other pets at home"), long("Questions or concerns")],
    ["Contact details", call()],
  ], "Request the first visit", ["Your request has been received", "We will call to schedule. Please bring your kitten in a covered carrier."]),
  pet("Pet surgery consent", "Record signed consent, cost limit and contact number on surgery day.", "Please read each line. Our team is happy to answer questions first.", "consent", "care", [
    ["The consent", terms("By signing, you agree that", ["The procedure and its risks have been explained to you.", "Anesthesia carries a small risk for every animal.", "Our veterinarian may provide emergency care if needed.", "You will pay the approved cost at pickup."]), text("Pet's full name*~"), text("Procedure today*~")],
    ["Today", one("Has your pet eaten since midnight?*", ["No", "Yes"]), text("Medicines given today"), money("Do not exceed this cost without calling*~"), one("In an emergency*", ["Do everything possible", "Call me first", "Do not resuscitate"]), many("Add while asleep", ["Nail trim", "Microchip", "Dental cleaning", "Blood test"])],
    ["Owner", fullName("Owner's name"), phone("Phone*"), sign("Owner's signature")],
  ], "Sign the consent", ["Your consent has been received", "We will call as soon as your pet is awake. Please keep your phone nearby."], { copy: true }),
  pet("Pet medication refill", "Refill a pet's medicine with dose, days left and pickup choice.", "Refills need a visit within the past 12 months.", "request", "care support", [
    ["The refill", one("Days of medicine left*", ["None", "1 to 3", "4 to 7", "Over a week"]), one("How is your pet doing on it?*", ["Well", "Side effects", "It is not helping"]), one("When was the last visit?*", ["Within 6 months", "6 to 12 months ago", "Over a year ago"]), one("Supply you would like*", ["1 month", "3 months", "6 months"]), one("Pickup or shipping*", ["Pick up at the clinic", "Ship to my home", "Send to my pharmacy"])],
    ["Pet and owner", text("Pet's name and medicine*"), text("Dose and times a day*"), callOnly()],
  ], "Request the refill", ["Your refill has been requested", "We will text you when it is ready, or call if a visit is needed first."]),
  pet("Senior pet comfort check", "Track an older pet's appetite, movement and good days at home.", "Move each slider to describe the past week.", "questionnaire tracking", "care", [
    ["The past week", slider("Appetite*", 0, 10), slider("Ease of walking*", 0, 10), slider("Interest in family and play*", 0, 10), slider("Good days in the past seven*", 0, 7, { unit: "days" })],
    ["Changes", many("Signs you have seen", ["Limping", "Accidents in the house", "Restless nights", "Heavy panting", "Hiding", "None"]), text("Medicines and supplements for your pet"), long("What worries you most?"), text("Pet's name, age and breed*")],
    ["Contact details", callOnly()],
  ], "Send comfort check", ["Your answers have been received", "Our veterinarian will review them and call within one business day."]),
  pet("Dog behavior history", "Learn a dog's triggers, bites, home and goals before training begins.", "Please be open about bites or growling. It keeps everyone safe.", "intake", "teachers care", [
    ["The dog", text("Dog's name, breed and age*"), one("Time living with you*", ["Under 3 months", "3 to 12 months", "Over a year"]), long("Behavior you would like to change*"), many("Triggers*", ["Strangers", "Other dogs", "Children", "Food or toys", "Being alone", "Loud noises"])],
    ["History and home", one("Has your dog ever bitten?*", ["No", "Snapped, without contact", "Yes, a person", "Yes, an animal"]), text("Date and details of the bite", { show: when("Has your dog ever bitten?", "any", ["Yes, a person", "Yes, an animal"]) }), text("People and pets at home*"), text("Training you have tried"), num("Hours alone on a normal day~"), text("Exercise each day~")],
    ["Contact details", files("Video of the behavior"), me()],
  ], "Send dog's history", ["Your dog's history has been received", "A trainer will reply within two business days with a plan for the first session."]),
  pet("Mobile grooming route request", "Fit a mobile groomer's route with address, parking, breed and times.", "Our van brings its own water and power.", "appointment booking", "operations", [
    ["Times for the visit", times("Times that suit you for grooming*", ["Mon", "Tue", "Wed", "Thu", "Fri"], ["Morning", "Midday", "Afternoon"]), one("How often would you like a visit?*", ["Once", "Every 4 weeks", "Every 6 weeks", "Every 8 weeks"])],
    ["Your pet", text("Pet's name and breed*"), one("Condition of the coat*", ["Smooth", "A few tangles", "Matted"]), many("Services needed*", ["Bath", "Haircut", "Nail trim", "Ear cleaning", "Flea treatment"]), one("How does your pet feel about grooming?*", ["Relaxed", "Nervous", "May bite"])],
    ["Contact details", address("Address for the van", { required: true }), text("Parking for a van"), callOnly()],
  ], "Request a van visit", ["Your request has been received", "We will text you a time that fits our route in your area."]),
  pet("Cat boarding preferences", "Learn a cat's character, meals, medicine and favorite comforts.", "The more we know, the sooner your cat will feel at home.", "reservation questionnaire", "care", [
    ["Your cat", one("Character*", ["Shy", "Friendly", "Playful", "Prefers to be alone"]), one("Other cats*", ["Enjoys company", "Prefers distance", "Not sure"]), one("Food*", ["I will bring it", "Your standard dry food", "Your standard wet food"]), one("Medicine during the stay*", ["None", "Pills", "Injection", "Eye or ear drops"]), many("Comforts", ["Brushing", "Treats", "High shelf", "Quiet corner", "Toys"])],
    ["The stay", range("Dates of the stay*"), text("Cat's name and age*"), files("Vaccine certificate"), callOnly()],
  ], "Request a stay", ["Your request has been received", "We will confirm the room within one business day."], { kind: "tap" }),
  pet("Dog daycare temperament test", "Score whether a dog would enjoy group play before the first day.", "Honest answers help us place your dog in the right play group.", "quiz evaluation", "operations care", [
    ["Character", pick("How does your dog greet new dogs?*", { "Calm and friendly": 4, "Very excited": 2, "Growls or hides": 0 }), pick("How does your dog share toys?*", { "Easily": 4, "Sometimes guards them": 1, "Guards them": 0 }), pick("How does your dog react to being handled?*", { "Relaxed": 3, "Unsure": 1, "Snaps": 0 }), pick("How much daycare experience does your dog have?*", { "Regular": 3, "A few days": 2, "None": 1 })],
    ["Requirements", one("Spayed or neutered*", ["Yes", "No", "Booked"]), one("Vaccines*", ["Up to date", "Due soon", "Not sure"]), text("Dog's name, breed and weight*"), num("Dog's age (years)*"), files("Vaccine record")],
    ["Contact details", me()],
  ], "Score my dog", ["The result is below", "We will email a date for a free trial morning."], { bands: [[11, "Ready for group play", "Your dog is likely to enjoy a full play group."], [5, "Small group first", "Begin with a few calm dogs and short visits."], [0, "One-to-one care may suit better", "A walk or a training session may be more comfortable than a group."]] }),
  pet("Lost pet alert", "Spread a lost pet alert with a photo, last place seen and chip number.", "Act quickly. The first 24 hours matter most.", "report", "volunteers support", [
    ["Your pet", photo("Clear photo of your pet*"), text("Name your pet answers to*~"), one("Kind of animal*~", ["Dog", "Cat", "Bird", "Rabbit", "Other"]), text("Breed, color and markings*"), text("Collar or tags"), text("Microchip number~"), money("Reward~")],
    ["Last seen", date("Date last seen*~"), time("Time last seen~"), text("Street or place last seen*"), one("How will your pet react to strangers?*", ["Friendly", "Shy, may run", "Please do not approach"]), many("Places you have contacted", ["Shelters", "Vets", "Neighbors", "Microchip company", "None yet"])],
    ["Contact details", callOnly(), email("Email", { required: false })],
  ], "Send the alert", ["Your alert is being shared", "Volunteers near you will be notified. Please leave worn clothing outside your door."]),
  pet("Foster home application", "Screen foster homes by space, other pets, time and kinds of animals.", "Foster homes save lives. We pay for food and vet care.", "application volunteer", "volunteers care", [
    ["Your home", one("Type of housing*", ["House with a yard", "House without a yard", "Apartment"]), one("Do you own or rent?*", ["Own", "Rent, pets allowed", "Rent, need permission"]), text("Pets living with you*", { placeholder: "Write none if there are none" }), text("Ages of children at home~"), num("Hours home alone for the animal*~")],
    ["Fostering", many("Animals you could foster*", ["Adult dogs", "Puppies", "Adult cats", "Kittens", "Small animals", "Medical cases"]), one("Length of stay*", ["A weekend", "Up to a month", "Until adopted"]), text("Room or space for the animal*"), text("Your vet's name and phone")],
    ["Contact details", address("Home address"), call()],
  ], "Apply to foster", ["Your application has been received", "A foster coordinator will call to arrange a short home visit."]),
  pet("Reptile care check", "Check heat, light, diet and shedding for a reptile before a vet visit.", "Most reptile illness begins with heat or light. Please measure before you answer.", "checklist patient-intake", "care", [
    ["Enclosure", matrix("Is each item in place?*", ["Warm side at the right temperature", "Cool side at the right temperature", "UVB lamp under 12 months old", "Humidity measured", "Hiding place", "Clean water daily"], ["Yes", "No", "Not sure"]), text("Warm side temperature*~"), text("Cool side temperature*~")],
    ["Your reptile", text("Species and age*"), text("Diet and supplements*"), one("Last shed*", ["Complete", "In pieces", "Overdue", "Not applicable"]), many("Signs of illness", ["Not eating", "Swollen eyes", "Soft shell or bones", "Bubbles at the nose", "None"]), photo("Photo of the enclosure")],
    ["Contact details", callOnly()],
  ], "Send care check", ["Your care check has been received", "Our exotic animal vet will review it before your visit."]),
  pet("Pet photo session", "Plan a pet photo session in a few sentences about character and place.", "Tell us about your star. We bring the treats.", "brief booking", "sales", [
    ["Your pet", text("Pet's name", { required: true, key: "pet", placeholder: "Biscuit" }), text("Kind of pet", { required: true, key: "kind", placeholder: "a three-year-old beagle" }), drop("Energy level", ["calm", "playful", "very lively", "shy"], { required: true, key: "mood", placeholder: "calm or lively" }), text("Favorite item", { key: "prop", placeholder: "a yellow ball" }), drop("Place", ["your studio", "a park", "our home", "the beach"], { required: true, key: "place", placeholder: "the place" })],
    ["Your details", fullName(), email("Email")],
  ], "Plan the session", ["Your session request has been received", "The photographer will reply with dates within one business day."], { say: ["Please photograph {pet}, {kind}, who is usually {mood}.", "We would like the session at {place}, with {prop} in the picture.", "I'm {name}, at {email}."] }),
];

export const WAVE6_GOVERNMENT: FormTemplate[] = [
  city("Marriage license appointment", "Schedule a marriage license visit with both names, ID and past marriages.", "Both partners must come in person and bring a government photo ID.", "appointment", "operations support", [
    ["Appointment", times("Times you can both attend*", ["Mon", "Tue", "Wed", "Thu", "Fri"], ["9 am", "11 am", "2 pm", "4 pm"]), date("Planned wedding date*")],
    ["Both partners", text("First partner's legal name*~"), date("First partner's date of birth*~"), text("Second partner's legal name*~"), date("Second partner's date of birth*~"), one("ID you will bring*", ["Driver's licenses", "Passports", "One of each"]), one("Has either partner been married before?*", ["No", "Yes, divorced", "Yes, widowed"])],
    ["Contact details", text("Interpreter language, if needed"), call()],
  ], "Request an appointment", ["Your appointment has been requested", "We will confirm the time by email, with the fee and the documents to bring."]),
  city("Building permit pre-check", "Tell residents whether their project is likely to need a building permit.", "This check takes one minute. The permit office makes the final decision.", "eligibility quiz", "support operations", [
    ["Your project", pick("What kind of work is planned?*", { "Painting or flooring": 0, "Fence or shed": 2, "Deck or porch": 4, "New room or structure": 6 }), pick("What is the approximate value of the work?*", { "Under $1,000": 0, "$1,000 to $10,000": 2, "Over $10,000": 4 }), pick("Will walls, wiring or pipes be changed?*", { "No": 0, "Not sure": 2, "Yes": 5 })],
    ["The property", one("Zoning*", ["Residential", "Commercial", "Historic district", "Not sure"]), one("Are drawings ready?*", ["Yes", "In progress", "No"]), text("Licensed contractor, if chosen"), address("Project address", { required: true })],
    ["Contact details", me()],
  ], "Check my project", ["Your result is below", "A permit specialist will confirm it by email within three business days."], { bands: [[8, "A permit is likely required", "Please do not begin work. Apply with drawings and a site plan."], [3, "A permit may be required", "Size and location will decide. We will confirm."], [0, "A permit is probably not required", "Small repairs are usually exempt, except in historic districts."]] }),
  city("Business license renewal", "Renew a business license, with staff numbers, changes and fees.", "Please renew before December 31 to avoid the late fee.", "registration payment", "finance operations", [
    ["Fees", order("Items for this renewal*", { "License renewal, up to 5 employees": 75, "License renewal, 6 to 25 employees": 150, "License renewal, over 25 employees": 300, "Outdoor sign permit": 40, "Late fee": 25 }, "Fees due")],
    ["The business", text("License number*~"), text("Registered business name*~"), one("Changes this year*", ["No changes", "New address", "New owner", "New business activity"]), text("Details of the change", { show: when("Changes this year", "not", "No changes") })],
    ["Contact details", text("Your title*"), me()],
  ], "Renew my license", ["Your renewal has been received", "We will email a payment link. Your license is mailed after payment."], { seasons: [11, 12, 1] }),
  city("Short-term rental registration", "Register a short-term rental with nights, safety items and a local contact.", "Registration is required before the first guest arrives.", "registration checklist", "operations", [
    ["Safety items", matrix("Safety items in the rental*", ["Smoke alarm in each bedroom", "Carbon monoxide alarm", "Fire extinguisher", "Exit map on display", "Emergency numbers on display"], ["Yes", "No"]), num("Guests allowed*~"), num("Bedrooms*~")],
    ["The property", address("Rental address", { required: true }), num("Nights rented each year*~"), one("Do you live on the property?*~", ["Yes", "No"]), text("Listing websites"), text("Local contact available at all hours*"), phone2("Local contact's phone*")],
    ["Owner", me()],
  ], "Register the rental", ["Your registration has been received", "An inspector will contact you within ten business days."]),
  city("Property tax appeal", "File a property tax appeal with the parcel, value and evidence.", "Appeals are accepted until April 30. You do not need a lawyer.", "request", "finance operations", [
    ["The assessment", text("Parcel number*~", { help: "You will find this on your assessment letter." }), num("Tax year*~"), money("Assessed value*~"), money("Value you believe is correct*~"), one("Main reason for the appeal*", ["Similar homes are assessed lower", "Recent purchase price", "Damage or poor condition", "Error in the record"])],
    ["Evidence and hearing", long("Please explain your reason*"), files("Supporting evidence", { help: "Appraisal, photos or recent sales." }), one("How would you like to be heard?*", ["In person", "By phone", "In writing"]), text("Representative, if you have one")],
    ["Contact details", address("Address of the assessed property"), me()],
  ], "Submit the appeal", ["Your appeal has been received", "The board will send a hearing date or a written decision within 60 days."], { seasons: [2, 3, 4] }),
  city("Bulky trash pickup", "Schedule a bulky item pickup with a clear fee and placement notes.", "Each household receives one free pickup a year. Fees apply to extra items.", "order request", "operations", [
    ["Items", order("Items to collect*", { "Sofa": 25, "Mattress": 20, "Refrigerator": 35, "Table or desk": 15, "Television": 15, "Carpet roll": 10 }, "Pickup fee")],
    ["Collection", date("Preferred collection day*~"), one("Placement*~", ["At the curb", "In the alley", "Driveway"]), one("Is this your first pickup this year?*", ["Yes", "No"]), photo("Photo of the items"), yesno("Does anyone at home need help moving items to the curb?")],
    ["Contact details", address("Pickup address", { required: true }), callOnly()],
  ], "Schedule the pickup", ["Your pickup has been requested", "Please place items outside after 6 pm on the evening before."]),
  city("Missed trash collection", "Report a missed collection by bin type and day in under a minute.", "Please leave the bin at the curb. We will return as soon as we can.", "report", "operations support", [
    ["The collection", one("Which bin was missed?*", ["Trash", "Recycling", "Yard waste", "All of them"]), one("Which day was it due?*", ["Today", "Yesterday", "Earlier this week"]), one("Was the bin out by 7 am?*", ["Yes", "No", "Not sure"]), one("Was anything blocking the bin?*", ["No", "A parked car", "Snow or roadwork"]), one("Were your neighbors missed too?", ["Yes", "No", "Not sure"])],
    ["Address", address("Collection address", { required: true }), photo("Photo of the bin at the curb"), email("Email", { required: false })],
  ], "Report a missed bin", ["Your report has been received", "A crew will return within one business day."], { kind: "tap" }),
  city("Special event road closure", "Request a street closure with hours, crowd, map and police needs.", "Please apply at least 45 days before the event.", "application request", "events operations", [
    ["The closure", text("Name of the event*~"), num("Expected crowd*~"), text("Streets to close*", { placeholder: "Main Street, from 1st to 4th" }), date("Date of the closure*"), time("Closed from*~"), time("Reopened by*~"), files("Map of the route or area*")],
    ["Safety", many("City services requested", ["Police", "Barriers", "First aid", "Trash bins", "Portable toilets"]), one("Bus routes affected*", ["Yes", "No", "Not sure"]), one("Have residents and shops been informed?*", ["Yes", "In progress", "No"]), files("Insurance certificate")],
    ["Contact details", text("Organization*"), text("Phone on the day of the event*"), me()],
  ], "Request road closure", ["Your request has been received", "The traffic office will reply within ten business days."]),
  city("Elections poll worker application", "Recruit poll workers with languages, training dates and places.", "Poll workers are paid for training and for Election Day.", "job-application volunteer", "recruiting volunteers", [
    ["Eligibility", one("Are you a registered voter in this county?*", ["Yes", "No", "I will register"]), drop("Party registration*", ["Democratic", "Republican", "Independent", "Other", "No party"], { help: "State law requires a balance at each location." }), many("Languages other than English", ["Spanish", "Chinese", "Vietnamese", "Korean", "Sign language"]), one("Are you a candidate, or related to one?*", ["No", "Yes"])],
    ["The day", one("Shift*", ["Full day", "Morning half", "Evening half"]), one("Training session*", ["Weekday evening", "Saturday morning", "Online"]), text("Neighborhoods where you could work"), one("Do you have a car?*", ["Yes", "No"]), many("Skills", ["Computers", "Leading a team", "Customer service", "Past poll worker"])],
    ["Contact details", address("Home address", { required: true }), call()],
  ], "Apply to serve", ["Your application has been received", "The elections office will contact you about training."]),
  city("Recreation class registration", "Register residents for city classes with fees, ages and a waiver.", "Residents register first. Nonresidents pay a small added fee.", "class registration", "operations teachers", [
    ["Classes", order("Classes and fees*", { "Youth swimming": 65, "Adult pottery": 90, "Senior fitness": 30, "Beginner tennis": 75, "Nonresident fee": 15 }, "Class fees")],
    ["The participant", text("Participant's name*~"), num("Participant's age*~"), one("Residency*", ["City resident", "Nonresident"]), text("Medical or accessibility needs"), agree("I understand that classes involve physical activity and accept the usual risks")],
    ["Contact details", text("Emergency contact*"), me()],
  ], "Register for classes", ["Your registration has been received", "We will email a payment link and confirm your place."]),
  city("Emergency shelter pet registry", "Register pets and mobility needs before an emergency evacuation.", "Registering now saves time when a storm or fire approaches.", "registration", "operations volunteers", [
    ["Your pets", rows("Pets in your home", ["Name", "Type:choice:Dog;Cat;Bird;Other", "Weight (pounds):number", "Vaccines current:choice:Yes;No"], "Add a pet", { required: true, max: 8 }), one("Do you have a crate for each pet?*", ["Yes", "Some", "No"])],
    ["Your household", num("People in the household*~"), many("Help you would need", ["Wheelchair transport", "Oxygen or power", "Hearing support", "A ride to the shelter", "None"]), text("Medicine your pet needs daily"), text("Contact outside the area*")],
    ["Contact details", address("Home address", { required: true }), callOnly()],
  ], "Register my household", ["Your household is registered", "Please update this form each year or when you move."], { also: ["pets"] }),
  city("Council meeting speaker sign-up", "Register residents to speak at a council meeting by item and position.", "Each speaker has three minutes. Please register by noon on the day.", "speaker registration", "operations", [
    ["Your comment", one("Which meeting would you like to attend?*", ["This week", "Next meeting"]), one("Your position*", ["In support", "Opposed", "Neutral, sharing information"]), one("How would you like to speak?*", ["In person", "By phone", "By video", "Written comment only"]), one("Do you speak for a group?*", ["No, for myself", "Yes"]), one("Interpreter needed*", ["No", "Spanish", "Sign language", "Another language"])],
    ["Speaker details", text("Agenda item or topic*"), fullName("Speaker's name"), email("Email")],
  ], "Register to speak", ["You are registered to speak", "Please arrive ten minutes early and sign in with the clerk."], { kind: "tap" }),
];
