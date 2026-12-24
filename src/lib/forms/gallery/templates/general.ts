import { fullName, email, phone, company, website, jobTitle, text, long, one, many, drop, yesno, agree, matrix, stars, nps, scale, file, rows, DAYS, times, slider, points, when, TIMELINE, BUDGET, tpl } from "./build.ts";

export const GENERAL = [
  tpl("general.contact-us", "general", "Contact us", ["lead"], "Let visitors send a message to the right person on your team.", {
    featured: true,
    intro: "Send us a message and the appropriate team member will reply.",
    fields: [
      drop("What is your message about?", ["Sales", "Support", "Partnerships", "Press", "Careers", "Other"], { required: true }),
      long("Message", { required: true, placeholder: "How can we help?" }),
      fullName(),
      email("Email"),
      company("Company", { half: true }),
      phone("Phone", { half: true }),
    ],
    submit: "Send message",
    end: ["Your message has been received", "We will reply within one business day."],
  }),
  tpl("general.newsletter", "general", "Newsletter sign-up", ["lead"], "Collect newsletter subscribers and the topics that interest them.", {
    featured: true,
    intro: "One useful email a week. No spam.",
    fields: [email("Email"), text("First name", { map: "first_name", key: "first_name" }), many("Which topics interest you?", ["Product news", "Guides and tips", "Events", "Customer stories"], { key: "what_would_you_like_to", save: "interests" })],
    submit: "Subscribe",
    end: ["Thank you for subscribing", "You will receive our next email."],
  }),
  tpl("general.book-a-call", "general", "Book a call", ["booking", "lead"], "Let visitors request a call by sharing their availability and the topics to discuss.", {
    featured: true,
    parts: [
      ["Your times",
        times("When are you available this week?", DAYS, ["9 am", "11 am", "1 pm", "3 pm"], { required: true }), drop("Preferred call length", ["15 minutes", "30 minutes", "60 minutes"]),
      ],
      ["The call", long("What would you like to discuss?"), fullName(), email(), company()],
    ],
    submit: "Request call", end: { title: "Your call request has been received", text: "We will contact you within one business day to arrange a convenient time." },
  }),
  tpl("general.customer-feedback", "general", "Customer feedback", ["feedback", "survey"], "Learn what customers value and where you can improve.", {
    featured: true,
    fields: [
      stars("How would you rate your experience?", { required: true }),
      long("What went well?"),
      long("What could we improve?"),
      yesno("May we contact you about your feedback?", { key: "may_we_follow_up_with" }),
      email("Email", { required: false, show: when("May we contact you about your feedback?", "is", true) }),
    ],
    submit: "Submit feedback",
    end: ["Thank you for your feedback", "Your comments help us improve our service."],
  }),
  tpl("general.nps", "general", "NPS survey", ["survey", "feedback"], "Measure customer loyalty with a recommendation score and the reason behind it.", {
    featured: true,
    fields: [
      nps("How likely are you to recommend us to a friend or colleague?", { required: true, minLabel: "Not likely", maxLabel: "Very likely", save: "nps" }),
      long("What is the main reason for your score?", { key: "whats_the_main_reason_for" }),
      long("What could we do to earn a higher score?", { show: when("How likely are you to recommend us to a friend or colleague?", "lte", 8) }),
      email("Email", { required: false }),
    ],
    submit: "Submit feedback",
    end: ["Thank you for your feedback", "We read every response."],
  }),
  tpl("general.waitlist", "general", "Waitlist", ["lead", "registration"], "Let people join a waitlist by completing three short sentences.", {
    featured: true,
    parts: [
      ["Requirements",
        text("Intended use", { required: true, key: "use", placeholder: "plan my week" }),
        drop("How did you hear about us?", ["a friend", "a search engine", "social media", "an event", "another source"], { key: "heard", placeholder: "source" }),
      ],
      ["Your details", fullName(), email("Email")],
    ],
    say: ["I would use it to {use}.", "I heard about you from {heard}.", "My name is {name}. Please email me at {email} when a spot opens."],
    submit: "Join the waitlist", end: ["You have joined the waitlist", "We will email you as soon as your spot opens."],
  }),
  tpl("general.referral", "general", "Referral", ["lead"], "Let customers refer several people at once, with one line for each.", {
    comes: "multi",
    parts: [
      ["Your referrals", rows("People you would like to refer", ["Name", "Email:email", "Company"], "Add another person", { required: true }), text("What is your relationship to them?"), yesno("May we mention your name when we contact them?")],
      ["Your details", fullName(), email("Email")],
    ],
    submit: "Submit referral",
    end: ["Thank you for your referral", "We will contact the person you referred within one business day and keep you informed."],
  }),
  tpl("general.partner-application", "general", "Partner application", ["application", "lead"], "Collect partnership interests, business details and client numbers from potential partners.", {
    parts: [
      ["Partnership type",
        points("How do you expect our partnership to generate business?", ["Referring clients", "Reselling", "Joint product development", "Providing training"], { required: true }),
        slider("Number of clients served per year", 0, 200), slider("Years in business", 0, 40, { unit: "years" }),
      ],
      ["Your company", company("Company", { required: true }), website(), text("Regions served")],
      ["Your information", long("Why would you like to partner with us?"), fullName(), email()],
    ],
    submit: "Submit application",
    end: { title: "Your application has been received", text: "Our partner team reviews applications every week." },
  }),
  tpl("general.quote-request", "general", "Quote request", ["request", "lead"], "Collect the service, budget and timeline details needed to prepare a quote.", {
    fields: [
      text("Service required", { required: true }),
      one("Budget", BUDGET, { save: "budget" }),
      one("Preferred timeline", TIMELINE, { save: "timeline" }),
      long("Project details", { key: "details", placeholder: "Size, scope and any special requirements" }),
      file("Attach a file"),
      fullName(),
      email("Email"),
      company(undefined, { half: true }),
      phone(undefined, { half: true }),
    ],
    submit: "Request quote",
    end: ["Your quote request has been received", "We will send you a quote within two business days."],
  }),
  tpl("general.callback-request", "general", "Callback request", ["request"], "Let customers request a phone call at a time that suits them.", {
    kind: "tap",
    parts: [
      ["The call",
        one("When would you like us to call?", ["In the next hour", "This afternoon", "This evening", "Tomorrow"], { required: true }),
        one("What is the call about?", ["A new project", "An existing purchase", "A billing question", "Another topic"], { required: true }),
        one("Preferred language", ["English", "Spanish", "French", "Other"]),
      ],
      ["Your number", fullName(), phone("Phone", { required: true }), email("Email")],
    ],
    submit: "Request call", end: ["Your callback request has been received", "We will call you at the time you selected."],
  }),
  tpl("general.email-preferences", "general", "Email preferences", ["survey"], "Let subscribers choose which emails they receive and how often.", {
    parts: [
      ["Preferences", matrix("Which emails would you like to receive?", ["Product news", "Tips and guides", "Events near you", "Offers"], ["Yes", "No"], { required: true })],
      ["Frequency", one("How often would you like to hear from us?", ["Every week", "Once a month", "Major announcements only"], { required: true }), email("Email")],
    ],
    submit: "Save preferences", end: ["Your preferences have been saved", "You will receive only the emails you selected."],
  }),
  tpl("general.testimonial-request", "general", "Testimonial request", ["feedback"], "Collect customer testimonials with permission to use them in your marketing.", {
    fields: [
      long("How would you describe your experience with us?", { required: true }),
      file("Your photo (optional)"),
      fullName(),
      email("Email"),
      jobTitle("Role", { half: true }),
      company(undefined, { half: true }),
      agree("You may use my words, name and photo in your marketing."),
    ],
    submit: "Submit testimonial",
    end: ["Thank you for your testimonial", "We will send you the final version before it is published."],
  }),
  tpl("general.cancellation-survey", "general", "Cancellation survey", ["survey", "feedback"], "Learn why customers cancel and what might have encouraged them to stay.", {
    fields: [
      one("What is your primary reason for canceling?", ["Too expensive", "Missing features", "Hard to use", "Switching to another tool", "No longer needed", "Other"], { key: "why_are_you_leaving", required: true }),
      text("Which product are you switching to?", { show: when("What is your primary reason for canceling?", "is", "Switching to another tool") }),
      long("What could we have done differently?", { key: "what_would_have_kept_you" }),
      stars("How would you rate your overall experience?"),
      email("Email", { required: false }),
    ],
    submit: "Submit feedback",
    end: ["Thank you for your feedback", "We are sorry to see you go. Your answers help us improve."],
  }),
  tpl("general.product-feedback", "general", "Product feedback", ["feedback"], "Gather suggestions and reported issues for each area of your product.", {
    fields: [
      email("Email", { required: false }),
      drop("Which part of the product is your feedback about?", ["Getting started", "Reports", "Integrations", "Billing", "Mobile", "Other"], { required: true }),
      scale("How useful is this part of the product today?", "Not useful", "Very useful", { key: "how_useful_is_it_today", required: true }),
      long("Please describe your idea or issue", { required: true }),
      file("Screenshot (optional)"),
    ],
    submit: "Submit feedback",
    end: ["Thank you for your feedback", "Our product team reads every submission."],
  }),
  tpl("general.content-download", "general", "Content download", ["lead"], "Let visitors request a guide by completing a few short sentences.", {
    parts: [
      ["The guide",
        drop("Guide", ["the starter guide", "the buyer's checklist", "the pricing report", "the case studies"], { required: true, key: "guide", placeholder: "which guide" }),
        drop("Your role", ["a founder", "a marketer", "in sales", "in operations", "a student"], { key: "role", placeholder: "your role" }),
      ],
      ["Contact information", fullName(), company(), email()],
    ],
    say: ["Please send me {guide}.", "My name is {name}, and I am {role} at {company}.", "My email address is {email}."],
    submit: "Request guide", end: ["Your guide is on its way", "Please check your inbox in the next few minutes."],
  }),
  tpl("general.webinar-registration", "general", "Webinar registration", ["registration", "lead"], "Let attendees select the sessions they can join and submit a question in advance.", {
    parts: [
      ["The session", times("Which live sessions are you able to attend?", ["Tuesday", "Wednesday", "Thursday"], ["10 am", "1 pm", "5 pm"], { required: true }), yesno("Would you like to receive the recording?")],
      ["Your question", long("Question for the speaker")],
      ["Your details", fullName(), email(), company()],
    ],
    submit: "Register", end: ["Your registration is confirmed", "We will email you the link and a reminder before the session begins."],
  }),
];
