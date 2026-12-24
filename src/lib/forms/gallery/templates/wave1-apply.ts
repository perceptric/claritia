// Wave 1, apply and join: memberships, enrollment, volunteers, grants, tenants, vendors, job applications, patient
// intake, project briefs and client onboarding, across coaching, creative, architecture, media, education, health,
// legal, faith, sports, government, security, agriculture and real estate.
import { fullName, email, phone, company, website, jobTitle, address, country, text, long, num, money, url, phone2, one, many, drop, rank, yesno, agree, matrix, scale, date, time, range, file, files, sign, products, pay, when, BUDGET, HEARD, CONTACT_PREF, DAYPART, go, tpl, photo, rows, statement, medications, allergies } from "./build.ts";
import { calc } from "./calcKit.ts";

const ADDED = "2026-11-03";

const CARE_PROGRAMS = ["Infant", "Toddler", "Preschool", "Before and after school"];
const IMMIGRATION_HISTORY = ["Denied a visa or entry to the US", "Stayed past the date on a visa", "Been in immigration court or deported", "Been arrested or charged with a crime", "None of these"];

export const WAVE1_APPLY = [
  // Coaching
  tpl("coaching.new-client-intake", "coaching", "New client intake", ["intake"], "Goals, history and logistics before the first coaching session.", {
    cats: "client-onboarding intake",
    teams: "founders operations",
    added: ADDED,
    intro: "A few questions so our first session can start with you.",
    pages: [
      {
        title: "Your goals",
        fields: [
          long("What do you want to change in the next 6 months?", { required: true }),
          many("Areas to focus on", ["Career", "Leadership", "Business", "Health and energy", "Relationships", "Money", "Confidence"], { required: true, save: "focus_areas" }),
          long("What has gotten in the way so far?"),
          yesno("Have you worked with a coach before?"),
          long("What worked and what didn't?", { show: when("Have you worked with a coach before?", "is", true) }),
          scale("How ready are you to make changes now?", "Not yet", "Fully ready"),
          one("Session format", ["Video call", "Phone", "In person"], { save: "session_format" }),
          many("Best times for sessions", DAYPART),
        ],
      },
      { title: "About you", fields: [fullName(), email("Email"), phone(), jobTitle("What do you do for work?")] },
    ],
    submit: "Send my intake",
    end: ["Thanks, you're all set", "Your coach will read this before your first session."],
  }),
  tpl("coaching.program-application", "coaching", "Coaching program application", ["application", "lead"], "Screen applicants for a coaching program before the first call.", {
    cats: "application enrollment qualify",
    teams: "sales founders",
    added: ADDED,
    intro: "Tell us where you are and where you want to go. It takes about five minutes.",
    fields: [
      one("What best describes you?", ["Employee", "Manager or leader", "Business owner", "Freelancer", "Between roles"], { required: true, save: "client_type" }),
      long("Where are you now, and where do you want to be in a year?", { required: true }),
      one("Biggest challenge right now", ["Clarity on direction", "Time and focus", "Growing a business", "Leading a team", "Confidence", "Other"], { required: true }),
      yesno("Can you commit about 2 hours a week?", { required: true }),
      one("How soon do you want to start?", ["This month", "Within 3 months", "Later this year"], { save: "timeline" }),
      one("Investment you're ready to make", ["Under $1,000", "$1,000–$3,000", "$3,000–$7,500", "Over $7,500"], { save: "budget" }),
      fullName(),
      email("Email"),
      phone(),
    ],
    submit: "Apply",
    end: { title: "Thanks for applying", text: "We'll reach out within one business day to set up a short call to see if the program fits." },
  }),

  // Creative
  tpl("creative.video-brief", "creative", "Video project brief", ["request", "intake"], "Scope a video project: purpose, length, extras and deadline.", {
    cats: "brief quote",
    teams: "sales operations",
    subs: "video",
    added: ADDED,
    pages: [
      {
        title: "The project",
        fields: [
          one("Type of video", ["Brand film", "Product video", "Testimonial", "Event coverage", "Social clips", "Training", "Other"], { required: true, save: "video_type" }),
          long("What should viewers do or feel after watching?", { required: true }),
          many("Where will it be shown?", ["Website", "Social media", "Paid ads", "TV", "Internal", "Event screen"]),
        ],
      },
      {
        title: "Details",
        fields: [
          one("Final length", ["Under 30 seconds", "30 to 90 seconds", "2 to 5 minutes", "Longer"]),
          many("Extras needed", ["Script writing", "Actors or voiceover", "Drone shots", "Music licensing", "Subtitles", "Motion graphics"]),
          date("Delivery deadline", { required: true }),
          one("Budget", ["Under $2,500", "$2,500–$10,000", "$10,000–$25,000", "Over $25,000"], { save: "budget" }),
          files("Reference videos or brand files"),
          fullName(),
          email("Email"),
          company(),
        ],
      },
    ],
    submit: "Send brief",
    end: ["Thanks for the brief", "We'll send a quote and a rough plan within two business days."],
  }),

  // Architecture and design
  tpl("architecture.design-brief", "architecture", "Home design brief", ["intake", "request"], "Rooms, style and priorities for a new home or remodel.", {
    cats: "brief questionnaire",
    teams: "operations founders",
    added: ADDED,
    pages: [
      {
        title: "The project",
        fields: [
          fullName(),
          email("Email"),
          one("Project type", ["New home", "Addition", "Full remodel", "Kitchen or bath", "Outdoor space"], { required: true, save: "project_type" }),
          num("Bedrooms you need", { min: 0, half: true }),
          num("Bathrooms you need", { min: 0, half: true }),
          many("Rooms and spaces you want", ["Home office", "Open kitchen", "Mudroom", "Guest suite", "Gym", "Media room", "Workshop", "Covered patio"]),
        ],
      },
      {
        title: "Style and priorities",
        fields: [
          many("Styles you like", ["Modern", "Farmhouse", "Traditional", "Mid-century", "Craftsman", "Minimal", "Not sure"]),
          rank("Rank your priorities", ["Natural light", "Storage", "Energy efficiency", "Low upkeep", "Room for guests", "Outdoor living"]),
          long("What don't you like about your current home?"),
          files("Photos or sketches you like"),
        ],
      },
    ],
    submit: "Send my brief",
    end: ["Brief received", "Your architect will review it before your first design meeting."],
  }),
  tpl("architecture.project-intake", "architecture", "Architecture project intake", ["lead", "intake"], "Mark the services you need, then the site and the budget.", {
    cats: "intake client-onboarding brief", teams: "sales founders", added: ADDED, comes: "multi",
    parts: [
      ["Services",
        matrix("Which services do you need?", ["Concept drawings", "Permit drawings", "Interior design", "Finding a builder", "Visits during the build"], ["Yes", "No", "Let's talk"], { required: true }),
      ],
      ["The project",
        text("What are you building?", { required: true }), num("Rough size (square feet)", { half: true }), money("Construction budget", { half: true }),
        date("When should work start?"),
      ],
      ["You", address("Site address", { required: true }), fullName(), email("Email"), phone(), company()],
    ],
    submit: "Send my project",
    end: { title: "Thanks", text: "We'll reach out within one business day to set up a first call with our team." },
  }),

  // Media
  tpl("media.contributor-application", "media", "Contributor application", ["application"], "Find freelance writers by beat, samples and a first pitch.", {
    cats: "job-application application vendor",
    teams: "operations recruiting",
    added: ADDED,
    fields: [
      fullName(),
      email("Email"),
      url("Portfolio or clips page"),
      many("Topics you cover", ["News", "Business", "Technology", "Culture", "Food", "Travel", "Health", "Sports", "Opinion"], { required: true, save: "beats" }),
      many("Formats", ["Articles", "Reported features", "Newsletters", "Podcasts", "Video", "Photography"]),
      one("Years of experience", ["Under 1", "1 to 3", "4 to 7", "8 or more"]),
      one("How often could you contribute?", ["Weekly", "A few times a month", "Monthly", "Now and then"]),
      files("Two or three writing samples", { required: true }),
      long("Pitch us one story", { required: true }),
    ],
    submit: "Apply",
    end: ["Application received", "Our editors review new contributors every two weeks."],
  }),
  tpl("media.advertiser-brief", "media", "Advertiser brief", ["request", "lead"], "Take sponsor briefs with goals, audience, run dates and budget.", {
    cats: "brief sponsorship",
    teams: "sales",
    added: ADDED,
    pages: [
      {
        title: "Your campaign",
        fields: [
          many("Placements you want", ["Newsletter sponsorship", "Sponsored article", "Podcast ad", "Display ads", "Social posts", "Event sponsorship"], { required: true, save: "placements" }),
          one("Main goal", ["Brand awareness", "Website visits", "Sign-ups or leads", "Sales", "Event attendance"], { required: true }),
          long("Who do you want to reach?"),
          range("Run dates", { required: true }),
          one("Budget", BUDGET, { save: "budget" }),
          files("Brand guidelines or creative"),
        ],
      },
      {
        title: "About you",
        fields: [
          fullName(),
          email(),
          company(undefined, { required: true, half: true }),
          website(undefined, { half: true }),
        ],
      },
    ],
    submit: "Send my brief",
    end: { title: "Thanks for the brief", text: "We'll reach out within one business day to set up a call to plan the campaign with our ad team." },
  }),

  // Education
  tpl("education.childcare-enrollment", "education", "Childcare enrollment", ["application", "registration"], "Enroll children with schedules, contacts and care needs.", {
    version: 2,
    phi: true,
    cats: "enrollment application",
    teams: "teachers operations",
    subs: "childcare",
    added: ADDED,
    cover: { title: "Enroll your child", text: "About 10 minutes. Have your child's doctor and immunization details ready.", button: "Start" },
    resume: true,
    copy: true,
    pages: [
      {
        title: "Your child",
        fields: [
          text("Child's full name", { required: true }),
          date("Child's date of birth", { required: true }),
          one("Program", CARE_PROGRAMS, { required: true, save: "program" }),
          one("How many children are you enrolling?", ["1", "2", "3 or more"], { required: true, key: "children", points: [1, 2, 3] }),
        ],
      },
      {
        title: "Parents",
        fields: [
          fullName("Parent or guardian name"),
          email("Email"),
          phone("Phone", { required: true }),
          address("Home address", { required: true }),
          one("Relationship to the child", ["Mother", "Father", "Guardian", "Other"]),
          text("Second parent or guardian name"),
          phone2("Second parent or guardian phone"),
        ],
        skip: go("children", "is", "1", "Health and allergies"),
      },
      {
        title: "Second child",
        fields: [
          text("Second child's full name", { required: true }),
          date("Second child's date of birth", { required: true }),
          one("Second child's program", CARE_PROGRAMS, { required: true }),
          long("Other children's names, birth dates and programs", { show: when("children", "is", "3 or more") }),
        ],
      },
      {
        title: "Health and allergies",
        fields: [
          yesno("Any allergies?", { required: true }),
          long("Allergies and what to do if there's a reaction", { required: true, show: when("Any allergies?", "is", true) }),
          long("Medical conditions or daily medicines"),
          text("Doctor's name and phone"),
          yesno("Are immunizations up to date?"),
          file("Immunization record"),
        ],
      },
      {
        title: "Schedule",
        fields: [
          many("Days needed", ["Mon", "Tue", "Wed", "Thu", "Fri"], { required: true }),
          one("Schedule", ["Full day", "Half day mornings", "Half day afternoons"], { required: true }),
          date("Start date", { required: true }),
          time("Usual drop-off time", { half: true }),
          time("Usual pickup time", { half: true }),
        ],
      },
      {
        title: "Pickup and consent",
        fields: [
          long("Other people allowed to pick up", { placeholder: "Name, relationship and phone for each" }),
          text("Emergency contact name", { required: true, half: true }),
          phone2("Emergency contact phone", { required: true, half: true }),
          yesno("May we include your child in photos we share with families?"),
          agree("If I can't be reached, staff may get emergency medical care for my child."),
          agree("I've read the parent handbook and agree to its policies."),
          sign("Parent or guardian signature"),
        ],
      },
      {
        title: "Deposit",
        fields: [
          one("How would you like to be billed?", ["Weekly", "Every two weeks", "Monthly"], { required: true }),
          { kind: "calc", label: "Deposit today, $100 a child", key: "deposit", formula: "{children} * 100", format: "money", currency: "USD" },
          { kind: "payment", label: "Pay the deposit", from: "deposit", currency: "USD" },
        ],
      },
    ],
    submit: "Send and pay the deposit",
    end: ["Application received", "We'll confirm a spot or add you to the waitlist within a week."],
  }),
  tpl("education.course-enrollment", "education", "Course enrollment", ["registration", "order"], "Enroll students in a course and take payment in one step.", {
    version: 2,
    cats: "enrollment registration payment",
    teams: "teachers operations",
    subs: "online-courses",
    added: ADDED,
    resume: true,
    pages: [
      {
        title: "Course",
        fields: [
          one("Course", ["Beginner course ($199)", "Intermediate course ($299)", "Advanced course ($399)"], { required: true, key: "course", points: [199, 299, 399], save: "course" }),
          one("Format", ["Live online", "Self-paced"], { required: true }),
          long("What do you hope to get from the course?"),
        ],
      },
      {
        title: "Level check",
        fields: [
          one("Experience with the subject", ["None", "Some", "A lot"], { required: true }),
          yesno("Have you taken a course like this before?"),
          scale("How sure are you of the basics?", "Not at all", "Very sure"),
          num("Hours a week you can study", { min: 1, max: 40 }),
        ],
      },
      {
        title: "About you",
        fields: [fullName(), email("Email"), phone(), company("Company or school"), drop("How did you hear about us?", HEARD)],
        skip: go("Format", "is", "Self-paced", "Payment"),
      },
      {
        title: "Schedule",
        fields: [
          many("Class times that work for you", ["Weekday mornings", "Weekday evenings", "Saturdays"], { required: true }),
          text("Your time zone", { required: true, placeholder: "Eastern Time" }),
          long("Class dates you know you'll miss"),
        ],
      },
      {
        title: "Payment",
        fields: [
          many("Add-ons", ["One-on-one coaching session ($75)", "Printed workbook ($25)", "Certificate of completion ($15)"], { key: "addons", points: [75, 25, 15] }),
          { kind: "calc", label: "Total", key: "total", formula: "ifempty({course}, 0) + ifempty({addons}, 0)", format: "money", currency: "USD" },
          agree("I agree to the course terms and refund policy."),
          { kind: "payment", label: "Pay for the course", from: "total", currency: "USD" },
        ],
      },
    ],
    submit: "Enroll",
    end: ["You're enrolled", "Your receipt and course access are on the way by email."],
  }),

  // Healthcare
  tpl("healthcare.pediatric-intake", "healthcare", "Pediatric patient intake", ["intake"], "Health history for a new child patient, filled in by a parent.", {
    phi: true,
    version: 2,
    cats: "patient-intake intake",
    teams: "care operations",
    subs: "clinics",
    added: ADDED,
    copy: true,
    pages: [
      {
        title: "Child and parent",
        fields: [
          text("Child's name", { required: true }), date("Child's date of birth", { required: true }), one("Child's sex", ["Female", "Male", "Another"], { required: true }),
          fullName("Parent or guardian"), one("Relationship to the child", ["Mother", "Father", "Grandparent", "Legal guardian", "Other"], { required: true }), email("Email"), phone("Phone", { required: true }),
          text("Second parent or guardian", { half: true }), phone2("Their phone", { half: true, key: "second_parent_phone" }),
          text("Others who may bring the child in", { placeholder: "Names and how they know the child" }),
        ],
      },
      {
        title: "Birth and growth",
        fields: [
          one("Born", ["On time", "Early", "Late", "Not sure"], { key: "birth_timing" }),
          text("How many weeks early?", { required: true, show: { key: "birth_timing", op: "is", value: "Early" } }),
          yesno("Any problems at birth or a stay in the NICU?"),
          text("What happened at birth?", { show: when("Any problems at birth or a stay in the NICU?", "is", true) }),
          yesno("Any worries about how your child talks, moves or learns?"),
        ],
      },
      {
        title: "Health history",
        fields: [
          many("Has your child had any of these?", ["Asthma", "Ear infections", "Eczema", "Heart problems", "Seizures", "Surgery or a hospital stay", "None of these"], { required: true }),
          ...medications("Does your child take any medications?", "Child's medications"), ...allergies("Does your child have any allergies?", "Child's allergies"),
          one("Are vaccines up to date?", ["Yes", "No", "Not sure"], { required: true }),
          photo("Vaccine record"),
          text("Last doctor or clinic"),
        ],
      },
      {
        title: "Insurance and consent",
        fields: [text("Child's insurance company"), text("Child's member ID", { half: true }), photo("Insurance card"), agree("I am this child's parent or legal guardian."), agree("I agree to my child being examined and treated by this practice."), sign("Parent or guardian signature", { key: "signature" }), date("Date signed", { required: true })],
      },
    ],
    submit: "Send this intake",
    end: ["Intake complete", "Thank you. We'll see you and your child at the visit."],
  }),
  tpl("healthcare.physical-therapy-intake", "healthcare", "Physical therapy intake", ["intake"], "Pain, injury details and goals before the first therapy visit.", {
    phi: true,
    version: 2,
    cats: "patient-intake intake",
    teams: "care",
    subs: "physical-therapy",
    added: ADDED,
    pages: [
      { title: "About you", fields: [fullName(), date("Date of birth", { required: true }), email("Email"), phone("Phone", { required: true }), text("Job or main daily activity")] },
      {
        title: "Your injury",
        fields: [
          many("Where is the pain?", ["Neck", "Shoulder", "Back", "Hip", "Knee", "Ankle or foot", "Wrist or hand", "Other"], { required: true }),
          one("How did it start?", ["Injury or fall", "Sports", "After surgery", "Slowly over time", "Not sure"], { required: true }),
          text("Which surgery, and when?", { required: true, show: when("How did it start?", "is", "After surgery") }),
          date("When did it start?"),
          scale("Pain right now", "No pain", "Worst pain", { required: true, min: 0, max: 10 }),
          scale("Pain on a bad day", "No pain", "Worst pain", { required: true, min: 0, max: 10 }),
          many("What is hard to do right now?", ["Walking", "Stairs", "Sleeping", "Lifting", "Sitting", "Work tasks", "Sports", "None of these"]),
          text("Treatment so far", { placeholder: "Injections, a brace, past therapy" }),
          file("X-ray, MRI or surgery notes"),
        ],
      },
      {
        title: "Before we treat you",
        fields: [
          many("Tell us if any of these apply", ["Pacemaker or implant", "Blood thinners", "Osteoporosis", "Cancer, now or in the past", "Diabetes", "Pregnant", "Fall in the last year", "None of these"], { required: true }),
          many("Any of these new or getting worse?", ["Numbness between the legs", "Loss of bladder or bowel control", "Weakness in both legs", "Fever with the pain", "Weight loss without trying", "None of these"], { required: true, key: "red_flags" }),
          statement("Call your doctor or go to the emergency room today. Don't wait for your therapy visit.", { show: { key: "red_flags", op: "any", value: ["Numbness between the legs", "Loss of bladder or bowel control", "Weakness in both legs"] } }),
          ...medications(),
        ],
      },
      {
        title: "Your plan",
        fields: [
          long("What do you want to get back to doing?", { required: true }),
          yesno("Did a doctor refer you?"),
          text("Referring doctor", { show: when("Did a doctor refer you?", "is", true) }),
          text("Insurance company", { half: true }), text("Member ID", { half: true }),
          agree("I agree to be examined and treated by a physical therapist."), sign("Signature"),
        ],
      },
    ],
    submit: "Send my intake",
    end: ["Intake complete", "Your therapist will review this before your first visit."],
  }),
  tpl("healthcare.home-care-assessment", "healthcare", "Home care needs assessment", ["intake", "lead"], "Learn a loved one's care needs before a home visit.", {
    phi: true,
    version: 2,
    cats: "patient-intake intake consultation",
    teams: "care sales",
    subs: "home-care",
    added: ADDED,
    pages: [
      {
        title: "Who needs care",
        fields: [
          one("Who needs care?", ["Myself", "A parent", "A spouse or partner", "Another family member", "A client"], { required: true }),
          text("Name of the person who needs care", { required: true, show: when("Who needs care?", "any", ["A parent", "A spouse or partner", "Another family member", "A client"]) }),
          num("Age", { required: true, min: 0, max: 120, key: "care_age" }),
          yesno("Do they agree to having care?", { show: when("Who needs care?", "any", ["A parent", "A spouse or partner", "Another family member", "A client"]) }),
          one("Getting around", ["On their own", "With a cane or walker", "In a wheelchair", "In bed most of the day"], { required: true, key: "mobility" }),
          one("Falls in the last 6 months", ["None", "One", "Two or more"], { required: true }),
          one("Memory", ["No problems", "Forgets now and then", "Needs reminders every day", "Living with dementia"], { required: true }),
          long("Health conditions we should know about"),
        ],
      },
      {
        title: "The care",
        fields: [
          matrix("How much help is needed?", ["Bathing", "Dressing", "Using the toilet", "Eating", "Getting in and out of bed"], ["No help", "Some help", "Full help"], { required: true, key: "help_level" }),
          many("Help around the house", ["Meals", "Medication reminders", "Housekeeping", "Rides to appointments", "Company", "Overnight care"], { required: true, save: "care_needs" }),
          one("Hours of care per week", ["Under 10", "10 to 20", "20 to 40", "Over 40", "Live-in"], { required: true, save: "care_hours" }),
          date("When should care start?"),
        ],
      },
      {
        title: "The home",
        fields: [
          address("Where will care take place?", { required: true }),
          many("In the home", ["Stairs", "Pets", "Someone who smokes", "A lift or hospital bed", "None of these"]),
          one("How will care be paid for?", ["Out of pocket", "Long-term care insurance", "Medicaid", "Veterans benefits", "Not sure yet"], { required: true }),
        ],
      },
      {
        title: "About you",
        fields: [fullName("Your name"), email("Email"), phone("Phone", { required: true })],
      },
    ],
    submit: "Request my assessment",
    end: { title: "Thank you", text: "We'll reach out within one business day to set up a free in-home assessment." },
  }),

  // Dental and wellness
  tpl("wellness.dental-history", "wellness", "Dental health history", ["intake"], "Medical and dental history from new patients before the visit.", {
    phi: true,
    version: 2,
    cats: "patient-intake intake",
    teams: "care operations",
    subs: "dental",
    added: ADDED,
    pages: [
      { title: "About you", fields: [fullName(), date("Date of birth", { required: true }), text("Parent or guardian", { required: true, show: when("Date of birth", "under", 18) }), email("Email"), phone("Phone", { required: true })] },
      {
        title: "Dental history",
        fields: [
          date("Date of your last dental visit"), one("Last dental X-rays", ["In the past year", "1 to 3 years ago", "Longer ago", "Not sure"]),
          many("Any of these now?", ["Tooth pain", "Swelling", "Bleeding gums", "Loose or broken tooth", "Sensitivity to hot or cold", "Jaw pain or clicking", "Dry mouth", "None"], { required: true }),
          scale("How nervous do you feel about dental visits?", "Not at all", "Very"),
        ],
      },
      {
        title: "Medical history",
        fields: [
          many("Do you have any of these?", ["Heart valve or heart condition", "High blood pressure", "Diabetes", "Bleeding problems", "Joint replacement", "Asthma", "Sleep apnea", "Hepatitis or HIV", "None of these"], { required: true, other: true }),
          many("Have you ever taken any of these?", ["Blood thinners", "Medicine for bone loss", "Steroids", "Chemotherapy or radiation", "None of these"], { required: true }),
          yesno("Were you ever told to take antibiotics before dental work?", { required: true }),
          ...medications("Do you take any other medications?", "Other medications"),
          many("Allergies", ["Penicillin", "Latex", "Local anesthetic", "Aspirin or ibuprofen", "Metals", "None"], { required: true, other: true }),
          yesno("Are you pregnant or could you be?"),
          one("Do you use tobacco?", ["Never", "In the past", "Yes, now"]),
          agree("The information above is true and complete."),
          sign("Signature"), date("Date signed", { required: true }),
        ],
      },
    ],
    submit: "Send my history",
    end: ["Thank you", "Your history is on file. We'll see you at your visit."],
  }),
  tpl("wellness.chiropractic-intake", "wellness", "Chiropractic intake", ["intake"], "Pain areas, causes and insurance for new chiropractic patients.", {
    phi: true,
    version: 2,
    cats: "patient-intake intake",
    teams: "care",
    subs: "chiropractic",
    added: ADDED,
    pages: [
      { title: "About you", fields: [fullName(), email("Email"), phone("Phone", { required: true }), date("Date of birth", { required: true })] },
      {
        title: "Your visit",
        fields: [
          long("Main reason for your visit", { required: true }),
          many("Where do you feel it?", ["Neck", "Upper back", "Lower back", "Shoulders", "Hips", "Headaches", "Arms or hands", "Legs or feet"], { required: true }),
          many("What does it feel like?", ["Aching", "Sharp", "Burning", "Tingling", "Stiff", "Numb"]),
          one("How often?", ["All the time", "Every day", "A few times a week", "Now and then"], { required: true }),
          scale("How bad is it today?", "Mild", "Severe", { required: true }),
          text("What makes it better or worse?"),
          yesno("Have you seen a chiropractor before?"),
        ],
      },
      {
        title: "Safety check",
        fields: [
          many("Have you had any of these?", ["Broken bone in the spine", "Spine surgery", "Osteoporosis", "Stroke or mini-stroke", "Blood clots", "Cancer", "None of these"], { required: true }),
          many("Any of these right now?", ["Numbness between the legs", "Trouble with bladder or bowels", "Dizziness or fainting", "Sudden, worst-ever headache", "Pregnant", "None of these"], { required: true, key: "right_now" }),
          statement("These can be an emergency. Call your local emergency number or go to the emergency room.", { show: { key: "right_now", op: "any", value: ["Numbness between the legs", "Trouble with bladder or bowels", "Sudden, worst-ever headache"] } }),
          yesno("Do you take blood thinners?", { required: true }),
        ],
      },
      {
        title: "Payment and consent",
        fields: [
          yesno("Was this caused by a car accident or work injury?"),
          date("Date of the accident", { required: true, show: when("Was this caused by a car accident or work injury?", "is", true) }),
          text("Claim or case number", { show: when("Was this caused by a car accident or work injury?", "is", true) }),
          text("Insurance provider", { half: true }), text("Insurance ID", { half: true }),
          agree("I agree to a chiropractic exam. We'll talk about risks before any adjustment."), sign("Signature"),
        ],
      },
    ],
    submit: "Send my intake",
    end: ["Intake complete", "Thanks. We'll go over this with you at your first visit."],
  }),
  tpl("wellness.nutrition-intake", "wellness", "Nutrition client intake", ["intake"], "Eating habits, health goals and diet before a nutrition consult.", {
    version: 3,
    phi: true,
    cats: "client-onboarding intake",
    teams: "care",
    subs: "nutrition",
    added: ADDED,
    cover: { title: "Nutrition intake", text: "About 8 minutes. Your dietitian reads this before your first session.", button: "Start" },
    pages: [
      { title: "About you", fields: [fullName(), email("Email"), phone(), date("Date of birth", { required: true }), one("Best way to reach you", CONTACT_PREF)] },
      {
        title: "Your diet",
        fields: [
          many("Diet you follow", ["No special diet", "Vegetarian", "Vegan", "Gluten free", "Dairy free", "Low carb", "Other"]),
          ...allergies("Any food allergies?", "Food allergies"),
          text("Foods you avoid, and why"),
          long("What does a usual day of eating look like?", { placeholder: "Breakfast, lunch, dinner and snacks" }),
          one("Meals you cook at home each week", ["0 to 3", "4 to 7", "8 to 14", "15 or more"]),
          one("Meals you eat out or order in each week", ["0 to 2", "3 to 5", "6 to 10", "More than 10"]),
          one("Water most days", ["Under 4 cups", "4 to 8 cups", "Over 8 cups"]),
        ],
      },
      {
        title: "Activity",
        fields: [
          one("How active are you most days?", ["Mostly sitting", "Lightly active", "Active", "Very active"]),
          many("Exercise you do", ["Walking", "Running", "Strength training", "Cycling", "Swimming", "Yoga", "Team sports", "None right now"]),
          one("Sleep most nights", ["Under 6 hours", "6 to 7 hours", "7 to 8 hours", "Over 8 hours"]),
          scale("How is your energy most days?", "Very low", "Very high"),
          scale("How stressed do you feel most days?", "Not at all", "Very"),
        ],
      },
      {
        title: "Health",
        fields: [
          text("Height", { half: true, placeholder: "5 ft 6 in or 168 cm" }),
          text("Weight", { half: true }),
          many("Do any of these apply to you?", ["Diabetes or prediabetes", "High blood pressure", "High cholesterol", "Digestive problems", "Pregnant or breastfeeding", "History of an eating disorder", "None of these"]),
          text("Other health conditions"),
          text("Weight change in the past 6 months", { placeholder: "Lost 10 lb, no change" }),
          ...medications(),
          file("Recent blood test results"),
          yesno("Did a doctor refer you to us?"),
          text("Doctor's name and phone", { show: when("Did a doctor refer you to us?", "is", true) }),
        ],
      },
      {
        title: "Goals",
        fields: [
          many("Main goals", ["Lose weight", "Gain weight", "More energy", "Manage blood sugar", "Gut health", "Sports performance", "Eat healthier as a family"], { required: true, save: "nutrition_goals" }),
          long("What would you like to be different in 3 months?"),
          one("What gets in the way most?", ["Time", "Cost", "Cravings", "Family meals", "Not knowing what to eat", "Other"]),
          scale("How ready do you feel to make changes?", "Not yet", "Very ready"),
        ],
      },
      {
        title: "Your first session",
        fields: [
          one("How would you like to meet?", ["In person", "Video call", "Phone"], { required: true }),
          long("Anything else your dietitian should know?"),
          drop("How did you hear about us?", HEARD),
          agree("My dietitian may use these answers to plan my care."),
        ],
      },
    ],
    submit: "Send my intake",
    end: { title: "Thanks, you're all set", text: "We'll reach out within one business day to set up your first session." },
  }),

  // Legal
  tpl("legal.family-law-intake", "legal", "Family law intake", ["intake", "lead"], "Divorce, custody and support details before a consultation.", {
    cats: "client-onboarding intake consultation",
    teams: "operations founders",
    subs: "family-law",
    added: ADDED,
    pages: [
      {
        title: "Your matter",
        fields: [
          one("What do you need help with?", ["Divorce", "Child custody", "Child support", "Spousal support", "Adoption", "Protective order", "Other"], { required: true, save: "matter_type" }),
          text("Other party's full name", { required: true }),
          num("Children under 18", { min: 0 }),
          yesno("Has a case already been filed?"),
          text("Court and case number", { show: when("Has a case already been filed?", "is", true) }),
          long("Briefly, what is happening?", { required: true }),
        ],
      },
      {
        title: "About you",
        fields: [fullName(), email("Email"), phone("Phone", { required: true }), one("Best way to reach you", CONTACT_PREF), yesno("Is it safe to leave messages at this number?", { required: true })],
      },
    ],
    submit: "Request my consultation",
    end: { title: "Thank you", text: "We'll reach out within one business day to set up your consultation." },
  }),
  tpl("legal.immigration-intake", "legal", "Immigration intake", ["intake", "lead"], "Status, goals and key dates for new immigration clients.", {
    version: 2,
    cats: "client-onboarding intake",
    teams: "operations",
    subs: "immigration",
    added: ADDED,
    cover: { title: "Immigration intake", text: "About 10 minutes. Have your passport and any letters from immigration nearby.", button: "Start" },
    resume: true,
    copy: true,
    pages: [
      {
        title: "About you",
        fields: [
          fullName(),
          email("Email"),
          phone("Phone", { required: true }),
          yesno("Is it safe to leave messages at this number?"),
          date("Date of birth", { required: true }),
          country("Country of citizenship", { required: true }),
          drop("Preferred language", ["English", "Spanish", "Chinese", "Hindi", "Arabic", "French", "Portuguese", "Other"]),
        ],
      },
      {
        title: "Your status",
        fields: [
          one("What do you need help with?", ["Family visa", "Work visa", "Green card", "Citizenship", "Asylum", "Student visa", "Removal defense", "Other"], { required: true, save: "case_type" }),
          one("Current status in the US", ["Visitor", "Student", "Work visa", "Green card holder", "No current status", "Outside the US"], { required: true }),
          date("When does your current status end?", { show: when("Current status in the US", "any", ["Visitor", "Student", "Work visa"]) }),
          date("Date of your last entry to the US", { show: when("Current status in the US", "not", "Outside the US") }),
          yesno("Do you have a court date?", { required: true }),
          date("Court date", { show: when("Do you have a court date?", "is", true) }),
        ],
      },
      {
        title: "Family",
        fields: [
          one("Marital status", ["Single", "Married", "Divorced", "Widowed"], { required: true }),
          text("Spouse's full name", { show: when("Marital status", "is", "Married") }),
          drop("Spouse's status", ["US citizen", "Green card holder", "Visa holder", "No current status", "Lives outside the US"], { show: when("Marital status", "is", "Married") }),
          num("Number of children", { min: 0, max: 20 }),
          long("Children's names, birth dates and where they live", { show: when("Number of children", "gte", 1) }),
          long("Parents, children or siblings who are US citizens or green card holders"),
        ],
      },
      {
        title: "History",
        fields: [
          many("Has any of this happened to you?", IMMIGRATION_HISTORY, { required: true }),
          long("Tell us what happened and when", { show: when("Has any of this happened to you?", "any", IMMIGRATION_HISTORY.slice(0, -1)) }),
          long("Visas or green cards you've applied for before"),
        ],
      },
      {
        title: "Documents",
        fields: [
          files("Passport and visa pages"),
          files("Letters or notices from immigration or the court"),
          files("Other documents about your case"),
          long("Anything else we should know?"),
        ],
      },
      {
        title: "Consent",
        fields: [
          agree("The information I've given is true to the best of my knowledge."),
          agree("I understand that sending this form doesn't make me a client of the firm."),
          sign("Signature"),
        ],
      },
    ],
    submit: "Send my intake",
    end: { title: "Thank you", text: "An attorney will reach out within one business day to talk about your case." },
  }),

  // Faith communities
  tpl("faith.membership", "faith", "Membership form", ["registration"], "Welcome new members with family details and ways to serve.", {
    cats: "membership volunteer",
    teams: "volunteers operations",
    added: ADDED,
    pages: [
      {
        title: "Joining",
        fields: [
          num("Family members joining with you", { min: 0 }),
          text("Their names", { show: when("Family members joining with you", "gte", 1) }),
          one("How are you joining?", ["New to the faith", "Moving from another congregation", "Returning", "Other"]),
          one("How long have you been attending?", ["Under 6 months", "6 to 12 months", "1 to 3 years", "Over 3 years"]),
          many("Ways you'd like to serve", ["Greeting", "Music", "Children and youth", "Meals", "Outreach", "Tech and media", "Prayer team", "Facilities"], { save: "serve_areas" }),
          yesno("Would you like a call from a leader?"),
        ],
      },
      {
        title: "About you",
        fields: [
          fullName(),
          email("Email"),
          phone(),
          address(),
        ],
      },
    ],
    submit: "Become a member",
    end: ["Welcome", "Someone from our team will reach out this week."],
  }),

  // Sports clubs
  tpl("sports.club-membership", "sports", "Club membership", ["registration", "order"], "Pick memberships and extras, and pay your dues.", {
    cats: "membership registration payment", teams: "operations volunteers", added: ADDED, comes: "multi",
    parts: [
      ["Your membership",
        products("Memberships", { "Adult": 180, "Junior": 90, "Family": 320 }, { required: true, key: "plan" }),
        products("Extras", { "Locker for the season": 40, "Team shirt": 28 }, { key: "extras" }), calc("Dues", "dues", "ifempty({plan}, 0) + ifempty({extras}, 0)", "money"),
      ],
      ["The player", date("Date of birth", { required: true }), text("Emergency contact and phone", { required: true }), one("Playing level", ["New", "Social", "League"])],
      ["Pay your dues", fullName(), email("Email"), phone(), agree("I'll follow the club rules."), pay("Pay your dues", "dues")],
    ],
    submit: "Join and pay", end: ["Welcome to the club", "Your receipt and member details are on the way by email."],
  }),
  tpl("sports.coach-application", "sports", "Coach application", ["application"], "Recruit paid and volunteer coaches with experience and checks.", {
    cats: "job-application volunteer application",
    teams: "volunteers recruiting",
    added: ADDED,
    pages: [
      {
        title: "Coaching",
        fields: [
          one("Role", ["Head coach", "Assistant coach", "Team manager"], { required: true }),
          one("Paid or volunteer?", ["Paid", "Volunteer", "Either"], { required: true }),
          many("Age groups you'd coach", ["Under 8", "8 to 11", "12 to 14", "15 to 18", "Adults"], { required: true }),
          long("Coaching and playing experience", { required: true }),
          many("Certificates you hold", ["First aid and CPR", "Safeguarding", "Coaching license", "Concussion training", "None yet"]),
          many("Days you're free", ["Weekday evenings", "Saturdays", "Sundays"]),
          agree("I agree to a background check."),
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
    submit: "Apply",
    end: ["Application received", "Our coaching director will be in touch within a week."],
  }),
  tpl("sports.fee-assistance", "sports", "Player fee assistance", ["application"], "Let families ask for help with registration fees, in private.", {
    cats: "grant application",
    teams: "volunteers finance",
    added: ADDED,
    fields: [
      text("Player's name", { required: true }),
      one("Program", ["Recreational", "Travel team", "Camp or clinic"], { required: true }),
      num("Players in your family registering", { min: 1 }),
      one("Help requested", ["Full fee", "Half the fee", "A payment plan"], { required: true, save: "aid_requested" }),
      many("Does your family get any of these?", ["Free or reduced school lunch", "Food assistance", "Housing assistance", "None of these"]),
      long("Anything else you'd like us to know?"),
      fullName("Parent or guardian name"),
      email("Email"),
      phone(),
    ],
    submit: "Send request",
    end: ["Request received", "Requests stay private. We'll reply before registration closes."],
  }),

  // Government
  tpl("government.vendor-permit", "government", "Street vendor permit application", ["application", "order"], "License street and event vendors, with documents and the fee.", {
    cats: "application vendor payment",
    teams: "operations",
    added: ADDED,
    pages: [
      {
        title: "Permit",
        fields: [
          one("Permit type", ["Food cart or truck", "Goods and crafts", "Flowers", "Services", "Event only"], { required: true, save: "permit_type" }),
          one("Permit length", ["One day", "30 days", "One year"], { required: true }),
          text("Where do you plan to sell?"),
          files("Photo ID, health permit and tax certificate", { required: true }),
        ],
      },
      {
        title: "Applicant",
        fields: [fullName("Applicant name"), email("Email"), phone("Phone", { required: true }), company("Business name"), address("Mailing address", { required: true })],
      },
      {
        title: "Sign and pay",
        fields: [agree("I will follow all city vending rules."), sign("Signature"), { kind: "payment", label: "Pay the $50 application fee", amount: 50, currency: "USD" }],
      },
    ],
    submit: "Submit application",
    end: ["Application received", "We'll review it within 10 business days and email your permit or next steps."],
  }),
  tpl("government.small-business-grant", "government", "Small business grant application", ["application"], "Take local business grant applications with plans and records.", {
    cats: "grant application eligibility",
    teams: "operations finance",
    added: ADDED,
    pages: [
      {
        title: "Business",
        fields: [
          fullName("Owner name"),
          email("Email"),
          phone("Phone", { required: true }),
          company("Business name", { required: true }),
          address("Business address", { required: true }),
          num("Employees", { min: 0 }),
          one("Years in business", ["Under 1", "1 to 3", "3 to 10", "Over 10"], { required: true }),
        ],
      },
      {
        title: "Request",
        fields: [
          money("Amount requested", { required: true, min: 1, save: "grant_amount" }),
          many("How will you use the grant?", ["Equipment", "Storefront repairs", "Hiring", "Marketing", "Rent support", "Training"], { required: true }),
          long("How will this grant help your business grow?", { required: true }),
          files("Recent tax return or financial statement", { required: true }),
          agree("I confirm the business is located in the city and in good standing."),
        ],
      },
    ],
    submit: "Apply for the grant",
    end: ["Application received", "We'll email you when the review panel has made its decision."],
  }),

  // Security
  tpl("security.guard-application", "security", "Security officer application", ["application"], "Hire security officers by license, shifts and experience.", {
    cats: "job-application application",
    teams: "recruiting operations",
    added: ADDED,
    pages: [
      { title: "About you", fields: [fullName(), email("Email"), phone("Phone", { required: true }), text("City you live in"), file("Resume")] },
      {
        title: "License and experience",
        fields: [
          yesno("Do you hold a current guard license?", { required: true }),
          text("License number and state", { show: when("Do you hold a current guard license?", "is", true) }),
          num("Years of security experience", { min: 0 }),
          many("Experience in", ["Retail", "Office buildings", "Events", "Hospitals", "Schools", "Construction sites", "Patrol"]),
          many("Shifts you can work", ["Days", "Nights", "Overnight", "Weekends"], { required: true }),
          yesno("Do you have a driver's license and a car?"),
          agree("I agree to a background check and drug test."),
        ],
      },
    ],
    submit: "Apply",
    end: ["Application received", "If you're a fit, we'll call to set up an interview."],
  }),

  // Agriculture
  tpl("agriculture.market-vendor", "agriculture", "Farmers market vendor application", ["application"], "Review market vendors by products, farm practices and stall needs.", {
    cats: "vendor application",
    teams: "operations",
    added: ADDED,
    pages: [
      {
        title: "What you sell",
        fields: [
          many("Products", ["Vegetables", "Fruit", "Eggs", "Meat", "Dairy", "Baked goods", "Flowers and plants", "Honey and preserves", "Crafts"], { required: true, save: "products" }),
          yesno("Do you grow or make everything you sell?", { required: true }),
          long("What do you resell, and where is it from?", { show: when("Do you grow or make everything you sell?", "is", false) }),
          many("Farm practices", ["Certified organic", "No spray", "Pasture raised", "Conventional"]),
          files("Licenses and insurance"),
        ],
      },
      {
        title: "Stall",
        fields: [
          one("Stall size", ["10×10 ft ($30 a market)", "10×20 ft ($50 a market)"], { required: true, key: "stall", points: [30, 50] }),
          num("Market days you want", { required: true, min: 1, max: 30, key: "days" }),
          yesno("Need electricity? ($10 a market)", { key: "power", options: ["Yes", "No"], points: [10, 0] }),
          { kind: "calc", label: "Season fee", key: "fee", formula: "(ifempty({stall}, 0) + ifempty({power}, 0)) * ifempty({days}, 0)", format: "money", currency: "USD" },
        ],
      },
      { title: "Your business", fields: [fullName("Contact name"), email("Email"), phone("Phone", { required: true }), company("Farm or business name", { required: true })] },
    ],
    submit: "Apply for a stall",
    end: ["Application received", "The market committee reviews vendors each month. We'll email you the decision."],
  }),

  // Real estate
  tpl("real_estate.commercial-lease", "real_estate", "Commercial lease application", ["application"], "Screen business tenants by use, terms and financials.", {
    cats: "tenant application",
    teams: "operations sales",
    subs: "commercial",
    added: ADDED,
    pages: [
      {
        title: "Business",
        fields: [
          fullName("Contact name"),
          email(),
          phone("Phone", { required: true }),
          company("Legal business name", { required: true }),
          one("Business type", ["Retail", "Restaurant", "Office", "Medical", "Industrial", "Other"], { required: true }),
        ],
      },
      {
        title: "Space and terms",
        fields: [
          text("Property or listing", { required: true }),
          one("Lease length", ["1 year", "3 years", "5 years", "10 years or more"], { required: true, save: "lease_length" }),
          date("Move-in date"),
          long("How will you use the space?", { required: true }),
        ],
      },
      {
        title: "Financials",
        fields: [
          files("Last two years of tax returns or financial statements", { required: true }),
          yesno("Will an owner sign a personal guarantee?"),
          agree("You may check business and personal credit."),
        ],
      },
    ],
    submit: "Send my application",
    end: ["Application received", "We'll review it and reply within three business days."],
  }),
  tpl("real_estate.coworking-membership", "real_estate", "Coworking membership", ["registration", "order"], "Sign up coworking members with a plan, add-ons and a monthly price.", {
    cats: "membership tenant calculator",
    teams: "sales operations",
    subs: "commercial",
    added: ADDED,
    pages: [
      {
        title: "Your plan",
        fields: [
          one("Plan", ["10 day passes ($99 per member)", "Hot desk ($249 per member)", "Dedicated desk ($399 per member)", "Private office ($650 per seat)"], { required: true, key: "plan", points: [99, 249, 399, 650], save: "plan" }),
          num("Members or seats", { required: true, min: 1, max: 50, key: "people" }),
          many("Add-ons", ["Business mailing address ($50)", "Parking spot ($100)", "Locker ($25)", "Meeting room hours ($75)"], { key: "addons", points: [50, 100, 25, 75] }),
          { kind: "calc", label: "Monthly price", key: "monthly", formula: "ifempty({plan}, 0) * ifempty({people}, 1) + ifempty({addons}, 0)", format: "money", currency: "USD" },
          date("Start date", { required: true }),
          agree("I agree to the membership terms and house rules."),
        ],
      },
      {
        title: "About you",
        fields: [
          fullName(),
          email("Email"),
          phone(),
          company(),
        ],
      },
    ],
    submit: "Become a member",
    end: { title: "Thanks", text: "We'll email your agreement to sign and reach out to set up a tour." },
  }),
  tpl("real_estate.guarantor-form", "real_estate", "Rental guarantor form", ["application"], "Collect a co-signer's income, consent and signature for a rental.", {
    cats: "tenant application",
    teams: "operations",
    subs: "property-management",
    added: ADDED,
    pages: [
      {
        title: "Guarantor",
        fields: [fullName(), email("Email"), phone("Phone", { required: true }), address("Current address", { required: true }), text("Relationship to the renter", { required: true })],
      },
      { title: "Rental", fields: [text("Renter's name", { required: true }), text("Property address and unit", { required: true })] },
      {
        title: "Income and consent",
        fields: [
          text("Employer"),
          money("Yearly income", { required: true }),
          files("Proof of income", { required: true }),
          agree("I agree to a credit check and to be responsible for the lease if the renter does not pay."),
          sign("Signature"),
        ],
      },
    ],
    submit: "Sign as guarantor",
    end: ["Form received", "We'll let you and the renter know once the application is reviewed."],
  }),

  // Nonprofits
  tpl("nonprofit.association-membership", "nonprofit", "Association membership", ["registration"], "Grow your member base and find people for committees.", {
    cats: "membership volunteer",
    teams: "volunteers operations",
    added: ADDED,
    fields: [
      one("Membership type", ["Individual", "Household", "Business", "Student or senior"], { required: true, save: "member_type" }),
      text("Others in your household", { show: when("Membership type", "is", "Household") }),
      many("Committees you'd like to join", ["Events", "Fundraising", "Membership", "Communications", "Advocacy", "Welcome team"], { save: "committees" }),
      one("How much time could you give?", ["An hour or two a month", "A few hours a month", "Weekly", "Not right now"]),
      many("Skills you could share", ["Writing", "Design", "Finance", "Legal", "Tech", "Event planning", "Teaching"]),
      one("How did you hear about us?", HEARD, { save: "heard_from" }),
      fullName(),
      email("Email"),
      phone(),
    ],
    submit: "Join",
    end: ["Welcome aboard", "Your member welcome pack is on its way by email."],
  }),
  tpl("nonprofit.community-grant", "nonprofit", "Community grant application", ["application"], "Fund small community projects with a simple plan and budget.", {
    cats: "grant application",
    teams: "operations finance",
    added: ADDED,
    pages: [
      {
        title: "Applicant",
        fields: [
          fullName(),
          email("Email"),
          phone(),
          one("Applying as", ["Individual", "Community group", "Registered nonprofit", "School or club"], { required: true }),
          company("Group name", { show: when("Applying as", "not", "Individual") }),
        ],
      },
      {
        title: "Project",
        fields: [
          text("Project name", { required: true }),
          long("What will you do, and who will it help?", { required: true }),
          text("Neighborhood or area served"),
          date("Start date"),
          money("Amount requested", { required: true, min: 1, save: "grant_amount" }),
          long("How will you spend the money?", { required: true }),
          files("Budget or quotes"),
        ],
      },
    ],
    submit: "Apply for the grant",
    end: ["Application received", "The grants panel meets monthly. We'll email you the decision."],
  }),

  // HR and recruiting
  tpl("hr.internship-application", "hr", "Internship application", ["application"], "Recruit interns with school, major, term and a short essay.", {
    cats: "job-application application",
    teams: "recruiting hr",
    added: ADDED,
    pages: [
      {
        title: "About you",
        fields: [
          fullName(),
          email("Email"),
          phone(),
          text("School", { required: true, half: true }),
          text("Major or field of study", { required: true, half: true }),
          one("Year in school", ["First year", "Second year", "Third year", "Final year", "Graduate student", "Recent graduate"], { required: true }),
        ],
      },
      {
        title: "The internship",
        fields: [
          many("Teams you're interested in", ["Marketing", "Sales", "Engineering", "Design", "Finance", "Operations", "People"], { required: true }),
          one("Term", ["Summer", "Fall", "Spring", "Part-time all year"], { required: true }),
          file("Resume", { required: true }),
          url("LinkedIn or portfolio"),
          long("Why do you want to intern with us?"),
        ],
      },
    ],
    submit: "Apply",
    end: ["Application received", "We review internship applications every two weeks."],
  }),
  tpl("hr.benefits-enrollment", "hr", "Benefits enrollment", ["registration"], "Employees pick medical, dental, vision and retirement plans.", {
    internal: true,
    cats: "enrollment employee-onboarding",
    teams: "hr finance",
    added: ADDED,
    pages: [
      {
        title: "You",
        fields: [
          fullName("Employee name"),
          text("Employee ID", { required: true }),
          one("Coverage for", ["Just me", "Me and spouse or partner", "Me and children", "Whole family"], { required: true }),
        ],
      },
      {
        title: "Plans",
        fields: [
          one("Medical plan", ["Basic", "Standard", "Premium", "Waive coverage"], { required: true }),
          one("Dental plan", ["Basic", "Plus", "Waive coverage"], { required: true }),
          one("Vision plan", ["Enroll", "Waive coverage"], { required: true }),
          num("Retirement savings (percent of pay)", { min: 0, max: 100 }),
        ],
      },
      {
        title: "Dependents and signature",
        fields: [
          long("Dependents (name, date of birth, relationship)", { show: when("Coverage for", "not", "Just me") }),
          agree("I have read the plan summaries."),
          sign("Signature"),
        ],
      },
    ],
    submit: "Save my benefits",
    end: ["Enrollment saved", "HR will confirm your plans before coverage starts."],
  }),
];
