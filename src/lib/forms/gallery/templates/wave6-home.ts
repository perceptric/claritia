// Wave 6 (docs/specific-forms.md). Homes and buildings: one form for each very specific job.
import type { FormTemplate } from "../types.ts";
import { address, calc, call, callOnly, date, drop, email, email2, files, fullName, jobs, long, many, matrix, me, money, num, office, one, order, phone, phone2, photo, pick, points, range, rank, rows, scale, sign, slider, stars, table, terms, text, time, times, when, yesno } from "./jobKit.ts";

const build = jobs("construction");
const estate = jobs("real_estate");
const plan = jobs("architecture");
const sun = jobs("solar");
const guard = jobs("security");

export const WAVE6_CONSTRUCTION: FormTemplate[] = [
  build("Water heater leaking now", "Send a plumber the source, shutoff status and photo of a leaking water heater.", "Share a few details so the technician arrives with the right parts.", "request callback", "operations support", [
    ["The leak", one("Where is the water coming from?*", ["The top", "The bottom", "A valve or pipe", "Not sure"]), one("Is the water supply shut off?*", ["Yes", "No", "I need help finding the valve"]), one("Type of water heater*", ["Gas tank", "Electric tank", "Tankless", "Not sure"]), one("Approximate age of the tank*", ["Under 6 years", "6 to 10 years", "Over 10 years", "Not sure"]), photo("Photo of the water heater")],
    ["Visit details", address("Service address", { required: true }), one("Will someone be home to let us in?*", ["Yes", "No, please call first"]), callOnly()],
  ], "Send to dispatch", ["Your request is with our dispatcher", "We will call you within 15 minutes. If you can, please turn off the water and the power to the heater."], { subs: "plumbing" }),
  build("Drain clog details", "Tell a plumber which drains are slow, for how long and what was tried.", "These answers help us bring the right equipment on the first visit.", "request appointment", "operations", [
    ["The clog", many("Which drains are affected?*", ["Kitchen sink", "Bathroom sink", "Shower or tub", "Toilet", "Floor drain", "Main line"]), one("How is the water draining?*", ["Slowly", "Not at all", "Backing up into another drain"]), one("When did the problem begin?*", ["Today", "This week", "It comes and goes"]), many("What have you tried so far?", ["Plunger", "Drain cleaner", "Drain snake", "Nothing yet"]), one("Age of the plumbing", ["Under 20 years", "20 to 50 years", "Over 50 years", "Not sure"])],
    ["Visit details", address("Service address", { required: true }), callOnly()],
  ], "Request drain service", ["Your request has been received", "We will call to confirm an arrival window. Please avoid using drain cleaner before the visit."], { subs: "plumbing" }),
  build("Bathroom accessibility remodel", "Plan a safer bathroom with grab bars, a walk-in shower and wider doors.", "Tell us who will use the bathroom and what would make it easier and safer.", "quote brief", "sales", [
    ["The person using it", one("Who is the remodel for?*", ["Me", "A parent", "A child", "A client or resident"]), many("Mobility aids in use", ["Cane", "Walker", "Wheelchair", "Shower chair", "None"]), long("What is most difficult in the bathroom today?*")],
    ["The bathroom", many("Changes you would like*", ["Walk-in shower", "Grab bars", "Raised toilet", "Wider door", "Nonslip floor", "Lower sink"]), num("Width of the bathroom door (inches)"), files("Photos of the bathroom"), one("How will the work be funded?", ["Own savings", "Veterans grant", "Insurance", "State or city program", "Not sure"])],
    ["Contact details", address("Property address"), call()],
  ], "Request a home visit", ["Your request has been received", "An accessibility specialist will call within one business day to arrange a free visit."]),
  build("Foundation crack inspection", "Gather crack width, location and other warning signs before an inspection.", "A few measurements and photos tell us how soon we should visit.", "inspection request", "operations sales", [
    ["The crack", one("Where is the crack?*", ["Basement wall", "Outside wall", "Floor slab", "Inside wall or ceiling"]), one("Width of the crack*", ["Hairline", "About the thickness of a coin", "Wider than a quarter inch"]), date("Date you first noticed the crack"), files("Photos with a coin for scale*")],
    ["Other signs", many("Other signs in the house", ["Doors that stick", "Sloping floors", "Water in the basement", "Gaps around windows", "None"]), num("Year the house was built*~"), text("Recent work or digging nearby~"), one("Is the house being sold?", ["No", "I am selling", "I am buying"])],
    ["Contact details", address("Property address", { required: true }), call()],
  ], "Request an inspection", ["Your request has been received", "An engineer will review the photos and call you within one business day."]),
  build("Asbestos or lead testing request", "Request asbestos or lead testing with the building's age and planned work.", "Please do not disturb the material before it has been tested.", "request inspection", "operations", [
    ["The material", one("Test needed*", ["Asbestos", "Lead paint", "Both", "Not sure"]), many("Material to test*", ["Floor tile", "Pipe insulation", "Popcorn ceiling", "Painted surfaces", "Siding or roofing"]), num("Year the building was built*~"), num("Number of rooms involved*~")],
    ["Reason and access", drop("Reason for the test*", ["Planned renovation", "Demolition permit", "Home purchase", "Child's lead level", "Damaged material"]), text("Work planned in those rooms"), one("Is anyone living there now?*", ["Yes", "No"]), date("Results needed by")],
    ["Contact details", address("Property address", { required: true }), call()],
  ], "Request testing", ["Your request has been received", "We will call to arrange a visit. Laboratory results usually take two to three business days."]),
  build("Popcorn ceiling removal quote", "Price popcorn ceiling removal by area, height, paint and furniture.", "Answer four questions to see an approximate price.", "calculator quote", "sales", [
    ["Your ceilings", num("Total ceiling area (square feet)*", { min: 50, max: 10000, key: "area" }), pick("Ceiling height*", { "8 to 9 feet": 1, "10 to 12 feet": 1.25, "Over 12 feet": 1.6 }, "height"), pick("Has the ceiling been painted?*", { "No": 3, "Yes": 4.5, "Not sure": 4 }, "paint"), pick("Will the rooms be empty?*", { "Yes, fully empty": 0, "Furniture moved to the center": 150, "We need help moving furniture": 450 }, "move"), pick("Finish after removal*", { "Smooth and painted": 2.5, "Light texture": 1.5, "Removal only": 0 }, "finish"), calc("Approximate price", "total", "round({area} * {height} * ({paint} + {finish}) + {move})")],
    ["Your details", num("Year the home was built"), address("Property address"), me()],
  ], "Request exact price", ["Your estimate has been received", "Homes built before 1980 need an asbestos test first, and we can arrange one. We will reply within one business day."]),
  build("Tree removal near power lines", "Judge the risk of a tree near wires from its height, lean and photos.", "If a branch is touching a wire, keep away and call your power company first.", "quote inspection", "sales operations", [
    ["The tree", one("Approximate height*", ["Under 20 feet", "20 to 40 feet", "40 to 60 feet", "Over 60 feet"]), one("Distance from the power lines*", ["Touching the wires", "Within 10 feet", "More than 10 feet"]), num("Distance from the house (feet)~"), one("Direction the tree leans*", ["Toward the house", "Toward the wires", "Away from both", "It is straight"]), files("Photos of the tree and wires*")],
    ["Access and permit", many("Access to the tree", ["Truck can reach it", "Through a gate", "Steep slope", "Fence in the way"]), one("Does your city require a permit?", ["Yes", "No", "Not sure"]), many("Work to include", ["Stump grinding", "Hauling away wood", "Leaving firewood"])],
    ["Contact details", address("Address of the tree", { required: true }), call()],
  ], "Request removal quote", ["Your request has been received", "A certified arborist will review the photos and call within one business day."], { subs: "landscaping" }),
  build("Garage conversion estimate", "Estimate a garage conversion by size, budget, bathroom and permits.", "Slide to your best estimate. We will measure everything during the visit.", "estimate quote", "sales", [
    ["Your garage", slider("Size of the garage (square feet)*", 150, 1000, { step: 10 }), slider("Your budget*", 10000, 150000, { step: 5000, format: "money" }), slider("Ceiling height (feet)", 7, 14), one("New use of the space*", ["Bedroom", "Rental apartment", "Office or studio", "Family room"])],
    ["Work and permits", yesno("Would you like to add a bathroom?*"), one("Permit status*", ["Approved", "Applied for", "Not started", "Not sure if required"])],
    ["Contact details", address("Property address"), me()],
  ], "Request conversion estimate", ["Your details have been received", "A project manager will contact you within one business day to arrange a site visit."]),
  build("Move-out deep clean", "Order a move-out clean by home size, with extras and the key handover.", "We follow the checklist that most landlords use for deposits.", "order booking", "sales operations", [
    ["Your clean", order("Choose your clean*", { "Studio or 1 bedroom": 190, "2 bedrooms": 260, "3 bedrooms": 340, "Inside the oven": 35, "Inside the fridge": 30, "Inside cabinets": 45, "Carpet shampoo, per room": 40 }, "Total")],
    ["Date and access", date("Preferred cleaning date*~"), date("Lease ends on*~"), one("Will the home be empty?*", ["Yes", "Mostly", "No"]), one("Key handover*", ["I will be there", "Lockbox", "Front desk", "Neighbor"])],
    ["Contact details", address("Address to clean", { required: true }), call()],
  ], "Book the clean", ["Your clean has been requested", "We will confirm the date within one business day and send the checklist to share with your landlord."], { subs: "cleaning" }),
  build("Bed bug treatment intake", "Check the signs of bed bugs and what has been prepared before treatment.", "Please complete this before the visit so the treatment works the first time.", "checklist intake", "operations", [
    ["Preparation", matrix("Steps completed so far*", ["Bedding washed on high heat", "Clothes sealed in bags", "Bed moved from the wall", "Floors vacuumed", "Clutter removed from under beds"], ["Done", "Not yet"]), many("Signs you have seen*", ["Bites", "Live insects", "Dark spots on sheets", "Shed skins"])],
    ["Your home", num("Rooms affected*~"), one("Type of home*", ["House", "Apartment", "Hotel or shared housing"]), many("People or animals to protect", ["Baby", "Older adult", "Someone sensitive to chemicals", "Dog or cat", "Fish or birds"]), text("Treatments tried already")],
    ["Contact details", address("Address to treat", { required: true }), call()],
  ], "Submit intake", ["Your intake has been received", "The technician will review your answers and call the day before the visit."], { subs: "pest-control" }),
  build("Sprinkler system winterizing", "Schedule a sprinkler blowout with zones, shutoff location and available times.", "Please schedule before the first hard freeze in your area.", "appointment", "operations", [
    ["Times for the visit", times("Times that suit you*", ["Mon", "Tue", "Wed", "Thu", "Fri"], ["8 to 11 am", "11 am to 2 pm", "2 to 5 pm"]), date("Week you prefer, beginning*")],
    ["Your system", num("Number of zones*~", { min: 1, max: 40 }), one("Location of the shutoff valve*", ["Basement", "Outside box", "Garage", "Not sure"]), one("Do you have a backflow device?*", ["Yes", "No", "Not sure"]), yesno("Will the water be on when we arrive?")],
    ["Contact details", address("Service address", { required: true }), callOnly()],
  ], "Request winterizing", ["Your request has been received", "We will confirm the visit by text message. You do not need to be home if the shutoff is outside."], { subs: "landscaping", seasons: [9, 10, 11] }),
  build("Change order approval", "Get a homeowner's signature on added work, cost and days.", "Please read the change below. Work on it begins only after you sign.", "terms request", "operations finance", [
    ["The change", terms("Terms of this change", ["This change becomes part of the original contract.", "The added cost is due with the next scheduled payment.", "The completion date moves by the number of days shown.", "No work on this change begins before it is signed."]), text("Project name*~"), num("Change order number*~"), long("Description of the change*"), money("Added cost*~"), num("Added days*~")],
    ["Approval", one("Reason for the change*", ["Requested by the homeowner", "Hidden condition found", "Material not available", "Code requirement"]), fullName("Homeowner's name"), email("Email"), sign("Homeowner's signature"), date("Date signed*")],
  ], "Approve the change", ["The change order has been approved", "A signed copy has been sent to you and to the project manager."], { copy: true }),
];

export const WAVE6_REAL_ESTATE: FormTemplate[] = [
  estate("First-time buyer program check", "Check whether a buyer may qualify for deposit help and first home programs.", "Six quick questions. The result shows which programs are worth applying for.", "eligibility quiz", "sales marketing", [
    ["Your purchase", pick("Have you owned a home in the past three years?*", { "No": 5, "Yes": 0 }), pick("What is your household income?*", { "Under $75,000": 4, "$75,000 to $120,000": 3, "Over $120,000": 1 }), pick("What is your credit score range?*", { "Over 700": 4, "640 to 700": 3, "580 to 639": 2, "Under 580": 0, "Not sure": 1 })],
    ["Savings and plans", pick("How much have you saved for a deposit?*", { "10% or more": 3, "3% to 10%": 3, "Under 3%": 2 }), pick("Will you live in the home yourself?*", { "Yes": 3, "No": 0 }), text("Areas you are considering*")],
    ["Contact details", me()],
  ], "Check programs", ["Your result is ready", "We will send the programs in your area, with their deadlines, by email."], { subs: "residential", bands: [[15, "You may qualify for several programs", "Your answers fit deposit assistance and first home loans."], [8, "You may qualify for some programs", "Income or credit limits may apply, and we can check them with you."], [0, "Standard loans may suit you better", "First home programs may not apply, though low deposit loans still could."]] }),
  estate("Relocation home search brief", "Plan a home search from another city around work, schools and video tours.", "We will shortlist homes before you travel, so one visit can be enough.", "brief intake", "sales", [
    ["The move", text("Moving from*~"), text("Moving to*~"), date("Date you need to arrive*~"), text("Address of the new workplace~"), one("Will an employer pay for the move?", ["Yes", "Partly", "No"])],
    ["The home", one("Purchase or rental*", ["Buying", "Renting first", "Undecided"]), num("Bedrooms needed*~", { min: 0, max: 10 }), money("Maximum price or monthly rent*~"), many("Must-haves*", ["Short commute", "Good schools", "Yard", "Home office", "Pets allowed", "Public transport"]), one("How would you like to view homes?*", ["Live video tours", "Recorded tours", "In person on one trip"])],
    ["Contact details", text("Time zone~"), me()],
  ], "Start my search", ["Your brief has been received", "A relocation agent will send a first shortlist within two business days."], { subs: "residential" }),
  estate("Investor property criteria", "Record an investor's price range, return goal and repair limit.", "Set your criteria once and we will send only the properties that match.", "qualify lead-generation", "sales", [
    ["Your criteria", slider("Highest purchase price*", 100000, 3000000, { step: 25000, format: "money" }), slider("Target yearly return*", 3, 20, { unit: "%" }), slider("Repair budget for each property", 0, 200000, { step: 5000, format: "money" }), many("Property types*", ["Single homes", "2 to 4 units", "Apartment buildings", "Short stay rentals", "Mixed use"])],
    ["Your purchase", text("Target cities or ZIP codes*"), one("Payment method*", ["Cash", "Loan approved", "Loan needed", "Exchange from a sale"])],
    ["Contact details", me()],
  ], "Save my criteria", ["Your criteria have been saved", "Matching properties will be sent to you as soon as they are listed."], { subs: "residential" }),
  estate("Open house feedback for sellers", "Give sellers clear feedback on price, condition and interest after a visit.", "Your honest view helps the sellers, and it stays anonymous unless you leave an email address.", "feedback", "sales success", [
    ["The home", stars("How would you rate the condition of the home?*"), stars("How would you rate the layout?*"), stars("How would you rate the outdoor space?"), scale("How does the asking price seem to you?*", "Too low", "Too high")],
    ["Your interest", one("How likely are you to make an offer?*", ["Very likely", "Possibly", "Not this home"]), text("Best feature of the home"), text("One thing you would change"), email("Email", { required: false })],
  ], "Share feedback", ["Thank you for visiting", "Your comments will be shared with the sellers this evening."], { subs: "residential" }),
  estate("Offer details worksheet", "Collect price, deposit, financing and dates before writing an offer.", "These are the terms we will write into your offer. Nothing is sent to the seller yet.", "intake request", "sales", [
    ["Price and financing", address("Address of the home", { required: true }), money("Offer price*~"), money("Deposit with the offer*~"), one("Financing*", ["Cash", "Conventional loan", "FHA loan", "VA loan"]), files("Loan approval letter")],
    ["Terms and dates", many("Conditions to include*", ["Home inspection", "Appraisal", "Loan approval", "Sale of my current home", "None"]), date("Preferred closing date*~"), date("Offer expires on*~"), text("Items to include in the sale", { placeholder: "Washer, dryer, curtains" })],
    ["Buyers", text("Full names of all buyers*"), email("Email"), phone("Phone*")],
  ], "Send to my agent", ["Your offer details have been received", "Your agent will prepare the offer and call you to review it before it is sent."], { subs: "residential" }),
  estate("Rental roommate add request", "Add a roommate to a lease with income, move-in date and all signatures.", "Everyone on the lease must agree before a new roommate moves in.", "request tenant", "operations", [
    ["The agreement", terms("Conditions for adding a roommate", ["Each roommate is responsible for the full rent.", "The new roommate must pass the same screening.", "The deposit stays with the property until the lease ends.", "The change begins only after written approval."]), address("Rental address", { required: true }), date("Move-in date for the new roommate*")],
    ["New roommate", text("New roommate's full name*~"), email2("New roommate's email*~"), money("New roommate's monthly income*~"), text("New roommate's employer~")],
    ["Signatures", fullName("Current tenant"), email("Email"), sign("Current tenant's signature"), sign("New roommate's signature")],
  ], "Submit request", ["Your request has been received", "We will send the screening link to the new roommate and reply within three business days."], { subs: "property-management", copy: true }),
  estate("Lease renewal choice", "Ask tenants to renew, change the term or give notice in under a minute.", "Your lease ends soon. Please tell us what you would like to do.", "request", "operations success", [
    ["Your decision", one("What would you like to do?*", ["Renew for 12 months", "Renew for 6 months", "Continue month to month", "Move out"]), one("Main reason for moving", ["Rent", "Space", "Location", "Buying a home", "Maintenance"], { show: when("What would you like to do?", "is", "Move out") }), one("How has your stay been?*", ["Very good", "Good", "Fair", "Poor"]), many("Repairs or updates you would like", ["Paint", "Appliances", "Flooring", "Heating or cooling", "None"])],
    ["Tenant details", text("Unit number*"), me()],
  ], "Send my decision", ["Your decision has been received", "We will send the documents for signature, or the move-out steps, within two business days."], { subs: "property-management" }),
  estate("Parking space assignment", "Assign parking spaces to residents by vehicle, plate and permit.", "Each vehicle needs its own form. Please have the registration nearby.", "request registration", "operations", [
    ["The vehicle", text("Make, model and color*"), text("License plate and state*"), one("Size of the vehicle*", ["Compact", "Standard", "Truck or van", "Motorcycle"]), yesno("Is it an electric vehicle?")],
    ["The space", drop("Type of space*", ["Covered", "Uncovered", "Garage", "Accessible"]), text("Accessible permit number", { show: when("Type of space", "is", "Accessible") }), date("Date the space is needed*~"), text("Current space number~")],
    ["Resident details", text("Building and unit*"), me()],
  ], "Request a space", ["Your request has been received", "We will email your space number and permit within two business days."], { subs: "property-management" }),
  estate("Pet addendum", "Add a pet to a lease with its details, deposit and signed house rules.", "Please read the rules for pets, then tell us about yours.", "tenant terms", "operations", [
    ["Rules for pets", terms("Pet rules", ["Pets must be on a leash in shared areas.", "Owners clean up after their pets at once.", "Repeated noise may end this permission.", "Damage by a pet is paid from the pet deposit."]), one("Type of pet*", ["Dog", "Cat", "Small animal", "Service animal"]), text("Pet's name*~"), text("Breed*~"), num("Weight (pounds)*~"), num("Age (years)~")],
    ["Records and signature", files("Vaccination record*"), text("Unit number*"), fullName("Tenant's name"), email("Email"), sign("Tenant's signature")],
  ], "Sign the addendum", ["Your pet addendum has been received", "We will confirm the deposit and approval within two business days."], { subs: "property-management", copy: true }),
  estate("Retail space requirements", "Match a shop with the right space by size, frontage, parking and opening date.", "Share your requirements and we will send matching listings.", "qualify", "sales", [
    ["The space", slider("Floor area needed (square feet)*", 500, 20000, { step: 100 }), slider("Monthly rent you can support*", 1000, 60000, { step: 500, format: "money" }), slider("Parking spaces for customers", 0, 100), one("Storefront position*", ["Street corner", "Mid-block", "Inside a shopping center", "Upper floor"])],
    ["Your business", text("Planned use of the space*", { placeholder: "Coffee shop" }), text("Preferred neighborhoods*"), date("Target opening date")],
    ["Contact details", office()],
  ], "Send requirements", ["Your requirements have been received", "We will send matching spaces within two business days."], { subs: "commercial" }),
  estate("Land purchase inquiry", "Ask land buyers about acreage, zoning, utilities and planned use.", "The more we know about your plans, the better we can check that the land allows them.", "qualify contact", "sales", [
    ["Your plans", one("Planned use*", ["Build a home", "Farming", "Hunting or recreation", "Development", "Investment"]), text("Preferred county or region*"), num("Smallest size (acres)*~"), num("Largest size (acres)~"), money("Budget*~")],
    ["Requirements", many("Services the land must have", ["Road access", "Power", "Well or city water", "Sewer or septic", "Internet"]), one("Can the land be in a flood area?*", ["No", "Partly", "Yes"]), one("How will you pay?*", ["Cash", "Land loan", "Owner financing"]), long("Zoning or building questions")],
    ["Contact details", me()],
  ], "Request land listings", ["Your inquiry has been received", "We will send suitable parcels and answer your zoning questions within two business days."]),
  estate("Vacation home co-ownership interest", "Let buyers describe the share of a vacation home they want in a few lines.", "Complete the sentences and we will match you with other owners.", "lead-generation waitlist", "sales marketing", [
    ["Your share", drop("Weeks each year", ["2 weeks", "4 weeks", "6 weeks", "8 weeks or more"], { required: true, key: "weeks", placeholder: "number of weeks" }), text("Location", { required: true, key: "spot", placeholder: "the Oregon coast" }), drop("Budget for a share", ["under $100,000", "$100,000 to $250,000", "$250,000 to $500,000", "over $500,000"], { required: true, key: "budget", placeholder: "amount" }), drop("Payment", ["cash", "a loan", "a mix of both"], { required: true, key: "pays", placeholder: "cash or a loan" })],
    ["Your details", fullName(), email("Email")],
  ], "Join the interest list", ["You are on the interest list", "We will write to you when a home matches your wishes."], { say: ["I would like to spend {weeks} a year in {spot}.", "My budget for a share is {budget}, paid with {pays}.", "I'm {name}, and you can reach me at {email}."] }),
];

export const WAVE6_ARCHITECTURE: FormTemplate[] = [
  plan("Kitchen layout questionnaire", "Learn how a household cooks, stores and gathers before drawing a kitchen.", "Good kitchens begin with habits. Please answer for a normal week.", "questionnaire brief", "operations sales", [
    ["Daily habits", slider("Meals cooked at home each week*", 0, 21), slider("People who cook at the same time*", 1, 5), slider("People to seat in the kitchen*", 0, 12), one("What frustrates you most today?*", ["Too little counter space", "Poor storage", "Bad lighting", "People walking through"])],
    ["Appliances and storage", many("Appliances to plan for*", ["Gas cooktop", "Induction cooktop", "Double oven", "Built-in fridge", "Dishwasher", "Coffee machine"]), many("Special storage", ["Pantry", "Recycling", "Pet bowls", "Wine", "Baking supplies"])],
    ["Contact details", files("Photos or a sketch of the kitchen"), me()],
  ], "Send to the designer", ["Your answers have been received", "A designer will prepare two layout ideas and contact you within a week."]),
  plan("Second story addition study", "Study whether a house can carry a second story, and what it could hold.", "We begin with a short study of what your home can support.", "consultation brief", "sales", [
    ["The house", address("Address of the house", { required: true }), num("Year of construction*~"), num("Current floor area (square feet)*~"), one("Foundation*", ["Slab", "Crawl space", "Basement", "Not sure"]), files("Photos or existing drawings")],
    ["The addition", many("Rooms to add*", ["Bedrooms", "Bathroom", "Home office", "Family room", "Separate apartment"]), money("Budget for the project~"), date("Desired completion date~"), one("Will you live there during the work?", ["Yes", "No", "Undecided"]), text("Local height limits or association rules")],
    ["Contact details", me()],
  ], "Request a study", ["Your request has been received", "An architect will reply within two business days with the study fee and a visit date."]),
  plan("Dental office design brief", "Plan a dental office by treatment rooms, sterilization, X-ray and waiting area.", "List the rooms you need today and those you expect to need in five years.", "brief", "sales operations", [
    ["Rooms", table("Number of rooms", ["Treatment rooms", "Hygiene rooms", "Sterilization", "X-ray or scanning", "Consultation", "Staff room"], ["Opening day", "In five years"]), num("Seats in the waiting area*~"), num("Floor area available (square feet)~")],
    ["Equipment and access", many("Equipment to plan for", ["Panoramic X-ray", "3D scanner", "Nitrous oxide", "Central suction", "In-house lab"]), one("Stage of the project*", ["Looking for a space", "Lease signed", "Renovating our office"]), date("Planned opening date*")],
    ["Contact details", text("Practice name*"), me()],
  ], "Send design brief", ["Your brief has been received", "Our healthcare design team will reply within two business days."]),
  plan("Church building program survey", "Collect a congregation's needs for seats, classrooms and building phases.", "Please answer for the church you expect to be in ten years.", "questionnaire survey", "operations", [
    ["Worship and learning", slider("Seats needed for worship*", 50, 2000, { step: 25 }), slider("Classrooms needed*", 0, 30), slider("Parking spaces needed*", 0, 800, { step: 10 })],
    ["Shared spaces and phases", many("Other spaces*", ["Commercial kitchen", "Fellowship hall", "Nursery", "Offices", "Gym", "Chapel"]), one("Building approach*", ["All at once", "Two phases", "Several phases", "Undecided"]), rank("Rank your priorities", ["Worship space", "Children's rooms", "Community use", "Lower running costs"])],
    ["Contact details", text("Name of the church*"), me()],
  ], "Submit survey", ["Your survey has been received", "We will prepare a first space plan for your building committee."], { also: ["faith"] }),
  plan("Lighting design brief", "Set the mood, brightness and controls for each room before a lighting plan.", "Move the sliders to describe how the rooms should feel in the evening.", "brief", "sales", [
    ["Mood", slider("How bright should the main rooms be?*", 1, 10), slider("How warm should the light feel?*", 1, 10), slider("How much daylight do the rooms receive?*", 1, 10), many("Rooms to light*", ["Living room", "Kitchen", "Bedrooms", "Bathrooms", "Stairs and halls", "Garden"])],
    ["Controls and fittings", one("Controls*", ["Wall dimmers", "Smart home app", "Preset scenes", "Simple switches"]), text("Artwork or features to highlight"), files("Floor plan or photos")],
    ["Contact details", me()],
  ], "Send lighting brief", ["Your brief has been received", "A lighting designer will contact you within two business days."]),
  plan("Landscape design intake", "Understand sun, slope, upkeep and use before designing a garden.", "Tell us how you would like to use the garden and how much care suits you.", "intake brief", "sales", [
    ["The site", slider("Hours of direct sun each day*", 0, 14, { unit: "hours" }), slider("How steep is the site?*", 1, 10), slider("Hours of upkeep you enjoy each week*", 0, 15, { unit: "hours" }), files("Photos of the garden")],
    ["Your wishes", many("Uses for the garden*", ["Dining outside", "Play area", "Vegetables", "Quiet seating", "Pool", "Privacy"]), many("Planting style", ["Native", "Mediterranean", "Formal", "Meadow", "Mostly evergreen"]), one("Water supply", ["Irrigation in place", "Hose only", "Low water design wanted"])],
    ["Contact details", address("Address of the garden"), me()],
  ], "Send design intake", ["Your intake has been received", "A landscape architect will contact you to arrange a site walk."]),
  plan("Zoning question request", "Answer zoning questions using the address, planned use, height and setbacks.", "We check the local code and reply in plain language.", "request consultation", "support operations", [
    ["The site", address("Address of the site", { required: true }), text("Parcel number~"), text("Zoning district, if known~", { placeholder: "R-2" }), one("Your role*", ["Owner", "Buyer", "Tenant", "Builder"])],
    ["The question", one("Subject of the question*", ["Change of use", "Height or size", "Distance from the property line", "Accessory building", "Parking"]), long("Planned project*"), num("Planned height (feet)~"), num("Distance to the nearest property line (feet)~"), files("Survey or sketch")],
    ["Contact details", me()],
  ], "Submit zoning question", ["Your question has been received", "We will reply with the relevant code sections within three business days."]),
  plan("As-built measurement booking", "Schedule a team to measure a building and draw its existing plans.", "We measure every room, so please make sure all doors can be opened.", "booking", "operations", [
    ["Times for the visit", times("Times when the building is accessible*", ["Mon", "Tue", "Wed", "Thu", "Fri"], ["8 am to 12 pm", "12 pm to 4 pm"]), date("Drawings needed by*")],
    ["The building", num("Approximate floor area (square feet)*~"), num("Number of floors*~"), one("Existing drawings*", ["Complete set", "Some drawings", "None"]), many("Drawings needed*", ["Floor plans", "Elevations", "Sections", "3D model", "Site plan"]), text("Access instructions", { placeholder: "Alarm code holder, parking, locked rooms" })],
    ["Contact details", address("Address of the building", { required: true }), office()],
  ], "Book measurement", ["Your booking request has been received", "We will confirm the crew and visit time within one business day."]),
  plan("Contractor bid comparison", "Compare contractor bids by price, days and exclusions in one table.", "Enter each bid as submitted so the owner can compare them side by side.", "evaluation report", "operations finance", [
    ["Bids received", rows("Bids", ["Contractor", "Price:number", "Working days:number", "Exclusions", "References checked:choice:Yes;No"], "Add a bid", { required: true, max: 8 })],
    ["Recommendation", text("Project*~"), date("Decision needed by*~"), text("Recommended contractor*"), many("Reasons for the recommendation*", ["Best price", "Shortest schedule", "Most complete bid", "Past experience together", "Strong references"]), long("Points to negotiate"), text("Prepared by*")],
  ], "Submit comparison", ["The comparison has been submitted", "The owner and project architect have received a copy."], { internal: true }),
  plan("Punch list walk-through", "Record every unfinished item by room and trade during the final walk.", "Add one line for each item. Photos can be attached at the end.", "inspection checklist", "operations", [
    ["Items found", rows("Punch list", ["Room", "Item to correct", "Trade:choice:Paint;Electrical;Plumbing;Carpentry;Flooring;Other", "Status:choice:Open;Corrected"], "Add an item", { required: true, max: 20 }), files("Photos of the items")],
    ["The walk", text("Project and address*"), date("Date of the walk*~"), date("Corrections due by*~"), text("People present*"), one("Is the space ready to occupy?*", ["Yes", "Yes, after minor work", "No"])],
  ], "Submit punch list", ["The punch list has been recorded", "Each trade will receive its items with the due date."], { internal: true }),
  plan("Sustainability goals workshop", "Learn a client's energy, water and material priorities before a workshop.", "There are no wrong answers. We will discuss the results together.", "questionnaire", "operations", [
    ["Priorities", slider("How important is low energy use?*", 1, 10), slider("How important is saving water?*", 1, 10), slider("How important are low-carbon materials?*", 1, 10), points("Spread 100 points across these goals", ["Lower running costs", "Healthy indoor air", "Carbon reduction", "Public recognition"])],
    ["Certification", one("Certification you are considering", ["LEED", "Passive House", "Living Building", "WELL", "None"]), one("Extra budget available for sustainability*", ["Up to 2%", "2% to 5%", "Over 5%", "Must cost the same"])],
    ["Contact details", text("Project name*"), office()],
  ], "Send our priorities", ["Your priorities have been received", "We will use them to shape the workshop agenda."]),
  plan("Tiny house design brief", "Brief a tiny house by foundation, sleepers, off-grid needs and budget.", "Small homes need careful planning. Tell us how you will live in yours.", "brief", "sales", [
    ["The house", one("Type of base*", ["On a trailer", "Fixed foundation", "Undecided"]), num("People sleeping there*~", { min: 1, max: 8 }), num("Longest size allowed (feet)~"), many("Spaces you need*", ["Sleeping loft", "Ground floor bed", "Full kitchen", "Work desk", "Laundry", "Covered porch"])],
    ["Living and location", one("Connection to services*", ["Fully connected", "Partly off-grid", "Fully off-grid"]), text("State where it will stand*~"), money("Total budget*~"), yesno("Will you live there all year?*"), long("Items or hobbies that need storage")],
    ["Contact details", me()],
  ], "Send house brief", ["Your brief has been received", "A designer will reply within two business days with first thoughts and a fee."]),
];

export const WAVE6_SOLAR: FormTemplate[] = [
  sun("Roof age and shade photos", "Judge a roof for solar from its age, direction, shade and photos.", "Photos from the street and garden are enough. There is no need to climb.", "qualify intake", "sales", [
    ["Your roof", num("Age of the roof (years)*~"), drop("Roofing material*~", ["Asphalt shingle", "Metal", "Clay or concrete tile", "Flat roof", "Slate or wood"]), many("Direction of the main roof sides", ["South", "East", "West", "North", "Not sure"]), one("Shade between 10 am and 3 pm*", ["None", "A little", "About half", "Mostly shaded"])],
    ["Photos and power", files("Photos of the roof*"), photo("Photo of the electrical panel"), money("Average monthly power bill*"), text("Trees or chimneys that cast shade")],
    ["Contact details", address("Home address", { required: true }), me()],
  ], "Send roof photos", ["Your photos have been received", "A designer will review them and send a first layout within two business days."]),
  sun("Solar battery backup priorities", "Size a home battery by what must stay on and how long outages last.", "Tell us what matters most when the power goes out.", "qualify quote", "sales", [
    ["Outages", slider("Power cuts in the past year*", 0, 30), slider("Longest power cut (hours)*", 0, 96, { unit: "hours" }), slider("Budget for a battery*", 5000, 50000, { step: 1000, format: "money" })],
    ["Your priorities", many("What must stay on?*", ["Refrigerator", "Lights and internet", "Medical equipment", "Well pump", "Heating or cooling", "Car charger"]), one("Do you have solar panels already?*", ["Yes", "No", "Planned"])],
    ["Contact details", address("Home address"), me()],
  ], "Request battery options", ["Your priorities have been received", "We will send two battery options with prices within two business days."]),
  sun("Solar carport inquiry", "Plan a solar carport by parking spaces, power use and ownership.", "Carports can shade cars and lower power bills at the same time.", "quote qualify", "sales", [
    ["The site", slider("Parking spaces to cover*", 10, 1000, { step: 10 }), slider("Average monthly power bill*", 500, 100000, { step: 500, format: "money" }), slider("Clearance needed (feet)", 8, 18), one("Who owns the parking lot?*", ["We do", "Our landlord", "Shared ownership"])],
    ["Options", many("Features to include", ["Car chargers", "Lighting", "Snow protection", "Rainwater collection"]), one("Preferred arrangement*", ["Purchase", "Lease", "Pay only for the power", "Undecided"])],
    ["Contact details", address("Address of the parking lot"), office()],
  ], "Request carport study", ["Your inquiry has been received", "Our commercial team will reply within two business days with a first study."]),
  sun("Community solar sign-up", "Enroll renters and owners in a shared solar project using a power bill.", "Save on your power bill without installing anything at home.", "signup enrollment", "sales marketing", [
    ["Your power account", text("Utility company*~"), text("Name on the power bill*~"), money("Average monthly bill*~"), files("Recent power bill*"), one("Do you rent or own your home?*", ["Rent", "Own"])],
    ["Your share", one("Share of your power from solar*", ["50%", "75%", "100%", "Please advise me"]), one("Do you receive a bill discount program?", ["Yes", "No", "Not sure"]), one("Do you plan to move within a year?*", ["No", "Yes, nearby", "Yes, out of the area"])],
    ["Contact details", address("Service address", { required: true }), me()],
  ], "Reserve my share", ["Your share has been requested", "We will confirm your place and the start date within five business days."]),
  sun("Panel not producing report", "Diagnose a solar fault from the app reading, status light and weather.", "Share what you see and we will check your system remotely first.", "report maintenance", "support operations", [
    ["The fault", one("Color of the inverter light*", ["Green", "Orange", "Red", "Off", "I cannot see it"]), one("What does the app show?*", ["Zero power", "Less power than usual", "An error message", "I do not use the app"]), one("When did the output drop?*", ["Today", "This week", "This month", "Not sure"]), many("Recent events at the house", ["Storm", "Power cut", "Snow", "Internet change", "Roof work"]), photo("Photo of the inverter screen")],
    ["Your system", text("Address or system number*"), callOnly()],
  ], "Report the fault", ["Your report has been received", "We will check the system remotely today and call you if a visit is needed."]),
  sun("Solar loan or lease chooser", "Point homeowners to a solar purchase, loan or lease with five questions.", "Each way of paying suits a different home. See which fits yours.", "product-finder quiz", "marketing sales", [
    ["Your plans", pick("How long do you plan to stay in the home?*", { "Under 5 years": 0, "5 to 10 years": 2, "Over 10 years": 4 }), pick("Do you usually owe income tax each year?*", { "Yes": 4, "A small amount": 2, "No": 0 }), pick("Which matters more to you?*", { "The largest savings over time": 4, "The lowest monthly cost": 1, "No responsibility for repairs": 0 })],
    ["Your budget", pick("How much could you pay up front?*", { "Over $10,000": 5, "$1,000 to $10,000": 3, "Nothing": 0 }), pick("What is your credit score range?*", { "Over 700": 3, "640 to 700": 2, "Under 640": 0 }), money("Average monthly power bill*")],
    ["Contact details", me()],
  ], "See the best fit", ["Your best fit is below", "We will send a side-by-side comparison for your home by email."], { bands: [[15, "Buying may suit you best", "You could keep the full savings and any tax credit."], [7, "A solar loan may suit you", "You would own the system and spread the cost over time."], [0, "A lease may suit you", "Someone else owns and repairs the panels while you pay a set amount each month."]] }),
  sun("Pool and hot tub solar check", "Estimate how many extra panels cover a pool pump and hot tub.", "Pools use more power than most people expect. See how many panels would cover yours.", "calculator estimate", "sales", [
    ["Your pool", pick("Pool pump size*", { "Under 1 horsepower": 0.9, "1 to 1.5 horsepower": 1.4, "2 horsepower or more": 2.1 }, "pump"), slider("Hours the pump runs each day*", 1, 24, { key: "hours", unit: "hours" }), slider("Months the pool is open*", 1, 12, { key: "months", unit: "months" }), pick("Hot tub*", { "None": 0, "Used in summer": 900, "Used all year": 2400 }, "tub"), calc("Extra panels needed", "panels", "round(({pump} * {hours} * {months} * 30 + {tub}) / 560)", "number")],
    ["Your home", one("Do you already have solar?*", ["Yes", "No"]), one("Free roof space*", ["Plenty", "Some", "Very little", "Not sure"]), address("Home address"), me()],
  ], "Request a pool design", ["Your estimate has been received", "A designer will confirm the number of panels within two business days."]),
  sun("Off-grid cabin power plan", "Plan cabin power from appliances, daily hours and days without sun.", "List everything that will use power, even small items.", "intake brief", "sales operations", [
    ["Your appliances", rows("Appliances", ["Appliance", "Watts:number", "Hours a day:number"], "Add an appliance", { required: true, max: 20 }), one("Days without sun to plan for*", ["1 day", "2 to 3 days", "4 or more days"])],
    ["The cabin", text("Nearest town and state*"), one("Use of the cabin*", ["Weekends", "One season", "All year"]), many("Other power available", ["Generator", "Wind", "Stream", "None"]), num("Distance from the panels to the cabin (feet)")],
    ["Contact details", me()],
  ], "Request a power plan", ["Your list has been received", "We will send a panel and battery plan within three business days."]),
  sun("Utility approval documents", "Check that every document for a utility's solar approval is ready.", "The utility reviews complete applications only, so please check each item.", "checklist intake", "operations", [
    ["Documents", matrix("Status of each document*", ["Signed utility application", "One-line electrical drawing", "Site plan", "Photo of the meter", "Equipment data sheets", "Proof of insurance"], ["Ready", "In progress", "Not required"]), files("Documents ready to upload")],
    ["The account", text("Name on the utility account*"), text("Utility company*~"), text("Meter number*~"), address("Address of the system", { required: true })],
    ["Signature", fullName("Account holder"), email("Email"), sign("Account holder's signature")],
  ], "Submit documents", ["Your documents have been received", "We will send the application to the utility and share its reply with you."], { kind: "checklist" }),
  sun("Solar referral reward", "Let customers refer a neighbor and choose their reward.", "Thank you for recommending us. We contact your neighbor only with their permission.", "referral", "marketing sales", [
    ["Your neighbor", text("Neighbor's name*"), phone2("Neighbor's phone or your best number for them"), one("Has your neighbor agreed to be contacted?*", ["Yes", "I will ask first"]), one("What interests them most?*", ["Lower bills", "Backup power", "The environment", "Charging a car"]), one("Do they own their home?*", ["Yes", "No", "Not sure"])],
    ["Your reward", one("Reward you would prefer*", ["Gift card", "Bill credit", "Donation to charity"]), me()],
  ], "Send referral", ["Thank you for your referral", "Your reward will be sent when your neighbor's system is switched on."]),
  sun("Bird and critter guard quote", "Price a guard that keeps birds and animals out from under solar panels.", "Nests under panels can damage wiring. A mesh guard keeps animals out.", "quote calculator", "sales", [
    ["Your system", num("Number of panels*", { min: 4, max: 200, key: "panels" }), pick("Height of the roof*", { "One story": 1, "Two stories": 1.25, "Three stories or steep": 1.6 }, "height"), pick("Nests under the panels today*", { "None": 0, "One or two": 150, "Several": 300 }, "nests"), pick("Panel cleaning at the same visit*", { "No, thank you": 0, "Yes": 6 }, "wash"), calc("Approximate price", "total", "round({panels} * (28 * {height} + {wash}) + {nests})")],
    ["Your details", files("Photos of the panels"), address("Service address"), me()],
  ], "Request guard quote", ["Your quote request has been received", "We will confirm the price and a visit date within one business day."]),
  sun("Home sale solar transfer", "Transfer a solar agreement to a home's buyer before closing day.", "Please send this at least 30 days before closing so nothing delays the sale.", "request", "support operations", [
    ["The agreement", text("Agreement number*~"), one("Type of agreement*", ["Owned outright", "Loan", "Lease", "Power purchase agreement"]), money("Remaining balance, if known~"), address("Address of the home", { required: true })],
    ["The sale", date("Closing date*~"), text("Buyer's full name*~"), email2("Buyer's email*"), text("Title or escrow company"), one("What should happen to the agreement?*", ["Transfer to the buyer", "Pay off at closing", "Please advise me"])],
    ["Contact details", me()],
  ], "Request the transfer", ["Your request has been received", "Our transfer team will contact both parties within two business days."]),
];

export const WAVE6_SECURITY: FormTemplate[] = [
  guard("School security assessment", "Review a school's entrances, visitors, cameras and drills before a site visit.", "Your answers are confidential and are shared only with the assessment team.", "inspection checklist", "operations", [
    ["Current measures", matrix("Measures in place today*", ["Single visitor entrance", "Visitor badges", "Locked outside doors", "Cameras at entrances", "Classroom door locks", "Drills each term", "Emergency alert system"], ["Yes", "Partly", "No"])],
    ["The school", text("Name of the school*"), num("Number of students*~"), num("Number of buildings*~"), date("Date of the last assessment~"), long("Concerns raised by staff or parents")],
    ["Contact details", text("Your role*"), me()],
  ], "Request assessment", ["Your request has been received", "A consultant will call within two business days to plan the site visit."], { also: ["education"] }),
  guard("Construction site guard request", "Plan guard coverage for a building site by hours, value and lighting.", "Tell us about the site and we will propose a guard schedule.", "quote request", "sales operations", [
    ["The site", address("Site address", { required: true }), date("Start of coverage*~"), date("End of coverage~"), one("Hours needed*", ["Nights", "Weekends", "Nights and weekends", "Around the clock"])],
    ["Risks", money("Value of tools and equipment on site~"), one("Lighting at night*", ["Good", "Partial", "None"]), one("Fencing*", ["Fully fenced", "Partly fenced", "Open"]), many("Past incidents", ["Theft", "Vandalism", "Trespassing", "None"]), long("Special instructions for the guard")],
    ["Contact details", office()],
  ], "Request guard coverage", ["Your request has been received", "We will send a schedule and price within one business day."], { also: ["construction"] }),
  guard("Doorbell camera install", "Schedule a video doorbell install with wiring, Wi-Fi and door details.", "Six quick answers help us bring the right parts.", "appointment", "operations", [
    ["Your door", one("Is there a wired doorbell now?*", ["Yes, and it works", "Yes, not working", "No"]), one("Wi-Fi signal at the door*", ["Strong", "Weak", "Not sure"]), one("Wall beside the door*", ["Wood or siding", "Brick or stone", "Stucco", "Metal"]), one("Do you already have the camera?*", ["Yes", "No, please supply one"]), one("Preferred time of day*", ["Morning", "Afternoon", "Evening"])],
    ["Visit details", address("Home address", { required: true }), date("Preferred date"), callOnly()],
  ], "Book installation", ["Your installation has been requested", "We will confirm the visit by text message. It usually takes under an hour."]),
  guard("Fire alarm inspection", "Record a fire alarm inspection, from the panel to every pull station.", "Complete one form for each building.", "inspection checklist", "operations", [
    ["Test results", matrix("Result of each test*", ["Control panel", "Smoke detectors", "Heat detectors", "Pull stations", "Horns and strobes", "Backup batteries", "Signal to monitoring center"], ["Pass", "Fail", "Not installed"]), num("Devices tested*~"), num("Devices that failed*~"), long("Repairs needed")],
    ["Sign-off", address("Building address", { required: true }), date("Inspection date*~"), date("Next inspection due~"), text("Inspector and license number*"), sign("Inspector's signature")],
  ], "Submit inspection", ["The inspection has been recorded", "The building owner will receive a copy of the report."], { internal: true, copy: true }),
  guard("Lost access card report", "Block a lost access card at once and arrange its replacement.", "Please report a lost card right away. We will block it within minutes.", "report request", "support it", [
    ["The card", one("What happened to the card?*", ["Lost", "Stolen", "Damaged", "Left at home"]), one("When was it last used?*", ["Today", "Yesterday", "This week", "Not sure"]), many("Areas the card can open*", ["Main entrance", "Parking", "Office floor", "Server room", "Storage"]), one("Is a replacement needed?*", ["Yes, today", "Yes, this week", "No"])],
    ["Cardholder details", text("Number printed on the badge, if known"), photo("Photo for the new card"), fullName(), email()],
  ], "Block the card", ["Your report has been received", "The card is being blocked now. You will receive an email when the new one is ready."], { internal: true }),
  guard("Guard shift handover", "Pass open issues, keys, visitors and equipment to the next guard.", "Complete this before leaving your post.", "report checklist", "operations", [
    ["Open issues", rows("Issues for the next shift", ["Time", "Location", "What was seen", "Status:choice:Open;Closed"], "Add an issue"), one("Overall shift*", ["Quiet", "Some activity", "Incident reported"])],
    ["Keys and equipment", num("Keys handed over*~"), num("Visitors still on site*~"), many("Equipment handed over*", ["Radio", "Flashlight", "Phone", "Vehicle", "Body camera"]), text("Damaged or missing equipment")],
    ["Handover", text("Post or site*~"), time("Time of handover*~"), text("Guard leaving*~"), text("Guard arriving*~")],
  ], "Complete handover", ["The handover has been recorded", "Both guards and the supervisor can see this report."], { internal: true }),
  guard("Retail theft report", "Report a store theft with items, value, time and available video.", "Please complete this the same day, while the details are clear.", "incident report", "operations", [
    ["The incident", date("Date of the theft*~"), time("Approximate time*~"), text("Store and department*"), long("What happened?*"), one("Was anyone hurt or threatened?*", ["No", "Yes"])],
    ["Items and evidence", long("Items taken*"), money("Estimated value*~"), one("Is there video of the incident?*", ["Yes, saved", "Yes, not saved yet", "No"]), text("Police report number~"), files("Photos or video stills")],
    ["Reporter details", text("Witnesses on duty"), fullName("Reported by"), email()],
  ], "Submit theft report", ["The report has been recorded", "The loss prevention team will review it and secure the video."], { internal: true, also: ["retail"] }),
  guard("Private investigator inquiry", "Open a confidential inquiry with the type of case, goal and known facts.", "Your inquiry is confidential. Please share only what you are comfortable writing.", "consultation intake", "sales operations", [
    ["The case", one("Type of case*", ["Locating a person", "Background research", "Family matter", "Business matter", "Insurance claim"]), long("Goal of the investigation*"), long("Facts you already know"), text("City or region involved*")],
    ["Timing and care", one("Urgency*", ["Within days", "Within a month", "No fixed date"]), one("Is a lawyer or the police involved?*", ["A lawyer", "The police", "Both", "Neither"]), one("Budget range", ["Under $1,000", "$1,000 to $5,000", "Over $5,000", "Please advise me"])],
    ["Contact details", one("Safest way to reach you*", ["Email", "Phone", "Text message"]), call()],
  ], "Send private inquiry", ["Your inquiry has been received", "A licensed investigator will contact you in the way you chose within one business day."]),
  guard("Alarm permit renewal", "Renew a city alarm permit with updated contacts and system type.", "Permits must be renewed every year to avoid false alarm fees.", "request registration", "operations support", [
    ["The permit", text("Permit number*~"), date("Permit expiry date*~"), address("Address of the alarm", { required: true }), one("Type of property*", ["Home", "Business", "School or church"])],
    ["The system", many("Alarm types*", ["Burglary", "Fire", "Panic button", "Medical"]), text("Monitoring company"), num("False alarms in the past year"), rows("People to call if the alarm sounds", ["Name", "Phone:phone", "Has a key:choice:Yes;No"], "Add a person", { required: true, max: 4 })],
    ["Contact details", me()],
  ], "Renew the permit", ["Your renewal has been received", "We will send the fee and your new permit within three business days."], { kind: "classic" }),
  guard("Vacation property watch", "Tell a patrol team about travel dates, vehicles, lights and key holders.", "We will check your home while you are away and call if anything looks wrong.", "request", "operations", [
    ["Your trip", address("Address to watch", { required: true }), range("Dates away*"), one("Visits you would like*", ["Once a day", "Twice a day", "Every other day"]), text("Vehicles left at the property")],
    ["The property", many("Lights and deliveries", ["Lights on a timer", "Mail on hold", "Newspaper stopped", "Garage locked"]), text("People allowed on the property", { placeholder: "Gardener on Tuesdays" }), text("Emergency contact name*~"), phone2("Emergency contact phone*~"), yesno("Is there a pet at home?")],
    ["Contact details", callOnly()],
  ], "Request property watch", ["Your request has been received", "Patrols begin on your departure date. We will call only if we find a concern."]),
  guard("Background check order", "Order background checks by package, with consent and turnaround.", "Choose the checks you need. The person must agree before we begin.", "order", "hr operations", [
    ["Checks", order("Choose the checks*", { "Identity and address history": 15, "National criminal search": 25, "County court search": 20, "Employment history": 30, "Education check": 22, "Driving record": 18 }), one("Turnaround*", ["Standard, 3 to 5 days", "Rush, 1 to 2 days"])],
    ["The person", text("Full name of the person*"), email2("Email of the person*"), one("Purpose of the check*", ["Employment", "Tenancy", "Volunteer role", "Licensing"]), one("Has the person given written consent?*", ["Yes", "Please request it for me"])],
    ["Billing contact", office()],
  ], "Order checks", ["Your order has been received", "We will begin once written consent is on file and email the results to you."]),
  guard("Emergency drill review", "Rate a fire or safety drill by time, exits, headcount and communication.", "Please complete this within a day of the drill.", "evaluation report", "operations", [
    ["Ratings", stars("How clearly was the alarm heard?*"), stars("How orderly was the evacuation?*"), stars("How accurate was the headcount?*"), stars("How well did wardens communicate?*")],
    ["Facts and fixes", num("Minutes to clear the building*~"), num("People who took part*~"), text("Exits that were blocked or slow"), long("Corrections needed before the next drill"), text("Site and reviewer*"), date("Date of the drill*")],
  ], "Submit drill review", ["The drill review has been recorded", "Corrections have been sent to the safety team."], { internal: true }),
];
