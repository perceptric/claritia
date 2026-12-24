// Wave 5 (docs/diverse-forms-plan.md Part 4). Land, buildings and goods: farms, architects, solar, makers, movers, shops and security.
// Each names its pages beside their questions, and asks for contact details last.
import type { FormTemplate } from "../types.ts";
import { fullName, email, phone, company, address, text, long, num, one, many, drop, yesno, matrix, stars, nps, scale, date, time, range, file, files, sign, products, table, rows, DAYS, WEEK, times, smileys, thumbs, slider, terms, when, fresh } from "./build.ts";
import { calc } from "./calcKit.ts";

export const WAVE5_TRADES: FormTemplate[] = [
  fresh("agriculture.plant-sale-order", "agriculture", "Plant sale order", ["order"], "Growers take orders early and grow what people want.", "order", "sales operations", [
    [
      "Your plants",
      products("Plants for spring", { "Tomato, 4 inch": 5, "Herb trio": 12, "Pepper six-pack": 6, "Hanging basket": 28 }, { required: true, key: "plants" }),
      calc("Plants total", "plant_total", "ifempty({plants}, 0)"),
    ],
    ["Pickup", one("Which weekend?", ["First in May", "Second in May", "Third in May"], { required: true }), fullName(), phone()],
  ], "Order plants", ["Your plants are reserved", "We'll write when they're ready to leave the greenhouse."], { seasons: [2, 3, 4] }),
  fresh("agriculture.hay-and-feed-order", "agriculture", "Hay and feed order", ["order"], "Bales, bags and delivery, priced as you pick.", "order quote", "sales operations", [
    [
      "Your order",
      products("Hay and feed", { "Square bale": 9, "Round bale": 65, "Grain, 50 lb bag": 18, "Mineral block": 11 }, { required: true, key: "feed" }),
      one("Bring it to you?", ["I'll pick up", "Deliver within 20 miles", "Deliver farther"], { required: true, key: "drop", points: [0, 60, 120] }),
      calc("With delivery", "feed_total", "ifempty({feed}, 0) + ifempty({drop}, 0)"),
    ],
    ["The barn", address("Where does it go?"), fullName(), phone("Phone", { required: true })],
  ], "Order feed", ["Order received", "We'll call to set the day."]),
  fresh("agriculture.farm-stand-order", "agriculture", "Farm stand order", ["order"], "A short list of what's fresh this week, ready to pick up.", "order", "sales", [
    [
      "Fresh this week",
      products("From the farm stand", { "Eggs, dozen": 6, "Honey jar": 11, "Salad greens": 5, "Potatoes, 5 lb": 7, "Flowers": 12 }, { required: true, key: "stand" }),
      calc("Pay at the stand", "stand_total", "ifempty({stand}, 0)"),
    ],
    ["Pickup", one("Pickup day", ["Wednesday", "Saturday"], { required: true }), text("Name for the bag", { required: true }), email("Email")],
  ], "Save my order", ["It's set aside for you", "Your bag will be in the cooler with your name on it."], { also: ["food"] }),
  fresh("agriculture.harvest-log", "agriculture", "Harvest log", ["request"], "Pickers add each load, so the day's count is always right.", "tracking report", "operations", [
    ["Today's loads", rows("Loads picked", ["Crop", "Field", "Crates:number"], "Add a load", { required: true, max: 30 }), date("Day picked", { required: true })],
    ["Notes", one("How was the weather?", ["Dry", "Damp", "Rain"]), text("Crew lead", { required: true })],
  ], "Log the harvest", ["Harvest logged", "The packing shed can see today's count."]),
  fresh("agriculture.livestock-health-log", "agriculture", "Livestock health log", ["request"], "Track treatments by animal and know when each one is clear.", "tracking report", "operations care", [
    ["Treatments", rows("Animals treated", ["Tag", "What for", "Medicine", "Clear on:date"], "Add an animal", { required: true, max: 20 }), yesno("Did the vet visit?")],
    ["Today", text("Vet's advice", { show: when("Did the vet visit?", "is", true) }), text("Logged by", { required: true })],
  ], "Save the log", ["Log saved", "Keep the bottle until the clear date has passed."], { also: ["pets"] }),
  fresh("agriculture.pasture-lease", "agriculture", "Pasture lease", ["application"], "Rent out grazing land with terms both sides can read.", "terms rental", "founders operations", [
    [
      "The land",
      text("Which pasture?", { required: true }), num("Acres to lease", { required: true, half: true }), num("Head of livestock", { half: true }),
      range("Lease dates", { required: true }),
    ],
    [
      "The terms",
      terms("Lease terms", ["Rent is due on the first of each month.", "The renter keeps fences and water in repair.", "The owner may walk the land with a day's notice.", "Either side may end the lease with 60 days' notice."]),
      fullName("Renter's name"), email("Email"), sign("Renter signs here"),
    ],
  ], "Sign the lease", ["Lease signed", "We'll sign our side and send you both copies."], { copy: true, comes: "multi" }),
  fresh("agriculture.farm-visit-waiver", "agriculture", "Farm visit waiver", ["registration"], "Boots, animals and tractors: get a signature before the tour.", "waiver", "operations events", [
    [
      "On the farm",
      terms("What to know", ["Wear closed shoes, since the ground is uneven.", "Animals can kick or bite.", "Stay behind the rope when a machine is running.", "Wash your hands before you eat."]),
      num("Children with you", { half: true }),
    ],
    ["Sign here", text("Names of everyone visiting", { required: true }), date("Visit date", { required: true }), sign("Signature of an adult")],
  ], "Sign and come in", ["Welcome to the farm", "Pick up a map at the barn door."]),
  fresh("agriculture.farm-tour-times", "agriculture", "Farm tour times", ["booking"], "Schools and families pick a slot to see the farm.", "booking", "events operations", [
    [
      "Your tour",
      times("Tour times that suit you", ["Wed", "Thu", "Fri", "Sat"], ["9:30 am", "11 am", "1:30 pm"], { required: true }),
      slider("People in your group", 1, 60, { required: true }),
    ],
    ["Your group", one("Who's coming?", ["A school", "A family", "A club"], { required: true }), yesno("Does anyone use a wheelchair?"), fullName(), email("Email")],
  ], "Ask for a tour", ["We'd love to have you", "We'll write to confirm your slot."], { comes: "multi" }),
  fresh("agriculture.organic-readiness-check", "agriculture", "Organic readiness check", ["survey"], "Mark what's in place before you call the certifier.", "eligibility checklist", "operations founders", [
    ["Your fields", matrix("Is this in place?", ["Three years without banned sprays", "Written field records", "Buffer strips by the road", "Organic seed on hand", "Separate storage"], ["Yes", "Working on it", "No"], { required: true })],
    ["Next step", num("Acres you'd certify", { half: true }), fullName(), email("Email")],
  ], "Send my answers", ["Thanks for checking", "We'll write back with what to finish first."]),
  fresh("agriculture.farm-box-feedback", "agriculture", "Farm box feedback", ["feedback"], "Members rate the box, and you plan next week's.", "feedback csat", "success operations", [
    ["This week's box", stars("Freshness", { required: true }), stars("Variety", { required: true }), smileys("The size of the box")],
    ["Next week", many("Send more of", ["Greens", "Fruit", "Root vegetables", "Herbs"]), text("Something you'd leave out")],
  ], "Send feedback", ["Thank you", "We plan the next box on Monday with these notes."]),
  fresh("architecture.printed-drawings-order", "architecture", "Printed drawings order", ["order"], "Builders order plan sets by size and pick them up.", "order", "operations", [
    [
      "Your prints",
      products("Plan sets", { "Half size set": 35, "Full size set": 80, "Single sheet": 6, "Laminated cover sheet": 14 }, { required: true, key: "sets" }),
      calc("Printing total", "print_total", "ifempty({sets}, 0)"),
    ],
    [
      "The job",
      text("Job name or number", { required: true }), one("How should we get them to you?", ["Pick up", "Courier to the site"], { required: true }), fullName(),
      email("Email"),
    ],
  ], "Order prints", ["Printing now", "Your sets are ready by the end of the day."]),
  fresh("architecture.material-samples-order", "architecture", "Material samples order", ["order"], "Clients choose samples to touch before they decide.", "order", "operations sales", [
    [
      "Your samples",
      products("Samples", { "Wood floors, 3 kinds": 12, "Stone, 4 kinds": 18, "Tile, 6 kinds": 15, "Paint cards": 4 }, { required: true, key: "samples" }),
      text("Room they're for"), calc("Samples total", "sample_total", "ifempty({samples}, 0)"),
    ],
    ["Sending them", address("Where should we send them?", { required: true }), fullName(), email("Email")],
  ], "Send my samples", ["They're on the way", "Look at them in daylight and lamplight before you choose."], { also: ["construction"] }),
  fresh("architecture.design-services-agreement", "architecture", "Design services agreement", ["intake"], "Fees, drawings and who owns them, in plain clauses.", "terms", "founders sales", [
    ["The project", text("Project and address", { required: true }), one("How the fee works", ["Fixed fee", "By the hour", "Share of the build cost"], { required: true })],
    [
      "The agreement",
      terms("What we both agree to", ["We begin when the first payment arrives.", "Two rounds of changes are part of the fee.", "We own the drawings, and you may build from them once.", "Permit fees are paid by you."]),
      fullName("Client name"), email("Email"), sign("Client signature"),
    ],
  ], "Sign the agreement", ["We're ready to begin", "We'll send the signed copy and a start date."], { copy: true }),
  fresh("architecture.drawing-approval", "architecture", "Drawing approval", ["feedback"], "Get a clear yes on a set of drawings before you move on.", "terms release", "operations", [
    [
      "The drawings",
      text("Set and date on the drawings", { required: true }),
      one("What's your answer?", ["Approved", "Approved with small notes", "Please change and resend"], { required: true }),
      long("Your notes", { show: when("What's your answer?", "not", "Approved") }),
    ],
    [
      "Sign here",
      terms("Once you approve", ["We'll draw the next stage from this set.", "Later changes may add time and cost.", "The builder prices from these sheets."]),
      text("Approved by", { required: true }), sign("Approval signature"),
    ],
  ], "Send my answer", ["Thank you", "We'll start the next stage from here."]),
  fresh("architecture.site-visit-times", "architecture", "Site visit times", ["booking"], "Find a time to walk the site together.", "appointment", "operations", [
    ["The visit", times("When can we walk the site?", DAYS, ["8 am", "10 am", "1 pm", "3 pm"], { required: true }), text("Site and how to get in", { required: true })],
    ["Who's coming", many("Who should be there?", ["Owner", "Builder", "Engineer", "Neighbor"]), text("What do you want to look at?"), email("Email")],
  ], "Suggest times", ["Thanks", "We'll send an invite for the time that works."]),
  fresh("architecture.room-by-room-wish-list", "architecture", "Room by room wish list", ["intake"], "What each room needs, side by side.", "brief intake", "sales operations", [
    [
      "Your rooms",
      table("What should each room do?", ["Kitchen", "Living room", "Main bedroom", "Bathroom", "Entry"], ["Must have", "Would love"], { required: true }),
      text("A room you don't have yet"),
    ],
    ["Your home", slider("People living there", 1, 10), files("Rooms you love"), fullName(), email("Email")],
  ], "Send my wish list", ["What a good list", "We'll bring it to our first sketch."], { comes: "multi" }),
  fresh("architecture.permit-set-checklist", "architecture", "Permit set checklist", ["feedback"], "Check a permit set before it goes to the city.", "checklist", "operations", [
    ["The set", matrix("Is it in the set?", ["Site plan", "Floor plans", "Structural sheets", "Energy forms", "Owner's signature", "Fee paid"], ["Yes", "No", "Not needed"], { required: true })],
    ["Sending it", text("Permit for which job?", { required: true }), text("Reviewed by", { required: true }), date("Going in on")],
  ], "Finish the check", ["Set checked", "Anything marked No goes back to the drawing team."]),
  fresh("architecture.house-style-sliders", "architecture", "House style sliders", ["survey"], "Slide your taste, and we'll bring pictures to match.", "personality product-finder", "marketing sales", [
    [
      "Your taste",
      slider("Cozy or open?", 0, 10, { required: true, help: "0 is cozy, 10 is open." }), slider("Old or new?", 0, 10, { required: true, help: "0 is old, 10 is new." }),
      slider("Plain or patterned?", 0, 10, { required: true, help: "0 is plain, 10 is patterned." }),
      slider("Wood or steel?", 0, 10, { required: true, help: "0 is wood, 10 is steel." }),
    ],
    ["Where to send ideas", text("A building you love"), email("Email")],
  ], "Send my style", ["Lovely taste", "We'll send a few homes that match."], { comes: "multi" }),
  fresh("architecture.life-in-your-new-building", "architecture", "Life in your new building", ["feedback"], "Ask people how the building feels six months after they move in.", "feedback survey", "success operations", [
    ["The building", stars("Daylight", { required: true }), stars("Sound", { required: true }), stars("Temperature", { required: true }), stars("Finding your way around")],
    ["Your days", text("Where do you like to sit?"), text("What would you change?")],
  ], "Send my answers", ["Thank you", "Your notes shape the next building we draw."], { comes: "multi" }),
  fresh("solar.panel-cleaning-order", "solar", "Panel cleaning order", ["order"], "Price a cleaning by panels and add-ons, then book it.", "order booking", "sales operations", [
    [
      "The cleaning",
      products("Cleaning and checks", { "Clean up to 20 panels": 149, "Each 10 more panels": 60, "Bird screen": 220, "System check": 85 }, { required: true, key: "clean" }),
      calc("Cleaning total", "clean_total", "ifempty({clean}, 0)"),
    ],
    [
      "Your roof",
      one("How high is the roof?", ["One floor", "Two floors", "Three or more"], { required: true }), address("Home with the panels", { required: true }), fullName(),
      phone("Phone", { required: true }),
    ],
  ], "Book a cleaning", ["You're booked in", "We'll text the day before we come."]),
  fresh("solar.roof-visit-times", "solar", "Roof visit times", ["booking"], "Tap the times someone could come and measure the roof.", "appointment", "sales operations", [
    ["The visit", times("Times we could come by", WEEK, ["9 am", "Noon", "3 pm"], { required: true }), one("Can we get to the attic?", ["Yes", "No", "Not sure"], { required: true })],
    ["Your home", text("Dogs or a gate we should know about?"), address("Address for the visit", { required: true }), fullName(), phone("Phone", { required: true })],
  ], "Set up a visit", ["Thanks", "We'll text you the time and who's coming."], { comes: "multi" }),
  fresh("solar.solar-handover-checklist", "solar", "Solar handover checklist", ["feedback"], "Go through the new system with the owner before you leave.", "checklist", "operations", [
    ["The handover", matrix("Shown to the owner", ["How to turn it off", "The app on their phone", "The warranty papers", "Who to call", "What the lights mean"], ["Done", "Do it later"], { required: true })],
    ["The system", text("Serial number on the inverter", { required: true }), stars("How the owner rates the install"), sign("Owner signs off")],
  ], "Finish the handover", ["Handover done", "The owner gets a copy with every number on it."], { kind: "checklist", copy: true }),
  fresh("solar.solar-install-review", "solar", "Solar install review", ["feedback"], "Ask how it went while the crew is still on their mind.", "csat testimonial", "success marketing", [
    [
      "The install",
      stars("The crew", { required: true }), stars("Clean-up", { required: true }), stars("How well we explained it", { required: true }),
      nps("Would you tell a neighbor about us?", { required: true }),
    ],
    ["Your words", text("What surprised you?"), yesno("May we share this on our website?"), email("Email")],
  ], "Send my review", ["Thank you", "Your crew will hear about this at the morning meeting."], { comes: "multi" }),
  fresh("solar.power-use-sliders", "solar", "Power use sliders", ["lead"], "Slide in what you run at home, and we'll size a system.", "qualify intake", "sales", [
    [
      "At home",
      slider("Hours a day the AC runs in summer", 0, 24, { required: true, unit: "hours" }), slider("Loads of laundry a week", 0, 20, { required: true }),
      slider("Miles a day in an electric car", 0, 150, { step: 5 }), slider("People home during the day", 0, 8),
    ],
    ["Where to send it", one("Is there a pool or hot tub?", ["Yes", "No"]), fullName(), email("Email")],
  ], "Size my system", ["We're on it", "We'll send a system size within one business day and what it could save."], { comes: "multi" }),
  fresh("security.keys-and-access-cards-order", "security", "Keys and access cards order", ["order"], "Order copies and get them signed for.", "order", "operations it", [
    [
      "What you need",
      products("Keys and cards", { "Office key": 8, "Access card": 15, "Parking tag": 20, "Lanyard": 3 }, { required: true, key: "cards" }),
      calc("Charged to your team", "card_total", "ifempty({cards}, 0)"),
    ],
    ["Who it's for", text("Person who gets them", { required: true }), text("Doors they need to open", { required: true }), text("Cost center"), email()],
  ], "Order", ["Order received", "Pick them up at the front desk with your ID."], { internal: true }),
  fresh("security.site-visitor-sign-in", "security", "Site visitor sign-in", ["registration"], "Visitors read the site rules, sign and get a badge.", "registration waiver", "operations", [
    [
      "Your visit",
      text("Visitor's name", { required: true }), text("Who are you here to see?", { required: true }), time("Time in", { required: true, half: true }),
      text("License plate", { half: true }),
    ],
    [
      "Site rules",
      terms("While you're here", ["Wear your badge where people can see it.", "Stay with your host.", "No photos without permission.", "If the alarm sounds, follow your host outside."]),
      sign("Visitor signature"),
    ],
  ], "Sign in", ["You're signed in", "Your host is on the way down."]),
  fresh("security.key-holder-agreement", "security", "Key holder agreement", ["intake"], "Keep track of who holds a key and what they promised.", "terms employee-onboarding", "operations hr", [
    ["The key", text("Number on the key", { required: true }), many("It opens", ["Front door", "Back door", "Safe", "Storage"], { required: true })],
    [
      "The promise",
      terms("Holding a key", ["Never copy or lend it.", "Report a lost key within the hour.", "Hand it back on your last day."]), text("Key holder", { required: true }),
      sign("Key holder signs"),
    ],
  ], "Sign for the key", ["Key signed out", "A copy of this goes in the key log."], { internal: true }),
  fresh("security.opening-and-closing-check", "security", "Opening and closing check", ["feedback"], "A nightly walk-through that takes two minutes.", "checklist inspection", "operations", [
    ["The walk", matrix("Check each one", ["Doors locked", "Windows shut", "Alarm set", "Lights off", "Cash in the safe"], ["Yes", "No", "Fixed it"], { required: true })],
    ["Tonight", one("Opening or closing?", ["Opening", "Closing"], { required: true }), text("Anything odd?"), text("Walked by", { required: true })],
  ], "Finish the check", ["All set", "Tomorrow's team can see what you found."], { also: ["retail"], internal: true }),
  fresh("security.guard-service-feedback", "security", "Guard service feedback", ["feedback"], "A short check with clients after the first month.", "csat feedback", "success operations", [
    [
      "The guards",
      stars("On time", { required: true }), stars("Polite with visitors", { required: true }), stars("Clear reports", { required: true }),
      smileys("How safe does the site feel?", { required: true }),
    ],
    ["Next month", text("A door or hour we should watch more"), company("Site or company", { required: true }), email()],
  ], "Send feedback", ["Thank you", "Your account lead will call about anything under four stars."], { comes: "multi" }),
  fresh("security.alarm-test-visit", "security", "Alarm test visit", ["booking"], "Book the yearly test at a time that won't scare anyone.", "appointment inspection", "operations", [
    ["The test", times("Quiet times for a loud test", DAYS, ["7 am", "Noon", "6 pm"], { required: true }), one("Kind of alarm", ["Fire", "Burglar", "Both"], { required: true })],
    [
      "The building",
      num("Floors in the building", { half: true }), text("Who has the alarm code?", { half: true }), text("Building address", { required: true }),
      phone("Phone", { required: true }), email("Email"),
    ],
  ], "Book the test", ["Test requested", "We'll call the monitoring center before we start."], { comes: "multi" }),
  fresh("security.loss-prevention-quiz", "security", "Loss prevention quiz", ["quiz"], "Five questions to see how ready a store team is.", "knowledge quiz", "operations hr", [
    [
      "On the floor",
      one("Someone walks out with a cart. What do you do first?", ["Block the door", "Note what they look like and call the manager", "Run after them"], { required: true, points: [0, 2, 0] }),
      one("What stops most theft?", ["A hello from staff", "A louder alarm", "Fewer mirrors"], { required: true, points: [2, 1, 0] }),
      one("A bag looks heavy. You", ["Search it", "Offer help with a smile", "Ignore it"], { required: true, points: [0, 2, 0] }),
    ],
    [
      "At the register",
      one("A card is declined three times. You", ["Ask for another way to pay", "Keep the card", "Try once more"], { required: true, points: [2, 0, 1] }),
      text("Name on the quiz", { required: true }),
    ],
  ], "Check my answers", { title: "Your result", text: "Go over it with your manager.", score: [{ min: 7, title: "Ready for the floor", text: "You put people first and stay safe. Share your answers with someone new." }, { min: 4, title: "Nearly there", text: "A good start. Read the store safety page again, then take one more try." }, { min: 0, title: "Let's practice", text: "Your manager will walk you through each case this week." }] }, { also: ["retail"], internal: true }),
  fresh("manufacturing.spare-parts-order", "manufacturing", "Spare parts order", ["order"], "Customers order common parts without calling the shop.", "order", "sales support", [
    [
      "Your parts",
      products("Common parts", { "Drive belt": 24, "Filter kit": 38, "Bearing set": 56, "Seal kit": 19 }, { required: true, key: "parts" }),
      calc("Parts total", "part_total", "ifempty({parts}, 0)"),
    ],
    [
      "Your machine",
      text("Serial number on the plate", { required: true }), file("Photo of the plate"), one("How fast?", ["Standard", "Overnight"], { required: true }), fullName(),
      email(),
    ],
  ], "Order parts", ["Order received", "We'll check each part against your serial number before it ships."], { comes: "multi" }),
  fresh("manufacturing.shift-production-count", "manufacturing", "Shift production count", ["request"], "Each line writes its count at the end of the shift.", "tracking report", "operations", [
    [
      "The count",
      table("Counts by line", ["Line 1", "Line 2", "Line 3"], ["Made", "Scrap", "Minutes down"], { required: true }),
      one("Which shift?", ["Day", "Evening", "Night"], { required: true }),
    ],
    ["Handing over", text("What should the next shift know?"), text("Shift lead", { required: true })],
  ], "Hand over", ["Count saved", "The next shift can see your notes."], { internal: true }),
  fresh("manufacturing.supplier-scorecard", "manufacturing", "Supplier scorecard", ["feedback"], "Rate each supplier the same way every quarter.", "vendor scorecard evaluation", "operations finance", [
    [
      "This quarter",
      text("Which supplier?", { required: true }), scale("Quality", "Many problems", "None", { required: true }),
      scale("On time", "Often late", "Always", { required: true }), scale("Price", "High", "Fair", { required: true }),
      scale("Easy to work with", "Hard", "Easy", { required: true }),
    ],
    ["Next quarter", one("What should we do?", ["Give them more work", "Keep it the same", "Look for someone else"], { required: true }), text("Scored by", { required: true })],
  ], "Save the score", ["Scorecard saved", "Scores go to the buying team on the first of the month."], { internal: true, comes: "multi" }),
  fresh("manufacturing.shop-floor-safety-quiz", "manufacturing", "Shop floor safety quiz", ["quiz"], "Four questions before anyone starts a machine.", "knowledge", "operations hr", [
    [
      "Before you start",
      one("A guard is missing. You", ["Run it slowly", "Lock it out and tell the lead", "Tape a sign on it"], { required: true, points: [0, 2, 0] }),
      one("Gloves near a spinning part?", ["Always", "Never"], { required: true, points: [0, 2] }),
    ],
    [
      "If it goes wrong",
      one("Someone is hurt. First you", ["Stop the machine", "Find the first aid kit", "Write it down"], { required: true, points: [2, 1, 0] }),
      one("When do you report a near miss?", ["The same shift", "At the end of the week", "Only if someone was hurt"], { required: true, points: [2, 0, 0] }),
      text("Badge number", { required: true }),
    ],
  ], "Finish the quiz", { title: "Quiz done", text: "Your lead has your score.", score: [{ min: 7, title: "Cleared to start", text: "You know the rules that matter most. Pick up your badge sticker." }, { min: 0, title: "One more talk first", text: "Your lead will go over the answers with you before you start." }] }, { internal: true }),
  fresh("manufacturing.line-change-request", "manufacturing", "Line change request", ["request"], "Ask for a change on the line, and show what it would save.", "feature-request request", "operations", [
    ["The change", rows("Changes you're asking for", ["Change", "Minutes saved a day:number", "Cost:number"], "Add a change", { required: true }), file("Sketch or photo")],
    ["Who's asking", one("Which area?", ["Assembly", "Packing", "Machining", "Warehouse"], { required: true }), text("Your name", { required: true })],
  ], "Ask for the change", ["Request received", "The Thursday meeting goes through each one."], { internal: true }),
  fresh("logistics.moving-boxes-and-supplies", "logistics", "Moving boxes and supplies", ["order"], "Order boxes, tape and wrap by the size of the move.", "order", "sales", [
    [
      "Your supplies",
      products("Moving supplies", { "Small box": 2, "Large box": 4, "Wardrobe box": 14, "Tape roll": 4, "Bubble wrap": 16 }, { required: true, key: "boxes" }),
      calc("Supplies come to", "box_total", "ifempty({boxes}, 0)"),
    ],
    ["Delivery", date("Drop them off on", { required: true }), address("Where are you packing?", { required: true }), fullName(), phone()],
  ], "Order supplies", ["Boxes are coming", "Unused boxes go back for a full refund."], { also: ["retail"] }),
  fresh("logistics.dock-time-request", "logistics", "Dock time request", ["booking"], "Drivers ask for a dock, and nobody waits in the yard.", "booking reservation", "operations", [
    [
      "The dock",
      times("Dock times that work", DAYS, ["6 am", "9 am", "Noon", "3 pm"], { required: true }), one("Loading or unloading?", ["Loading", "Unloading"], { required: true }),
      slider("Pallets on the truck", 1, 30, { required: true }),
    ],
    ["The truck", text("Reference number on the load", { required: true }), text("Carrier", { required: true }), phone("Driver's phone", { required: true }), email("Email")],
  ], "Ask for a dock", ["Request received", "We'll text the dock number to the driver."], { comes: "multi" }),
  fresh("logistics.packing-list", "logistics", "Packing list", ["intake"], "What's in each box, so nothing goes missing.", "checklist tracking", "operations", [
    ["The boxes", rows("Boxes in this shipment", ["Box number", "What's inside", "Weight:number"], "Add a box", { required: true, max: 30 }), yesno("Anything breakable?")],
    ["The shipment", text("Going to", { required: true }), date("Leaving on", { required: true }), text("Packed by", { required: true })],
  ], "Save the list", ["List saved", "Print a copy for the outside of box one."], { also: ["ecommerce"] }),
  fresh("logistics.accident-scene-checklist", "logistics", "Accident scene checklist", ["request"], "What a driver does first, one line at a time.", "incident checklist", "operations", [
    [
      "At the scene",
      matrix("Have you done this?", ["Moved to a safe place", "Checked for injuries", "Called the police", "Taken photos", "Swapped insurance details"], ["Yes", "Not yet"], { required: true }),
      files("Photos from the scene"),
    ],
    [
      "The facts",
      text("Where are you?", { required: true }), one("Is the truck safe to drive?", ["Yes", "No", "Not sure"], { required: true }), text("Driver", { required: true }),
      phone("A number that works right now", { required: true }),
    ],
  ], "Send to dispatch", ["We've got it", "Stay where you are. Dispatch is calling you now."], { also: ["automotive"], internal: true, comes: "multi" }),
  fresh("logistics.leave-it-at-the-door", "logistics", "Leave it at the door", ["request"], "Sign once, and drivers can leave parcels where you say.", "consent", "operations support", [
    [
      "The spot",
      one("Where should we leave it?", ["Front porch", "Side door", "Garage", "With a neighbor"], { required: true }),
      text("How to find it", { placeholder: "Behind the blue planter" }),
    ],
    [
      "Your OK",
      terms("When we leave a parcel", ["We'll take a photo of where we left it.", "Once it's there, it's in your care.", "You can change your mind any time."]),
      address("Delivery address", { required: true }), fullName(), sign("Sign to allow it"),
    ],
  ], "Save my choice", ["Saved", "Your driver sees this from the next delivery."]),
  fresh("logistics.rate-your-delivery", "logistics", "Rate your delivery", ["feedback"], "Two taps on a phone at the door.", "csat feedback", "support operations", [
    ["Your delivery", smileys("How did it go?", { required: true }), stars("Your driver", { required: true }), thumbs("Did it arrive in one piece?", { required: true })],
    ["Tell us more", text("What should the driver know next time?"), text("Tracking number")],
  ], "Rate my delivery", ["Thanks", "We share the good notes with your driver."]),
  fresh("automotive.fuel-cost-check", "automotive", "Fuel cost check", ["survey"], "Two sentences in, and you know what the drive costs a month.", "calculator", "sales marketing", [
    [
      "Your driving",
      num("Miles a week", { required: true, key: "miles", placeholder: "150", min: 1, max: 5000 }),
      num("Miles to the gallon", { required: true, key: "mpg", placeholder: "28", min: 5, max: 150 }),
      num("Price of a gallon", { required: true, key: "gas", placeholder: "3.40", min: 1, max: 15 }),
    ],
    ["Your cost", calc("Fuel in a month", "fuel", "round({miles} * 4.33 / {mpg} * {gas})"), email("Email")],
  ], "Send me the numbers", ["Sent", "It comes with three cars that would cost less to drive."], { say: ["I drive {miles} miles a week.", "My car gets {mpg} miles to the gallon, and gas is ${gas}.", "Send the numbers to {email}."] }),
  fresh("ecommerce.return-in-a-sentence", "ecommerce", "Return in a sentence", ["request"], "Start a return by finishing two lines.", "return", "support", [
    [
      "Your return",
      text("Order", { required: true, key: "order", placeholder: "order number" }), text("Item", { required: true, key: "item", placeholder: "the blue jacket" }),
      drop("What went wrong", ["it doesn't fit", "it arrived broken", "it's the wrong one", "I changed my mind"], { required: true, key: "why", placeholder: "why" }),
    ],
    ["What's next", drop("What you'd like", ["my money back", "a different size", "store credit"], { required: true, key: "want", placeholder: "what you'd like" }), email("Email")],
  ], "Start my return", ["Your return has started", "A label is on its way to your inbox."], { say: ["I'm sending back {item} from order {order}, because {why}.", "I'd like {want}.", "Send the label to {email}."], also: ["retail"] }),
  fresh("retail.return-several-items", "retail", "Return several items", ["request"], "One form for the whole bag of returns.", "return", "support operations", [
    [
      "Your items",
      rows("Items coming back", ["Item", "Size or color", "Reason"], "Add an item", { required: true, max: 15 }),
      one("Do you have the receipt?", ["Yes", "On my card", "No"], { required: true }),
    ],
    ["Your refund", one("How should we refund you?", ["Back to my card", "Store credit", "Swap for something else"], { required: true }), fullName(), email("Email")],
  ], "Send my list", ["Thanks", "Bring the bag in, and we'll have this list ready."]),
  fresh("retail.return-at-the-counter", "retail", "Return at the counter", ["request"], "Four taps for staff, and the line keeps moving.", "return", "support operations", [
    [
      "The item",
      one("What came back?", ["Clothing", "Shoes", "Home", "Electronics"], { required: true }),
      one("What shape is it in?", ["New", "Opened", "Damaged"], { required: true }), one("Why?", ["Size", "Color", "Broken", "Changed mind"], { required: true }),
    ],
    ["The refund", one("Give back", ["Card", "Cash", "Store credit"], { required: true }), text("Receipt number")],
  ], "Finish the return", ["Return recorded", "Put the item in the bin by the back door."], { kind: "tap", internal: true }),
  fresh("beauty.salon-product-refill", "beauty", "Salon product refill", ["order"], "Clients reorder what you sent them home with.", "order", "sales", [
    [
      "Your refill",
      products("Take-home products", { "Shampoo": 24, "Conditioner": 26, "Styling cream": 22, "Heat spray": 19 }, { required: true, key: "bottles" }),
      calc("Refill total", "refill_total", "ifempty({bottles}, 0)"),
    ],
    ["Pickup", one("How will you get it?", ["At my next visit", "Mail it to me"], { required: true }), fullName(), email("Email")],
  ], "Order my refill", ["It's set aside", "We'll have it at the front desk with your name on it."]),
  fresh("beauty.bridal-trial-times", "beauty", "Bridal trial times", ["booking"], "Pick a trial that lines up with the dress fitting.", "wedding appointment", "operations", [
    [
      "The trial",
      times("Times you could come in", ["Tue", "Wed", "Thu", "Fri", "Sat"], ["10 am", "1 pm", "4 pm"], { required: true }),
      many("What should we try?", ["Hair up", "Hair down", "Natural makeup", "Bold makeup"], { required: true }),
    ],
    ["The day", date("Wedding day", { required: true }), slider("Others who need hair or makeup", 0, 12), fullName(), phone("Phone", { required: true })],
  ], "Book my trial", ["So exciting", "Bring a photo of the dress to the trial."], { also: ["events"], comes: "multi" }),
  fresh("beauty.patch-test-consent", "beauty", "Patch test consent", ["intake"], "Record a skin test before lashes, color or brows.", "consent", "operations care", [
    [
      "The test",
      one("Testing for", ["Hair color", "Lash glue", "Brow tint"], { required: true }), date("Test day", { required: true, half: true }),
      text("Where on the skin?", { half: true }),
    ],
    [
      "Sign here",
      terms("Before we treat you", ["Leave the spot alone for 24 hours.", "Call us if it itches, swells or burns.", "We won't treat you if there's a reaction."]),
      text("Client name", { required: true }), sign("Client signs here"),
    ],
  ], "Sign", ["Test recorded", "If the spot stays calm, we'll see you at your visit."]),
  fresh("beauty.allergy-check-before-your-visit", "beauty", "Allergy check before your visit", ["intake"], "A quick yes or no list that keeps clients safe.", "patient-intake checklist", "care operations", [
    ["Your skin", matrix("Have you had a reaction to these?", ["Hair dye", "Nail glue", "Latex", "Perfume", "Wax"], ["Yes", "No", "Not sure"], { required: true })],
    ["Your health", yesno("Are you pregnant or nursing?"), text("Medicine you put on your skin"), fullName(), phone()],
  ], "Send my answers", ["Thank you", "We'll set out products that suit you."]),
  fresh("beauty.find-your-scent", "beauty", "Find your scent", ["survey"], "Rate five smells, and we'll match you with a bottle.", "product-finder", "sales marketing", [
    [
      "Rate each one",
      stars("Fresh laundry", { required: true }), stars("Campfire", { required: true }), stars("Orange peel", { required: true }), stars("Vanilla", { required: true }),
      stars("Rain on grass"),
    ],
    ["Your match", one("When would you wear it?", ["Every day", "Nights out", "Special days"]), email("Email")],
  ], "Find my scent", ["We have a match in mind", "Look for two samples to try in your inbox."], { also: ["retail"], comes: "multi" }),
  fresh("fitness.find-your-bike-size", "fitness", "Find your bike size", ["survey"], "Slide your height and your rides, and get a frame size.", "product-finder", "sales", [
    ["You", slider("Your height in inches", 54, 80, { required: true }), slider("Your inseam in inches", 24, 38, { required: true })],
    ["Your rides", slider("Miles on a normal ride", 1, 100), one("Mostly on", ["Roads", "Trails", "Both"], { required: true }), email("Email")],
  ], "Find my size", ["Your size is on its way", "Come by for a test ride before you choose."], { also: ["sports", "retail"] }),
  fresh("fitness.habit-week", "fitness", "Habit week", ["feedback"], "Mark each habit once a week and see what sticks.", "tracking", "success", [
    ["This week", matrix("How did it go?", ["Moved for 30 minutes", "Slept 7 hours", "Drank enough water", "Ate vegetables", "Took a day off"], ["Most days", "Some days", "Not this week"], { required: true })],
    ["Next week", text("One habit to work on", { required: true }), text("What got in the way?"), email("Email")],
  ], "Save my week", ["Week saved", "Small steps count. See you next Sunday."], { also: ["coaching", "wellness"] }),
  fresh("pets.kennel-extras-order", "pets", "Kennel extras order", ["order"], "Treats, walks and baths to add to a stay.", "order", "sales care", [
    [
      "Extras",
      products("Treats and care", { "Extra walk": 12, "Bath before pickup": 35, "Playtime": 15, "Bedtime treat": 4 }, { required: true, key: "extras" }),
      calc("Added to the stay", "extra_total", "ifempty({extras}, 0)"),
    ],
    ["Your pet", text("Pet staying with us", { required: true }), range("Dates of the stay", { required: true }), phone("Phone", { required: true })],
  ], "Add to the stay", ["Tails are wagging", "We'll send a photo on the first day."]),
];
