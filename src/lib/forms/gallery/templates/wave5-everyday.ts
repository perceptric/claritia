// Wave 5 (docs/diverse-forms-plan.md Part 4). Everyday life: homes, friends, clubs, schools and faith groups.
// Each names its pages beside their questions, and asks for contact details last.
import type { FormTemplate } from "../types.ts";
import { fullName, email, phone, text, long, num, money, one, many, drop, yesno, agree, matrix, stars, scale, date, range, file, files, sign, products, table, rows, DAYS, WEEK, times, smileys, thumbs, slider, terms, fresh } from "./build.ts";
import { calc } from "./calcKit.ts";

export const WAVE5_EVERYDAY: FormTemplate[] = [
  fresh("personal.game-night-planner", "personal", "Game night planner", ["registration"], "Find a night that suits everyone and see who is bringing each game.", "poll party", "personal", [
    ["The night", times("Nights you are available", WEEK, ["6 pm", "7 pm", "8 pm"], { required: true }), one("How late can you stay?", ["Until 9 pm", "Until 11 pm", "No set end time"])],
    ["Contributions", text("Game you would like to bring"), many("Food or drinks you could bring", ["Chips", "Dessert or sweets", "Drinks", "Dinner"]), fullName("Your name")],
  ], "Send my availability", ["Thank you for your reply", "We will share the night that works for the most people."]),
  fresh("personal.family-visit-planner", "personal", "Family visit planner", ["registration"], "Ask relatives which days they can visit and who is traveling with them.", "poll rsvp", "personal", [
    [
      "Your visit",
      times("Days you are able to visit", ["Week 1", "Week 2", "Week 3", "Week 4"], ["Weekdays", "Weekend"], { required: true }),
      slider("Number of nights you plan to stay", 0, 14, { required: true }),
    ],
    ["Guests", rows("People traveling in your group", ["Name", "Age:number", "Foods to avoid"], "Add a person"), yesno("Would you like a ride from the airport?"), fullName("Your name")],
  ], "Send visit details", ["We look forward to seeing you", "We will write back once the dates are confirmed."]),
  fresh("personal.carpool-sign-up", "personal", "Carpool sign-up", ["registration"], "Match drivers and riders by the days and seats they have.", "signup poll", "personal volunteers", [
    [
      "Availability",
      one("Are you able to drive?", ["Yes", "On some days", "No, I need a ride"], { required: true }), times("Days you are available", DAYS, ["Drop-off", "Pickup"], { required: true }),
      slider("Number of open seats in your car", 0, 7),
    ],
    ["Contact and pickup details", text("Pickup address or stop", { required: true }), fullName("Your name"), phone("Phone", { required: true })],
  ], "Join the carpool", ["You have joined the carpool", "You will receive a text message with the plan for the first week."], { comes: "multi" }),
  fresh("personal.chore-chart", "personal", "Chore chart", ["intake"], "Record who is responsible for each household chore this week.", "tracking", "personal", [
    [
      "This week",
      table("Chore assignments", ["Dishes", "Trash", "Bathroom", "Floors", "Groceries"], ["Name", "Day"], { required: true }),
      one("Would you like to swap chores next week?", ["Yes, swap chores", "No, keep the same chores"]),
    ],
    ["Anything else", text("Any other chores to add"), fullName("Completed by")],
  ], "Save chart", ["The chore chart has been saved", "Everyone at home can see who is responsible for each chore."]),
  fresh("personal.shared-trip-costs", "personal", "Shared trip costs", ["request"], "Collect what each person paid on a shared trip so the costs can be split fairly.", "expense tracking", "personal", [
    ["Payment details", rows("Expenses you paid", ["Expense", "Amount:number", "Number of people covered:number"], "Add a cost", { required: true, max: 20 }), files("Photos of receipts")],
    ["Reimbursement", one("Preferred reimbursement method", ["Bank transfer", "Payment app", "Cash"], { required: true }), fullName("Your name")],
  ], "Submit expenses", ["Your expenses have been received", "We will share the split once everyone has added their expenses."]),
  fresh("personal.camping-packing-list", "personal", "Camping packing list", ["registration"], "See which camping items are packed, which are missing and who can lend them.", "checklist", "personal", [
    ["The list", matrix("Status of your camping gear", ["Tent", "Sleeping bag", "Cooler", "Camp stove", "Headlamp", "First aid kit"], ["Packed", "Able to borrow", "Still needed"], { required: true })],
    ["Sharing", text("Items you could lend to others"), one("Where do you prefer to sleep?", ["In a tent", "In the car", "In a cabin"]), fullName("Your name")],
  ], "Submit list", ["Your packing list has been received", "We will match missing items with what others can lend."]),
  fresh("personal.shared-house-agreement", "personal", "Shared house agreement", ["intake"], "Set out clear house rules for everyone who lives in the home to sign.", "terms", "personal", [
    [
      "House rules",
      terms("Terms of the shared home", ["Rent and bills are paid by the first of the month.", "Dishes are washed the same day.", "Guests can stay up to three nights in a row.", "Quiet hours begin at 11 pm on weeknights.", "Residents give 30 days' notice before moving out."]),
      text("Additional rule you would like to suggest"),
    ],
    [
      "Signature",
      text("Room assignment", { required: true, half: true }), date("Move-in date", { half: true }), fullName("Your name"), agree("I agree to follow the house rules."),
      sign("Your signature"),
    ],
  ], "Sign agreement", ["Your agreement has been signed", "Everyone will receive a copy of the signed house rules."], { copy: true, comes: "multi" }),
  fresh("personal.lending-agreement", "personal", "Lending agreement", ["intake"], "Record the terms for lending a tool, a car or money to someone you know.", "terms", "personal", [
    ["Loan details", text("What is being borrowed?", { required: true }), range("Lending period", { required: true }), long("Current condition"), files("Photos of the item")],
    [
      "Agreement",
      terms("Terms of the agreement", ["The item will be returned on time and in the same condition.", "If the item breaks, the borrower will repair or replace it.", "If plans change, the borrower and lender will talk first."]),
      fullName("Borrower's name"), text("Lender's name", { required: true }), sign("Borrower's signature"),
    ],
  ], "Sign agreement", ["Your agreement has been signed", "The borrower and lender both have a record of the terms."], { copy: true, comes: "multi" }),
  fresh("personal.pet-sitting-agreement", "personal", "Pet sitting agreement", ["intake"], "Collect feeding, medication and vet instructions for a pet sitter, with the owner's signature.", "terms consent", "personal", [
    [
      "Your pet",
      text("Pet's name", { required: true }), table("Feeding instructions", ["Breakfast", "Dinner"], ["Food", "Amount"], { required: true }),
      text("Medicine and when to give it"),
    ],
    [
      "Emergency instructions",
      text("Veterinarian's name and phone number", { required: true }),
      terms("The sitter is authorized to", ["Take the pet to the vet if it is sick or injured.", "Spend up to $300 on care before calling you.", "Share a key only with people you name on this form."]),
      sign("Owner's signature"),
    ],
  ], "Sign and submit", ["Your agreement has been received", "Your sitter will have these instructions throughout the stay."], { also: ["pets"] }),
  fresh("personal.movie-night-ratings", "personal", "Movie night ratings", ["feedback"], "Collect ratings from your group and choose the type of film to watch next.", "feedback poll", "personal", [
    [
      "Film ratings",
      text("Film title", { required: true }), stars("Story", { required: true }), stars("Acting", { required: true }),
      stars("Ending", { required: true }),
    ],
    ["Next movie night", one("What type of film would you like to watch next?", ["Comedy", "Mystery", "Action", "Classic"]), text("Your name")],
  ], "Submit ratings", ["Thank you for your ratings", "The scores will decide who chooses the next film."], { comes: "multi" }),
  fresh("personal.cook-off-score-sheet", "personal", "Cook-off score sheet", ["feedback"], "Give judges one score sheet per dish so that every entry is scored fairly.", "evaluation scorecard", "personal events", [
    [
      "Dish scores",
      text("Dish number", { required: true }), scale("Taste", "Did not enjoy", "Outstanding", { required: true }),
      scale("Presentation", "Simple", "Restaurant quality", { required: true }), scale("Spice level", "Mild", "Extremely spicy"),
    ],
    ["Final comments", yesno("Would you like to have the recipe?"), text("Comments for the cook")],
  ], "Submit scores", ["Your scores have been received", "The winner will be announced after the last dish."], { also: ["food"], comes: "multi" }),
  fresh("personal.guess-the-number", "personal", "Guess the number", ["survey"], "Collect party guests' guesses in a friendly contest where the closest answer wins.", "quiz party", "personal events", [
    [
      "Predictions",
      slider("How many candies are in the jar?", 0, 1000, { required: true }), slider("How many thousand miles away is the moon?", 0, 500, { required: true }),
      slider("How old is the host's car?", 0, 40, { required: true, unit: "years" }),
    ],
    ["Your name", fullName("Your name for the winners' board")],
  ], "Submit guesses", ["Your guesses have been received", "We will announce the answers at the end of the party."]),
  fresh("personal.how-adventurous-are-you", "personal", "How adventurous are you?", ["survey"], "Let friends rate how adventurous they are on six scales and compare the results.", "personality", "personal", [
    [
      "Food and travel",
      slider("Spicy food", 0, 10, { required: true, help: "0 means none, 10 means the hottest available." }), slider("Unplanned trips", 0, 10, { required: true }),
      slider("Swimming in cold water", 0, 10, { required: true }),
    ],
    [
      "Social activities",
      slider("Talking to new people", 0, 10, { required: true }), slider("Karaoke", 0, 10, { required: true }),
      slider("Roller coasters that go upside down", 0, 10, { required: true }), text("Name to show on your card"),
    ],
  ], "View my card", ["Your card is ready", "Compare it with a friend to see who is more adventurous."], { comes: "multi" }),
  fresh("personal.party-theme-picker", "personal", "Party theme picker", ["survey"], "Let guests vote on a party theme and share their music and food preferences.", "poll party personality", "personal events", [
    [
      "The theme",
      one("Which party theme do you prefer?", ["Garden lunch", "Disco", "Movie stars", "Beach at night"], { required: true }),
      one("What would you like to wear?", ["Sparkling evening wear", "A costume", "Jeans and casual wear", "No preference"], { required: true }),
      one("Preferred music", ["1980s music", "Latin", "Hip hop", "Slow songs"]),
    ],
    ["The food", one("Preferred food", ["Tacos", "Pizza", "Finger food", "Cake"], { required: true }), text("Other theme suggestions")],
  ], "Submit preferences", ["Thank you for your vote", "The chosen theme will be announced with the invitation."]),
  fresh("personal.whats-for-dinner", "personal", "What's for dinner?", ["survey"], "Let everyone vote on tonight's meal, who prepares it and when to eat.", "poll", "personal", [
    [
      "This evening",
      one("What would you like for dinner?", ["A warm meal", "A fresh, light meal", "A fried meal", "Breakfast for dinner"], { required: true }),
      one("Who should prepare dinner?", ["I will prepare it", "The person who sent this form", "A takeout restaurant"], { required: true }),
    ],
    ["The table", one("Preferred dinner time", ["6 pm", "7 pm", "8 pm"]), text("Your name")],
  ], "Submit vote", ["Your vote has been recorded", "The choice with the most votes will be tonight's dinner."], { kind: "tap" }),
  fresh("personal.group-takeout-order", "personal", "Group takeout order", ["order"], "Collect each person's meal choice and calculate the cost automatically.", "order", "personal", [
    [
      "Your meal",
      products("Which items would you like to order?", { "Chicken rice bowl": 12, "Veggie curry": 11, "Noodle soup": 13, "Spring rolls": 6, "Iced tea": 3 }, { required: true, key: "meal" }),
      one("Preferred spice level", ["Mild", "Medium", "Hot"]), calc("Your share of the bill", "bill", "ifempty({meal}, 0)"),
    ],
    ["Your name", text("Are there any ingredients to leave out?"), fullName("Name for the order")],
  ], "Submit order", ["Your order has been added", "We will place the group order once everyone has made a selection."], { also: ["food"] }),
  fresh("personal.bake-sale-order", "personal", "Bake sale order", ["order"], "Take orders before the sale so you know exactly how much to bake.", "order donation", "volunteers personal", [
    [
      "Your treats",
      products("Baked goods", { "Brownies, 6": 9, "Banana bread": 8, "Cookies, 12": 10, "Lemon cake": 18 }, { required: true, key: "treats" }),
      calc("Order total", "treat_total", "ifempty({treats}, 0)"),
    ],
    ["Pickup details", one("Preferred pickup time", ["Before the sale", "During the sale", "After 3 pm"], { required: true }), fullName("Your name"), phone()],
  ], "Place order", ["Your order has been received", "Your box will be ready for pickup, labeled with your name."], { also: ["food", "nonprofit"] }),
  fresh("personal.guest-book-note", "personal", "Guest book note", ["feedback"], "Collect a personal message, a favorite memory and a photo from every guest.", "feedback testimonial", "personal events", [
    [
      "Your note",
      text("How do you know them?", { required: true, key: "how", placeholder: "how you know them" }),
      text("Your favorite memory of them", { required: true, key: "memory", placeholder: "that road trip" }),
      text("Your wish for them", { required: true, key: "wish", placeholder: "many slow Sundays" }),
    ],
    ["Your name", fullName("Name"), file("A photo of you together")],
  ], "Sign the guest book", ["Thank you", "Your message will be included in the guest book."], { say: ["I'm {name}, and I know them from {how}.", "I'll always remember {memory}.", "I wish them {wish}."] }),
  fresh("personal.find-me-a-gift", "personal", "Find me a gift", ["request"], "Collect details about the recipient, budget and date so you can suggest gifts.", "product-finder", "personal marketing", [
    [
      "The gift",
      drop("Who is the gift for?", ["my partner", "a parent", "a friend", "a child", "a coworker"], { required: true, key: "who", placeholder: "who it's for" }),
      text("What are their interests?", { required: true, key: "love", placeholder: "gardening" }), num("Approximate budget", { required: true, key: "spend", placeholder: "50" }),
    ],
    ["Date and time", date("Date the gift is needed", { required: true, key: "day" }), email("Email")],
  ], "Request gift ideas", ["Your request has been received", "We will email you a short list of gift ideas."], { say: ["I need a gift for {who}, who loves {love}.", "I'd like to spend about ${spend}, and I need it by {day}.", "Send ideas to {email}."], also: ["ecommerce", "retail"] }),
  fresh("faith.church-lunch-order", "faith", "Church lunch order", ["order"], "Let members order lunch for after the service and pay on arrival.", "order", "volunteers", [
    [
      "Your lunch",
      products("Lunch choices", { "Chicken plate": 9, "Vegetable plate": 8, "Kids' plate": 5, "Slice of pie": 3 }, { required: true, key: "plates" }),
      calc("Total due at the table", "at_table", "ifempty({plates}, 0)"),
    ],
    ["Your seat", num("Number of seats needed", { required: true }), fullName("Name for the order"), phone()],
  ], "Order lunch", ["Your lunch order has been received", "Your meals will be ready in the hall after the service."]),
  fresh("faith.building-use-agreement", "faith", "Building use agreement", ["request"], "Collect event details, agreement to the building terms and a signature.", "terms rental", "operations volunteers", [
    ["Your event", text("Purpose of the event", { required: true }), range("Dates and times requested", { required: true }), num("Expected number of guests", { required: true })],
    [
      "Terms of use",
      terms("Building use terms", ["Please leave the rooms as you found them.", "The doors are locked by 10 pm.", "Candles may not be left unattended.", "Your group is responsible for the cost of any damage."]),
      text("Group or family name", { required: true }), fullName(), email("Email"), sign("Signature on behalf of your group"),
    ],
  ], "Sign and submit request", ["Your request has been received", "A member of our office will write to you to confirm the date."], { comes: "multi" }),
  fresh("faith.nursery-helper-schedule", "faith", "Nursery helper schedule", ["registration"], "Let nursery volunteers choose the services and age groups they can help with.", "volunteer signup", "volunteers", [
    [
      "Availability",
      times("Which services are you available to help with?", ["1st Sunday", "2nd Sunday", "3rd Sunday", "4th Sunday"], ["9 am", "11 am"], { required: true }),
      one("Preferred age group", ["Babies", "Toddlers", "Ages 3 to 5", "Any age group"], { required: true }),
    ],
    ["Your details", yesno("Have you completed a background check with us?", { required: true }), fullName(), email("Email"), phone()],
  ], "Submit availability", ["Thank you for volunteering", "We will send the schedule before the start of the month."], { comes: "multi" }),
  fresh("faith.ways-to-serve", "faith", "Ways to serve", ["registration"], "Learn which areas of service interest each member and how much time they can give.", "volunteer", "volunteers", [
    ["Areas of service", matrix("Would you like to help in these areas?", ["Greeting", "Music", "Children's ministry", "Meals for families", "Sound and screens", "Yard work"], ["Yes", "Yes, with training", "No"], { required: true })],
    ["Availability and skills", slider("Hours you can serve each month", 1, 20), text("Skills you would like to share"), fullName(), email("Email"), phone()],
  ], "Submit responses", ["Thank you for offering", "A team leader will call you this week."], { comes: "multi" }),
  fresh("faith.sunday-service-feedback", "faith", "Sunday service feedback", ["feedback"], "Gather feedback on the music, the message and the welcome at your service.", "feedback", "volunteers", [
    ["The service", smileys("How did you feel after the service?", { required: true }), stars("The music"), stars("The message"), stars("The welcome at the door")],
    ["Your comments", text("What was most meaningful to you?"), one("How long have you been attending?", ["This was my first visit", "Less than a year", "A year or more"])],
  ], "Submit feedback", ["Thank you for your feedback", "Our team reads every response on Monday."], { comes: "multi" }),
  fresh("faith.mission-trip-budget", "faith", "Mission trip budget", ["request"], "Estimate trip costs and calculate how much each person needs to raise.", "calculator", "volunteers finance", [
    [
      "The trip",
      slider("Number of travelers", 2, 60, { required: true, key: "people" }),
      slider("Airfare per person", 0, 2500, { required: true, format: "money", step: 50, key: "fly" }),
      slider("Meals and lodging per person", 0, 1500, { required: true, format: "money", step: 25, key: "stay" }),
      slider("Amount already raised", 0, 50000, { format: "money", step: 250, key: "raised" }),
    ],
    ["Remaining items", calc("Remaining amount per person", "each", "round(max({people} * ({fly} + {stay}) - {raised}, 0) / {people})"), email("Where should we send the budget plan?")],
  ], "Request budget plan", ["Your plan is on its way", "It includes suggestions for raising the remaining amount."], { kind: "sliders" }),
  fresh("sports.team-uniform-order", "sports", "Team uniform order", ["order"], "Collect uniform pieces, sizes and jersey numbers, with a total for each player.", "order", "operations", [
    [
      "The uniform",
      products("Uniform pieces", { "Home jersey": 38, "Away jersey": 38, "Shorts": 22, "Socks": 9 }, { required: true, key: "pieces" }),
      one("Player's size", ["Youth S", "Youth M", "Youth L", "Adult S", "Adult M", "Adult L"], { required: true }), num("Jersey number", { half: true }),
      text("Name on the back", { half: true }), calc("Uniform total", "kit_total", "ifempty({pieces}, 0)"),
    ],
    ["The player", text("Player's name and team", { required: true }), email("Email")],
  ], "Place uniform order", ["Your order has been received", "Uniforms will be distributed at the first practice."], { comes: "multi" }),
  fresh("sports.snack-bar-order", "sports", "Snack bar order", ["order"], "Let spectators order snacks ahead and choose when to pick them up.", "order", "volunteers", [
    [
      "Your order",
      products("Snack bar items", { "Hot dog": 4, "Nachos": 5, "Pretzel": 3, "Water": 2, "Hot chocolate": 3 }, { required: true, key: "snacks" }),
      calc("Order total", "snack_total", "ifempty({snacks}, 0)"),
    ],
    ["Pickup", text("Name for the order", { required: true }), one("Preferred pickup time", ["At halftime", "After the game"], { required: true })],
  ], "Place order", ["Your order has been received", "Please pick up your order at the window marked Orders."]),
  fresh("sports.practice-time-poll", "sports", "Practice time poll", ["survey"], "Ask parents which practice times and field suit their player best.", "poll", "operations volunteers", [
    [
      "The times",
      times("Times your player is available", WEEK, ["4 pm", "5:30 pm", "7 pm"], { required: true }),
      one("Which field is more convenient for you?", ["North field", "School gym", "No preference"]),
    ],
    ["Your player", text("Player's first name", { required: true }), one("Would you be available to help coach?", ["Yes", "Occasionally", "No"])],
  ], "Submit availability", ["Your availability has been received", "The coach will post the schedule by Friday."]),
  fresh("sports.field-safety-check", "sports", "Field safety check", ["feedback"], "Record a safety inspection of the field and its equipment before each game.", "inspection checklist", "operations", [
    ["The walk", matrix("Condition of each item", ["Goals are anchored", "Field is free of holes and glass", "Lines are clear", "First aid kit is fully stocked", "Lights are working"], ["Good", "Needs repair", "Not safe"], { required: true })],
    ["Your notes", text("Field inspected", { required: true }), files("Photos of any unsafe areas"), text("Inspected by", { required: true })],
  ], "Submit safety check", ["Your safety check has been received", "Items marked not safe are sent to the grounds team first."]),
  fresh("sports.coach-feedback", "sports", "Coach feedback", ["feedback"], "Let players and parents rate the coach at the end of the season.", "evaluation feedback", "operations", [
    [
      "Your coach",
      stars("Knowledge of the game", { required: true }), stars("Fair treatment of all players", { required: true }), stars("Enjoyable practices", { required: true }),
      stars("Communication with parents"),
    ],
    ["Your comments", one("Your role", ["Player", "Parent"], { required: true }), text("What should the coach continue doing?")],
  ], "Submit feedback", ["Thank you for your feedback", "Your coach will receive the ratings without any names attached."], { comes: "multi" }),
  fresh("education.yearbook-order", "education", "Yearbook order", ["order"], "Take orders for yearbooks, name stamping and page messages, with a total.", "order", "teachers", [
    [
      "Your yearbook",
      products("Yearbook options", { "Soft cover": 28, "Hard cover": 40, "Name on the cover": 6, "Quarter page message": 25 }, { required: true, key: "books" }),
      text("Name to be stamped on the cover"), calc("Order total", "year_total", "ifempty({books}, 0)"),
    ],
    ["The student", text("Student's name and grade", { required: true }), email("Parent email")],
  ], "Place yearbook order", ["Your yearbook order has been received", "Yearbooks arrive in the last week of school."]),
  fresh("education.book-fair-order", "education", "Book fair order", ["order"], "Let families order books from home for delivery to their child's class.", "order", "teachers volunteers", [
    [
      "Your books",
      products("Book selections", { "Picture book": 7, "Chapter book": 9, "Graphic novel": 12, "Activity book": 5, "Surprise book bag": 10 }, { required: true, key: "picks" }),
      calc("Order total", "book_total", "ifempty({picks}, 0)"),
    ],
    ["Your reader", text("Student's name and class", { required: true }), yesno("Would you like to donate a book to the class library?"), email("Email")],
  ], "Place book order", ["Your book order has been received", "Books will be sent home with students on Friday."]),
  fresh("education.school-lunch-order", "education", "School lunch order", ["order"], "Let parents order the week's school lunches and list foods their child avoids.", "order", "teachers operations", [
    [
      "This week",
      products("Lunches this week", { "Hot lunch": 4, "Salad box": 5, "Sandwich box": 4, "Milk": 1 }, { required: true, key: "lunches" }),
      many("Foods your child must avoid", ["Nuts", "Milk", "Eggs", "Wheat"]), calc("Lunch total", "lunch_total", "ifempty({lunches}, 0)"),
    ],
    ["Your child", text("Child's name and classroom", { required: true }), email("Email")],
  ], "Place lunch order", ["Your lunch order has been received", "Each lunch box will be labeled with your child's name."]),
  fresh("education.pickup-permission", "education", "Pickup permission", ["intake"], "Let parents authorize another person to pick up their child from school.", "consent", "teachers", [
    [
      "Pickup",
      text("Child's name", { required: true, key: "child", placeholder: "your child" }),
      text("Name of the authorized person", { required: true, key: "person", placeholder: "their name" }),
      text("Relationship to your child", { required: true, key: "tie", placeholder: "an aunt" }), range("Days authorized", { required: true, key: "days" }),
    ],
    ["Authorization", fullName("Parent or guardian"), sign("Parent signature")],
  ], "Give permission", ["Your permission has been recorded", "The office will ask for ID at every pickup."], { say: ["I'm {name}, and {person} may pick up {child} from school.", "This person is {tie}.", "This permission is valid for {days}."], comes: "multi" }),
  fresh("education.school-laptop-loan", "education", "School laptop loan", ["intake"], "Record a laptop loan, the accessories provided and agreement to the care terms.", "terms", "teachers it", [
    ["The laptop", text("Laptop tag number", { required: true }), matrix("Accessories provided", ["Charger", "Case", "Mouse"], ["Yes", "No"], { required: true })],
    [
      "Commitment",
      terms("Care and return terms", ["Keep food and drinks away from the laptop.", "Bring the laptop to school fully charged.", "Notify us the same day if the laptop is damaged or lost.", "Return the laptop at the end of the school year."]),
      text("Name of the student borrowing the laptop", { required: true }), sign("Student or parent signature"),
    ],
  ], "Sign loan agreement", ["Your laptop loan has been recorded", "Please keep this page, as it lists the items to be returned."], { copy: true }),
  fresh("education.study-group-times", "education", "Study group times", ["registration"], "Collect classmates' availability and study preferences to schedule a group.", "poll signup", "teachers", [
    [
      "Availability",
      times("Times you are available to study", WEEK, ["Morning", "After class", "Evening"], { required: true }),
      one("Preferred study location", ["Library", "Online", "Cafe"], { required: true }),
    ],
    ["Course details", text("Class you are studying for", { required: true }), slider("How prepared do you feel?", 0, 10), text("First name"), email("Email")],
  ], "Join study group", ["You have joined the study group", "You will receive a message with details of the first meeting."], { comes: "multi" }),
  fresh("education.true-or-false", "education", "True or false", ["survey"], "Check students' understanding of the last lesson with true or false statements.", "knowledge checklist", "teachers", [
    ["True or false", matrix("Is each statement true or false?", ["Plants make food from sunlight", "Water boils at one temperature everywhere", "The moon makes its own light", "Sound travels faster in water than in air"], ["True", "False", "Not sure"], { required: true })],
    ["Reason", long("Choose one statement and explain your answer"), text("Student name", { required: true })],
  ], "Submit answers", ["Your answers have been submitted", "We will review the answers together in class."]),
  fresh("education.fill-in-the-blanks", "education", "Fill in the blanks", ["survey"], "Check what students remember by having them complete a short passage.", "knowledge quiz", "teachers", [
    [
      "The story",
      text("Capital city", { required: true, key: "a", placeholder: "city" }),
      drop("Century", ["17th", "18th", "19th", "20th"], { required: true, key: "b", placeholder: "which" }),
      text("Invention", { required: true, key: "c", placeholder: "invention" }), text("What did it change?", { required: true, key: "d", placeholder: "what it changed" }),
    ],
    ["Your name", fullName("Student name")],
  ], "Submit answers", ["Your answers have been submitted", "Your teacher will share the completed passage."], { say: ["The fair opened in {a} in the {b} century.", "Everyone came to see the {c}.", "It changed {d} forever."] }),
  fresh("education.class-trip-money", "education", "Class trip registration", ["registration"], "Register students for a trip, choose a payment plan and invite parent helpers.", "registration payment", "teachers", [
    [
      "The trip",
      one("Will your child attend the trip?", ["Yes", "No"], { required: true }),
      one("Preferred payment option", ["One full payment", "Three installments", "Request for financial assistance"], { required: true }),
      one("Would you be available to help on the trip?", ["Yes", "Maybe", "No"]),
    ],
    ["Your child", text("Child's name", { required: true }), text("Medicine needed during the trip"), email("Email"), phone()],
  ], "Submit registration", ["Your response has been received", "We will send the packing list one week before the trip."], { kind: "tap", comes: "multi" }),
  fresh("education.science-fair-judging", "education", "Science fair judging", ["feedback"], "Score every science fair project against the same criteria.", "evaluation", "teachers events", [
    [
      "The project",
      text("Project number", { required: true }), scale("The question is clear", "Not yet", "Completely clear", { required: true }),
      scale("The experiment was fair", "Not yet", "Very fair", { required: true }), scale("The student can explain the project", "Needs practice", "Very confidently", { required: true }),
      scale("The board is easy to read", "Difficult", "Easy"),
    ],
    ["Your comments", long("Encouraging feedback for the student"), text("Judge's name")],
  ], "Submit scores", ["Your scores have been received", "You may now continue to the next project."], { comes: "multi" }),
  fresh("events.hackathon-judge-sheet", "events", "Hackathon judge sheet", ["feedback"], "Let judges score each team's idea, design and presentation after the demo.", "evaluation scorecard", "events", [
    [
      "The demo",
      text("Team name", { required: true }), stars("Idea", { required: true }), stars("Functionality", { required: true }), stars("Design", { required: true }),
      stars("Presentation", { required: true }),
    ],
    ["Your comments", yesno("Would you use this product?"), text("Suggestions for the team")],
  ], "Submit scores", ["Your scores have been submitted", "Winners will be selected once every team has presented."], { comes: "multi" }),
  fresh("events.costume-contest-vote", "events", "Costume contest vote", ["survey"], "Let guests vote for their favorite costumes in three categories.", "poll party", "events personal", [
    [
      "Your votes",
      drop("Best costume", ["Number 1", "Number 2", "Number 3", "Number 4", "Number 5"], { required: true }),
      drop("Funniest costume", ["Number 1", "Number 2", "Number 3", "Number 4", "Number 5"], { required: true }),
      drop("Best homemade costume", ["Number 1", "Number 2", "Number 3", "Number 4", "Number 5"]),
    ],
    ["Additional comments", thumbs("Would you like us to hold this contest again next year?")],
  ], "Submit votes", ["Your votes have been recorded", "Winners will be called to the stage at 9."]),
  fresh("events.lost-and-found", "events", "Lost and found", ["request"], "Let guests report a lost item with a description, photo and last known location.", "report request", "events support", [
    [
      "Lost item",
      one("Type of item", ["Clothing", "Phone", "Keys", "Bag", "Other"], { required: true }), text("Please describe the item", { required: true }),
      text("Where did you last have it?"), file("Photo of the item, if available"),
    ],
    ["Contact details", fullName(), phone("Phone", { required: true }), email("Email")],
  ], "Submit report", ["Your report has been received", "If we find your item, we will call you the same day."], { comes: "multi" }),
  fresh("nonprofit.raffle-ticket-order", "nonprofit", "Raffle ticket order", ["order"], "Sell raffle tickets online and keep a record of every buyer.", "order donation", "volunteers finance", [
    [
      "Your tickets",
      products("Raffle tickets", { "One ticket": 5, "Strip of five": 20, "Book of twenty": 60 }, { required: true, key: "strips" }),
      one("Preferred prize", ["The weekend away", "The bike", "The gift basket", "Any prize"]), calc("Ticket total", "raffle_total", "ifempty({strips}, 0)"),
    ],
    ["Your details", fullName("Name for the tickets"), phone("Phone number to notify you if you win", { required: true })],
  ], "Order tickets", ["Your ticket order has been received", "Winners will be drawn on the last day of the event."]),
  fresh("nonprofit.grant-budget-by-line", "nonprofit", "Grant budget by line", ["application"], "Collect an itemized budget showing how grant funds would be used.", "grant", "finance founders", [
    [
      "The budget",
      rows("Budget items", ["Item", "Cost:number", "Reason needed"], "Add an item", { required: true, max: 20 }),
      money("Total amount requested", { required: true, half: true }), money("Funds already secured", { half: true }),
    ],
    ["Your organization", text("Name of your organization", { required: true }), file("Quotes or price estimates"), email("Email")],
  ], "Submit budget", ["Your budget has been received", "We will write to you if any item needs more detail."], { comes: "multi" }),
  fresh("nonprofit.grant-size-request", "nonprofit", "Grant size request", ["application"], "Collect the amount, reach and timeline of a project before a full application.", "grant qualify", "founders finance", [
    [
      "Funding request",
      slider("Amount requested", 500, 50000, { required: true, format: "money", step: 500 }), slider("Number of people the project would help", 5, 5000, { required: true, step: 5 }),
      slider("Months needed to use the funds", 1, 36, { required: true, unit: "months" }),
    ],
    ["Your project", text("Brief description of the project", { required: true }), fullName(), email("Email")],
  ], "Submit inquiry", ["Thank you for your inquiry", "Within a week, we will let you know which grant is suitable."], { comes: "multi" }),
  fresh("nonprofit.food-pantry-pickup", "nonprofit", "Food pantry pickup", ["registration"], "Let families reserve a pickup time and request the items they need.", "registration", "volunteers care", [
    ["Your pickup", times("Which pickup times are convenient for you?", ["Tue", "Thu", "Sat"], ["10 am", "1 pm", "5 pm"], { required: true }), slider("Number of people in your household", 1, 12, { required: true })],
    [
      "Requirements",
      many("Items you would find helpful", ["Baby food", "Diapers", "Vegetarian food", "Pet food"]), text("First name", { required: true }),
      phone("Phone number for a reminder"),
    ],
  ], "Reserve pickup time", ["Your pickup time has been reserved", "Please come to the side door, and we will carry your items to your car."]),
  fresh("hospitality.breakfast-to-your-room", "hospitality", "Breakfast to your room", ["order"], "Let guests order breakfast to their room and choose a delivery time.", "order", "operations", [
    [
      "Your breakfast",
      products("Breakfast selections", { "Eggs and toast": 12, "Pancakes": 11, "Fruit and yogurt": 9, "Pot of coffee": 5, "Orange juice": 4 }, { required: true, key: "tray" }),
      one("Preferred delivery time", ["7:00", "7:30", "8:00", "8:30", "9:00"], { required: true }), calc("Total charged to your room", "tray_total", "ifempty({tray}, 0)"),
    ],
    ["Your room", text("Room number", { required: true }), text("Allergies or special requests")],
  ], "Place breakfast order", ["Your breakfast order has been received", "We will deliver breakfast to your room at the time you selected."], { also: ["food"] }),
  fresh("hospitality.slide-your-stay", "hospitality", "Guest stay rating", ["feedback"], "Let guests rate their sleep, cleanliness, quiet and likelihood of returning.", "feedback csat", "operations success", [
    [
      "Your room",
      slider("How well did you sleep?", 0, 10, { required: true }), slider("How clean was your room?", 0, 10, { required: true }),
      slider("How quiet was your room?", 0, 10, { required: true }),
    ],
    ["Your stay", slider("How likely are you to stay with us again?", 0, 100, { required: true, step: 10, unit: "%" }), text("What could we improve?")],
  ], "Submit rating", ["Thank you for your feedback", "Our manager will read your comments before noon."]),
  fresh("food.weekly-supply-order", "food", "Weekly supply order", ["order"], "Collect supply needs from each kitchen station for one weekly order.", "order purchase-request", "operations", [
    [
      "Low stock",
      table("Quantities on hand and to order", ["Produce", "Meat", "Dairy", "Dry goods", "Paper goods"], ["On hand", "To order"], { required: true }),
      rows("Additional items", ["Item", "Amount"], "Add an item"),
    ],
    ["Delivery details", date("Date needed", { required: true, half: true }), text("Completed by", { required: true, half: true })],
  ], "Submit supply order", ["Your supply order has been submitted", "The buyer will receive it before the morning call."]),
];
