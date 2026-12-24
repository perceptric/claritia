// Wave 1, consent and legal: consents, waivers, photo and media releases, data requests, terms sign-offs, and the
// policy and offboarding forms HR keeps on file.
import { address, agree, company, country, date, drop, email, email2, file, fullName, hidden, jobTitle, long, many, money, one, phone, phone2, range, sign, statement, text, tpl, when, yesno, DAYPART, terms, matrix, signing } from "./build.ts";

export const WAVE1_LEGAL = [
  // Fitness
  tpl("fitness.training-agreement", "fitness", "Personal training agreement", ["intake"], "Have clients choose a training package, review the session rules and sign.", {
    cats: "terms waiver",
    teams: "founders operations",
    subs: "personal-training",
    added: "2026-11-03",
    intro: "Choose your package and read the session rules. Your trainer keeps a signed copy.",
    fields: [
    terms("Session rules", ["Sessions last 60 minutes.", "Please cancel at least 24 hours in advance; otherwise, the session counts as used.", "Packages expire 6 months after purchase and cannot be refunded once started.", "Exercise carries a risk of injury. You take part by choice and release the trainer and gym from claims for injuries they did not cause through their own carelessness."]),
    one("Package", ["Single session", "5 sessions", "10 sessions", "20 sessions"], { required: true }),
    date("Preferred date of first session"), fullName(), email("Email"), text("Emergency contact", { required: true, key: "emergency" }),
    agree("I agree to the session rules above."), sign("Signature"),
  ],
    submit: "Sign agreement",
    end: ["Your agreement has been signed", "Your trainer will contact you to schedule your first session."],
  }),

  // Sports
  tpl("sports.youth-waiver", "sports", "Youth player waiver", ["registration", "intake"], "Have a parent or guardian review and sign the waiver for each player under 18.", {
    cats: "waiver consent",
    teams: "operations volunteers",
    added: "2026-11-03",
    intro: "A parent or guardian should complete this form for each player under 18.",
    pages: [
    { title: "Terms of participation", fields: [
      terms("Terms of participation", ["Sports involve contact, falls and other risks of injury.", "Coaches and volunteers work to keep play safe but cannot remove every risk.", "You accept these risks for your child and release the club, its coaches and volunteers from claims for injuries that happen during normal play.", "If you cannot be reached, staff may obtain emergency medical care for your child.", "Your child will follow the club's code of conduct."]),
      text("Player's full name", { required: true }), date("Player's date of birth", { required: true, half: true }), text("Team or age group", { half: true })] },
    { title: "Parent or guardian", fields: [
      fullName("Parent or guardian name"), email("Email"), phone("Phone", { required: true }), text("Emergency contact name", { required: true, half: true }), phone2("Emergency contact phone", { required: true, half: true }),
      agree("I accept these terms for my child."), sign("Parent or guardian signature"),
    ] },
  ],
    submit: "Sign and submit",
    end: ["Your signed waiver has been received", "A copy will arrive by email shortly."],
  }),
  tpl("sports.media-release", "sports", "Player photo and media release", ["intake"], "Record signed permission for how a player's photos and video may be used.", {
    cats: "release consent",
    teams: "marketing volunteers",
    added: "2026-11-03",
    intro: "Please tell us how we may share photos and video of the player.",
    fields: [
    text("Player's full name", { required: true, key: "player" }),
    terms("About this release", ["We do not pay for photos or video, and we do not sell them.", "You can change your choices at any time by emailing the club.", "Changes apply to new posts from that day on."]),
    many("Where may we use the photos and video?", ["Club website", "Social media", "Newsletters", "Local news", "Printed flyers"], { required: true, key: "where" }),
    one("How may we name the player?", ["Full name", "First name only", "No name"], { required: true }),
    one("What is your relationship to the player?", ["I am the player", "I am a parent or guardian"], { required: true, key: "you_are" }), fullName("Your name"), email("Email"), sign("Signature"),
  ],
    submit: "Sign and submit",
    end: ["Your choices have been saved", "You may email the club at any time to change them."],
  }),

  // Beauty
  tpl("beauty.tattoo-consent", "beauty", "Tattoo consent form", ["intake"], "Have clients review the risks, approve the design and sign before a tattoo.", {
    cats: "consent waiver",
    teams: "operations founders",
    subs: "tattoo",
    added: "2026-11-03",
    intro: "Please complete this form before your appointment and bring the same photo ID.",
    pages: [
    { title: "Important information", fields: [
      terms("Important information", ["A tattoo is permanent. Removal is costly and may not be complete.", "Results depend on your skin and on how you follow aftercare.", "Colors can fade over time.", "You are 18 or older and not under the influence of alcohol or drugs.", "You have told your artist about any skin conditions, allergies or health issues that could affect healing."]),
      long("Description of the design", { required: true }), text("Placement on the body", { required: true, half: true }), date("Appointment date", { required: true, half: true })] },
    { title: "Your details", fields: [
      fullName(), date("Date of birth", { required: true, half: true }), email("Email"), phone("Phone", { required: true }), file("Photo ID", { required: true }),
      agree("I approve the design, spelling and placement, and I will follow the aftercare instructions."), sign("Signature"),
    ] },
  ],
    submit: "Sign and submit",
    end: ["Your signed consent form has been received", "Your artist will review this form with you before starting."],
  }),

  // Creative
  tpl("creative.photo-release", "creative", "Photo release", ["intake"], "Record signed permission to use photos from a session and where they may appear.", {
    cats: "release consent",
    teams: "marketing operations",
    subs: "photography",
    added: "2026-11-03",
    intro: "This form gives us permission to use photos from your session. Please choose where they may appear.",
    fields: [
    terms("Terms of this release", ["You give us permission to use these photos without payment.", "We own the photos.", "You can ask us to stop using them in new work at any time.", "We cannot recall printed items or past posts."]),
    many("Where may we use the photos?", ["Our website", "Social media", "Advertising", "Print", "Portfolio and awards"], { required: true, key: "where" }),
    one("May we use your name?", ["Yes, full name", "First name only", "No name"], { required: true }),
    date("Date of the shoot or event", { required: true, half: true, key: "shoot_date" }),
    yesno("Is the person in the photos under 18?", { required: true, key: "minor" }), text("Parent or guardian name", { required: true, show: { key: "minor", op: "is", value: true } }),
    fullName(), email("Email"), sign("Signature"),
  ],
    submit: "Sign and submit",
    end: ["Your signed release has been received", "A copy will arrive by email shortly."],
  }),
  tpl("creative.model-release", "creative", "Model release", ["intake"], "Record a model's signed agreement to image usage, payment and terms.", {
    cats: "release terms",
    teams: "operations founders",
    subs: "photography video",
    added: "2026-11-03",
    intro: "Please read the terms, choose what you agree to and sign.",
    pages: [
    { title: "Terms of the release", fields: [
      terms("Terms of the release", ["The photographer owns the images and may edit them.", "Images will not be used in a misleading or offensive way.", "The payment below is the full payment for the usage you select."]),
      many("Permitted usage", ["Editorial", "Advertising", "Stock sales", "Portfolio", "Social media"], { required: true }),
      one("Duration of permission", ["1 year", "3 years", "5 years", "No end date"], { required: true }),
      one("Payment", ["Paid fee", "Prints or files in exchange", "No payment"], { required: true, key: "payment" }), money("Fee amount", { required: true, min: 0, show: { key: "payment", op: "is", value: "Paid fee" } }),
    ] },
    { title: "Model details", fields: [
      fullName("Model's legal name"), text("Name to use for credit", { half: true }), date("Shoot date", { required: true, half: true }), email("Email"),
      yesno("Is the model under 18?", { required: true, key: "minor" }), text("Parent or guardian name", { required: true, show: { key: "minor", op: "is", value: true } }), sign("Signature"),
    ] },
  ],
    submit: "Sign and submit",
    end: ["Your signed release has been received", "A copy will arrive by email shortly."],
  }),
  tpl("creative.contract-signoff", "creative", "Client contract sign-off", ["intake"], "Have clients confirm the project details, review the key terms and sign.", {
    cats: "terms client-onboarding",
    teams: "founders finance",
    subs: "design-studios",
    added: "2026-11-03",
    intro: "Please check that the details match our proposal, then sign to start the project.",
    fields: [
    text("Project name", { required: true }), money("Project fee", { required: true, min: 0, half: true }), date("Target delivery date", { half: true }),
    one("Payment schedule", ["50% at the start, 50% on delivery", "Payment in full at the start", "Monthly payments"], { required: true }),
    terms("Key terms", ["Work starts once the first payment clears.", "The fee covers two rounds of changes.", "Extra work is billed at our hourly rate after you approve it.", "You own the final files once paid in full."], { key: "key_terms" }),
    text("Company or client name", { required: true, key: "client" }), fullName("Name of signer"), jobTitle(), email("Email"),
    agree("I have read the full contract and can sign for the company named above."), sign("Signature"),
  ],
    submit: "Sign contract",
    end: ["Your signed contract has been received", "We will send the first invoice and a proposed time for the kickoff meeting."],
  }),

  // Education
  tpl("education.field-trip", "education", "Field trip permission slip", ["intake"], "Collect a parent's signed permission, pickup plans and notes for a school trip.", {
    cats: "consent",
    teams: "teachers",
    subs: "schools",
    added: "2026-11-03",
    intro: "Please submit this form by the date your child's teacher gave you.",
    pages: [
    { title: "About the trip", fields: [
      terms("About the trip", ["Students travel with staff and follow school rules for the whole trip.", "If your child needs urgent care and we cannot reach you, staff will call emergency services.", "Please return this form by the date your child's teacher gave you."]),
      text("Student's full name", { required: true, half: true }), text("Class or grade", { required: true, half: true }),
      one("May your child go on this trip?", ["Yes", "No"], { required: true, key: "may_go" }),
      one("How will your child get home?", ["School bus", "Pickup at school", "Walking home", "Other"], { show: { key: "may_go", op: "is", value: "Yes" } }),
      yesno("Would you be available to help as a chaperone?", { show: { key: "may_go", op: "is", value: "Yes" } }),
    ] },
    { title: "Parent or guardian", fields: [
      fullName("Parent or guardian name"), email("Email"), phone("Phone number on the day of the trip", { required: true }), long("Is there anything the trip leaders should know?"), sign("Parent or guardian signature"),
    ] },
  ],
    submit: "Sign and submit",
    end: ["Your response has been received", "Your child's teacher will send any trip updates by email."],
  }),
  tpl("education.childcare-consent", "education", "Childcare consent form", ["intake"], "Collect pickup, photo and outing permissions for each child in your care.", {
    cats: "consent release",
    teams: "care operations",
    subs: "childcare",
    added: "2026-11-03",
    intro: "Please complete one form per child. You can update your choices at any time.",
    pages: [
      {
        title: "Child's details",
        fields: [text("Child's full name", { required: true }), date("Child's date of birth", { required: true }), fullName("Parent or guardian name"), email("Email"), phone("Phone", { required: true })],
      },
      {
        title: "Permissions",
        fields: [
          long("Who else is authorized to pick up your child?", { placeholder: "Name, relationship and phone for each person" }),
          yesno("May we take photos of your child for parent updates?", { required: true }),
          yesno("May we share photos on our website or social media?", { required: true, save: "photo_consent", show: when("May we take photos of your child for parent updates?", "is", true) }),
          yesno("May your child go on walks and local outings with staff?", { required: true }),
          yesno("May staff apply sunscreen that you provide?", { required: true }),
          agree("If I cannot be reached in an emergency, I allow staff to obtain medical care for my child."),
          sign("Signature"),
        ],
      },
    ],
    submit: "Sign and submit",
    end: ["Your choices have been saved", "Please let us know at any time if you would like to change them."],
  }),

  // Events
  tpl("events.event-waiver", "events", "Event participation waiver", ["registration", "intake"], "Have participants review the risks and sign a release before an event.", {
    cats: "waiver event-registration",
    teams: "events operations",
    added: "2026-11-03",
    intro: "All participants must sign before the event. A parent signs for anyone under 18.",
    fields: [
    terms("Risks and release", ["This event involves physical activity and a risk of injury, illness or damage to property.", "Organizers, sponsors and volunteers are not responsible for losses during the event unless they are caused by their own carelessness.", "Event photos and video may include you.", "A parent signs for anyone under 18."]),
    text("Event name", { required: true }), fullName("Participant name"), date("Date of birth", { required: true, half: true }), email("Email"),
    text("Emergency contact name", { required: true, half: true }), phone2("Emergency contact phone", { required: true, half: true }),
    yesno("Is the participant under 18?", { required: true, key: "minor" }), text("Parent or guardian name", { required: true, show: { key: "minor", op: "is", value: true } }),
    agree("I have read this waiver, understand the risks and take part by choice."), sign("Signature"),
  ],
    submit: "Sign and register",
    end: ["Your registration has been received", "Please bring your ID on the day of the event. A copy of the waiver is in your email."],
  }),

  // Healthcare
  tpl("healthcare.treatment-consent", "healthcare", "Treatment consent", ["intake"], "Record a patient's signed consent after a treatment has been explained.", {
    phi: true,
    cats: "consent",
    teams: "care",
    subs: "clinics",
    added: "2026-11-03",
    intro: "Your provider will explain the treatment before you sign. Please ask any questions you have.",
    fields: [
    text("Treatment or procedure", { required: true, half: true }), text("Provider", { required: true, half: true }),
    terms("Your consent", ["Your provider has explained what the treatment involves, the expected benefits and the risks.", "You have been told about other options, including no treatment.", "No result is guaranteed.", "You may withdraw consent at any time before the treatment starts."]),
    fullName("Patient name"), date("Date of birth", { required: true, half: true }), email("Email"), long("Allergies and current medicines"),
    yesno("Did you need an interpreter for this discussion?", { key: "did_you_need_an_interpreter" }), text("Interpreter's name", { required: true, show: when("Did you need an interpreter for this discussion?", "is", true) }),
    agree("I agree to the treatment named above, and my questions were answered."), ...signing(),
  ],
    version: 2,
    copy: true,
    submit: "Sign and submit",
    end: ["Your signed consent has been received", "Your care team has a copy and will see you at your visit."],
  }),

  // Wellness
  tpl("wellness.telehealth-consent", "wellness", "Telehealth therapy consent", ["intake"], "Have clients review how online therapy sessions work and sign their consent.", {
    phi: true,
    cats: "consent terms",
    teams: "care",
    subs: "therapy",
    added: "2026-11-03",
    intro: "Please read and sign before your first video session.",
    fields: [
    terms("How online sessions work", ["Sessions take place over a secure video link and are never recorded.", "If the call drops, your therapist will call you back by phone.", "Tell your therapist at the start of a session if you are somewhere else that day, since they are licensed state by state.", "In a crisis, call your local emergency number instead of waiting for a session.", "Join from a private place.", "Please give 24 hours' notice to cancel; otherwise, the full fee applies."]),
    fullName(), date("Date of birth", { required: true }), email("Email"), phone("Phone", { required: true }),
    text("Where will you usually be during sessions?", { required: true, key: "place", placeholder: "Street, city and state", help: "So your therapist can send help to the right place." }),
    text("Emergency contact name", { required: true, half: true }), phone2("Emergency contact phone", { required: true, half: true }),
    agree("I understand the benefits and limits of online therapy and agree to the terms above."), sign("Signature"), date("Date signed", { required: true }),
  ],
    version: 2,
    copy: true,
    submit: "Sign and submit",
    end: ["Your signed consent has been received", "Your therapist will send the video link before you meet."],
  }),

  // Any business
  tpl("general.data-access-request", "general", "Data access request", ["request"], "Let people ask for a copy of the personal data you hold on them.", {
    cats: "data-request",
    teams: "support operations",
    added: "2026-11-03",
    intro: "Please tell us who you are and what you would like to receive. We will reply within one month.",
    pages: [
      {
        title: "Your request",
        fields: [
          country("Country", { required: true }),
          one("Your relationship with us", ["Customer", "Former customer", "Website visitor", "Job applicant", "Employee or former employee", "Other"], { required: true }),
          many("What information would you like to receive?", ["A copy of my personal data", "Details of the data you hold and why", "Details of who you share it with", "Details of how long you keep it"], { required: true, save: "data_request" }),
          one("How would you like to receive it?", ["Email", "Secure download link", "Mail"], { key: "how_should_we_send_it", required: true }),
          address("Mailing address", { required: true, show: when("How would you like to receive it?", "is", "Mail") }),
        ],
      },
      {
        title: "About you",
        fields: [
          fullName(),
          email("Email address we have on file"),
        ],
      },
      {
        title: "Confirmation",
        fields: [
          yesno("Are you making this request for someone else?", { key: "are_you_asking_for_someone", required: true }),
          file("Proof of authority to act on their behalf", { required: true, show: when("Are you making this request for someone else?", "is", true) }),
          agree("The information I have provided is true. I understand you may ask me to confirm my identity."),
        ],
      },
    ],
    submit: "Submit request",
    end: ["Your request has been received", "We will confirm your identity by email, then reply within one month."],
  }),
  tpl("general.data-deletion-request", "general", "Data deletion request", ["request"], "Let people ask you to erase the personal data you hold on them.", {
    cats: "data-request",
    teams: "support operations",
    added: "2026-11-03",
    intro: "Use this form to ask us to delete your personal data. If the law requires us to keep a record, we will tell you which one and why.",
    fields: [
      many("What would you like us to delete?", ["All my personal data", "My account and profile", "Marketing contact details", "Messages and recordings", "Other"], { key: "what_should_we_delete", required: true }),
      long("What other data would you like us to delete?", { show: when("What would you like us to delete?", "any", ["Other"]) }),
      yesno("May we keep your email on a do-not-contact list to prevent marketing?", { key: "keep_your_email_on_a", required: true }),
      fullName(),
      email("Email address we have on file"),
      phone("Phone number we have on file"),
      agree("I understand deleting data cannot be undone and may close my account.", { key: "i_understand_deleting_data_cant" }),
      agree("I am the person named above, or I am authorized to act for them."),
    ],
    submit: "Submit request",
    end: ["Your request has been received", "We will confirm your identity, then email you when your data has been deleted."],
  }),
  tpl("general.terms-agreement", "general", "Terms agreement", ["intake"], "Have customers review your terms and accept them with a signature.", {
    cats: "terms",
    teams: "operations founders",
    added: "2026-11-03",
    intro: "Please read the terms below. A signed copy will be emailed to you.",
    fields: [
    terms("Terms", ["Our terms of service cover what we provide, fees and payment.", "Either side can end the agreement as the terms describe.", "Our privacy policy explains how we handle your data.", "A signed copy will be emailed to you."]),
    one("In what capacity are you signing?", ["As an individual", "On behalf of a company"], { required: true, key: "signing_as" }), text("Company name", { required: true, show: { key: "signing_as", op: "is", value: "On behalf of a company" } }),
    fullName(), email("Email"), agree("I have read and agree to the terms of service and privacy policy."), sign("Signature"),
  ],
    submit: "Sign and accept",
    end: ["Your acceptance has been received", "A copy of the terms you accepted is in your email."],
  }),

  // SaaS
  tpl("saas.dpa-request", "saas", "Data processing agreement request", ["request", "lead"], "Collect the details your legal team needs to send or sign a DPA.", {
    cats: "data-request terms",
    teams: "sales operations",
    added: "2026-11-03",
    intro: "Tell us about your company and we will send a DPA ready to sign.",
    pages: [
      {
        title: "Your company",
        fields: [
          fullName(),
          email(),
          company(undefined, { required: true }),
          text("Legal entity name", { required: true }),
          country("Country of registration", { required: true }),
          one("Are you a current customer?", ["Yes", "Not yet, we are evaluating"], { required: true }),
        ],
      },
      {
        title: "Agreement details",
        fields: [
          many("Which privacy laws apply to your company?", ["GDPR (EU)", "UK GDPR", "CCPA (California)", "LGPD (Brazil)", "Not sure"], { required: true }),
          one("Which DPA would you like to use?", ["Your standard DPA", "Our company's DPA"], { key: "which_dpa_should_we_use", required: true, save: "dpa_type" }),
          file("Please upload your DPA", { required: true, show: when("Which DPA would you like to use?", "is", "Our company's DPA") }),
          text("Signer name and title", { required: true }),
          email2("Signer email", { required: true }),
          date("Date needed by"),
        ],
      },
    ],
    submit: "Submit request",
    end: ["Your request has been received", "Our legal team will send the DPA within two business days."],
  }),
  tpl("saas.account-closure", "saas", "Account closure request", ["request"], "Let account owners request closure and choose what happens to their data.", {
    cats: "offboarding data-request",
    teams: "success support",
    added: "2026-11-03",
    intro: "Only an account owner can close an account. We will confirm by email before anything is deleted.",
    pages: [
      {
        title: "Closure details",
        fields: [
          one("What is your primary reason for closing the account?", ["Cost", "Missing features", "Moving to another product", "End of project", "Difficult to use", "Other"], { required: true, save: "closure_reason" }),
          one("What would you like us to do with your data?", ["Send me an export, then delete the data", "Delete the data immediately", "Keep the data for 90 days, then delete it"], { key: "what_should_happen_to_your", required: true }),
          many("What would you like to include in the export?", ["Records", "Files", "Reports", "Users and settings"], { show: when("What would you like us to do with your data?", "is", "Send me an export, then delete the data") }),
          date("Preferred closure date", { required: true }),
          long("How could we have served you better?"),
          agree("I understand closing the account removes access for every user in it."),
          agree("I am an owner of this account."),
        ],
      },
      {
        title: "Your account",
        fields: [
          fullName(),
          email("Account owner email"),
          company("Company or workspace name", { required: true }),
        ],
      },
    ],
    submit: "Submit request",
    end: ["Your request has been received", "We will email you to confirm before the account is closed."],
  }),

  // Media
  tpl("media.interview-release", "media", "Interview release", ["intake"], "Record a guest's signed permission for how an interview may be used.", {
    cats: "release consent",
    teams: "operations marketing",
    added: "2026-11-03",
    intro: "Thank you for speaking with us. This form confirms how we may use the interview.",
    fields: [
    terms("Terms of this release", ["We may record, edit and shorten the interview.", "We may publish it in the formats you select below, now and later.", "Edits will not change the meaning of what you said.", "The interview is unpaid."]),
    many("Which formats may we publish?", ["Audio", "Video", "Written quotes", "Photos"], { required: true, key: "formats" }),
    one("How would you like to be named?", ["Full name and title", "Full name only", "First name only", "No name"], { required: true }),
    text("Story or episode title", { required: true, half: true, key: "story" }), date("Interview date", { required: true, half: true }),
    fullName(), email("Email"), phone(), sign("Signature"),
  ],
    submit: "Sign and submit",
    end: ["Your signed release has been received", "We will let you know when the story is published."],
  }),

  // Pets
  tpl("pets.boarding-waiver", "pets", "Boarding waiver", ["intake"], "Have owners sign the boarding terms and provide care details before drop-off.", {
    cats: "waiver consent",
    teams: "operations care",
    added: "2026-11-03",
    intro: "Please complete this form before drop-off, and bring your pet's food and any medicine.",
    pages: [
    { title: "Boarding terms", fields: [
      terms("Boarding terms", ["Pets who play in groups can get minor scrapes, and a new place can upset a pet's stomach. We supervise every pet closely.", "If your pet needs a veterinarian, we will call you first.", "Veterinary costs are the owner's responsibility.", "Please bring your pet's food and any medicine to drop-off."]),
      text("Pet's name", { required: true, half: true }), drop("Species", ["Dog", "Cat", "Other"], { required: true, half: true }), range("Boarding dates", { required: true }),
      file("Vaccine records", { required: true }), text("Veterinarian's name and phone number", { required: true }), money("Maximum veterinary spending before we reach you", { min: 0 }),
    ] },
    { title: "Owner details", fields: [fullName("Owner name"), email("Email"), phone("Phone", { required: true }), agree("I have read the boarding terms and accept the risks of boarding."), sign("Signature")] },
  ],
    submit: "Sign and submit",
    end: ["Your boarding form has been received", "We will confirm drop-off and pickup times by email."],
  }),

  // HR
  tpl("hr.policy-signoff", "hr", "New hire policy sign-off", ["intake"], "Record that a new employee has read, understood and signed company policies.", {
    internal: true,
    cats: "employee-onboarding terms",
    teams: "hr",
    added: "2026-11-03",
    intro: "Please read each policy in the handbook before you sign.",
    fields: [
    many("Which policies have you read?", ["Employee handbook", "Code of conduct", "Anti-harassment policy", "IT and security policy", "Leave policy"], { required: true, key: "policies" }),
    terms("About this sign-off", ["Signing confirms you received and read these policies.", "It is not a contract for a set length of employment.", "Policies may change, and we will notify you when they do.", "You will keep company and customer information private, during and after your employment."]),
    fullName("Employee name"), text("Department", { half: true }), date("Start date", { required: true, half: true }),
    agree("I have read the policies above and will follow them."), sign("Signature"),
  ],
    submit: "Sign and submit",
    end: ["Your sign-off has been recorded", "HR will keep a copy in your file."],
  }),
  tpl("hr.offboarding-checklist", "hr", "Offboarding checklist", ["request"], "Track the return of equipment, removal of access and final pay for departing staff.", {
    internal: true,
    cats: "offboarding checklist",
    teams: "hr it",
    added: "2026-11-03",
    intro: "Please complete this form with the employee on or before their last day.",
    fields: [
    text("Employee name", { required: true, half: true }), date("Last day of employment", { required: true, half: true }),
    matrix("Equipment", ["Laptop", "Phone", "Badge and keys", "Company card"], ["Returned", "Missing", "N/A"], { required: true }),
    matrix("Access", ["Email", "Shared drives", "Business apps", "Building", "Social media accounts"], ["Removed", "Still active", "N/A"], { required: true }),
    matrix("Pay and benefits", ["Final pay explained", "Unused vacation", "Health coverage", "Retirement plan"], ["Completed", "Pending", "N/A"], { required: true }),
    email2("Personal email for final documents", { required: true, key: "personal_email" }), address("Mailing address for tax forms"),
    agree("I have returned all company property and kept no confidential files."), sign("Employee signature"),
  ],
    submit: "Save checklist",
    end: ["Your checklist has been saved", "The checklist has been added to the employee's file."],
  }),
  tpl("hr.background-check-consent", "hr", "Background check consent", ["intake"], "Explain what a background check covers and collect the applicant's signed consent.", {
    cats: "consent employee-onboarding",
    teams: "recruiting hr",
    added: "2026-11-03",
    intro: "Your details are shared only with our screening provider and are used only for this check.",
    fields: [
    terms("What the check covers", ["We may obtain a report about you from a screening company.", "It may cover your identity, work history, education, criminal records and, for driving roles, your driving record.", "You may request a copy and dispute anything that is incorrect.", "Your details are shared only with our screening provider and are used only for this check."]),
    fullName("Full legal name"), text("Other names you have used"), date("Date of birth", { required: true, half: true }), text("Position you are joining", { required: true, half: true }),
    email("Email"), phone("Phone", { required: true }), address("Current address", { required: true }),
    yesno("Would you like to receive a free copy of the report?", { key: "copy" }), agree("I allow the company and its screening provider to run this background check."), sign("Signature"),
  ],
    submit: "Sign and submit",
    end: ["Your consent has been received", "We will let you know when the check is complete."],
  }),
];
