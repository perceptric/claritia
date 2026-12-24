// Wave 5 (docs/diverse-forms-plan.md Part 4). Everyday life: homes, friends, clubs, schools and faith groups.
// Each names its pages beside their questions, and asks for contact details last.
import type { FormTemplate } from "../types.ts";
import { fullName, email, phone, text, long, num, money, one, many, drop, yesno, agree, matrix, stars, scale, date, range, file, files, sign, products, table, rows, DAYS, WEEK, times, smileys, thumbs, slider, terms, fresh } from "./build.ts";
import { calc } from "./calcKit.ts";

export const WAVE5_EVERYDAY: FormTemplate[] = [
  fresh("personal.game-night-planner", "personal", "Game night planner", ["registration"], "Find a night that works, and see who brings which game.", "poll party", "personal", [
    ["The night", times("Nights you could play", WEEK, ["6 pm", "7 pm", "8 pm"], { required: true }), one("How late can you stay?", ["Until 9", "Until 11", "Until we drop"])],
    ["What you'll bring", text("A game you'd bring"), many("Snacks you could bring", ["Chips", "Something sweet", "Drinks", "Dinner"]), fullName("Your name")],
  ], "I'm in", ["See you there", "We'll share the night that works for the most people."]),
  fresh("personal.family-visit-planner", "personal", "Family visit planner", ["registration"], "Pick the days you can come, and who's traveling with you.", "poll rsvp", "personal", [
    [
      "Your visit",
      times("Days you could be here", ["Week 1", "Week 2", "Week 3", "Week 4"], ["Weekdays", "The weekend"], { required: true }),
      slider("Nights you'd stay", 0, 14, { required: true }),
    ],
    ["Who's coming", rows("Everyone who's coming", ["Name", "Age:number", "Foods to avoid"], "Add someone"), yesno("Do you need a ride from the airport?"), fullName("Your name")],
  ], "Send my days", ["Can't wait to see you", "We'll write back once the dates are set."]),
  fresh("personal.carpool-sign-up", "personal", "Carpool sign-up", ["registration"], "Match drivers and riders by the days and seats they have.", "signup poll", "personal volunteers", [
    [
      "Your days",
      one("Can you drive?", ["Yes", "Some days", "I need a ride"], { required: true }), times("Days that work", DAYS, ["Drop-off", "Pickup"], { required: true }),
      slider("Open seats in your car", 0, 7),
    ],
    ["Your details", text("Street or stop to pick up from", { required: true }), fullName("Your name"), phone("Phone", { required: true })],
  ], "Join the carpool", ["You're in the carpool", "Look out for a text with the first week's plan."], { comes: "multi" }),
  fresh("personal.chore-chart", "personal", "Chore chart", ["intake"], "One table for who does what this week.", "tracking", "personal", [
    [
      "This week",
      table("Who's doing what?", ["Dishes", "Trash", "Bathroom", "Floors", "Groceries"], ["Name", "Day"], { required: true }),
      one("Swap jobs next week?", ["Yes, swap", "Keep them"]),
    ],
    ["Anything else", text("A chore we forgot"), fullName("Filled in by")],
  ], "Save the chart", ["The week is set", "Everyone at home can see who has which job."]),
  fresh("personal.shared-trip-costs", "personal", "Shared trip costs", ["request"], "Each person adds what they paid, so splitting it is easy.", "expense tracking", "personal", [
    ["What you paid", rows("Things you paid for", ["What", "Amount:number", "For how many:number"], "Add a cost", { required: true, max: 20 }), files("Photos of receipts")],
    ["Paying you back", one("Best way to pay you back", ["Bank transfer", "Payment app", "Cash"], { required: true }), fullName("Your name")],
  ], "Add my costs", ["Got it", "We'll share the split when everyone has added theirs."]),
  fresh("personal.camping-packing-list", "personal", "Camping packing list", ["registration"], "See what's packed, what's missing and who can lend it.", "checklist", "personal", [
    ["The list", matrix("Do you have these?", ["Tent", "Sleeping bag", "Cooler", "Camp stove", "Headlamp", "First aid kit"], ["Packed", "Could borrow", "Still need"], { required: true })],
    ["Sharing", text("Something you could lend"), one("Where do you sleep best?", ["In a tent", "In the car", "In a cabin"]), fullName("Your name")],
  ], "Send my list", ["Nice packing", "We'll match what's missing with what others can lend."]),
  fresh("personal.shared-house-agreement", "personal", "Shared house agreement", ["intake"], "House rules in plain words, signed by everyone who lives there.", "terms", "personal", [
    [
      "The rules",
      terms("How we live together", ["Rent and bills are paid by the first of the month.", "Dishes are washed the same day.", "Guests can stay up to three nights in a row.", "Quiet starts at 11 pm on weeknights.", "Give 30 days' notice before you move out."]),
      text("A rule you'd add"),
    ],
    [
      "Sign here",
      text("Your room", { required: true, half: true }), date("Moving in on", { half: true }), fullName("Your name"), agree("I'll keep to the house rules."),
      sign("Your signature"),
    ],
  ], "Sign", ["Welcome home", "Everyone gets a copy of the signed rules."], { copy: true, comes: "multi" }),
  fresh("personal.lending-agreement", "personal", "Lending agreement", ["intake"], "Lend a tool, a car or some money, and keep it friendly.", "terms", "personal", [
    ["What's being lent", text("What are you borrowing?", { required: true }), range("From when to when?", { required: true }), long("What shape is it in now?"), files("Photos of it")],
    [
      "The promise",
      terms("What we agree", ["It comes back on time, in the same shape.", "If it breaks, the borrower fixes or replaces it.", "If plans change, we talk first."]),
      fullName("Borrower's name"), text("Lender's name", { required: true }), sign("Borrower's signature"),
    ],
  ], "Agree and sign", ["All settled", "You both have a record, so nobody has to remember."], { copy: true, comes: "multi" }),
  fresh("personal.pet-sitting-agreement", "personal", "Pet sitting agreement", ["intake"], "Feeding, walks and vet permission, with a signature.", "terms consent", "personal", [
    [
      "Your pet",
      text("Name of your pet", { required: true }), table("Meals", ["Breakfast", "Dinner"], ["Food", "How much"], { required: true }),
      text("Medicine, and when to give it"),
    ],
    [
      "If something happens",
      text("Your vet and their number", { required: true }),
      terms("What the sitter may do", ["Take the pet to the vet if it's sick or hurt.", "Spend up to $300 on care before calling you.", "Share a key only with people you name here."]),
      sign("Owner's signature"),
    ],
  ], "Sign and send", ["Your sitter is ready", "They'll have these notes with them the whole time."], { also: ["pets"] }),
  fresh("personal.movie-night-ratings", "personal", "Movie night ratings", ["feedback"], "Rate the film before the popcorn's gone.", "feedback poll", "personal", [
    [
      "The film",
      text("What did we watch?", { required: true }), stars("The story", { required: true }), stars("The acting", { required: true }),
      stars("The ending", { required: true }),
    ],
    ["Next time", one("Pick the next kind of film", ["Comedy", "Mystery", "Action", "A classic"]), text("Your name")],
  ], "Send my ratings", ["Thanks", "The scores decide who picks next time."], { comes: "multi" }),
  fresh("personal.cook-off-score-sheet", "personal", "Cook-off score sheet", ["feedback"], "One sheet per dish, so the judging stays fair.", "evaluation scorecard", "personal events", [
    [
      "The dish",
      text("Number on the dish", { required: true }), scale("Taste", "Not for me", "I want seconds", { required: true }),
      scale("Looks", "Plain", "Like a restaurant", { required: true }), scale("Heat", "Mild", "Call for help"),
    ],
    ["Your vote", yesno("Would you ask for the recipe?"), text("A word for the cook")],
  ], "Turn in my scores", ["Scores are in", "The winner is announced after the last dish."], { also: ["food"], comes: "multi" }),
  fresh("personal.guess-the-number", "personal", "Guess the number", ["survey"], "Guess how many are in the jar, and who comes closest wins.", "quiz party", "personal events", [
    [
      "Your guesses",
      slider("How many candies are in the jar?", 0, 1000, { required: true }), slider("How many miles to the moon, in thousands?", 0, 500, { required: true }),
      slider("How old is the host's car?", 0, 40, { required: true, unit: "years" }),
    ],
    ["Your name", fullName("Name for the winners' board")],
  ], "Lock in my guesses", ["Your guesses are in", "We'll read out the answers at the end of the party."]),
  fresh("personal.how-adventurous-are-you", "personal", "How adventurous are you?", ["survey"], "Six sliders for a table of friends to compare.", "personality", "personal", [
    [
      "Food and trips",
      slider("Spicy food", 0, 10, { required: true, help: "0 is no thanks, 10 is the hottest one." }), slider("Trips with no plan", 0, 10, { required: true }),
      slider("Cold water swims", 0, 10, { required: true }),
    ],
    [
      "People and nights out",
      slider("Talking to strangers", 0, 10, { required: true }), slider("Karaoke", 0, 10, { required: true }),
      slider("Rides that go upside down", 0, 10, { required: true }), text("Name on your card"),
    ],
  ], "See my card", ["Your card is ready", "Compare it with a friend and find out who jumps first."], { comes: "multi" }),
  fresh("personal.party-theme-picker", "personal", "Party theme picker", ["survey"], "Let the guests choose the theme with a few taps.", "poll party personality", "personal events", [
    [
      "The theme",
      one("Which party would you go to?", ["Garden lunch", "Disco", "Movie stars", "Beach at night"], { required: true }),
      one("What would you wear?", ["Something shiny", "A costume", "Jeans", "Whatever's clean"], { required: true }),
      one("Your song", ["Something from the 80s", "Latin", "Hip hop", "A slow one"]),
    ],
    ["The food", one("On your plate", ["Tacos", "Pizza", "Finger food", "Cake first"], { required: true }), text("An idea nobody's thought of")],
  ], "Send my picks", ["Thanks for voting", "The theme goes out with the invitation."]),
  fresh("personal.whats-for-dinner", "personal", "What's for dinner?", ["survey"], "Settle tonight's dinner in three taps.", "poll", "personal", [
    [
      "Tonight",
      one("What sounds good?", ["Something warm", "Something fresh", "Something fried", "Breakfast for dinner"], { required: true }),
      one("Who's cooking?", ["Me", "You", "The takeout place"], { required: true }),
    ],
    ["The table", one("What time?", ["6", "7", "8"]), text("Who's asking?")],
  ], "Send my vote", ["Dinner is decided", "Well, almost. The most votes win."], { kind: "tap" }),
  fresh("personal.group-takeout-order", "personal", "Group takeout order", ["order"], "Everyone picks their own meal, and the total adds itself up.", "order", "personal", [
    [
      "Your meal",
      products("What are you having?", { "Chicken rice bowl": 12, "Veggie curry": 11, "Noodle soup": 13, "Spring rolls": 6, "Iced tea": 3 }, { required: true, key: "meal" }),
      one("How spicy?", ["Mild", "Medium", "Hot"]), calc("Your part of the bill", "bill", "ifempty({meal}, 0)"),
    ],
    ["Your name", text("Anything to leave out?"), fullName("Name for your bag")],
  ], "Add my order", ["Order added", "We'll call it in when everyone has picked."], { also: ["food"] }),
  fresh("personal.bake-sale-order", "personal", "Bake sale order", ["order"], "Take orders before the sale, and bake only what's needed.", "order donation", "volunteers personal", [
    [
      "Your treats",
      products("Baked for you", { "Brownies, 6": 9, "Banana bread": 8, "Cookies, 12": 10, "Lemon cake": 18 }, { required: true, key: "treats" }),
      calc("Treats total", "treat_total", "ifempty({treats}, 0)"),
    ],
    ["Picking up", one("When will you pick up?", ["Before the sale", "During the sale", "After 3 pm"], { required: true }), fullName("Your name"), phone()],
  ], "Place my order", ["Your order is in", "We'll have your box ready with your name on it."], { also: ["food", "nonprofit"] }),
  fresh("personal.guest-book-note", "personal", "Guest book note", ["feedback"], "A few warm lines from every guest.", "feedback testimonial", "personal events", [
    [
      "Your note",
      text("How you know them", { required: true, key: "how", placeholder: "how you know them" }),
      text("A favorite memory", { required: true, key: "memory", placeholder: "that road trip" }),
      text("A wish for them", { required: true, key: "wish", placeholder: "many slow Sundays" }),
    ],
    ["Your name", fullName("Name"), file("A photo together")],
  ], "Sign the guest book", ["Thank you", "Your note goes in the book with everyone else's."], { say: ["I'm {name}, and I know them from {how}.", "I'll always remember {memory}.", "I wish them {wish}."] }),
  fresh("personal.find-me-a-gift", "personal", "Find me a gift", ["request"], "Fill in the blanks, and we'll write back with ideas.", "product-finder", "personal marketing", [
    [
      "The gift",
      drop("Who it's for", ["my partner", "a parent", "a friend", "a child", "a coworker"], { required: true, key: "who", placeholder: "who it's for" }),
      text("What they love", { required: true, key: "love", placeholder: "gardening" }), num("What you'd spend", { required: true, key: "spend", placeholder: "50" }),
    ],
    ["When", date("The big day", { required: true, key: "day" }), email("Email")],
  ], "Find me ideas", ["We're on it", "Look for a short list of ideas in your inbox."], { say: ["I need a gift for {who}, who loves {love}.", "I'd like to spend about ${spend}, and I need it by {day}.", "Send ideas to {email}."], also: ["ecommerce", "retail"] }),
  fresh("faith.church-lunch-order", "faith", "Church lunch order", ["order"], "Order lunch for after the service, and pay when you get there.", "order", "volunteers", [
    [
      "Your lunch",
      products("After the service", { "Chicken plate": 9, "Vegetable plate": 8, "Kids' plate": 5, "Slice of pie": 3 }, { required: true, key: "plates" }),
      calc("To pay at the table", "at_table", "ifempty({plates}, 0)"),
    ],
    ["Your seat", num("Seats at the table", { required: true }), fullName("Name for the order"), phone()],
  ], "Order lunch", ["See you at lunch", "Your plates will be waiting in the hall."]),
  fresh("faith.building-use-agreement", "faith", "Building use agreement", ["request"], "Lend the hall with clear terms and a signature.", "terms rental", "operations volunteers", [
    ["Your event", text("What will you use the hall for?", { required: true }), range("Dates and times you need it", { required: true }), num("People you expect", { required: true })],
    [
      "The terms",
      terms("Using our building", ["Leave the rooms as you found them.", "Doors are locked by 10 pm.", "No candles without someone watching them.", "Your group pays for anything that breaks."]),
      text("Group or family name", { required: true }), fullName(), email("Email"), sign("Signed for your group"),
    ],
  ], "Sign and request", ["We have your request", "Someone from the office will write to confirm the date."], { comes: "multi" }),
  fresh("faith.nursery-helper-schedule", "faith", "Nursery helper schedule", ["registration"], "Helpers pick the services they can cover.", "volunteer signup", "volunteers", [
    [
      "Your Sundays",
      times("Services you could help with", ["1st Sunday", "2nd Sunday", "3rd Sunday", "4th Sunday"], ["9 am", "11 am"], { required: true }),
      one("Which ages suit you?", ["Babies", "Toddlers", "Ages 3 to 5", "Any"], { required: true }),
    ],
    ["Your details", yesno("Have you had a background check with us?", { required: true }), fullName(), email("Email"), phone()],
  ], "Sign me up", ["Thank you", "We'll send the schedule before the month starts."], { comes: "multi" }),
  fresh("faith.ways-to-serve", "faith", "Ways to serve", ["registration"], "People tick what they'd enjoy, and you see where each one fits.", "volunteer", "volunteers", [
    ["What you'd enjoy", matrix("Would you like to help with these?", ["Greeting", "Music", "Kids", "Meals for families", "Sound and screens", "Yard work"], ["Yes", "Teach me", "No"], { required: true })],
    ["Your time", slider("Hours a month you'd like to give", 1, 20), text("A skill you'd love to share"), fullName(), email("Email"), phone()],
  ], "Send my answers", ["Thank you for offering", "A team leader will call you this week."], { comes: "multi" }),
  fresh("faith.sunday-service-feedback", "faith", "Sunday service feedback", ["feedback"], "A short, kind check on how the service went.", "feedback", "volunteers", [
    ["The service", smileys("How did you feel when you left?", { required: true }), stars("The music"), stars("The message"), stars("The welcome at the door")],
    ["Your words", text("Something that stayed with you"), one("How long have you been coming?", ["First time", "Under a year", "Longer"])],
  ], "Send my feedback", ["Thank you", "Our team reads every note on Monday."], { comes: "multi" }),
  fresh("faith.mission-trip-budget", "faith", "Mission trip budget", ["request"], "Slide the cost, and see what each person needs to raise.", "calculator", "volunteers finance", [
    [
      "The trip",
      slider("People going", 2, 60, { required: true, key: "people" }),
      slider("Flights for each person", 0, 2500, { required: true, format: "money", step: 50, key: "fly" }),
      slider("Food and beds for each person", 0, 1500, { required: true, format: "money", step: 25, key: "stay" }),
      slider("Already raised", 0, 50000, { format: "money", step: 250, key: "raised" }),
    ],
    ["What's left", calc("Each person still needs", "each", "round(max({people} * ({fly} + {stay}) - {raised}, 0) / {people})"), email("Where should we send the plan?")],
  ], "Send the plan", ["Your plan is on its way", "It comes with a few ideas for raising the rest."], { kind: "sliders" }),
  fresh("sports.team-uniform-order", "sports", "Team uniform order", ["order"], "Sizes, numbers and extras, with the total for each player.", "order", "operations", [
    [
      "The uniform",
      products("Uniform pieces", { "Home jersey": 38, "Away jersey": 38, "Shorts": 22, "Socks": 9 }, { required: true, key: "pieces" }),
      one("Player's size", ["Youth S", "Youth M", "Youth L", "Adult S", "Adult M", "Adult L"], { required: true }), num("Jersey number", { half: true }),
      text("Name on the back", { half: true }), calc("Uniform total", "kit_total", "ifempty({pieces}, 0)"),
    ],
    ["The player", text("Player and team", { required: true }), email("Email")],
  ], "Order the uniform", ["Order received", "We'll hand out uniforms at the first practice."], { comes: "multi" }),
  fresh("sports.snack-bar-order", "sports", "Snack bar order", ["order"], "Order at halftime, skip the line.", "order", "volunteers", [
    [
      "Your order",
      products("From the snack bar", { "Hot dog": 4, "Nachos": 5, "Pretzel": 3, "Water": 2, "Hot chocolate": 3 }, { required: true, key: "snacks" }),
      calc("Snack total", "snack_total", "ifempty({snacks}, 0)"),
    ],
    ["Pickup", text("Name on the bag", { required: true }), one("Ready when?", ["At halftime", "After the game"], { required: true })],
  ], "Order", ["Your snacks are on the way", "Pick them up at the window marked Orders."]),
  fresh("sports.practice-time-poll", "sports", "Practice time poll", ["survey"], "Parents mark the times that work, and you see the best one.", "poll", "operations volunteers", [
    [
      "The times",
      times("Times your player can make", WEEK, ["4 pm", "5:30 pm", "7 pm"], { required: true }),
      one("Which field is easier for you?", ["North field", "School gym", "Either one"]),
    ],
    ["Your player", text("Player's first name", { required: true }), one("Could you help coach?", ["Yes", "Now and then", "No"])],
  ], "Send my times", ["Thanks", "The coach will post the schedule by Friday."]),
  fresh("sports.field-safety-check", "sports", "Field safety check", ["feedback"], "Walk the field before the game and mark each spot.", "inspection checklist", "operations", [
    ["The walk", matrix("How does it look?", ["Goals are anchored", "No holes or glass", "Lines are clear", "First aid kit is full", "Lights work"], ["Good", "Needs a fix", "Not safe"], { required: true })],
    ["Your notes", text("Which field?", { required: true }), files("Photos of anything unsafe"), text("Checked by", { required: true })],
  ], "Turn in the check", ["Check complete", "Anything marked unsafe goes to the grounds team first."]),
  fresh("sports.coach-feedback", "sports", "Coach feedback", ["feedback"], "Players and parents rate the season with their coach.", "evaluation feedback", "operations", [
    [
      "Your coach",
      stars("Knows the game", { required: true }), stars("Treats everyone fairly", { required: true }), stars("Makes practice fun", { required: true }),
      stars("Keeps parents posted"),
    ],
    ["Your words", one("I'm a", ["Player", "Parent"], { required: true }), text("One thing to keep doing")],
  ], "Send feedback", ["Thank you", "Your coach gets the scores with no names on them."], { comes: "multi" }),
  fresh("education.yearbook-order", "education", "Yearbook order", ["order"], "Books, ads and name stamping, with the total at the end.", "order", "teachers", [
    [
      "Your yearbook",
      products("Yearbook choices", { "Soft cover": 28, "Hard cover": 40, "Name on the cover": 6, "Quarter page message": 25 }, { required: true, key: "books" }),
      text("Name to stamp on the cover"), calc("Yearbook total", "year_total", "ifempty({books}, 0)"),
    ],
    ["The student", text("Student and grade", { required: true }), email("Parent email")],
  ], "Order my yearbook", ["You're on the list", "Books arrive in the last week of school."]),
  fresh("education.book-fair-order", "education", "Book fair order", ["order"], "Let families order from home and send the books to class.", "order", "teachers volunteers", [
    [
      "Your books",
      products("Book fair picks", { "Picture book": 7, "Chapter book": 9, "Graphic novel": 12, "Activity book": 5, "Mystery bag": 10 }, { required: true, key: "picks" }),
      calc("Book total", "book_total", "ifempty({picks}, 0)"),
    ],
    ["Your reader", text("Reader's name and class", { required: true }), yesno("Buy one for the class library too?"), email("Email")],
  ], "Order books", ["Happy reading", "The books go home in backpacks on Friday."]),
  fresh("education.school-lunch-order", "education", "School lunch order", ["order"], "Pick the week's lunches in one go.", "order", "teachers operations", [
    [
      "This week",
      products("Lunches this week", { "Hot lunch": 4, "Salad box": 5, "Sandwich box": 4, "Milk": 1 }, { required: true, key: "lunches" }),
      many("Foods your child can't have", ["Nuts", "Milk", "Eggs", "Wheat"]), calc("Lunch total", "lunch_total", "ifempty({lunches}, 0)"),
    ],
    ["Your child", text("Child's name and room", { required: true }), email("Email")],
  ], "Send the lunch order", ["Lunch is sorted", "We'll put your child's name on each box."]),
  fresh("education.pickup-permission", "education", "Pickup permission", ["intake"], "Say who may pick up your child, in one signed sentence.", "consent", "teachers", [
    [
      "Pickup",
      text("Child", { required: true, key: "child", placeholder: "your child" }),
      text("Who may pick them up", { required: true, key: "person", placeholder: "their name" }),
      text("How they know your child", { required: true, key: "tie", placeholder: "an aunt" }), range("Which days", { required: true, key: "days" }),
    ],
    ["Sign here", fullName("Parent or guardian"), sign("Parent signature")],
  ], "Give permission", ["Permission saved", "The office asks for ID at pickup, every time."], { say: ["I'm {name}, and {person} may pick up {child} from school.", "They're {tie}.", "This is good for {days}."], comes: "multi" }),
  fresh("education.school-laptop-loan", "education", "School laptop loan", ["intake"], "Lend a laptop with rules a family can follow.", "terms", "teachers it", [
    ["The laptop", text("Tag number on the laptop", { required: true }), matrix("Handed over with it", ["Charger", "Case", "Mouse"], ["Yes", "No"], { required: true })],
    [
      "The promise",
      terms("Taking care of it", ["Keep food and drinks away from it.", "Bring it to school charged.", "Tell us the same day if it breaks or gets lost.", "It comes back at the end of the year."]),
      text("Student borrowing it", { required: true }), sign("Student or parent signature"),
    ],
  ], "Sign it out", ["The laptop is yours to use", "Keep this page, since it lists what comes back."], { copy: true }),
  fresh("education.study-group-times", "education", "Study group times", ["registration"], "Classmates mark when they're free, and the group sets itself.", "poll signup", "teachers", [
    [
      "When",
      times("Times you could study", WEEK, ["Morning", "After class", "Night"], { required: true }),
      one("Where do you study best?", ["Library", "Online", "A noisy cafe"], { required: true }),
    ],
    ["What", text("The class you're studying for", { required: true }), slider("How ready do you feel?", 0, 10), text("First name"), email("Email")],
  ], "Join the group", ["You're in", "Watch for a message with the first meeting."], { comes: "multi" }),
  fresh("education.true-or-false", "education", "True or false", ["survey"], "A quick check on what stuck from the last lesson.", "knowledge checklist", "teachers", [
    ["True or false", matrix("Mark each one", ["Plants make food from sunlight", "Water boils at the same heat everywhere", "The moon makes its own light", "Sound travels faster in water than in air"], ["True", "False", "Not sure"], { required: true })],
    ["Why?", long("Pick one and say how you know"), text("Student name", { required: true })],
  ], "Hand it in", ["Handed in", "We'll go over the answers together in class."]),
  fresh("education.fill-in-the-blanks", "education", "Fill in the blanks", ["survey"], "A short recall quiz that reads like a page from the book.", "knowledge quiz", "teachers", [
    [
      "The story",
      text("A capital city", { required: true, key: "a", placeholder: "city" }),
      drop("A century", ["17th", "18th", "19th", "20th"], { required: true, key: "b", placeholder: "which" }),
      text("An invention", { required: true, key: "c", placeholder: "invention" }), text("What it changed", { required: true, key: "d", placeholder: "what it changed" }),
    ],
    ["Your name", fullName("Student name")],
  ], "Check my work", ["Nice work", "Your teacher will share the finished story."], { say: ["The fair opened in {a} in the {b} century.", "Everyone came to see the {c}.", "It changed {d} for good."] }),
  fresh("education.class-trip-money", "education", "Class trip money", ["registration"], "Sign up, pick a payment plan and tell us who can help.", "registration payment", "teachers", [
    [
      "The trip",
      one("Is your child coming?", ["Yes", "Not this time"], { required: true }),
      one("How would you like to pay?", ["All at once", "In three parts", "I'd like help with the cost"], { required: true }),
      one("Could you come along to help?", ["Yes", "Maybe", "No"]),
    ],
    ["Your child", text("Traveler's name", { required: true }), text("Medicine to bring on the trip"), email("Email"), phone()],
  ], "Sign up", ["You're signed up", "We'll send the packing list a week before."], { kind: "tap", comes: "multi" }),
  fresh("education.science-fair-judging", "education", "Science fair judging", ["feedback"], "A clear sheet, so each project is judged the same way.", "evaluation", "teachers events", [
    [
      "The project",
      text("Project number", { required: true }), scale("The question is clear", "Not yet", "Very clear", { required: true }),
      scale("The test was fair", "Not yet", "Very fair", { required: true }), scale("They can explain it", "Shaky", "Like a pro", { required: true }),
      scale("The board is easy to read", "Hard", "Easy"),
    ],
    ["Your notes", long("Something kind and useful for the student"), text("Judge")],
  ], "Turn in the sheet", ["Sheet received", "On to the next project."], { comes: "multi" }),
  fresh("events.hackathon-judge-sheet", "events", "Hackathon judge sheet", ["feedback"], "Score each team while the demo is fresh.", "evaluation scorecard", "events", [
    [
      "The demo",
      text("Team name", { required: true }), stars("Idea", { required: true }), stars("How well it works", { required: true }), stars("Design", { required: true }),
      stars("The pitch", { required: true }),
    ],
    ["Your call", yesno("Would you use it next week?"), text("A tip for the team")],
  ], "Submit scores", ["Scores saved", "Winners are picked once every team has presented."], { comes: "multi" }),
  fresh("events.costume-contest-vote", "events", "Costume contest vote", ["survey"], "Guests vote from their phones while the music plays.", "poll party", "events personal", [
    [
      "Your votes",
      drop("Best costume", ["Number 1", "Number 2", "Number 3", "Number 4", "Number 5"], { required: true }),
      drop("Funniest", ["Number 1", "Number 2", "Number 3", "Number 4", "Number 5"], { required: true }),
      drop("Best made at home", ["Number 1", "Number 2", "Number 3", "Number 4", "Number 5"]),
    ],
    ["One more thing", thumbs("Do this again next year?")],
  ], "Cast my votes", ["Vote counted", "Winners are called to the stage at 9."]),
  fresh("events.lost-and-found", "events", "Lost and found", ["request"], "Someone lost a jacket? Here's where they tell you.", "report request", "events support", [
    [
      "What you lost",
      one("What is it?", ["Clothing", "Phone", "Keys", "Bag", "Something else"], { required: true }), text("What does it look like?", { required: true }),
      text("Last place you had it"), file("A photo, if you have one"),
    ],
    ["Reaching you", fullName(), phone("Phone", { required: true }), email("Email")],
  ], "Report it", ["We'll keep looking", "If it turns up, you'll get a call the same day."], { comes: "multi" }),
  fresh("nonprofit.raffle-ticket-order", "nonprofit", "Raffle ticket order", ["order"], "Sell tickets online and keep the list in one place.", "order donation", "volunteers finance", [
    [
      "Your tickets",
      products("Raffle tickets", { "One ticket": 5, "Strip of five": 20, "Book of twenty": 60 }, { required: true, key: "strips" }),
      one("Prize you're hoping for", ["The weekend away", "The bike", "The gift basket", "Any of them"]), calc("Tickets come to", "raffle_total", "ifempty({strips}, 0)"),
    ],
    ["Your details", fullName("Name on the tickets"), phone("Phone, so we can call if you win", { required: true })],
  ], "Get my tickets", ["Good luck", "We draw the winners on the last day of the event."]),
  fresh("nonprofit.grant-budget-by-line", "nonprofit", "Grant budget by line", ["application"], "Show where each dollar of the grant would go.", "grant", "finance founders", [
    [
      "The budget",
      rows("What the money pays for", ["Item", "Cost:number", "Why you need it"], "Add an item", { required: true, max: 20 }),
      money("Total you're asking for", { required: true, half: true }), money("Money you already have", { half: true }),
    ],
    ["Your group", text("Name of your group", { required: true }), file("Quotes or prices"), email("Email")],
  ], "Send the budget", ["Budget received", "We'll write if a line needs more detail."], { comes: "multi" }),
  fresh("nonprofit.grant-size-request", "nonprofit", "Grant size request", ["application"], "Slide the amount and the people it helps before you apply.", "grant qualify", "founders finance", [
    [
      "The ask",
      slider("Amount you'd ask for", 500, 50000, { required: true, format: "money", step: 500 }), slider("People it would help", 5, 5000, { required: true, step: 5 }),
      slider("Months to spend it", 1, 36, { required: true, unit: "months" }),
    ],
    ["Your project", text("The project in one line", { required: true }), fullName(), email("Email")],
  ], "Ask about a grant", ["Thanks for asking", "We'll tell you which grant fits within a week."], { comes: "multi" }),
  fresh("nonprofit.food-pantry-pickup", "nonprofit", "Food pantry pickup", ["registration"], "Families pick a time and what they need, with no long forms.", "registration", "volunteers care", [
    ["Your pickup", times("When could you come?", ["Tue", "Thu", "Sat"], ["10 am", "1 pm", "5 pm"], { required: true }), slider("People you're feeding", 1, 12, { required: true })],
    [
      "What you need",
      many("Things that would help", ["Baby food", "Diapers", "Food without meat", "Pet food"]), text("First name is enough", { required: true }),
      phone("Phone for a reminder"),
    ],
  ], "Reserve my pickup", ["Your pickup is saved", "Come to the side door, and we'll carry it to your car."]),
  fresh("hospitality.breakfast-to-your-room", "hospitality", "Breakfast to your room", ["order"], "Guests tap what they'd like, and the kitchen gets the list.", "order", "operations", [
    [
      "Your breakfast",
      products("Breakfast tray", { "Eggs and toast": 12, "Pancakes": 11, "Fruit and yogurt": 9, "Coffee pot": 5, "Orange juice": 4 }, { required: true, key: "tray" }),
      one("Bring it at", ["7:00", "7:30", "8:00", "8:30", "9:00"], { required: true }), calc("Added to your room", "tray_total", "ifempty({tray}, 0)"),
    ],
    ["Your room", text("Room number", { required: true }), text("Anything the kitchen should know?")],
  ], "Order breakfast", ["Sleep well", "We'll knock at the time you picked."], { also: ["food"] }),
  fresh("hospitality.slide-your-stay", "hospitality", "Slide your stay", ["feedback"], "Four sliders that say more than a star rating.", "feedback csat", "operations success", [
    [
      "Your room",
      slider("How well did you sleep?", 0, 10, { required: true }), slider("How clean was it?", 0, 10, { required: true }),
      slider("How quiet was it?", 0, 10, { required: true }),
    ],
    ["Your stay", slider("How likely are you to come back?", 0, 100, { required: true, step: 10, unit: "%" }), text("One thing we should fix")],
  ], "Send my rating", ["Thank you for staying", "The manager reads this before lunch."]),
  fresh("food.weekly-supply-order", "food", "Weekly supply order", ["order"], "Each station writes what's low, and one order goes out.", "order purchase-request", "operations", [
    [
      "What's low",
      table("How much do you need?", ["Produce", "Meat", "Dairy", "Dry goods", "Paper goods"], ["On hand", "Order"], { required: true }),
      rows("Anything else", ["Item", "Amount"], "Add an item"),
    ],
    ["Sending it", date("Needed by", { required: true, half: true }), text("Filled in by", { required: true, half: true })],
  ], "Send the order", ["Order sent", "The buyer gets it before the morning call."]),
];
