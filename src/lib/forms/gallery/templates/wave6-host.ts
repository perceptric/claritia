// Wave 6 (docs/specific-forms.md). Events, hospitality, food, creators, media and coaches: one form for each very
// specific job.
import type { FormTemplate } from "../types.ts";
import { address, agree, call, callOnly, company, date, drop, email, files, fullName, jobs, long, many, matrix, me, money, num, office, one, order, phone2, photo, range, rank, rows, sign, slider, smileys, stars, table, terms, text, time, times, url, when, yesno } from "./jobKit.ts";

const event = jobs("events");
const stay = jobs("hospitality");
const food = jobs("food");
const craft = jobs("creative");
const press = jobs("media");
const coach = jobs("coaching");
const internal = true as const;

export const WAVE6_EVENTS: FormTemplate[] = [
  event("Same-day wedding timeline builder", "Build a wedding day timeline from ceremony and travel to the last song.", "Enter the times you know. We will fill in the rest and check for gaps.", "wedding brief", "events", [
    ["The day", rows("Moments of the day", ["Moment", "Start time", "Place", "Person in charge"], "Add a moment", { required: true, max: 25 }), time("Ceremony starts at*~"), time("Venue closes at*~")],
    ["Photos and speeches", one("Photos of the couple*", ["Before the ceremony", "After the ceremony", "Both"]), num("Minutes of travel between places~"), num("Number of speeches~"), text("First dance and last song"), text("Sunset or special light to catch")],
    ["The couple", date("Wedding day date*"), text("Names of the couple*"), me()],
  ], "Build our timeline", ["Your timeline is on its way", "Your planner will send a complete schedule within three business days."], { subs: "weddings" }),
  event("Vendor meal and load-in details", "Collect vendor crew sizes, meals, arrival times, parking and power.", "Please reply two weeks before the event so we can plan the dock and kitchen.", "vendor request", "events operations", [
    ["Crew and equipment", table("Your team on the day", ["Setup crew", "Event crew", "Breakdown crew"], ["People", "Arrival", "Departure"], { required: true }), num("Vehicles that need parking*~"), text("Largest vehicle~", { placeholder: "16-foot truck" })],
    ["Meals and power", num("Vendor meals needed*~"), text("Dietary needs of the crew"), one("Power needed*", ["Standard outlet", "Dedicated circuit", "Generator area", "None"]), many("Help on arrival", ["Loading dock", "Elevator", "Cart", "Storage room"]), files("Certificate of insurance")],
    ["Contact details", text("On-site contact and mobile number*"), office()],
  ], "Confirm load-in details", ["Your details have been received", "We will send your arrival time, map and parking pass one week before."], { subs: "weddings" }),
  event("Hotel room block RSVP", "Track which wedding guests need rooms, for which nights and with whom.", "We have reserved rooms near the venue for our guests.", "rsvp wedding", "events personal", [
    ["Your room", one("Nights you will stay*", ["Friday", "Saturday", "Both nights"]), one("Room type*", ["One king bed", "Two queen beds", "Accessible room"]), text("Names of others sharing the room"), num("Children in the room~"), text("Requests for the hotel")],
    ["Transport and reply", one("Would you like a seat on the shuttle?*", ["Yes, both ways", "To the venue only", "No"]), date("Arrival day~"), time("Approximate arrival~"), me()],
  ], "Reserve a room", ["Your room request has been received", "The hotel will email you to confirm the room and payment."], { subs: "weddings", kind: "classic" }),
  event("Wedding toast sign-up", "Plan toasts by speaker, length, microphone and slides.", "Thank you for offering to speak. Toasts are kept to four minutes.", "speaker wedding", "events personal", [
    ["Your toast", one("Your connection to the couple*", ["Family", "Wedding party", "Friend", "Colleague"]), one("Length of your toast*", ["Under 2 minutes", "2 to 4 minutes", "I need help keeping it short"]), one("Microphone*", ["Handheld", "On a stand", "None, please"]), one("Photos or slides*", ["None", "A few photos", "A short video"]), one("Language of the toast", ["English", "Another language", "Both"])],
    ["Your details", text("Speaker's name*"), phone2("Speaker's phone*")],
  ], "Offer a toast", ["Thank you for offering a toast", "The planner will tell you where you are in the program."], { subs: "weddings", kind: "tap" }),
  event("Trade show lead capture", "Save a booth visitor's interest, timing and badge in a few taps.", "Complete this with the visitor before they leave the booth.", "lead-generation qualify", "sales events", [
    ["Interest", one("What brought them to the booth?*", ["Live demo", "Pricing", "Current customer", "Partnership", "Just looking"]), one("How soon could they buy?*", ["This quarter", "This year", "No plans yet"]), one("Role in the decision*", ["Decides", "Recommends", "Uses the product"]), many("Products discussed", ["Core product", "Add-ons", "Services", "Training"]), one("Next step*", ["Send information", "Book a demo", "Call next week", "No follow-up"])],
    ["Visitor details", photo("Photo of the badge"), text("Employee who will follow up*"), office()],
  ], "Save the visitor", ["The visitor has been saved", "The follow-up task is with your teammate."], { subs: "conferences", kind: "tap" }),
  event("Conference travel scholarship", "Award travel scholarships by reason, costs and other funding.", "Scholarships cover travel, hotel or both. Everyone receives a reply.", "application grant", "events", [
    ["Your reasons", long("What would you gain from attending?*"), long("How will you share what you learn?*"), one("Have you attended before?*", ["No", "Yes, once", "Yes, several times"]), one("Are you presenting?", ["Yes", "I have applied", "No"])],
    ["Costs", text("City and country you would travel from*"), money("Estimated travel cost*~"), money("Estimated hotel cost*~"), one("Other funding*", ["None", "Part of the cost", "Applied for"]), one("Could you attend without this scholarship?*", ["No", "Possibly", "Yes"])],
    ["Contact details", text("School or employer~"), me()],
  ], "Apply for travel support", ["Your application has been received", "We will reply six weeks before the conference."], { subs: "conferences" }),
  event("Breakout session picker", "Let attendees choose a session for each slot, with a backup choice.", "Rooms fill quickly. Please give a second choice for each time.", "event-registration", "events", [
    ["Your sessions", table("Sessions for each time slot", ["10:00 am", "11:30 am", "2:00 pm", "3:30 pm"], ["First choice", "Second choice"], { required: true })],
    ["Access and notes", many("Access needs in the room", ["Captions", "Front seat", "Wheelchair space", "Sign language", "None"]), one("May we share your name with other attendees?", ["Yes", "No"]), text("Question for a speaker"), text("Registration number"), me()],
  ], "Save my sessions", ["Your sessions are saved", "Your personal schedule will arrive by email the day before."], { subs: "conferences" }),
  event("Networking match questions", "Introduce attendees to the right people from a few short sentences.", "Finish the sentences and we will introduce you to three people.", "event-registration", "events", [
    ["Your introduction", text("Role", { required: true, key: "role", placeholder: "a product designer" }), text("Company or field", { required: true, key: "field", placeholder: "health care" }), text("Help you can offer", { required: true, key: "offer", placeholder: "feedback on first designs" }), text("People you hope to meet", { required: true, key: "seek", placeholder: "founders hiring their first designer" }), drop("Best time", ["breakfast", "lunch", "the coffee break", "the evening reception"], { required: true, key: "free", placeholder: "the best time" })],
    ["Your details", fullName(), email("Email")],
  ], "Find my introductions", ["Your answers are saved", "We will send three introductions the evening before the event."], { subs: "conferences", say: ["I'm {name}, {role} working in {field}.", "I can offer {offer}, and I hope to meet {seek}.", "The best time to meet me is {free}. Please write to {email}."] }),
  event("Milestone anniversary party brief", "Plan a milestone anniversary by years, guests, budget and surprise.", "Congratulations to the couple. Slide to shape the celebration.", "party brief", "events sales", [
    ["The celebration", slider("Years being celebrated*", 1, 75, { unit: "years" }), slider("Guests you would like to invite*", 10, 300, { step: 5 }), slider("Total budget for the party*", 500, 50000, { step: 500, format: "money" }), date("Party date*")],
    ["The style", one("Is it a surprise?*", ["Yes", "No"]), one("Type of venue*", ["At home", "Restaurant", "Hall", "Garden", "Please suggest one"]), many("Special touches", ["Photo slideshow", "Live music", "Renewal of vows", "Family tree display", "Original wedding song"])],
    ["Contact details", text("Names of the couple celebrated*"), me()],
  ], "Plan the anniversary", ["Your brief has been received", "A planner will reply within one business day. If it is a surprise, we will contact only you."]),
  event("Milestone birthday RSVP", "Collect birthday replies with a guest, a menu choice and a memory.", "Please reply by the 15th. We cannot wait to celebrate.", "rsvp party", "events personal", [
    ["Your reply", one("Can you celebrate with us?*", ["Yes", "Sadly, no"]), one("Are you bringing a guest?*", ["No", "Yes"]), one("Dinner choice*", ["Chicken", "Fish", "Vegetarian", "Vegan"]), many("Songs that must be played", ["Dance classics", "Rock", "Latin", "Country", "Jazz"])],
    ["Your message", text("Guest's name and dinner choice", { show: when("Are you bringing a guest?", "is", "Yes") }), long("A memory to share on the day"), fullName()],
  ], "Send birthday reply", ["Your reply has been received", "Thank you. Your memory will be part of the evening."]),
  event("Festival vendor food safety check", "Confirm permits, water, power and fire safety for festival food vendors.", "Every food vendor must pass this check before opening.", "checklist vendor", "events operations", [
    ["Safety check", matrix("Status of each item*", ["Health permit", "Handwashing station", "Cold storage under 41°F", "Fire extinguisher", "Food thermometer", "Covered trash bins", "Allergen signs"], ["Ready", "Not yet", "Not applicable"]), files("Copy of the health permit")],
    ["The booth", text("Booth or business name*~"), text("Menu items*"), one("Cooking method*", ["Gas", "Electric", "Charcoal", "No cooking"]), num("Power needed (amps)~"), one("Water*~", ["Bringing our own", "Need a connection"])],
    ["Contact details", call()],
  ], "Submit safety check", ["Your check has been received", "An inspector will visit your booth before opening time."], { also: ["food"] }),
  event("Event accessibility request", "Arrange wheelchair space, captions, quiet room or a companion ticket.", "We want everyone to enjoy the event. Please ask for anything you need.", "request event-registration", "events support", [
    ["Your needs", many("Support you would like*", ["Wheelchair space", "Captions", "Sign language", "Quiet room", "Large print", "Assistance animal area", "Step-free route"]), yesno("Do you need a companion ticket?*"), long("Anything else that would help")],
    ["Your visit", text("Event you will attend*"), text("Ticket or registration number~"), date("Day you will attend*~"), one("Arrival by*", ["Car, accessible parking needed", "Public transport", "Taxi or drop-off"]), text("Equipment you are bringing")],
    ["Contact details", one("Best way to contact you*", ["Email", "Phone call", "Text message"]), call()],
  ], "Request support", ["Your request has been received", "Our access team will reply within two business days."]),
];

export const WAVE6_HOSPITALITY: FormTemplate[] = [
  stay("Airport transfer request", "Arrange hotel transfers with the flight, passengers, bags and child seats.", "Your driver will meet you in the arrivals hall with a name sign.", "booking request", "operations", [
    ["Your flight", text("Flight number*~", { placeholder: "BA 217" }), date("Flight date*~"), time("Landing time*~"), text("Arriving from~"), num("Passengers*~"), num("Large bags*~")],
    ["The transfer", one("Child seat*", ["Not needed", "Infant seat", "Booster seat", "One of each"]), one("Vehicle*", ["Standard car", "Van", "Accessible van"]), one("Return transfer*", ["Yes, please", "Not needed", "I will decide later"]), date("Return date", { show: when("Return transfer", "is", "Yes, please") }), text("Requests for the driver")],
    ["Guest details", text("Name on the hotel booking*"), callOnly()],
  ], "Request a transfer", ["Your transfer has been requested", "We will confirm your driver by text message the day before you land."], { subs: "hotels" }),
  stay("Anniversary stay extras", "Offer flowers, cake, spa and other surprises for an anniversary stay.", "Congratulations. Choose the touches you would like us to prepare.", "order", "sales", [
    ["Your extras", order("Extras for your stay*", { "Roses in the room": 65, "Anniversary cake": 40, "Bottle of champagne": 85, "Massage for two": 260, "Room with a view": 50, "Late checkout": 30 }, "Extras total")],
    ["The occasion", date("Check-in date*~"), num("Years together~"), one("Is it a surprise for your partner?*", ["Yes", "No"]), text("Message for the card"), text("Allergies to flowers or food")],
    ["Guest details", text("Reservation number"), call()],
  ], "Prepare my extras", ["Your extras have been requested", "Our concierge will confirm by email. Surprises stay between us."], { subs: "hotels" }),
  stay("Dietary needs for your stay", "Record guests' allergies, diets and breakfast times before arrival.", "Please tell us before you arrive so the kitchen can prepare.", "request questionnaire", "operations", [
    ["Your needs", rows("Guests with dietary needs", ["Guest name", "Allergy or diet", "Severity:choice:Preference;Intolerance;Severe allergy"], "Add a guest", { max: 8 }), one("Does anyone carry emergency medicine?*", ["Yes", "No"]), text("Kitchen equipment you need", { placeholder: "Separate toaster, fridge in the room" })],
    ["Your meals", many("Meals with us*", ["Breakfast", "Lunch", "Dinner", "Room service"]), time("Usual breakfast time~"), text("Foods you enjoy"), one("May the chef contact you?", ["Yes", "No"])],
    ["Guest details", date("Date you check in*"), text("Name on the reservation*"), callOnly()],
  ], "Share dietary needs", ["Your needs have been shared with the kitchen", "The chef will greet you on your first morning."], { subs: "hotels", kind: "classic" }),
  stay("Ski trip package builder", "Build a ski package with passes, rentals, lessons and room type.", "Choose what you need for each person. We confirm snow and availability.", "order booking", "sales", [
    ["Your package", order("Package items*", { "Room, each night": 180, "Lift pass, each day": 95, "Ski rental, each day": 45, "Group lesson": 70, "Private lesson": 220, "Airport shuttle": 60 }, "Package total")],
    ["The group", range("Travel dates*"), num("Adults in the group*~"), num("Children in the group~"), many("Levels in the group*", ["First time", "Beginner", "Intermediate", "Expert"]), one("Room layout*", ["One room", "Connecting rooms", "Apartment with a kitchen"])],
    ["Contact details", me()],
  ], "Request ski package", ["Your package has been requested", "A travel adviser will confirm the price within one business day."], { subs: "tours", seasons: [9, 10, 11, 12] }),
  stay("Guided hike waiver and health check", "Collect fitness, pace and a signed waiver before a guided hike.", "Please be honest about your fitness. It keeps the whole group safe.", "waiver", "operations", [
    ["The waiver", terms("Please read before signing", ["Hiking includes uneven ground, weather changes and wildlife.", "You will follow the guide's directions at all times.", "You carry enough water and wear proper footwear.", "The guide may end your hike for safety reasons."]), one("Fitness level*", ["I walk every day", "I hike often", "I am rarely active"])],
    ["Your hike", many("Support you would like on the hike*", ["Slower pace", "Extra breaks", "Fewer steep climbs", "Walking poles", "None"]), agree("I am well enough to hike and will tell the guide in person about any health concern"), text("Emergency contact and phone*"), date("Date of the hike*")],
    ["Signature", me(), sign("Hiker's signature")],
  ], "Sign the hiking waiver", ["Your waiver has been received", "We will email the meeting point and packing list."], { subs: "tours", copy: true }),
  stay("Cruise cabin preferences", "Match cruise guests with a cabin by deck, balcony and dining time.", "A few taps help us choose the cabin that suits you.", "reservation questionnaire", "sales", [
    ["Your cabin", one("Cabin type*", ["Inside", "Ocean view", "Balcony", "Suite"]), one("Place on the ship*", ["Front", "Middle, for less motion", "Back", "No preference"]), one("Deck*", ["Lower", "Middle", "Upper", "No preference"]), one("Beds*", ["One large bed", "Two single beds", "Family cabin"]), one("Dinner time*", ["Early", "Late", "Any time"]), many("Mobility needs", ["Wheelchair cabin", "Near the elevator", "Step-free shower", "None"])],
    ["The cruise", text("Cruise and sailing date*"), text("Guests sharing the cabin"), me()],
  ], "Send cabin preferences", ["Your preferences have been received", "We will send two cabin options within one business day."], { subs: "tours", kind: "tap" }),
  stay("Destination wedding travel poll", "Poll guests on dates, budget and airports before choosing a destination.", "Your answers help us choose a date and place that work for most guests.", "poll wedding", "events", [
    ["Your trip", slider("Comfortable budget for each person*", 300, 5000, { step: 100, format: "money" }), slider("Nights you could stay*", 1, 10, { unit: "nights" }), slider("Longest flight you would take*", 1, 16, { unit: "hours" })],
    ["Dates and place", many("Months you could travel*", ["January", "April", "May", "September", "October"]), rank("Rank the destinations", ["Mexico", "Italy", "Greece", "Hawaii"]), text("Airport you would fly from*"), num("Rooms your family needs~")],
    ["Guest details", me()],
  ], "Send travel answers", ["Thank you for your answers", "The couple will announce the place and date soon."], { subs: "tours" }),
  stay("Campground site booking", "Book tent and RV sites with hookups, length, pets and nights.", "Quiet hours begin at 10 pm. Campfires depend on the season.", "reservation order", "operations", [
    ["Your site", order("Sites and extras*", { "Tent site, one night": 32, "RV site with power, one night": 48, "RV site with full hookup, one night": 62, "Extra vehicle, one night": 10, "Firewood bundle": 8 }, "Stay total")],
    ["Your stay", range("Camping dates*"), num("Length of the RV (feet)~"), num("Campers*~"), one("Pets*", ["None", "One dog", "Two dogs", "Other"]), text("Sites you prefer, or shade and water")],
    ["Contact details", text("License plate of your vehicle"), call()],
  ], "Request a campsite", ["Your booking has been requested", "We will confirm your site number by email today."]),
  stay("Vacation rental damage report", "Report damage in a rental with photos, the item and when it was seen.", "Accidents happen. Reporting early usually keeps costs low.", "report", "operations support", [
    ["The damage", text("Item or area*~"), text("Room in the rental*~"), long("Description of the damage*"), files("Photos of the damage*"), one("When was it noticed?*", ["On arrival", "During the stay", "At checkout", "During cleaning"])],
    ["The report", one("Reported by*", ["Guest", "Cleaner", "Owner", "Neighbor"]), one("Is the rental safe to use?*", ["Yes", "Partly", "No"]), money("Estimated repair cost~"), text("Property name and unit*"), text("Reservation number, if known")],
    ["Contact details", callOnly()],
  ], "Report the damage", ["Your report has been received", "The property manager will reply today."], { subs: "vacation-rentals" }),
  stay("Early departure request", "Handle early checkouts with the new date, reason and refund choice.", "We are sorry to see you leave early. Please tell us how we can help.", "request", "support operations", [
    ["Your departure", one("New departure*", ["Today", "Tomorrow", "Later this week"]), one("Reason for leaving early*", ["Change of plans", "Emergency", "Weather", "Problem with the room", "Work"]), one("Choice for unused nights*", ["Refund, if possible", "Credit for a future stay", "No refund needed"]), one("Could we change something so you stay?", ["A different room", "A quieter floor", "No, thank you"]), one("Help with departure", ["Taxi", "Luggage", "Printed bill", "None"])],
    ["Guest details", text("Room number*"), text("Name on the booking*"), email("Email")],
  ], "Request early departure", ["Your request has been received", "The front desk will contact you within the hour."], { subs: "hotels", kind: "tap" }),
  stay("Conference delegate housing", "House conference delegates by nights, room type, roommate and billing.", "Rooms at the group rate are held until three weeks before the event.", "reservation registration", "events operations", [
    ["Your stay", date("Arrival at the hotel*~"), date("Departure from the hotel*~"), one("Room type for delegates*", ["Single", "Double", "Shared with another delegate"]), text("Roommate's name, if you have one", { show: when("Room type for delegates", "is", "Shared with another delegate") }), text("Accessibility or bed requests")],
    ["Billing", one("Billing arrangement*", ["I pay at the hotel", "My company pays", "The conference pays"]), text("Company and purchase order", { show: when("Billing arrangement", "is", "My company pays") }), text("Conference registration number~"), text("Hotel loyalty number~")],
    ["Delegate details", office()],
  ], "Request my room", ["Your housing request has been received", "A confirmation number will arrive by email within two business days."], { subs: "hotels" }),
  stay("Concierge requests before arrival", "Take restaurant, ticket and transport wishes in a few sentences.", "Tell us your wishes and we will have everything ready when you arrive.", "request", "operations support", [
    ["Your wishes", date("Arrival", { required: true, key: "arrive" }), text("Dinner wish", { required: true, key: "dinner", placeholder: "a quiet seafood restaurant" }), text("Activity", { key: "tickets", placeholder: "the opera on Friday" }), text("Transport", { key: "ride", placeholder: "a car from the airport" }), text("Celebration", { key: "party", placeholder: "our tenth anniversary" })],
    ["Guest details", fullName(), email("Email")],
  ], "Send my requests", ["Your requests have been received", "Our concierge will reply with suggestions within one business day."], { subs: "hotels", say: ["I arrive on {arrive} and would like a table at {dinner}.", "Please arrange {tickets} and {ride}.", "We are celebrating {party}.", "I'm {name}, at {email}."] }),
];

export const WAVE6_FOOD: FormTemplate[] = [
  food("Thanksgiving pre-order", "Take Thanksgiving orders for turkeys, sides and pies with pickup windows.", "Order by November 20. Pickup is the day before the holiday.", "order deposit", "sales", [
    ["Your order", order("Holiday items*", { "Roast turkey, 12 pounds": 78, "Roast turkey, 18 pounds": 112, "Sage stuffing": 16, "Mashed potatoes": 14, "Cranberry sauce": 9, "Pumpkin pie": 24, "Pecan pie": 28 }, "Total for pickup")],
    ["Pickup", one("Pickup window*", ["9 am to 12 pm", "12 pm to 3 pm", "3 pm to 6 pm"]), one("Turkey*", ["Cooked, ready to reheat", "Raw and seasoned", "No turkey"]), text("Food allergies at your table"), callOnly()],
  ], "Place pre-order", ["Your pre-order has been received", "We will text you a link for the deposit and a pickup reminder."], { subs: "bakeries", seasons: [10, 11] }),
  food("Office lunch catering order", "Order office lunches by headcount, dietary mix, floor and invoice details.", "Orders placed by 2 pm are delivered the next business day.", "order", "sales operations", [
    ["Lunch", order("Lunch for the team*", { "Sandwich box": 14, "Salad bowl": 13, "Hot lunch tray, 10 people": 145, "Vegan box": 14, "Fruit platter": 38, "Drinks, 10 people": 22 }, "Lunch total")],
    ["Delivery", date("Date of the lunch*~"), time("Food ready by*~"), num("People eating*~"), text("Floor, room and front desk notes*"), text("Dietary mix and allergies", { placeholder: "4 vegetarian, 1 nut allergy" }), many("Supplies", ["Plates", "Cutlery", "Napkins", "Serving spoons"])],
    ["Billing contact", text("Cost center or purchase order"), office()],
  ], "Order team lunch", ["Your order has been received", "We will confirm within two hours and send the invoice after delivery."], { subs: "catering" }),
  food("Wine tasting reservation", "Reserve wine tastings by flight, group size, food and driver plan.", "Guests must be of legal drinking age. Tastings last about 75 minutes.", "reservation order", "sales", [
    ["Your tasting", order("Tasting flights*", { "Classic flight": 30, "Reserve flight": 55, "Cellar tour and flight": 75, "Cheese board": 28, "Alcohol-free flight": 18 }, "Tasting total")],
    ["The visit", date("Tasting date*~"), one("Tasting time*~", ["11 am", "1 pm", "3 pm"]), num("Guests in your group*~"), one("Getting home*", ["Driver who is not drinking", "Taxi or rideshare", "Please arrange a car"]), text("Occasion or food allergies")],
    ["Contact details", call()],
  ], "Reserve a tasting", ["Your tasting has been requested", "We will confirm your table within one business day."]),
  food("Restaurant buyout inquiry", "Plan a full restaurant buyout with guests, spend, menu and music.", "Reserve the whole restaurant for your evening. Slide to set the size.", "reservation quote", "sales events", [
    ["Your evening", slider("Guests for the evening*", 20, 250, { step: 5 }), slider("Planned total spend*", 2000, 60000, { step: 1000, format: "money" }), slider("Hours needed*", 2, 8, { unit: "hours" }), date("Date of the buyout*")],
    ["Food and music", one("Menu style*", ["Seated dinner", "Shared plates", "Buffet", "Cocktails and small bites"]), one("Music*", ["Our playlist", "A DJ", "A live band", "None"]), many("Extras for the evening", ["Printed menus", "Flowers", "Screen or projector", "Coat check", "Valet parking"]), text("Occasion*")],
    ["Contact details", company("Company~"), me()],
  ], "Request a buyout", ["Your inquiry has been received", "Our events manager will reply within one business day with availability and the minimum spend."], { subs: "restaurants" }),
  food("Health inspection self-check", "Prepare a kitchen for inspection by checking storage, labels and hygiene.", "Walk through the kitchen with this list every week.", "checklist inspection", "operations", [
    ["Kitchen check", matrix("Status of each point*", ["Fridges under 41°F", "Hot food over 135°F", "Handwashing sinks stocked", "Raw meat stored below", "Food labeled and dated", "Surfaces sanitized", "No sign of pests"], ["Pass", "Fixed now", "Needs repair"])],
    ["Corrections", long("Corrections still to do"), photo("Photo of a problem"), text("Person responsible*~"), date("Date of the check*~"), text("Restaurant and manager on duty*")],
  ], "Save kitchen check", ["The check has been saved", "Open corrections have been sent to the manager."], { internal, subs: "restaurants" }),
  food("Allergen incident report", "Record an allergic reaction with the dish, action taken and staff on shift.", "If a guest is unwell now, call emergency services before completing this report.", "incident report", "operations", [
    ["The incident", date("Date of the reaction*~"), time("Time of the reaction*~"), text("Dish served*"), many("Suspected allergen*", ["Peanuts", "Tree nuts", "Milk", "Eggs", "Shellfish", "Wheat", "Sesame", "Not known"]), long("Symptoms and what happened*")],
    ["The response", many("Action taken*", ["Called emergency services", "Guest used own medicine", "Gave first aid", "Guest left without treatment"]), one("Did the guest tell us about the allergy?*", ["Yes", "No", "Not sure"]), one("Is a sample of the dish kept?*", ["Yes", "No"]), text("Table number and server~"), text("Guest's phone, if given~"), text("Staff on shift in the kitchen*")],
    ["Report details", fullName("Manager completing the report"), email("Email")],
  ], "Submit allergen report", ["The report has been recorded", "The owner has been notified. Please keep the dish sample refrigerated."], { internal, subs: "restaurants" }),
  food("Line cook trial shift notes", "Rate a cook's trial shift on speed, knife skills and teamwork.", "Complete this at the end of the trial, while it is fresh.", "evaluation scorecard", "recruiting", [
    ["Ratings", stars("How quickly did they work?*"), stars("How good are their knife skills?*"), stars("How clean was their station?*"), stars("How well did they work with the team?*"), stars("How well did they season and taste?*")],
    ["Decision", one("Next step for this cook*", ["Offer the job", "Second trial", "Keep on file", "Do not hire"]), text("Best station for them"), long("Notes from the head chef"), text("Cook's full name*"), text("Chef who ran the trial*")],
  ], "Save trial notes", ["The notes have been saved", "The hiring manager will contact the cook within two days."], { internal, subs: "restaurants", also: ["hr"] }),
  food("Meal prep weekly menu picks", "Let customers choose weekly meals, portions, swaps and delivery day.", "Choose your meals by Thursday for delivery the following week.", "order subscription", "sales operations", [
    ["This week's meals", order("Meals for the week*", { "Chicken and quinoa": 12, "Salmon and greens": 15, "Beef chili": 13, "Tofu curry": 11, "Breakfast oats": 7, "Protein snack box": 9 }, "Week total")],
    ["Portions and delivery", one("Portion size*", ["Standard", "Large", "Extra protein"]), text("Ingredients to swap or leave out"), many("Dietary rules to follow", ["No nuts", "No dairy", "No gluten", "Low salt", "No pork"]), one("Delivery day for meals*", ["Sunday", "Monday", "Wednesday"])],
    ["Contact details", address("Address for delivery", { required: true }), callOnly()],
  ], "Confirm my menu", ["Your menu is confirmed", "We will text you when your meals are on the way."]),
  food("Coffee wholesale tasting request", "Qualify cafés for a coffee tasting by volume, roast and grinder.", "We bring the beans and a barista. All we need is your grinder and an hour.", "consultation lead-generation", "sales", [
    ["Your café", text("Café or business name*~"), num("Pounds of coffee each week*~"), one("Roast you serve*", ["Light", "Medium", "Dark", "A mix"]), text("Espresso machine and grinder*"), text("Current roaster~"), date("Supply contract ends~")],
    ["The tasting", many("Coffees to taste*", ["House espresso", "Single origin", "Decaf", "Cold brew", "Filter"]), one("Tasting time*~", ["Before opening", "Afternoon", "After closing"]), num("People at the tasting~"), one("Would you like barista training?", ["Yes", "No"])],
    ["Contact details", me()],
  ], "Request a tasting", ["Your request has been received", "Our wholesale team will reply within one business day to arrange the tasting."], { subs: "restaurants" }),
  food("Private chef dinner brief", "Brief a private chef on guests, kitchen, cuisine, allergies and budget.", "Your chef shops, cooks, serves and leaves the kitchen clean.", "brief booking", "sales", [
    ["Your dinner", slider("Guests at the table*", 2, 30), slider("Number of courses*", 1, 8), slider("Budget for each guest*", 40, 400, { step: 10, format: "money" }), date("Date of the dinner*")],
    ["Food and kitchen", many("Cuisines you enjoy*", ["Italian", "French", "Japanese", "Mexican", "Mediterranean", "Surprise us"]), text("Allergies and foods to avoid*", { placeholder: "Write none if there are none" }), one("Your kitchen*", ["Full kitchen", "Small kitchen", "Outdoor grill only"]), one("Table service*", ["Served by staff", "Family style"])],
    ["Contact details", address("Address of the dinner"), me()],
  ], "Send dinner brief", ["Your brief has been received", "A chef will send a menu and price within one business day."], { subs: "catering" }),
  food("Farm-to-table supplier offer", "Receive farm offers with produce, weekly amounts, prices and delivery days.", "We buy from farms within 150 miles. Small harvests are welcome.", "vendor", "operations", [
    ["Your offer", rows("Produce you can supply", ["Item", "Weekly amount", "Price:number", "Season"], "Add an item", { required: true, max: 25 }), many("Certificates you hold", ["Organic", "Animal welfare", "Food safety plan", "None yet"])],
    ["Delivery", many("Delivery days you offer*", ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]), money("Smallest order you accept~"), text("Farm name and county for supply*"), files("Product list or photos")],
    ["Contact details", call()],
  ], "Send our offer", ["Your offer has been received", "The chef will reply within one week and may ask for samples."], { subs: "restaurants", also: ["agriculture"] }),
  food("Bar shift closeout", "Close a bar shift with cash, cards, tips, low stock and incidents.", "Count the drawer twice before you submit.", "report checklist", "operations finance", [
    ["Money", table("Totals for the shift", ["Cash in the drawer", "Card sales", "Tips on cards", "Cash tips", "Discounts and voids"], ["Expected", "Counted"], { required: true }), text("Reason for any difference")],
    ["Stock and incidents", text("Bottles or items running low"), one("Incidents during the shift*", ["None", "Guest refused service", "Injury", "Argument", "Theft"]), text("Details of the incident", { show: when("Incidents during the shift", "not", "None") }), date("Shift worked on*~"), text("Bartender*~"), text("Manager on duty*")],
  ], "Close the shift", ["The shift is closed", "The manager will receive the totals and low stock list."], { internal, subs: "restaurants" }),
];

export const WAVE6_CREATIVE: FormTemplate[] = [
  craft("Maternity session brief", "Plan a maternity shoot with due date, place, outfits and comfort level.", "A few details help us plan a relaxed session.", "brief booking", "sales", [
    ["The session", date("Due date*~"), one("Session place*~", ["Studio", "Outdoors", "At home"]), one("Who will join you?*", ["Just me", "My partner", "Our children", "The whole family"]), text("Colors or outfits you have in mind"), date("Preferred session date")],
    ["Comfort and style", one("Style of the photos*", ["Natural and candid", "Classic portraits", "Artistic", "A mix"]), one("Comfort level*", ["Fully dressed", "Draped fabric", "I would like to talk it through"]), text("Physical limits we should plan around"), files("Photos that inspire you"), many("Keepsakes you would like", ["Album", "Framed print", "Digital photos", "Birth announcement"])],
    ["Contact details", me()],
  ], "Send session brief", ["Your brief has been received", "Congratulations. We will reply within one business day with dates."], { subs: "photography" }),
  craft("School picture day order", "Order school photos by package, pose, background and retouching.", "Please order before picture day so your child's card is ready.", "order", "sales operations", [
    ["Photos", order("Photo packages*", { "Basic package": 18, "Family package": 32, "Deluxe package": 48, "Class photo": 12, "Digital copies": 20, "Retouching": 8 }, "Order total for photos")],
    ["The student", text("Student's full name*~"), text("Teacher and grade*~"), one("Background*~", ["Blue", "Gray", "Forest", "School colors"]), one("Pose*~", ["Standard", "Casual"]), text("Brothers or sisters to photograph together")],
    ["Parent or guardian", me()],
  ], "Order school photos", ["Your order has been received", "We will email a payment link. Photos arrive about four weeks after picture day."], { subs: "photography", also: ["education"], seasons: [8, 9, 10] }),
  craft("Wedding shot list", "List family groups, must-have moments and sensitive relations for a wedding.", "Family photos go quickly with a clear list. About three minutes for each group.", "wedding brief", "events", [
    ["Family groups", rows("Group photos", ["Group", "Names", "Place:choice:Ceremony;Garden;Reception"], "Add a group", { required: true, max: 25 }), text("Person who will gather each group*")],
    ["Moments", many("Moments that must be photographed*", ["Getting ready", "First look", "Rings and details", "Grandparents", "First dance", "Send-off"]), long("Family relations we should handle with care", { help: "Private, and seen only by your photographer." }), text("Guests who prefer not to be photographed"), text("Meaningful objects or places")],
    ["The couple", date("Date of your wedding*"), text("Names of both partners*"), email("Email")],
  ], "Send our shot list", ["Your shot list has been received", "Your photographer will review it with you one week before the wedding."], { subs: "photography" }),
  craft("Product photo shoot brief", "Brief product photos by item, angle, background and use.", "List each product once. We will quote by the number of final images.", "brief quote", "sales marketing", [
    ["Products", rows("Products to photograph", ["Product", "Size", "Angles:number", "Style:choice:White background;Lifestyle;Detail"], "Add a product", { required: true, max: 30 }), many("Use of the images*", ["Website", "Marketplace", "Social media", "Print", "Packaging"])],
    ["The shoot", one("Delivery of the products*", ["We will ship them", "We will bring them", "Photograph at our place"]), date("Images needed by*~"), one("Models or hands~", ["Not needed", "Hands", "Full models"]), files("Brand rules or example images")],
    ["Contact details", office()],
  ], "Send shoot brief", ["Your brief has been received", "We will send a quote and schedule within one business day."], { subs: "photography" }),
  craft("Album design approval", "Approve an album design with page swaps, cover choice and a signature.", "Please check every page and spelling. Printing begins after you sign.", "terms", "operations", [
    ["Approval terms", terms("Before you approve", ["You have checked every photo, name and date.", "Changes after approval may carry a fee.", "Printed colors may differ slightly from your screen.", "Printing takes three to four weeks."]), one("Your decision on the design*", ["Approved as shown", "Approved after the changes below", "Please send a new version"])],
    ["Changes and cover", long("Pages and photos to swap", { placeholder: "Page 7: replace the left photo with image 212" }), drop("Cover*~", ["Linen", "Leather", "Photo cover"]), text("Cover text*~"), num("Extra copies~")],
    ["Signature", me(), sign("Client's approval signature")],
  ], "Approve the album", ["Your decision has been received", "We will confirm the printing date within one business day."], { subs: "photography", copy: true }),
  craft("Photo selection picks", "Collect clients' final photo picks with crops and black and white notes.", "Use the image numbers from your gallery.", "request", "operations", [
    ["Your picks", rows("Images you have chosen", ["Image number", "Finish:choice:Color;Black and white", "Crop or retouching notes"], "Add an image", { required: true, max: 40 })],
    ["Finishing", one("Retouching level*", ["Natural", "Light", "Detailed"]), text("Image to use for the cover or large print"), one("Images we may show in our portfolio*", ["Any of them", "Please ask me first", "None"]), date("Final images needed by"), text("Gallery name or session date*"), email("Email")],
  ], "Submit my picks", ["Your picks have been received", "Your finished images will be ready within ten business days."], { subs: "photography" }),
  craft("Voiceover casting brief", "Cast a voice by tone, pace, accent, length and use of the recording.", "Slide to describe the voice you hear in your head.", "brief", "marketing", [
    ["The voice", slider("How warm should the voice be?*", 1, 10), slider("How fast should the pace be?*", 1, 10), slider("How old should the voice sound?*", 15, 75, { unit: "years" }), text("Accent or language*")],
    ["The recording", num("Words in the script*~"), one("Use of the recording*", ["Online video", "Television", "Radio", "Phone system", "Audiobook"]), one("Usage period*~", ["1 year", "2 years", "Forever"]), files("Script or sample"), date("Recording needed by*")],
    ["Contact details", office()],
  ], "Send casting brief", ["Your brief has been received", "We will send five voice samples within two business days."], { subs: "video" }),
  craft("Explainer video script intake", "Gather the audience, problem and message for an explainer video script.", "Finish these sentences and our writer will do the rest.", "brief intake", "marketing", [
    ["The story", text("Audience", { required: true, key: "who", placeholder: "small shop owners" }), text("Problem", { required: true, key: "pain", placeholder: "lose hours on paper invoices" }), text("Solution", { required: true, key: "fix", placeholder: "sends invoices in one tap" }), drop("Length", ["30 seconds", "60 seconds", "90 seconds", "2 minutes"], { required: true, key: "len", placeholder: "length" }), drop("Style", ["animated", "live action", "screen recording", "a mix"], { required: true, key: "look", placeholder: "style" }), text("Next step", { required: true, key: "next", placeholder: "start a free trial" })],
    ["Your details", fullName(), email()],
  ], "Request a script", ["Your answers have been received", "A writer will send a first script within three business days."], { subs: "video", say: ["Our video is for {who}, who {pain}.", "Our product {fix}.", "It should be {len} long, {look}, and lead people to {next}.", "I'm {name}, at {email}."] }),
  craft("Music video treatment", "Shape a music video with story, locations, cast and budget.", "Tell us about the song and how it should feel.", "brief", "sales", [
    ["Feeling and budget", slider("How much story should there be?*", 1, 10), slider("How dark should the mood be?*", 1, 10), slider("Budget for the video*", 1000, 200000, { step: 1000, format: "money" })],
    ["The song", text("Artist and song title*"), url("Private link to the song*"), long("Story or images you imagine"), many("Locations you like", ["City at night", "Desert", "House", "Studio", "Stage", "Forest"]), one("Performance by the artist*", ["Yes, throughout", "Some scenes", "No"]), date("Release date of the song")],
    ["Contact details", me()],
  ], "Send video treatment", ["Your ideas have been received", "A director will reply with a treatment within one week."], { subs: "video" }),
  craft("Mural commission inquiry", "Quote a mural from wall size, surface, theme, access and permission.", "Photos and measurements of the wall help us give an accurate price.", "quote brief", "sales", [
    ["The wall", text("Width and height of the wall*~", { placeholder: "24 × 10 feet" }), one("Surface*~", ["Brick", "Concrete", "Drywall", "Wood", "Metal"]), one("Position of the wall*", ["Outdoors", "Indoors"]), files("Photos of the wall*"), one("Access*", ["From the ground", "Ladder needed", "Lift needed"])],
    ["The artwork", long("Theme, message or story*"), many("Style you like", ["Bold and graphic", "Realistic", "Lettering", "Abstract", "Nature"]), one("Permission from the building owner*", ["We own it", "Approved", "Not yet"]), money("Budget for the mural~"), date("Mural finished by~")],
    ["Contact details", text("Address of the wall*"), me()],
  ], "Request a mural quote", ["Your inquiry has been received", "The artist will reply within three business days."], { subs: "design-studios" }),
  craft("Interior styling day booking", "Prepare a one-day home styling visit by rooms, taste and budget.", "One stylist, one day and the things you already own.", "booking brief", "sales", [
    ["Your taste", slider("How colorful should your home feel?*", 1, 10), slider("How minimal should it be?*", 1, 10), slider("Budget for new items*", 0, 10000, { step: 100, format: "money" }), many("Rooms to style*", ["Living room", "Bedroom", "Dining room", "Entry", "Children's room", "Home office"])],
    ["Your home", text("Items that must stay*"), text("Items you would happily let go"), files("Photos of each room"), one("Reason for the visit*", ["New home", "Selling the home", "Fresh look", "A special event"]), date("Preferred styling day")],
    ["Contact details", address("Address of the home"), me()],
  ], "Book a styling day", ["Your booking request has been received", "Your stylist will confirm the day and send a short shopping list."], { subs: "design-studios" }),
  craft("Art print licensing request", "License artwork with its use, territory, term and print run.", "Please request a license before you use any image.", "request terms", "sales", [
    ["The artwork", text("Title of the artwork*~"), text("Page where you found it~"), one("Planned use of the art*", ["Printed products", "Book or magazine", "Packaging", "Website or app", "Advertising"]), long("Description of the product or project*"), files("Mock-up or layout")],
    ["License terms", text("Countries of sale*~"), one("License length*~", ["1 year", "3 years", "5 years", "No end date"]), num("Print run or units*~"), one("Exclusive use*~", ["Yes", "No"]), money("Budget for the license~"), date("Date you will publish~")],
    ["Contact details", office()],
  ], "Request a license", ["Your request has been received", "The artist will reply with a fee and agreement within three business days."], { subs: "design-studios" }),
];

export const WAVE6_MEDIA: FormTemplate[] = [
  press("Podcast listener question", "Collect listener questions with permission to use them on the show.", "Send us your question, and you may hear the answer in a future episode.", "request", "marketing", [
    ["Your question", one("Topic of your question*", ["The last episode", "Advice", "A story to share", "A guest idea"]), long("Your question for the show*"), one("May we read it on air?*", ["Yes, with my first name", "Yes, without my name", "No"]), one("Would you record a voice message?*", ["Yes", "Maybe", "No"])],
    ["Your details", text("First name and city"), one("How long have you listened?", ["This is new to me", "A few months", "Over a year"]), email("Email", { required: false })],
  ], "Send my question", ["Your question has been received", "Thank you for listening. We read every message."]),
  press("Podcast sponsor inquiry", "Match sponsors with a show by audience, dates, format and budget.", "Slide to set your plans and we will send open dates.", "sponsorship qualify", "sales marketing", [
    ["Your campaign", slider("Budget for sponsorship*", 500, 50000, { step: 500, format: "money" }), slider("Number of episodes*", 1, 24), slider("Length of the message*", 15, 120, { step: 15, unit: "seconds" }), date("First episode date*")],
    ["The message", text("Product or service to promote*"), one("Style of the message*", ["Read by the host", "Our recorded ad", "Interview segment"]), text("Listeners you hope to reach*"), text("Offer or code for listeners")],
    ["Contact details", office()],
  ], "Request open dates", ["Your inquiry has been received", "We will send open dates, listener numbers and prices within one business day."]),
  press("Freelance pitch submission", "Receive freelance pitches with angle, sources, length and past work.", "Editors read every pitch and reply within two weeks.", "application", "marketing", [
    ["The story", text("Working headline*"), long("The story in three sentences*"), one("Section*", ["News", "Culture", "Business", "Science", "Opinion"]), one("Length of the story*", ["Under 800 words", "800 to 1,500 words", "Longer feature"]), long("Sources you will speak with*")],
    ["The writer", url("Links to published work*"), one("Has this been pitched elsewhere?*", ["No", "Yes"]), date("Draft could be ready by*~"), text("City and time zone~"), text("Any connection to the people in the story")],
    ["Contact details", me()],
  ], "Submit my pitch", ["Your pitch has been received", "An editor will reply within two weeks. Please do not send a full draft yet."]),
  press("Beta reader feedback", "Rate a manuscript on pace, characters and ending before publication.", "Please answer as a reader, not as an editor. First reactions help most.", "feedback evaluation", "marketing product", [
    ["Your reading", stars("How strong was the opening?*"), stars("How would you rate the pace?*"), stars("How real did the characters feel?*"), stars("How satisfying was the ending?*")],
    ["Details", text("Page or chapter where you stopped or lost interest"), long("Moments that confused you"), text("Character you will remember"), one("Would you recommend this book?*", ["Yes", "Maybe", "No"]), text("Books it reminds you of"), email("Email", { required: false })],
  ], "Send reader feedback", ["Thank you for reading", "The author will read every word of your feedback."]),
  press("Book launch team sign-up", "Build a book launch team by review sites, format and social reach.", "Team members receive an early copy and share an honest review.", "signup volunteer", "marketing", [
    ["Reading", one("Format you would like*", ["Paperback", "E-book", "Audiobook"]), many("Places where you post reviews*", ["Amazon", "Goodreads", "Barnes & Noble", "My own blog", "A podcast"]), one("Can you finish the book before launch day?*", ["Yes", "Probably", "Not sure"]), text("Books like this that you enjoyed")],
    ["Sharing", text("Links to your social pages"), many("Ways you could help", ["Post on launch day", "Tell my book club", "Ask my library", "Attend an event"]), text("Reason you would like to join")],
    ["Contact details", address("Mailing address, for paperbacks"), me()],
  ], "Join the launch team", ["Welcome to the launch team", "Your early copy and a simple calendar will arrive soon."]),
  press("Obituary notice submission", "Submit an obituary with life story, service details and a photo.", "We are sorry for your loss. Our staff will check every detail with you before printing.", "request", "support", [
    ["The person", text("Full name for the notice*"), date("Birth date*~"), date("Date of death*~"), text("Town of residence*"), long("Life story*", { help: "Family, work, interests and achievements." }), photo("Photograph")],
    ["Service and printing", long("Family members to name"), text("Service date, time and place"), text("Charity for donations"), text("Funeral home and phone*"), date("Preferred printing date*~")],
    ["Contact details", text("Your relationship to the deceased*"), call()],
  ], "Submit the notice", ["The notice has been received", "We will call you to confirm the text and price before it is printed."]),
  press("Community calendar listing", "Add local events to a community calendar with place, price and image.", "Listings are free for events open to the public.", "request", "marketing events", [
    ["The event", text("Event title*"), date("Event day*~"), time("Start time of the event*~"), text("Venue and address*"), text("Price or free entry*~"), one("Type of event*~", ["Music", "Family", "Sports", "Arts", "Civic", "Food"])],
    ["The listing", long("Short description*", { help: "Up to 60 words." }), url("Ticket or event page"), files("Image for the listing"), one("Does it repeat?*", ["No", "Weekly", "Monthly"]), text("Accessibility information")],
    ["Contact details", text("Host organization*"), me()],
  ], "Submit the listing", ["Your listing has been received", "Approved events appear within two business days."]),
  press("News tip", "Receive news tips with place, proof and the choice to stay anonymous.", "Your identity is protected if you ask us to protect it.", "report", "marketing", [
    ["Your tip", long("What is happening?*"), text("Place where it is happening*~"), text("When it began~"), one("How do you know about it?*", ["I saw it myself", "I have documents", "Someone told me"]), files("Photos, video or documents")],
    ["Contact choice", one("How may we use your name?*", ["You may use my name", "Contact me, but do not name me", "I would like to stay anonymous"]), text("Best way to reach you, if you wish"), text("Others who could confirm this"), one("Have you told another newsroom?", ["No", "Yes"])],
  ], "Send my tip", ["Your tip has been received", "A reporter reviews every tip. If you are in danger, please call emergency services."]),
  press("Photo submission and rights", "Accept photo submissions with captions, model consent and a license.", "You keep the copyright. The license lets us publish the photos.", "release", "marketing", [
    ["License", terms("License terms", ["You took the photos and own the rights to them.", "We may publish them in print, online and on social media.", "You will be credited each time a photo appears.", "You may still use and sell the photos elsewhere."]), files("Your photos*"), long("Caption for each photo*", { help: "Who, what, where and the date." })],
    ["People in the photos", one("Have the people shown agreed to publication?*", ["Yes", "No people are shown", "Not yet"]), files("Signed model releases"), text("Credit line*", { placeholder: "Photo: Sam Rivera" }), one("Edits you made", ["Color and crop only", "Items removed or added", "None"])],
    ["Signature", me(), sign("Photographer's signature")],
  ], "Submit my photos", ["Your photos have been received", "The photo editor will contact you if they are selected."], { copy: true }),
  press("Translation rights inquiry", "Handle translation rights requests with territory, print run and catalog.", "Please send one inquiry for each language.", "request partner", "sales", [
    ["The rights", text("Title of the book*"), text("Language requested*~"), text("Territory requested*~"), many("Formats requested*", ["Paperback", "Hardcover", "E-book", "Audiobook"]), one("License term requested*", ["5 years", "7 years", "10 years"])],
    ["Your publishing house", num("First print run*~"), money("Planned price of the book~"), money("Advance offered~"), date("Planned publication~"), long("Similar books you have published*"), text("Translator, if chosen")],
    ["Contact details", office()],
  ], "Request translation rights", ["Your inquiry has been received", "The rights team will reply within five business days and may send a reading copy."]),
  press("Newsletter ad booking", "Sell newsletter ads by placement, issue date, copy and link.", "Copy is due three business days before each issue.", "order booking", "sales marketing", [
    ["Your ads", order("Placements*", { "Top banner": 450, "Main sponsor, 100 words": 700, "Short text ad": 180, "Job listing": 95, "Dedicated issue": 1800 }, "Booking total")],
    ["Issue and copy", date("First issue date*~"), num("Number of issues~"), text("Headline of the ad*"), long("Ad copy*"), url("Link for the ad*"), files("Image or logo")],
    ["Billing contact", office()],
  ], "Book my ads", ["Your booking has been received", "We will confirm the dates and email a payment link within one business day."]),
  press("Audience poll for next episode", "Let the audience rank topics, guests and length for the next episode.", "You decide what we record next. It takes one minute.", "poll survey", "marketing", [
    ["Your votes", rank("Rank the topics for the next episode*", ["Starting over", "Money habits", "Family stories", "The future of work"]), slider("Ideal length of an episode*", 10, 120, { step: 5, unit: "minutes" }), slider("How much humor would you like?*", 1, 10)],
    ["Ideas", text("Guest you would love to hear"), one("When do you usually listen?*", ["Commute", "Exercise", "Chores", "Before sleep"]), email("Email", { required: false })],
  ], "Submit my votes", ["Thank you for voting", "The winning topic will be announced in the next episode."]),
];

export const WAVE6_COACHING: FormTemplate[] = [
  coach("New manager coaching intake", "Focus coaching for new managers on team size, confidence and hard talks.", "Move each slider honestly. Only your coach will see your answers.", "intake", "founders hr", [
    ["Your new role", slider("People you manage*", 1, 50), slider("Confidence giving difficult feedback*", 1, 10), slider("Confidence handing over work*", 1, 10), slider("Support from your own manager*", 1, 10)],
    ["Your goals", long("Conversation you are putting off*"), one("Biggest change in your new role*", ["Managing former peers", "Less hands-on work", "More meetings", "Making decisions"]), text("Result you want in three months*")],
    ["Contact details", one("Who is paying for the coaching?*", ["My company", "Myself"]), me()],
  ], "Start my coaching", ["Your intake has been received", "Your coach will contact you within one business day to arrange the first session."]),
  coach("Interview practice booking", "Schedule mock interviews with the job link, stage and weak questions.", "Bring a real job posting and we will practice for it together.", "booking", "sales", [
    ["Practice times", times("Times that suit you for practice*", ["Mon", "Tue", "Wed", "Thu", "Fri"], ["Morning", "Afternoon", "Evening"]), date("Date of the real interview*")],
    ["The interview", text("Role and company*"), url("Link to the job posting"), one("Interview stage*", ["Phone screen", "First round", "Panel", "Final round"]), many("Questions you find difficult*", ["Introductions", "Weaknesses", "Gaps in my CV", "Technical questions", "Salary"]), one("Would you like a recording?", ["Yes", "No"])],
    ["Contact details", me()],
  ], "Book practice", ["Your practice has been requested", "We will confirm the time and send a preparation sheet."]),
  coach("Resume review request", "Review a resume for one target role, with gaps to explain and a deadline.", "Send your resume and one job you want. We return comments, not a score.", "request", "sales", [
    ["Your resume", files("Resume*"), text("Role you are aiming for*~"), text("Industry you are aiming for~"), url("Example job posting"), num("Years of work experience*~")],
    ["Focus of the review", many("Help you would like*", ["Structure", "Stronger wording", "Shortening", "Keywords", "Career change", "LinkedIn profile"]), text("Gap or change to explain"), text("Achievement you are proud of*"), date("Resume needed by*")],
    ["Contact details", me()],
  ], "Request resume review", ["Your resume has been received", "Written comments will arrive within three business days."]),
  coach("Life after divorce coaching", "Begin coaching after divorce with hopes, support, pace and session style.", "Take your time. You can skip any question.", "intake consultation", "care", [
    ["Your situation", one("Stage you are at*", ["Considering separation", "In the process", "Within a year after", "Over a year after"]), long("Changes you hope for in the coming year*"), many("Areas to work on*", ["Confidence", "Parenting", "Friendships", "Work", "Home", "Dating"])],
    ["Support and style", one("Support around you*", ["Strong", "Some", "Very little"]), one("Pace that suits you*", ["Gentle", "Steady", "Direct and fast"]), one("Session style*", ["Video", "Phone", "Walking outdoors", "In person"]), text("Topics you would rather not discuss yet")],
    ["Contact details", text("Safe time to call"), call()],
  ], "Request a first talk", ["Your message has been received", "A coach will contact you gently and privately within two business days."]),
  coach("Business coaching revenue check", "Rate offer, sales and time to find what limits a business's revenue.", "Rate your business as it is this month.", "evaluation scorecard", "sales founders", [
    ["Ratings", stars("How clear is your offer?*"), stars("How steady is your flow of new customers?*"), stars("How confident are you in your prices?*"), stars("How much time do you spend on growth?*")],
    ["The figures", money("Average monthly revenue today*~"), money("Monthly revenue you want in a year*~"), num("Hours you work each week~"), one("Largest obstacle*", ["Not enough leads", "Low prices", "No time", "Hiring", "Cash flow"]), text("What do you sell, and to whom?*")],
    ["Contact details", me()],
  ], "Check my revenue", ["Your answers have been received", "A coach will send one clear recommendation within two business days."]),
  coach("Weekly accountability check-in", "Review wins, promises and the next step with coaching clients weekly.", "Five minutes every Friday. Honest answers beat perfect weeks.", "tracking questionnaire", "success", [
    ["This week", smileys("How do you feel about this week?*"), stars("How well did you keep your promises?*"), stars("How focused were you?*"), stars("How was your energy this week?*")],
    ["Progress", text("Best win of the week*"), text("Promise you did not keep, and the reason"), long("Point where you are stuck"), text("One promise for next week*"), one("Do you need a call before our session?*", ["Yes", "No"]), me()],
  ], "Send weekly check-in", ["Your check-in has been received", "Your coach will reply before Monday."]),
  coach("Wheel of life assessment", "Show clients which part of life needs attention, on eight sliders.", "Rate your satisfaction with each area today, from 1 to 10.", "questionnaire", "care", [
    ["Your wheel", slider("Health*", 1, 10), slider("Money*", 1, 10), slider("Work*", 1, 10), slider("Family*", 1, 10), slider("Friends*", 1, 10), slider("Fun and rest*", 1, 10), slider("Learning*", 1, 10), slider("Home*", 1, 10)],
    ["Your focus", one("Area you would like to improve first*", ["Health", "Money", "Work", "Family", "Friends", "Fun and rest", "Learning", "Home"]), text("One small step you could take this week"), me()],
  ], "See my wheel", ["Your wheel has been saved", "Your coach will send your chart and three questions to think about."]),
  coach("Sleep coaching for a baby", "Build a baby's sleep plan from naps, bedtime, night waking and limits.", "Every family is different. We will respect the methods you prefer.", "intake", "care", [
    ["Sleep now", table("A usual day of sleep", ["First nap", "Second nap", "Third nap", "Night"], ["Falls asleep", "Wakes up"], { required: true }), num("Times your baby wakes at night*~"), num("Baby's age in months*~", { min: 0, max: 48 })],
    ["Your approach", one("How does your baby fall asleep?*", ["Feeding", "Rocking", "In the parents' bed", "Alone in the crib"]), one("Comfort with some crying*", ["None", "A few minutes", "More, with a plan"]), text("Feeding at night"), long("What have you already tried?"), one("Has your doctor approved a sleep plan?*", ["Yes", "Not yet", "We would like advice first"])],
    ["Contact details", text("Baby's first name"), me()],
  ], "Request a sleep plan", ["Your answers have been received", "A sleep coach will send a first plan within two business days."]),
  coach("Retirement transition coaching", "Prepare for retirement beyond money: routine, purpose and partner.", "Retirement is more than a date. Slide to show how ready you feel.", "questionnaire consultation", "care", [
    ["Your readiness", slider("Excitement about retiring*", 1, 10), slider("Clarity about daily routine*", 1, 10), slider("Sense of purpose outside work*", 1, 10), date("Planned retirement date")],
    ["Life after work", many("Ways you would like to spend time*", ["Travel", "Family", "Volunteering", "Part-time work", "Learning", "Hobbies"]), one("Your partner's view*", ["We agree", "We see it differently", "We have not talked about it", "I am single"]), text("What will you miss most about work?")],
    ["Contact details", me()],
  ], "Begin the transition", ["Your answers have been received", "A coach will contact you within two business days."]),
  coach("Sales coaching call review", "Review a sales call with a recording, stage, objection and self-rating.", "Listen to your call once before you complete this form.", "evaluation", "sales", [
    ["Rate yourself", stars("How well did you open the call?*"), stars("How good were your questions?*"), stars("How well did you handle the objection?*"), stars("How clear was the next step?*")],
    ["The call", url("Link to the recording*"), one("Deal stage*", ["First call", "Demo", "Proposal", "Closing"]), text("Main objection you heard*"), text("Moment you would like to discuss"), one("Result of the call*", ["Next meeting set", "Waiting for a reply", "Lost"]), me()],
  ], "Submit my call", ["Your call has been received", "Your coach will comment on it before the next session."]),
  coach("Vision board workshop sign-up", "Sell places at a vision board workshop with materials and guests.", "Bring your ideas. We provide the boards, magazines and music.", "class order", "marketing events", [
    ["Your place", order("Workshop places*", { "Workshop place": 55, "Workshop for two": 95, "Extra board and supplies": 12, "Lunch": 16, "Follow-up coaching call": 60 }, "Workshop total")],
    ["The workshop", one("Workshop date*", ["First Saturday", "Third Saturday", "Weekday evening"]), one("Theme of your board*", ["Career", "Family", "Health", "A new beginning", "Undecided"]), text("Guest's name and dietary needs"), many("Materials you will bring", ["Photos", "Magazines", "Quotes", "Nothing"])],
    ["Contact details", me()],
  ], "Join the workshop", ["Your place has been requested", "We will email a payment link and the studio address."], { seasons: [12, 1] }),
  coach("Coaching renewal decision", "Ask clients about progress, next goal and package before renewing.", "Our last session is near. Please tell us what you would like next.", "request feedback", "success sales", [
    ["Your progress", one("Progress toward your goal*", ["Reached it", "Good progress", "Some progress", "Very little"]), one("What would you like to do next?*", ["Continue", "Take a break", "Finish here"]), one("Package you prefer*", ["Weekly sessions", "Twice a month", "Monthly check-in", "Not applicable"]), one("Pace of the sessions*", ["Faster", "The same", "Slower"])],
    ["Your next goal", text("Next goal, in a few words"), long("One thing we could do better"), me()],
  ], "Send my decision", ["Your decision has been received", "Thank you for the work we have done together. We will reply within one business day."]),
];
