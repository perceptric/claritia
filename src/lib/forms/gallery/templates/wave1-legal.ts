// Wave 1, consent and legal: consents, waivers, photo and media releases, data requests, terms sign-offs, and the
// policy and offboarding forms HR keeps on file.
import { address, agree, company, country, date, drop, email, email2, file, fullName, hidden, jobTitle, long, many, money, one, phone, phone2, range, sign, statement, text, tpl, when, yesno, DAYPART, terms, matrix, signing } from "./build.ts";

export const WAVE1_LEGAL = [
  // Fitness
  tpl("fitness.training-agreement", "fitness", "Personal training agreement", ["intake"], "Session rules in plain words, then a signature.", {
    cats: "terms waiver",
    teams: "founders operations",
    subs: "personal-training",
    added: "2026-11-03",
    intro: "Choose your package and read the session rules. Your trainer keeps a signed copy.",
    fields: [
    terms("Session rules", ["Sessions last 60 minutes.", "Cancel at least 24 hours ahead, or the session counts as used.", "Packages expire 6 months after purchase and can't be refunded once started.", "Exercise carries a risk of injury. You take part by choice and release the trainer and gym from claims for injuries they didn't cause through their own carelessness."]),
    one("Package", ["Single session", "5 sessions", "10 sessions", "20 sessions"], { required: true }),
    date("First session"), fullName(), email("Email"), text("Someone to call in an emergency", { required: true, key: "emergency" }),
    agree("I agree to the session rules above."), sign("Signature"),
  ],
    submit: "Sign and start",
    end: ["You're all set", "Your trainer will reach out to book your first session."],
  }),

  // Sports
  tpl("sports.youth-waiver", "sports", "Youth player waiver", ["registration", "intake"], "A parent reads, agrees and signs for each player.", {
    cats: "waiver consent",
    teams: "operations volunteers",
    added: "2026-11-03",
    intro: "A parent or guardian fills this in for each player under 18.",
    pages: [
    { title: "What you agree to", fields: [
      terms("What you agree to", ["Sports involve contact, falls and other risks of injury.", "Coaches and volunteers work to keep play safe but can't remove every risk.", "You accept these risks for your child and release the club, its coaches and volunteers from claims for injuries that happen during normal play.", "If you can't be reached, staff may get emergency medical care for your child.", "Your child will follow the club's code of conduct."]),
      text("Player's full name", { required: true }), date("Player's date of birth", { required: true, half: true }), text("Team or age group", { half: true })] },
    { title: "Parent or guardian", fields: [
      fullName("Parent or guardian name"), email("Email"), phone("Phone", { required: true }), text("Emergency contact name", { required: true, half: true }), phone2("Emergency contact phone", { required: true, half: true }),
      agree("I accept these terms for my child."), sign("Parent or guardian signature"),
    ] },
  ],
    submit: "Sign and send",
    end: ["Thanks, the waiver is signed", "A copy is on its way to your email."],
  }),
  tpl("sports.media-release", "sports", "Player photo and media release", ["intake"], "Where a player's photos may go, agreed and signed.", {
    cats: "release consent",
    teams: "marketing volunteers",
    added: "2026-11-03",
    intro: "Tell us how we may share photos and video of your player.",
    fields: [
    text("Player's full name", { required: true, key: "player" }),
    terms("About this release", ["We don't pay for photos or video, and we don't sell them.", "You can change your choices at any time by emailing the club.", "Changes apply to new posts from that day on."]),
    many("Where we may use them", ["Club website", "Social media", "Newsletters", "Local news", "Printed flyers"], { required: true, key: "where" }),
    one("How we may name the player", ["Full name", "First name only", "No name"], { required: true }),
    one("You are", ["The player", "A parent or guardian"], { required: true, key: "you_are" }), fullName("Your name"), email("Email"), sign("Signature"),
  ],
    submit: "Sign and send",
    end: ["Thanks, your choices are saved", "Email the club any time to change them."],
  }),

  // Beauty
  tpl("beauty.tattoo-consent", "beauty", "Tattoo consent form", ["intake"], "What to know, what you approve, and a signature.", {
    cats: "consent waiver",
    teams: "operations founders",
    subs: "tattoo",
    added: "2026-11-03",
    intro: "Fill this in before your appointment and bring the same photo ID.",
    pages: [
    { title: "Before you sign", fields: [
      terms("Before you sign", ["A tattoo is permanent. Removal is costly and may not be complete.", "Results depend on your skin and on how you follow aftercare.", "Colors can fade over time.", "You're 18 or older and not under the influence of alcohol or drugs.", "You've told your artist about any skin conditions, allergies or health issues that could affect healing."]),
      long("Design", { required: true }), text("Placement on the body", { required: true, half: true }), date("Appointment date", { required: true, half: true })] },
    { title: "You", fields: [
      fullName(), date("Date of birth", { required: true, half: true }), email("Email"), phone("Phone", { required: true }), file("Photo ID", { required: true }),
      agree("I approve the design, spelling and placement, and I will follow the aftercare instructions."), sign("Signature"),
    ] },
  ],
    submit: "Sign and send",
    end: ["Thanks, you're ready", "Your artist will go over this with you before starting."],
  }),

  // Creative
  tpl("creative.photo-release", "creative", "Photo release", ["intake"], "Where photos may appear, in four short terms.", {
    cats: "release consent",
    teams: "marketing operations",
    subs: "photography",
    added: "2026-11-03",
    intro: "This lets us use photos from your session. Choose where they may appear.",
    fields: [
    terms("What this means", ["You give us permission to use these photos without payment.", "We own the photos.", "You can ask us to stop using them in new work at any time.", "We can't recall printed items or past posts."]),
    many("Where we may use the photos", ["Our website", "Social media", "Ads", "Print", "Portfolio and awards"], { required: true, key: "where" }),
    one("Can we name you?", ["Yes, full name", "First name only", "No name"], { required: true }),
    date("Date of the shoot or event", { required: true, half: true, key: "shoot_date" }),
    yesno("Is the person in the photos under 18?", { required: true, key: "minor" }), text("Parent or guardian name", { required: true, show: { key: "minor", op: "is", value: true } }),
    fullName(), email("Email"), sign("Signature"),
  ],
    submit: "Sign and send",
    end: ["Thanks, the release is signed", "A copy is on its way to your email."],
  }),
  tpl("creative.model-release", "creative", "Model release", ["intake"], "Usage, payment and terms on one sheet, signed.", {
    cats: "release terms",
    teams: "operations founders",
    subs: "photography video",
    added: "2026-11-03",
    intro: "Read the terms, choose what you agree to and sign.",
    pages: [
    { title: "The terms", fields: [
      terms("The terms", ["The photographer owns the images and may edit them.", "Images won't be used in a misleading or offensive way.", "The payment below is the full payment for the usage you pick."]),
      many("Usage", ["Editorial", "Advertising", "Stock sales", "Portfolio", "Social media"], { required: true }),
      one("For how long?", ["1 year", "3 years", "5 years", "No end date"], { required: true }),
      one("Payment", ["Paid fee", "Prints or files in trade", "No payment"], { required: true, key: "payment" }), money("Fee", { required: true, min: 0, show: { key: "payment", op: "is", value: "Paid fee" } }),
    ] },
    { title: "Model", fields: [
      fullName("Model's legal name"), text("Name to credit", { half: true }), date("Shoot date", { required: true, half: true }), email("Email"),
      yesno("Is the model under 18?", { required: true, key: "minor" }), text("Parent or guardian name", { required: true, show: { key: "minor", op: "is", value: true } }), sign("Signature"),
    ] },
  ],
    submit: "Sign and send",
    end: ["Thanks, the release is signed", "A copy is on its way to your email."],
  }),
  tpl("creative.contract-signoff", "creative", "Client contract sign-off", ["intake"], "The key terms, numbered, with room to sign.", {
    cats: "terms client-onboarding",
    teams: "founders finance",
    subs: "design-studios",
    added: "2026-11-03",
    intro: "Check that the details match our proposal, then sign to start the project.",
    fields: [
    text("Project name", { required: true }), money("Project fee", { required: true, min: 0, half: true }), date("Target delivery date", { half: true }),
    one("Payment schedule", ["50% to start, 50% on delivery", "Paid in full to start", "Monthly"], { required: true }),
    terms("Key terms", ["Work starts once the first payment clears.", "The fee covers two rounds of changes.", "Extra work is billed at our hourly rate after you approve it.", "You own the final files once paid in full."], { key: "key_terms" }),
    text("Company or client name", { required: true, key: "client" }), fullName("Signer name"), jobTitle(), email("Email"),
    agree("I have read the full contract and can sign for the company named above."), sign("Signature"),
  ],
    submit: "Sign and start",
    end: ["Thanks, we're ready to start", "We'll send the first invoice and a kickoff time."],
  }),

  // Education
  tpl("education.field-trip", "education", "Field trip permission slip", ["intake"], "The trip rules, a yes or no, and a signature.", {
    cats: "consent",
    teams: "teachers",
    subs: "schools",
    added: "2026-11-03",
    intro: "Please send this by the date your child's teacher gave you.",
    pages: [
    { title: "About the trip", fields: [
      terms("About the trip", ["Students travel with staff and follow school rules for the whole trip.", "If your child needs urgent care and we can't reach you, staff will call emergency services.", "Send this by the date your child's teacher gave you."]),
      text("Student's full name", { required: true, half: true }), text("Class or grade", { required: true, half: true }),
      one("May your child go on this trip?", ["Yes", "No"], { required: true, key: "may_go" }),
      one("How will your child get home?", ["School bus", "Picked up at school", "Walks home", "Other"], { show: { key: "may_go", op: "is", value: "Yes" } }),
      yesno("Can you help as a chaperone?", { show: { key: "may_go", op: "is", value: "Yes" } }),
    ] },
    { title: "Parent or guardian", fields: [
      fullName("Parent or guardian name"), email("Email"), phone("Phone on the trip day", { required: true }), long("Anything the trip leaders should know?"), sign("Parent or guardian signature"),
    ] },
  ],
    submit: "Sign and send",
    end: ["Thanks, we got your answer", "Your child's teacher will send any trip updates by email."],
  }),
  tpl("education.childcare-consent", "education", "Childcare consent form", ["intake"], "Pickup, photo and outing permissions for each child in care.", {
    cats: "consent release",
    teams: "care operations",
    subs: "childcare",
    added: "2026-11-03",
    intro: "One form per child. You can update your choices at any time.",
    pages: [
      {
        title: "Child",
        fields: [text("Child's full name", { required: true }), date("Child's date of birth", { required: true }), fullName("Parent or guardian name"), email("Email"), phone("Phone", { required: true })],
      },
      {
        title: "Permissions",
        fields: [
          long("Who else may pick up your child?", { placeholder: "Name, relationship and phone for each person" }),
          yesno("May we take photos of your child for parent updates?", { required: true }),
          yesno("May we share photos on our website or social media?", { required: true, save: "photo_consent", show: when("May we take photos of your child for parent updates?", "is", true) }),
          yesno("May your child go on walks and local outings with staff?", { required: true }),
          yesno("May staff put on sunscreen you provide?", { required: true }),
          agree("If I can't be reached in an emergency, I allow staff to get medical care for my child."),
          sign("Signature"),
        ],
      },
    ],
    submit: "Sign and send",
    end: ["Thanks, your choices are saved", "Tell us any time you want to change them."],
  }),

  // Events
  tpl("events.event-waiver", "events", "Event participation waiver", ["registration", "intake"], "Risks and release in plain terms, signed to join.", {
    cats: "waiver event-registration",
    teams: "events operations",
    added: "2026-11-03",
    intro: "Everyone taking part signs before the event. A parent signs for anyone under 18.",
    fields: [
    terms("Risks and release", ["This event involves physical activity and a risk of injury, illness or damage to property.", "Organizers, sponsors and volunteers aren't responsible for losses during the event unless they're caused by their own carelessness.", "Event photos and video may include you.", "A parent signs for anyone under 18."]),
    text("Event", { required: true }), fullName("Participant name"), date("Date of birth", { required: true, half: true }), email("Email"),
    text("Emergency contact name", { required: true, half: true }), phone2("Emergency contact phone", { required: true, half: true }),
    yesno("Is the participant under 18?", { required: true, key: "minor" }), text("Parent or guardian name", { required: true, show: { key: "minor", op: "is", value: true } }),
    agree("I have read this waiver, understand the risks and take part by choice."), sign("Signature"),
  ],
    submit: "Sign and register",
    end: ["Thanks, you're signed in", "Bring your ID on the day. A copy of the waiver is in your email."],
  }),

  // Healthcare
  tpl("healthcare.treatment-consent", "healthcare", "Treatment consent", ["intake"], "What was explained, and consent to go ahead.", {
    phi: true,
    cats: "consent",
    teams: "care",
    subs: "clinics",
    added: "2026-11-03",
    intro: "Your provider explains the treatment before you sign. Ask any questions you have.",
    fields: [
    text("Treatment or procedure", { required: true, half: true }), text("Provider", { required: true, half: true }),
    terms("Your consent", ["Your provider has explained what the treatment involves, the expected benefits and the risks.", "You've heard about other options, including no treatment.", "No result is guaranteed.", "You may withdraw consent at any time before the treatment starts."]),
    fullName("Patient name"), date("Date of birth", { required: true, half: true }), email("Email"), long("Allergies and current medicines"),
    yesno("Did you need an interpreter for this talk?"), text("Interpreter's name", { required: true, show: when("Did you need an interpreter for this talk?", "is", true) }),
    agree("I agree to the treatment named above, and my questions were answered."), ...signing(),
  ],
    version: 2,
    copy: true,
    submit: "Sign and send",
    end: ["Thanks, your consent is signed", "Your care team has a copy and will see you at your visit."],
  }),

  // Wellness
  tpl("wellness.telehealth-consent", "wellness", "Telehealth therapy consent", ["intake"], "How online sessions work, read and signed.", {
    phi: true,
    cats: "consent terms",
    teams: "care",
    subs: "therapy",
    added: "2026-11-03",
    intro: "Please read and sign before your first video session.",
    fields: [
    terms("How online sessions work", ["Sessions happen over a secure video link and are never recorded.", "If the call drops, your therapist will call you back by phone.", "Tell your therapist at the start of a session if you are somewhere else that day, since they are licensed state by state.", "In a crisis, call your local emergency number instead of waiting for a session.", "Join from a private place.", "Give 24 hours' notice to cancel, or the full fee applies."]),
    fullName(), date("Date of birth", { required: true }), email("Email"), phone("Phone", { required: true }),
    text("Where you'll usually be during sessions", { required: true, key: "place", placeholder: "Street, city and state", help: "So your therapist can send help to the right place." }),
    text("Emergency contact name", { required: true, half: true }), phone2("Emergency contact phone", { required: true, half: true }),
    agree("I understand the benefits and limits of online therapy and agree to the terms above."), sign("Signature"), date("Date signed", { required: true }),
  ],
    version: 2,
    copy: true,
    submit: "Sign and send",
    end: ["Thanks, you're ready for your first session", "Your therapist will send the video link before you meet."],
  }),

  // Any business
  tpl("general.data-access-request", "general", "Data access request", ["request"], "Let people ask for a copy of the personal data you hold on them.", {
    cats: "data-request",
    teams: "support operations",
    added: "2026-11-03",
    intro: "Tell us who you are and what you'd like. We reply within one month.",
    pages: [
      {
        title: "Your request",
        fields: [
          country("Country", { required: true }),
          one("Your relationship with us", ["Customer", "Former customer", "Website visitor", "Job applicant", "Employee or former employee", "Other"], { required: true }),
          many("What would you like?", ["A copy of my personal data", "What data you hold and why", "Who you share it with", "How long you keep it"], { required: true, save: "data_request" }),
          one("How should we send it?", ["Email", "Secure download link", "Mail"], { required: true }),
          address("Mailing address", { required: true, show: when("How should we send it?", "is", "Mail") }),
        ],
      },
      {
        title: "About you",
        fields: [
          fullName(),
          email("Email you use with us"),
        ],
      },
      {
        title: "Confirm",
        fields: [
          yesno("Are you asking for someone else?", { required: true }),
          file("Proof you may act for them", { required: true, show: when("Are you asking for someone else?", "is", true) }),
          agree("The information I gave is true. I understand you may ask me to confirm who I am."),
        ],
      },
    ],
    submit: "Send request",
    end: ["Request received", "We'll confirm who you are by email, then reply within one month."],
  }),
  tpl("general.data-deletion-request", "general", "Data deletion request", ["request"], "Let people ask you to erase the personal data you hold on them.", {
    cats: "data-request",
    teams: "support operations",
    added: "2026-11-03",
    intro: "Ask us to delete your personal data. If the law makes us keep a record, we'll tell you which one and why.",
    fields: [
      many("What should we delete?", ["All my personal data", "My account and profile", "Marketing contact details", "Messages and recordings", "Something else"], { required: true }),
      long("What else should we delete?", { show: when("What should we delete?", "any", ["Something else"]) }),
      yesno("Keep your email on a do-not-contact list so we never send you marketing again?", { required: true }),
      fullName(),
      email("Email you use with us"),
      phone("Phone you use with us"),
      agree("I understand deleting data can't be undone and may close my account."),
      agree("I am the person named above, or I'm allowed to act for them."),
    ],
    submit: "Send request",
    end: ["Request received", "We'll confirm who you are, then email you when your data is deleted."],
  }),
  tpl("general.terms-agreement", "general", "Terms agreement", ["intake"], "Short terms, numbered, accepted with a signature.", {
    cats: "terms",
    teams: "operations founders",
    added: "2026-11-03",
    intro: "Read the terms below. A signed copy is emailed to you.",
    fields: [
    terms("The terms", ["Our terms of service cover what we provide, fees and payment.", "Either side can end the agreement as the terms describe.", "Our privacy policy explains how we handle your data.", "A signed copy is emailed to you."]),
    one("Signing as", ["An individual", "On behalf of a company"], { required: true, key: "signing_as" }), text("Company name", { required: true, show: { key: "signing_as", op: "is", value: "On behalf of a company" } }),
    fullName(), email("Email"), agree("I have read and agree to the terms of service and privacy policy."), sign("Signature"),
  ],
    submit: "Sign and accept",
    end: ["Thanks, you're signed up", "A copy of the terms you accepted is in your email."],
  }),

  // SaaS
  tpl("saas.dpa-request", "saas", "Data processing agreement request", ["request", "lead"], "Collect what legal needs to send or sign a DPA.", {
    cats: "data-request terms",
    teams: "sales operations",
    added: "2026-11-03",
    intro: "Tell us about your company and we'll send a DPA ready to sign.",
    pages: [
      {
        title: "Your company",
        fields: [
          fullName(),
          email(),
          company(undefined, { required: true }),
          text("Legal entity name", { required: true }),
          country("Country of registration", { required: true }),
          one("Are you a customer?", ["Yes", "Not yet, we're evaluating"], { required: true }),
        ],
      },
      {
        title: "The agreement",
        fields: [
          many("Privacy laws that apply to you", ["GDPR (EU)", "UK GDPR", "CCPA (California)", "LGPD (Brazil)", "Not sure"], { required: true }),
          one("Which DPA should we use?", ["Your standard DPA", "Our own DPA"], { required: true, save: "dpa_type" }),
          file("Upload your DPA", { required: true, show: when("Which DPA should we use?", "is", "Our own DPA") }),
          text("Signer name and title", { required: true }),
          email2("Signer email", { required: true }),
          date("Needed by"),
        ],
      },
    ],
    submit: "Send request",
    end: ["Request received", "Our legal team will send the DPA within two business days."],
  }),
  tpl("saas.account-closure", "saas", "Account closure request", ["request"], "Close an account and choose what happens to its data.", {
    cats: "offboarding data-request",
    teams: "success support",
    added: "2026-11-03",
    intro: "Only an account owner can close an account. We'll confirm by email before anything is deleted.",
    pages: [
      {
        title: "Closing",
        fields: [
          one("Main reason for closing", ["Too expensive", "Missing features", "Switching to another tool", "Project ended", "Hard to use", "Other"], { required: true, save: "closure_reason" }),
          one("What should happen to your data?", ["Send me an export, then delete it", "Delete it right away", "Keep it for 90 days, then delete it"], { required: true }),
          many("What to include in the export", ["Records", "Files", "Reports", "Users and settings"], { show: when("What should happen to your data?", "is", "Send me an export, then delete it") }),
          date("Close the account on", { required: true }),
          long("What could we have done better?"),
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
    submit: "Send request",
    end: ["Request received", "We'll email you to confirm before the account closes."],
  }),

  // Media
  tpl("media.interview-release", "media", "Interview release", ["intake"], "How an interview may be used, agreed and signed.", {
    cats: "release consent",
    teams: "operations marketing",
    added: "2026-11-03",
    intro: "Thanks for speaking with us. This confirms how we may use the interview.",
    fields: [
    terms("What you agree to", ["We may record, edit and shorten the interview.", "We may publish it in the formats you pick below, now and later.", "Edits won't change the meaning of what you said.", "The interview is unpaid."]),
    many("Formats we may publish", ["Audio", "Video", "Written quotes", "Photos"], { required: true, key: "formats" }),
    one("How should we name you?", ["Full name and title", "Full name only", "First name only", "Don't name me"], { required: true }),
    text("Story or episode", { required: true, half: true, key: "story" }), date("Interview date", { required: true, half: true }),
    fullName(), email("Email"), phone(), sign("Signature"),
  ],
    submit: "Sign and send",
    end: ["Thanks, the release is signed", "We'll let you know when the story is published."],
  }),

  // Pets
  tpl("pets.boarding-waiver", "pets", "Boarding waiver", ["intake"], "Boarding terms and care notes, signed before drop-off.", {
    cats: "waiver consent",
    teams: "operations care",
    added: "2026-11-03",
    intro: "Fill this in before drop-off. Bring your pet's food and any medicine.",
    pages: [
    { title: "Boarding terms", fields: [
      terms("Boarding terms", ["Pets who play in groups can get minor scrapes, and a new place can upset a pet's stomach. We watch every pet closely.", "If your pet needs a vet, we call you first.", "Vet costs are yours to pay.", "Bring your pet's food and any medicine to drop-off."]),
      text("Pet's name", { required: true, half: true }), drop("Species", ["Dog", "Cat", "Other"], { required: true, half: true }), range("Boarding dates", { required: true }),
      file("Vaccine records", { required: true }), text("Your vet's name and phone", { required: true }), money("Most we may spend on vet care before we reach you", { min: 0 }),
    ] },
    { title: "You", fields: [fullName("Owner name"), email("Email"), phone("Phone", { required: true }), agree("I have read the boarding terms and accept the risks of boarding."), sign("Signature")] },
  ],
    submit: "Sign and book",
    end: ["Thanks, your pet's stay is set", "We'll confirm drop-off and pickup times by email."],
  }),

  // HR
  tpl("hr.policy-signoff", "hr", "New hire policy sign-off", ["intake"], "Policies read, terms agreed and signed.", {
    internal: true,
    cats: "employee-onboarding terms",
    teams: "hr",
    added: "2026-11-03",
    intro: "Read each policy in the handbook before you sign.",
    fields: [
    many("Policies I have read", ["Employee handbook", "Code of conduct", "Anti-harassment policy", "IT and security policy", "Leave policy"], { required: true, key: "policies" }),
    terms("About this sign-off", ["Signing confirms you received and read these policies.", "It is not a contract for a set length of employment.", "Policies may change, and we'll tell you when they do.", "You'll keep company and customer information private, during and after your employment."]),
    fullName("Employee name"), text("Department", { half: true }), date("Start date", { required: true, half: true }),
    agree("I have read the policies above and will follow them."), sign("Signature"),
  ],
    submit: "Sign",
    end: ["Thanks, you're signed off", "HR keeps a copy in your file."],
  }),
  tpl("hr.offboarding-checklist", "hr", "Offboarding checklist", ["request"], "Equipment, access and pay, ticked off on the last day.", {
    internal: true,
    cats: "offboarding checklist",
    teams: "hr it",
    added: "2026-11-03",
    intro: "Fill this in with the employee on or before their last day.",
    fields: [
    text("Employee name", { required: true, half: true }), date("Last day", { required: true, half: true }),
    matrix("Equipment", ["Laptop", "Phone", "Badge and keys", "Company card"], ["Returned", "Missing", "N/A"], { required: true }),
    matrix("Access", ["Email", "Shared drives", "Business apps", "Building", "Social media accounts"], ["Removed", "Still open", "N/A"], { required: true }),
    matrix("Pay and benefits", ["Final pay explained", "Unused vacation", "Health cover", "Retirement plan"], ["Done", "To do", "N/A"], { required: true }),
    email2("Personal email for final documents", { required: true, key: "personal_email" }), address("Mailing address for tax forms"),
    agree("I have returned all company property and kept no confidential files."), sign("Employee signature"),
  ],
    submit: "Save checklist",
    end: ["Saved", "The checklist is in the employee's file."],
  }),
  tpl("hr.background-check-consent", "hr", "Background check consent", ["intake"], "What a check covers, and permission to run it.", {
    cats: "consent employee-onboarding",
    teams: "recruiting hr",
    added: "2026-11-03",
    intro: "Your details go only to our screening provider and are used only for this check.",
    fields: [
    terms("What we'll check", ["We may get a report about you from a screening company.", "It may cover your identity, work history, education, criminal records and, for driving roles, your driving record.", "You can ask for a copy and dispute anything that is wrong.", "Your details go only to our screening provider and are used only for this check."]),
    fullName("Full legal name"), text("Other names used"), date("Date of birth", { required: true, half: true }), text("Role you're joining", { required: true, half: true }),
    email("Email"), phone("Phone", { required: true }), address("Current address", { required: true }),
    yesno("Would you like a free copy of the report?", { key: "copy" }), agree("I allow the company and its screening provider to run this background check."), sign("Signature"),
  ],
    submit: "Sign and send",
    end: ["Thanks, we got your consent", "We'll let you know when the check is complete."],
  }),
];
