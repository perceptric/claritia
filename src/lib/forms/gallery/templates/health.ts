// Healthcare, dental and wellness, fitness and beauty. Forms that collect health details carry phi and stay drafts
// until the workspace confirms a BAA (docs/form-templates.md, Healthcare).
import { fullName, email, phone, address, text, long, phone2, one, many, drop, rank, yesno, agree, matrix, stars, scale, date, time, file, photo, sign, statement, products, rows, medications, allergies, insurance, signing, DAYS, WEEK, times, slider, terms, when, go, tpl } from "./build.ts";
import { calc } from "./calcKit.ts";

export const HEALTHCARE = [
  tpl("healthcare.appointment", "healthcare", "Appointment request", ["booking", "request"], "Let patients request an appointment with their reason for visit and availability.", {
    phi: true,
    featured: true,
    fields: [
    one("Are you a new or returning patient?", ["New", "Returning"], { required: true, key: "patient" }),
    drop("Reason for visit", ["Routine checkup", "New health concern", "Follow-up", "Vaccination", "Other"], { required: true, key: "reason" }),
    times("When are you available for an appointment?", DAYS, ["8 to 10", "10 to 12", "1 to 3", "3 to 5"], { required: true, key: "free_times" }),
    one("Visit type", ["In-person visit", "Video visit", "No preference"]),
    fullName(), date("Date of birth", { required: true }), phone("Phone", { required: true }), email("Email"), text("Insurance company", { help: "Leave blank if you are paying for the visit yourself." }),
  ],
    version: 2,
    submit: "Request appointment",
    end: ["Your appointment request has been received", "Our front desk will confirm your appointment time."],
  }),
  tpl("healthcare.patient-intake", "healthcare", "New patient intake", ["intake"], "Collect medical history, insurance and consent before a new patient's first visit.", {
    phi: true,
    version: 3,
    cover: { title: "New patient intake", text: "This form takes about 10 minutes. Please have your insurance card and medication bottles available.", button: "Start" },
    resume: true,
    copy: true,
    pages: [
      {
        title: "Patient information",
        fields: [
          fullName("Patient's name"),
          date("Date of birth", { required: true }),
          text("Parent or guardian's name", { required: true, show: when("Date of birth", "under", 18) }),
          one("Sex", ["Female", "Male", "Not listed", "Prefer not to say"], { required: true }),
          text("Preferred language", { half: true }),
          yesno("Do you need an interpreter?"),
          email("Email"),
          phone("Phone", { required: true }),
          address("Home address", { required: true }),
          text("Emergency contact name", { required: true }),
          text("Emergency contact's relationship to patient", { half: true, key: "emergency_contact_relationship" }),
          phone2("Emergency contact phone", { required: true }),
          one("Payment method for visits", ["Insurance", "Self-pay"], { key: "how_will_you_pay_for", required: true }),
        ],
        skip: go("Payment method for visits", "is", "Self-pay", "Your visit"),
      },
      { title: "Insurance", fields: insurance() },
      {
        title: "Your visit",
        fields: [
          drop("Reason for visit", ["Routine checkup", "New health concern", "Ongoing condition", "Follow-up", "Other"], { required: true }),
          long("Please describe the reason for your visit in more detail"),
          yesno("Were you referred by another doctor?", { key: "did_another_doctor_refer_you" }),
          text("Name of referring doctor", { show: when("Were you referred by another doctor?", "is", true) }),
        ],
      },
      {
        title: "Health history",
        fields: [
          many("Do you have, or have you had, any of these conditions?", ["Asthma or COPD", "Cancer", "Depression or anxiety", "Diabetes", "Heart disease", "High blood pressure", "High cholesterol", "Kidney disease", "Liver disease", "Seizures", "Stroke", "Thyroid problems", "None of these"], { required: true, other: true }),
          rows("Past surgeries and hospital stays", ["Reason", "Year", "Hospital"], "Add another"),
          many("Family history", ["Cancer", "Diabetes", "Heart disease", "High blood pressure", "Stroke", "None known"]),
          one("Do you smoke or vape?", ["Never", "In the past", "Yes, currently"]),
          one("How often do you drink alcohol?", ["Never", "Monthly or less", "Weekly", "Most days"]),
        ],
      },
      {
        title: "Medications and allergies",
        fields: [...medications(), ...allergies(), text("Preferred pharmacy", { half: true }), text("Pharmacy address or cross streets", { half: true })],
      },
      {
        title: "Consent",
        fields: [agree("The information above is true and complete."), agree("I agree to be treated by this practice."), agree("I have read the privacy notice."), ...signing()],
      },
    ],
    submit: "Submit intake form",
    end: ["Your intake form has been received", "Thank you. We look forward to seeing you at your visit."],
  }),
  tpl("healthcare.patient-feedback", "healthcare", "Patient feedback", ["feedback", "survey"], "Collect patient ratings and comments after each visit.", {
    fields: [stars("Overall experience", { required: true }), matrix("How would you rate each part of your visit?", ["Scheduling", "Wait time", "Staff", "Doctor", "Cleanliness"], ["Poor", "Fair", "Good", "Excellent"]), long("Additional comments", { key: "comments" }), email("Email", { required: false })],
    submit: "Submit feedback",
    end: ["Thank you for your feedback", "Your comments help us improve the care we provide."],
  }),
  tpl("healthcare.provider-referral", "healthcare", "Referral from provider", ["request", "intake"], "Collect patient referrals from other healthcare providers.", {
    phi: true,
    version: 2,
    fields: [
      text("Referring provider", { required: true, half: true }), text("Provider's NPI", { half: true, help: "10 digits" }),
      text("Practice name", { half: true }), phone2("Provider phone or fax", { half: true }), email("Provider email"),
      text("Patient name", { required: true }), date("Patient date of birth", { required: true }), phone2("Patient phone", { required: true, half: true }), text("Patient's insurance", { half: true }),
      long("Reason for referral", { required: true }), one("Urgency", ["Routine", "Soon", "Urgent"], { required: true }),
      statement("In an emergency, please call us or send the patient to the emergency room. Do not rely on this form.", { show: when("Urgency", "is", "Urgent") }),
      file("Records or test results"), yesno("Is the patient aware of this referral?"),
    ],
    submit: "Submit referral",
    end: ["Your referral has been received", "We will contact the patient within one business day to schedule an appointment."],
  }),
  tpl("healthcare.telehealth", "healthcare", "Telehealth check-in", ["intake", "booking"], "Collect symptoms, location and consent before a patient's online visit.", {
    phi: true,
    version: 2,
    intro: "For chest pain, difficulty breathing or any other emergency, call your local emergency number now.",
    fields: [
      fullName(), date("Date of birth", { required: true }), email("Email"),
      phone("Phone number to call if the video disconnects", { required: true }),
      text("Your location during the visit", { required: true, key: "visit_place", placeholder: "City and state", help: "Your provider must be licensed in your location." }),
      long("What symptoms do you have?", { required: true }), date("When did your symptoms begin?"), scale("How severe are your symptoms?", "Mild", "Severe", { required: true }),
      photo("Photo of the affected area (optional)"),
      agree("I consent to receiving care by video."),
    ],
    submit: "Complete check-in",
    end: { title: "Your check-in has been received", text: "We will contact you within one business day to arrange your online visit." },
  }),
];

export const WELLNESS = [
  tpl("wellness.new-patient", "wellness", "New patient booking", ["booking", "lead"], "Collect visit reason, urgency, payment method and preferred time from new patients.", {
    featured: true,
    parts: [
      ["Your visit",
        one("What is the reason for your visit?", ["Checkup and cleaning", "Toothache", "Whitening", "Other"], { required: true }),
        one("How soon would you like to be seen?", ["Today, if possible", "This week", "This month"], { required: true }),
      ],
      ["Payment and contact", one("How do you plan to pay?", ["Insurance", "Credit card or cash", "Not sure yet"]), one("Preferred time of day", ["Morning", "Midday", "Afternoon"])],
      ["Your details", fullName(), email("Email"), phone("Phone", { required: true })],
    ],
    submit: "Request appointment",
    end: { title: "Your appointment request has been received", text: "We will contact you within one business day to schedule your first visit." },
  }),
  tpl("wellness.therapy-consultation", "wellness", "Therapy consultation", ["booking", "intake"], "Let prospective therapy clients request a consultation and share what they need.", {
    phi: true,
    version: 2,
    intro: "If you or someone else is in danger, call your local emergency number. In the US, call or text 988 at any hour.",
    fields: [one("Who would be attending therapy?", ["Myself", "My child", "My partner and me", "My family"], { required: true }), many("What would you like support with?", ["Stress", "Anxiety", "Low mood", "Relationships", "Work-related concerns", "Grief", "Other"], { required: true }), long("Is there anything you would like us to know?"), one("Session type", ["In person", "Online", "No preference"], { required: true }), fullName(), email("Email"), phone()],
    submit: "Request consultation",
    end: { title: "Thank you for contacting us", text: "We will contact you within one business day to arrange a free 15-minute call." },
  }),
  tpl("wellness.assessment", "wellness", "Wellness assessment", ["quiz", "lead"], "Score a client's sleep, stress, energy and activity in a short assessment.", {
    fields: [
      one("How well do you sleep?", ["Poorly", "Adequately", "Well"], { required: true, points: [0, 1, 2] }),
      one("How stressed do you feel most days?", ["Very stressed", "Somewhat stressed", "Rarely"], { required: true, points: [0, 1, 2] }),
      one("How would you describe your energy level?", ["Low", "Variable", "High"], { key: "how_is_your_energy", required: true, points: [0, 1, 2] }),
      one("How often do you exercise?", ["Rarely", "1–2 days a week", "3+ days a week"], { required: true, points: [0, 1, 2] }),
      email("Email for your results"),
    ],
    submit: "View results",
    end: {
      title: "Your wellness score",
      text: "",
      score: [
        { min: 6, title: "Thriving", text: "You have built strong habits. We can help you maintain them." },
        { min: 3, title: "Room to grow", text: "A few small changes could make a meaningful difference." },
        { min: 0, title: "Time to recharge", text: "We can help you find a plan that suits your lifestyle." },
      ],
    },
  }),
  tpl("wellness.consent-waiver", "wellness", "Consent and waiver", ["intake"], "Collect a client's consent to treatment terms, health updates and signature.", {
    phi: true,
    version: 2,
    copy: true,
    fields: [
    terms("Terms of treatment", ["You have informed us of any injuries, allergies, pregnancy and medications.", "Treatment may cause soreness or fatigue for a day or two.", "Please tell us immediately if anything is painful, and we will stop.", "This care does not replace the advice of your doctor."]),
    fullName(), email("Email"), date("Date", { required: true, half: true }),
    many("Do any of these conditions apply to you today?", ["Pregnancy", "Recent injury or surgery", "Skin condition or open wound", "Fever or feeling unwell", "None of these"], { required: true }), long("Is there anything else we should know today?"),
    agree("I have read and accept the terms."), sign("Signature"),
  ],
    submit: "Submit signed form",
    end: ["Your signed form has been received", "A copy has been placed on file. Thank you."],
  }),
];

export const FITNESS = [
  tpl("fitness.trial-class", "fitness", "Free trial class", ["booking", "lead"], "Let visitors request a free trial class and share the times they can attend.", {
    featured: true,
    fields: [
    times("Which class times are you able to attend?", WEEK, ["6 am", "Noon", "6 pm"], { required: true, key: "class_times" }),
    many("Which class would you like to try?", ["Strength", "Yoga", "HIIT", "Spin", "Pilates"], { required: true, key: "like_to_try" }),
    fullName(), email("Email"), phone(),
  ],
    submit: "Request free class",
    end: ["Your class request has been received", "We will confirm your class by email."],
  }),
  tpl("fitness.pt-intake", "fitness", "Personal training intake", ["intake", "lead"], "Collect a new client's goals, fitness level, training days and injuries.", {
    phi: true,
    parts: [
      ["Your goals",
        rank("Fitness goals, in order of importance", ["Lose weight", "Build muscle", "Increase energy", "Move without pain", "Prepare for an event"], { required: true }),
        slider("Days available to train per week", 1, 7, { required: true }),
      ],
      ["Physical condition",
        slider("How would you rate your current fitness level?", 1, 10, { required: true, help: "1 is beginner and 10 is competition ready." }), yesno("Do you have any injuries?", { key: "any_injuries", required: true }),
        long("Please describe your injuries", { show: when("Do you have any injuries?", "is", true) }),
      ],
      ["Your details", fullName(), email("Email"), phone()],
    ],
    submit: "Submit intake form",
    end: { title: "Your intake form has been received", text: "We will contact you within one business day to schedule your first session." },
  }),
  tpl("fitness.membership", "fitness", "Membership sign-up", ["registration", "order"], "Enroll new members with a plan, health check, signed waiver and payment.", {
    version: 2,
    copy: true,
    resume: true,
    pages: [
      {
        title: "Membership plan",
        fields: [
          one("Membership plan", ["Monthly", "Yearly", "Class pack", "Student"], { key: "plan", required: true, save: "plan" }),
          date("Start date", { required: true }),
          file("Student ID", { required: true, show: when("Membership plan", "is", "Student") }),
          many("What are you most interested in?", ["Gym floor", "Group classes", "Personal training", "Pool", "Kids' programs"]),
        ],
      },
      {
        title: "Personal information",
        fields: [
          fullName(),
          email("Email"),
          phone("Phone", { required: true }),
          date("Date of birth", { required: true }),
          address(),
          text("Emergency contact name", { required: true }),
          phone2("Emergency contact phone", { required: true }),
          yesno("Do you have any injuries we should be aware of?", { key: "any_injuries_we_should_work", required: true }),
        ],
        skip: go("Do you have any injuries we should be aware of?", "is", false, "Waiver"),
      },
      {
        title: "Health check",
        fields: [
          many("Which of these apply to you?", ["Heart condition", "High blood pressure", "Joint or back problems", "Asthma", "Recent surgery", "Pregnancy", "Other"], { required: true }),
          long("Please provide details to help us keep you safe during exercise"),
          yesno("Has a doctor advised you to limit exercise?", { key: "has_a_doctor_told_you" }),
          file("Note from your doctor", { show: when("Has a doctor advised you to limit exercise?", "is", true) }),
        ],
      },
      {
        title: "Waiver",
        fields: [agree("I agree to the membership terms."), agree("I understand the risks of exercise and release the gym from liability."), sign("Signature")],
      },
      {
        title: "Payment",
        fields: [
          one("How would you like to pay for your plan?", ["Card", "Bank debit", "Payment at the front desk"], { required: true }),
          text("Promo code"),
          { kind: "payment", label: "Joining fee payment", amount: 50, currency: "USD" },
        ],
      },
    ],
    submit: "Submit membership",
    end: ["Welcome to your new membership", "Your membership begins on the date you selected."],
  }),
  tpl("fitness.salon-booking", "beauty", "Salon booking", ["booking"], "Let clients request salon services, see the price and choose a day and time.", {
    parts: [
      ["Your services",
        products("Which services would you like?", { "Cut and style": 55, "Color": 95, "Blowout": 40, "Beard trim": 20 }, { required: true, key: "services" }),
        calc("Total for your visit", "visit", "ifempty({services}, 0)"),
      ],
      ["Date and time", date("Preferred date", { required: true, half: true }), time("Preferred time", { required: true, half: true }), text("Preferred stylist (optional)")],
      ["Your details", fullName(), phone("Phone", { required: true }), email("Email")],
    ],
    submit: "Request booking", end: ["Your booking request has been received", "We will confirm your appointment time by text message."],
  }),
  tpl("fitness.waiver", "fitness", "Liability waiver", ["intake"], "Present the risks of exercise clearly and collect a signed liability waiver.", {
    fields: [
    terms("Terms of participation", ["Exercise and gym equipment carry a risk of injury.", "You are fit to participate, or a doctor has confirmed that you may.", "You will follow staff instructions and the gym's rules.", "You release the gym from liability for injuries that happen during normal use."]),
    fullName(), date("Date of birth", { required: true, half: true }), email("Email"), text("Emergency contact name and phone", { required: true }),
    agree("I understand the risks and release the gym from liability."), sign("Signature"),
  ],
    submit: "Submit signed waiver",
    end: ["Your signed waiver has been received", "Your waiver is complete and you may begin training."],
  }),
];

