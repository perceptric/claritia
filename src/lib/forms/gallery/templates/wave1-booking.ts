// Wave 1, booking: appointments, bookings, reservations, rentals, classes and callbacks for salons, spas, tattoo
// studios, pets, hotels, vacation rentals, restaurants, studios, tutors, courts, photographers, car rental, venues and
// advisors. Prices in options are examples the business edits.
import { fullName, email, phone, company, address, text, long, num, email2, one, many, drop, yesno, agree, date, time, range, file, files, sign, products, times, slider, when, DAYPART, tpl } from "./build.ts";
import { calc } from "./calcKit.ts";

const ADDED = "2026-11-03";
const DIET = ["Vegetarian", "Vegan", "Gluten free", "Dairy free", "Nut allergy", "None"];

export const WAVE1_BOOKING = [
  // Beauty: salons
  tpl("beauty.color-consultation", "beauty", "Hair color consultation", ["booking", "lead"], "Plan a color change with photos and hair history before the visit.", {
    cats: "appointment consultation",
    teams: "operations sales",
    subs: "salons",
    added: ADDED,
    intro: "Please share details of your current hair and the look you would like.",
    fields: [
      one("How would you describe your hair now?", ["Natural, never colored", "Colored at home", "Colored in a salon", "Highlights or balayage", "Bleached"], { key: "whats_your_hair_like_now", required: true }),
      one("When was your hair last colored?", ["In the last month", "1 to 3 months ago", "Over 3 months ago"], { show: when("How would you describe your hair now?", "not", "Natural, never colored") }),
      drop("Which service are you interested in?", ["All-over color", "Highlights", "Balayage", "Lighter color", "Darker color", "Gray coverage", "Vivid color", "Not sure yet"], { key: "what_are_you_looking_for", required: true, save: "service_type" }),
      files("Photos of your current hair and the look you would like"),
      one("Budget for this visit", ["Under $150", "$150–$250", "$250–$400", "Over $400"], { save: "budget" }),
      fullName(),
      email("Email"),
      phone(),
    ],
    submit: "Request consultation",
    end: { title: "Your consultation request has been received", text: "We will contact you within one business day to arrange your consultation." },
  }),
  tpl("beauty.bridal-hair-makeup", "beauty", "Bridal hair and makeup", ["booking", "order", "lead"], "Price hair and makeup for the whole bridal party and take a deposit.", {
    cats: "booking deposit wedding",
    teams: "sales operations",
    subs: "salons",
    added: ADDED,
    intro: "Please share your wedding details. You will see a price before you pay the deposit.",
    pages: [
      {
        title: "Wedding details",
        fields: [
          date("Wedding date", { required: true, half: true }),
          time("What time do you need to be ready?", { half: true }),
          one("Preferred location for hair and makeup", ["At our salon", "At your location, $150 travel fee"], { required: true, key: "where", points: [0, 150] }),
          text("Address where you will be getting ready", { placeholder: "Hotel, home or venue", show: when("where", "is", "At your location, $150 travel fee") }),
        ],
      },
      {
        title: "Wedding party",
        fields: [
          num("Number of people for hair, $120 each", { required: true, min: 0, key: "hair" }),
          num("Number of people for makeup, $110 each", { required: true, min: 0, key: "makeup" }),
          one("Would you like a trial before the wedding?", ["Hair and makeup trial, $180", "Hair trial only, $100", "Makeup trial only, $90", "No trial"], { required: true, key: "trial", points: [180, 100, 90, 0] }),
          { kind: "calc", label: "Estimated total", key: "total", formula: "{hair} * 120 + {makeup} * 110 + {trial} + {where}", format: "money", currency: "USD" },
          { kind: "calc", label: "Deposit to hold your date", key: "deposit", formula: "round({total} * 0.25)", format: "money", currency: "USD" },
        ],
      },
      {
        title: "Your details",
        fields: [
          fullName(),
          email("Email"),
          phone("Phone", { required: true }),
          long("Is there anything else we should know?", { placeholder: "Hair length, styles you like, links to photos" }),
          { kind: "payment", label: "Deposit payment", from: "deposit", currency: "USD" },
        ],
      },
    ],
    submit: "Reserve date",
    end: ["Your date is on hold", "We will email your booking details within one business day."],
  }),

  // Beauty: spas
  tpl("beauty.spa-day", "beauty", "Spa day booking", ["booking", "order"], "Let guests build a spa day from priced treatments and request a date.", {
    cats: "reservation booking", teams: "operations sales", subs: "spas", added: ADDED,
    parts: [
      ["Your treatments",
        products("Treatments", { "Massage, 60 minutes": 95, "Facial": 80, "Manicure": 40, "Pool and sauna": 30, "Lunch": 22 }, { required: true, key: "picks" }),
        calc("Spa day total", "day_total", "ifempty({picks}, 0)"),
      ],
      ["Date and time",
        date("Preferred date", { required: true, half: true }), drop("Are you celebrating a special occasion?", ["Birthday", "Anniversary", "Bridal party", "No special occasion"], { half: true }),
        fullName(), email("Email"), phone(),
      ],
    ],
    submit: "Check availability", end: { title: "Your spa day request has been received", text: "We will contact you within one business day to set a time and reserve your treatment rooms." },
  }),
  tpl("beauty.massage-appointment", "beauty", "Massage appointment", ["booking", "intake"], "Book massages with the type, pressure and health information therapists need.", {
    phi: true,
    cats: "appointment",
    teams: "operations care",
    subs: "spas",
    added: ADDED,
    pages: [
      {
        title: "Massage preferences",
        fields: [
          drop("Massage type", ["Swedish", "Deep tissue", "Sports", "Prenatal", "Hot stone", "Not sure"], { required: true, save: "service_type" }),
          one("Session length", ["60 minutes", "90 minutes", "120 minutes"], { required: true }),
          one("Pressure", ["Light", "Medium", "Firm"]),
          one("Therapist", ["No preference", "Female therapist", "Male therapist"]),
          many("Do any of these apply to you?", ["Pregnant", "Recent injury or surgery", "High blood pressure", "Skin condition", "Allergy to oils or lotions", "None of these"], { required: true }),
          long("Areas to focus on or avoid"),
          date("Preferred date"),
        ],
      },
      {
        title: "Your details",
        fields: [
          fullName(),
          email("Email"),
          phone("Phone", { required: true }),
        ],
      },
    ],
    submit: "Request appointment",
    end: { title: "Your appointment request has been received", text: "We will contact you within one business day to arrange your massage." },
  }),

  // Beauty: tattoo and piercing
  tpl("beauty.tattoo-consultation", "beauty", "Tattoo consultation", ["booking", "lead"], "Collect the idea, placement and reference images before a tattoo consultation.", {
    cats: "appointment consultation",
    teams: "sales operations",
    subs: "tattoo",
    added: ADDED,
    pages: [
      {
        title: "Your tattoo",
        fields: [
          long("Describe your tattoo idea", { required: true }),
          drop("Placement", ["Arm", "Forearm", "Hand", "Leg", "Back", "Chest", "Ribs", "Neck", "Other"], { required: true }),
          one("Size", ["Small, under 3 inches", "Medium, 3 to 6 inches", "Large, over 6 inches", "Sleeve or full piece"], { required: true, save: "tattoo_size" }),
          one("Color", ["Black and gray", "Full color", "Not sure"]),
          files("Reference images"),
          yesno("Will this cover an existing tattoo?"),
          text("Preferred artist", { placeholder: "No preference" }),
        ],
      },
      {
        title: "About you",
        fields: [
          fullName(),
          email("Email"),
          phone(),
          agree("I am 18 years of age or older."),
        ],
      },
    ],
    submit: "Request consultation",
    end: { title: "Your consultation request has been received", text: "We will contact you within one business day to arrange a consultation with an artist about your design." },
  }),
  tpl("beauty.piercing-appointment", "beauty", "Piercing appointment", ["booking"], "Let clients request a piercing, choose jewelry and confirm their age.", {
    cats: "appointment consent",
    teams: "operations",
    subs: "tattoo",
    added: ADDED,
    pages: [
      {
        title: "Your piercing",
        fields: [
          drop("Piercing", ["Earlobe", "Helix", "Tragus", "Daith", "Conch", "Nose", "Septum", "Eyebrow", "Lip", "Navel", "Other"], { required: true, save: "service_type" }),
          one("Jewelry", ["Implant grade titanium", "Solid gold", "I would like a recommendation"]),
          one("Is the person being pierced 18 or older?", ["Yes", "No"], { key: "is_the_person_getting_pierced", required: true }),
          text("Parent or guardian name", { show: when("Is the person being pierced 18 or older?", "is", "No") }),
          yesno("Will a parent or guardian attend with photo ID?", { show: when("Is the person being pierced 18 or older?", "is", "No") }),
          date("Preferred date", { half: true }),
          drop("Preferred time", DAYPART, { half: true }),
        ],
      },
      {
        title: "About you",
        fields: [
          fullName(),
          email("Email"),
          phone("Phone", { required: true }),
          agree("I agree to the piercing consent and aftercare terms."),
        ],
      },
    ],
    submit: "Request appointment",
    end: ["Your appointment request has been received", "We will text you to confirm your time. Please bring a photo ID."],
  }),

  // Pets
  tpl("pets.vet-appointment", "pets", "Vet appointment request", ["booking", "request"], "Let pet owners request a visit and share the reason and past records in advance.", {
    cats: "appointment",
    teams: "operations care",
    added: ADDED,
    pages: [
      {
        title: "Your pet",
        fields: [
          text("Pet's name", { required: true, half: true }),
          drop("Species", ["Dog", "Cat", "Rabbit", "Bird", "Reptile", "Other"], { required: true, half: true }),
          one("Has your pet visited us before?", ["Yes", "No"], { key: "has_your_pet_been_here", required: true }),
          drop("Reason for visit", ["Wellness exam", "Vaccines", "Illness or loss of appetite", "Injury", "Skin or ear concern", "Dental care", "Follow-up visit", "Other"], { required: true, save: "visit_reason" }),
        ],
      },
      {
        title: "Visit details",
        fields: [
          long("What symptoms have you noticed, and when did they begin?", { show: when("Reason for visit", "any", ["Illness or loss of appetite", "Injury", "Skin or ear concern"]) }),
          file("Previous vaccine or veterinary records", { show: when("Has your pet visited us before?", "is", "No") }),
          date("Preferred date", { half: true }),
          drop("Preferred time", DAYPART, { half: true }),
        ],
      },
      {
        title: "Your details",
        fields: [
          fullName("Your name"),
          email("Email"),
          phone("Phone", { required: true }),
        ],
      },
    ],
    submit: "Request appointment",
    end: ["Your appointment request has been received", "We will call to confirm a time. If your pet needs urgent care, please call us now."],
  }),
  tpl("pets.grooming", "pets", "Grooming appointment", ["booking"], "Let pet owners book grooming by size and service, with a price estimate.", {
    cats: "appointment booking",
    teams: "operations sales",
    added: ADDED,
    pages: [
      {
        title: "Your pet",
        fields: [
          text("Pet's name", { required: true, half: true }),
          text("Breed", { half: true }),
          one("Size", ["Small, under 20 lb", "Medium, 20 to 50 lb", "Large, 50 to 90 lb", "Giant, over 90 lb"], { required: true, key: "size", points: [0, 15, 30, 45] }),
          one("Service", ["Bath and brush, from $45", "Full groom, from $70", "Nail trim only, $15"], { required: true, key: "service", points: [45, 70, 15], save: "service_type" }),
        ],
      },
      {
        title: "Additional services",
        fields: [
          many("Add-ons", ["Teeth brushing, $10", "De-shedding, $20", "Flea bath, $15", "Nail grinding, $10"], { key: "addons", points: [10, 20, 15, 10] }),
          { kind: "calc", label: "Estimated price", key: "estimate", formula: "{service} + if({service} == 15, 0, {size}) + ifempty({addons}, 0)", format: "money", currency: "USD" },
          one("Is your pet's coat matted?", ["No", "Slightly matted", "Heavily matted", "Not sure"]),
          long("Behavior or health information we should know about"),
        ],
      },
      {
        title: "Your details",
        fields: [
          fullName(),
          email("Email"),
          phone("Phone", { required: true }),
        ],
      },
    ],
    submit: "Request appointment",
    end: { title: "Your appointment request has been received", text: "We will contact you within one business day to set a time. The final price depends on coat condition." },
  }),
  tpl("pets.boarding", "pets", "Pet boarding reservation", ["booking", "order"], "Reserve boarding stays with vaccine records and a deposit.", {
    cats: "reservation deposit",
    teams: "operations",
    added: ADDED,
    pages: [
      {
        title: "Your stay",
        fields: [
          range("Drop-off and pick-up dates", { required: true }),
          num("Number of nights", { required: true, min: 1, key: "nights", half: true }),
          num("Number of pets", { required: true, min: 1, max: 6, key: "pets", half: true }),
          one("Room", ["Standard suite, $45 a night", "Deluxe suite with webcam, $60 a night", "Cat condo, $30 a night"], { required: true, key: "room", points: [45, 60, 30] }),
          { kind: "calc", label: "Estimated total", key: "total", formula: "{room} * {pets} * {nights}", format: "money", currency: "USD" },
        ],
      },
      {
        title: "Your pets",
        fields: [
          text("Pet names and breeds", { required: true }),
          files("Vaccine records", { required: true }),
          long("Feeding, medicine and care instructions"),
        ],
      },
      {
        title: "Your details",
        fields: [
          fullName(),
          email("Email"),
          phone("Phone", { required: true }),
          text("Emergency contact name and phone"),
          { kind: "payment", label: "Deposit payment", amount: 50, currency: "USD" },
        ],
      },
    ],
    submit: "Submit reservation",
    end: ["Your reservation request has been received", "We will confirm your dates within one business day. Your deposit will be applied to your bill."],
  }),
  tpl("pets.pet-sitting", "pets", "Pet sitting booking", ["booking", "lead"], "Collect the dates, pets and care needed at each daily visit.", {
    cats: "booking",
    teams: "sales operations",
    added: ADDED,
    pages: [
    { title: "Your pets", fields: [
      range("Dates care is needed", { required: true }),
      many("Types of pets at home", ["Dogs", "Cats", "Birds", "Fish", "Small animals", "Reptiles"], { required: true }),
      times("Care needed at each visit", ["Feeding", "Walk", "Medication", "Play time"], ["Morning", "Midday", "Evening", "Overnight"], { required: true, key: "visits" }),
      one("How will your sitter access your home?", ["Key provided in advance", "Lockbox", "Door code", "Someone will be at home"]),
    ] },
    { title: "Your details", fields: [address("Home address", { required: true }), fullName(), email("Email"), phone("Phone", { required: true })] },
  ],
    submit: "Request pet sitter",
    end: { title: "Your pet sitting request has been received", text: "We will contact you to arrange to meet your pets before the first visit." },
  }),

  // Hospitality: hotels and vacation rentals
  tpl("hospitality.room-reservation", "hospitality", "Hotel room reservation", ["booking"], "Collect room requests with dates, guest numbers and special requests.", {
    cats: "reservation",
    teams: "operations sales",
    subs: "hotels",
    added: ADDED,
    pages: [
      {
        title: "Your stay",
        fields: [
          range("Check-in and check-out dates", { required: true }),
          num("Number of adults", { required: true, min: 1, max: 8, half: true }),
          num("Number of children", { min: 0, max: 6, half: true }),
          one("Room type", ["King room", "Two queen beds", "Suite", "Accessible room"], { required: true, save: "room_type" }),
          time("Expected arrival time"),
          many("Special requests", ["Early check-in", "Late check-out", "Crib", "Quiet room", "High floor", "Parking"]),
          text("Rate or promo code"),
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
    submit: "Request room",
    end: ["Your room request has been received", "We will email your confirmation and rate within a few hours."],
  }),
  tpl("hospitality.group-rate-callback", "hospitality", "Group rate callback", ["lead", "request"], "Collect room block requests from weddings, teams and tours for a sales call.", {
    cats: "callback quote",
    teams: "sales",
    subs: "hotels",
    added: ADDED,
    fields: [
      company("Company or group name"),
      one("Type of group", ["Wedding", "Sports team", "Business", "Tour group", "Family reunion", "Other"], { required: true, save: "group_type" }),
      num("Number of rooms needed each night", { key: "rooms_needed_each_night", required: true, min: 5, save: "rooms" }),
      range("Dates of stay"),
      yesno("Do you need a meeting or event space?"),
      one("Best time to call", DAYPART, { required: true }),
      fullName(),
      email("Email"),
      phone("Phone", { required: true }),
    ],
    submit: "Request a call",
    end: ["Your call request has been received", "Our group sales team will call at the time you selected."],
  }),
  tpl("hospitality.rental-inquiry", "hospitality", "Vacation rental inquiry", ["booking", "lead"], "Collect dates, guest numbers and trip details from visitors interested in a rental.", {
    cats: "rental reservation",
    teams: "sales operations",
    subs: "vacation-rentals",
    added: ADDED,
    pages: [
      {
        title: "Your stay",
        fields: [
          text("Property of interest", { placeholder: "Name or listing link" }),
          range("Preferred dates", { required: true }),
          num("Number of guests", { required: true, min: 1 }),
          one("Are your dates flexible?", ["Yes, by a few days", "No, these dates only"]),
        ],
      },
      {
        title: "Trip details",
        fields: [
          yesno("Will you be bringing pets?", { key: "bringing_pets" }),
          text("Pet type and size", { show: when("Will you be bringing pets?", "is", true) }),
          one("Purpose of your trip", ["Family vacation", "Trip with friends", "Business trip", "Event or wedding", "Other"]),
          long("Questions for the host"),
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
    submit: "Check availability",
    end: ["Thank you for your inquiry", "We will check availability and send a quote within one business day."],
  }),
  tpl("hospitality.guest-check-in", "hospitality", "Rental guest check-in", ["registration", "intake"], "Collect guest names, ID and signed house rules before arrival.", {
    cats: "rental registration terms",
    teams: "operations",
    subs: "vacation-rentals",
    added: ADDED,
    pages: [
      {
        title: "Main guest",
        fields: [
          fullName("Main guest name"),
          email("Email"),
          phone("Phone", { required: true }),
        ],
      },
      {
        title: "Your stay",
        fields: [
          range("Stay dates", { required: true }),
          time("Arrival time", { required: true }),
          num("Number of guests", { required: true, min: 1 }),
          long("Names of all guests", { required: true }),
        ],
      },
      {
        title: "House rules",
        fields: [
          file("Photo ID of the main guest", { required: true }),
          text("Car make and license plate"),
          agree("I agree to the house rules: no parties, quiet hours after 10 pm and no smoking."),
          sign("Signature"),
        ],
      },
    ],
    submit: "Complete check-in",
    end: ["Your check-in is complete", "We will send the door code and directions the day before you arrive."],
  }),

  // Food: restaurants
  tpl("food.private-dining", "food", "Private dining booking", ["booking", "order", "lead"], "Take private room bookings with menu and drink preferences and a deposit.", {
    cats: "reservation deposit",
    teams: "sales operations",
    subs: "restaurants",
    added: ADDED,
    intro: "The deposit holds the room. If the date is taken, we refund it in full.",
    pages: [
      {
        title: "Your event",
        fields: [
          date("Preferred date", { required: true, half: true }),
          time("Start time", { required: true, half: true }),
          num("Number of guests", { required: true, min: 8, max: 60, save: "guests" }),
          drop("Occasion", ["Birthday", "Business dinner", "Rehearsal dinner", "Anniversary", "Holiday party", "Other"]),
          one("Menu", ["Set menu", "Family style", "Passed appetizers", "Not sure yet"], { required: true }),
          one("Drinks", ["Pay per drink", "Open bar package", "Wine pairing", "No alcohol"]),
          many("Dietary needs", DIET),
        ],
      },
      {
        title: "Your details",
        fields: [
          fullName(),
          email("Email"),
          phone("Phone", { required: true }),
          { kind: "payment", label: "Deposit payment", amount: 200, currency: "USD" },
        ],
      },
    ],
    submit: "Submit booking request",
    end: ["Your booking request has been received", "We will confirm the room and menu within one business day."],
  }),
  tpl("food.cooking-class", "food", "Cooking class booking", ["registration", "order"], "Sell seats in cooking classes with an optional wine pairing.", {
    cats: "class payment",
    teams: "operations marketing",
    subs: "restaurants",
    added: ADDED,
    intro: "Every class is $85 a seat and ends with dinner at the table.",
    pages: [
      {
        title: "Your class",
        fields: [
          drop("Class", ["Fresh pasta", "Knife skills", "Sushi basics", "French bistro", "Date night for two"], { required: true, save: "class" }),
          date("Class date", { required: true }),
          num("Number of seats", { required: true, min: 1, max: 12, key: "seats" }),
          one("Would you like to add the wine pairing?", ["Yes, $20 a seat", "No"], { required: true, key: "wine", points: [20, 0] }),
          many("Dietary needs", DIET),
          { kind: "calc", label: "Total", key: "total", formula: "{seats} * (85 + {wine})", format: "money", currency: "USD" },
        ],
      },
      {
        title: "Your details",
        fields: [
          fullName(),
          email("Email"),
          phone(),
          { kind: "payment", label: "Payment", from: "total", currency: "USD" },
        ],
      },
    ],
    submit: "Book seats",
    end: ["Your class booking is confirmed", "Your receipt and class details will be sent by email."],
  }),

  // Fitness: studios and personal training
  tpl("fitness.class-pack", "fitness", "Class pack purchase", ["order", "registration"], "Sell class packs for personal use or as gifts, with the waiver agreed in advance.", {
    cats: "class order",
    teams: "sales operations",
    subs: "studios",
    added: ADDED,
    pages: [
      {
        title: "Class pack",
        fields: [
          one("Class pack options", ["5 classes, $90", "10 classes, $170", "20 classes, $320", "Unlimited for a month, $150"], { required: true, key: "pack", points: [90, 170, 320, 150], save: "plan" }),
          one("Who is this class pack for?", ["Myself", "Gift for someone else"], { key: "who_is_it_for", required: true }),
          text("Recipient's name", { show: when("Who is this class pack for?", "is", "Gift for someone else") }),
          email2("Recipient's email", { show: when("Who is this class pack for?", "is", "Gift for someone else") }),
          many("Classes you plan to take", ["Yoga", "Pilates", "Barre", "Cycling", "Meditation"]),
          date("Start date"),
        ],
      },
      {
        title: "Your details",
        fields: [
          fullName(),
          email("Email"),
          phone(),
          agree("I agree to the studio policies and waiver."),
          { kind: "calc", label: "Total", key: "total", formula: "{pack}", format: "money", currency: "USD" },
          { kind: "payment", label: "Payment", from: "total", currency: "USD" },
        ],
      },
    ],
    submit: "Complete purchase",
    end: ["Your class pack is ready", "Your classes are on your account. We will contact you within one business day to arrange your first one."],
  }),
  tpl("fitness.private-session", "fitness", "Private session booking", ["booking", "lead"], "Book private yoga and Pilates sessions at the studio, at home or online.", {
    cats: "appointment class",
    teams: "teachers sales",
    subs: "studios",
    added: ADDED,
    fields: [
      one("Session", ["Private yoga", "Private Pilates", "Partner session", "Small group of 3 to 5"], { required: true, save: "service_type" }),
      one("Preferred location", ["At the studio", "At my home", "Online"], { key: "where", required: true }),
      address("Your address", { show: when("Preferred location", "is", "At my home") }),
      one("Session length", ["45 minutes", "60 minutes", "75 minutes"], { key: "length" }),
      many("Goals", ["Flexibility", "Strength", "Better posture", "Stress relief", "Foundational skills", "Advanced practice"]),
      one("Experience level", ["Beginner", "Some experience", "Regular practice"], { key: "experience" }),
      fullName(),
      email("Email"),
      phone(),
    ],
    submit: "Request session",
    end: { title: "Your session request has been received", text: "Your instructor will contact you to set a time." },
  }),
  tpl("fitness.trainer-callback", "fitness", "Personal trainer callback", ["lead", "request"], "Let people request a call from a trainer about their goals, schedule and budget.", {
    cats: "callback consultation",
    teams: "sales",
    subs: "personal-training",
    added: ADDED,
    fields: [
      one("Main goal", ["Lose weight", "Build muscle", "Train for a sport or event", "Improve everyday mobility", "Maintain a consistent routine"], { required: true, save: "goal" }),
      one("Where would you like to train?", ["At the gym", "At home", "Online", "Not sure"]),
      one("Sessions per week", ["1", "2", "3 or more"]),
      one("Monthly budget", ["Under $200", "$200–$400", "$400–$600", "Over $600"], { save: "budget" }),
      many("Best time to call", DAYPART, { required: true }),
      fullName(),
      email("Email"),
      phone("Phone", { required: true }),
    ],
    submit: "Request a call",
    end: ["Your call request has been received", "A trainer will call at the time you selected, usually within one business day."],
  }),

  // Education: tutoring
  tpl("education.test-prep-callback", "education", "Test prep callback", ["lead", "request"], "Let students or parents request an advisor's call to plan SAT, ACT or grad school test prep.", {
    cats: "callback class",
    teams: "sales teachers",
    subs: "tutoring",
    added: ADDED,
    fields: [
      drop("Test you are preparing for", ["SAT", "ACT", "PSAT", "AP exams", "GRE", "GMAT", "LSAT", "Other"], { required: true, save: "test" }),
      date("Test date"),
      num("Most recent score", { min: 0, half: true }),
      num("Target score", { min: 0, half: true }),
      one("Format", ["One-on-one", "Small group", "Online", "Not sure"]),
      one("Best time to call", DAYPART, { required: true }),
      fullName("Parent or student name"),
      email("Email"),
      phone("Phone", { required: true }),
    ],
    submit: "Request a call",
    end: ["Your call request has been received", "A test preparation advisor will call to plan the right course."],
  }),
  tpl("education.music-lessons", "education", "Music lesson booking", ["booking", "lead"], "Let families book weekly music lessons and see the monthly price in advance.", {
    cats: "class booking calculator",
    teams: "teachers sales",
    subs: "tutoring",
    added: ADDED,
    pages: [
      {
        title: "Student details",
        fields: [
          drop("Instrument", ["Piano", "Guitar", "Voice", "Violin", "Drums", "Ukulele", "Other"], { required: true, save: "instrument" }),
          text("Student name", { required: true, half: true }),
          num("Student age", { min: 3, max: 99, half: true }),
          one("Experience", ["Beginner", "Under a year", "1 to 3 years", "Over 3 years"]),
        ],
      },
      {
        title: "Lessons",
        fields: [
          one("Lesson length", ["30 minutes, $35", "45 minutes, $50", "60 minutes, $65"], { required: true, key: "length", points: [35, 50, 65] }),
          one("Lessons per week", ["1", "2"], { required: true, key: "per_week", points: [1, 2] }),
          { kind: "calc", label: "Monthly cost", key: "monthly", formula: "{length} * {per_week} * 4", format: "money", currency: "USD" },
          one("Lesson location", ["At the studio", "At home", "Online"]),
        ],
      },
      {
        title: "Your details",
        fields: [
          fullName("Parent or adult student name"),
          email("Email"),
          phone(),
        ],
      },
    ],
    submit: "Request lessons",
    end: { title: "Your lesson request has been received", text: "We will contact you to set a weekly time and match you with a teacher." },
  }),

  // Sports
  tpl("sports.court-booking", "sports", "Court booking", ["booking", "order"], "Let players book and pay for courts by the hour, with equipment rental.", {
    cats: "booking rental payment",
    teams: "operations",
    added: ADDED,
    pages: [
      {
        title: "Court details",
        fields: [
          one("Sport", ["Tennis", "Pickleball", "Badminton", "Basketball", "Squash"], { required: true }),
          one("Court", ["Indoor", "Outdoor", "No preference"]),
          date("Preferred date", { required: true, half: true }),
          time("Start time", { required: true, half: true }),
          num("Number of hours", { required: true, min: 1, max: 4, key: "hours", half: true }),
          num("Number of players", { min: 1, max: 8, half: true }),
          many("Equipment rental", ["Racquets or paddles, $5", "Ball machine, $15", "Can of balls, $3"], { key: "gear", points: [5, 15, 3] }),
        ],
      },
      {
        title: "Your details",
        fields: [
          one("Are you a member?", ["Yes, $15 an hour", "No, $30 an hour"], { required: true, key: "rate", points: [15, 30] }),
          text("Member number", { show: when("rate", "is", "Yes, $15 an hour") }),
          fullName(),
          email("Email"),
          phone(),
          { kind: "calc", label: "Total", key: "total", formula: "{rate} * {hours} + ifempty({gear}, 0)", format: "money", currency: "USD" },
          { kind: "payment", label: "Payment", from: "total", currency: "USD" },
        ],
      },
    ],
    submit: "Book court",
    end: ["Your court is booked", "We have emailed your receipt and court number."],
  }),

  // Creative: photography
  tpl("creative.photo-session", "creative", "Photo session booking", ["booking", "lead", "order"], "Book portrait, family and headshot sessions with a retainer.", {
    cats: "booking deposit",
    teams: "sales founders",
    subs: "photography",
    added: ADDED,
    pages: [
      {
        title: "Your session",
        fields: [
          one("Session", ["Portrait, $250", "Family, $350", "Couples or engagement, $300", "Newborn, $400", "Headshots, $200"], { required: true, key: "session", points: [250, 350, 300, 400, 200], save: "service_type" }),
          many("Add-ons", ["Extra 30 minutes, $75", "Hair and makeup, $120", "Printed album, $200"], { key: "addons", points: [75, 120, 200] }),
          { kind: "calc", label: "Estimated total", key: "total", formula: "{session} + ifempty({addons}, 0)", format: "money", currency: "USD" },
          one("Location", ["Our studio", "Outdoors", "Your home", "Not sure yet"]),
          num("Number of people in the photos", { min: 1 }),
          date("Preferred date"),
          long("Ideas for the session", { placeholder: "Outfits, mood or example photos" }),
        ],
      },
      {
        title: "Your details",
        fields: [
          fullName(),
          email("Email"),
          phone(),
          { kind: "payment", label: "Pay the $100 retainer", amount: 100, currency: "USD" },
        ],
      },
    ],
    submit: "Request session",
    end: { title: "Your session request has been received", text: "We have received your retainer. We will contact you within one business day to set a time and send a preparation guide." },
  }),

  // Automotive
  tpl("automotive.car-rental", "automotive", "Car rental reservation", ["booking", "order"], "Reserve rental cars with a daily rate, extras and a live total.", {
    cats: "rental reservation calculator",
    teams: "sales operations",
    added: ADDED,
    pages: [
      {
        title: "Rental details",
        fields: [
          text("Pick-up location", { required: true }),
          range("Pick-up and return dates", { required: true }),
          num("Number of rental days", { required: true, min: 1, key: "days" }),
          one("Vehicle type", ["Economy, $45 a day", "Midsize, $55 a day", "SUV, $85 a day", "Minivan, $95 a day", "Pickup truck, $90 a day"], { required: true, key: "car", points: [45, 55, 85, 95, 90], save: "car_class" }),
          many("Extras", ["Child seat, $10 a day", "Additional driver, $12 a day", "Roadside assistance, $8 a day"], { key: "extras", points: [10, 12, 8] }),
          one("Driver's age", ["25 or older", "21 to 24, adds $25 a day"], { required: true, key: "age", points: [0, 25] }),
          { kind: "calc", label: "Estimated total", key: "total", formula: "({car} + ifempty({extras}, 0) + {age}) * {days}", format: "money", currency: "USD" },
        ],
      },
      {
        title: "Driver details",
        fields: [
          fullName("Driver's name"),
          email("Email"),
          phone("Phone", { required: true }),
          file("Driver's license", { required: true }),
          text("Flight number", { placeholder: "Allows us to track delays" }),
        ],
      },
    ],
    submit: "Reserve vehicle",
    end: ["Your reservation request has been received", "We will email your confirmation and pick-up details."],
  }),

  // Events: venues and party rentals
  tpl("events.venue-tour", "events", "Venue tour booking", ["booking", "lead"], "Let visitors select the times they are available to tour the venue.", {
    cats: "appointment lead-generation", teams: "sales events", subs: "venues", added: ADDED,
    parts: [
      ["The tour", times("Preferred tour times", ["Wed", "Thu", "Fri", "Sat"], ["10 am", "1 pm", "4 pm", "6 pm"], { required: true })],
      ["Your event",
        one("Type of event", ["Wedding", "Party", "Corporate event", "Other"], { required: true }), slider("Expected number of guests", 10, 500, { step: 10 }),
        date("Event date, if known"),
      ],
      ["Your information", fullName(), email("Email"), phone()],
    ],
    submit: "Request tour", end: { title: "Your tour request has been received", text: "Our events team will contact you within one business day to arrange your tour." },
  }),
  tpl("events.party-rental", "events", "Party rental order", ["order", "request"], "Rent tables, chairs and tents with a live total and deposit.", {
    cats: "rental order deposit",
    teams: "sales operations",
    added: ADDED,
    pages: [
      {
        title: "Your order",
        fields: [
          num("Round tables, $12 each", { min: 0, key: "tables", half: true }),
          num("Chairs, $3 each", { min: 0, key: "chairs", half: true }),
          num("Linens, $8 each", { min: 0, key: "linens", half: true }),
          one("Tent", ["No tent", "20 by 20 ft, $350", "20 by 40 ft, $600", "40 by 60 ft, $1,200"], { key: "tent", points: [0, 350, 600, 1200] }),
          many("Extras", ["String lights, $75", "Dance floor, $400", "Patio heaters, $90"], { key: "extras", points: [75, 400, 90] }),
          one("Delivery", ["Delivery and setup, $150", "Customer pickup"], { required: true, key: "delivery", points: [150, 0] }),
          {
            kind: "calc",
            label: "Estimated total",
            key: "total",
            formula: "ifempty({tables}, 0) * 12 + ifempty({chairs}, 0) * 3 + ifempty({linens}, 0) * 8 + ifempty({tent}, 0) + ifempty({extras}, 0) + {delivery}",
            format: "money",
            currency: "USD",
          },
          { kind: "calc", label: "Deposit due today", key: "deposit", formula: "round({total} * 0.3)", format: "money", currency: "USD" },
        ],
      },
      {
        title: "Event details",
        fields: [
          range("Rental dates", { required: true }),
          address("Event address", { show: when("delivery", "is", "Delivery and setup, $150") }),
          fullName(),
          email("Email"),
          phone("Phone", { required: true }),
          { kind: "payment", label: "Deposit payment", from: "deposit", currency: "USD" },
        ],
      },
    ],
    submit: "Reserve rental",
    end: ["Your rental is reserved", "We will email a final invoice and delivery window within one business day."],
  }),

  // Finance
  tpl("finance.advisor-callback", "finance", "Advisor callback", ["lead", "request"], "Let prospects request a call from a financial advisor at a convenient time.", {
    cats: "callback consultation",
    teams: "sales",
    added: ADDED,
    fields: [
      many("What would you like to discuss?", ["Retirement", "Investing", "College savings", "Taxes", "Insurance", "Estate planning", "Other"], { required: true }),
      one("Investable assets", ["Under $100,000", "$100,000–$500,000", "$500,000–$1 million", "Over $1 million", "Prefer not to say"], { save: "assets" }),
      yesno("Do you currently work with a financial advisor?", { key: "do_you_work_with_an" }),
      date("Best day to call", { half: true }),
      drop("Best time to call", DAYPART, { required: true, half: true }),
      fullName(),
      email("Email"),
      phone("Phone", { required: true }),
    ],
    submit: "Request a call",
    end: ["Your call request has been received", "An advisor will call on the day and time you selected."],
  }),
];
