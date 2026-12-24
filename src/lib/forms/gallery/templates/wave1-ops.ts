// Wave 1, operations: checklists, inspections, logs, incidents, time off, IT and purchase requests, expenses,
// maintenance and returns. Most are filled in by staff, so they're internal.
import { address, agree, company, date, drop, email, file, files, fullName, long, many, matrix, money, num, one, phone, range, sign, text, time, tpl, url, when, yesno, table, rows } from "./build.ts";
import { calc } from "./calcKit.ts";

const DEPARTMENT = ["Operations", "Sales", "Marketing", "Finance", "HR", "IT", "Customer support", "Other"];
const PASS_FAIL = ["Pass", "Fail"];

export const WAVE1_OPS = [
  // HR
  tpl("hr.leave-of-absence", "hr", "Leave of absence request", ["request"], "Request extended leave with dates, type and a handover plan.", {
    internal: true,
    phi: true,
    cats: "time-off request",
    teams: "hr",
    added: "2026-11-03",
    fields: [
      one("Type of leave", ["Medical", "Family care", "Parental", "Military", "Education", "Personal"], { required: true }),
      date("First day of leave", { required: true, half: true }),
      date("Expected return date", { required: true, half: true }),
      one("Paid or unpaid", ["Paid", "Unpaid", "Not sure"]),
      file("Doctor's note", { show: when("Type of leave", "is", "Medical") }),
      long("Who covers your work while you're away?"),
      text("Your manager", { required: true }),
      fullName(),
      email(),
    ],
    submit: "Send request",
    end: ["Request sent", "HR will review it and reply within two business days."],
  }),
  tpl("hr.vacation-planner", "hr", "Vacation planner", ["request"], "First, second and third choice dates in one table.", {
    internal: true,
    cats: "time-off",
    teams: "hr operations",
    added: "2026-11-03",
    intro: "Give us your top three choices. We confirm the plan once the whole team has replied.",
    fields: [
    table("Your choices", ["First choice", "Second choice", "Third choice"], ["From", "To", "Days off"], { required: true, key: "choices" }),
    long("Dates you can't move", { key: "fixed" }),
    fullName(), email(), drop("Team", DEPARTMENT, { required: true }),
  ],
    submit: "Send my dates",
    end: ["Thanks, your choices are in", "We'll confirm your dates once the plan is set."],
  }),
  tpl("hr.tuition-reimbursement", "hr", "Tuition reimbursement", ["request"], "Pay staff back for courses that help them grow in their role.", {
    internal: true,
    cats: "expense request",
    teams: "hr finance",
    added: "2026-11-03",
    pages: [
      {
        title: "The course",
        fields: [
          fullName(),
          email(),
          text("Course name", { required: true }),
          text("School or provider", { required: true }),
          range("Course dates", { required: true }),
          long("How does this course help in your job?", { required: true }),
        ],
      },
      {
        title: "Costs and grade",
        fields: [
          money("Tuition and fees", { required: true, min: 0, half: true }),
          money("Books and materials", { min: 0, half: true }),
          file("Proof of payment", { required: true }),
          one("Final grade", ["A", "B", "C", "Pass", "Not finished yet"], { required: true }),
          file("Grade report", { show: when("Final grade", "not", "Not finished yet") }),
        ],
      },
    ],
    submit: "Send my claim",
    end: ["Request received", "HR will check it and send it to payroll."],
  }),

  // IT
  tpl("it.access-request", "it", "System access request", ["request"], "Grant the right access to the right people, with a manager on record.", {
    internal: true,
    cats: "it-request request",
    teams: "it",
    added: "2026-11-03",
    fields: [
      fullName(),
      email(),
      drop("Department", DEPARTMENT, { required: true }),
      many("Systems you need", ["Email and calendar", "Shared drive", "CRM", "Accounting", "HR system", "VPN", "Admin tools", "Other"], { required: true }),
      one("Access level", ["View only", "Edit", "Admin"], { required: true }),
      yesno("Is this access temporary?"),
      date("Remove access on", { show: when("Is this access temporary?", "is", "Yes") }),
      long("Why do you need it?", { required: true }),
      text("Approving manager", { required: true }),
    ],
    submit: "Request access",
    end: ["Request logged", "IT will set up access once your manager approves."],
  }),
  tpl("it.equipment-request", "it", "Equipment request", ["request"], "Order laptops, screens and phones with a reason and a cost center.", {
    internal: true,
    cats: "it-request purchase-request",
    teams: "it operations",
    added: "2026-11-03",
    pages: [
      {
        title: "What you need",
        fields: [
          one("What do you need?", ["Laptop", "Monitor", "Phone", "Headset", "Keyboard and mouse", "Docking station", "Other"], { required: true }),
          one("Reason", ["New hire", "Replacing a broken item", "Upgrade", "Extra for my work"], { required: true }),
          text("Asset tag of the broken item", { show: when("Reason", "is", "Replacing a broken item") }),
        ],
      },
      {
        title: "Delivery and approval",
        fields: [
          date("Needed by", { half: true }),
          text("Cost center", { half: true }),
          one("Where should it go?", ["My desk at the office", "My home"], { required: true }),
          address("Home address", { show: when("Where should it go?", "is", "My home") }),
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
    end: ["Request logged", "IT will confirm the order and the delivery date."],
  }),
  tpl("it.software-request", "it", "Software request", ["request"], "Review new apps for cost, seats and the data they touch.", {
    internal: true,
    cats: "purchase-request it-request",
    teams: "it finance",
    added: "2026-11-03",
    pages: [
      {
        title: "The software",
        fields: [
          text("Software name", { required: true, half: true }),
          url("Software website", { half: true }),
          num("How many seats?", { required: true, min: 1, half: true }),
          money("Cost per year", { half: true }),
        ],
      },
      {
        title: "How you'll use it",
        fields: [
          long("What will you use it for?", { required: true }),
          many("What data will it hold?", ["Customer data", "Payment data", "Employee data", "Health data", "None of these"], { required: true }),
          yesno("Does it replace a tool we already have?"),
          text("Which tool?", { show: when("Does it replace a tool we already have?", "is", "Yes") }),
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
    submit: "Request this software",
    end: ["Request logged", "IT will review security and cost, then reply."],
  }),
  tpl("it.lost-device", "it", "Lost or stolen device", ["request"], "Report a missing laptop or phone so IT can lock it fast.", {
    internal: true,
    cats: "incident it-request",
    teams: "it",
    added: "2026-11-03",
    intro: "Report it now. The sooner we know, the sooner we can lock it.",
    pages: [
      {
        title: "The device",
        fields: [
          one("Device", ["Laptop", "Phone", "Tablet", "Security key", "Other"], { required: true }),
          text("Asset tag or serial number"),
          one("What happened?", ["Lost", "Stolen", "Not sure"], { required: true }),
          date("When did you last have it?", { required: true, half: true }),
          text("Where?", { half: true }),
          yesno("Was a police report filed?", { show: when("What happened?", "is", "Stolen") }),
          text("Police report number", { show: when("Was a police report filed?", "is", "Yes") }),
        ],
      },
      {
        title: "About you",
        fields: [
          fullName(),
          email(),
          phone("Phone we can reach you on", { required: true }),
        ],
      },
    ],
    submit: "Report device",
    end: ["Report received", "IT will lock the device and call you."],
  }),

  // Construction
  tpl("construction.daily-log", "construction", "Daily site log", ["intake"], "Crew, hours and deliveries for the day.", {
    internal: true,
    cats: "report tracking",
    teams: "operations",
    added: "2026-11-03",
    pages: [
    { title: "The day", fields: [
      text("Project", { required: true, half: true }), date("Date", { required: true, half: true }),
      one("Weather", ["Clear", "Cloudy", "Rain", "Snow", "Wind", "Extreme heat"], { required: true }),
      table("Crew on site", ["Our crew", "Electrical", "Plumbing", "Other trades"], ["People", "Hours"], { required: true, key: "crew" }),
    ] },
    { title: "Work and deliveries", fields: [
      long("Work done today", { required: true }),
      rows("Deliveries", ["What came", "From", "Time"], "Add a delivery"),
      long("Delays, and why"), files("Site photos"), sign("Site lead signature"),
    ] },
  ],
    submit: "Save today's log",
    end: ["Log saved", "Today's report is on file."],
  }),

  // Manufacturing
  tpl("manufacturing.machine-downtime", "manufacturing", "Machine downtime log", ["intake"], "Track every stop by machine, cause and units lost.", {
    internal: true,
    cats: "tracking maintenance",
    teams: "operations",
    added: "2026-11-03",
    pages: [
      {
        title: "The stop",
        fields: [
          text("Machine or line", { required: true, half: true }),
          one("Shift", ["Day", "Evening", "Night"], { required: true }),
          date("Date", { required: true, half: true }),
          time("Time it stopped", { required: true, half: true }),
          num("Minutes down", { required: true, min: 1, half: true }),
        ],
      },
      {
        title: "Cause and fix",
        fields: [
          one("Cause", ["Breakdown", "Changeover", "No material", "No operator", "Quality hold", "Planned maintenance", "Other"], { required: true }),
          num("Units lost", { min: 0, half: true }),
          long("What was fixed?"),
          yesno("Does maintenance need to follow up?"),
          text("Logged by", { required: true }),
        ],
      },
    ],
    submit: "Log this downtime",
    end: ["Logged", "The stop is on the downtime report."],
  }),
  tpl("manufacturing.rma", "manufacturing", "Return authorization request", ["request"], "Approve part returns with order, reason and photos.", {
    cats: "return request",
    teams: "support operations",
    added: "2026-11-03",
    pages: [
      {
        title: "The return",
        fields: [
          text("Order or invoice number", { required: true, half: true }),
          text("Part number", { required: true, half: true }),
          num("Quantity to return", { required: true, min: 1 }),
          one("Reason", ["Defective", "Damaged in shipping", "Wrong part sent", "Ordered by mistake", "Other"], { required: true, save: "return_reason" }),
          long("Describe the problem", { show: when("Reason", "any", ["Defective", "Damaged in shipping"]) }),
          files("Photos"),
          one("What would you like?", ["Replacement", "Repair", "Credit"], { required: true }),
        ],
      },
      { title: "Your details", fields: [fullName(), email(), company(undefined, { required: true, half: true }), phone(undefined, { half: true })] },
    ],
    submit: "Request return",
    end: ["Request received", "We'll email your return number and shipping steps within one business day."],
  }),

  // Logistics
  tpl("logistics.pre-trip-inspection", "logistics", "Pre-trip vehicle inspection", ["intake"], "A driver's daily truck check that sends defects to the shop.", {
    internal: true,
    cats: "inspection checklist maintenance",
    teams: "operations",
    added: "2026-11-03",
    fields: [
      text("Driver", { required: true, half: true }),
      text("Truck number", { required: true, half: true }),
      text("Trailer number", { half: true }),
      num("Odometer", { required: true, min: 0, half: true }),
      matrix("Check each item", ["Brakes", "Tires and wheels", "Lights and reflectors", "Mirrors and windshield", "Horn and wipers", "Coupling", "Fluid leaks", "Emergency kit"], ["OK", "Defect"], { required: true }),
      yesno("Any defects found?", { required: true }),
      long("Describe the defects", { show: when("Any defects found?", "is", "Yes") }),
      yesno("Is the vehicle safe to drive?", { show: when("Any defects found?", "is", "Yes") }),
      files("Photos of defects", { show: when("Any defects found?", "is", "Yes") }),
      sign("Driver signature"),
    ],
    submit: "Save inspection",
    end: ["Inspection saved", "Any defects go to the shop now."],
  }),
  tpl("logistics.delivery-exception", "logistics", "Delivery exception report", ["intake"], "Log damaged, short or refused deliveries with photos at the door.", {
    internal: true,
    cats: "incident report",
    teams: "operations support",
    added: "2026-11-03",
    fields: [
      text("Shipment or bill of lading number", { required: true }),
      text("Driver", { required: true, half: true }),
      date("Delivery date", { required: true, half: true }),
      one("What happened?", ["Damaged", "Short", "Over", "Refused", "Wrong address", "Closed on arrival"], { required: true }),
      num("Pieces affected", { min: 0, half: true }),
      long("Describe what you found", { required: true }),
      files("Photos", { show: when("What happened?", "any", ["Damaged", "Short", "Over", "Refused"]) }),
      text("Receiver name", { show: when("What happened?", "not", "Closed on arrival") }),
      sign("Receiver signature", { required: false, show: when("What happened?", "not", "Closed on arrival") }),
    ],
    submit: "Report this delivery",
    end: ["Report saved", "Customer service will contact the shipper."],
  }),

  // Security
  tpl("security.patrol-log", "security", "Patrol log", ["intake"], "Each checkpoint with a time and a note.", {
    internal: true,
    cats: "tracking report",
    teams: "operations",
    added: "2026-11-03",
    fields: [
    text("Officer", { required: true, half: true }), text("Site", { required: true, half: true }), date("Date", { required: true, half: true }), one("Shift", ["Day", "Evening", "Night"], { required: true }),
    rows("Checkpoints", ["Checkpoint", "Time", "What you saw"], "Add a checkpoint", { required: true, max: 20 }),
    yesno("Anything to report?", { required: true, key: "issue" }),
    long("What happened, and what you did", { required: true, show: { key: "issue", op: "is", value: true } }),
    files("Photos", { show: { key: "issue", op: "is", value: true } }),
  ],
    submit: "Log this checkpoint",
    end: ["Checkpoint logged", "Your patrol entry is saved."],
  }),
  tpl("security.incident-report", "security", "Security incident report", ["intake"], "Document thefts, trespass and damage with people, police and proof.", {
    internal: true,
    cats: "incident report",
    teams: "operations",
    added: "2026-11-03",
    pages: [
      {
        title: "What happened",
        fields: [
          date("Date", { required: true, half: true }),
          time("Time", { required: true, half: true }),
          text("Exact location", { required: true }),
          one("Type", ["Theft", "Trespass", "Vandalism", "Fight or threat", "Alarm", "Suspicious person", "Other"], { required: true }),
          long("Describe what happened", { required: true }),
        ],
      },
      {
        title: "People and sign-off",
        fields: [
          long("People involved", { placeholder: "Names and descriptions" }),
          long("Witnesses", { placeholder: "Names and phone numbers" }),
          many("Who was called?", ["Police", "Fire", "Ambulance", "Site manager", "No one"]),
          text("Police report number", { show: when("Who was called?", "any", ["Police"]) }),
          files("Photos or video"),
          sign("Officer signature"),
        ],
      },
    ],
    submit: "File this report",
    end: ["Report filed", "Your supervisor has the report."],
  }),

  // Government
  tpl("government.street-issue", "government", "Report a street problem", ["request"], "Residents report potholes, broken lights and signs with a photo.", {
    cats: "maintenance request",
    teams: "operations support",
    added: "2026-11-03",
    intro: "Tell us what and where. A photo helps our crews find it.",
    fields: [
      one("What's the problem?", ["Pothole", "Streetlight out", "Damaged sign", "Graffiti", "Fallen tree", "Blocked drain", "Other"], { required: true, save: "issue_type" }),
      address("Where is it?", { required: true }),
      text("Nearest cross street"),
      yesno("Is it a danger to people or cars right now?", { required: true }),
      long("Describe it"),
      files("Photos"),
      fullName("Name", { required: false }),
      email("Email for updates", { required: false }),
    ],
    submit: "Send report",
    end: ["Thanks for reporting it", "Our crews will review it. We'll email updates if you left your address."],
  }),
  tpl("government.purchase-requisition", "government", "Purchase requisition", ["request"], "Items, quantities and prices for approval.", {
    internal: true,
    cats: "purchase-request",
    teams: "finance operations",
    added: "2026-11-03",
    pages: [
    { title: "What you need", fields: [
      rows("Goods or services", ["Description", "Quantity:number", "Unit price:number", "Account code"], "Add a line", { required: true, max: 20 }),
      text("Vendor", { required: true }), date("Needed by"),
    ] },
    { title: "Quotes", fields: [
      table("Written quotes", ["Quote 1", "Quote 2", "Quote 3"], ["Vendor", "Price"], { required: true, key: "quotes" }),
      files("Copies of the quotes"), yesno("Is this a sole source purchase?", { key: "sole_source" }),
      long("Why only this vendor?", { required: true, show: { key: "sole_source", op: "is", value: true } }),
    ] },
    { title: "Requested by", fields: [fullName("Requested by"), email(), drop("Department", ["Public works", "Parks", "Police", "Fire", "Finance", "Clerk", "Library", "Other"], { required: true })] },
  ],
    submit: "Send for approval",
    end: ["Requisition submitted", "Purchasing will review it and issue a purchase order."],
  }),
  tpl("government.travel-reimbursement", "government", "Travel reimbursement", ["request"], "Claim trip costs back, less any advance, with receipts attached.", {
    internal: true,
    cats: "expense",
    teams: "finance",
    added: "2026-11-03",
    pages: [
      {
        title: "The trip",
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
    submit: "Send my claim",
    end: ["Claim submitted", "Finance will review it and pay you in the next cycle."],
  }),

  // Food
  tpl("food.kitchen-checklist", "food", "Kitchen opening checklist", ["intake"], "Opening checks and temperatures, signed off.", {
    internal: true,
    cats: "checklist inspection",
    teams: "operations",
    subs: "restaurants",
    added: "2026-11-03",
    fields: [
    date("Date", { required: true, half: true }), text("Manager on duty", { required: true, half: true }),
    matrix("Before we open", ["Handwashing sinks stocked", "Sanitizer buckets set", "Prep dated and labeled", "Floors dry and clear", "Grills and fryers clean"], ["OK", "Fixed", "Problem"], { required: true, key: "opening" }),
    num("Walk-in cooler (°F)", { required: true, half: true, key: "cooler" }), num("Freezer (°F)", { required: true, half: true }),
    long("What did you do about any problems?"), file("Photo of any issue"), sign("Manager signature"),
  ],
    submit: "Save checklist",
    end: ["Checklist saved", "The kitchen is cleared to open."],
  }),
  tpl("food.shift-swap", "food", "Shift swap request", ["request"], "Staff trade shifts with a coworker and a manager signs off.", {
    internal: true,
    cats: "time-off request",
    teams: "operations hr",
    subs: "restaurants catering",
    added: "2026-11-03",
    fields: [
      text("Your name", { required: true, half: true }),
      text("Coworker taking the shift", { required: true, half: true }),
      one("Role", ["Server", "Host", "Bartender", "Line cook", "Prep cook", "Dishwasher", "Other"], { required: true }),
      date("Shift date", { required: true }),
      time("Start time", { required: true, half: true }),
      time("End time", { required: true, half: true }),
      text("Reason"),
      agree("My coworker has agreed to take this shift."),
    ],
    submit: "Request my swap",
    end: ["Request sent", "Your manager will confirm the swap."],
  }),

  // Hospitality
  tpl("hospitality.room-inspection", "hospitality", "Room inspection", ["intake"], "Check each cleaned room before it goes back on sale.", {
    internal: true,
    cats: "inspection checklist",
    teams: "operations",
    subs: "hotels vacation-rentals",
    added: "2026-11-03",
    fields: [
      text("Room", { required: true, half: true }),
      text("Cleaned by", { required: true, half: true }),
      text("Inspected by", { required: true }),
      matrix("Check each area", ["Bed and linens", "Bathroom", "Floors", "Dusting", "Towels and amenities", "Trash removed"], PASS_FAIL, { required: true }),
      one("Room status", ["Ready for guests", "Needs recleaning", "Out of order"], { required: true }),
      yesno("Does anything need repair?"),
      long("What needs repair?", { show: when("Does anything need repair?", "is", "Yes") }),
      files("Photos"),
    ],
    submit: "Save inspection",
    end: ["Inspection saved", "The front desk sees the room status now."],
  }),

  // Real estate
  tpl("real_estate.move-out-inspection", "real_estate", "Move-in and move-out inspection", ["intake"], "Record unit condition with photos and both signatures.", {
    internal: true,
    cats: "inspection",
    teams: "operations",
    subs: "property-management",
    added: "2026-11-03",
    pages: [
      {
        title: "The unit",
        fields: [
          address("Property address", { required: true }),
          text("Unit", { half: true }),
          date("Inspection date", { required: true, half: true }),
          one("Type", ["Move-in", "Move-out"], { required: true }),
          text("Tenant name", { required: true }),
        ],
      },
      {
        title: "Condition",
        fields: [
          matrix("Condition of each room", ["Living room", "Kitchen", "Bedrooms", "Bathrooms", "Walls and paint", "Floors", "Appliances", "Windows and blinds"], ["Good", "Fair", "Damaged"], { required: true }),
          num("Keys returned", { min: 0, show: when("Type", "is", "Move-out") }),
          long("Damage beyond normal wear", { show: when("Type", "is", "Move-out") }),
          files("Photos", { required: true }),
        ],
      },
      { title: "Sign-off", fields: [sign("Tenant signature"), sign("Property manager signature")] },
    ],
    submit: "Save inspection",
    end: ["Inspection saved", "A copy goes to the tenant and the lease file."],
  }),

  // Automotive
  tpl("automotive.vehicle-inspection", "automotive", "Multi-point vehicle inspection", ["intake"], "A green, yellow and red check sheet techs fill in for every car.", {
    internal: true,
    cats: "inspection report",
    teams: "operations sales",
    added: "2026-11-03",
    fields: [
      text("Repair order number", { required: true, half: true }),
      num("Mileage", { required: true, min: 0, half: true }),
      text("VIN", { required: true }),
      matrix("Check each item", ["Brakes", "Tires", "Lights", "Fluids", "Battery", "Wipers", "Belts and hoses", "Suspension"], ["OK", "Needs attention soon", "Needs repair now"], { required: true }),
      num("Front tire tread (32nds)", { min: 0, max: 20, half: true }),
      num("Rear tire tread (32nds)", { min: 0, max: 20, half: true }),
      long("Notes for the customer"),
      files("Photos"),
      sign("Technician signature"),
    ],
    submit: "Save inspection",
    end: ["Inspection saved", "The service advisor can send it to the customer."],
  }),

  // Retail
  tpl("retail.store-opening", "retail", "Store opening checklist", ["intake"], "Open every store the same way, with cash counted and floors ready.", {
    internal: true,
    cats: "checklist",
    teams: "operations",
    added: "2026-11-03",
    fields: [
      text("Store", { required: true, half: true }),
      date("Date", { required: true, half: true }),
      text("Opened by", { required: true }),
      many("Done", ["Alarm off", "Lights and music on", "Registers counted", "Floor clean", "Shelves faced and stocked", "Fitting rooms checked", "Restrooms checked", "Doors unlocked on time"], { required: true }),
      money("Cash in drawers", { min: 0 }),
      yesno("Anything wrong?"),
      long("What's wrong?", { show: when("Anything wrong?", "is", "Yes") }),
      file("Photo of the storefront"),
    ],
    submit: "Save checklist",
    end: ["Checklist saved", "Have a good day on the floor."],
  }),
  tpl("retail.return-authorization", "retail", "In-store return", ["request"], "Process returns at the counter with reason, condition and sign-off.", {
    internal: true,
    cats: "return",
    teams: "operations support",
    added: "2026-11-03",
    pages: [
      {
        title: "The return",
        fields: [
          text("Customer name", { required: true }),
          yesno("Does the customer have a receipt?", { required: true }),
          text("Receipt or order number", { show: when("Does the customer have a receipt?", "is", "Yes") }),
          text("Item or SKU", { required: true }),
          one("Reason", ["Didn't fit", "Changed mind", "Defective", "Damaged", "Wrong item", "Gift"], { required: true }),
        ],
      },
      {
        title: "The refund",
        fields: [
          one("Condition", ["Unopened", "Like new", "Used", "Damaged"], { required: true }),
          one("Refund as", ["Original payment", "Store credit", "Exchange"], { required: true }),
          money("Refund amount", { min: 0 }),
          text("Manager who approved", { show: when("Does the customer have a receipt?", "is", "No") }),
          sign("Customer signature"),
        ],
      },
    ],
    submit: "Process this return",
    end: ["Return processed", "The return is recorded."],
  }),

  // Agriculture
  tpl("agriculture.spray-record", "agriculture", "Spray application record", ["intake"], "Products and amounts for each field, signed.", {
    internal: true,
    cats: "tracking report",
    teams: "operations",
    added: "2026-11-03",
    pages: [
    { title: "Where and when", fields: [
      text("Field or block", { required: true, half: true }), text("Crop", { required: true, half: true }), date("Date", { required: true, half: true }), num("Acres treated", { required: true, min: 0, half: true }),
      table("Weather", ["Start", "Finish"], ["Time", "Wind (mph)", "Temperature"], { required: true }),
    ] },
    { title: "Products", fields: [
      rows("Products used", ["Product", "EPA number", "Amount used", "Re-entry hours:number"], "Add a product", { required: true }),
    ] },
    { title: "Applicator", fields: [text("Applicator", { required: true }), text("License number"), sign("Applicator signature")] },
  ],
    submit: "Save this record",
    end: ["Record saved", "The application is on file."],
  }),

  // Any business
  tpl("general.expense-claim", "general", "Expense claim", ["request"], "A line for each receipt, all on one claim.", {
    internal: true,
    cats: "expense",
    teams: "finance",
    added: "2026-11-03",
    pages: [
    { title: "Your expenses", fields: [
      rows("Expenses", ["What it was for", "Date:date", "Amount:number", "Category"], "Add an expense", { required: true, max: 20 }),
      files("Receipts", { required: true }),
      one("Paid with", ["My own card", "Cash", "Company card"], { required: true }),
    ] },
    { title: "Sign off", fields: [
      fullName(), email(), drop("Department", DEPARTMENT, { required: true }),
      agree("These were business expenses and I haven't claimed them before."),
    ] },
  ],
    submit: "Send my claim",
    end: ["Claim submitted", "Finance will review it and pay you in the next cycle."],
  }),
  tpl("general.mileage-log", "general", "Mileage log", ["request"], "Every trip in the month on one sheet.", { kind: "table",
    internal: true,
    cats: "expense tracking",
    teams: "finance operations",
    added: "2026-11-03",
    intro: "One entry per trip.",
    fields: [
    rows("Trips", ["Date:date", "From and to", "Purpose", "Miles:number"], "Add a trip", { required: true, max: 20 }),
    num("Total miles", { required: true, min: 0, key: "miles", half: true }),
    text("Vehicle", { half: true }),
    fullName(), email(),
    calc("Mileage pay ($0.70 a mile)", "total", "ifempty({miles}, 0) * 0.7"),
  ],
    submit: "Log this trip",
    end: ["Trip logged", "Finance pays mileage with your next expense run."],
  }),
  tpl("general.purchase-request", "general", "Purchase request", ["request"], "Several items on one request, with the reason.", {
    internal: true,
    cats: "purchase-request request",
    teams: "finance operations",
    added: "2026-11-03",
    pages: [
    { title: "The items", fields: [
      rows("What do you need?", ["Item", "Vendor", "Quantity:number", "Price each:number"], "Add an item", { required: true, key: "items" }),
      money("Total", { required: true, min: 0, half: true }), date("Needed by", { half: true }), file("Quote"),
    ] },
    { title: "The reason", fields: [long("Why do we need it?", { required: true }), fullName(), email()] },
  ],
    submit: "Send for approval",
    end: ["Request sent", "Your manager will approve it or reply with questions."],
  }),
  tpl("general.facilities-request", "general", "Facilities request", ["request"], "Staff report office repairs, cleaning and broken equipment.", {
    internal: true,
    cats: "maintenance request",
    teams: "operations",
    added: "2026-11-03",
    fields: [
      text("Building", { required: true, half: true }),
      text("Floor and room", { required: true, half: true }),
      one("Type of issue", ["Heating or cooling", "Lighting", "Plumbing", "Cleaning", "Furniture", "Doors and locks", "Other"], { required: true }),
      one("How urgent?", ["Safety risk now", "Today", "This week", "When convenient"], { required: true }),
      long("Describe it", { required: true }),
      file("Photo"),
      fullName(),
      email(),
    ],
    submit: "Request this fix",
    end: ["Request logged", "Facilities will schedule the work."],
  }),
  tpl("general.warranty-claim", "general", "Warranty claim", ["request"], "Take product warranty claims with proof of purchase and photos.", {
    cats: "return request",
    teams: "support",
    added: "2026-11-03",
    pages: [
      {
        title: "Your product",
        fields: [
          text("Product", { required: true, half: true, save: "product" }),
          text("Serial number", { half: true }),
          date("Purchase date", { required: true, half: true }),
          text("Where did you buy it?", { half: true }),
          file("Proof of purchase", { required: true }),
          long("What's wrong with it?", { required: true }),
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
    submit: "Send claim",
    end: ["Claim received", "Our support team will reply within two business days."],
  }),
];
