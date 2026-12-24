// Wave 1, operations: checklists, inspections, logs, incidents, time off, IT and purchase requests, expenses,
// maintenance and returns. Most are filled in by staff, so they're internal.
import { address, agree, company, date, drop, email, file, files, fullName, long, many, matrix, money, num, one, phone, range, sign, text, time, tpl, url, when, yesno, table, rows } from "./build.ts";
import { calc } from "./calcKit.ts";

const DEPARTMENT = ["Operations", "Sales", "Marketing", "Finance", "HR", "IT", "Customer support", "Other"];
const PASS_FAIL = ["Pass", "Fail"];

export const WAVE1_OPS = [
  // HR
  tpl("hr.leave-of-absence", "hr", "Leave of absence request", ["request"], "Let employees request extended leave with dates, type of leave and a coverage plan.", {
    internal: true,
    phi: true,
    cats: "time-off request",
    teams: "hr",
    added: "2026-11-03",
    fields: [
      one("Type of leave", ["Medical", "Family care", "Parental", "Military", "Education", "Personal"], { required: true }),
      date("First day of leave", { required: true, half: true }),
      date("Expected return date", { required: true, half: true }),
      one("Is this leave paid or unpaid?", ["Paid", "Unpaid", "Not sure"], { key: "paid_or_unpaid" }),
      file("Doctor's note", { show: when("Type of leave", "is", "Medical") }),
      long("Who will cover your work during your leave?", { key: "who_covers_your_work_while" }),
      text("Name of your manager", { required: true }),
      fullName(),
      email(),
    ],
    submit: "Submit request",
    end: ["Your leave request has been submitted", "HR will review your request and reply within two business days."],
  }),
  tpl("hr.vacation-planner", "hr", "Vacation planner", ["request"], "Collect each employee's first, second and third choice of vacation dates.", {
    internal: true,
    cats: "time-off",
    teams: "hr operations",
    added: "2026-11-03",
    intro: "Please provide your top three choices. We will confirm the plan once the whole team has replied.",
    fields: [
    table("Preferred vacation dates", ["First choice", "Second choice", "Third choice"], ["Start date", "End date", "Number of days off"], { required: true, key: "choices" }),
    long("Dates that cannot be changed", { key: "fixed" }),
    fullName(), email(), drop("Team", DEPARTMENT, { required: true }),
  ],
    submit: "Submit dates",
    end: ["Your preferred dates have been received", "We will confirm your dates once the plan is final."],
  }),
  tpl("hr.tuition-reimbursement", "hr", "Tuition reimbursement", ["request"], "Let employees claim the cost of courses that support their professional growth.", {
    internal: true,
    cats: "expense request",
    teams: "hr finance",
    added: "2026-11-03",
    pages: [
      {
        title: "Course details",
        fields: [
          fullName(),
          email(),
          text("Course name", { required: true }),
          text("School or provider", { required: true }),
          range("Course dates", { required: true }),
          long("How does this course support your work?", { required: true }),
        ],
      },
      {
        title: "Costs and grade",
        fields: [
          money("Tuition and fees", { required: true, min: 0, half: true }),
          money("Books and materials", { min: 0, half: true }),
          file("Proof of payment", { required: true }),
          one("Final grade", ["A", "B", "C", "Pass", "Not yet completed"], { required: true }),
          file("Grade report", { show: when("Final grade", "not", "Not yet completed") }),
        ],
      },
    ],
    submit: "Submit claim",
    end: ["Your claim has been received", "HR will review your claim and forward it to payroll."],
  }),

  // IT
  tpl("it.access-request", "it", "System access request", ["request"], "Let employees request system access and name the manager who approves it.", {
    internal: true,
    cats: "it-request request",
    teams: "it",
    added: "2026-11-03",
    fields: [
      fullName(),
      email(),
      drop("Department", DEPARTMENT, { required: true }),
      many("Which systems do you need?", ["Email and calendar", "Shared drive", "CRM", "Accounting", "HR system", "VPN", "Admin tools", "Other"], { key: "systems_you_need", required: true }),
      one("Access level", ["View only", "Edit", "Admin"], { required: true }),
      yesno("Is this access temporary?"),
      date("Access end date", { show: when("Is this access temporary?", "is", "Yes") }),
      long("What is the reason for this request?", { key: "why_do_you_need_it", required: true }),
      text("Approving manager", { required: true }),
    ],
    submit: "Request access",
    end: ["Your access request has been received", "IT will set up access once your manager approves."],
  }),
  tpl("it.equipment-request", "it", "Equipment request", ["request"], "Let employees request equipment with a reason, a cost center and an approver.", {
    internal: true,
    cats: "it-request purchase-request",
    teams: "it operations",
    added: "2026-11-03",
    pages: [
      {
        title: "Equipment details",
        fields: [
          one("What equipment do you need?", ["Laptop", "Monitor", "Phone", "Headset", "Keyboard and mouse", "Docking station", "Other"], { required: true }),
          one("Reason for the request", ["New employee", "Replacement for a damaged item", "Upgrade", "Additional equipment for my role"], { key: "reason", required: true }),
          text("Asset tag of the damaged item", { show: when("Reason for the request", "is", "Replacement for a damaged item") }),
        ],
      },
      {
        title: "Delivery and approval",
        fields: [
          date("Date needed by", { half: true }),
          text("Cost center", { half: true }),
          one("Where should we deliver the equipment?", ["My desk at the office", "My home"], { key: "where_should_it_go", required: true }),
          address("Home address", { show: when("Where should we deliver the equipment?", "is", "My home") }),
          text("Approving manager", { required: true }),
        ],
      },
      {
        title: "About you",
        fields: [
          fullName(),
          email(),
        ],
      },
    ],
    submit: "Request equipment",
    end: ["Your equipment request has been received", "IT will confirm the order and the delivery date."],
  }),
  tpl("it.software-request", "it", "Software request", ["request"], "Collect the cost, seats and data use of new software before it is approved.", {
    internal: true,
    cats: "purchase-request it-request",
    teams: "it finance",
    added: "2026-11-03",
    pages: [
      {
        title: "Software details",
        fields: [
          text("Software name", { required: true, half: true }),
          url("Software website", { half: true }),
          num("Number of seats needed", { required: true, min: 1, half: true }),
          money("Cost per year", { half: true }),
        ],
      },
      {
        title: "Intended use",
        fields: [
          long("How will you use this software?", { required: true }),
          many("What types of data will it store?", ["Customer data", "Payment data", "Employee data", "Health data", "None of these"], { required: true }),
          yesno("Does it replace a tool we currently use?", { key: "does_it_replace_a_tool" }),
          text("Which tool does it replace?", { show: when("Does it replace a tool we currently use?", "is", "Yes") }),
        ],
      },
      {
        title: "About you",
        fields: [
          fullName(),
          email(),
        ],
      },
    ],
    submit: "Request software",
    end: ["Your software request has been received", "IT will review the security and cost, then reply to you."],
  }),
  tpl("it.lost-device", "it", "Lost or stolen device", ["request"], "Let employees report a lost or stolen device so IT can lock it promptly.", {
    internal: true,
    cats: "incident it-request",
    teams: "it",
    added: "2026-11-03",
    intro: "Please report a missing device immediately so that we can lock it as soon as possible.",
    pages: [
      {
        title: "Device details",
        fields: [
          one("Type of device", ["Laptop", "Phone", "Tablet", "Security key", "Other"], { required: true }),
          text("Asset tag or serial number"),
          one("What happened?", ["Lost", "Stolen", "Not sure"], { required: true }),
          date("When did you last have the device?", { required: true, half: true }),
          text("Where did you last have it?", { half: true }),
          yesno("Was a police report filed?", { show: when("What happened?", "is", "Stolen") }),
          text("Police report number", { show: when("Was a police report filed?", "is", "Yes") }),
        ],
      },
      {
        title: "About you",
        fields: [
          fullName(),
          email(),
          phone("Phone number where we can reach you", { required: true }),
        ],
      },
    ],
    submit: "Report device",
    end: ["Your report has been received", "IT will lock the device and call you."],
  }),

  // Construction
  tpl("construction.daily-log", "construction", "Daily site log", ["intake"], "Record the crew, hours, work completed and deliveries on a site each day.", {
    internal: true,
    cats: "report tracking",
    teams: "operations",
    added: "2026-11-03",
    pages: [
    { title: "Day and crew", fields: [
      text("Project", { required: true, half: true }), date("Date", { required: true, half: true }),
      one("Weather", ["Clear", "Cloudy", "Rain", "Snow", "Wind", "Extreme heat"], { required: true }),
      table("Crew members on site", ["Company crew", "Electrical", "Plumbing", "Other trades"], ["Number of people", "Hours"], { required: true, key: "crew" }),
    ] },
    { title: "Work and deliveries", fields: [
      long("Work completed today", { required: true }),
      rows("Deliveries", ["Items delivered", "Supplier", "Delivery time"], "Add delivery"),
      long("Delays and their causes"), files("Site photos"), sign("Site lead signature"),
    ] },
  ],
    submit: "Save daily log",
    end: ["The daily log has been saved", "Today's report is on file."],
  }),

  // Manufacturing
  tpl("manufacturing.machine-downtime", "manufacturing", "Machine downtime log", ["intake"], "Record each machine stoppage with its cause, duration and units lost.", {
    internal: true,
    cats: "tracking maintenance",
    teams: "operations",
    added: "2026-11-03",
    pages: [
      {
        title: "Stoppage details",
        fields: [
          text("Machine or line", { required: true, half: true }),
          one("Shift", ["Day", "Evening", "Night"], { required: true }),
          date("Date", { required: true, half: true }),
          time("Time of stoppage", { required: true, half: true }),
          num("Downtime (minutes)", { required: true, min: 1, half: true }),
        ],
      },
      {
        title: "Cause and repair",
        fields: [
          one("Cause", ["Breakdown", "Changeover", "Material shortage", "Operator unavailable", "Quality hold", "Planned maintenance", "Other"], { required: true }),
          num("Units lost", { min: 0, half: true }),
          long("What repairs were made?"),
          yesno("Is a maintenance follow-up needed?"),
          text("Logged by", { required: true }),
        ],
      },
    ],
    submit: "Submit downtime log",
    end: ["The downtime has been logged", "The stoppage has been added to the downtime report."],
  }),
  tpl("manufacturing.rma", "manufacturing", "Return authorization request", ["request"], "Let customers request a part return with order details, a reason and photos.", {
    cats: "return request",
    teams: "support operations",
    added: "2026-11-03",
    pages: [
      {
        title: "Return details",
        fields: [
          text("Order or invoice number", { required: true, half: true }),
          text("Part number", { required: true, half: true }),
          num("Quantity to return", { required: true, min: 1 }),
          one("Reason for return", ["Defective", "Damaged in shipping", "Incorrect part received", "Ordered in error", "Other"], { key: "reason", required: true, save: "return_reason" }),
          long("Please describe the problem", { show: when("Reason for return", "any", ["Defective", "Damaged in shipping"]) }),
          files("Photos"),
          one("Preferred resolution", ["Replacement", "Repair", "Credit"], { required: true }),
        ],
      },
      { title: "Your details", fields: [fullName(), email(), company(undefined, { required: true, half: true }), phone(undefined, { half: true })] },
    ],
    submit: "Request return",
    end: ["Your return request has been received", "We will email your return number and shipping instructions within one business day."],
  }),

  // Logistics
  tpl("logistics.pre-trip-inspection", "logistics", "Pre-trip vehicle inspection", ["intake"], "Record a driver's daily vehicle inspection and send any defects to the shop.", {
    internal: true,
    cats: "inspection checklist maintenance",
    teams: "operations",
    added: "2026-11-03",
    fields: [
      text("Driver's name", { required: true, half: true }),
      text("Truck number", { required: true, half: true }),
      text("Trailer number", { half: true }),
      num("Odometer", { required: true, min: 0, half: true }),
      matrix("Check each item", ["Brakes", "Tires and wheels", "Lights and reflectors", "Mirrors and windshield", "Horn and wipers", "Coupling", "Fluid leaks", "Emergency kit"], ["OK", "Defect"], { required: true }),
      yesno("Were any defects found?", { key: "any_defects_found", required: true }),
      long("Description of the defects", { show: when("Were any defects found?", "is", "Yes") }),
      yesno("Is the vehicle safe to drive?", { show: when("Were any defects found?", "is", "Yes") }),
      files("Photos of defects", { show: when("Were any defects found?", "is", "Yes") }),
      sign("Driver signature"),
    ],
    submit: "Save inspection",
    end: ["The inspection has been saved", "Any defects reported will be sent to the shop now."],
  }),
  tpl("logistics.delivery-exception", "logistics", "Delivery exception report", ["intake"], "Record damaged, short or refused deliveries with photos and a signature.", {
    internal: true,
    cats: "incident report",
    teams: "operations support",
    added: "2026-11-03",
    fields: [
      text("Shipment or bill of lading number", { required: true }),
      text("Driver's name", { required: true, half: true }),
      date("Delivery date", { required: true, half: true }),
      one("Type of exception", ["Damaged shipment", "Short shipment", "Excess shipment", "Refused by receiver", "Wrong address", "Closed on arrival"], { key: "what_happened", required: true }),
      num("Number of pieces affected", { min: 0, half: true }),
      long("Please describe what you found", { required: true }),
      files("Photos", { show: when("Type of exception", "any", ["Damaged shipment", "Short shipment", "Excess shipment", "Refused by receiver"]) }),
      text("Receiver name", { show: when("Type of exception", "not", "Closed on arrival") }),
      sign("Receiver signature", { required: false, show: when("Type of exception", "not", "Closed on arrival") }),
    ],
    submit: "Submit report",
    end: ["The delivery report has been saved", "Customer service will contact the shipper."],
  }),

  // Security
  tpl("security.patrol-log", "security", "Patrol log", ["intake"], "Record each patrol checkpoint with the time and the officer's observations.", {
    internal: true,
    cats: "tracking report",
    teams: "operations",
    added: "2026-11-03",
    fields: [
    text("Officer's name", { required: true, half: true }), text("Site", { required: true, half: true }), date("Date", { required: true, half: true }), one("Shift", ["Day", "Evening", "Night"], { required: true }),
    rows("Checkpoints", ["Checkpoint", "Time", "Observations"], "Add checkpoint", { required: true, max: 20 }),
    yesno("Do you have anything to report?", { required: true, key: "issue" }),
    long("Description of the incident and action taken", { required: true, show: { key: "issue", op: "is", value: true } }),
    files("Photos", { show: { key: "issue", op: "is", value: true } }),
  ],
    submit: "Submit patrol log",
    end: ["The checkpoint has been logged", "Your patrol entry has been saved."],
  }),
  tpl("security.incident-report", "security", "Security incident report", ["intake"], "Document a security incident with the people involved, police details and evidence.", {
    internal: true,
    cats: "incident report",
    teams: "operations",
    added: "2026-11-03",
    pages: [
      {
        title: "Incident details",
        fields: [
          date("Date", { required: true, half: true }),
          time("Time", { required: true, half: true }),
          text("Exact location", { required: true }),
          one("Type of incident", ["Theft", "Trespass", "Vandalism", "Altercation or threat", "Alarm", "Suspicious person", "Other"], { required: true }),
          long("Please describe what happened", { required: true }),
        ],
      },
      {
        title: "People and sign-off",
        fields: [
          long("People involved", { placeholder: "Names and descriptions" }),
          long("Witnesses", { placeholder: "Names and phone numbers" }),
          many("Who was contacted?", ["Police", "Fire", "Ambulance", "Site manager", "No one"], { key: "who_was_called" }),
          text("Police report number", { show: when("Who was contacted?", "any", ["Police"]) }),
          files("Photos or video"),
          sign("Officer signature"),
        ],
      },
    ],
    submit: "Submit report",
    end: ["The incident report has been filed", "Your supervisor has received the report."],
  }),

  // Government
  tpl("government.street-issue", "government", "Report a street problem", ["request"], "Let residents report potholes, broken streetlights and damaged signs with a photo.", {
    cats: "maintenance request",
    teams: "operations support",
    added: "2026-11-03",
    intro: "Please describe the problem and its location. A photo helps our crews find it.",
    fields: [
      one("What type of problem are you reporting?", ["Pothole", "Streetlight not working", "Damaged sign", "Graffiti", "Fallen tree", "Blocked drain", "Other"], { required: true, save: "issue_type" }),
      address("Where is the problem located?", { required: true }),
      text("Nearest cross street"),
      yesno("Is it currently a danger to people or vehicles?", { key: "is_it_a_danger_to", required: true }),
      long("Please describe the problem"),
      files("Photos"),
      fullName("Name", { required: false }),
      email("Email for updates", { required: false }),
    ],
    submit: "Submit report",
    end: ["Thank you for your report", "Our crews will review it. We will email updates if you provided your email address."],
  }),
  tpl("government.purchase-requisition", "government", "Purchase requisition", ["request"], "Collect the items, quantities, prices and quotes needed to approve a purchase.", {
    internal: true,
    cats: "purchase-request",
    teams: "finance operations",
    added: "2026-11-03",
    pages: [
    { title: "Purchase details", fields: [
      rows("Goods or services", ["Description", "Quantity:number", "Unit price:number", "Account code"], "Add item", { required: true, max: 20 }),
      text("Vendor", { required: true }), date("Date needed by"),
    ] },
    { title: "Quotes", fields: [
      table("Written quotes", ["Quote 1", "Quote 2", "Quote 3"], ["Vendor", "Price"], { required: true, key: "quotes" }),
      files("Copies of the quotes"), yesno("Is this a sole source purchase?", { key: "sole_source" }),
      long("What is the reason for using only this vendor?", { required: true, show: { key: "sole_source", op: "is", value: true } }),
    ] },
    { title: "Requested by", fields: [fullName("Requested by"), email(), drop("Department", ["Public works", "Parks", "Police", "Fire", "Finance", "Clerk", "Library", "Other"], { required: true })] },
  ],
    submit: "Submit for approval",
    end: ["Your requisition has been submitted", "The purchasing department will review it and issue a purchase order."],
  }),
  tpl("government.travel-reimbursement", "government", "Travel reimbursement", ["request"], "Let employees claim travel costs, less any advance, with receipts attached.", {
    internal: true,
    cats: "expense",
    teams: "finance",
    added: "2026-11-03",
    pages: [
      {
        title: "Trip details",
        fields: [fullName(), email(), text("Destination", { required: true }), range("Travel dates", { required: true }), long("Purpose of the trip", { required: true })],
      },
      {
        title: "Costs",
        fields: [
          money("Airfare or train", { key: "airfare", min: 0, half: true }),
          money("Lodging", { key: "lodging", min: 0, half: true }),
          money("Meals", { key: "meals", min: 0, half: true }),
          money("Taxis, parking and other", { key: "ground", min: 0, half: true }),
          { kind: "calc", label: "Total costs", key: "total", formula: "ifempty({airfare}, 0) + ifempty({lodging}, 0) + ifempty({meals}, 0) + ifempty({ground}, 0)", format: "money", currency: "USD" },
          money("Travel advance received", { key: "advance", min: 0 }),
          { kind: "calc", label: "Balance due to you", key: "balance", formula: "{total} - ifempty({advance}, 0)", format: "money", currency: "USD" },
          files("Receipts", { required: true }),
          sign("Signature"),
        ],
      },
    ],
    submit: "Submit claim",
    end: ["Your claim has been submitted", "Finance will review your claim and issue payment in the next cycle."],
  }),

  // Food
  tpl("food.kitchen-checklist", "food", "Kitchen opening checklist", ["intake"], "Record kitchen opening checks and temperatures with the manager's signature.", {
    internal: true,
    cats: "checklist inspection",
    teams: "operations",
    subs: "restaurants",
    added: "2026-11-03",
    fields: [
    date("Date", { required: true, half: true }), text("Manager on duty", { required: true, half: true }),
    matrix("Opening checks", ["Handwashing sinks stocked", "Sanitizer buckets set", "Prepared food dated and labeled", "Floors dry and clear", "Grills and fryers clean"], ["Satisfactory", "Corrected", "Needs attention"], { required: true, key: "opening" }),
    num("Walk-in cooler (°F)", { required: true, half: true, key: "cooler" }), num("Freezer (°F)", { required: true, half: true }),
    long("What actions were taken to correct any problems?", { key: "what_did_you_do_about" }), file("Photo of any problem"), sign("Manager signature"),
  ],
    submit: "Save checklist",
    end: ["The checklist has been saved", "The kitchen is cleared to open."],
  }),
  tpl("food.shift-swap", "food", "Shift swap request", ["request"], "Let staff request a shift swap with a coworker for a manager to approve.", {
    internal: true,
    cats: "time-off request",
    teams: "operations hr",
    subs: "restaurants catering",
    added: "2026-11-03",
    fields: [
      text("Your name", { required: true, half: true }),
      text("Name of coworker taking the shift", { required: true, half: true }),
      one("Role", ["Server", "Host", "Bartender", "Line cook", "Prep cook", "Dishwasher", "Other"], { required: true }),
      date("Shift date", { required: true }),
      time("Start time", { required: true, half: true }),
      time("End time", { required: true, half: true }),
      text("Reason for the swap", { key: "reason" }),
      agree("My coworker has agreed to take this shift."),
    ],
    submit: "Submit request",
    end: ["Your shift swap request has been sent", "Your manager will confirm the swap."],
  }),

  // Hospitality
  tpl("hospitality.room-inspection", "hospitality", "Room inspection", ["intake"], "Record the inspection of each cleaned room before it is offered to guests.", {
    internal: true,
    cats: "inspection checklist",
    teams: "operations",
    subs: "hotels vacation-rentals",
    added: "2026-11-03",
    fields: [
      text("Room number or name", { required: true, half: true }),
      text("Cleaned by", { required: true, half: true }),
      text("Inspected by", { required: true }),
      matrix("Condition of each area", ["Bed and linens", "Bathroom", "Floors", "Dusting", "Towels and amenities", "Trash removed"], PASS_FAIL, { key: "check_each_area", required: true }),
      one("Room status", ["Ready for guests", "Needs further cleaning", "Out of order"], { required: true }),
      yesno("Is anything in need of repair?", { key: "does_anything_need_repair" }),
      long("What needs repair?", { show: when("Is anything in need of repair?", "is", "Yes") }),
      files("Photos"),
    ],
    submit: "Save inspection",
    end: ["The inspection has been saved", "The front desk can now see the room status."],
  }),

  // Real estate
  tpl("real_estate.move-out-inspection", "real_estate", "Move-in and move-out inspection", ["intake"], "Record the condition of a unit with photos and the signatures of both parties.", {
    internal: true,
    cats: "inspection",
    teams: "operations",
    subs: "property-management",
    added: "2026-11-03",
    pages: [
      {
        title: "Unit details",
        fields: [
          address("Property address", { required: true }),
          text("Unit number", { half: true }),
          date("Inspection date", { required: true, half: true }),
          one("Type of inspection", ["Move-in", "Move-out"], { key: "type", required: true }),
          text("Tenant name", { required: true }),
        ],
      },
      {
        title: "Condition",
        fields: [
          matrix("Condition of each room", ["Living room", "Kitchen", "Bedrooms", "Bathrooms", "Walls and paint", "Floors", "Appliances", "Windows and blinds"], ["Good", "Fair", "Damaged"], { required: true }),
          num("Number of keys returned", { min: 0, show: when("Type of inspection", "is", "Move-out") }),
          long("Damage beyond normal wear", { show: when("Type of inspection", "is", "Move-out") }),
          files("Photos", { required: true }),
        ],
      },
      { title: "Sign-off", fields: [sign("Tenant signature"), sign("Property manager signature")] },
    ],
    submit: "Save inspection",
    end: ["The inspection has been saved", "A copy will be sent to the tenant and added to the lease file."],
  }),

  // Automotive
  tpl("automotive.vehicle-inspection", "automotive", "Multi-point vehicle inspection", ["intake"], "Let technicians record the condition of each vehicle on a color-coded checklist.", {
    internal: true,
    cats: "inspection report",
    teams: "operations sales",
    added: "2026-11-03",
    fields: [
      text("Repair order number", { required: true, half: true }),
      num("Mileage", { required: true, min: 0, half: true }),
      text("VIN", { required: true }),
      matrix("Condition of each item", ["Brakes", "Tires", "Lights", "Fluids", "Battery", "Wipers", "Belts and hoses", "Suspension"], ["Good condition", "Needs attention soon", "Needs repair now"], { key: "check_each_item", required: true }),
      num("Front tire tread (32nds)", { min: 0, max: 20, half: true }),
      num("Rear tire tread (32nds)", { min: 0, max: 20, half: true }),
      long("Notes for the customer"),
      files("Photos"),
      sign("Technician signature"),
    ],
    submit: "Save inspection",
    end: ["The inspection has been saved", "The service advisor can now send it to the customer."],
  }),

  // Retail
  tpl("retail.store-opening", "retail", "Store opening checklist", ["intake"], "Record that each store has completed its opening tasks and counted its cash.", {
    internal: true,
    cats: "checklist",
    teams: "operations",
    added: "2026-11-03",
    fields: [
      text("Store", { required: true, half: true }),
      date("Date", { required: true, half: true }),
      text("Opened by", { required: true }),
      many("Completed tasks", ["Alarm turned off", "Lights and music turned on", "Registers counted", "Floor cleaned", "Shelves tidied and stocked", "Fitting rooms checked", "Restrooms checked", "Doors unlocked on time"], { key: "done", required: true }),
      money("Total cash in drawers", { min: 0 }),
      yesno("Are there any problems to report?", { key: "anything_wrong" }),
      long("Please describe the problem", { show: when("Are there any problems to report?", "is", "Yes") }),
      file("Photo of the storefront"),
    ],
    submit: "Save checklist",
    end: ["The checklist has been saved", "Thank you for preparing the store."],
  }),
  tpl("retail.return-authorization", "retail", "In-store return", ["request"], "Record in-store returns with the reason, item condition and manager approval.", {
    internal: true,
    cats: "return",
    teams: "operations support",
    added: "2026-11-03",
    pages: [
      {
        title: "Return details",
        fields: [
          text("Customer name", { required: true }),
          yesno("Does the customer have a receipt?", { required: true }),
          text("Receipt or order number", { show: when("Does the customer have a receipt?", "is", "Yes") }),
          text("Item or SKU", { required: true }),
          one("Reason for return", ["Incorrect fit", "Change of mind", "Defective", "Damaged", "Incorrect item", "Received as a gift"], { required: true }),
        ],
      },
      {
        title: "Refund details",
        fields: [
          one("Condition of the item", ["Unopened", "Like new", "Used", "Damaged"], { required: true }),
          one("Refund method", ["Original payment", "Store credit", "Exchange"], { required: true }),
          money("Refund amount", { min: 0 }),
          text("Name of approving manager", { show: when("Does the customer have a receipt?", "is", "No") }),
          sign("Customer signature"),
        ],
      },
    ],
    submit: "Process return",
    end: ["The return has been processed", "The details of the return have been recorded."],
  }),

  // Agriculture
  tpl("agriculture.spray-record", "agriculture", "Spray application record", ["intake"], "Record the products and amounts applied to each field, with a signature.", {
    internal: true,
    cats: "tracking report",
    teams: "operations",
    added: "2026-11-03",
    pages: [
    { title: "Location and date", fields: [
      text("Field or block", { required: true, half: true }), text("Crop", { required: true, half: true }), date("Date", { required: true, half: true }), num("Acres treated", { required: true, min: 0, half: true }),
      table("Weather", ["Start", "Finish"], ["Time", "Wind (mph)", "Temperature"], { required: true }),
    ] },
    { title: "Products", fields: [
      rows("Products used", ["Product", "EPA number", "Amount applied", "Re-entry hours:number"], "Add product", { required: true }),
    ] },
    { title: "Applicator", fields: [text("Applicator", { required: true }), text("License number"), sign("Applicator signature")] },
  ],
    submit: "Save record",
    end: ["The application record has been saved", "The application is on file."],
  }),

  // Any business
  tpl("general.expense-claim", "general", "Expense claim", ["request"], "Let employees list several expenses on one claim and attach their receipts.", {
    internal: true,
    cats: "expense",
    teams: "finance",
    added: "2026-11-03",
    pages: [
    { title: "Your expenses", fields: [
      rows("Expenses", ["Description", "Date:date", "Amount:number", "Category"], "Add expense", { required: true, max: 20 }),
      files("Receipts", { required: true }),
      one("Payment method", ["Personal card", "Cash", "Company card"], { required: true }),
    ] },
    { title: "Confirmation", fields: [
      fullName(), email(), drop("Department", DEPARTMENT, { required: true }),
      agree("These were business expenses and I have not claimed them before."),
    ] },
  ],
    submit: "Submit claim",
    end: ["Your claim has been submitted", "Finance will review your claim and issue payment in the next cycle."],
  }),
  tpl("general.mileage-log", "general", "Mileage log", ["request"], "Let employees record business trips and calculate mileage reimbursement.", { kind: "table",
    internal: true,
    cats: "expense tracking",
    teams: "finance operations",
    added: "2026-11-03",
    intro: "Please add one entry per trip.",
    fields: [
    rows("Trips", ["Date:date", "Start and destination", "Purpose", "Miles:number"], "Add trip", { required: true, max: 20 }),
    num("Total miles", { required: true, min: 0, key: "miles", half: true }),
    text("Vehicle", { half: true }),
    fullName(), email(),
    calc("Mileage reimbursement ($0.70 per mile)", "total", "ifempty({miles}, 0) * 0.7"),
  ],
    submit: "Submit mileage log",
    end: ["Your mileage has been logged", "Finance will pay your mileage with the next expense run."],
  }),
  tpl("general.purchase-request", "general", "Purchase request", ["request"], "Let employees request several items at once and explain why they are needed.", {
    internal: true,
    cats: "purchase-request request",
    teams: "finance operations",
    added: "2026-11-03",
    pages: [
    { title: "Requested items", fields: [
      rows("Which items do you need?", ["Item", "Vendor", "Quantity:number", "Unit price:number"], "Add item", { required: true, key: "items" }),
      money("Total cost", { required: true, min: 0, half: true }), date("Date needed by", { half: true }), file("Supplier quote"),
    ] },
    { title: "Reason for the request", fields: [long("Why are these items needed?", { required: true }), fullName(), email()] },
  ],
    submit: "Submit for approval",
    end: ["Your purchase request has been sent", "Your manager will approve the request or reply with questions."],
  }),
  tpl("general.facilities-request", "general", "Facilities request", ["request"], "Let staff report office repairs, cleaning needs and broken equipment.", {
    internal: true,
    cats: "maintenance request",
    teams: "operations",
    added: "2026-11-03",
    fields: [
      text("Building", { required: true, half: true }),
      text("Floor and room", { required: true, half: true }),
      one("Type of issue", ["Heating or cooling", "Lighting", "Plumbing", "Cleaning", "Furniture", "Doors and locks", "Other"], { required: true }),
      one("How urgent is the issue?", ["Immediate safety risk", "Today", "This week", "When convenient"], { required: true }),
      long("Please describe the issue", { key: "describe_it", required: true }),
      file("Photo"),
      fullName(),
      email(),
    ],
    submit: "Submit request",
    end: ["Your request has been received", "Facilities will schedule the work."],
  }),
  tpl("general.warranty-claim", "general", "Warranty claim", ["request"], "Collect product warranty claims with proof of purchase and photos.", {
    cats: "return request",
    teams: "support",
    added: "2026-11-03",
    pages: [
      {
        title: "Product details",
        fields: [
          text("Product name", { required: true, half: true, save: "product" }),
          text("Serial number", { half: true }),
          date("Purchase date", { required: true, half: true }),
          text("Where did you purchase it?", { half: true }),
          file("Proof of purchase", { required: true }),
          long("Please describe the issue with the product", { required: true }),
          files("Photos or video"),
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
    submit: "Submit claim",
    end: ["Your claim has been received", "Our support team will reply within two business days."],
  }),
];
