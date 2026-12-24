// Wave 1: events. Weddings, conferences, venues, parties, webinars, speakers and exhibitors, across industries.
import { fullName, email, phone, company, website, jobTitle, text, long, num, money, url, email2, phone2, one, many, drop, rank, yesno, agree, scale, date, range, file, files, statement, products, rows, slider, between, amount, pay, when, HEARD, CONTACT_PREF, go, tpl } from "./build.ts";
import { calc } from "./calcKit.ts";

const DIET = ["None", "Vegetarian", "Vegan", "Gluten free", "Dairy free", "Halal", "Kosher", "Other"];
const ADDED = "2026-11-03";

// Choices that other fields or formulas read.
const ACCEPT = "Joyfully accepts";
const BIRTHDAY_YES = "Yes, I will attend";
const ONE_DAY = "One-day pass ($349)";
const VIRTUAL = "Virtual pass ($149)";
const NOT_IN = "No, I am unable to attend";
const ALONE = "Myself only";
const TWO_GUESTS = "Myself and 2 guests";
const THREE_GUESTS = "Myself and 3 guests";
const SHARED_CABIN = "Shared cabin ($180)";
const DAY_GUEST = "Day guest, no lodging ($90)";

export const WAVE1_EVENTS = [
  // Events: weddings
  tpl("events.wedding-rsvp", "events", "Wedding RSVP", ["registration"], "Collect replies, meal choices and guest names for a wedding.", {
    cats: "rsvp wedding",
    teams: "personal events",
    subs: "weddings",
    added: ADDED,
    intro: "Please reply by the date on your invitation.",
    pages: [
      {
        title: "Your RSVP",
        fields: [
          one("Will you join us?", [ACCEPT, "Regretfully declines"], { required: true, save: "rsvp" }),
          num("Number of guests, including you", { required: true, min: 1, max: 6, key: "guests", save: "party_size", show: when("Will you join us?", "is", ACCEPT) }),
          text("Names of your guests", { show: when("guests", "gte", 2) }),
          one("Your meal choice", ["Beef", "Fish", "Vegetarian", "Children's meal"], { show: when("Will you join us?", "is", ACCEPT) }),
        ],
      },
      {
        title: "Meals and music",
        fields: [
          text("Meal choices for your guests", { placeholder: "Sam: Fish, Alex: Vegetarian", show: when("guests", "gte", 2) }),
          drop("Dietary needs", DIET, { show: when("Will you join us?", "is", ACCEPT) }),
          text("Song request for the celebration", { show: when("Will you join us?", "is", ACCEPT) }),
          long("Message for the couple"),
        ],
      },
      {
        title: "Your details",
        fields: [
          fullName("Your name"),
          email("Email"),
        ],
      },
    ],
    submit: "Submit RSVP",
    end: ["Thank you for your reply", "We will send the final details closer to the wedding date."],
  }),
  tpl("events.wedding-planner-inquiry", "events", "Wedding planning inquiry", ["lead", "booking"], "Collect the date, guest count, budget and service needs from engaged couples.", {
    version: 2,
    cats: "wedding consultation",
    teams: "sales events",
    subs: "weddings",
    added: ADDED,
    cover: { title: "Tell us about your wedding", text: "This form takes about 5 minutes. A planner will contact you afterward.", button: "Start" },
    resume: true,
    pages: [
      {
        title: "Date and location",
        fields: [
          one("Have you set a date?", ["Yes", "Not yet"], { required: true }),
          date("Wedding date", { save: "event_date", show: when("Have you set a date?", "is", "Yes") }),
          text("Preferred month or season", { show: when("Have you set a date?", "is", "Not yet") }),
          text("City or area"),
          yesno("Have you booked a venue?"),
          text("Venue name", { show: when("Have you booked a venue?", "is", true) }),
          one("Ceremony and reception", ["Same venue", "Different venues", "Not sure yet"]),
        ],
      },
      {
        title: "Guests",
        fields: [
          num("Expected number of guests", { min: 1, save: "guest_count" }),
          one("Size of your wedding party", ["Under 4", "4 to 8", "9 to 14", "15 or more"]),
          yesno("Will many guests travel from out of town?"),
          yesno("Do you need help with hotel room blocks?", { show: when("Will many guests travel from out of town?", "is", true) }),
          yesno("Will children be invited?"),
        ],
      },
      {
        title: "Budget",
        fields: [
          one("What is your approximate total budget?", ["Under $15,000", "$15,000 to $30,000", "$30,000 to $60,000", "$60,000 to $100,000", "Over $100,000"], { save: "budget" }),
          one("How flexible is your budget?", ["Not flexible", "Somewhat flexible", "Flexible"]),
          many("What are your spending priorities?", ["Venue", "Food and drink", "Photography and video", "Flowers and decor", "Music", "Attire"]),
        ],
      },
      {
        title: "Style",
        fields: [
          many("Words that describe your style", ["Classic", "Modern", "Rustic", "Bohemian", "Glamorous", "Garden", "Minimalist", "Cultural traditions"]),
          text("Preferred colors"),
          url("Link to an inspiration board"),
          long("Please describe the wedding you envision"),
        ],
      },
      {
        title: "Services",
        fields: [
          many("Which services are you interested in?", ["Full planning", "Partial planning", "Day-of coordination", "Design and decor", "Destination wedding"], { required: true, save: "service_type" }),
          many("Vendors you still need", ["Photographer", "Videographer", "Florist", "Caterer", "Music or DJ", "Officiant", "Hair and makeup", "Rentals"]),
          many("Other events to plan", ["Engagement party", "Rehearsal dinner", "Welcome party", "Post-wedding brunch"]),
          drop("How did you hear about us?", HEARD),
        ],
      },
      { title: "About you", fields: [fullName("Your name"), email("Email"), phone(), text("Your partner's name"), one("Preferred contact method", CONTACT_PREF)] },
    ],
    submit: "Submit inquiry",
    end: { title: "Thank you for your inquiry", text: "We will contact you within one business day to arrange a call with one of our planners." },
  }),
  tpl("events.wedding-show-exhibitor", "events", "Wedding show exhibitor application", ["application", "registration"], "Collect vendor applications for a bridal show, with booth size and vendor type.", {
    cats: "exhibitor wedding vendor",
    teams: "events sales",
    subs: "weddings",
    added: ADDED,
    pages: [
      {
        title: "Your business",
        fields: [
          company("Business name", { required: true }),
          fullName("Contact name"),
          email("Email"),
          phone(undefined, { required: true, half: true }),
          website(undefined, { half: true }),
        ],
      },
      {
        title: "Your booth",
        fields: [
          drop("Vendor type", ["Photography", "Video", "Venue", "Catering", "Cakes and desserts", "Florist", "Dress and attire", "Music and DJ", "Planning", "Rentals", "Hair and makeup", "Other"], { required: true, save: "vendor_type" }),
          one("Booth size", ["Half booth", "Standard 10×10", "Double 10×20"], { required: true, save: "booth_size" }),
          many("What will you offer at your booth?", ["Tasting samples", "Live music", "Raffle prize", "Fashion show entry", "Display only"]),
          yesno("Do you need power at your booth?"),
          files("Photos of your work"),
          agree("I understand my booth is confirmed once the fee is paid."),
        ],
      },
    ],
    submit: "Submit application",
    end: ["Your application has been received", "We review applications each week and send an invoice to approved vendors."],
  }),
  // Events: venues
  tpl("events.venue-inquiry", "events", "Venue availability inquiry", ["lead", "request"], "Collect the date, guest count, budget and preferred rooms for an event.", {
    cats: "wedding party quote", teams: "sales events", subs: "venues weddings", added: ADDED, comes: "multi",
    parts: [
      ["Your event",
        one("Type of event", ["Wedding", "Birthday", "Conference", "Dinner", "Other"], { required: true }), date("Preferred date", { required: true, half: true }),
        date("Alternate date", { half: true }),
      ],
      ["Size and budget",
        slider("Number of guests", 10, 600, { required: true, step: 10 }), slider("Number of hours needed", 2, 14, { required: true, unit: "hours" }),
        between("Venue budget ($ thousands)", 1, 60),
      ],
      ["Rooms", many("Preferred rooms", ["Main hall", "Garden", "Rooftop", "Small rooms"]), fullName(), email("Email"), phone()],
    ],
    submit: "Check availability", end: { title: "Thank you for your inquiry", text: "We will contact you within one business day to review available dates." },
  }),
  // Events: conferences
  tpl("events.conference-registration", "events", "Conference registration with tickets", ["registration", "order"], "Register conference attendees and collect passes, add-ons and payment.", {
    version: 2,
    cats: "event-registration payment",
    teams: "events marketing",
    subs: "conferences",
    added: ADDED,
    resume: true,
    pages: [
      {
        title: "Attendee",
        fields: [
          fullName(),
          email(),
          company(undefined, { required: true, half: true }),
          jobTitle(undefined, { half: true }),
          text("Name for your badge"),
          one("Who will be attending?", [ALONE, "Myself and 1 guest", TWO_GUESTS, THREE_GUESTS], { required: true, key: "people", points: [1, 2, 3, 4] }),
        ],
        skip: go("people", "is", ALONE, "Sessions"),
      },
      {
        title: "Guests",
        fields: [
          text("Guest 1 name", { required: true, half: true }),
          email2("Guest 1 email", { required: true, half: true }),
          text("Guest 2 name", { required: true, half: true, show: when("people", "any", [TWO_GUESTS, THREE_GUESTS]) }),
          email2("Guest 2 email", { required: true, half: true, show: when("people", "any", [TWO_GUESTS, THREE_GUESTS]) }),
          text("Guest 3 name", { required: true, half: true, show: when("people", "is", THREE_GUESTS) }),
          email2("Guest 3 email", { required: true, half: true, show: when("people", "is", THREE_GUESTS) }),
          text("Guests' dietary needs"),
        ],
      },
      {
        title: "Sessions",
        fields: [
          many("Tracks you are most interested in", ["Strategy", "Product", "Engineering", "Marketing", "Leadership"], { required: true }),
          one("Your experience in the field", ["New to the field", "A few years", "Ten years or more"]),
          yesno("Would you like to book meetings with sponsors?"),
          long("Questions you would like the speakers to answer"),
        ],
      },
      {
        title: "Tickets and payment",
        fields: [
          one("Pass for each person", ["Full conference pass ($599)", ONE_DAY, VIRTUAL], { required: true, key: "pass", points: [599, 349, 149], save: "ticket" }),
          one("Which day will you attend?", ["Day 1", "Day 2"], { required: true, show: when("pass", "is", ONE_DAY) }),
          many("Add-ons", ["Hands-on workshop ($199)", "Networking dinner ($95)", "Session recordings ($49)"], { key: "addons", points: [199, 95, 49] }),
          drop("Dietary needs", DIET, { show: when("pass", "not", VIRTUAL) }),
          { kind: "calc", label: "Total", key: "total", formula: "{pass} * {people} + ifempty({addons}, 0)", format: "money", currency: "USD" },
          { kind: "payment", label: "Ticket payment", from: "total", currency: "USD" },
        ],
      },
      {
        title: "Consent",
        fields: [
          yesno("May we include you in event photos and video?"),
          yesno("May we share your name and email with sponsors?"),
          drop("How did you hear about us?", HEARD),
          agree("I agree to the event's code of conduct."),
          agree("I agree to the ticket terms and refund policy."),
        ],
      },
    ],
    submit: "Register and pay",
    end: ["Your registration is complete", "Your receipt and tickets will be sent by email."],
  }),
  tpl("events.call-for-proposals", "events", "Call for proposals", ["application"], "Collect session proposals with track, format, takeaways and past talks.", {
    version: 2,
    cats: "speaker application",
    teams: "events",
    subs: "conferences",
    added: ADDED,
    copy: true,
    resume: true,
    pages: [
      {
        title: "About you",
        fields: [
          fullName(),
          email("Email"),
          jobTitle(undefined, { half: true }),
          company(undefined, { half: true }),
          long("Speaker bio", { required: true }),
          yesno("Have you spoken at a conference before?", { required: true }),
          long("Other speaking or teaching experience", { show: when("Have you spoken at a conference before?", "is", false) }),
        ],
      },
      {
        title: "Your session",
        fields: [
          text("Session title", { required: true }),
          drop("Track", ["Strategy", "Product", "Engineering", "Marketing", "Leadership", "Other"], { required: true }),
          one("Format", ["Talk, 30 minutes", "Panel, 45 minutes", "Workshop, 90 minutes", "Lightning talk, 5 minutes"], { required: true }),
          one("Audience level", ["Beginner", "Intermediate", "Advanced", "All levels"], { required: true }),
          long("Session description", { required: true }),
          yesno("Will you have a co-presenter?", { key: "will_someone_present_with_you" }),
          text("Co-presenter's name and email", { show: when("Will you have a co-presenter?", "is", true) }),
        ],
      },
      {
        title: "Outline",
        fields: [
          long("Session outline", { required: true, placeholder: "Main points in order, with rough timings" }),
          long("What will attendees learn from this session?", { required: true }),
          many("Presentation formats you will use", ["Slides", "Live demo", "Video", "Audience activity", "Questions and answers"]),
        ],
        skip: go("Have you spoken at a conference before?", "is", false, "Travel and consent"),
      },
      {
        title: "Past talks",
        fields: [
          url("Link to a recording of a past talk"),
          long("Events where you have spoken"),
          one("Talks given in the past two years", ["1 or 2", "3 to 5", "6 to 10", "More than 10"]),
          text("Past event organizer we may contact", { placeholder: "Name and email" }),
        ],
      },
      {
        title: "Travel and consent",
        fields: [
          text("City you will travel from", { required: true }),
          yesno("Will you need assistance with travel or a hotel?"),
          yesno("May we record your session and share it after the event?", { required: true }),
          agree("The session is my own work and I can share it."),
          agree("If my session is accepted, I will be there to present it."),
        ],
      },
    ],
    submit: "Submit proposal",
    end: ["Your proposal has been received", "Our program team will email decisions after the review closes."],
  }),
  tpl("events.speaker-details", "events", "Speaker details", ["intake"], "Collect bios, headshots, stage needs and travel details from booked speakers.", {
    cats: "speaker intake release",
    teams: "events",
    subs: "conferences",
    added: ADDED,
    pages: [
      {
        title: "Program information",
        fields: [
          fullName(),
          email("Email"),
          text("Name and title as they should appear in the program", { required: true }),
          long("Short bio for the program", { required: true, placeholder: "Up to 100 words" }),
          file("Headshot", { required: true }),
        ],
      },
      {
        title: "Stage and travel needs",
        fields: [
          many("Which equipment will you need on stage?", ["Projector and screen", "Handheld microphone", "Lapel microphone", "Presentation remote", "Laptop audio", "Internet connection"]),
          range("Travel dates"),
          yesno("Do you need a hotel room?"),
          num("Hotel nights needed", { min: 1, max: 7, show: when("Do you need a hotel room?", "is", "Yes") }),
          drop("Dietary needs", DIET),
          agree("I agree that my session may be recorded and shared."),
        ],
      },
    ],
    submit: "Submit details",
    end: ["Your details have been received", "We will send your speaker guide two weeks before the event."],
  }),
  tpl("events.trade-show-booth", "events", "Trade show booth order", ["order", "registration"], "Let exhibitors order a booth, badges and add-ons and pay a deposit.", {
    cats: "exhibitor order payment",
    teams: "events sales",
    subs: "conferences",
    added: ADDED,
    pages: [
      { title: "Company", fields: [company(undefined, { required: true }), website(), fullName("Booth contact"), email(), phone(undefined, { required: true })] },
      {
        title: "Booth",
        fields: [
          one("Booth size", ["10×10 inline ($2,500)", "10×20 inline ($4,800)", "20×20 island ($9,000)"], { required: true, key: "booth", points: [2500, 4800, 9000], save: "booth_size" }),
          num("Additional staff badges ($75 each)", { min: 0, max: 10, key: "badges" }),
          many("Add-ons", ["Power ($150)", "Wired internet ($250)", "Lead scanner app ($195)", "Carpet ($180)"], { key: "addons", points: [150, 250, 195, 180] }),
          { kind: "calc", label: "Booth total", key: "total", formula: "{booth} + ifempty({badges}, 0) * 75 + ifempty({addons}, 0)", format: "money", currency: "USD" },
          { kind: "calc", label: "Deposit due now", key: "deposit", formula: "round({total} / 2)", format: "money", currency: "USD" },
          { kind: "payment", label: "Deposit payment", from: "deposit", currency: "USD" },
          agree("I agree to the exhibitor rules and to pay the balance 30 days before the show."),
        ],
      },
    ],
    submit: "Reserve booth",
    end: ["Your booth is reserved", "We will send the exhibitor kit and an invoice for the balance."],
  }),
  tpl("events.virtual-summit", "events", "Virtual summit registration", ["registration", "lead"], "Register attendees for an online event and the sessions they plan to join.", {
    cats: "webinar event-registration",
    teams: "events marketing",
    subs: "conferences",
    added: ADDED,
    fields: [
      drop("Your time zone", ["Pacific", "Mountain", "Central", "Eastern", "UK and Ireland", "Central Europe", "India", "Australia", "Other"]),
      many("Sessions you plan to join", ["Opening keynote", "Customer panel", "Product deep dive", "Hands-on workshop", "Closing fireside chat"], { required: true }),
      one("How do you plan to watch?", ["Live", "On demand", "Both"]),
      one("How did you hear about the summit?", HEARD, { save: "heard_from" }),
      long("Question for the speakers"),
      fullName(),
      email(),
      company(undefined, { half: true }),
      jobTitle(undefined, { half: true }),
    ],
    submit: "Register",
    end: ["Your registration is complete", "We will email your access link and a reminder the day before."],
  }),

  // Personal
  tpl("personal.birthday-rsvp", "personal", "Birthday party RSVP", ["registration"], "Collect replies, guest numbers and dietary needs for a birthday party.", {
    cats: "rsvp party",
    teams: "personal",
    added: ADDED,
    mode: "screens",
    fields: [
      one("Will you be able to attend?", [BIRTHDAY_YES, "No, I am unable to attend"], { key: "can_you_come", required: true }),
      num("Number of adults", { min: 0, max: 10, show: when("Will you be able to attend?", "is", BIRTHDAY_YES) }),
      num("Number of children", { min: 0, max: 10, show: when("Will you be able to attend?", "is", BIRTHDAY_YES) }),
      text("Foods your group avoids", { show: when("Will you be able to attend?", "is", BIRTHDAY_YES) }),
      long("Message for the guest of honor"),
      fullName("Your name"),
      email("Email"),
    ],
    submit: "Send RSVP",
    end: ["Thank you for your reply", "We will email any updates before the party."],
  }),
  tpl("personal.baby-shower", "personal", "Baby shower RSVP", ["registration"], "Collect replies, guest counts, predictions and good wishes for a baby shower.", {
    cats: "rsvp party",
    teams: "personal",
    added: ADDED,
    fields: [
      fullName("Your name"),
      email("Email"),
      one("Will you attend?", ["Yes", "No, with my best wishes"], { required: true }),
      num("Number of guests in your party", { key: "how_many_in_your_party", min: 1, max: 6, show: when("Will you attend?", "is", "Yes") }),
      drop("Dietary needs", DIET, { show: when("Will you attend?", "is", "Yes") }),
      date("Your prediction for the baby's birthday", { key: "guess_the_babys_birthday" }),
      text("Your prediction for the baby's birth weight"),
      long("Advice or wishes for the parents-to-be"),
    ],
    submit: "Send RSVP",
    end: ["Thank you for your reply", "We will email the address and gift registry soon."],
  }),
  tpl("personal.reunion", "personal", "Reunion registration", ["registration", "order"], "Register guests for a class or family reunion, with events and dinner tickets.", {
    cats: "event-registration rsvp payment",
    teams: "personal events",
    added: ADDED,
    pages: [
      {
        title: "Your details",
        fields: [
          fullName(),
          text("Former name, if different"),
          email("Email"),
          phone(),
        ],
      },
      {
        title: "Reunion details",
        fields: [
          text("Class year or family branch"),
          one("Will you attend?", ["Yes", "Maybe", "No"], { key: "are_you_coming", required: true }),
          many("Which events will you attend?", ["Friday welcome drinks", "Saturday picnic", "Saturday dinner", "Sunday brunch"], { key: "which_parts_will_you_join", show: when("Will you attend?", "any", ["Yes", "Maybe"]) }),
          num("Dinner tickets ($55 each)", { min: 1, max: 8, key: "tickets", show: when("Which events will you attend?", "any", ["Saturday dinner"]) }),
          { kind: "calc", label: "Dinner total", key: "total", formula: "ifempty({tickets}, 0) * 55", format: "money", currency: "USD" },
          { kind: "payment", label: "Dinner ticket payment", from: "total", currency: "USD" },
          long("Share a memory or a recent update"),
        ],
      },
    ],
    submit: "Register",
    end: ["Thank you for registering", "We will email the schedule and a list of attendees."],
  }),
  tpl("personal.bachelor-weekend", "personal", "Bachelor or bachelorette weekend", ["registration"], "Plan a group weekend by collecting attendance, dates, rooms and budget.", {
    cats: "party wedding rsvp",
    teams: "personal",
    added: ADDED,
    pages: [
      {
        title: "Weekend details",
        fields: [
          one("Will you be joining us?", ["Yes", "Maybe", NOT_IN], { key: "are_you_in", required: true }),
          many("Which days can you attend?", ["Friday", "Saturday", "Sunday"], { show: when("Will you be joining us?", "not", NOT_IN) }),
          one("Room preference", ["Shared room", "Private room, at extra cost"], { show: when("Will you be joining us?", "not", NOT_IN) }),
          many("Activities you would enjoy", ["Spa day", "Wine or brewery tour", "Boat trip", "Group dinner", "Night out", "Outdoor adventure"], { show: when("Will you be joining us?", "not", NOT_IN) }),
          one("What is your approximate budget, excluding travel?", ["Under $300", "$300 to $600", "$600 to $1,000", "Over $1,000"], { show: when("Will you be joining us?", "not", NOT_IN) }),
          drop("Dietary needs", DIET, { show: when("Will you be joining us?", "not", NOT_IN) }),
          long("Ideas or other information for the planner"),
        ],
      },
      {
        title: "Your details",
        fields: [
          fullName("Your name"),
          email("Email"),
          phone(),
        ],
      },
    ],
    submit: "Submit response",
    end: ["Thank you for your response", "The planner will share the plan and costs soon."],
  }),

  // Faith communities
  tpl("faith.retreat-registration", "faith", "Retreat registration", ["registration", "order"], "Register retreat attendees with lodging, transportation, a gift and payment.", {
    version: 2,
    cats: "event-registration registration payment",
    teams: "events volunteers",
    added: ADDED,
    resume: true,
    pages: [
      {
        title: "Attendee",
        fields: [
          fullName(),
          email("Email"),
          phone(undefined, { required: true }),
          one("Age group", ["Youth, 13 to 17", "Young adult, 18 to 29", "Adult, 30 to 64", "Senior, 65 and over"], { required: true }),
          agree("A parent or guardian has approved this registration.", { show: when("Age group", "is", "Youth, 13 to 17") }),
          text("Emergency contact name", { required: true, half: true }),
          phone2("Emergency contact phone", { required: true, half: true }),
        ],
      },
      {
        title: "Lodging details",
        fields: [
          one("Lodging", [SHARED_CABIN, "Private room ($260)", DAY_GUEST], { required: true, key: "lodging", points: [180, 260, 90], save: "lodging" }),
          text("Preferred roommate", { show: when("lodging", "is", SHARED_CABIN) }),
          one("Bunk preference", ["Top", "Bottom", "No preference"], { show: when("lodging", "is", SHARED_CABIN) }),
          yesno("Do you need an accessible room?", { show: when("lodging", "not", DAY_GUEST) }),
        ],
      },
      {
        title: "Meals and needs",
        fields: [
          drop("Dietary needs", DIET),
          text("Food allergies"),
          yesno("Will you join every meal?"),
          text("Meals you will miss", { show: when("Will you join every meal?", "is", false) }),
          long("Accommodations that would help you participate fully"),
        ],
      },
      {
        title: "Travel",
        fields: [
          one("How will you travel to the retreat?", ["I will drive myself", "I need a ride from the church", "I can drive others", "Someone will drop me off"], { key: "getting_there", required: true }),
          num("Available seats in your car", { min: 1, max: 8, show: when("How will you travel to the retreat?", "is", "I can drive others") }),
          one("When will you arrive?", ["With the group", "Later than the group"]),
          text("Your arrival day and time", { show: when("When will you arrive?", "is", "Later than the group") }),
        ],
      },
      {
        title: "Payment",
        fields: [
          money("Gift to help someone else attend (optional)", { min: 0, key: "gift" }),
          { kind: "calc", label: "Total", key: "total", formula: "{lodging} + ifempty({gift}, 0)", format: "money", currency: "USD" },
          agree("I will follow the retreat's guidelines and schedule."),
          { kind: "payment", label: "Retreat payment", from: "total", currency: "USD" },
        ],
      },
    ],
    submit: "Register and pay",
    end: ["Your registration is complete", "We will email a packing list and the schedule before the retreat."],
  }),
  tpl("faith.craft-fair-vendor", "faith", "Craft fair vendor application", ["application", "registration"], "Collect vendor applications for a holiday craft fair or bazaar.", {
    cats: "exhibitor vendor",
    teams: "events volunteers",
    added: ADDED,
    seasons: [9, 10, 11],
    pages: [
      {
        title: "Your table",
        fields: [
          text("Business or table name"),
          many("What will you sell?", ["Handmade crafts", "Jewelry", "Baked goods", "Art and prints", "Candles and soaps", "Clothing and knits", "Other"], { required: true }),
          one("Type of space", ["One table ($40)", "Two tables ($70)", "Outdoor space for your own tent ($50)"], { required: true }),
          yesno("Do you need an electrical outlet?"),
          yesno("Will you donate an item to the raffle?"),
          files("Photos of your items"),
          agree("I agree to stay set up until the fair closes."),
        ],
      },
      {
        title: "Your details",
        fields: [
          fullName(),
          email("Email"),
          phone(),
        ],
      },
    ],
    submit: "Submit application",
    end: ["Your application has been received", "We will confirm your space and payment instructions within a week."],
  }),

  // Sports clubs
  tpl("sports.tournament-registration", "sports", "Tournament team registration", ["registration", "order"], "Collect tournament team entries with division, roster and entry fee.", {
    cats: "event-registration registration payment",
    teams: "events volunteers",
    added: ADDED,
    pages: [
      {
        title: "Team",
        fields: [
          text("Team name", { required: true }),
          text("Club or school"),
          one("Division", ["Under 10", "Under 12", "Under 14", "Under 16", "Under 18", "Adult open"], { required: true, save: "division" }),
          one("Level", ["Recreational", "Competitive"], { required: true }),
          num("Number of players on the roster", { required: true, min: 5, max: 25 }),
          file("Roster"),
        ],
      },
      { title: "Coach", fields: [fullName("Coach or team manager"), email("Email"), phone(undefined, { required: true })] },
      {
        title: "Entry fee",
        fields: [
          statement("Entry is $350 per team."),
          many("Add-ons", ["Team photo package ($60)", "Guaranteed extra game ($120)"], { key: "addons", points: [60, 120] }),
          { kind: "calc", label: "Entry total", key: "total", formula: "350 + ifempty({addons}, 0)", format: "money", currency: "USD" },
          { kind: "payment", label: "Entry fee payment", from: "total", currency: "USD" },
          agree("Every player on the roster has a signed club waiver."),
        ],
      },
    ],
    submit: "Submit team entry",
    end: ["Your team entry is complete", "We will email the schedule once the brackets are set."],
  }),
  tpl("sports.awards-banquet", "sports", "End-of-season banquet RSVP", ["registration"], "Collect banquet replies with family guests, meal choices and volunteers.", {
    cats: "rsvp party",
    teams: "events volunteers",
    added: ADDED,
    fields: [
      fullName("Player name"),
      email("Parent or player email"),
      text("Team", { required: true }),
      one("Will the player attend?", ["Yes", "No"], { required: true }),
      num("Number of family members attending, excluding the player", { min: 0, max: 8, show: when("Will the player attend?", "is", "Yes") }),
      one("Player's meal", ["Chicken", "Pasta", "Vegetarian"], { show: when("Will the player attend?", "is", "Yes") }),
      drop("Dietary needs for your group", DIET, { show: when("Will the player attend?", "is", "Yes") }),
      yesno("Are you able to help with setup or cleanup?", { key: "can_you_help_with_setup" }),
      long("Favorite moment from the season, for the slideshow"),
    ],
    submit: "Send RSVP",
    end: ["Thank you for your reply", "We will email the time, place and parking details."],
  }),

  // Education
  tpl("education.info-session", "education", "Online info session registration", ["registration", "lead"], "Register prospective students for a live online information session.", {
    cats: "webinar lead-generation",
    teams: "marketing teachers",
    subs: "schools online-courses",
    added: ADDED,
    fields: [
      one("Which best describes you?", ["Prospective student", "Parent or guardian", "School counselor", "Other"], { required: true, save: "persona" }),
      drop("Program of interest", ["Undergraduate", "Graduate", "Certificate", "Online courses", "Not sure yet"], { required: true, save: "program" }),
      one("Preferred session", ["Tuesday 6:00 pm", "Thursday 12:00 pm", "Saturday 10:00 am"], { key: "session", required: true }),
      one("When do you plan to start?", ["This term", "Next term", "Next year", "Not decided yet"], { save: "timeline" }),
      long("Questions for our admissions team"),
      fullName(),
      email("Email"),
      phone(),
    ],
    submit: "Register",
    end: ["Your registration is complete", "We will email the link and a reminder before the session."],
  }),
  tpl("education.career-day-speaker", "education", "Career day speaker sign-up", ["application", "registration"], "Recruit parents and local professionals to speak to students.", {
    cats: "speaker volunteer",
    teams: "teachers volunteers",
    subs: "schools",
    added: ADDED,
    pages: [
      {
        title: "Your visit",
        fields: [
          many("Grades you would like to speak to", ["Kindergarten to grade 2", "Grades 3 to 5", "Grades 6 to 8", "Grades 9 to 12"], { required: true }),
          one("Format", ["In person", "Video call", "No preference"], { required: true }),
          many("Preferred times", ["Morning", "Midday", "Afternoon"]),
          long("What would you like to share with students?", { required: true }),
          yesno("Are you able to bring a hands-on demonstration?"),
          agree("I agree to a school visitor check.", { show: when("Format", "not", "Video call") }),
        ],
      },
      {
        title: "About you",
        fields: [
          fullName(),
          email("Email"),
          phone(),
          company("Employer"),
          jobTitle("Occupation"),
        ],
      },
    ],
    submit: "Sign up",
    end: ["Thank you for signing up", "A teacher will contact you to set a date and time."],
  }),
  tpl("education.career-fair-employer", "education", "Career fair employer registration", ["registration"], "Let employers register for a table and list the roles they are hiring for.", {
    cats: "exhibitor registration",
    teams: "events teachers",
    subs: "schools",
    added: ADDED,
    pages: [
      {
        title: "Your organization",
        fields: [
          company("Organization", { required: true }),
          website(),
          fullName("Contact name"),
          email(),
          phone(),
        ],
      },
      {
        title: "Fair details",
        fields: [
          many("Types of positions available", ["Full-time jobs", "Internships", "Part-time jobs", "Apprenticeships", "Volunteer roles"], { required: true }),
          long("Roles and majors you are seeking"),
          num("Number of recruiters attending", { min: 1, max: 6 }),
          yesno("Do you need power at your table?"),
          yesno("Would you like to lead a short info session?"),
        ],
      },
    ],
    submit: "Register",
    end: ["Your registration is complete", "We will email your table number and the schedule for the day."],
  }),

  // Nonprofits
  tpl("nonprofit.gala-tickets", "nonprofit", "Gala tickets and tables", ["registration", "order"], "Sell gala seats and tables and accept a gift in a single payment.", {
    cats: "event-registration donation payment",
    teams: "events volunteers",
    added: ADDED,
    pages: [
    { title: "Your seats", fields: [
      products("Tickets", { "One seat": 250, "Pair of seats": 475, "Table of 10": 2250 }, { required: true, key: "tickets" }),
      products("Table add-ons", { "Bottle of wine": 45, "Raffle tickets, 10": 20 }, { key: "extras" }),
      amount("Additional gift for our programs", [50, 100, 250, 500], { key: "gift" }),
    ] },
    { title: "Your guests", fields: [
      rows("Guests attending", ["Guest name", "Dietary needs"], "Add a guest", { max: 10 }),
      text("Name to list in the program"),
    ] },
    { title: "Your details", fields: [
      fullName(), email("Email"), phone(),
      { ...calc("Total", "total", "ifempty({tickets}, 0) + ifempty({extras}, 0) + ifempty({gift}, 0)"), visible: false },
      pay("Payment", "total"),
    ] },
  ],
    submit: "Buy tickets",
    end: ["Thank you, we look forward to seeing you at the gala", "Your receipt will be sent by email."],
  }),
  tpl("nonprofit.charity-run", "nonprofit", "Charity run registration", ["registration", "order"], "Register runners for a 5K or fun run with shirt size, donation and waiver.", {
    cats: "event-registration payment waiver",
    teams: "events volunteers",
    added: ADDED,
    pages: [
      {
        title: "Runner",
        fields: [
          fullName(),
          email("Email"),
          phone(),
          date("Date of birth", { required: true }),
          one("Shirt size", ["Youth S", "Youth M", "Youth L", "Adult S", "Adult M", "Adult L", "Adult XL", "Adult XXL"], { required: true }),
        ],
      },
      {
        title: "Race",
        fields: [
          one("Race", ["5K run ($35)", "10K run ($45)", "1-mile children's fun run ($15)"], { required: true, key: "race", points: [35, 45, 15], save: "race" }),
          yesno("Are you running with a team?", { key: "running_with_a_team" }),
          text("Team name", { show: when("Are you running with a team?", "is", "Yes") }),
          money("Additional donation", { min: 0, key: "gift" }),
          { kind: "calc", label: "Total", key: "total", formula: "{race} + ifempty({gift}, 0)", format: "money", currency: "USD" },
          { kind: "payment", label: "Entry payment", from: "total", currency: "USD" },
        ],
      },
      {
        title: "Safety",
        fields: [text("Emergency contact name", { required: true }), phone2("Emergency contact phone", { required: true }), agree("I accept the race waiver and release of liability.")],
      },
    ],
    submit: "Register",
    end: ["Your registration is complete", "We will email your bib number and packet pickup times."],
  }),

  // SaaS
  tpl("saas.product-webinar", "saas", "Product webinar registration", ["registration", "lead"], "Let registrants rank webinar topics and submit questions in advance.", {
    cats: "webinar lead-generation", teams: "marketing product", added: ADDED,
    parts: [
      ["The webinar",
        rank("Please rank the topics you would like us to cover", ["New features", "Setup tips", "Integrations", "Reporting", "Plans and pricing"], { required: true }),
        slider("How familiar are you with the product?", 0, 10, { required: true, help: "0 means new to the product, 10 means daily use." }), long("Your question for the live Q&A"),
      ],
      ["Your seat",
        one("Are you a current customer?", ["Yes, current customer", "Currently on a trial", "Not yet a customer"], { required: true, save: "customer_status" }),
        yesno("Send me the recording if I am unable to attend"), fullName(), email(), company(undefined, { required: true }),
      ],
    ],
    submit: "Register", end: ["Your registration is complete", "The link and a calendar invitation will be sent to your email."],
  }),

  // Coaching
  tpl("coaching.masterclass", "coaching", "Free masterclass registration", ["registration", "lead"], "Register people for a free online class and learn each person's main goal.", {
    cats: "webinar lead-generation",
    teams: "marketing founders",
    added: ADDED,
    mode: "screens",
    fields: [
      one("Which best describes your current situation?", ["Planning to start a business", "In business under 2 years", "In business 2 years or more", "Leading a team at work"], { required: true, save: "stage" }),
      one("Your main goal for the next 90 days", ["Get more clients", "Raise my prices", "Save time each week", "Build a team", "Improve work-life balance"], { required: true, save: "goal" }),
      one("Preferred session time", ["Wednesday 12:00 pm ET", "Thursday 7:00 pm ET", "Recording only"], { required: true }),
      scale("How ready are you to make a change?", "Exploring options", "Ready to begin", { save: "readiness" }),
      fullName(),
      email("Email"),
    ],
    submit: "Reserve seat",
    end: ["Your seat is reserved", "The link and a short workbook will be sent to your email."],
  }),

  // Restaurants and food
  tpl("food.tasting-dinner", "food", "Chef's tasting dinner tickets", ["order", "booking"], "Sell seats for a ticketed dinner with an optional wine pairing.", {
    cats: "event-registration reservation payment",
    teams: "operations marketing",
    subs: "restaurants",
    added: ADDED,
    intro: "A seven course dinner from our chef. Dinner is $120 per seat.",
    pages: [
      {
        title: "Reservation details",
        fields: [
          one("Seating time", ["6:00 pm", "8:30 pm"], { required: true }),
          num("Seats to reserve", { required: true, min: 1, max: 8, key: "seats" }),
          one("Wine pairing", ["Add wine pairing ($45 per seat)", "No pairing"], { required: true, key: "pairing", points: [45, 0] }),
          many("Dietary needs at your table", ["Vegetarian", "Pescatarian", "Gluten free", "Dairy free", "Nut free"]),
          text("Are you celebrating a special occasion?"),
          { kind: "calc", label: "Total", key: "total", formula: "{seats} * (120 + {pairing})", format: "money", currency: "USD" },
          { kind: "payment", label: "Payment", from: "total", currency: "USD" },
        ],
      },
      {
        title: "Your details",
        fields: [
          fullName(),
          email("Email"),
          phone(undefined, { required: true }),
        ],
      },
    ],
    submit: "Book seats",
    end: ["Your seats are booked", "Your receipt will be sent shortly. We will text you the day before."],
  }),

  // Hospitality
  tpl("hospitality.wedding-room-block", "hospitality", "Wedding room block booking", ["booking"], "Collect room bookings and guest names for a wedding room block.", {
    cats: "wedding reservation",
    teams: "sales operations",
    subs: "hotels",
    added: ADDED,
    pages: [
    { title: "Your rooms", fields: [
      text("Whose wedding are you attending?", { required: true }), range("Check-in and check-out dates", { required: true }),
      rows("Rooms", ["Guest names", "King or two queens", "Guests:number"], "Add a room", { required: true, max: 8 }),
      yesno("Do you need a seat on the shuttle to the venue?"), text("Special requests"),
    ] },
    { title: "Your details", fields: [fullName(), email("Email"), phone()] },
  ],
    submit: "Request room",
    end: ["Your room request has been received", "We will confirm your room at the group rate within one business day."],
  }),

  // Media
  tpl("media.podcast-guest", "media", "Podcast guest application", ["application"], "Collect guest applications with topics, background and past interviews.", {
    cats: "speaker application",
    teams: "marketing",
    added: ADDED,
    pages: [
      {
        title: "Your episode",
        fields: [
          url("Website or LinkedIn profile"),
          text("Topic you would like to discuss", { required: true }),
          long("Why is this topic a good fit for our listeners?", { required: true }),
          long("Three questions you would like us to ask"),
          yesno("Have you been a guest on other shows?"),
          url("Link to a past episode", { show: when("Have you been a guest on other shows?", "is", "Yes") }),
          one("Recording setup", ["High-quality microphone", "Laptop or headset microphone", "Recording in your studio"]),
        ],
      },
      {
        title: "About you",
        fields: [
          fullName(),
          email("Email"),
          company(undefined, { half: true }),
          jobTitle(undefined, { half: true }),
        ],
      },
    ],
    submit: "Submit application",
    end: ["Thank you for your application", "We read every application. If it is a good fit, we will email you to schedule a recording."],
  }),
];
