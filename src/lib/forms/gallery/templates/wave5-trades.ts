// Wave 5 (docs/diverse-forms-plan.md Part 4). Land, buildings and goods: farms, architects, solar, makers, movers, shops and security.
// Each names its pages beside their questions, and asks for contact details last.
import type { FormTemplate } from "../types.ts";
import { fullName, email, phone, company, address, text, long, num, one, many, drop, yesno, matrix, stars, nps, scale, date, time, range, file, files, sign, products, table, rows, DAYS, WEEK, times, smileys, thumbs, slider, terms, when, fresh } from "./build.ts";
import { calc } from "./calcKit.ts";

export const WAVE5_TRADES: FormTemplate[] = [
  fresh("agriculture.plant-sale-order", "agriculture", "Plant sale order", ["order"], "Take advance plant orders and let customers choose a pickup weekend.", "order", "sales operations", [
    [
      "Your plants",
      products("Spring plants", { "Tomato, 4 inch": 5, "Herb trio": 12, "Pepper six-pack": 6, "Hanging basket": 28 }, { required: true, key: "plants" }),
      calc("Order total", "plant_total", "ifempty({plants}, 0)"),
    ],
    ["Pickup", one("Preferred pickup weekend", ["First weekend in May", "Second weekend in May", "Third weekend in May"], { required: true }), fullName(), phone()],
  ], "Place plant order", ["Your plants are reserved", "We will write to you when your plants are ready."], { seasons: [2, 3, 4] }),
  fresh("agriculture.hay-and-feed-order", "agriculture", "Hay and feed order", ["order"], "Take orders for hay and feed, with delivery options and a running total.", "order quote", "sales operations", [
    [
      "Your order",
      products("Hay and feed products", { "Square bale": 9, "Round bale": 65, "Grain, 50 lb bag": 18, "Mineral block": 11 }, { required: true, key: "feed" }),
      one("Pickup or delivery", ["Pickup", "Delivery within 20 miles", "Delivery beyond 20 miles"], { required: true, key: "drop", points: [0, 60, 120] }),
      calc("Total including delivery", "feed_total", "ifempty({feed}, 0) + ifempty({drop}, 0)"),
    ],
    ["The barn", address("Delivery address"), fullName(), phone("Phone", { required: true })],
  ], "Place feed order", ["Your order has been received", "We will call you to arrange the day."]),
  fresh("agriculture.farm-stand-order", "agriculture", "Farm stand order", ["order"], "Take orders for this week's fresh produce and schedule a pickup day.", "order", "sales", [
    [
      "Fresh this week",
      products("Farm stand items", { "Eggs, dozen": 6, "Honey jar": 11, "Salad greens": 5, "Potatoes, 5 lb": 7, "Flowers": 12 }, { required: true, key: "stand" }),
      calc("Total due at pickup", "stand_total", "ifempty({stand}, 0)"),
    ],
    ["Pickup", one("Preferred pickup day", ["Wednesday", "Saturday"], { required: true }), text("Name for the order", { required: true }), email("Email")],
  ], "Place order", ["Your order has been received", "Your bag will be in the cooler, labeled with your name."], { also: ["food"] }),
  fresh("agriculture.harvest-log", "agriculture", "Harvest log", ["request"], "Record each load picked by crop, field and number of crates.", "tracking report", "operations", [
    ["Today's loads", rows("Loads harvested", ["Crop", "Field", "Crates:number"], "Add a load", { required: true, max: 30 }), date("Harvest date", { required: true })],
    ["Notes", one("Weather conditions", ["Dry", "Damp", "Rain"]), text("Crew lead's name", { required: true })],
  ], "Submit harvest log", ["Your harvest log has been saved", "The packing shed can now see today's count."]),
  fresh("agriculture.livestock-health-log", "agriculture", "Livestock health log", ["request"], "Record treatments by animal, including medicine and withdrawal clearance dates.", "tracking report", "operations care", [
    ["Treatments", rows("Animals treated", ["Tag", "Reason for treatment", "Medicine", "Clearance date:date"], "Add an animal", { required: true, max: 20 }), yesno("Did a veterinarian visit?", { key: "did_the_vet_visit" })],
    ["Today", text("Veterinarian's advice", { show: when("Did a veterinarian visit?", "is", true) }), text("Recorded by", { required: true })],
  ], "Save health log", ["Your health log has been saved", "Please keep the medicine bottle until the clearance date has passed."], { also: ["pets"] }),
  fresh("agriculture.pasture-lease", "agriculture", "Pasture lease", ["application"], "Lease grazing land with clear terms, dates and a signature.", "terms rental", "founders operations", [
    [
      "Land details",
      text("Pasture to be leased", { required: true }), num("Acres to lease", { required: true, half: true }), num("Number of livestock", { half: true }),
      range("Lease dates", { required: true }),
    ],
    [
      "Terms and signature",
      terms("Lease terms", ["Rent is due on the first of each month.", "The renter keeps fences and water systems in good repair.", "The owner may enter the land with one day's notice.", "Either party may end the lease with 60 days' notice."]),
      fullName("Renter's name"), email("Email"), sign("Renter's signature"),
    ],
  ], "Sign the lease", ["Your signed lease has been received", "We will add our signature and send you both copies."], { copy: true, comes: "multi" }),
  fresh("agriculture.farm-visit-waiver", "agriculture", "Farm visit waiver", ["registration"], "Share farm safety rules with visitors and collect a signature before the tour.", "waiver", "operations events", [
    [
      "Farm work",
      terms("Safety guidelines", ["Wear closed shoes, as the ground is uneven.", "Animals can kick or bite.", "Stay behind the rope when a machine is running.", "Wash your hands before you eat."]),
      num("Number of children in your group", { half: true }),
    ],
    ["Signature", text("Names of all visitors", { required: true }), date("Visit date", { required: true }), sign("Signature of a responsible adult")],
  ], "Sign waiver", ["Your signed waiver has been received", "Welcome to the farm. Maps are available at the barn door."]),
  fresh("agriculture.farm-tour-times", "agriculture", "Farm tour times", ["booking"], "Let schools, families and clubs request a farm tour at a convenient time.", "booking", "events operations", [
    [
      "Tour details",
      times("Preferred tour times", ["Wed", "Thu", "Fri", "Sat"], ["9:30 am", "11 am", "1:30 pm"], { required: true }),
      slider("Number of people in your group", 1, 60, { required: true }),
    ],
    ["Group details", one("Type of group", ["School", "Family", "Club"], { required: true }), yesno("Does anyone in your group use a wheelchair?"), fullName(), email("Email")],
  ], "Request a tour", ["Your tour request has been received", "We will write to you to confirm your tour time."], { comes: "multi" }),
  fresh("agriculture.organic-readiness-check", "agriculture", "Organic readiness check", ["survey"], "Assess whether a farm meets the main requirements for organic certification.", "eligibility checklist", "operations founders", [
    ["Your fields", matrix("Are these requirements in place?", ["Three years without prohibited sprays", "Written field records", "Buffer strips along the road", "Organic seed in stock", "Separate storage for organic crops"], ["Yes", "In progress", "No"], { required: true })],
    ["Next step", num("Acres to be certified", { half: true }), fullName(), email("Email")],
  ], "Submit responses", ["Your responses have been received", "We will write to you with the items to complete first."]),
  fresh("agriculture.farm-box-feedback", "agriculture", "Farm box feedback", ["feedback"], "Let members rate their farm box to help you plan the next one.", "feedback csat", "success operations", [
    ["This week's box", stars("Freshness", { required: true }), stars("Variety", { required: true }), smileys("Box size")],
    ["Next week", many("What would you like to receive more of?", ["Greens", "Fruit", "Root vegetables", "Herbs"]), text("Is there anything you would prefer not to receive?")],
  ], "Submit feedback", ["Thank you for your feedback", "We will use your comments when we plan the next box on Monday."]),
  fresh("architecture.printed-drawings-order", "architecture", "Printed drawings order", ["order"], "Let builders order printed plan sets by size, for pickup or delivery.", "order", "operations", [
    [
      "Your prints",
      products("Plan sets", { "Half size set": 35, "Full size set": 80, "Single sheet": 6, "Laminated cover sheet": 14 }, { required: true, key: "sets" }),
      calc("Printing total", "print_total", "ifempty({sets}, 0)"),
    ],
    [
      "The job",
      text("Project name or number", { required: true }), one("Preferred delivery method", ["Pickup", "Courier delivery to the site"], { required: true }), fullName(),
      email("Email"),
    ],
  ], "Order prints", ["Your print order has been received", "Your plan sets will be ready by the end of the day."]),
  fresh("architecture.material-samples-order", "architecture", "Material samples order", ["order"], "Let clients order material samples to review before making a decision.", "order", "operations sales", [
    [
      "Your samples",
      products("Material samples", { "Wood floors, 3 kinds": 12, "Stone, 4 kinds": 18, "Tile, 6 kinds": 15, "Paint cards": 4 }, { required: true, key: "samples" }),
      text("Room the samples are for"), calc("Samples total", "sample_total", "ifempty({samples}, 0)"),
    ],
    ["Delivery details", address("Delivery address", { required: true }), fullName(), email("Email")],
  ], "Order samples", ["Your sample order has been received", "We recommend viewing the samples in both daylight and lamplight before you choose."], { also: ["construction"] }),
  fresh("architecture.design-services-agreement", "architecture", "Design services agreement", ["intake"], "Set out fees, revisions and ownership of drawings, and collect a signature.", "terms", "founders sales", [
    ["The project", text("Project and address", { required: true }), one("Fee arrangement", ["Fixed fee", "Hourly rate", "Percentage of construction cost"], { required: true })],
    [
      "The agreement",
      terms("Terms of agreement", ["Work begins when the first payment is received.", "Two rounds of changes are included in the fee.", "We own the drawings, and you may build from them once.", "Permit fees are paid by the client."]),
      fullName("Client or authorized representative"), email("Email"), sign("Client signature"),
    ],
  ], "Sign agreement", ["Your signed agreement has been received", "We will send you the signed copy and a start date."], { copy: true }),
  fresh("architecture.drawing-approval", "architecture", "Drawing approval", ["feedback"], "Record a client's decision and comments on a set of drawings.", "terms release", "operations", [
    [
      "The drawings",
      text("Drawing set name and date", { required: true }),
      one("Your decision", ["Approved", "Approved with minor comments", "Revisions requested"], { key: "whats_your_answer", required: true }),
      long("Your comments", { show: when("Your decision", "not", "Approved") }),
    ],
    [
      "Signature",
      terms("Effect of your approval", ["We will base the next stage of drawings on this set.", "Later changes may add time and cost.", "The builder will base pricing on these sheets."]),
      text("Approved by", { required: true }), sign("Approval signature"),
    ],
  ], "Submit decision", ["Your decision has been received", "We will proceed to the next stage based on your response."]),
  fresh("architecture.site-visit-times", "architecture", "Site visit times", ["booking"], "Find a suitable time for a site visit and confirm who should attend.", "appointment", "operations", [
    ["The visit", times("Preferred times for the site visit", DAYS, ["8 am", "10 am", "1 pm", "3 pm"], { required: true }), text("Site address and access instructions", { required: true })],
    ["Guests", many("Who should attend?", ["Owner", "Builder", "Engineer", "Neighbor"]), text("Which areas would you like to review?"), email("Email")],
  ], "Submit preferred times", ["Your preferred times have been received", "We will send an invitation for the time that suits everyone."]),
  fresh("architecture.room-by-room-wish-list", "architecture", "Room by room wish list", ["intake"], "Learn what clients consider essential or desirable in each room of their home.", "brief intake", "sales operations", [
    [
      "Your rooms",
      table("How important is each room to you?", ["Kitchen", "Living room", "Main bedroom", "Bathroom", "Entry"], ["Essential", "Desirable"], { required: true }),
      text("Is there a room you would like to add?"),
    ],
    ["Your home", slider("Number of people in the household", 1, 10), files("Photos or examples of rooms you like"), fullName(), email("Email")],
  ], "Submit wish list", ["Your wish list has been received", "We will refer to it when we prepare our first sketch."], { comes: "multi" }),
  fresh("architecture.permit-set-checklist", "architecture", "Permit set checklist", ["feedback"], "Confirm that a permit set is complete before it is submitted to the city.", "checklist", "operations", [
    ["The set", matrix("Is each item included in the set?", ["Site plan", "Floor plans", "Structural sheets", "Energy forms", "Owner's signature", "Fee paid"], ["Yes", "No", "Not required"], { required: true })],
    ["Delivery details", text("Project name", { required: true }), text("Reviewed by", { required: true }), date("Planned submission date")],
  ], "Submit checklist", ["Your checklist has been submitted", "Items marked No will be returned to the drawing team."]),
  fresh("architecture.house-style-sliders", "architecture", "House style preferences", ["survey"], "Learn a client's style preferences so you can share suitable design examples.", "personality product-finder", "marketing sales", [
    [
      "Style preferences",
      slider("Do you prefer cozy or open spaces?", 0, 10, { required: true, help: "0 is cozy, 10 is open." }), slider("Do you prefer traditional or modern design?", 0, 10, { required: true, help: "0 is traditional, 10 is modern." }),
      slider("Do you prefer plain or patterned finishes?", 0, 10, { required: true, help: "0 is plain, 10 is patterned." }),
      slider("Do you prefer wood or steel?", 0, 10, { required: true, help: "0 is wood, 10 is steel." }),
    ],
    ["Contact details", text("A building you admire"), email("Email")],
  ], "Submit preferences", ["Your preferences have been received", "We will send you a few examples of homes that match your preferences."], { comes: "multi" }),
  fresh("architecture.life-in-your-new-building", "architecture", "Life in your new building", ["feedback"], "Gather occupants' feedback on a building six months after they move in.", "feedback survey", "success operations", [
    ["The building", stars("Daylight", { required: true }), stars("Noise levels", { required: true }), stars("Temperature", { required: true }), stars("Ease of finding your way around")],
    ["Your experience", text("Where in the building do you prefer to sit?"), text("What would you like to see changed?")],
  ], "Submit feedback", ["Thank you for your feedback", "Your comments will help us design our next building."], { comes: "multi" }),
  fresh("solar.panel-cleaning-order", "solar", "Panel cleaning order", ["order"], "Let customers price and request a solar panel cleaning with optional services.", "order booking", "sales operations", [
    [
      "The cleaning",
      products("Cleaning and inspection services", { "Cleaning, up to 20 panels": 149, "Each 10 more panels": 60, "Bird screen": 220, "System check": 85 }, { required: true, key: "clean" }),
      calc("Cleaning total", "clean_total", "ifempty({clean}, 0)"),
    ],
    [
      "Your roof",
      one("Number of floors in the building", ["One floor", "Two floors", "Three or more floors"], { required: true }), address("Address of the property", { required: true }), fullName(),
      phone("Phone", { required: true }),
    ],
  ], "Request cleaning", ["Your cleaning request has been received", "We will send you a text message the day before we visit."]),
  fresh("solar.roof-visit-times", "solar", "Roof visit times", ["booking"], "Let homeowners choose suitable times for a roof measurement visit.", "appointment", "sales operations", [
    ["Visit details", times("Preferred times for the visit", WEEK, ["9 am", "Noon", "3 pm"], { required: true }), one("Is the attic accessible?", ["Yes", "No", "Not sure"], { required: true })],
    ["Your home", text("Are there any pets or gates we should know about?"), address("Address for the visit", { required: true }), fullName(), phone("Phone", { required: true })],
  ], "Request visit", ["Your visit request has been received", "We will text you the visit time and the name of the person visiting."], { comes: "multi" }),
  fresh("solar.solar-handover-checklist", "solar", "Solar handover checklist", ["feedback"], "Record that the new solar system has been explained to and accepted by the owner.", "checklist", "operations", [
    ["The handover", matrix("Items explained to the owner", ["How to turn the system off", "Mobile app setup", "Warranty documents", "Support contact details", "Meaning of the indicator lights"], ["Completed", "To be completed later"], { required: true })],
    ["The system", text("Inverter serial number", { required: true }), stars("Owner's rating of the installation"), sign("Owner's signature")],
  ], "Submit checklist", ["The handover has been completed", "The owner will receive a copy that includes all recorded details."], { kind: "checklist", copy: true }),
  fresh("solar.solar-install-review", "solar", "Solar install review", ["feedback"], "Gather feedback on the crew, cleanup and communication after an installation.", "csat testimonial", "success marketing", [
    [
      "Your installation",
      stars("Installation crew", { required: true }), stars("Site cleanup", { required: true }), stars("Clarity of our explanations", { required: true }),
      nps("Would you recommend us to a neighbor?", { required: true }),
    ],
    ["Your comments", text("Did anything differ from your expectations?"), yesno("May we share your review on our website?"), email("Email")],
  ], "Submit review", ["Thank you for your review", "We will share your comments with your crew at the morning meeting."], { comes: "multi" }),
  fresh("solar.power-use-sliders", "solar", "Home energy use estimate", ["lead"], "Collect household energy use so you can recommend a suitable solar system size.", "qualify intake", "sales", [
    [
      "Household energy use",
      slider("Hours of air conditioning per day in summer", 0, 24, { required: true, unit: "hours" }), slider("Loads of laundry per week", 0, 20, { required: true }),
      slider("Miles driven per day in an electric car", 0, 150, { step: 5 }), slider("Number of people at home during the day", 0, 8),
    ],
    ["Property and contact details", one("Do you have a pool or hot tub?", ["Yes", "No"]), fullName(), email("Email")],
  ], "Request system estimate", ["Your request has been received", "Within one business day, we will send a recommended system size and its potential savings."], { comes: "multi" }),
  fresh("security.keys-and-access-cards-order", "security", "Keys and access cards order", ["order"], "Order keys and access cards and record who will receive them.", "order", "operations it", [
    [
      "Requirements",
      products("Keys and cards", { "Office key": 8, "Access card": 15, "Parking tag": 20, "Lanyard": 3 }, { required: true, key: "cards" }),
      calc("Total charged to your team", "card_total", "ifempty({cards}, 0)"),
    ],
    ["Recipient information", text("Name of the recipient", { required: true }), text("Doors requiring access", { required: true }), text("Cost center"), email()],
  ], "Place order", ["Your order has been received", "Please collect your items at the front desk with your ID."], { internal: true }),
  fresh("security.site-visitor-sign-in", "security", "Site visitor sign-in", ["registration"], "Register visitors, share the site rules and collect a signature.", "registration waiver", "operations", [
    [
      "Your visit",
      text("Visitor's name", { required: true }), text("Name of your host", { required: true }), time("Arrival time", { required: true, half: true }),
      text("Vehicle license plate", { half: true }),
    ],
    [
      "Site rules",
      terms("Site rules", ["Wear your badge where it is clearly visible.", "Remain with your host at all times.", "Photography is not allowed without permission.", "If the alarm sounds, follow your host outside."]),
      sign("Visitor signature"),
    ],
  ], "Sign in", ["You are now signed in", "Your host is on the way to meet you."]),
  fresh("security.key-holder-agreement", "security", "Key holder agreement", ["intake"], "Record who holds each key and their agreement to the key holder terms.", "terms employee-onboarding", "operations hr", [
    ["The key", text("Key number", { required: true }), many("What does the key open?", ["Front door", "Back door", "Safe", "Storage"], { required: true })],
    [
      "Commitment",
      terms("Key holder responsibilities", ["Do not copy or lend the key.", "Report a lost key within one hour.", "Return the key on your last day."]), text("Key holder's name", { required: true }),
      sign("Key holder's signature"),
    ],
  ], "Sign agreement", ["Your agreement has been recorded", "A copy will be kept in the key log."], { internal: true }),
  fresh("security.opening-and-closing-check", "security", "Opening and closing check", ["feedback"], "Record a quick security check when the premises are opened or closed.", "checklist inspection", "operations", [
    ["The walk", matrix("Status of each item", ["Doors locked", "Windows closed", "Alarm set", "Lights off", "Cash in the safe"], ["Yes", "No", "Corrected"], { required: true })],
    ["This evening", one("Type of check", ["Opening check", "Closing check"], { required: true }), text("Did you notice anything unusual?"), text("Completed by", { required: true })],
  ], "Submit check", ["Your security check has been submitted", "Tomorrow's team will be able to see your notes."], { also: ["retail"], internal: true }),
  fresh("security.guard-service-feedback", "security", "Guard service feedback", ["feedback"], "Gather client feedback on the guard service after the first month.", "csat feedback", "success operations", [
    [
      "Guard service",
      stars("Punctuality", { required: true }), stars("Courtesy toward visitors", { required: true }), stars("Clarity of reports", { required: true }),
      smileys("How safe does the site feel?", { required: true }),
    ],
    ["Next month", text("Are there areas or times that need more attention?"), company("Site or company name", { required: true }), email()],
  ], "Submit feedback", ["Thank you for your feedback", "Your account lead will call you about any rating below four stars."], { comes: "multi" }),
  fresh("security.alarm-test-visit", "security", "Alarm test visit", ["booking"], "Schedule the annual alarm test at a time that causes the least disruption.", "appointment inspection", "operations", [
    ["Test details", times("Preferred times for the alarm test", DAYS, ["7 am", "Noon", "6 pm"], { required: true }), one("Type of alarm", ["Fire", "Burglar", "Both"], { required: true })],
    [
      "Building details",
      num("Number of floors in the building", { half: true }), text("Contact person for alarm access", { half: true }), text("Building address", { required: true }),
      phone("Phone", { required: true }), email("Email"),
    ],
  ], "Request alarm test", ["Your alarm test request has been received", "We will notify the monitoring center before the test begins."], { comes: "multi" }),
  fresh("security.loss-prevention-quiz", "security", "Loss prevention quiz", ["quiz"], "Assess how well store staff understand loss prevention and safe responses.", "knowledge quiz", "operations hr", [
    [
      "On the floor",
      one("A person leaves with an unpaid cart. What do you do first?", ["Block the door", "Note a description and call the manager", "Run after them"], { required: true, points: [0, 2, 0] }),
      one("What is most effective at preventing theft?", ["A greeting from staff", "A louder alarm", "Fewer mirrors"], { required: true, points: [2, 1, 0] }),
      one("A customer's bag looks heavy. What do you do?", ["Search the bag", "Offer friendly assistance", "Take no action"], { required: true, points: [0, 2, 0] }),
    ],
    [
      "At the register",
      one("A card is declined three times. What do you do?", ["Ask for another form of payment", "Keep the card", "Try the card once more"], { required: true, points: [2, 0, 1] }),
      text("Your name", { required: true }),
    ],
  ], "Submit answers", { title: "Your quiz result", text: "Please review your result with your manager.", score: [{ min: 7, title: "Ready for the sales floor", text: "You put people first and stay safe. Share your answers with someone new." }, { min: 4, title: "Further review recommended", text: "This is a good start. Review the store safety page, then take the quiz again." }, { min: 0, title: "Additional training recommended", text: "Your manager will review each situation with you this week." }] }, { also: ["retail"], internal: true }),
  fresh("manufacturing.spare-parts-order", "manufacturing", "Spare parts order", ["order"], "Let customers order common machine parts and provide the serial number.", "order", "sales support", [
    [
      "Parts",
      products("Common parts", { "Drive belt": 24, "Filter kit": 38, "Bearing set": 56, "Seal kit": 19 }, { required: true, key: "parts" }),
      calc("Parts total", "part_total", "ifempty({parts}, 0)"),
    ],
    [
      "Machine details",
      text("Serial number on the machine plate", { required: true }), file("Photo of the machine plate"), one("Shipping speed", ["Standard", "Overnight"], { required: true }), fullName(),
      email(),
    ],
  ], "Order parts", ["Your order has been received", "We'll check each part against your serial number before it ships."], { comes: "multi" }),
  fresh("manufacturing.shift-production-count", "manufacturing", "Shift production count", ["request"], "Record each line's output, scrap and downtime at the end of a shift.", "tracking report", "operations", [
    [
      "The count",
      table("Counts by line", ["Line 1", "Line 2", "Line 3"], ["Units produced", "Units scrapped", "Minutes of downtime"], { required: true }),
      one("Shift", ["Day", "Evening", "Night"], { required: true }),
    ],
    ["Handover", text("Notes for the next shift"), text("Shift lead's name", { required: true })],
  ], "Submit shift report", ["Your shift report has been saved", "The next shift will be able to see your notes."], { internal: true }),
  fresh("manufacturing.supplier-scorecard", "manufacturing", "Supplier scorecard", ["feedback"], "Rate each supplier against the same criteria every quarter.", "vendor scorecard evaluation", "operations finance", [
    [
      "This quarter",
      text("Supplier name", { required: true }), scale("Quality", "Many problems", "No problems", { required: true }),
      scale("On-time delivery", "Often late", "Always on time", { required: true }), scale("Price", "High", "Fair", { required: true }),
      scale("Ease of working together", "Difficult", "Easy", { required: true }),
    ],
    ["Next quarter", one("Recommended action", ["Increase orders", "Maintain current orders", "Consider another supplier"], { required: true }), text("Completed by", { required: true })],
  ], "Submit scorecard", ["Your scorecard has been saved", "Scores are sent to the purchasing team on the first of the month."], { internal: true, comes: "multi" }),
  fresh("manufacturing.shop-floor-safety-quiz", "manufacturing", "Shop floor safety quiz", ["quiz"], "Check that workers understand key safety rules before they operate a machine.", "knowledge", "operations hr", [
    [
      "Before you start",
      one("A machine guard is missing. What do you do?", ["Run the machine slowly", "Lock out the machine and notify the lead", "Attach a sign to the machine"], { required: true, points: [0, 2, 0] }),
      one("When should you wear gloves near a rotating part?", ["Always", "Never"], { required: true, points: [0, 2] }),
    ],
    [
      "Rollback plan",
      one("Someone is injured. What do you do first?", ["Stop the machine", "Find the first aid kit", "Record the incident"], { required: true, points: [2, 1, 0] }),
      one("When should you report a near miss?", ["During the same shift", "At the end of the week", "Only if someone was injured"], { required: true, points: [2, 0, 0] }),
      text("Badge number", { required: true }),
    ],
  ], "Submit quiz", { title: "Your quiz has been submitted", text: "Your lead has received your score.", score: [{ min: 7, title: "Cleared to start", text: "You know the rules that matter most. Pick up your badge sticker." }, { min: 0, title: "Further review required", text: "Your lead will review the answers with you before you start." }] }, { internal: true }),
  fresh("manufacturing.line-change-request", "manufacturing", "Line change request", ["request"], "Let staff propose production line changes with estimated savings and costs.", "feature-request request", "operations", [
    ["The change", rows("Requested changes", ["Change", "Minutes saved per day:number", "Cost:number"], "Add a change", { required: true }), file("Sketch or photo")],
    ["Requester", one("Production area", ["Assembly", "Packing", "Machining", "Warehouse"], { required: true }), text("Your name", { required: true })],
  ], "Submit request", ["Your request has been received", "Each request is reviewed at the Thursday meeting."], { internal: true }),
  fresh("logistics.moving-boxes-and-supplies", "logistics", "Moving boxes and supplies", ["order"], "Let customers order moving boxes and packing supplies for delivery.", "order", "sales", [
    [
      "Your supplies",
      products("Moving supplies", { "Small box": 2, "Large box": 4, "Wardrobe box": 14, "Tape roll": 4, "Bubble wrap": 16 }, { required: true, key: "boxes" }),
      calc("Order total", "box_total", "ifempty({boxes}, 0)"),
    ],
    ["Delivery", date("Preferred delivery date", { required: true }), address("Delivery address", { required: true }), fullName(), phone()],
  ], "Order supplies", ["Your order has been received", "Unused boxes may be returned for a full refund."], { also: ["retail"] }),
  fresh("logistics.dock-time-request", "logistics", "Dock time request", ["booking"], "Let carriers request a dock time in advance to reduce waiting.", "booking reservation", "operations", [
    [
      "Dock appointment",
      times("Preferred dock times", DAYS, ["6 am", "9 am", "Noon", "3 pm"], { required: true }), one("Type of appointment", ["Loading", "Unloading"], { required: true }),
      slider("Number of pallets", 1, 30, { required: true }),
    ],
    ["Truck details", text("Load reference number", { required: true }), text("Carrier name", { required: true }), phone("Driver's phone number", { required: true }), email("Email")],
  ], "Request dock time", ["Your request has been received", "We will text the dock number to the driver."], { comes: "multi" }),
  fresh("logistics.packing-list", "logistics", "Packing list", ["intake"], "Record the contents and weight of every box in a shipment.", "checklist tracking", "operations", [
    ["The boxes", rows("Boxes in this shipment", ["Box number", "Contents", "Weight:number"], "Add a box", { required: true, max: 30 }), yesno("Are any items fragile?")],
    ["The shipment", text("Destination", { required: true }), date("Departure date", { required: true }), text("Packed by", { required: true })],
  ], "Save packing list", ["Your packing list has been saved", "Please print a copy and attach it to the outside of box one."], { also: ["ecommerce"] }),
  fresh("logistics.accident-scene-checklist", "logistics", "Accident scene checklist", ["request"], "Guide drivers through the first steps after an accident and collect key details.", "incident checklist", "operations", [
    [
      "At the scene",
      matrix("Have you completed these steps?", ["Moved to a safe place", "Checked for injuries", "Called the police", "Taken photos", "Exchanged insurance details"], ["Yes", "Not yet"], { required: true }),
      files("Photos from the scene"),
    ],
    [
      "Accident details",
      text("Your current location", { required: true }), one("Is the truck safe to drive?", ["Yes", "No", "Not sure"], { required: true }), text("Driver's name", { required: true }),
      phone("Phone number where we can reach you now", { required: true }),
    ],
  ], "Submit to dispatch", ["Your report has been received", "Please stay where you are. Dispatch is calling you now."], { also: ["automotive"], internal: true, comes: "multi" }),
  fresh("logistics.leave-it-at-the-door", "logistics", "Delivery without signature", ["request"], "Let customers authorize drivers to leave parcels in a chosen location.", "consent", "operations support", [
    [
      "The spot",
      one("Where should we leave your parcels?", ["Front porch", "Side door", "Garage", "With a neighbor"], { required: true }),
      text("Directions to the location", { placeholder: "Behind the blue planter" }),
    ],
    [
      "Approval",
      terms("Delivery terms", ["We will take a photo of where we left the parcel.", "Once the parcel has been left there, it is in your care.", "You may change your mind at any time."]),
      address("Delivery address", { required: true }), fullName(), sign("Signature to authorize delivery"),
    ],
  ], "Save delivery preference", ["Your delivery preference has been saved", "Your driver will see this preference from the next delivery."]),
  fresh("logistics.rate-your-delivery", "logistics", "Rate your delivery", ["feedback"], "Collect quick feedback on the delivery, the driver and the parcel's condition.", "csat feedback", "support operations", [
    ["Your delivery", smileys("How was your delivery?", { required: true }), stars("How would you rate your driver?", { required: true }), thumbs("Did your parcel arrive undamaged?", { required: true })],
    ["Additional details", text("Instructions for future deliveries"), text("Tracking number")],
  ], "Submit rating", ["Thank you for your feedback", "We share positive comments with your driver."]),
  fresh("automotive.fuel-cost-check", "automotive", "Fuel cost check", ["survey"], "Let drivers estimate their monthly fuel cost from mileage and gas prices.", "calculator", "sales marketing", [
    [
      "Your driving",
      num("Miles driven per week", { required: true, key: "miles", placeholder: "150", min: 1, max: 5000 }),
      num("Miles per gallon", { required: true, key: "mpg", placeholder: "28", min: 5, max: 150 }),
      num("Price of gas per gallon", { required: true, key: "gas", placeholder: "3.40", min: 1, max: 15 }),
    ],
    ["Your cost", calc("Estimated monthly fuel cost", "fuel", "round({miles} * 4.33 / {mpg} * {gas})"), email("Email")],
  ], "Request estimate", ["Your estimate is on its way", "It includes three cars that would cost less to drive."], { say: ["I drive {miles} miles a week.", "My car gets {mpg} miles to the gallon, and gas is ${gas}.", "Send the numbers to {email}."] }),
  fresh("ecommerce.return-in-a-sentence", "ecommerce", "Return in a sentence", ["request"], "Let customers start a return with the item, the reason and the outcome they prefer.", "return", "support", [
    [
      "Your return",
      text("Order number", { required: true, key: "order", placeholder: "order number" }), text("Item being returned", { required: true, key: "item", placeholder: "the blue jacket" }),
      drop("Reason for the return", ["it doesn't fit", "it arrived damaged", "it is not the item I ordered", "I changed my mind"], { required: true, key: "why", placeholder: "why" }),
    ],
    ["Next steps", drop("Preferred resolution", ["a refund", "a different size", "store credit"], { required: true, key: "want", placeholder: "what you'd like" }), email("Email")],
  ], "Submit return request", ["Your return request has been received", "We will email you a return label."], { say: ["I'm sending back {item} from order {order}, because {why}.", "I'd like {want}.", "Send the label to {email}."], also: ["retail"] }),
  fresh("retail.return-several-items", "retail", "Return several items", ["request"], "Let customers list several items to return and choose how to be refunded.", "return", "support operations", [
    [
      "Your items",
      rows("Items to be returned", ["Item", "Size or color", "Reason"], "Add an item", { required: true, max: 15 }),
      one("Do you have the receipt?", ["Yes", "Card purchase, no paper receipt", "No"], { required: true }),
    ],
    ["Your refund", one("Preferred refund method", ["Refund to my card", "Store credit", "Exchange for another item"], { required: true }), fullName(), email("Email")],
  ], "Submit return request", ["Your return request has been received", "Please bring your items to the store. We will have this list ready."]),
  fresh("retail.return-at-the-counter", "retail", "Return at the counter", ["request"], "Help staff record in-store returns quickly, including condition and refund type.", "return", "support operations", [
    [
      "The item",
      one("Item category", ["Clothing", "Shoes", "Home goods", "Electronics"], { required: true }),
      one("Condition of the item", ["New", "Opened", "Damaged"], { required: true }), one("Reason for return", ["Size", "Color", "Defective", "Change of mind"], { required: true }),
    ],
    ["The refund", one("Refund method", ["Card", "Cash", "Store credit"], { required: true }), text("Receipt number")],
  ], "Complete return", ["The return has been recorded", "Please place the item in the bin by the back door."], { kind: "tap", internal: true }),
  fresh("beauty.salon-product-refill", "beauty", "Salon product refill", ["order"], "Let clients reorder salon products for pickup or delivery by mail.", "order", "sales", [
    [
      "Your refill",
      products("Salon products", { "Shampoo": 24, "Conditioner": 26, "Styling cream": 22, "Heat spray": 19 }, { required: true, key: "bottles" }),
      calc("Order total", "refill_total", "ifempty({bottles}, 0)"),
    ],
    ["Pickup", one("Preferred delivery method", ["Pickup at my next visit", "Delivery by mail"], { required: true }), fullName(), email("Email")],
  ], "Place refill order", ["Your refill order has been received", "Your order will be at the front desk under your name."]),
  fresh("beauty.bridal-trial-times", "beauty", "Bridal trial times", ["booking"], "Let brides request a hair and makeup trial and share their wedding details.", "wedding appointment", "operations", [
    [
      "Trial appointment",
      times("Preferred appointment times", ["Tue", "Wed", "Thu", "Fri", "Sat"], ["10 am", "1 pm", "4 pm"], { required: true }),
      many("Which styles would you like to try?", ["Updo", "Hair worn down", "Natural makeup", "Bold makeup"], { required: true }),
    ],
    ["Wedding details", date("Wedding date", { required: true }), slider("Number of others who need hair or makeup", 0, 12), fullName(), phone("Phone", { required: true })],
  ], "Request trial", ["Your trial request has been received", "Please bring a photo of your dress to the trial."], { also: ["events"], comes: "multi" }),
  fresh("beauty.patch-test-consent", "beauty", "Patch test consent", ["intake"], "Record a skin patch test and client consent before a lash, color or brow service.", "consent", "operations care", [
    [
      "The test",
      one("Product being tested", ["Hair color", "Lash adhesive", "Brow tint"], { required: true }), date("Test date", { required: true, half: true }),
      text("Location of the test on the skin", { half: true }),
    ],
    [
      "Signature",
      terms("Patch test terms", ["Leave the test area undisturbed for 24 hours.", "Call us if it itches, swells or burns.", "We are unable to treat you if there is a reaction."]),
      text("Client name", { required: true }), sign("Client signature"),
    ],
  ], "Sign consent form", ["Your patch test has been recorded", "If you have no reaction, we look forward to seeing you at your visit."]),
  fresh("beauty.allergy-check-before-your-visit", "beauty", "Allergy check before your visit", ["intake"], "Learn about clients' allergies and sensitivities before their appointment.", "patient-intake checklist", "care operations", [
    ["Your skin", matrix("Have you ever had a reaction to any of these?", ["Hair dye", "Nail adhesive", "Latex", "Perfume", "Wax"], ["Yes", "No", "Not sure"], { required: true })],
    ["Your health", yesno("Are you pregnant or nursing?"), text("Medicine applied to your skin"), fullName(), phone()],
  ], "Submit responses", ["Your responses have been received", "We will prepare products that are suitable for you."]),
  fresh("beauty.find-your-scent", "beauty", "Find your scent", ["survey"], "Learn which scents clients enjoy so you can recommend a suitable fragrance.", "product-finder", "sales marketing", [
    [
      "Rate each scent",
      stars("Fresh laundry", { required: true }), stars("Campfire", { required: true }), stars("Orange peel", { required: true }), stars("Vanilla", { required: true }),
      stars("Rain on grass"),
    ],
    ["Your preferences", one("When would you wear this fragrance?", ["Every day", "Evenings out", "Special occasions"]), email("Email")],
  ], "Request recommendation", ["Your preferences have been received", "We will email you two fragrance samples to consider."], { also: ["retail"], comes: "multi" }),
  fresh("fitness.find-your-bike-size", "fitness", "Find your bike size", ["survey"], "Recommend a bike frame size based on height, inseam and riding habits.", "product-finder", "sales", [
    ["Your information", slider("Your height in inches", 54, 80, { required: true }), slider("Your inseam in inches", 24, 38, { required: true })],
    ["Your rides", slider("Miles on a typical ride", 1, 100), one("Where do you usually ride?", ["Roads", "Trails", "Both"], { required: true }), email("Email")],
  ], "Request size guide", ["Your size request has been received", "We recommend visiting us for a test ride before you choose."], { also: ["sports", "retail"] }),
  fresh("fitness.habit-week", "fitness", "Weekly habit check-in", ["feedback"], "Help members track healthy habits each week and choose one to improve.", "tracking", "success", [
    ["This week", matrix("How often did you complete each habit?", ["Exercised for 30 minutes", "Slept 7 hours", "Drank enough water", "Ate vegetables", "Took a rest day"], ["Most days", "Some days", "Not this week"], { required: true })],
    ["Next week", text("One habit to focus on next", { required: true }), text("What made your habits difficult to keep?"), email("Email")],
  ], "Save weekly check-in", ["Your weekly check-in has been saved", "Every small step matters. We look forward to your check-in next Sunday."], { also: ["coaching", "wellness"] }),
  fresh("pets.kennel-extras-order", "pets", "Kennel extras order", ["order"], "Let pet owners add walks, baths and treats to a boarding stay.", "order", "sales care", [
    [
      "Extras",
      products("Additional services", { "Extra walk": 12, "Bath before pickup": 35, "Playtime": 15, "Bedtime treat": 4 }, { required: true, key: "extras" }),
      calc("Total added to the stay", "extra_total", "ifempty({extras}, 0)"),
    ],
    ["Your pet", text("Pet's name", { required: true }), range("Dates of the stay", { required: true }), phone("Phone", { required: true })],
  ], "Add services", ["Your request has been received", "We will send you a photo of your pet on the first day."]),
];
