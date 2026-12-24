// Wave 6 (docs/specific-forms.md). Making, moving, growing and selling: one form for each very specific job.
import type { FormTemplate } from "../types.ts";
import { address, calc, call, callOnly, company, date, drop, email, files, fullName, jobs, long, many, matrix, me, money, num, office, one, order, phone, phone2, photo, pick, range, rows, sign, slider, smileys, stars, table, terms, text, time, times, url, website, when, yesno } from "./jobKit.ts";

const make = jobs("manufacturing");
const move = jobs("logistics");
const auto = jobs("automotive");
const farm = jobs("agriculture");
const shop = jobs("ecommerce");
const store = jobs("retail");
const internal = true as const;

export const WAVE6_MANUFACTURING: FormTemplate[] = [
  make("Sheet metal quote", "Quote sheet metal parts from a drawing, material, thickness and finish.", "Attach a drawing and we will reply with a price and lead time.", "quote", "sales operations", [
    ["The part", files("Drawing or CAD file*"), drop("Material*~", ["Mild steel", "Stainless 304", "Stainless 316", "Aluminum 5052", "Galvanized steel"]), text("Thickness*~", { placeholder: "2.0 mm" }), one("Finish*", ["Raw", "Powder coated", "Galvanized", "Brushed"]), text("Color or finish code")],
    ["The order", num("Quantity*~"), one("Order type*~", ["One time", "Repeat order"]), date("Parts needed by*"), many("Extra work", ["Welding", "Threaded inserts", "Assembly", "Inspection report"]), text("Tightest tolerance on the drawing")],
    ["Contact details", office()],
  ], "Request a quote", ["Your quote request has been received", "An estimator will reply within one business day."]),
  make("Private label product inquiry", "Qualify a private label project by volume, target cost, packaging and launch.", "Tell us about the product you have in mind, even if details are open.", "quote qualify", "sales product", [
    ["Volume and cost", slider("Units in the first order*", 500, 100000, { step: 500 }), slider("Target cost for each unit*", 1, 100, { format: "money" }), slider("Units you expect each year", 1000, 1000000, { step: 1000 }), text("Product you would like to sell*")],
    ["Product and launch", one("Formula or design*", ["Use yours", "Adapt yours", "We have our own"]), many("Packaging you need*", ["Bottle or jar", "Pouch", "Box", "Label only", "Display case"]), date("Target launch date*"), text("Stores or channels you will sell in")],
    ["Contact details", office()],
  ], "Start my product", ["Your inquiry has been received", "A product manager will contact you within two business days about samples."], { also: ["ecommerce"] }),
  make("First article inspection", "Record measured sizes against limits for the first part off the line.", "Measure every feature on the drawing before production continues.", "inspection report", "operations", [
    ["Measurements", rows("Measured features", ["Feature", "Drawing size", "Measured size", "Result:choice:Pass;Fail"], "Add a feature", { required: true, max: 20 }), one("Overall result*", ["Approved", "Approved with changes", "Rejected"])],
    ["Part and inspector", text("Part number and revision*~"), text("Machine or line*~"), text("Measuring tools used*"), files("Photos or report"), text("Inspector*~"), date("Date of inspection*~")],
  ], "Submit inspection", ["The inspection has been recorded", "Production will be notified of the result."], { internal }),
  make("Packaging design request", "Brief a packaging engineer on size, weight, material, print and quantity.", "Send the measurements of the product, and we will design around it.", "brief quote", "sales product", [
    ["The product", text("Product to pack*"), text("Length, width and height*~", { placeholder: "24 × 16 × 8 cm" }), text("Weight of the product*~", { placeholder: "850 g" }), one("Is the product fragile?*", ["Yes", "Somewhat", "No"]), files("Photo of the product or current box")],
    ["The packaging", drop("Material*~", ["Corrugated cardboard", "Paperboard", "Molded pulp", "Rigid box", "Please advise me"]), one("Printing*~", ["None", "One color", "Full color"]), num("Quantity for each order*~"), date("Samples needed by~"), many("Requirements", ["Recyclable", "Stands on a shelf", "Ships without an outer box", "Tamper evident", "Food safe"])],
    ["Contact details", office()],
  ], "Request a design", ["Your request has been received", "We will send a structural sketch and price within three business days."]),
  make("Tooling repair request", "Report a worn or broken tool with its fault, cycles and deadline.", "Tag the tool and set it aside before sending this form.", "maintenance request", "operations", [
    ["The fault", one("Type of tool*", ["Mold", "Die", "Jig or fixture", "Cutting tool", "Gauge"]), one("Kind of fault*", ["Worn", "Cracked or broken", "Out of tolerance", "Leaking", "Missing part"]), one("Effect on production*", ["Line stopped", "Running slowly", "Running on a spare", "None yet"]), one("Repair needed*", ["Today", "This week", "Before the next run"]), photo("Photo of the fault")],
    ["Tool details", text("Tool number*~"), num("Cycles since the last service~"), text("Reported by*")],
  ], "Request the repair", ["The repair request has been received", "The tool room will confirm a return time today."], { internal, kind: "tap" }),
  make("Production schedule change", "Request a new production date with the reason, impact and approval.", "Please send changes at least two days before the planned run.", "request", "operations", [
    ["The change", text("Order number*~"), text("Part or product*~"), date("Current production date*~"), date("Requested production date*~"), one("Reason for the change*", ["Customer request", "Material delay", "Machine repair", "Staffing", "Quality hold"])],
    ["Impact", long("Orders or customers affected*"), one("Is overtime required?*", ["Yes", "No", "Not sure"]), money("Estimated added cost~"), text("Customer informed by~"), text("Requested by*~"), text("Approver*~")],
  ], "Request the change", ["Your request has been received", "Planning will confirm the new schedule by the end of the day."], { internal }),
  make("Certificate of conformance request", "Request a conformance certificate by order, part, lot and standard.", "Certificates are issued for orders shipped in the past seven years.", "request", "support operations", [
    ["The shipment", text("Your purchase order number*~"), text("Part number and revision*~"), text("Lot or batch number*~"), date("Date shipped~"), num("Quantity shipped~")],
    ["The certificate", many("Documents needed*", ["Certificate of conformance", "Material test report", "Inspection report", "Country of origin", "RoHS or REACH statement"]), text("Standard or specification", { placeholder: "ASTM A240" }), text("Name to appear as recipient*"), one("Delivery*", ["By email", "With the next shipment"])],
    ["Contact details", office()],
  ], "Request certificate", ["Your request has been received", "Documents are usually sent within one business day."]),
  make("Contract packing inquiry", "Qualify a food packing project by recipe type, units and storage.", "Tell us about your product and we will confirm whether our lines suit it.", "quote qualify", "sales", [
    ["The product", text("Food or drink to be packed*"), one("Storage needed*", ["Room temperature", "Chilled", "Frozen"]), many("Allergens in the recipe*", ["Milk", "Eggs", "Nuts", "Wheat", "Soy", "Sesame", "None"]), one("Is the recipe ready for production?*", ["Yes, tested", "Home recipe", "In development"])],
    ["The packing", num("Units for each run*~"), num("Runs each year~"), text("Package type and size*"), many("Certificates you require", ["Organic", "Kosher", "Halal", "Gluten free", "SQF or BRC"]), date("First production date~"), one("Ingredients supplied by~", ["Us", "You"])],
    ["Contact details", office()],
  ], "Request packing quote", ["Your inquiry has been received", "Our production team will reply within two business days."], { also: ["food"] }),
  make("Lockout and tagout check", "Confirm every energy source is locked, tagged and tested before repair.", "Do not begin work until every line is marked and the test start fails.", "checklist inspection", "operations", [
    ["Isolation", matrix("Status of each step*", ["Employees notified", "Machine shut down", "Electrical source locked", "Air and hydraulic pressure released", "Stored energy released", "Tags attached", "Test start attempted"], ["Done", "Not done", "Not applicable"])],
    ["Sign-off", text("Machine or equipment*~"), num("Number of locks applied*~"), text("Reason for the work*"), text("Authorized employee*~"), time("Time locked*~"), sign("Employee's signature")],
  ], "Confirm lockout", ["The lockout has been recorded", "Work may begin. Complete a new form before removing any lock."], { internal, kind: "checklist" }),
  make("Factory tour visitor form", "Register tour visitors with safety rules, shoe needs and a signature.", "Please read the safety rules before your visit.", "waiver registration", "operations", [
    ["Safety rules", terms("Rules for visitors", ["Stay with your guide and inside the marked paths.", "Wear the safety glasses and vest provided.", "Closed shoes are required on the factory floor.", "Photos are allowed only where the guide says so.", "Do not touch machines or products."]), one("Will you bring safety shoes?*", ["Yes", "Please lend me a pair"]), text("Shoe size", { show: when("Will you bring safety shoes?", "is", "Please lend me a pair") })],
    ["Your visit", date("Visit date*~"), text("Person you are visiting*~"), one("Purpose of the visit*", ["Customer tour", "Supplier meeting", "Audit", "School visit"]), text("Medical device or condition to note")],
    ["Signature", fullName("Visitor's name"), company("Company*"), email(), sign("Visitor's signature")],
  ], "Sign visitor form", ["Your visitor form has been received", "Please bring a photo ID. Your badge will be at reception."]),
  make("Supplier corrective action", "Ask a supplier for the cause, fix and proof behind a quality defect.", "Please reply within ten business days. Contain the problem first, then find the cause.", "report request", "operations", [
    ["Actions", rows("Corrective actions", ["Action", "Owner", "Due:date", "Status:choice:Planned;In progress;Complete"], "Add an action", { required: true, max: 10 }), long("Root cause of the defect*")],
    ["The defect", text("Corrective action number*~"), text("Part number*~"), num("Defective units~"), long("Immediate steps taken to contain it*"), files("Proof that the fix works")],
    ["Supplier contact", office()],
  ], "Submit the response", ["Your response has been received", "Our quality team will review it within five business days."]),
  make("Waste and scrap log", "Log scrap by material, weight, reason and action at the end of a shift.", "Weigh each bin before it is emptied.", "tracking report", "operations", [
    ["Scrap this shift", rows("Scrap", ["Material", "Weight (kg):number", "Reason:choice:Setup;Defect;Trim;Damage;Expired", "Action:choice:Recycled;Reworked;Discarded"], "Add a line", { required: true, max: 15 })],
    ["The shift", one("Shift*", ["Morning", "Afternoon", "Night"]), date("Shift date*~"), text("Line or area*~"), long("Ideas to reduce scrap"), text("Shift leader*")],
  ], "Save the scrap log", ["The log has been saved", "The totals will appear in the weekly production report."], { internal }),
];

export const WAVE6_LOGISTICS: FormTemplate[] = [
  move("Pallet storage quote", "Price pallet storage by pallets, weeks, temperature and handling.", "See an approximate total as you answer.", "calculator quote", "sales operations", [
    ["Your storage", num("Number of pallets*", { min: 1, max: 5000, key: "pallets" }), slider("Weeks of storage*", 1, 52, { unit: "weeks", key: "weeks" }), pick("Temperature*", { "Room temperature": 4.5, "Chilled": 9, "Frozen": 12 }, "temp"), pick("Can the pallets be stacked?*", { "Yes": 0.85, "No": 1 }, "stack"), pick("Handling*", { "In and out once": 14, "Weekly movements": 30, "Daily order picking": 75 }, "handle"), calc("Approximate total", "total", "round({pallets} * ({weeks} * {temp} * {stack} + {handle}))")],
    ["Your goods", text("Type of goods*"), date("First delivery to us*"), office()],
  ], "Request storage quote", ["Your estimate has been received", "We will confirm space and price within one business day."]),
  move("Hazardous goods declaration", "Declare hazardous goods with UN number, packing group and a signature.", "The person who signs must be trained to ship dangerous goods.", "terms report", "operations", [
    ["The declaration", terms("By signing, you declare that", ["The contents are fully and accurately described below.", "The goods are classified, packed, marked and labeled correctly.", "The packages are in proper condition for transport.", "You have training that is current for these goods."]), text("Proper shipping name*"), text("UN number*~", { placeholder: "UN 1263" }), drop("Hazard class*~", ["2 Gases", "3 Flammable liquids", "4 Flammable solids", "5 Oxidizers", "6 Toxic", "8 Corrosive", "9 Miscellaneous"]), one("Packing group*", ["I", "II", "III", "Not applicable"])],
    ["The shipment", num("Number of packages*~"), text("Net amount in each package*~", { placeholder: "5 L" }), files("Safety data sheet*"), phone2("24-hour emergency number*")],
    ["Signature", company("Shipping company*"), fullName("Shipper's name"), email(), sign("Shipper's signature"), date("Date signed*")],
  ], "Sign the declaration", ["Your declaration has been received", "Our dangerous goods team will confirm acceptance before pickup."], { copy: true }),
  move("Damaged freight claim", "File a freight damage claim with photos, value and the bill of lading.", "Please keep the goods and all packaging until the claim is closed.", "report return", "support operations", [
    ["The shipment", text("Bill of lading number*~"), date("Delivery date*~"), text("Pickup city~"), text("Delivery city~"), one("Was the damage noted at delivery?*", ["Yes, on the delivery receipt", "No, found later"])],
    ["The damage", one("Type of claim*", ["Damaged", "Missing items", "Total loss"]), long("Describe the damage*"), files("Photos of the goods and packaging*"), money("Value of the damaged goods*~"), files("Purchase invoice")],
    ["Contact details", office()],
  ], "File the claim", ["Your claim has been received", "We will confirm it within five business days and may send an inspector."]),
  move("White glove delivery booking", "Order in-home delivery with stairs, assembly and packaging removal.", "Our team of two places each item in the room you choose.", "booking order", "operations", [
    ["Services", order("Services*", { "Delivery to the room of your choice": 95, "Each flight of stairs": 20, "Assembly, per item": 45, "Removal of packaging": 15, "Removal of an old item": 60 }, "Service total")],
    ["The delivery", text("Items being delivered*"), num("Heaviest item (pounds)~"), num("Floor number*~"), one("Elevator*", ["Yes", "No", "Too small for the item"]), date("Preferred delivery date*~"), one("Delivery window*~", ["8 am to 12 pm", "12 pm to 4 pm", "4 pm to 8 pm"])],
    ["Contact details", address("Delivery address", { required: true }), call()],
  ], "Request white glove delivery", ["Your delivery has been requested", "We will call the day before with a two-hour arrival window."]),
  move("Furniture storage inventory", "List furniture going into storage by room, condition and value.", "Your list is used for insurance, so please include every item.", "intake checklist", "operations", [
    ["Your items", rows("Items to store", ["Room", "Item", "Condition:choice:New;Good;Worn;Damaged", "Value:number"], "Add an item", { required: true, max: 40 }), files("Photos of valuable items")],
    ["Storage", date("Pickup date*~"), text("Expected length of storage*~", { placeholder: "6 months" }), one("Cover for loss or damage*", ["Basic cover", "Full value cover", "I have my own insurance"]), many("Special care", ["Climate control", "Artwork packing", "Piano", "Mattress covers", "None"])],
    ["Contact details", address("Pickup address"), call()],
  ], "Submit inventory", ["Your inventory has been received", "The crew will check it with you on pickup day."], { subs: "moving", also: ["construction"] }),
  move("International move estimate", "Estimate an overseas move by countries, volume, customs, pets and dates.", "Tell us where you are going and what you are taking.", "estimate quote", "sales", [
    ["The route", text("City and country you are leaving*~", { placeholder: "Austin, United States" }), text("City and country you are moving to*~", { placeholder: "Lisbon, Portugal" }), date("Moving date*~"), one("Status in the new country*", ["Citizen", "Visa approved", "Visa in progress"])],
    ["Your household", one("Size of your home*", ["Studio", "1 to 2 bedrooms", "3 or more bedrooms", "A few boxes"]), many("Special items", ["Car", "Piano", "Artwork", "Pets", "Bicycles"]), one("Shipping speed*", ["By sea", "By air", "A mix of both"]), many("Services", ["Packing", "Customs papers", "Storage", "Insurance", "Unpacking"])],
    ["Contact details", me()],
  ], "Request move estimate", ["Your request has been received", "A move coordinator will reply within one business day to arrange a video survey."], { subs: "moving", also: ["construction"] }),
  move("Route change request", "Let drivers or customers request a stop change with a reason and new time.", "Changes made before 5 pm apply to the next day's route.", "request", "operations", [
    ["The change", one("Change needed*", ["Move a stop earlier", "Move a stop later", "Skip a stop", "Add a stop"]), one("Reason for the change*", ["Customer request", "Road closure", "Vehicle problem", "Too many stops", "Access problem"]), one("Applies to*", ["Today", "Tomorrow", "Every week"]), one("Has the customer been told?*", ["Yes", "No", "Not needed"])],
    ["The stop", text("Route and stop number*~"), time("New arrival time~"), text("Driver's name*")],
  ], "Request route change", ["Your request has been received", "Dispatch will confirm the change by text message."], { internal }),
  move("Driver hours log", "Record driving, breaks, rest and notes for each day of the week.", "Complete the log every day before leaving the vehicle.", "tracking report", "operations", [
    ["Hours this week", table("Hours by day", ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"], ["Driving", "Breaks", "Rest"], { required: true }), one("Were you within the legal limits every day?*", ["Yes", "No"]), text("Reason for going over the limit", { show: when("Were you within the legal limits every day?", "is", "No") })],
    ["The driver", text("Vehicle number*~"), num("Miles driven this week*~"), text("Driver's full name*~"), date("Week ending*~"), sign("Driver's signature")],
  ], "Submit my hours", ["Your hours have been recorded", "The fleet manager will contact you if a day needs correcting."], { internal }),
  move("Online store fulfillment quote", "Quote order fulfillment by monthly orders, products, returns and platform.", "Slide to your current numbers. We will also price your busiest month.", "quote qualify", "sales", [
    ["Your store", slider("Orders each month*", 50, 50000, { step: 50 }), slider("Different products*", 1, 2000), slider("Items in an average order*", 1, 20), slider("Orders returned", 0, 50, { unit: "%" })],
    ["Your products", drop("Store platform*", ["Shopify", "WooCommerce", "Amazon", "Etsy", "Another platform"]), many("Product needs", ["Temperature control", "Fragile", "Expiry dates", "Kits or bundles", "Gift wrapping"]), one("Orders ship to*", ["One country", "North America", "Worldwide"]), text("Average size and weight of an order")],
    ["Contact details", website("Store website"), office()],
  ], "Request fulfillment quote", ["Your request has been received", "We will send a price for each order within two business days."], { also: ["ecommerce"] }),
  move("Medical courier pickup", "Request a sample pickup and confirm packing, labels and temperature.", "Please have the package sealed and labeled before the driver arrives.", "checklist request", "operations care", [
    ["Package check", matrix("Status of each step*", ["Sample labeled", "Leakproof bag sealed", "Absorbent pad included", "Cooling packs added", "Paperwork in the outer pocket"], ["Done", "Not yet", "Not applicable"]), one("Temperature needed*", ["Room temperature", "Refrigerated", "Frozen on dry ice"])],
    ["The pickup", one("Contents*", ["Blood", "Tissue", "Swab", "Medicine", "Equipment"]), time("Ready for pickup at*~"), time("Must be delivered by*~"), address("Pickup address", { required: true }), text("Laboratory or clinic receiving it*")],
    ["Contact details", text("Person handing over the package*"), callOnly()],
  ], "Request a courier", ["Your pickup has been requested", "A trained driver will be assigned within 15 minutes. Do not include patient names in messages to the driver."], { also: ["healthcare"] }),
  move("Container booking", "Book an ocean container with ports, size, goods and trade terms.", "We confirm space with the shipping line and reply with a sailing date.", "booking quote", "sales operations", [
    ["The route", text("Port of loading*~", { placeholder: "Shanghai" }), text("Port of discharge*~", { placeholder: "Los Angeles" }), date("Goods ready on*~"), drop("Trade terms*~", ["FOB", "CIF", "EXW", "DDP", "Not sure"])],
    ["The container", drop("Container size*~", ["20 foot", "40 foot", "40 foot high cube", "Shared container"]), num("Number of containers*~"), text("Description of the goods*"), num("Total weight (kg)*~"), text("Customs code~"), many("Additional services", ["Customs clearance", "Truck to the port", "Truck from the port", "Cargo insurance"])],
    ["Contact details", office()],
  ], "Request a booking", ["Your booking request has been received", "We will reply with sailing dates and a rate within one business day."]),
  move("Vehicle shipping quote", "Quote car shipping by vehicle, condition, route and type of transport.", "Prices depend on the route and the season.", "quote", "sales", [
    ["The vehicle", text("Year, make and model of the vehicle*"), one("Does it run and drive?*", ["Yes", "No"]), text("Changes from the factory", { placeholder: "Raised, wide tires" }), one("Transport type*", ["Open", "Enclosed"])],
    ["The route", text("Pickup city and ZIP code*~"), text("Delivery city and ZIP code*~"), date("Earliest pickup date*~"), one("Can a large truck reach both addresses?~", ["Yes", "No", "Not sure"])],
    ["Contact details", me()],
  ], "Request shipping quote", ["Your quote request has been received", "We will reply with a price and pickup window within a few hours."], { also: ["automotive"] }),
];

export const WAVE6_AUTOMOTIVE: FormTemplate[] = [
  auto("Check engine light help", "Help drivers describe a warning light so a mechanic can advise them.", "Tell us what you are seeing and we will advise whether it is safe to drive.", "request callback", "support operations", [
    ["The warning", one("How does the light look?*", ["Steady", "Flashing", "On and off"]), one("How does the car drive?*", ["Normally", "Rough or shaking", "Losing power", "It will not start"]), many("Other warning lights", ["Oil", "Battery", "Temperature", "Brakes", "None"]), one("Is there a new sound or smell?*", ["No", "Knocking", "Squealing", "Burning smell"]), one("Did you refuel just before it came on?", ["Yes", "No"])],
    ["Your car", text("Year, make and model*~", { placeholder: "2019 Honda CR-V" }), num("Mileage*~"), callOnly()],
  ], "Request advice", ["Your request has been received", "A mechanic will call you shortly. If the light is flashing, please stop driving until we speak."]),
  auto("Collision repair estimate", "Estimate collision repairs from photos, insurer details and rental needs.", "Four or more photos in daylight give the most accurate estimate.", "estimate intake", "sales operations", [
    ["The damage", files("Photos of the damage*"), date("Date of the collision*~"), one("Can the car be driven?*~", ["Yes", "No", "Not sure"]), many("Damaged areas*", ["Front", "Rear", "Driver's side", "Passenger's side", "Roof", "Glass"]), yesno("Did the airbags open?")],
    ["Insurance", one("Payment for the repair*", ["My insurance", "The other driver's insurance", "Paying myself"]), text("Insurance company*~", { show: when("Payment for the repair", "not", "Paying myself") }), text("Claim number~", { show: when("Payment for the repair", "not", "Paying myself") }), one("Do you need a rental car?", ["Yes", "No"])],
    ["Contact details", text("Year, make, model and color*"), call()],
  ], "Request repair estimate", ["Your photos have been received", "An estimator will reply within one business day."]),
  auto("Windshield replacement quote", "Quote windshield repair by crack size, position, sensors and insurance.", "Small cracks can often be repaired the same day.", "quote", "sales", [
    ["The glass", one("Glass that is damaged*", ["Windshield", "Side window", "Rear window", "Sunroof"]), one("Size of the damage*", ["Smaller than a coin", "Up to 6 inches", "Longer than 6 inches", "Shattered"]), one("Position of the damage*", ["Driver's view", "Passenger's side", "Edge of the glass"]), many("Features on the windshield", ["Rain sensor", "Lane camera", "Heated glass", "Head-up display", "Not sure"]), one("Place for the work*", ["At your shop", "At my home", "At my workplace"])],
    ["Your car", text("Year, make and model*"), one("Will insurance pay?*", ["Yes", "No", "Not sure"]), me()],
  ], "Request glass quote", ["Your request has been received", "We will reply with a price within one hour during opening times."]),
  auto("Classic car restoration brief", "Brief a restoration shop on a classic car's condition, goal and budget.", "Every restoration begins with a conversation. Tell us about the car and your plans.", "brief quote", "sales", [
    ["Condition", slider("Condition of the body*", 1, 10), slider("Condition of the engine*", 1, 10), slider("Condition of the interior*", 1, 10), slider("Budget for the restoration*", 5000, 250000, { step: 5000, format: "money" })],
    ["The car", text("Year, make and model*", { placeholder: "1967 Ford Mustang" }), one("Goal of the restoration*", ["Original showroom", "Modern upgrades", "Safe weekend driving", "Preserve as it is"]), one("Storage at the moment*", ["Garage", "Covered outside", "In the open"]), many("Parts included", ["Original engine", "Spare parts", "Paper history", "None"]), files("Photos of the car")],
    ["Contact details", me()],
  ], "Send restoration brief", ["Your brief has been received", "Our workshop manager will contact you to arrange an inspection."]),
  auto("Teen first car check", "Match a family with a safe first car by budget, commute and safety needs.", "A few answers show which type of first car would suit your family.", "product-finder quiz", "marketing sales", [
    ["Budget and use", pick("What is your budget?*", { "Under $8,000": 1, "$8,000 to $15,000": 3, "Over $15,000": 4 }), pick("How long is the usual drive?*", { "Under 5 miles": 1, "5 to 20 miles": 2, "Over 20 miles": 4 }), pick("Where will the car be driven most?*", { "Town streets": 1, "A mix": 2, "Highways": 4 })],
    ["Safety", pick("How important are driver assistance features?*", { "Essential": 4, "Good to have": 2, "Not important": 0 }), pick("How much driving experience does your teen have?*", { "Over a year": 1, "A few months": 2, "Just licensed": 3 }), one("Have you asked for an insurance quote?*", ["Yes", "No", "Please help me with one"])],
    ["Contact details", me()],
  ], "Find a first car", ["Your match is below", "We will send three cars in stock that fit your answers."], { bands: [[14, "A newer midsize car or small SUV", "Look for automatic braking and blind spot alerts for longer, faster drives."], [8, "A recent compact car", "Good safety ratings, low fuel costs and fair insurance prices."], [0, "A simple, well-kept used car", "Choose strong crash ratings and a full service history over extra features."]] }),
  auto("Electric car switch check", "Show drivers whether an electric car fits their trips, home and budget.", "Six questions compare your driving with what electric cars do best.", "product-finder quiz", "marketing sales", [
    ["Your driving", pick("How many miles do you drive on a normal day?*", { "Under 40": 4, "40 to 100": 3, "Over 100": 1 }), pick("How often do you drive over 250 miles in a day?*", { "Rarely": 4, "Monthly": 2, "Weekly": 0 }), pick("How cold are your winters?*", { "Mild": 3, "Cold": 2, "Very cold": 1 })],
    ["Charging and budget", pick("Where could you charge?*", { "My own garage or driveway": 5, "At work": 3, "Public chargers only": 1 }), pick("What is your budget for the car?*", { "Over $40,000": 3, "$25,000 to $40,000": 3, "Under $25,000": 1 }), text("Car you drive today*")],
    ["Contact details", me()],
  ], "Check my fit", ["Your result is ready", "We will email a cost comparison with your current car."], { bands: [[14, "An electric car suits you well", "Your trips and charging make the change simple."], [8, "A plug-in hybrid may suit you", "Drive short trips on electricity and keep fuel for long ones."], [0, "A hybrid may suit you for now", "Charging or long trips would make a fully electric car harder today."]] }),
  auto("Car wash membership", "Sign drivers up for a wash plan with plates, vehicles and a start date.", "Wash as often as you like. You may cancel at any time.", "membership order", "sales marketing", [
    ["Your plan", order("Plans and vehicles*", { "Basic wash plan": 20, "Deluxe wash plan": 30, "Ultimate wash plan": 40, "Each additional vehicle": 15, "Interior vacuum": 10 }, "Monthly total")],
    ["Your vehicles", rows("Vehicles on the plan", ["License plate", "Make and model", "Color"], "Add a vehicle", { required: true, max: 5 }), date("Plan start date*")],
    ["Contact details", me()],
  ], "Join the wash club", ["Your membership has been requested", "We will email a payment link. The cameras will recognize your plate once it is active."]),
  auto("Lemon law intake", "Document repeated repairs and days in the shop for a lemon law claim.", "Keep every repair paper. They are the strongest part of your claim.", "eligibility intake", "operations", [
    ["Repair visits", rows("Repairs for the same problem", ["Date in:date", "Date out:date", "Problem", "Fixed:choice:Yes;No"], "Add a repair visit", { required: true, max: 10 }), num("Total days in the shop*~")],
    ["The vehicle", text("Year, make and model*~"), date("Date of purchase or lease*~"), num("Mileage at the first repair~"), one("Bought as*", ["New", "Used, with warranty", "Leased"]), one("Is it safe to drive?*", ["Yes", "No"]), files("Repair orders and purchase papers")],
    ["Contact details", text("State of purchase*"), me()],
  ], "Review my case", ["Your details have been received", "We will compare them with your state's rules and reply within two business days."], { also: ["legal"] }),
  auto("Vehicle recall appointment", "Schedule a recall repair with the VIN, a loan car and suitable times.", "Recall repairs are free of charge. Most take under two hours.", "appointment", "operations support", [
    ["Appointment", times("Times that suit you for the repair*", ["Mon", "Tue", "Wed", "Thu", "Fri"], ["8 am", "10 am", "1 pm", "3 pm"]), one("While we work*", ["I will wait", "I need a loan car", "I need a ride", "I will leave the car"])],
    ["The vehicle", text("Vehicle identification number (VIN)*", { help: "17 characters, on the lower corner of the windshield." }), text("Recall number from the letter~"), num("Current mileage~"), text("Other work to do at the same visit")],
    ["Contact details", call()],
  ], "Request recall repair", ["Your appointment has been requested", "We will confirm the parts are in stock and send the appointment time."]),
  auto("Rideshare vehicle inspection", "Complete a rideshare inspection of brakes, tires, lights and belts.", "Valid for one year once it is signed by the mechanic.", "inspection checklist", "operations", [
    ["Inspection", matrix("Result of each check*", ["Brakes", "Tires and tread", "Headlights and signals", "Seat belts", "Horn", "Mirrors and windows", "Steering"], ["Pass", "Fail"]), one("Overall result*", ["Passed", "Failed"]), text("Repairs needed before approval")],
    ["Vehicle and sign-off", text("Driver's full name*~"), text("License plate*~"), text("Year, make and model*~"), num("Mileage*~"), text("Mechanic's name and license*"), sign("Mechanic's signature")],
  ], "Submit inspection", ["The inspection has been recorded", "The driver will receive a copy to upload to the rideshare company."], { internal, copy: true }),
  auto("Fleet driver daily check", "Check tires, fluids, lights and damage before a fleet vehicle leaves.", "Walk around the vehicle once before you answer.", "checklist inspection", "operations", [
    ["Walk-around", matrix("Condition of each item*", ["Tires", "Lights and signals", "Oil and coolant", "Brakes", "Windshield and wipers", "Safety kit"], ["Good", "Needs attention"]), yesno("Is there new damage?*"), files("Photos of the damage", { show: when("Is there new damage?", "is", true) })],
    ["Trip details", text("Vehicle number*~"), num("Mileage at the start*~"), text("Driver's name*"), one("Is the vehicle safe to drive?*", ["Yes", "No"])],
  ], "Submit daily check", ["Your check has been recorded", "If the vehicle is not safe, please wait for the fleet manager's call."], { internal, also: ["logistics"] }),
  auto("Sell my car for cash", "Value a used car from its VIN, mileage, title, condition and photos.", "We reply with a price the same day, and it stays valid for seven days.", "quote qualify", "sales", [
    ["Your car", text("VIN or license plate*"), num("Mileage today*~"), one("Title*~", ["In my name", "Loan on the car", "Lost title"]), money("Amount still owed", { show: when("Title", "is", "Loan on the car") }), many("Features", ["Leather", "Sunroof", "Navigation", "Four-wheel drive", "Third row"])],
    ["Condition", one("Overall condition*", ["Excellent", "Good", "Fair", "Not running"]), text("Accidents or repairs"), files("Photos of the outside and inside*"), one("When would you like to sell?*", ["This week", "This month", "I am comparing prices"])],
    ["Contact details", me()],
  ], "Request my price", ["Your car's details have been received", "A buyer will send you a price today."]),
];

export const WAVE6_AGRICULTURE: FormTemplate[] = [
  farm("Beef share order", "Take beef share orders with cuts, steak thickness, deposit and pickup.", "Grass-fed and dry-aged. Shares are ready in October.", "order deposit", "sales", [
    ["Your share", order("Choose a share*", { "Quarter, about 100 pounds": 780, "Half, about 200 pounds": 1480, "Whole, about 400 pounds": 2850, "Bones for broth, 10 pounds": 25, "Extra ground beef, 10 pounds": 75 }, "Share total")],
    ["Cutting instructions", one("Steak thickness*~", ["3/4 inch", "1 inch", "1 1/2 inch"]), one("Steaks in each pack*~", ["1", "2", "4"]), one("Roasts*", ["Small", "Large", "Grind them instead"]), one("Pickup*", ["At the farm", "At the butcher", "Delivery nearby"])],
    ["Contact details", call()],
  ], "Reserve my share", ["Your share is reserved", "We will email a link for the deposit and call when the share is ready."], { seasons: [8, 9, 10] }),
  farm("Pumpkin patch school visit", "Plan a school trip to a pumpkin patch with activities, lunch and buses.", "Visits run on weekdays in October. Teachers visit free.", "event-registration booking", "events teachers", [
    ["The class", text("School name*~"), text("Grade*~"), num("Number of children*~"), num("Number of adults*~"), date("Preferred date*~"), time("Arrival time*~")],
    ["The visit", many("Activities*", ["Pick a pumpkin", "Hayride", "Animal barn", "Corn maze", "Seed lesson"]), one("Lunch*", ["We will bring our own", "Boxed lunches, please", "No lunch"]), num("Number of buses~"), text("Allergies or accessibility needs")],
    ["Contact details", fullName("Teacher's name"), email("Email"), phone("Phone*")],
  ], "Request a class visit", ["Your visit has been requested", "We will confirm the date within two business days and send a plan for the day."], { seasons: [8, 9, 10], also: ["education"] }),
  farm("Crop insurance loss notice", "Report crop loss by field, cause and date for an insurance adjuster.", "Please do not destroy the crop before the adjuster has visited.", "report intake", "operations", [
    ["Fields affected", rows("Fields with losses", ["Field name", "Crop", "Acres:number", "Estimated loss (%):number"], "Add a field", { required: true, max: 20 }), many("Cause of the loss*", ["Drought", "Hail", "Flood", "Frost", "Wind", "Pests or disease"])],
    ["Dates and policy", date("Date of the damage*~"), date("Date you noticed it*~"), text("Policy number*~"), one("Plans for the crop*~", ["Harvest", "Leave it", "Replant"]), files("Photos of the fields")],
    ["Contact details", text("Farm name and county*"), call()],
  ], "Report the loss", ["Your notice has been received", "An adjuster will call within three business days."], { also: ["insurance"] }),
  farm("Irrigation fault report", "Report an irrigation fault by zone, pressure, leak and urgency.", "Please close the valve first if water is being lost.", "maintenance report", "operations", [
    ["The fault", one("What have you found?*", ["Broken pipe", "Blocked emitter", "Low pressure", "Pump failure", "Controller error"]), one("Pressure at the zone*", ["Normal", "Low", "None", "Not checked"]), one("Is water being lost?*", ["Yes, a lot", "A little", "No"]), one("How soon must it be fixed?*", ["Today", "Within two days", "This week"]), photo("Photo of the fault")],
    ["Location", text("Field and zone number*"), text("Crop in the zone"), text("Reported by*")],
  ], "Report the fault", ["Your report has been received", "The irrigation team will reply with an arrival time."], { internal, kind: "tap" }),
  farm("Seasonal worker application", "Hire seasonal farm workers with tasks, dates, housing and language.", "Experience helps, but we train everyone.", "job-application", "recruiting", [
    ["Your season", many("Season you can work*", ["Spring planting", "Summer harvest", "Fall harvest", "Winter pruning"]), date("First day you can work*~"), date("Last day you can work*~"), many("Work you have done", ["Picking", "Pruning", "Packing", "Tractor driving", "Animal care", "None yet"]), one("Can you lift 50 pounds?*", ["Yes", "No"])],
    ["Practical details", one("Housing*", ["I need housing", "I live nearby"]), many("Languages you speak*", ["English", "Spanish", "Creole", "Other"]), one("Documents to work*", ["Citizen or resident", "Visa approved", "I need a visa"]), one("Transport*", ["I have a car", "I need a ride"])],
    ["Contact details", callOnly(), email("Email", { required: false })],
  ], "Apply for the season", ["Your application has been received", "We will call you within one week."]),
  farm("Grain delivery ticket", "Record grain loads by truck, moisture, weight, bin and grade.", "Complete one ticket for each delivery day.", "tracking report", "operations", [
    ["Loads", rows("Loads delivered", ["Truck", "Weight (bushels):number", "Moisture (%):number", "Bin", "Grade:choice:1;2;3;Sample"], "Add a load", { required: true, max: 20 })],
    ["The delivery", one("Grain*", ["Corn", "Soybeans", "Wheat", "Oats", "Barley"]), date("Delivery day*~"), text("Farm or account*~"), one("After delivery*", ["Sell today", "Store", "Apply to contract"]), text("Contract number~"), text("Received by*~")],
  ], "Save the ticket", ["The ticket has been saved", "The account's balance will be updated today."], { internal }),
  farm("Wedding at the farm inquiry", "Plan a farm wedding by guests, tent, power and a plan for rain.", "The farm hosts one wedding each weekend from May to October.", "wedding reservation", "events sales", [
    ["Your day", slider("Expected number of guests*", 20, 300, { step: 5 }), slider("Budget for the venue*", 1000, 30000, { step: 500, format: "money" }), slider("Hours on site*", 4, 16, { unit: "hours" }), date("Preferred wedding date*")],
    ["The setting", one("Ceremony place*", ["Orchard", "Barn", "Open field", "Elsewhere"]), one("Plan for rain*", ["Move into the barn", "Rent a tent", "Please advise us"]), many("Needs on the day", ["Power for a band", "Kitchen for caterers", "Guest parking", "Camping", "Wheelchair paths"])],
    ["Contact details", text("Names of the couple*"), me()],
  ], "Check our date", ["Your inquiry has been received", "We will confirm whether the date is free within one business day."], { also: ["events"] }),
  farm("Tractor service booking", "Book field service for a tractor with hours, fault and location.", "A technician can come to the field during planting and harvest.", "appointment maintenance", "operations", [
    ["The tractor", text("Make and model*~", { placeholder: "John Deere 6120M" }), num("Engine hours*~"), text("Serial number~"), one("Service needed*", ["Regular service", "Repair", "Inspection before the season"]), long("Describe the fault or work needed*")],
    ["The visit", one("Can the tractor be moved?*", ["Yes", "No"]), text("Field or yard location*", { placeholder: "Two miles north on County Road 8" }), date("Preferred service date*~"), one("Urgency*~", ["Work has stopped", "This week", "No hurry"]), photo("Photo of the fault or error code")],
    ["Contact details", text("Farm name*"), call()],
  ], "Book tractor service", ["Your booking has been received", "We will call within two hours during the season."]),
  farm("Horse riding lesson waiver", "Collect experience, helmet size and a signed waiver before a riding lesson.", "Please read the safety rules. A parent signs for riders under 18.", "waiver", "operations teachers", [
    ["Safety rules", terms("Rules for riders", ["Horses can move without warning, and falls can cause injury.", "A helmet is worn at all times near the horses.", "Long pants and closed shoes with a heel are required.", "Riders follow the instructor's directions.", "Riders tell us about any condition that affects balance."]), one("Riding experience*", ["None", "Fewer than 10 lessons", "Regular rider"])],
    ["The rider", text("Rider's full name*~"), date("Rider's date of birth*~"), one("Weight range*", ["Under 100 pounds", "100 to 160 pounds", "160 to 220 pounds", "Over 220 pounds"]), one("Helmet*", ["I have my own", "Please lend me one"]), text("Help the instructor should arrange")],
    ["Signature", text("Emergency contact and phone*"), fullName("Signer's name"), email("Email"), sign("Rider's or parent's signature")],
  ], "Sign the waiver", ["Your signed waiver has been received", "Please arrive 20 minutes early to meet your horse."], { copy: true, also: ["sports"] }),
  farm("Organic input approval", "Request approval for a product before using it on certified organic fields.", "Please wait for written approval before you apply anything.", "request", "operations", [
    ["The product", text("Product name*~"), text("Manufacturer*~"), drop("Type of input*", ["Fertilizer", "Pest control", "Weed control", "Seed", "Soil amendment", "Cleaning product"]), files("Product label*"), one("Is it listed by an organic review body?*", ["Yes", "No", "Not sure"])],
    ["Planned use", text("Fields where it will be used*"), text("Crop*~"), date("Planned application date*~"), text("Rate for each acre~"), long("Reason for choosing this product*"), text("Methods you tried first")],
    ["Contact details", text("Certificate number*"), me()],
  ], "Request input approval", ["Your request has been received", "A reviewer will reply within five business days."]),
  farm("Flower farm bouquet subscription", "Sell weekly bouquets by size, number of weeks, delivery and vase.", "Cut the same morning, from June to September.", "subscription order", "sales marketing", [
    ["Your bouquets", order("Subscription*", { "Small bouquet, 4 weeks": 72, "Medium bouquet, 4 weeks": 100, "Large bouquet, 4 weeks": 140, "Glass vase": 18, "Home delivery, 4 weeks": 24 }, "Subscription total")],
    ["Delivery and taste", one("Delivery day*", ["Wednesday", "Friday", "I will collect at the farm"]), date("First week*"), many("Colors you enjoy", ["Whites", "Pinks", "Bright mix", "Purples", "Autumn tones"]), text("Flowers to avoid", { placeholder: "Lilies, because of a cat" }), text("Message, if this is a gift")],
    ["Contact details", address("Delivery address"), me()],
  ], "Start my subscription", ["Your subscription has been requested", "We will email a payment link and confirm your first bouquet."], { seasons: [4, 5, 6] }),
  farm("Goat or chicken purchase", "Sell goats and chickens with breed, housing and pickup details.", "We sell only to homes with safe shelter. Goats are sold in pairs or more.", "order", "sales operations", [
    ["Your animals", order("Animals*", { "Laying hen": 28, "Rooster": 15, "Chick": 5, "Nigerian Dwarf goat, doe": 325, "Goat, neutered male": 150 }, "Animal total")],
    ["Their new home", one("Shelter*", ["Ready now", "Being built", "I need advice"]), one("Experience with these animals*", ["None yet", "Some", "Many years"]), num("Fenced area (square feet)~"), date("Pickup date*~"), many("Records you would like", ["Vaccination record", "Breeding papers", "Feeding guide"])],
    ["Contact details", text("Town and county*"), call()],
  ], "Reserve my animals", ["Your reservation has been received", "We will call to confirm the animals and pickup time. Please bring a crate."]),
];

export const WAVE6_ECOMMERCE: FormTemplate[] = [
  shop("Bra fit finder", "Guide shoppers to a better bra fit from size, fit issues and style.", "Seven short questions, answered in private. No measuring tape is required.", "product-finder quiz", "marketing", [
    ["Your current fit", text("Size you wear most often*", { placeholder: "34C" }), pick("How does the band feel?*", { "Rides up": 0, "Just right": 3, "Too tight": 1 }), pick("How do the cups fit?*", { "Spilling over": 0, "Smooth": 3, "Gaps at the top": 1 }), pick("How do the straps behave?*", { "Slip down": 1, "Stay in place": 3, "Dig in": 0 })],
    ["Comfort and style", pick("How do you feel at the end of the day?*", { "Comfortable": 3, "Ready to take it off": 1, "Sore": 0 }), many("Styles you like", ["Everyday T-shirt bra", "No underwire", "Sports", "Lace", "Strapless"]), one("Fabric you prefer", ["Cotton", "Smooth microfiber", "Lace", "No preference"])],
    ["Your results", email("Email")],
  ], "Find my fit", ["Your fit result is below", "We will email styles in the sizes most likely to suit you."], { bands: [[10, "Your size looks right", "Keep your size and explore new styles."], [5, "A sister size may fit better", "Try one band size down and one cup size up, or the reverse."], [0, "A new size is likely", "Book a free video fitting, and we will find it with you."]] }),
  shop("Furniture delivery details", "Confirm stairs, doors, removal and time slot before furniture is delivered.", "Please measure doors and turns first. It prevents a second trip.", "request", "operations support", [
    ["Access to your home", text("Order number*~"), num("Floor number for the delivery*~"), one("Way up*", ["Ground floor", "Elevator", "Stairs, straight", "Stairs with turns"]), num("Narrowest door (inches)*~"), text("Parking or gate instructions")],
    ["The delivery", one("Service*", ["To the door", "To the room", "To the room, with assembly"]), one("Old furniture*", ["Nothing to remove", "Please take one item", "Please take several items"]), range("Dates you are free*"), one("Time slot*", ["Morning", "Afternoon", "Evening"])],
    ["Contact details", callOnly()],
  ], "Confirm delivery details", ["Your details have been received", "We will send your delivery window by text message the day before."]),
  shop("Marketplace seller application", "Review new sellers by category, stock, shipping time and tax details.", "We welcome independent makers and established brands.", "application vendor", "operations sales", [
    ["Your store", text("Store or brand name*~"), url("Website or shop link*~"), many("Categories you sell*", ["Home", "Clothing", "Jewelry", "Beauty", "Food", "Children"]), num("Products ready to list*~"), money("Average product price~"), files("Product photos*")],
    ["Shipping and tax", one("Time to ship an order*", ["Same day", "1 to 2 days", "3 to 5 days", "Made to order"]), text("Country you ship from*~"), one("Business type*~", ["Individual", "Registered company"]), one("Return policy*", ["30 days", "14 days", "No returns"]), one("Do you make the products?*", ["Yes", "Some of them", "No, we resell"])],
    ["Contact details", me()],
  ], "Apply to sell", ["Your application has been received", "Our team will review your shop within five business days."]),
  shop("Gift message and wrapping", "Add wrapping, a card and a hidden price to a gift order.", "Add a personal touch to an order you have already placed.", "order", "support", [
    ["Your gift", order("Gift options*", { "Classic wrapping": 6, "Fabric wrap": 12, "Keepsake box": 15, "Handwritten card": 4, "Dried flowers": 5 }, "Gift total")],
    ["The card", text("Order number*"), text("Recipient's name*~"), text("Signed from*~"), long("Message for the card", { help: "Up to 200 characters fit on the card." }), one("Would you like us to hide the price?", ["Yes", "No"]), date("Open or deliver on")],
    ["Contact details", email("Email")],
  ], "Add gift options", ["Your gift options have been received", "We will email a payment link and wrap the order before it ships."]),
  shop("Price match request", "Review a competitor's lower price with the item, link and order number.", "We match identical items sold and shipped by an approved store.", "request", "support", [
    ["The item", text("Item name or product code*"), text("Size and color~"), text("Our order number, if already bought~"), money("Our price*~"), money("Lower price you found*~")],
    ["The other store", text("Store name*"), url("Link to the item*"), files("Screenshot showing the price and date*"), one("Is it in stock there?*", ["Yes", "No", "Not sure"]), one("Is the lower price for members only?", ["No", "Yes"])],
    ["Contact details", me()],
  ], "Request a price match", ["Your request has been received", "We will reply within one business day."]),
  shop("Skin care routine builder", "Suggest a skin care routine from concerns, products, budget and allergies.", "Your answers build a simple morning and evening routine.", "product-finder quiz", "marketing", [
    ["Your skin", pick("How does your skin feel by midday?*", { "Tight and dry": 1, "Comfortable": 2, "Oily in places": 3, "Oily all over": 4 }), pick("How easily does your skin react?*", { "Very easily": 0, "Sometimes": 1, "Rarely": 3 }), pick("How often do you have spots?*", { "Rarely": 1, "Now and then": 2, "Often": 4 }), many("Main concerns*", ["Dryness", "Dark spots", "Fine lines", "Redness", "Large pores"])],
    ["Your routine", many("Products you use now", ["Cleanser", "Moisturizer", "Sunscreen", "Vitamin C", "Retinol", "None"]), text("Ingredients to avoid"), one("Monthly budget*", ["Under $30", "$30 to $60", "Over $60"])],
    ["Your results", email("Email")],
  ], "Build my routine", ["Your routine is ready", "We will email your routine with the order of each step."], { also: ["beauty"], bands: [[8, "A balancing routine", "Light gel cleanser, a gentle acid twice a week and oil-free moisture."], [4, "A steady daily routine", "Cream cleanser, vitamin C in the morning and a medium moisturizer."], [0, "A calming routine", "Fragrance-free cleanser, a rich moisturizer and mineral sunscreen."]] }),
  shop("Warranty registration", "Register a product's warranty with serial number, store and receipt.", "Register within 30 days of purchase to activate the full warranty.", "registration", "support", [
    ["Your product", text("Product name or model*~"), text("Serial number*~", { help: "Printed on the label under the product." }), date("Purchase date*~"), text("Store where you bought it*~"), files("Receipt")],
    ["Its use", one("Used at*", ["Home", "Work", "Both"]), one("Was it a gift?", ["Yes", "No"]), one("What made you choose this product?", ["Reviews", "Price", "Design", "A recommendation"]), yesno("Would you like recall and safety notices?*")],
    ["Contact details", me()],
  ], "Register my product", ["Your product is registered", "Your warranty certificate will arrive by email."]),
  shop("Bulk T-shirt order", "Take bulk shirt orders by size, color, artwork and deadline.", "The minimum is 24 shirts. We send a proof before printing.", "order quote", "sales", [
    ["Shirts", order("Shirts by size*", { "Small": 11, "Medium": 11, "Large": 11, "Extra large": 12, "2XL": 14, "Youth sizes": 9 }, "Shirts before printing")],
    ["The print", text("Shirt color*~", { placeholder: "Forest green" }), one("Ink colors*~", ["1", "2", "3 or more", "Full color photo"]), one("Print position*", ["Front", "Back", "Front and back"]), files("Artwork*"), date("Date you need them*")],
    ["Contact details", text("Team, school or company~"), me()],
  ], "Request a proof", ["Your order request has been received", "We will send a proof and final price within one business day."]),
  shop("Pre-order interest", "Measure interest in a new product by color, size and price.", "Help us decide how many to make. There is nothing to pay today.", "waitlist market-research", "marketing product", [
    ["Your choice", one("Color you would choose*", ["Sand", "Forest", "Midnight", "Clay"]), one("Size you would choose*", ["Small", "Medium", "Large", "One of each"]), one("How does a price of $68 seem?*", ["A good price", "Fair", "Too high"]), one("How likely are you to buy at launch?*", ["Very likely", "Maybe", "I am curious"]), many("Reasons you are interested", ["Design", "Materials", "Made locally", "A gift"])],
    ["Launch alert", fullName("First and last name", { required: false }), email("Email")],
  ], "Join the launch list", ["You are on the launch list", "You will hear from us 24 hours before everyone else."]),
  shop("Missing item in order", "Resolve a missing item with a photo and a choice of resend or refund.", "We are sorry something was missing. This takes about a minute.", "return request", "support", [
    ["The order", one("What was missing?*", ["One item", "Several items", "The whole package"]), one("Condition of the box*", ["Sealed", "Open or damaged", "No box arrived"]), one("Did you receive more than one package?*", ["Yes", "No", "Not sure"]), one("What would you prefer?*", ["Send the item again", "Refund to my card", "Store credit"]), photo("Photo of the box and packing slip")],
    ["Order details", text("Order number*"), text("Missing item or items*"), email("Email")],
  ], "Report the missing item", ["Your report has been received", "We will reply within one business day with your replacement or refund."], { kind: "tap" }),
  shop("Subscription box taste profile", "Tailor a subscription box by likes, allergies and level of surprise.", "Move the sliders to shape your first box. You can change them at any time.", "questionnaire subscription", "marketing product", [
    ["Your taste", slider("How much surprise would you like?*", 1, 10), slider("How much do you enjoy bold flavors?*", 1, 10), slider("How sweet should the box be?*", 1, 10), many("Foods you love*", ["Chocolate", "Cheese", "Coffee", "Spices", "Crackers", "Fruit"])],
    ["Limits", many("Allergies or diets*", ["Nuts", "Milk", "Gluten", "Vegan", "Halal", "None"]), text("Foods you never want to receive"), one("How often would you like a box?*", ["Monthly", "Every two months", "Every season"])],
    ["Your details", me()],
  ], "Save my taste profile", ["Your taste profile is saved", "We will use it to choose the items in your first box."], { also: ["food"] }),
  shop("Unboxing feedback", "Learn how packaging, first impression and fit felt on opening day.", "Tell us how it felt to open your order.", "feedback csat", "marketing success", [
    ["Opening the box", smileys("How did you feel when you opened the box?*"), stars("How would you rate the packaging?*"), stars("How closely does the product match the photos?*"), stars("How well does it fit or suit you?*")],
    ["Share more", one("Amount of packaging*", ["Too much", "About right", "Too little"]), photo("Photo of your order at home"), yesno("May we share your photo?"), text("One thing we could improve"), email("Email", { required: false })],
  ], "Share my unboxing", ["Thank you for sharing", "Your comments go directly to our packing team."]),
];

export const WAVE6_RETAIL: FormTemplate[] = [
  store("Wedding registry appointment", "Schedule a registry visit with the couple, date, styles and guest count.", "Congratulations. A consultant will walk the store with you for about 90 minutes.", "wedding appointment", "sales", [
    ["Your visit", times("Times you could visit the store*", ["Tue", "Wed", "Thu", "Sat", "Sun"], ["11 am", "2 pm", "5 pm"]), one("Who will come?*", ["Both of us", "One of us", "Us and family"])],
    ["The wedding", date("Wedding date*~"), num("Number of guests*~"), many("Styles you both like*", ["Modern", "Classic", "Rustic", "Colorful", "Minimal"]), many("Rooms to begin with", ["Kitchen", "Dining", "Bedroom", "Bathroom", "Garden"])],
    ["Contact details", text("Names of the couple*"), me()],
  ], "Request registry visit", ["Your visit has been requested", "We will confirm your consultant and time within one business day."]),
  store("Mattress trial return", "Process a mattress trial return with nights slept, reason and exchange choice.", "Your trial lasts 100 nights. We are happy to help you find a better match.", "return", "support", [
    ["Your mattress", one("How many nights have you slept on it?*", ["Under 30", "30 to 60", "61 to 100", "Over 100"]), one("Main reason for the return*", ["Too soft", "Too firm", "Too warm", "Back or neck pain", "Partner disagrees"]), one("Condition of the mattress*", ["Clean", "Small mark", "Stained or damaged"]), one("What would you prefer?*", ["Exchange for a softer one", "Exchange for a firmer one", "Refund"])],
    ["Pickup details", text("Order number*"), date("Preferred pickup date"), address("Pickup address"), me()],
  ], "Request the return", ["Your return has been requested", "We will call within one business day to arrange pickup."], { kind: "tap" }),
  store("Prom dress fitting", "Reserve a prom dress fitting and record the school to avoid matches.", "We note the school and dress, so no two guests arrive in the same one.", "appointment", "sales", [
    ["The event", text("School*~"), date("Prom date*~"), money("Budget for the dress*~"), one("Do you expect to need alterations?", ["Yes", "No", "Not sure"])],
    ["The dress", text("Usual dress size*~"), text("Height~"), many("Colors you like*", ["Black", "Red", "Blue", "Green", "Pink", "Gold or silver"]), many("Styles to try", ["Long", "Short", "Two-piece", "Ball gown", "Fitted"]), files("Photos of dresses you like")],
    ["Contact details", text("Parent's name, if under 18"), date("Preferred fitting date*"), call()],
  ], "Reserve a fitting", ["Your fitting has been requested", "We will text you to confirm the time and prepare dresses for you to try."], { seasons: [1, 2, 3, 4] }),
  store("Eyeglass frame reservation", "Hold frames to try in store, with lens type and insurance details.", "We hold frames for five days, free of charge.", "reservation order", "sales care", [
    ["Your frames", order("Frames to hold*", { "Classic acetate frame": 120, "Light metal frame": 150, "Rimless frame": 190, "Children's frame": 85, "Blue light coating": 40, "Sunglass tint": 60 }, "Total before insurance")],
    ["Lenses and insurance", one("Lenses*", ["Single vision", "Progressive", "Reading", "Sunglasses", "Not sure"]), one("Would you like an eye exam during your visit?*", ["Yes", "No, I will bring my prescription"]), one("Vision insurance*", ["VSP", "EyeMed", "Another plan", "None"]), date("Date you plan to visit*")],
    ["Contact details", call()],
  ], "Reserve my frames", ["Your frames are on hold", "We will text you when they are ready to try."]),
  store("Bike service drop-off", "Check in a bike with faults, service level and a limit for parts.", "Please remove lights and bags before you leave the bike with us.", "checklist maintenance", "operations", [
    ["Condition", matrix("How is each part working?*", ["Brakes", "Gears", "Wheels", "Tires", "Chain", "Steering"], ["Good", "Needs attention", "Not sure"]), one("Service level*", ["Basic tune-up", "Full service", "Repair only"])],
    ["The bike", text("Brand, model and color*"), text("Main problem to fix"), money("Spend on parts without calling me, up to*~"), date("Bike needed by~"), one("Is it an electric bike?*", ["Yes", "No"])],
    ["Contact details", call()],
  ], "Check in my bike", ["Your bike is checked in", "We will text you when it is ready, or before going over your limit."]),
  store("Phone repair intake", "Check in a phone with its model, fault, backup and passcode choice.", "Leave your phone with us today and collect it when it is ready.", "intake maintenance", "operations support", [
    ["The phone", one("What needs repair?*", ["Screen", "Battery", "Charging port", "Camera", "Water damage"]), one("Does it turn on?*", ["Yes", "Sometimes", "No"]), one("Is your data backed up?*", ["Yes", "No", "Please help me"]), one("Testing after repair*", ["I will unlock it at pickup", "I will share a passcode in store", "Test without unlocking"]), one("Parts*", ["Original parts", "Quality copies", "The cheapest option"])],
    ["Your details", text("Phone make and model*"), callOnly()],
  ], "Check in my phone", ["Your phone is checked in", "We will contact you with a price before starting any work."], { kind: "tap" }),
  store("Consignment item intake", "Log consignment items by brand, condition, price and seller's share.", "Items must be clean and ready to sell.", "intake", "operations sales", [
    ["Items", rows("Items to sell", ["Item", "Brand", "Condition:choice:New;Like new;Good;Worn", "Hoped-for price:number"], "Add an item", { required: true, max: 25 }), files("Photos of the items")],
    ["Terms", one("Your share of the sale*", ["50% in cash", "60% in store credit"]), one("Items unsold after 60 days*", ["I will collect them", "Donate them", "Lower the price"]), date("Preferred drop-off date*")],
    ["Contact details", me()],
  ], "Submit my items", ["Your items have been received", "We will confirm which we can accept within two business days."]),
  store("Wine club sign-up", "Match wine club members by taste, bottles, frequency and price.", "Members must be of legal drinking age. An adult must sign for each delivery.", "membership subscription", "sales marketing", [
    ["Your taste", slider("How dry do you like your wine?*", 1, 10), slider("How full-bodied should it be?*", 1, 10), slider("Bottles in each delivery*", 2, 12), slider("Price for each bottle*", 12, 100, { format: "money" })],
    ["Your membership", many("Wines you enjoy*", ["Red", "White", "Rosé", "Sparkling", "Dessert"]), one("How often would you like wine?*", ["Monthly", "Every two months", "Every season"]), one("Are you of legal drinking age?*", ["Yes", "No"])],
    ["Contact details", address("Delivery address"), me()],
  ], "Join the wine club", ["Welcome to the wine club", "We will email your first selection for approval before it ships."], { also: ["food"] }),
  store("Toy wish list", "Help gift buyers find a toy by age, interests, budget and occasion.", "Finish the sentences and our toy experts will suggest three gifts.", "product-finder lead-generation", "sales", [
    ["The child", text("Child's age", { required: true, key: "age", placeholder: "6 years old" }), text("Interests", { required: true, key: "likes", placeholder: "space and drawing" }), text("Toys they have already", { key: "has", placeholder: "plenty of building blocks" }), drop("Occasion", ["a birthday", "a holiday", "a reward", "no special reason"], { required: true, key: "why", placeholder: "the occasion" }), drop("Budget", ["under $20", "$20 to $50", "$50 to $100", "over $100"], { required: true, key: "budget", placeholder: "amount" })],
    ["Your details", fullName(), email("Email")],
  ], "Suggest three gifts", ["Your wish list has been received", "Three gift ideas will arrive by email today."], { say: ["I'm looking for a gift for a child who is {age} and loves {likes}.", "They already have {has}.", "It is for {why}, and I would like to spend {budget}.", "I'm {name}. Please send ideas to {email}."] }),
  store("Tailoring and alteration ticket", "Record alterations by garment, change, pinning, due date and price.", "Please bring the shoes you will wear with the garment.", "order", "operations", [
    ["The work", order("Alterations*", { "Hem trousers": 18, "Hem a dress": 35, "Take in the waist": 25, "Shorten sleeves": 30, "Replace a zipper": 28, "Rush service": 20 }, "Ticket total")],
    ["The garment", text("Garment and color*"), one("Has it been pinned in the fitting room?*", ["Yes", "No, use my measurements"]), text("Measurements or notes"), date("Garment needed by*"), one("Leftover fabric", ["Return it to me", "Discard it"])],
    ["Contact details", callOnly()],
  ], "Create my ticket", ["Your ticket has been created", "We will text you when the garment is ready to try on."]),
  store("Plant care help", "Diagnose a struggling plant from its light, watering and a photo.", "Send a photo in daylight and a few details about its place.", "request", "support", [
    ["The plant", photo("Photo of the whole plant*"), one("What do you see?*", ["Yellow leaves", "Brown tips", "Drooping", "Spots", "Insects"]), one("Light where it stands*", ["Direct sun", "Bright, no direct sun", "Low light"]), one("How often do you water it?*", ["Daily", "Weekly", "Every two weeks", "When I remember"]), one("Has it been repotted in the past year?*", ["Yes", "No", "It is new"])],
    ["Your details", text("Name of the plant, if known"), one("Pets or children at home", ["Yes", "No"]), email("Email")],
  ], "Request plant advice", ["Your photo has been received", "A plant expert will reply within one business day."]),
  store("Mystery shopper report", "Rate a store visit on greeting, queue, cleanliness and checkout.", "Complete your report within two hours of leaving the store.", "evaluation report", "operations marketing", [
    ["The visit", stars("How warm was the greeting?*"), stars("How clean was the store?*"), stars("How helpful was the employee's advice?*"), stars("How smooth was the checkout?*")],
    ["Details", num("Minutes spent in the queue*~"), money("Amount spent~"), one("Was an extra item suggested?*", ["Yes", "No"]), long("Describe the best and worst moment*"), text("Store location*~"), date("Date and day of the visit*~"), photo("Photo of the receipt"), text("Shopper number*")],
  ], "Submit shopper report", ["Your report has been received", "Payment follows within ten days of approval."], { internal }),
];
